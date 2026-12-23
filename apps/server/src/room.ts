/**
 * Une salle : un groupe de joueurs sur une carte, une horloge, un ordre de
 * commandes. Le serveur **ne simule pas** : il numérote les ticks, ordonne les
 * commandes et relaie. Il valide le format postcard sans exécuter les ordres.
 *
 * Aucune dépendance au transport : une salle ne connaît que des fonctions
 * d'envoi (`Sender`) et un démarreur d'horloge (`ClockStarter`), tous deux
 * injectables, ce qui permet de tester la logique sans WebSocket ni timer réel.
 *
 * Deux sortes de salles, même code :
 *
 * - **salle simple** (`join { room: "demo" }`) : l'hôte choisit la graine et
 *   la taille de carte, la salle peut être conservée par le relais ;
 * - **salle « case »** (`tile`), adossée à une case du globe : la graine est
 *   imposée par le serveur, le climat, le jour de l'année et le biome de la
 *   case partent dans le `start` diffusé au démarrage (`TileRoom.climate`,
 *   `TileRoom.dayOfYear`, `TileRoom.biome`, `docs/protocol.md` §3.2), l'hôte fournit
 *   périodiquement un snapshot de conservation, et la salle peut être
 *   rouverte depuis ce snapshot (`restore`) au lieu de repartir d'un lobby.
 */

import {
  BUNDLE_TICKS,
  BundleHistory,
  DAY_SCALE_MAX,
  DAY_SCALE_MIN,
  DEFAULT_DAY_SCALE,
  HashLedger,
  MAX_HISTORY_BUNDLES,
  MAX_PLAYERS,
  NO_PLAYER,
  PROTOCOL_VERSION,
  RESYNC_COOLDOWN_TICKS,
  SNAPSHOT_EVERY_TICKS,
  SITE_HISTORY_TICKS,
  Scheduler,
  TICK_RATE,
  encodeMessage,
  isDayScale,
  isWellFormedCommand,
  type Bundle,
  type ClientMessage,
  type JoinMessage,
  type ErrorCode,
  type PlayerId,
  type PlayerInfo,
  type RoomState,
  type GoodwillValues,
  type ServerMessage,
  type StartClimate,
} from "@rimlike/protocol";

/** Envoi d'une trame déjà sérialisée à un joueur. */
export type Sender = (text: string) => void;

/** Arrête une horloge démarrée par un `ClockStarter`. */
export type StopClock = () => void;

/** Démarre une horloge qui appelle `onBundle` toutes les `intervalMs`. */
export type ClockStarter = (onBundle: () => void, intervalMs: number) => StopClock;

/** Case du globe portée par la salle : la graine y est imposée. */
export interface TileRoom {
  readonly foundedAt?: number;
  readonly id: number;
  readonly seed: number;
  /**
   * Climat de la case, calculé par `climateForTile` (`@rimlike/world`). Porté
   * par le `start` diffusé au démarrage (`docs/protocol.md` §3.2, §11.6) : la
   * colonie hérite du climat de sa case du globe. `Room` ne recalcule rien,
   * il ne connaît même pas `@rimlike/world` — c'est à l'appelant (le serveur
   * monde) de le fournir.
   */
  readonly climate?: StartClimate;
  /**
   * Jour de l'année du monde au moment de la fondation, calculé par
   * `worldDayOfYear` (`@rimlike/protocol`). Porté par le même `start`, comme
   * `climate` (`docs/protocol.md` §3.2, §11.6, §12.1) : la colonie hérite
   * aussi du jour de l'année du monde, pas seulement de son climat. Absent
   * d'une réouverture (`restore`) : `Room` ne diffuse alors aucun `start`, ce
   * champ ne sert qu'au chemin lobby → running d'une colonie neuve.
   */
  readonly dayOfYear?: number;
  /**
   * Biome de la case (`Biome` de `@rimlike/world`, `0..BIOME_COUNT`), dont la
   * carte de la colonie hérite (`docs/protocol.md` §3.2, §11.6). Porté par le
   * même `start` que `climate` et `dayOfYear` — et, contrairement à eux, aussi
   * par le `snapshot` d'une réouverture, où il n'est qu'informatif : le biome
   * se fixe à la construction du sim, pas par une commande. Comme le climat,
   * `Room` ne le calcule pas : c'est l'appelant (le serveur monde) qui le
   * fournit.
   */
  readonly biome?: number;
  /**
   * Réputation du **propriétaire** de la case envers les factions PNJ, relevée
   * par le serveur monde à la création de la salle (`docs/protocol.md` §14).
   * Portée par le même `start` que `climate` et `dayOfYear`, et pour la même
   * raison : la colonie hérite de ce que son joueur traîne derrière lui.
   * Absente d'une réouverture, qui ne diffuse aucun `start` et porte la valeur
   * dans son `snapshot` (`RoomRestore.goodwill`).
   */
  readonly goodwill?: GoodwillValues;
}

/**
 * Dernier état connu d'une colonie, pour rouvrir la salle sans repasser par un
 * lobby. `tick` est le prochain tick à exécuter : les bundles reprennent là,
 * sans rejeu.
 *
 * `frozenTicks` est le temps que la colonie a passé **sans personne**, converti
 * en ticks de carte par le serveur monde. Il part tel quel dans le `snapshot`
 * du premier arrivant, qui émet alors une commande d'avance rapide en lockstep
 * (`docs/protocol.md` §11.6) : la salle, elle, ne simule rien et son horloge
 * repart bien du `tick` du snapshot.
 */
