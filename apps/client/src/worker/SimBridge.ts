/**
 * Le Worker de simulation vu du thread principal : une façade typée qui cache
 * `postMessage` et la correspondance requête / réponse du RPC de debug.
 *
 * Le thread principal ne touche jamais au sim. Il envoie des commandes et des
 * réglages, il reçoit des `frame` : c'est toute la relation.
 */

import type { LockstepState } from "../net/LockstepClient";
import type {
  SiteResult,
  FireMessage,
  FrameMessage,
  IndoorMessage,
  InitMessage,
  MainToWorker,
  MapMessage,
  OverlaysMessage,
  WorkerToMain,
} from "./protocol";

export interface SimBridgeHandlers {
  readonly onMap: (message: MapMessage) => void;
  readonly onOverlays: (message: OverlaysMessage) => void;
  readonly onIndoor: (message: IndoorMessage) => void;
  readonly onFire: (message: FireMessage) => void;
  readonly onFrame: (message: FrameMessage) => void;
  readonly onNet: (state: LockstepState) => void;
  readonly onSaved: (bytes: Uint8Array) => void;
  readonly onEffective?: (order: number) => void;
  readonly onSiteResult?: (plan: number, result: SiteResult, action?: string) => void;
  /** `error` non vide si la sauvegarde était illisible : le sim en cours continue. */
  readonly onLoaded: (error?: string) => void;
  readonly onError: (message: string) => void;
}

/** Ce que l'accueil a choisi, tel qu'il part au Worker. */
export type SimSession =
  | {
      readonly mode: "solo";
      readonly seed: number;
      readonly width: number;
      readonly height: number;
      /** Dose de menace choisie à l'accueil (`render/terrain.ts::DIFFICULTY`). */
      readonly difficulty: number;
      /** Biome fondable choisi à l'accueil, fixé à la création de la carte. */
      readonly biome: number;
      /**
       * Échelle du jour choisie à l'accueil (`soloDayScale.ts`), fixée à la
       * création de la carte comme le biome : l'échelle du monde par défaut,
       * 1 pour une « partie rapide ».
       */
      readonly dayScale: number;
    }
  | {
      readonly mode: "multi";
      readonly server: string;
      readonly room: string;
      readonly name: string;
    };

export class SimBridge {
  private readonly worker: Worker;
  private readonly pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private nextId = 1;
  private disposed = false;
  private loading = false;
  private multi = false;
  private sitePending?: string;
  /** Dernier ordre parti pour un chantier, par numéro de plan. `tick` : celui de sa réponse, absent tant qu'elle manque. */
  private readonly siteOrders = new Map<number, { readonly action: string; readonly tick?: number }>();
  private generation = 0;
  get scene() { return this.generation; }

  /**
   * Ordre déjà parti pour ce chantier, que le jeu n'a pas encore joué. Le moteur ne garde que le premier : un second,
   * même différent, serait refusé. La pause ne le libère donc pas, ni l'effacement du reçu à l'écran.
   */
  siteOrder(plan: number): string | undefined { return this.siteOrders.get(plan)?.action; }

  constructor(private readonly handlers: SimBridgeHandlers) {
    // `new URL(..., import.meta.url)` : c'est la forme que Vite reconnaît pour
    // sortir le Worker en entrée séparée du bundle.
    this.worker = new Worker(new URL("./sim.worker.ts", import.meta.url), { type: "module" });
    this.worker.addEventListener("message", (event: MessageEvent<WorkerToMain>) => this.receive(event.data));
    this.worker.addEventListener("error", (event: ErrorEvent) => {
      this.handlers.onError(event.message || "erreur dans le Worker de simulation");
    });
  }

  /** Premier message : le Worker crée le sim (solo) ou se connecte (multi). */
  start(session: SimSession): void {
    this.multi = session.mode === "multi";
    const message: InitMessage =
      session.mode === "solo"
        ? {
            type: "init",
            mode: "solo",
            seed: session.seed,
            width: session.width,
            height: session.height,
            difficulty: session.difficulty,
            biome: session.biome,
            dayScale: session.dayScale,
          }
        : { type: "init", mode: "multi", server: session.server, room: session.room, name: session.name };
    this.post(message);
  }

  /**
   * Seul chemin des actions du joueur. `bytes` est transféré : l'appelant ne
   * doit plus s'en servir après (les `encode*` en fabriquent un neuf à chaque
   * fois).
   */
  issue(bytes: Uint8Array, site?: number, scene = this.scene, action = "Ordre"): void {
    // Un bouton de l’ancienne partie ne doit pas viser un plan de même numéro.
    if (site !== undefined && (this.loading || scene !== this.scene)) return;
    if (site !== undefined) {
      if (this.siteOrders.has(site) || this.sitePending) return;
      if (this.multi) this.sitePending = action;
      this.siteOrders.set(site, { action });
    }
    this.post({ type: "issue", bytes, site }, [bytes.buffer as ArrayBuffer]);
  }