export interface RoomRestore {
  /** Obligatoire hors salle de case : la graine choisie au démarrage. */
  readonly seed?: number;
  readonly tick: number;
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
  /** Temps gelé en ticks, 0 ou absent s'il n'y a rien à rattraper. */
  readonly frozenTicks?: number;
  /**
   * Marchands itinérants arrivés pendant l'absence (`docs/protocol.md` §13).
   * Part avec le `snapshot` du premier arrivant, à côté de `frozenTicks` et
   * pour la même raison : une colonie qui rouvre depuis son état conservé ne
   * reçoit aucun `start`, c'est donc ce message-là qui porte le compte.
   */
  readonly pendingTraders?: number;
  /**
   * Réputation du propriétaire de la case (`docs/protocol.md` §14), à
   * réimposer même sur une réouverture : contrairement au climat, elle a
   * continué de vivre dans les **autres** colonies du joueur pendant que
   * celle-ci dormait, et la valeur du sim restauré est donc périmée.
   */
  readonly goodwill?: GoodwillValues;
}

/** Snapshot de conservation remonté par l'hôte d'une salle. */
export interface RoomSnapshotReport {
  readonly tick: number;
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
}

export interface RoomOptions {
  readonly name: string;
  readonly createdAt?: number;
  /** Temps gelé calculé à la première visite, même après un long séjour sans hôte. */
  readonly frozenTicks?: () => number;
  readonly tickRate?: number;
  readonly bundleTicks?: number;
  readonly maxHistoryBundles?: number;
  readonly maxPlayers?: number;
  /** Horloge murale, uniquement pour ordonner les arrivées. Défaut : `Date.now`. */
  readonly now?: () => number;
  /** Défaut : `setInterval` non bloquant pour le processus. */
  readonly startClock?: ClockStarter;
  readonly log?: (line: string) => void;
  /**
   * Échelle du jour imposée par le serveur à cette salle (`sim::DayScale`,
   * `DAY_SCALE_MIN..=MAX`) : elle part dans le `start` diffusé au démarrage et
   * dans le `snapshot` d'une réouverture (`docs/protocol.md` §3.2). Elle vaut
   * pour **toute** salle, « case » ou nommée — contrairement au climat, au
   * calendrier et au biome, elle n'appartient pas à une case du globe mais au
   * monde entier, d'où sa place ici et non dans `TileRoom`. Défaut :
   * `DEFAULT_DAY_SCALE` (1), le rythme d'origine.
   */
  readonly dayScale?: number;
  /** Présent pour une salle adossée à une case du globe. */
  readonly tile?: TileRoom;
  /** Rouvre depuis un snapshot ; exige `tile` ou `restore.seed`. */
  readonly restore?: RoomRestore;
  /** Journal d’entraide, dans l’ordre exact diffusé aux clients. */
  readonly hasReceipt?: (id: string) => boolean;
  readonly onBundle?: (bundle: Bundle) => void | Promise<boolean>;
  /** Appelé quand l'hôte remonte un snapshot de conservation. */
  readonly onSnapshot?: (snapshot: RoomSnapshotReport) => void;
  /**
   * Appelé dès que la salle est en jeu **avec un hôte**, puis à chaque
   * changement d'hôte — jamais deux fois de suite pour le même. Le serveur
   * monde s'en sert pour (re)livrer les caravanes arrivées sur la case : une
   * arrivée non confirmée doit repartir vers le nouvel hôte, ou vers le
   * premier hôte d'une salle qui rouvre (`docs/protocol.md` §12).
   */
  readonly onHostReady?: (hostId: PlayerId) => void;
  /**
   * Prend, et remet à zéro côté serveur monde, les marchands itinérants arrivés
   * pendant que la colonie était fermée (`docs/protocol.md` §13). Appelé une
   * seule fois, au `start` de l'hôte, dont le message diffusé porte alors
   * `pendingTraders`. Une salle rouverte depuis un snapshot ne passe pas par
   * là : elle reçoit le compte par `restore.pendingTraders`, faute de `start`.
   */
  readonly takePendingTraders?: () => number;
  /** Période des snapshots de conservation. Défaut : `SNAPSHOT_EVERY_TICKS`. */
  readonly snapshotEveryTicks?: number;
}

interface RoomPlayer {
  readonly id: PlayerId;
  readonly name: string;
  readonly send: Sender;
  /** Faux tant que le joueur attend son snapshot de rattrapage. */
  synced: boolean;
  resume?: JoinMessage["siteResume"];
}

const defaultClock: ClockStarter = (onBundle, intervalMs) => {
  const handle = setInterval(onBundle, intervalMs);
  handle.unref?.();
  return () => clearInterval(handle);
};

export class Room {
  readonly name: string;
  private readonly tickRate: number;
  private readonly bundleTicks: number;
  private readonly maxPlayersLimit: number;
  private readonly now: () => number;
  private readonly startClock: ClockStarter;
  private readonly log: (line: string) => void;
  private readonly tile: TileRoom | null;
  /** Échelle du jour de la salle (voir `RoomOptions.dayScale`). */
  private readonly dayScaleValue: number;
  // Capacité privée à usage unique, jamais transmise au planificateur.
  private readonly siteKeys = new Map<string, { player: PlayerId; receipt: string; at: number }>();

  private readonly recentOrders = new Set<string>();
  private readonly hasReceipt: RoomOptions["hasReceipt"];
  private readonly onBundle: RoomOptions["onBundle"];
  private readonly onSnapshot: ((snapshot: RoomSnapshotReport) => void) | null;
  private readonly onHostReady: ((hostId: PlayerId) => void) | null;
  private readonly takePendingTraders: (() => number) | null;
  private readonly snapshotEveryTicks: number;
  /**
   * Horodatage de création de cet **objet** salle (`this.now()`), pour
   * `GET /rooms` (`docs/protocol.md` §2, « Découverte des salles »). Pour une
   * salle « case » toujours colonisée, le serveur préfère la date de
   * fondation de la colonie (`Settlement.createdAt`, stable à travers les
   * réouvertures) : ce champ ne sert alors que de repli si la colonie a été
   * abandonnée pendant que la salle restait peuplée.
   */
  private readonly createdAtValue: number;
  private readonly frozenTicks: (() => number) | undefined;

  private readonly players: RoomPlayer[] = [];
  private readonly history: BundleHistory;
  private readonly ledger = new HashLedger();
  private lastPairTick = -1;
  private scheduler: Scheduler;

  private nextPlayerId: PlayerId = 1;
  private hostId: PlayerId | null = null;
  private roomState: RoomState = "lobby";
  private stopClock: StopClock | null = null;
  private mapSeed: number | null = null;
  private width: number | null = null;
  private height: number | null = null;
  /** Snapshot d'ouverture, servi au premier joueur puis oublié. */
  private restore: RoomRestore | null = null;
  /** Prochain tick où réclamer un snapshot de conservation. */
  private nextKeepTick = Number.POSITIVE_INFINITY;
  /** Dernier hôte annoncé par `onHostReady`, pour ne pas le réannoncer. */
  private readyHost: PlayerId | null = null;
  /**
   * Joueurs actuellement identifiés comme déviants (leur dernier hash connu
   * diverge de la majorité, `HashLedger.outliers`). Vide ⇒ la salle peut
   * revenir de `desynced` à `running` (docs/protocol.md §7).
   */
  private readonly deviating = new Set<PlayerId>();
  /**
   * Dernier tick auquel une resynchronisation (automatique ou manuelle) a été
   * déclenchée pour un joueur : sert de cooldown, qu'elle vienne de l'auto-
   * réparation ou d'un `resync` explicite (`RESYNC_COOLDOWN_TICKS`).
   */
  private readonly lastResyncAt = new Map<PlayerId, number>();

  constructor(options: RoomOptions) {
    this.name = options.name;
    this.tickRate = options.tickRate ?? TICK_RATE;
    this.bundleTicks = options.bundleTicks ?? BUNDLE_TICKS;
    this.maxPlayersLimit = options.maxPlayers ?? MAX_PLAYERS;
    this.now = options.now ?? Date.now;
    this.createdAtValue = options.createdAt ?? this.now();
    this.frozenTicks = options.frozenTicks;
    this.startClock = options.startClock ?? defaultClock;
    this.log = options.log ?? ((line) => console.log(line));
    this.tile = options.tile ?? null;
    this.dayScaleValue = options.dayScale ?? DEFAULT_DAY_SCALE;
    if (!isDayScale(this.dayScaleValue)) {
      throw new RangeError(`dayScale doit être un entier dans [${DAY_SCALE_MIN}, ${DAY_SCALE_MAX}]`);
    }
    this.hasReceipt = options.hasReceipt;
    this.onBundle = options.onBundle;
    this.onSnapshot = options.onSnapshot ?? null;
    this.onHostReady = options.onHostReady ?? null;
    this.takePendingTraders = options.takePendingTraders ?? null;
    this.snapshotEveryTicks = options.snapshotEveryTicks ?? SNAPSHOT_EVERY_TICKS;
    if (!Number.isInteger(this.snapshotEveryTicks) || this.snapshotEveryTicks < 1) {
      throw new RangeError("snapshotEveryTicks doit être un entier >= 1");
    }
    this.history = new BundleHistory(options.maxHistoryBundles ?? MAX_HISTORY_BUNDLES);
    this.scheduler = new Scheduler({ bundleTicks: this.bundleTicks });

    if (this.tile !== null) {
      // La graine d'une case est imposée : le `start` de l'hôte ne la choisit pas.
      this.mapSeed = this.tile.seed;
    }
    if (options.restore !== undefined) {
      if (this.tile === null && options.restore.seed === undefined) {
        throw new Error("restore exige une salle de case ou une graine sauvegardée");
      }
      this.mapSeed ??= options.restore.seed ?? null;
      // Reprise : la salle est déjà en jeu, l'horloge repart du tick du
      // snapshot et l'historique repart vide (pas de rejeu).
      this.restore = options.restore;
      this.roomState = "running";
      this.width = options.restore.width;
      this.height = options.restore.height;
      this.scheduler = new Scheduler({ bundleTicks: this.bundleTicks, startTick: options.restore.tick });
      this.nextKeepTick = options.restore.tick + this.snapshotEveryTicks;
    }
  }

  get state(): RoomState {
    return this.roomState;
  }

  /** Case du globe portée par la salle, `null` pour une salle simple. */
  get tileId(): number | null {
    return this.tile?.id ?? null;
  }

  /** Échelle du jour imposée à cette salle (voir `RoomOptions.dayScale`). */
  get dayScale(): number {
    return this.dayScaleValue;
  }