  /** Ordre de secours : `onEffective(order)` suit si le moteur l'accepte, lui et pas un autre. */
  issueAid(bytes: Uint8Array, order: number): void {
    this.post({ type: "issue", bytes, order }, [bytes.buffer as ArrayBuffer]);
  }

  setPaused(paused: boolean): void {
    this.post({ type: "setPaused", paused });
  }

  setStorySpeed(enabled: boolean): void {
    this.post({ type: "storySpeed", enabled });
  }

  setSpeed(speed: number): void {
    this.post({ type: "setSpeed", speed });
  }

  /** `difficulty` : voir `render/terrain.ts::DIFFICULTY`. Réservé à l'hôte. */
  startGame(seed: number, width: number, height: number, difficulty?: number): void {
    this.post({ type: "startGame", seed, width, height, difficulty });
  }

  /** Réclame un snapshot : `localStorage` n'existe pas dans un Worker. */
  save(): void {
    this.post({ type: "save" });
  }

  load(bytes: Uint8Array): void {
    this.loading = true;
    this.post({ type: "load", bytes }, [bytes.buffer as ArrayBuffer]);
  }

  /** Crochet de dev : exécute une méthode du sim (ou `lockstep.*`) dans le Worker. */
  rpc(method: string, ...args: readonly unknown[]): Promise<unknown> {
    if (this.disposed) return Promise.reject(new Error("Worker de simulation fermé"));
    const id = this.nextId++;
    return new Promise<unknown>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.post({ type: "debug", id, method, args });
    });
  }

  /**
   * Fermeture propre de la salle : à appeler juste avant `dispose()` (voir
   * `App.tsx`), pour laisser au Worker une dernière chance de remonter la
   * réputation de la colonie (`docs/protocol.md` §14.4). Best-effort seulement :
   * `dispose()` termine le Worker juste après, sans attendre d'accusé de
   * réception — le rapport périodique aura de toute façon couvert le plus
   * gros dans la minute précédente.
   */
  leave(): void {
    this.post({ type: "leave" });
  }

  dispose(): void {
    this.disposed = true;
    for (const { reject } of this.pending.values()) reject(new Error("Worker de simulation fermé"));
    this.pending.clear();
    this.worker.terminate();
  }

  private post(message: MainToWorker, transfer?: ArrayBuffer[]): void {
    if (this.disposed) return;
    if (transfer && transfer.length > 0) this.worker.postMessage(message, transfer);
    else this.worker.postMessage(message);
  }

  private receive(message: WorkerToMain): void {
    switch (message.type) {
      case "map":
        this.handlers.onMap(message);
        return;
      case "overlays":
        this.handlers.onOverlays(message);
        return;
      case "indoor":
        this.handlers.onIndoor(message);
        return;
      case "fire":
        this.handlers.onFire(message);
        return;
      case "frame":
        // Un pas joué après la réponse, et le même plan enferme encore quelqu'un : un nouvel ordre a un sens.
        for (let i = 1; i < message.passageRisks.length; i += 5) {
          const plan = message.passageRisks[i]!, tick = this.siteOrders.get(plan)?.tick;
          if (tick !== undefined && message.tick > tick) this.siteOrders.delete(plan);
        }
        this.handlers.onFrame(message);
        return;
      case "net":
        this.handlers.onNet(message.state);
        return;
      case "saved":
        this.handlers.onSaved(message.bytes);
        return;
      case "effective":
        this.handlers.onEffective?.(message.order);
        return;
      case "siteResult": {
        const sent = this.siteOrders.get(message.plan);
        if (sent && message.result !== "pending") this.siteOrders.set(message.plan, { ...sent, tick: message.tick });
        this.handlers.onSiteResult?.(message.plan, message.result, this.sitePending);
        if (message.result !== "pending") this.sitePending = undefined;
        return;
      }
      case "loaded":
        this.loading = false;
        if (message.error === undefined) {
          this.generation++;
          this.siteOrders.clear();
        }
        this.handlers.onLoaded(message.error);
        return;
      case "error":
        this.handlers.onError(message.message);
        return;
      case "debugResult": {
        const waiter = this.pending.get(message.id);
        if (!waiter) return;
        this.pending.delete(message.id);
        if (message.error === undefined) waiter.resolve(message.value);
        else waiter.reject(new Error(message.error));
        return;
      }
    }
  }
}