  /** Prochain tick que le serveur planifiera. 0 tant que la salle est en lobby. */
  get tick(): number {
    return this.scheduler.nextBundleFrom;
  }

  get playerCount(): number {
    return this.players.length;
  }

  /** Joueurs tolérés dans cette salle, pour `GET /rooms` (`docs/protocol.md` §2). */
  get maxPlayers(): number {
    return this.maxPlayersLimit;
  }

  get isEmpty(): boolean {
    return this.players.length === 0;
  }

  get isFull(): boolean {
    return this.players.length >= this.maxPlayersLimit;
  }

  get host(): PlayerId | null {
    return this.hostId;
  }

  /**
   * Graine de la carte, `null` tant qu'une salle simple n'a pas démarré (une
   * salle « case » la connaît dès la construction, imposée par le serveur
   * monde). Pas un secret : elle part de toute façon dans `start` à tous les
   * joueurs de la salle (`docs/protocol.md` §3.2) ; exposée aussi par
   * `GET /rooms`.
   */
  get seed(): number | null {
    return this.mapSeed;
  }

  /** Horodatage de création de cet objet salle. Voir `createdAtValue`. */
  get createdAt(): number {
    return this.createdAtValue;
  }

  /** Période d'émission d'un bundle, en millisecondes réelles. */
  get bundleIntervalMs(): number {
    return (1000 / this.tickRate) * this.bundleTicks;
  }

  /**
   * Ajoute un joueur. Renvoie son identifiant, ou `null` si la salle est
   * pleine. Le premier arrivé devient host. Un joueur qui arrive en cours de
   * partie déclenche une demande de snapshot au host et ne reçoit aucun bundle
   * avant de l'avoir reçu.
   */
  join(name: string, send: Sender, resume?: JoinMessage["siteResume"]): PlayerId | null {
    if (this.isFull) {
      return null;
    }
    const player: RoomPlayer = {
      id: this.nextPlayerId++,
      name,
      send,
      resume: resume && this.siteKeys.has(resume.key) ? resume : undefined,
      synced: this.roomState === "lobby",
    };
    this.players.push(player);
    this.hostId ??= player.id;

    this.sendTo(player, {
      type: "welcome",
      protocol: PROTOCOL_VERSION,
      playerId: player.id,
      foundedAt: this.tile?.foundedAt ?? this.createdAt,
      isHost: player.id === this.hostId,
      players: this.playerList(),
      state: this.roomState,
      tick: this.tick,
      ...(this.mapSeed !== null && this.width !== null && this.height !== null
        ? { seed: this.mapSeed, width: this.width, height: this.height }
        : {}),
    });
    this.log(`[${this.name}] joueur ${player.id} (${name}) rejoint — ${this.players.length} présent(s)`);
    this.broadcastPlayers();

    if (!player.synced) {
      const opening = this.restore;
      if (opening !== null && this.players.length === 1) {
        // Réouverture d'une colonie : le serveur a l'état, l'hôte n'a rien à
        // fournir. Aucun bundle à rejouer, l'historique repart de ce tick.
        // `frozenTicks` n'est transporté que s'il y a du temps à rattraper :
        // c'est à ce joueur, qui est l'hôte, d'émettre l'avance rapide.
        const frozenTicks = this.frozenTicks?.() ?? opening.frozenTicks ?? 0;
        this.thawing = frozenTicks > 0;
        const pendingTraders = opening.pendingTraders ?? 0;
        this.sendTo(player, {
          type: "snapshot",
          tick: opening.tick,
          data: opening.data,
          ...(frozenTicks > 0 ? { frozenTicks } : {}),
          ...(pendingTraders > 0 ? { pendingTraders } : {}),
          // Toujours présente si le serveur monde l'a fournie : elle n'a pas
          // de valeur « rien à faire » — le défaut lui-même est une consigne
          // (docs/protocol.md §14).
          ...(opening.goodwill !== undefined ? { goodwill: opening.goodwill } : {}),
          // Le biome de la case, lu sur la salle et non sur la réouverture :
          // il appartient à la case, pas à l'instant où la colonie se réveille
          // (docs/protocol.md §11.6). Purement informatif ici — le sim que
          // `data` restaure porte déjà sa carte — mais il évite au HUD
          // d'attendre la première frame pour nommer le biome.
          ...(this.tile?.biome !== undefined ? { biome: this.tile.biome } : {}),
          // Informative aussi : le sim que `data` restaure porte déjà son
          // échelle (elle est dans le snapshot, `docs/time.md`). Elle voyage
          // pour que le HUD et le diagnostic sachent à quel rythme la partie
          // tourne sans attendre la première frame.
          ...(this.dayScaleValue === DEFAULT_DAY_SCALE ? {} : { dayScale: this.dayScaleValue }),
        });
        player.synced = true;
        this.restore = null;
        this.log(
          `[${this.name}] rouverte au tick ${opening.tick} depuis un snapshot conservé (${opening.data.length} octets` +
            `${frozenTicks > 0 ? `, ${frozenTicks} ticks gelés à rattraper` : ""})`,
        );
      } else {
        this.requestSnapshotFor(player.id);
      }
    }
    // Une salle rouverte n'a pas eu de `start` : son horloge démarre à la
    // première arrivée.
    if (this.isRunning() && this.stopClock === null) {
      this.stopClock = this.startClock(() => this.emitBundle(), this.bundleIntervalMs);
    }
    this.notifyHostReady();
    return player.id;
  }

  /** Retire un joueur, réattribue le host si besoin. */
  leave(id: PlayerId): void {
    const index = this.players.findIndex((p) => p.id === id);
    if (index < 0) {
      return;
    }
    const [player] = this.players.splice(index, 1);
    this.scheduler.dropPlayer(id);
    this.ledger.removePlayer(id);
    this.deviating.delete(id);
    this.lastResyncAt.delete(id);
    this.log(`[${this.name}] joueur ${id} (${player!.name}) part — ${this.players.length} restant(s)`);

    if (this.hostId === id) {
      this.hostId = this.players[0]?.id ?? null;
      if (this.hostId !== null) {
        this.log(`[${this.name}] nouveau host : joueur ${this.hostId}`);
        // Les joueurs encore en attente doivent être servis par le nouveau host.
        for (const waiting of this.players) {
          if (!waiting.synced) {
            this.requestSnapshotFor(waiting.id);
          }
        }
      }
    }
    this.broadcastPlayers();
    this.notifyHostReady();
    // Le départ d'un déviant peut suffire à vider `deviating` : la salle sort
    // alors de `desynced` sans qu'un `resynced` ait de sens pour lui.
    if (this.deviating.size === 0 && this.roomState === "desynced") {
      this.roomState = "running";
      this.ledger.rearm();
    }
    if (this.isEmpty) {
      this.stop();
    }
  }

  /** Traite un message validé. Les erreurs sont renvoyées à l'émetteur. */
  handle(id: PlayerId, message: ClientMessage): void {
    const player = this.players.find((p) => p.id === id);
    if (player === undefined) {
      return;
    }
    switch (message.type) {
      case "join":
        // Le serveur filtre ce cas en amont (une connexion = une salle).
        this.fail(player, "already_joined", "déjà dans une salle");
        return;
      case "start":
        this.handleStart(player, message.seed, message.width, message.height);
        return;
      case "command":
        if (!this.isRunning()) {
          this.fail(player, "not_running", "la salle n'a pas démarré");
          return;
        }
        // Relayée, une trame illisible arriverait chez tous les clients.
        if (!isWellFormedCommand(message.payload, this.width!, this.height!, this.dayScaleValue)) {
          this.fail(player, "bad_command", "commande illisible, non relayée");
          return;
        }
        if (message.receipt) {
          const id = message.receipt;
          if (this.recentOrders.has(id) || this.hasReceipt?.(id)) return;
          if (message.siteKey) {
            const key = message.siteKey;
            if (this.siteKeys.has(key)) return;
            this.siteKeys.set(key, { player: player.id, receipt: id, at: this.now() });
            if (this.siteKeys.size > 64) this.siteKeys.delete(this.siteKeys.keys().next().value!);
          }
          this.recentOrders.add(id);
          if (this.recentOrders.size > 256) this.recentOrders.delete(this.recentOrders.values().next().value!);
        }
        this.scheduler.submit(player.id, message.payload, this.now(), message.receipt);
        return;
      case "hash":
        if (!this.isRunning()) {
          this.fail(player, "not_running", "la salle n'a pas démarré");
          return;
        }
        this.handleHash(player.id, message.tick, message.hash);
        return;
      case "snapshot":
        this.handleSnapshot(player, message.tick, message.data, message.forPlayer);
        return;
      case "ping":
        this.sendTo(player, { type: "pong" });
        return;
      case "pong":
        return;
      case "resync":
        this.handleResync(player);
        return;
      case "aid_order":
      case "world_join":
      case "settle":
      case "visit":
      case "abandon":
      case "world_leave":
      case "caravan_depart":
      case "caravan_cancel":
      case "caravan_delivered":
      case "goodwill_report":
        // Les actions de monde sont traitées par le serveur avant d'atteindre
        // une salle : en arriver ici est un bug de câblage. `goodwill_report`
        // en fait partie bien qu'il parle d'une salle — c'est le serveur qui
        // sait à quel joueur du monde créditer la réputation (§14).
        this.fail(player, "bad_message", "action de monde adressée à une salle");
        return;
    }
  }

  /**
   * Envoie un message à l'hôte, s'il y en a un. Renvoie faux sinon : au
   * serveur de réessayer plus tard (c'est ce que fait `onHostReady`).
   */
  sendToHost(message: ServerMessage): boolean {
    const host = this.players.find((p) => p.id === this.hostId);
    if (host === undefined) {
      return false;
    }
    this.sendTo(host, message);
    return true;
  }

  /** Arrête l'horloge. À appeler quand la salle est détruite. */
  stop(): void {
    this.siteKeys.clear();
    if (this.stopClock !== null) {
      this.stopClock();
      this.stopClock = null;
      this.log(`[${this.name}] horloge arrêtée au tick ${this.tick}`);
    }
  }

  // --- Interne ---

  private isRunning(): boolean {
    return this.roomState === "running" || this.roomState === "desynced";
  }

  /**
   * Annonce l'hôte au serveur monde, une seule fois par hôte : à l'entrée en
   * jeu (`start` ou réouverture depuis un snapshot) et à chaque changement
   * d'hôte. Une salle en `lobby` n'a pas de sim, donc rien à recevoir.
   */
  private notifyHostReady(): void {
    if (!this.isRunning() || this.hostId === null || this.hostId === this.readyHost) {
      return;
    }
    this.readyHost = this.hostId;
    this.onHostReady?.(this.hostId);
  }

  private handleStart(player: RoomPlayer, seed: number, width: number, height: number): void {
    if (player.id !== this.hostId) {
      this.fail(player, "not_host", "seul le host peut démarrer");
      return;
    }
    if (this.roomState !== "lobby") {
      this.fail(player, "already_running", "la salle a déjà démarré");
      return;
    }
    // Dans une salle « case », la graine appartient à la case : le `seed`
    // annoncé par l'hôte est ignoré et c'est celui du serveur qui est diffusé.
    const effectiveSeed = this.tile === null ? seed : this.tile.seed;
    this.mapSeed = effectiveSeed;
    this.width = width;
    this.height = height;
    this.roomState = "running";
    this.scheduler = new Scheduler({ bundleTicks: this.bundleTicks });
    this.history.clear();
    this.nextKeepTick = this.onSnapshot === null ? Number.POSITIVE_INFINITY : this.snapshotEveryTicks;
    for (const p of this.players) {
      p.synced = true;
    }
    // Pris **avant** la diffusion : `notifyHostReady`, plus bas, ne doit plus
    // en trouver un seul (docs/protocol.md §13, pas de double livraison).
    const pendingTraders = this.takePendingTraders?.() ?? 0;
    this.broadcast({
      type: "start",
      seed: effectiveSeed,
      width,
      height,
      tick: 0,
      ...(this.tile?.climate !== undefined ? { climate: this.tile.climate } : {}),
      ...(this.tile?.dayOfYear !== undefined ? { dayOfYear: this.tile.dayOfYear } : {}),
      // Le biome, lui, n'est pas une consigne à émettre : chaque client
      // construit son sim avec (docs/protocol.md §3.2), hôte comme invité.
      ...(this.tile?.biome !== undefined ? { biome: this.tile.biome } : {}),
      // L'échelle du jour est du même bois que le biome — construite, pas
      // commandée — mais elle vaut pour **toute** salle, pas seulement une
      // case du globe. Omise à 1 : le message d'une partie rapide reste celui
      // d'avant l'échelle.
      ...(this.dayScaleValue === DEFAULT_DAY_SCALE ? {} : { dayScale: this.dayScaleValue }),
      ...(pendingTraders > 0 ? { pendingTraders } : {}),
      ...(this.tile?.goodwill !== undefined ? { goodwill: this.tile.goodwill } : {}),
    });
    this.log(
      `[${this.name}] démarrage — seed ${effectiveSeed}${this.tile === null ? "" : " (imposé par la case)"}, carte ${width}x${height}, ${this.players.length} joueur(s)`,
    );
    this.stopClock = this.startClock(() => this.emitBundle(), this.bundleIntervalMs);
    // La carte existe enfin : une caravane arrivée pendant le lobby peut être
    // livrée à l'hôte.
    this.notifyHostReady();
  }

  /** Identifiant réservé, indépendant des départs de joueurs. */
  aidBlocked: "orders" | "room" | undefined;
  private receiptTick = Infinity;
  private waitingStock = false;
  private thawing = false;

  get readyForAid() { return this.isRunning() && this.host !== null && !this.thawing; }

  /** Réessayer si un checkpoint demandé pendant une écriture est déjà périmé. */
  prepareAid(): void {
    this.receiptTick = this.tick + 15;
    this.requestKeepSnapshot();
  }

  // Le rappel ne décale pas la vérification de la sortie en cours.
  recallGuard(payload: Uint8Array, until: number) {
    if (this.tick + this.bundleTicks > until) return false;
    this.scheduler.submit(0xffffffff, payload, this.now());
    return true;
  }

  submitAid(payload: Uint8Array, duration = 1): number {
    const tick = this.scheduler.submit(0xffffffff, payload, this.now());
    this.waitingStock = duration === 1;
    this.receiptTick = tick + duration - 1;
    return this.receiptTick;
  }

  receivedAid(): void {
    this.waitingStock = false;
    this.receiptTick = Infinity;
  }

  private savingBundle = false;

  private emitBundle(): void {
    if (this.savingBundle) return;
    const bundle = this.scheduler.emitBundle(this.waitingStock ? 0xffffffff : undefined);
    const saved = this.onBundle?.(bundle);
    if (saved) {
      this.savingBundle = true;
      void saved.then(ok => {
        this.savingBundle = false;
        if (ok && this.stopClock !== null) this.publishBundle(bundle);
        else this.stop();
      });
      return;
    }
    this.publishBundle(bundle);
  }

  private publishBundle(bundle: Bundle): void {
    // Une caisse déposée avant FastForward vieillirait pendant le gel.
    if (this.thawing && bundle.ticks.some(t => t.commands.some(c => c.payload[0] === 12))) {
      this.thawing = false;
    }
    if (this.siteKeys.size) {
      const now = this.now();
      for (const [key, order] of this.siteKeys) {
        if (now - order.at <= 10000) break;
        this.siteKeys.delete(key);
      }
    }
    this.history.push(bundle);
    const message: ServerMessage = { type: "bundle", ...bundle };
    const text = encodeMessage(message);
    for (const player of this.players) {
      if (player.synced) {
        player.send(text);
      }
    }
    if (bundle.to >= this.receiptTick) {
      this.receiptTick = bundle.to + 15;
      this.requestKeepSnapshot();
    } else if (bundle.to >= this.nextKeepTick) {
      while (this.nextKeepTick <= bundle.to) {
        this.nextKeepTick += this.snapshotEveryTicks;
      }
      this.requestKeepSnapshot();
    }
  }

  /**
   * Réclame à l'hôte l'état de la colonie, pour conservation. `forPlayer` vaut
   * `NO_PLAYER` : personne n'attend ce snapshot, il est destiné au serveur.
   */
  requestKeepSnapshot(): void {
    const host = this.players.find((p) => p.id === this.hostId);
    if (host === undefined || this.onSnapshot === null) {
      return;
    }
    this.sendTo(host, { type: "request_snapshot", forPlayer: NO_PLAYER });
  }

  private handleHash(id: PlayerId, tick: number, hash: string): void {
    const pair = this.players.length === 2;
    if (pair && tick <= this.lastPairTick) return;
    const report = this.ledger.report(id, tick, hash);
    const hashes = this.ledger.hashesAt(tick);
    // À deux, l'hôte est la seule source de snapshot. Attendre les deux
    // valeurs, quel que soit leur ordre et sans anticiper un vote à trois.
    const reference = pair && this.hostId !== null && Object.keys(hashes).length === 2
      ? hashes[this.hostId] : undefined;
    if (reference !== undefined) this.lastPairTick = tick;
    if (report !== null) {
      this.siteKeys.clear();
      this.roomState = "desynced";
      const outliers = reference === undefined ? this.ledger.outliers(report.tick)
        : this.players.filter(p => hashes[p.id] !== reference).map(p => p.id);
      this.broadcast({
        type: "desync",
        tick: report.tick,
        hashes: report.hashes,
        ...(outliers.length > 0 ? { outliers } : {}),
      });
      const detail = Object.entries(report.hashes)
        .map(([player, value]) => `${player}=${value}`)
        .join(" ");
      this.log(`[${this.name}] DÉSYNC au tick ${tick} — ${detail}`);
    }
    // Indépendant du signalement « premier écart » ci-dessus (qui ne se
    // produit qu'une fois par épisode) : à chaque hash reçu, on
    // regarde si une majorité se dégage pour ce tick, pour réparer les
    // déviants et détecter un retour à la normale (docs/protocol.md §7).
    this.reconcileHashMajority(tick, reference);
  }

  /**
   * Compare le hash annoncé par chaque joueur à la majorité connue pour ce
   * tick (`HashLedger.majorityHash`, `null` tant qu'on n'a pas au moins trois
   * hashes). Un nouveau déviant déclenche une resynchronisation automatique
   * (sauf l'hôte : v1 le prend pour référence, rien à corriger) ; un déviant
   * dont le hash concorde de nouveau émet `resynced` et peut sortir la salle
   * de `desynced` si plus personne ne dévie.
   */
  private reconcileHashMajority(tick: number, reference?: string): void {
    const majority = reference ?? this.ledger.majorityHash(tick);
    if (majority === null) {
      return;
    }
    const hashes = this.ledger.hashesAt(tick);
    for (const key of Object.keys(hashes)) {
      const player = Number(key) as PlayerId;
      if (hashes[player] !== majority) {
        this.deviating.add(player);
        this.siteKeys.clear();
        this.roomState = "desynced";
        if (player !== this.hostId) {
          this.tryAutoResync(player, tick);
        }
      } else if (this.deviating.delete(player)) {
        this.broadcast({ type: "resynced", player, tick });
        this.log(`[${this.name}] joueur ${player} resynchronisé au tick ${tick}`);
      }
    }
    if (this.deviating.size === 0 && this.roomState === "desynced") {
      this.roomState = "running";
      this.ledger.rearm();
      this.log(`[${this.name}] plus aucun déviant connu — sortie de l'état desynced`);
    }
  }

  /**
   * Déclenche, pour un déviant, le même mécanisme que pour un rejoignant
   * (`requestSnapshotFor`) : l'hôte recevra `request_snapshot { forPlayer }` et
   * répondra par `snapshot`, rejoué depuis ce tick. Borné par
   * `RESYNC_COOLDOWN_TICKS` par joueur, qu'il s'agisse d'une tentative
   * automatique ou d'un `resync` manuel précédent : pas de tempête de
   * demandes tant que la précédente n'a pas eu le temps d'aboutir.
   */
  private tryAutoResync(player: PlayerId, tick: number): void {
    const last = this.lastResyncAt.get(player);
    if (last !== undefined && tick - last < RESYNC_COOLDOWN_TICKS) {
      return;
    }
    const target = this.players.find((p) => p.id === player);
    if (target === undefined) {
      return;
    }
    this.lastResyncAt.set(player, tick);
    target.synced = false;
    this.requestSnapshotFor(player);
    this.log(`[${this.name}] resynchronisation automatique déclenchée pour le joueur ${player} au tick ${tick}`);
  }

  /**
   * `resync` manuel : un joueur demande explicitement un snapshot frais de
   * l'hôte. Refusé pour l'hôte lui-même (`host_cannot_resync`, v1 : il fait
   * référence) et soumis au même cooldown que l'auto-réparation
   * (`resync_cooldown`).
   */
  private handleResync(player: RoomPlayer): void {
    if (!this.isRunning()) {
      this.fail(player, "not_running", "la salle n'a pas démarré");
      return;
    }
    if (player.id === this.hostId) {
      this.fail(player, "host_cannot_resync", "l'hôte fait référence, il ne peut pas se resynchroniser");
      return;
    }
    const last = this.lastResyncAt.get(player.id);
    if (last !== undefined && this.tick - last < RESYNC_COOLDOWN_TICKS) {
      this.fail(player, "resync_cooldown", "une resynchronisation vient déjà d'être déclenchée pour ce joueur");
      return;
    }
    this.lastResyncAt.set(player.id, this.tick);
    player.synced = false;
    this.requestSnapshotFor(player.id);
    this.log(`[${this.name}] resynchronisation manuelle demandée par le joueur ${player.id}`);
  }

  private requestSnapshotFor(id: PlayerId): void {
    const host = this.players.find((p) => p.id === this.hostId);
    const target = this.players.find((p) => p.id === id);
    if (host === undefined || target === undefined) {
      return;
    }
    if (host.id === id) {
      // Personne d'autre ne peut fournir l'état : cas impossible tant que le
      // serveur détruit les salles vides, on trace au cas où.
      this.fail(target, "no_host", "aucun host pour fournir un snapshot");
      return;
    }
    this.sendTo(host, { type: "request_snapshot", forPlayer: id });
    this.log(`[${this.name}] snapshot demandé au host ${host.id} pour le joueur ${id}`);
  }

  private handleSnapshot(
    player: RoomPlayer,
    tick: number,
    data: Uint8Array,
    forPlayer: PlayerId | undefined,
  ): void {
    if (!this.isRunning()) {
      this.fail(player, "not_running", "la salle n'a pas démarré");
      return;
    }
    if (player.id !== this.hostId) {
      this.fail(player, "not_host", "seul le host fournit les snapshots");
      return;
    }
    if (
      (this.tile === null || forPlayer === undefined) &&
      this.onSnapshot !== null &&
      this.width !== null &&
      this.height !== null
    ) {
      // Conserve aussi les snapshots ciblés des salles nommées : l'hôte
      // vient de fournir un état utilisable, sans sollicitation supplémentaire.
      // Le routage vers les rejoignants reste indépendant, juste en dessous.
      this.onSnapshot({ tick, data, width: this.width, height: this.height });
      this.log(`[${this.name}] snapshot conservé au tick ${tick} (${data.length} octets)`);
    }
    const targets =
      forPlayer === undefined
        ? this.players.filter((p) => !p.synced)
        : this.players.filter((p) => p.id === forPlayer && !p.synced);
    if (targets.length === 0) {
      return;
    }
    const snapshot = encodeMessage({ type: "snapshot", tick, data });
    for (const target of targets) {
      if (!this.history.covers(tick)) {
        this.fail(target, "history_gap", `snapshot au tick ${tick} trop ancien pour être rattrapé`);
        this.log(`[${this.name}] snapshot du tick ${tick} hors historique pour le joueur ${target.id}`);
        continue;
      }
      const siteHistory = this.siteHistory(target, tick);
      target.send(siteHistory ? encodeMessage({ type: "snapshot", tick, data, siteHistory }) : snapshot);
      const replay = this.history.since(tick);
      for (const bundle of replay) {
        target.send(encodeMessage({ type: "bundle", ...bundle }));
      }
      target.synced = true;
      this.log(
        `[${this.name}] joueur ${target.id} rattrapé depuis le tick ${tick} (${data.length} octets, ${replay.length} bundle(s) rejoué(s))`,
      );
    }
  }

  private siteHistory(target: RoomPlayer, tick: number): Bundle | undefined {
    const resume = target.resume;
    target.resume = undefined;
    if (!resume || this.roomState !== "running") return;
    const { key, from } = resume;
    const order = this.siteKeys.get(key);
    this.siteKeys.delete(key);
    if (!order || this.now() - order.at > 10000 || tick <= from || tick - from > SITE_HISTORY_TICKS) return;
    let next = from;
    let matches = 0;
    let budget = 16384;
    const ticks: Bundle["ticks"][number][] = [];
    for (const bundle of this.history.since(from)) {
      if (bundle.from > next || bundle.to < next) return;
      for (const row of bundle.ticks) {
        if (row.tick < from || row.tick >= tick) continue;
        for (const c of row.commands) {
          budget -= c.payload.length + 96;
          if (budget < 0 || c.payload[0] === 12) return;
          if (c.receipt === order.receipt && c.player === order.player) matches++;
        }
        // Les autres reçus ne sont pas nécessaires au calcul.
        if (row.commands.length) ticks.push({
          tick: row.tick,
          commands: row.commands.map(c => c.player === order.player && c.receipt === order.receipt
            ? c : { player: c.player, payload: c.payload }),
        });
      }
      next = bundle.to + 1;
      if (next >= tick) break;
    }
    if (next >= tick && matches === 1) return { from, to: tick - 1, ticks };
  }

  private playerList(): PlayerInfo[] {
    return this.players.map((p) => ({ id: p.id, name: p.name }));
  }

  private broadcastPlayers(): void {
    this.broadcast({ type: "players", players: this.playerList(), hostId: this.hostId });
  }

  private broadcast(message: ServerMessage): void {
    const text = encodeMessage(message);
    for (const player of this.players) {
      player.send(text);
    }
  }

  private sendTo(player: RoomPlayer, message: ServerMessage): void {
    player.send(encodeMessage(message));
  }

  private fail(player: RoomPlayer, code: ErrorCode, message: string): void {
    this.sendTo(player, { type: "error", code, message });
  }
}
