/**
 * Le lockstep du client, éprouvé contre le **vrai** serveur relais
 * (`apps/server`) sur un port éphémère et de vrais WebSockets.
 *
 * Le sim est remplacé par un `FakeSim` déterministe : ce qui est vérifié ici
 * est la couche réseau, pas le gameplay. Un `FakeSim` retient la suite exacte
 * des `(tick, commande)` qu'on lui a appliquées et en dérive son hash : deux
 * clients convergents ont donc la même suite et le même hash, et un client
 * saboté est repéré par le serveur.
 *
 * Horloge : les salles tournent à `tickRate` 600 (un bundle toutes les 5 ms au
 * lieu de 50) pour atteindre le tick 300 — période d'envoi des hashes — en une
 * demi-seconde. Rien d'autre ne change : le client est piloté par les messages,
 * pas par une horloge.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { PROTOCOL_VERSION, encodeMessage, type ServerMessage } from "@rimlike/protocol";

import { startServer, type RunningServer } from "../../server/src/server.js";
import { LockstepClient, MAX_ROOM_FULL, type LockstepError, type LockstepState } from "../src/net/LockstepClient";
import type { SimLike } from "../src/net/SimLike";
import { ReconnectingTransport, type Transport } from "../src/net/Transport";
import { WsTransport } from "../src/net/WsTransport";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const bytes = (...values: number[]): Uint8Array => new Uint8Array(values);

const hex = (data: Uint8Array): string => Array.from(data, (b) => b.toString(16).padStart(2, "0")).join("");

/** FNV-1a 32 bits, en hexadécimal : un hash d'état à peu de frais. */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

interface FakeState {
  seed: number;
  tick: number;
  /** `tick:octets` par commande appliquée, dans l'ordre. */
  applied: string[];
}

/**
 * Sim déterministe et sans WASM : son état est la suite des commandes
 * appliquées et le tick courant. `salt` sert à fabriquer un client saboté,
 * dont le hash diffère à état égal.
 */
class FakeSim implements SimLike {
  private constructor(
    private readonly inner: FakeState,
    private readonly salt: string,
  ) {}

  static fresh(seed: number, salt = ""): FakeSim {
    return new FakeSim({ seed, tick: 0, applied: [] }, salt);
  }

  static fromSnapshot(data: Uint8Array, salt = ""): FakeSim {
    return new FakeSim(JSON.parse(new TextDecoder().decode(data)) as FakeState, salt);
  }

  tick(): number {
    return this.inner.tick;
  }

  step(n: number): void {
    this.inner.tick += n;
  }

  applyEncoded(data: Uint8Array): void {
    // Comme `WasmSim.apply_encoded` devant une trame illisible.
    if (data[0] === 0xee) throw new Error("commande illisible");
    this.inner.applied.push(`${this.inner.tick}:${hex(data)}`);
  }

  hash(): string {
    return fnv1a(`${this.salt}|${this.inner.seed}|${this.inner.tick}|${this.inner.applied.join(",")}`);
  }

  snapshot(): Uint8Array {
    return new TextEncoder().encode(JSON.stringify(this.inner));
  }

  /** Suite des `(tick, commande)` appliqués : la comparaison qui compte. */
  trace(): readonly string[] {
    return this.inner.applied;
  }
}

/** Un client, son transport et ce que ses callbacks ont vu. */
interface Session {
  readonly name: string;
  readonly client: LockstepClient;
  readonly states: LockstepState[];
  readonly errors: LockstepError[];
  fake(): FakeSim;
  /** Nombre de fois où `restoreSim` a été appelé (rejoint initial ou resync). */
  restoreCount(): number;
}

let server: RunningServer;
const sessions: Session[] = [];

async function join(room: string, name: string, salt = ""): Promise<Session> {
  const transport = await WsTransport.connect(server.url);
  const states: LockstepState[] = [];
  const errors: LockstepError[] = [];
  let restores = 0;
  const client = new LockstepClient({
    transport,
    createSim: (seed) => Promise.resolve(FakeSim.fresh(seed, salt)),
    restoreSim: (data) => {
      restores += 1;
      return Promise.resolve(FakeSim.fromSnapshot(data, salt));
    },
    onState: (state) => states.push(state),
    onError: (error) => errors.push(error),
  });
  const session: Session = {
    name,
    client,
    states,
    errors,
    fake: () => {
      const sim = client.sim;
      if (sim === null) {
        throw new Error(`${name} n'a pas de sim`);
      }
      return sim as FakeSim;
    },
    restoreCount: () => restores,
  };
  sessions.push(session);
  client.join(room, name);
  return session;
}

/** Attend une condition, sans faire avancer les sims. */
async function waitFor(label: string, done: () => boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!done()) {
    if (Date.now() > deadline) {
      throw new Error(`délai dépassé en attendant : ${label}`);
    }
    await sleep(2);
  }
}

/**
 * Fait tourner les clients jusqu'à ce que `done` soit vrai, en pompant comme
 * le ferait la boucle de rendu (au plus 64 ticks par passage).
 */
async function pumpUntil(list: readonly Session[], label: string, done: () => boolean, timeoutMs = 8000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    for (const session of list) {
      session.client.pump(64);
    }
    if (done()) {
      return;
    }
    if (Date.now() > deadline) {
      throw new Error(`délai dépassé en attendant : ${label} (ticks ${list.map((s) => s.client.tick).join(", ")})`);
    }
    await sleep(2);
  }
}

const reachedTick = (list: readonly Session[], target: number) => (): boolean =>
  list.every((s) => s.client.tick >= target);

beforeEach(async () => {
  // Horloge accélérée : 3 ticks toutes les 5 ms au lieu de toutes les 50 ms.
  server = await startServer({ port: 0, log: () => {}, roomOptions: { tickRate: 600 } });
});

afterEach(async () => {
  for (const session of sessions) {
    session.client.close();
  }
  sessions.length = 0;
  await server.close();
});

describe("lockstep contre le vrai serveur", () => {
  it("garde deux clients au même état et à la même suite de commandes", async () => {
    const alice = await join("demo", "alice");
    await waitFor("alice en lobby", () => alice.client.state.phase === "lobby");
    expect(alice.client.state.isHost).toBe(true);

    const bob = await join("demo", "bob");
    await waitFor("deux joueurs annoncés", () => alice.client.state.players.length === 2);
    expect(bob.client.state.isHost).toBe(false);

    alice.client.startGame(4242, 32, 32);
    await waitFor("les deux sims créés", () => alice.client.sim !== null && bob.client.sim !== null);
    expect(alice.client.state.seed).toBe(4242);

    // Une commande n'est pas appliquée au clic : elle repasse par le serveur.
    alice.client.issue(bytes(23, 0xa1, 1));
    expect(alice.fake().trace()).toEqual([]);

    const both = [alice, bob] as const;
    await pumpUntil(both, "la commande d'alice revient", () => alice.fake().trace().length === 1);
    expect(bob.fake().trace().length).toBe(1);

    // Puis chacun joue, à des moments différents.
    bob.client.issue(bytes(23, 0xb1, 1));
    await pumpUntil(both, "tick 15 atteint", reachedTick(both, 15));
    bob.client.issue(bytes(23, 0xb2, 1));
    alice.client.issue(bytes(23, 0xa2, 1));

    await pumpUntil(
      both,
      "quatre commandes appliquées de part et d'autre",
      () => alice.fake().trace().length === 4 && bob.fake().trace().length === 4,
    );
    await pumpUntil(both, "tick 60 atteint", reachedTick(both, 60));

    expect(alice.fake().trace()).toEqual(bob.fake().trace());
    expect(alice.client.tick).toBe(bob.client.tick);
    expect(alice.fake().hash()).toBe(bob.fake().hash());
    expect(alice.errors).toEqual([]);
    expect(bob.errors).toEqual([]);
  });

  it("rattrape un joueur qui rejoint en cours par le snapshot du host", async () => {
    const alice = await join("demo", "alice");
    await waitFor("alice en lobby", () => alice.client.state.phase === "lobby");
    const bob = await join("demo", "bob");
    await waitFor("deux joueurs annoncés", () => alice.client.state.players.length === 2);

    alice.client.startGame(7, 32, 32);
    await waitFor("les deux sims créés", () => alice.client.sim !== null && bob.client.sim !== null);

    alice.client.issue(bytes(23, 0xa1, 1));
    const pair = [alice, bob] as const;
    await pumpUntil(pair, "tick 30 atteint", reachedTick(pair, 30));

    // Carol arrive : le host répond tout seul à `request_snapshot`.
    const carol = await join("demo", "carol");
    await pumpUntil(
      [alice, bob, carol],
      "carol restaurée depuis le snapshot",
      () => carol.client.sim !== null && carol.client.tick > 0,
    );
    expect(carol.client.state.phase).toBe("running");
    // Le rejeu part de l'état du host : la suite des commandes est déjà là.
    expect(carol.fake().trace()).toEqual(alice.fake().trace());

    bob.client.issue(bytes(23, 0xb1, 1));
    const all = [alice, bob, carol] as const;
    await pumpUntil(
      all,
      "la commande de bob vue par les trois",
      () => all.every((s) => s.fake().trace().length === 2),
    );
    const target = Math.max(...all.map((s) => s.client.tick)) + 15;
    await pumpUntil(all, `tick ${target} atteint`, reachedTick(all, target));

    expect(carol.fake().trace()).toEqual(alice.fake().trace());
    expect(carol.fake().hash()).toBe(alice.fake().hash());
    expect(bob.fake().hash()).toBe(alice.fake().hash());
    for (const session of all) {
      expect(session.errors).toEqual([]);
    }
  });

  it("resynchronise un joueur en cours de partie, sans attendre un point de contrôle", async () => {
    // Contrairement au rejoint (le sim n'existe pas encore côté carol), bob a
    // déjà un sim qui tourne depuis un moment : le `snapshot` de resync doit
    // être accepté **en cours de partie**, pas seulement à la connexion
    // initiale (docs/protocol.md §7 : `resetTo` doit vider la file de bundles
    // déjà appliqués, sans quoi d'anciens bundles seraient rejoués sur le
    // nouvel état).
    const alice = await join("demo", "alice");
    await waitFor("alice en lobby", () => alice.client.state.phase === "lobby");
    const bob = await join("demo", "bob");
    await waitFor("deux joueurs annoncés", () => alice.client.state.players.length === 2);

    alice.client.startGame(11, 32, 32);
    await waitFor("les deux sims créés", () => alice.client.sim !== null && bob.client.sim !== null);

    const both = [alice, bob] as const;
    alice.client.issue(bytes(23, 0xa1, 1));
    await pumpUntil(both, "tick 30 atteint", reachedTick(both, 30));

    // Aucun écart de hash ici : c'est une resynchronisation **manuelle**,
    // demandée sans raison particulière (le pire cas documenté est un
    // rattrapage inutile depuis un état déjà bon, §7).
    const restoresBefore = bob.restoreCount();
    bob.client.requestResync();
    await pumpUntil(
      both,
      "bob restauré par un nouveau snapshot (resync)",
      () => bob.restoreCount() > restoresBefore,
    );

    // La partie continue normalement après coup : pas de trou signalé, et les
    // deux convergent toujours vers la même suite de commandes.
    bob.client.issue(bytes(23, 0xb1, 1));
    const target = Math.max(alice.client.tick, bob.client.tick) + 30;
    await pumpUntil(both, `tick ${target} atteint`, reachedTick(both, target));

    expect(bob.fake().trace()).toEqual(alice.fake().trace());
    expect(bob.fake().hash()).toBe(alice.fake().hash());
    for (const session of both) {
      expect(session.errors.map((e) => e.code)).not.toContain("history_gap");
    }
  });

  it("fait remonter une désync à tout le monde quand un client dérive", async () => {
    const alice = await join("demo", "alice");
    await waitFor("alice en lobby", () => alice.client.state.phase === "lobby");
    // Même état, hash différent : exactement ce que le serveur doit voir.
    const bob = await join("demo", "bob", "saboté");
    await waitFor("deux joueurs annoncés", () => alice.client.state.players.length === 2);

    alice.client.startGame(1, 32, 32);
    await waitFor("les deux sims créés", () => alice.client.sim !== null && bob.client.sim !== null);

    const both = [alice, bob] as const;
    // Les hashes partent au premier multiple de HASH_EVERY_TICKS (300).
    await pumpUntil(both, "tick 300 atteint", reachedTick(both, 300), 10000);
    await pumpUntil(
      both,
      "désync signalée aux deux",
      () => alice.client.state.desync !== null && bob.client.state.desync !== null,
    );

    const desync = alice.client.state.desync!;
    expect(desync.tick).toBe(300);
    expect(Object.keys(desync.hashes).length).toBe(2);
    expect(new Set(Object.values(desync.hashes)).size).toBe(2);
    expect(server.room("demo")?.state).toBe("desynced");
    // L'état des deux reste identique : seul le hash annoncé diffère.
    expect(bob.fake().trace()).toEqual(alice.fake().trace());
  });

  it("désynchronise un menteur parmi trois clients puis le répare automatiquement, sans resync manuel", async () => {
    // Contrairement au test précédent (deux joueurs, jamais de majorité, §7),
    // une troisième copie honnête donne une majorité : le serveur désigne le
    // menteur comme déviant et déclenche tout seul la réparation par snapshot
    // de l'hôte (docs/protocol.md §7). `testHashOverride` fait mentir carol
    // sur le hash qu'elle annonce sans jamais faire diverger son sim : sa
    // trace de commandes reste, depuis le début, identique à celle des autres.
    const alice = await join("demo", "alice");
    await waitFor("alice en lobby", () => alice.client.state.phase === "lobby");
    const bob = await join("demo", "bob");
    await waitFor("deux joueurs annoncés", () => alice.client.state.players.length === 2);

    let lying = true;
    const carolTransport = await WsTransport.connect(server.url);
    const carolStates: LockstepState[] = [];
    const carolErrors: LockstepError[] = [];
    let carolRestores = 0;
    const carolClient = new LockstepClient({
      transport: carolTransport,
      createSim: (seed) => Promise.resolve(FakeSim.fresh(seed)),
      restoreSim: (data) => {
        carolRestores += 1;
        return Promise.resolve(FakeSim.fromSnapshot(data));
      },
      onState: (state) => carolStates.push(state),
      onError: (error) => carolErrors.push(error),
      // Un mensonge qui peut cesser : c'est ce qui permet de vérifier la
      // reconvergence, pas seulement la détection de la désync.
      testHashOverride: () => (lying ? "menteuse" : null),
    });
    const carol: Session = {
      name: "carol",
      client: carolClient,
      states: carolStates,
      errors: carolErrors,
      fake: () => {
        const sim = carolClient.sim;
        if (sim === null) throw new Error("carol n'a pas de sim");
        return sim as FakeSim;
      },
      restoreCount: () => carolRestores,
    };
    sessions.push(carol); // fermée par `afterEach`, comme les sessions de `join()`
    carolClient.join("demo", "carol");
    await waitFor("trois joueurs annoncés", () => alice.client.state.players.length === 3);

    alice.client.startGame(99, 32, 32);
    await waitFor(
      "les trois sims créés",
      () => alice.client.sim !== null && bob.client.sim !== null && carolClient.sim !== null,
    );

    const all = [alice, bob, carol] as const;
    // Capturé avant toute chance de réparation : la seule qui doit survenir
    // part de la désync provoquée par le mensonge, pas d'un rejoint ordinaire.
    const restoresBefore = carol.restoreCount();

    // Les hashes partent au premier multiple de HASH_EVERY_TICKS (300) ;
    // alice et bob s'accordent, carol ment : elle est seule minoritaire.
    await pumpUntil(all, "tick 300 atteint", reachedTick(all, 300), 10000);
    await pumpUntil(
      all,
      "désync signalée avec carol en déviante",
      () => alice.client.state.desync?.outliers?.includes(carolClient.state.playerId!) ?? false,
    );
    expect(server.room("demo")?.state).toBe("desynced");

    // Le mensonge cesse ici : au prochain point de contrôle, le hash réel de
    // carol (son état n'a jamais vraiment divergé) doit concorder avec la
    // majorité, que la réparation automatique ait déjà eu lieu ou non.
    lying = false;
    await pumpUntil(
      all,
      "carol restaurée par la réparation automatique du serveur",
      () => carol.restoreCount() > restoresBefore,
    );

    bob.client.issue(bytes(23, 0xb1, 1));
    // Un point de contrôle de plus, pour laisser carol annoncer un hash vrai.
    const target = Math.max(...all.map((s) => s.client.tick)) + 300;
    await pumpUntil(all, `tick ${target} atteint (point de contrôle suivant)`, reachedTick(all, target), 15000);
    await pumpUntil(
      all,
      "carol retirée des déviants (resynced)",
      () => !alice.client.state.outliers.includes(carolClient.state.playerId!),
    );

    expect(server.room("demo")?.state).toBe("running");
    expect(carol.fake().trace()).toEqual(alice.fake().trace());
    expect(carol.fake().hash()).toBe(alice.fake().hash());
    for (const session of all) {
      expect(session.errors.map((e) => e.code)).not.toContain("history_gap");
    }
  });

  it("bob se reconnecte après une coupure de socket et retrouve le même hash", async () => {
    const alice = await join("demo", "alice");
    await waitFor("alice en lobby", () => alice.client.state.phase === "lobby");

    // Bob, seul de la paire, passe par une `ReconnectingTransport` : sa
    // `WsTransport` peut être coupée sans `close()` (`simulateDrop`, un
    // `ws.terminate()`), ce qu'aucune fermeture volontaire ne déclenche.
    let bobRawTransport: WsTransport | null = null;
    const bobTransport = new ReconnectingTransport({
      factory: () => {
        const raw = new WsTransport(server.url);
        bobRawTransport = raw;
        return raw;
      },
      // Des délais courts : c'est un vrai serveur, mais le test n'a pas à
      // attendre une seconde pour une reconnexion locale.
      baseDelayMs: 20,
      maxDelayMs: 100,
    });
    const bobStates: LockstepState[] = [];
    const bobErrors: LockstepError[] = [];
    let bobRestores = 0;
    const bobClient = new LockstepClient({
      transport: bobTransport,
      createSim: (seed) => Promise.resolve(FakeSim.fresh(seed)),
      restoreSim: (data) => {
        bobRestores += 1;
        return Promise.resolve(FakeSim.fromSnapshot(data));
      },
      onState: (state) => bobStates.push(state),
      onError: (error) => bobErrors.push(error),
    });
    // Câblage attendu de `sim.worker.ts` : un `Transport` neuf prévient qu'il
    // faut rejouer `join`.
    bobTransport.onReconnect(() => bobClient.reconnect());
    const bob: Session = {
      name: "bob",
      client: bobClient,
      states: bobStates,
      errors: bobErrors,
      fake: () => {
        const sim = bobClient.sim;
        if (sim === null) throw new Error("bob n'a pas de sim");
        return sim as FakeSim;
      },
      restoreCount: () => bobRestores,
    };
    sessions.push(bob); // fermé par `afterEach`, comme les sessions de `join()`
    bobClient.join("demo", "bob");
    await waitFor("deux joueurs annoncés", () => alice.client.state.players.length === 2);

    alice.client.startGame(2024, 32, 32);
    await waitFor("les deux sims créés", () => alice.client.sim !== null && bob.client.sim !== null);

    const both = [alice, bob] as const;
    alice.client.issue(bytes(23, 0xa1, 1));
    await pumpUntil(both, "tick 30 atteint", reachedTick(both, 30));

    // La coupure : ni un `resync` ni un `leave`, une vraie perte de socket.
    // Bob la voit d'abord comme un rejoignant (§8) : le host (alice) lui sert
    // un snapshot sur `request_snapshot`, sans qu'on ait rien à faire ici.
    const restoresBefore = bob.restoreCount();
    bobRawTransport?.simulateDrop();
    await pumpUntil(
      both,
      "bob reconnecté et restauré depuis le snapshot d'alice",
      () => bob.restoreCount() > restoresBefore,
      8000,
    );
    expect(bob.client.state.phase).toBe("running");
    // La reconnexion a bien été suivie jusqu'au bout côté état exposé.
    expect(bob.states.some((s) => s.reconnecting)).toBe(true);
    expect(bob.client.state.reconnecting).toBe(false);
    expect(bob.client.state.lastReconnectAt).not.toBeNull();

    bob.client.issue(bytes(23, 0xb1, 1));
    const target = Math.max(alice.client.tick, bob.client.tick) + 30;
    await pumpUntil(both, `tick ${target} atteint`, reachedTick(both, target));

    expect(bob.fake().hash()).toBe(alice.fake().hash());
    expect(alice.errors).toEqual([]);
  });
});

/** Transport de laboratoire : on injecte les trames serveur à la main. */
class FakeTransport implements Transport {
  readonly sent: string[] = [];
  private message: ((text: string) => void) | null = null;
  private closed: (() => void) | null = null;

  send(text: string): void {
    this.sent.push(text);
  }

  onMessage(cb: (text: string) => void): void {
    this.message = cb;
  }

  onClose(cb: () => void): void {
    this.closed = cb;
  }

  close(): void {
    this.closed?.();
  }

  deliver(message: ServerMessage): void {
    this.message?.(encodeMessage(message));
  }
}

describe("file de bundles", () => {
  async function ready(): Promise<{ transport: FakeTransport; client: LockstepClient; errors: LockstepError[] }> {
    const transport = new FakeTransport();
    const errors: LockstepError[] = [];
    const client = new LockstepClient({
      transport,
      createSim: (seed) => Promise.resolve(FakeSim.fresh(seed)),
      restoreSim: (data) => Promise.resolve(FakeSim.fromSnapshot(data)),
      onError: (error) => errors.push(error),
    });
    client.join("demo", "alice");
    transport.deliver({
      type: "welcome",
      protocol: 1,
      playerId: 1,
      isHost: true,
      players: [{ id: 1, name: "alice" }],
      state: "lobby",
      tick: 0,
    });
    transport.deliver({ type: "start", seed: 5, width: 16, height: 16, tick: 0 });
    await waitFor("sim créé", () => client.sim !== null);
    return { transport, client, errors };
  }

  it("ne conclut qu’au pas du bon joueur, reçu et contenu, au rang décodé", async () => {
    const { transport, client } = await ready();
    const results: string[] = [];
    const payload = bytes(47, 5);
    const sim = client.sim!;
    sim.pendingLen = () => (sim as FakeSim).trace().length;
    sim.stepWithSite = (rank, plan) => {
      expect([rank, plan]).toEqual([3, 5]);
      sim.step(1);
      return "refused";
    };
    client.issueSite(payload, 5, result => results.push(result));
    const { receipt } = JSON.parse(transport.sent.at(-1)!);
    expect(receipt).toHaveLength(32);
    transport.deliver({ type: "bundle", from: 0, to: 2, ticks: [
      { tick: 1, commands: [
        { player: 2, receipt, payload },
        { player: 1, payload },
        { player: 1, receipt, payload: bytes(47, 6) },
        { player: 2, payload: bytes(0xee) },
        { player: 1, receipt, payload },
      ] },
    ] });
    client.pump(1);
    expect(results).toEqual([]);
    client.pump(2);
    expect(results).toEqual(["refused"]);
    expect(sim.tick()).toBe(3);
  });

  it("rend l'effet d'un ordre de secours à celui qui l'a donné, au bon rang, sans rien renvoyer", async () => {
    const { transport, client } = await ready();
    const sim = client.sim as FakeSim & SimLike, seen: string[] = [], asked: number[] = [];
    // Le premier ordre du pas passe, les suivants sont périmés, comme dans le moteur.
    sim.changes = () => { asked.push(sim.trace().length); return sim.trace().length === 0; };
    const mine = bytes(33, 1), late = bytes(33, 2);
    client.issue(mine, () => seen.push("mine"));
    client.issue(late, () => seen.push("late"));
    client.issue(bytes(33, 3)); // sans suivi
    transport.deliver({ type: "bundle", from: 0, to: 2, ticks: [{ tick: 1, commands: [
      { player: 1, payload: mine },
      { player: 2, payload: late },
      { player: 1, payload: late },
      { player: 1, payload: mine },
      { player: 1, payload: bytes(33, 3) },
    ] }] });
    client.pump(3);
    // Les mêmes octets venus de l'autre joueur, ou une seconde fois, ne comptent pas.
    expect([seen, asked]).toEqual([["mine"], [0, 2]]);
    expect(sim.trace()).toHaveLength(5);
    expect(transport.sent.filter((s) => JSON.parse(s).type === "command")).toHaveLength(3);
  });

  it("oublie les ordres de secours suivis à la reconnexion : ils restent sans preuve", async () => {
    const { transport, client } = await ready();
    const seen: string[] = [], payload = bytes(33, 1);
    client.sim!.changes = () => true;
    client.issue(payload, () => seen.push("effet"));
    client.reconnect();
    transport.deliver({ type: "bundle", from: 0, to: 2, ticks: [{ tick: 1, commands: [{ player: 1, payload }] }] });
    client.pump(3);
    expect(seen).toEqual([]);
    expect(transport.sent.filter((s) => JSON.parse(s).type === "command")).toHaveLength(1);
  });

  it("ne choisit pas entre deux occurrences identiques du même reçu", async () => {
    const { transport, client } = await ready();
    const results: string[] = [];
    const payload = bytes(47, 5);
    client.sim!.pendingLen = () => 0;
    client.sim!.stepWithSite = () => { client.sim!.step(1); return "moved"; };
    client.issueSite(payload, 5, result => results.push(result));
    const { receipt } = JSON.parse(transport.sent.at(-1)!);
    const command = { player: 1, receipt, payload };
    transport.deliver({ type: "bundle", from: 0, to: 2, ticks: [
      { tick: 0, commands: [command, command] },
    ] });
    client.pump(3);
    expect(results).toEqual(["unknown"]);
    expect(client.sim!.tick()).toBe(3);
  });

  it("expire sans réémettre pendant la reconnexion", async () => {
    const { transport, client } = await ready();
    const results: string[] = [];
    client.issueSite(bytes(47), 5, result => results.push(result));
    client.reconnect();
    client.forgetSite();
    expect(results).toEqual(["unknown"]);
    expect(transport.sent.filter(s => JSON.parse(s).type === "command")).toHaveLength(1);
  });

  it("signale un trou au lieu de sauter des ticks", async () => {
    const { transport, client, errors } = await ready();
    transport.deliver({ type: "bundle", from: 0, to: 2, ticks: [] });
    transport.deliver({ type: "bundle", from: 6, to: 8, ticks: [] });

    expect(errors.map((e) => e.code)).toEqual(["history_gap"]);
    // On exécute ce qu'on a, et on s'arrête net au bord du trou.
    expect(client.pump(64)).toBe(3);
    expect(client.tick).toBe(3);
    expect(errors.length).toBe(2);
    // La boucle de rendu repasse ici à chaque frame : pas de déluge de toasts.
    client.pump(64);
    client.pump(64);
    expect(errors.length).toBe(2);
  });

  it("borne le rattrapage par appel et garde le reste en file", async () => {
    const { transport, client } = await ready();
    transport.deliver({ type: "bundle", from: 0, to: 2, ticks: [] });
    transport.deliver({ type: "bundle", from: 3, to: 5, ticks: [] });

    expect(client.pump(2)).toBe(2);
    expect(client.tick).toBe(2);
    expect(client.lag).toBe(4);
    expect(client.pump(64)).toBe(4);
    expect(client.tick).toBe(6);
    expect(client.lag).toBe(0);
    expect(client.pump(64)).toBe(0);
  });

  it("applique les commandes d'un tick dans l'ordre du bundle", async () => {
    const { transport, client } = await ready();
    transport.deliver({
      type: "bundle",
      from: 0,
      to: 2,
      ticks: [
        {
          tick: 1,
          commands: [
            { player: 2, payload: bytes(0x22) },
            { player: 1, payload: bytes(0x11) },
          ],
        },
      ],
    });
    client.pump(64);
    expect((client.sim as FakeSim).trace()).toEqual(["1:22", "1:11"]);
  });

  it("ignore une commande illisible, la signale et continue", async () => {
    const { transport, client, errors } = await ready();
    transport.deliver({
      type: "bundle",
      from: 0,
      to: 2,
      ticks: [{ tick: 1, commands: [{ player: 2, payload: bytes(0xee) }, { player: 1, payload: bytes(0x11) }] }],
    });
    expect(client.pump(64)).toBe(3);
    expect(client.tick).toBe(3);
    expect((client.sim as FakeSim).trace()).toEqual(["1:11"]);
    expect(errors.map((e) => e.code)).toEqual(["bad_command"]);
  });

  it("ignore les ticks déjà appliqués d'un bundle rejoué", async () => {
    const { transport, client, errors } = await ready();
    const snapshot = FakeSim.fresh(5);
    snapshot.step(4);
    transport.deliver({ type: "snapshot", tick: 4, data: snapshot.snapshot() });
    await waitFor("sim restauré", () => client.tick === 4);

    transport.deliver({
      type: "bundle",
      from: 3,
      to: 5,
      ticks: [
        { tick: 3, commands: [{ player: 1, payload: bytes(0x33) }] },
        { tick: 5, commands: [{ player: 1, payload: bytes(0x55) }] },
      ],
    });
    expect(client.pump(64)).toBe(2);
    expect(client.tick).toBe(6);
    expect((client.sim as FakeSim).trace()).toEqual(["5:55"]);
    // Un bundle de rejeu commence avant notre tick : ce n'est pas un trou.
    expect(errors).toEqual([]);
  });

  it("stocke frozenTicks reçu par un snapshot, consommé une seule fois", async () => {
    const { transport, client } = await ready();
    const snapshot = FakeSim.fresh(5);
    snapshot.step(4);
    transport.deliver({ type: "snapshot", tick: 4, data: snapshot.snapshot(), frozenTicks: 3000 });
    await waitFor("sim restauré", () => client.tick === 4);

    expect(client.state.frozenTicks).toBe(3000);
    // Idempotence : le deuxième appel ne renvoie plus la valeur.
    expect(client.consumeFrozenTicks()).toBe(3000);
    expect(client.consumeFrozenTicks()).toBe(0);
    expect(client.state.frozenTicks).toBe(0);
  });

  it("sans le champ frozenTicks, l'état reste à 0", async () => {
    const { transport, client } = await ready();
    const snapshot = FakeSim.fresh(5);
    snapshot.step(4);
    transport.deliver({ type: "snapshot", tick: 4, data: snapshot.snapshot() });
    await waitFor("sim restauré", () => client.tick === 4);

    expect(client.state.frozenTicks).toBe(0);
    expect(client.consumeFrozenTicks()).toBe(0);
  });

  it("stocke dayOfYear reçu par un start, consommé une seule fois", async () => {
    // `ready()` a déjà livré un premier `start` sans `dayOfYear` (salle hors
    // monde) : celui-ci simule une salle « case » du monde, avec le champ.
    // `dayOfYearValue` est posé de façon synchrone par `handle()`, avant même
    // que le sim (re)créé ne soit résolu.
    const { transport, client } = await ready();
    transport.deliver({ type: "start", seed: 7, width: 16, height: 16, tick: 0, dayOfYear: 45 });

    expect(client.state.dayOfYear).toBe(45);
    // Idempotence : le deuxième appel ne renvoie plus la valeur.
    expect(client.consumeStartDayOfYear()).toBe(45);
    expect(client.consumeStartDayOfYear()).toBeNull();
    expect(client.state.dayOfYear).toBeNull();
  });

  it("sans le champ dayOfYear, l'état reste à null", async () => {
    // `ready()` livre déjà un `start` sans `dayOfYear` (salle hors monde).
    const { client } = await ready();

    expect(client.state.dayOfYear).toBeNull();
    expect(client.consumeStartDayOfYear()).toBeNull();
  });

  it("stocke pendingTraders reçu par un start, consommé une seule fois", async () => {
    // Même remarque que `dayOfYear` : `pendingTradersValue` est posé de façon
    // synchrone par `handle()`, avant même que le sim (re)créé ne soit résolu.
    const { transport, client } = await ready();
    transport.deliver({ type: "start", seed: 7, width: 16, height: 16, tick: 0, pendingTraders: 2 });

    expect(client.state.pendingTraders).toBe(2);
    // Idempotence : le deuxième appel ne renvoie plus la valeur.
    expect(client.consumePendingTraders()).toBe(2);
    expect(client.consumePendingTraders()).toBe(0);
    expect(client.state.pendingTraders).toBe(0);
  });

  it("stocke pendingTraders reçu par un snapshot, consommé une seule fois", async () => {
    // Le pendant de `start.pendingTraders` pour une colonie qui rouvre depuis
    // son snapshot conservé (§13.5) : mutuellement exclusifs, mais le même
    // champ côté client (`pendingTradersValue`) sert aux deux chemins.
    const { transport, client } = await ready();
    const snapshot = FakeSim.fresh(5);
    snapshot.step(4);
    transport.deliver({ type: "snapshot", tick: 4, data: snapshot.snapshot(), pendingTraders: 3 });
    await waitFor("sim restauré", () => client.tick === 4);

    expect(client.state.pendingTraders).toBe(3);
    expect(client.consumePendingTraders()).toBe(3);
    expect(client.consumePendingTraders()).toBe(0);
    expect(client.state.pendingTraders).toBe(0);
  });

  it("sans le champ pendingTraders, l'état reste à 0", async () => {
    // `ready()` livre déjà un `start` sans `pendingTraders` (salle hors monde).
    const { client } = await ready();

    expect(client.state.pendingTraders).toBe(0);
    expect(client.consumePendingTraders()).toBe(0);
  });

  it("répond à une demande de snapshot avec son tick courant", async () => {
    const { transport, client } = await ready();
    transport.deliver({ type: "bundle", from: 0, to: 2, ticks: [] });
    client.pump(64);
    transport.sent.length = 0;
    transport.deliver({ type: "request_snapshot", forPlayer: 3 });

    const sent = JSON.parse(transport.sent[0]!) as { type: string; tick: number; forPlayer: number };
    expect(sent.type).toBe("snapshot");
    expect(sent.tick).toBe(3);
    expect(sent.forPlayer).toBe(3);
  });

  it("répond au ping du serveur", async () => {
    const { transport, client } = await ready();
    transport.sent.length = 0;
    transport.deliver({ type: "ping" });
    expect(transport.sent.map((t) => JSON.parse(t) as { type: string })).toEqual([{ type: "pong" }]);
    expect(client.state.phase).toBe("running");
  });

  it("garde l'état exposé en lecture seule", async () => {
    const { client } = await ready();
    const state = client.state;
    expect(Object.isFrozen(state)).toBe(true);
    expect(Object.isFrozen(state.players)).toBe(true);
  });

  it("un `desync` avec `outliers` marque `isOutlier` selon qu'on y figure ou non", async () => {
    // `ready()` nous donne `playerId: 1` (voir la `welcome` livrée).
    const { transport, client } = await ready();
    transport.deliver({
      type: "desync",
      tick: 300,
      hashes: { 1: "aaaa", 2: "zzzz", 3: "aaaa" },
      outliers: [2],
    });
    expect(client.state.desync?.tick).toBe(300);
    expect(client.state.outliers).toEqual([2]);
    expect(client.state.isOutlier).toBe(false); // le déviant, c'est 2, pas nous
    expect(client.state.roomDesynced).toBe(true);
  });

  it("un `desync` qui nous inclut dans `outliers` marque `isOutlier` vrai", async () => {
    const { transport, client } = await ready();
    transport.deliver({
      type: "desync",
      tick: 300,
      hashes: { 1: "zzzz", 2: "aaaa", 3: "aaaa" },
      outliers: [1],
    });
    expect(client.state.isOutlier).toBe(true);
    expect(client.state.roomDesynced).toBe(true);
  });

  it("un `desync` sans `outliers` (pas de majorité) garde `roomDesynced` vrai indéfiniment", async () => {
    // Cas d'une égalité à quatre joueurs (`docs/protocol.md` §7) : sans majorité
    // jamais connue, impossible de prouver que la salle s'est rétablie.
    const { transport, client } = await ready();
    transport.deliver({ type: "desync", tick: 300, hashes: { 1: "aaaa", 2: "zzzz" } });
    expect(client.state.outliers).toEqual([]);
    expect(client.state.isOutlier).toBe(false);
    expect(client.state.roomDesynced).toBe(true);
  });

  it("un `resynced` nous concernant retire notre propre état de déviant", async () => {
    const { transport, client } = await ready();
    transport.deliver({
      type: "desync",
      tick: 300,
      hashes: { 1: "zzzz", 2: "aaaa", 3: "aaaa" },
      outliers: [1],
    });
    expect(client.state.isOutlier).toBe(true);

    transport.deliver({ type: "resynced", player: 1, tick: 600 });
    expect(client.state.isOutlier).toBe(false);
    // Plus personne connu comme déviant : la salle n'est plus désynchronisée.
    expect(client.state.roomDesynced).toBe(false);
    expect(client.state.lastResyncTick).toBe(600);
  });

  it("un `resynced` d'un autre joueur ne nous concerne pas et laisse la salle désynchronisée", async () => {
    const { transport, client } = await ready();
    transport.deliver({
      type: "desync",
      tick: 300,
      hashes: { 1: "zzzz", 2: "yyyy", 3: "aaaa" },
      outliers: [1, 2],
    });
    transport.deliver({ type: "resynced", player: 2, tick: 600 });
    expect(client.state.isOutlier).toBe(true); // toujours déviant, ce `resynced` ne parlait pas de nous
    expect(client.state.roomDesynced).toBe(true); // il reste un déviant (nous)
    expect(client.state.lastResyncTick).toBeNull();

    transport.deliver({ type: "resynced", player: 1, tick: 900 });
    expect(client.state.isOutlier).toBe(false);
    expect(client.state.roomDesynced).toBe(false);
    expect(client.state.lastResyncTick).toBe(900);
  });

  it("`requestResync` envoie `resync`", async () => {
    const { transport, client } = await ready();
    transport.sent.length = 0;
    client.requestResync();
    expect(transport.sent.map((t) => JSON.parse(t) as { type: string })).toEqual([{ type: "resync" }]);
  });
});

describe("trader_arrival (docs/protocol.md §13.3)", () => {
  /** `encodeTriggerTraderVisit` factice : des octets reconnaissables, pas de WASM. */
  const fakeEncodeTrader = (): Uint8Array => bytes(0xe1);

  async function readyAs(isHost: boolean): Promise<{ transport: FakeTransport; client: LockstepClient }> {
    const transport = new FakeTransport();
    const client = new LockstepClient({
      transport,
      createSim: (seed) => Promise.resolve(FakeSim.fresh(seed)),
      restoreSim: (data) => Promise.resolve(FakeSim.fromSnapshot(data)),
      encodeTriggerTraderVisit: fakeEncodeTrader,
    });
    client.join("tile-1732", isHost ? "alice" : "bob");
    transport.deliver({
      type: "welcome",
      protocol: 2,
      playerId: 1,
      isHost,
      players: [{ id: 1, name: isHost ? "alice" : "bob" }],
      state: "lobby",
      tick: 0,
    });
    transport.deliver({ type: "start", seed: 5, width: 16, height: 16, tick: 0 });
    await waitFor("sim créé", () => client.sim !== null);
    return { transport, client };
  }

  /** Les commandes émises par `issue`, décodées. */
  function commandsSent(transport: FakeTransport): { type: string }[] {
    return transport.sent
      .map((t) => JSON.parse(t) as { type: string })
      .filter((m) => m.type === "command");
  }

  it("l'hôte émet TriggerTraderVisit et compte l'arrivée", async () => {
    const { transport, client } = await readyAs(true);
    transport.sent.length = 0;

    transport.deliver({ type: "trader_arrival", tile: 1732, merchantId: "m1", merchantName: "Compagnie du Levant" });

    expect(client.state.traderArrivals).toBe(1);
    expect(commandsSent(transport)).toHaveLength(1);
  });

  it("un invité compte l'arrivée mais n'émet rien : la commande viendra dans un bundle", async () => {
    const { transport, client } = await readyAs(false);
    transport.sent.length = 0;

    transport.deliver({ type: "trader_arrival", tile: 1732, merchantId: "m1", merchantName: "Compagnie du Levant" });

    expect(client.state.traderArrivals).toBe(1);
    expect(commandsSent(transport)).toEqual([]);
  });

  it("plusieurs arrivées incrémentent le compteur, une émission par arrivée pour l'hôte", async () => {
    const { transport, client } = await readyAs(true);
    transport.sent.length = 0;

    transport.deliver({ type: "trader_arrival", tile: 1732, merchantId: "m1", merchantName: "Compagnie du Levant" });
    transport.deliver({ type: "trader_arrival", tile: 1732, merchantId: "m2", merchantName: "Caravane du Sel" });

    expect(client.state.traderArrivals).toBe(2);
    expect(commandsSent(transport)).toHaveLength(2);
  });

  it("sans encodeTriggerTraderVisit fourni, l'hôte compte l'arrivée sans rien émettre", async () => {
    const transport = new FakeTransport();
    const client = new LockstepClient({
      transport,
      createSim: (seed) => Promise.resolve(FakeSim.fresh(seed)),
      restoreSim: (data) => Promise.resolve(FakeSim.fromSnapshot(data)),
    });
    client.join("tile-1732", "alice");
    transport.deliver({
      type: "welcome",
      protocol: 2,
      playerId: 1,
      isHost: true,
      players: [{ id: 1, name: "alice" }],
      state: "lobby",
      tick: 0,
    });
    transport.deliver({ type: "start", seed: 5, width: 16, height: 16, tick: 0 });
    await waitFor("sim créé", () => client.sim !== null);
    transport.sent.length = 0;

    transport.deliver({ type: "trader_arrival", tile: 1732, merchantId: "m1", merchantName: "Compagnie du Levant" });

    expect(client.state.traderArrivals).toBe(1);
    expect(commandsSent(transport)).toEqual([]);
  });
});

describe("join refusé (docs/protocol.md §4)", () => {
  it("sort de la connexion avec la raison du serveur sur une case libre", async () => {
    const alice = await join("tile-12", "alice");
    await waitFor("refus", () => alice.client.state.phase === "closed");
    expect(alice.client.state.lastError?.code).toBe("not_settled");
    expect(alice.client.state.lastError?.message).toContain("la case 12 n'est pas colonisée");
    expect(alice.client.state.playerId).toBeNull();
    expect(alice.client.state.reconnecting).toBe(false);
    expect(server.roomCount).toBe(0);
  });

  const refusal = (code: "room_full" | "server_full"): ServerMessage => ({ type: "error", code, message: "refus" });
  const client = (transport: FakeTransport): LockstepClient => {
    const made = new LockstepClient({
      transport,
      createSim: (seed) => Promise.resolve(FakeSim.fresh(seed)),
      restoreSim: (data) => Promise.resolve(FakeSim.fromSnapshot(data)),
    });
    made.join("demo", "alice");
    return made;
  };

  it("n'insiste qu'auprès d'une salle pleine au retour d'une coupure", () => {
    const first = new FakeTransport();
    const alice = client(first);
    first.deliver(refusal("room_full"));
    expect(alice.state.phase).toBe("closed");

    const second = new FakeTransport();
    const bob = client(second);
    bob.reconnect();
    second.deliver(refusal("room_full"));
    expect(bob.state.phase).toBe("connecting");
    expect(bob.state.reconnecting).toBe(true);
    second.deliver(refusal("server_full"));
    expect(bob.state.phase).toBe("closed");
    expect(bob.state.reconnecting).toBe(false);
  });

  it("cesse d'insister au trentième refus, sans oublier ni renvoyer l'ordre en suspens", () => {
    const transport = new FakeTransport();
    const alice = client(transport);
    const welcome: ServerMessage = {
      type: "welcome", protocol: 1, playerId: 1, isHost: true,
      players: [{ id: 1, name: "alice" }], state: "lobby", tick: 0,
    };
    transport.deliver(welcome);
    alice.issue(Uint8Array.of(0x10));
    const refuse = (times: number) => {
      for (let i = 0; i < times; i++) {
        alice.reconnect();
        transport.deliver(refusal("room_full"));
      }
    };
    transport.sent.length = 0;
    refuse(MAX_ROOM_FULL - 1);
    expect(alice.state.phase).toBe("connecting");
    // La place se libère : l'erreur s'efface et le compte repart de zéro.
    transport.deliver(welcome);
    expect([alice.state.phase, alice.state.lastError, alice.state.lastReconnectUnconfirmed]).toEqual(["lobby", null, 1]);

    alice.issue(Uint8Array.of(0x11));
    refuse(MAX_ROOM_FULL - 1);
    expect(alice.state.phase).toBe("connecting");
    refuse(1);
    expect([alice.state.phase, alice.state.reconnecting, alice.state.lastError?.code]).toEqual(["closed", false, "room_full"]);
    expect(alice.state.atRisk).toEqual({ unsent: 0, unanswered: 1, receipts: [] });
    expect(transport.sent.filter((text) => (JSON.parse(text) as { type: string }).type !== "join")).toHaveLength(1); // 0x11, une fois
  });

  it("ne ferme pas une salle ouverte pour une erreur ordinaire", () => {
    const transport = new FakeTransport();
    const alice = client(transport);
    transport.deliver({
      type: "welcome", protocol: 1, playerId: 1, isHost: true,
      players: [{ id: 1, name: "alice" }], state: "lobby", tick: 0,
    });
    transport.deliver({ type: "error", code: "rate_limited", message: "doucement" });
    expect(alice.state.phase).toBe("lobby");
  });
});

describe("reconnexion (docs/protocol.md §4, §8)", () => {
  async function ready(room = "demo"): Promise<{ transport: FakeTransport; client: LockstepClient; errors: LockstepError[] }> {
    const transport = new FakeTransport();
    const errors: LockstepError[] = [];
    const client = new LockstepClient({
      transport,
      createSim: (seed) => Promise.resolve(FakeSim.fresh(seed)),
      restoreSim: (data) => Promise.resolve(FakeSim.fromSnapshot(data)),
      onError: (error) => errors.push(error),
    });
    client.join(room, "alice");
    transport.deliver({
      type: "welcome",
      protocol: 1,
      playerId: 1,
      isHost: true,
      players: [{ id: 1, name: "alice" }],
      state: "lobby",
      tick: 0,
    });
    transport.deliver({ type: "start", seed: 5, width: 16, height: 16, tick: 0 });
    await waitFor("sim créé", () => client.sim !== null);
    return { transport, client, errors };
  }

  it("reconnect() remet l'état à connecting et renvoie join avec le même nom", async () => {
    const { transport, client } = await ready();
    transport.sent.length = 0;

    client.reconnect();

    expect(client.state.phase).toBe("connecting");
    expect(client.state.reconnecting).toBe(true);
    expect(client.state.attempts).toBe(1);
    const sent = transport.sent.map((t) => JSON.parse(t) as { type: string; room?: string; name?: string });
    expect(sent).toEqual([{ type: "join", room: "demo", name: "alice", protocol: PROTOCOL_VERSION }]);
  });

  it("sans join() préalable, reconnect() ne fait rien", () => {
    const transport = new FakeTransport();
    const client = new LockstepClient({
      transport,
      createSim: (seed) => Promise.resolve(FakeSim.fresh(seed)),
      restoreSim: (data) => Promise.resolve(FakeSim.fromSnapshot(data)),
    });
    client.reconnect();
    expect(transport.sent).toEqual([]);
    expect(client.state.reconnecting).toBe(false);
  });

  it("un welcome (running) suivi d'un snapshot remplace le sim et reprend le pompage", async () => {
    const { transport, client } = await ready();
    transport.deliver({ type: "bundle", from: 0, to: 2, ticks: [] });
    client.pump(64);
    const before = client.sim;
    expect(client.tick).toBe(3);

    client.reconnect();
    expect(client.state.phase).toBe("connecting");

    transport.deliver({
      type: "welcome",
      protocol: 1,
      playerId: 1,
      isHost: true,
      players: [{ id: 1, name: "alice" }],
      state: "running",
      tick: 3,
    });
    // Le sim ne change pas encore : comme pour un rejoignant, il faut le
    // `snapshot` qui suit (§8), pas seulement le `welcome`.
    expect(client.sim).toBe(before);
    expect(client.state.phase).toBe("running");
    expect(client.state.reconnecting).toBe(false);
    expect(client.state.attempts).toBe(0);
    expect(client.state.lastReconnectAt).toBe(1);

    const snapshot = FakeSim.fresh(5);
    snapshot.step(10);
    transport.deliver({ type: "snapshot", tick: 10, data: snapshot.snapshot() });
    expect(client.tick).toBe(10); // posé tout de suite par `resetTo`, avant même la résolution du sim
    await waitFor("sim remplacé par celui du snapshot", () => client.sim !== before);

    transport.deliver({ type: "bundle", from: 10, to: 12, ticks: [] });
    expect(client.pump(64)).toBe(3);
    expect(client.tick).toBe(13);
  });

  it("compte les commandes perdues pendant la coupure et les signale à la reconnexion", async () => {
    const { transport, client } = await ready();
    client.issue(bytes(0x10));
    transport.deliver({ type: "bundle", from: 0, to: 2, ticks: [
      { tick: 0, commands: [{player: client.state.playerId!, payload: bytes(0x10)}] },
    ] });
    client.issue(bytes(0x12));
    client.reconnect();

    transport.sent.length = 0;
    client.issue(bytes(0x11));
    client.issue(bytes(0x22));
    // Aucune des deux n'a été envoyée : la connexion n'existe plus pour le
    // serveur pendant la coupure (docs/protocol.md §5).
    expect(transport.sent).toEqual([]);
    expect(client.state.lastReconnectLostCommands).toBe(0); // pas encore reconnecté

    transport.deliver({
      type: "welcome",
      protocol: 1,
      playerId: 1,
      isHost: true,
      players: [{ id: 1, name: "alice" }],
      state: "lobby",
      tick: 0,
    });
    expect(client.state.reconnecting).toBe(false);
    expect(client.state.lastReconnectAt).toBe(1);
    expect(client.state.lastReconnectLostCommands).toBe(2);
    expect(client.state.lastReconnectUnconfirmed).toBe(1);

    // Une fois reconnecté, `issue` repart normalement.
    transport.sent.length = 0;
    client.issue(bytes(0x33));
    expect(transport.sent.length).toBe(1);
  });

  it("dit ce que la coupure laisse en suspens tant qu'elle dure, puis à l'abandon", async () => {
    const { transport, client } = await ready();
    client.issue(bytes(0x10));
    expect(client.state.atRisk).toBeUndefined();
    client.reconnect();
    expect(client.state.atRisk).toEqual({ unsent: 0, unanswered: 1, receipts: [] });
    client.issue(bytes(0x11));
    client.reconnect(); // deuxième essai : rien n'est compté deux fois
    transport.close();
    expect(client.state.phase).toBe("closed");
    expect(client.state.atRisk).toEqual({ unsent: 1, unanswered: 1, receipts: [] });
  });

  it("compte comme non envoyé un ordre donné entre la fermeture et le premier essai", () => {
    const sockets: FakeTransport[] = [];
    let retry = () => {};
    const transport = new ReconnectingTransport({
      factory: () => { sockets.push(new FakeTransport()); return sockets[sockets.length - 1]; },
      scheduler: { setTimeout: (cb) => { retry = cb; return 1; }, clearTimeout: () => {} },
    });
    const client = new LockstepClient({
      transport,
      createSim: (seed) => Promise.resolve(FakeSim.fresh(seed)),
      restoreSim: (data) => Promise.resolve(FakeSim.fromSnapshot(data)),
    });
    transport.onReconnect(() => client.reconnect());
    client.join("demo", "alice");
    const welcome: ServerMessage = {
      type: "welcome", protocol: 1, playerId: 1, isHost: true,
      players: [{ id: 1, name: "alice" }], state: "lobby", tick: 0,
    };
    sockets[0].deliver(welcome);
    client.issue(bytes(0x10));
    sockets[0].close();
    client.issue(bytes(0x11));
    expect(client.state.atRisk).toEqual({ unsent: 1, unanswered: 1, receipts: [] });
    retry();
    sockets[1].deliver(welcome);
    expect(client.state.atRisk).toBeUndefined();
    expect([client.state.lastReconnectLostCommands, client.state.lastReconnectUnconfirmed]).toEqual([1, 1]);
    // Rien n'est rejoué sur la connexion neuve, et le lien redevient utilisable.
    expect(sockets[1].sent).toHaveLength(1);
    client.issue(bytes(0x12));
    expect(sockets[1].sent).toHaveLength(2);
  });

  it("un reçu relayé après le retour prouve son ordre, sans rien renvoyer", async () => {
    const { transport, client } = await ready("tile-7");
    transport.sent.length = 0;
    client.issue(bytes(0x10));
    client.issue(bytes(0x11));
    const [first, second] = transport.sent.map((t) => (JSON.parse(t) as { receipt: string }).receipt);
    client.reconnect();
    transport.deliver({
      type: "welcome", protocol: 1, playerId: 2, isHost: false,
      players: [{ id: 2, name: "alice" }, { id: 3, name: "bob" }], state: "running", tick: 10,
    });
    expect(client.state.atRisk).toBeUndefined();
    expect(client.state.missingReceipts).toEqual([first, second]);
    expect(client.state.provenReceipts).toEqual([]);

    const snapshot = FakeSim.fresh(5);
    snapshot.step(10);
    transport.deliver({ type: "snapshot", tick: 10, data: snapshot.snapshot() });
    transport.sent.length = 0;
    // L'ordre porte l'ancien identifiant du joueur et un tick déjà compris dans le snapshot.
    transport.deliver({ type: "bundle", from: 8, to: 10, ticks: [
      { tick: 8, commands: [{ player: 1, payload: bytes(0x10), receipt: first }, { player: 3, payload: bytes(0x20), receipt: "c".repeat(32) }] },
    ] });
    expect(client.state.provenReceipts).toEqual([first]);
    expect(transport.sent).toEqual([]);
  });

  it("le retard n'est pas compté pendant la coupure", async () => {
    const { transport, client } = await ready();
    transport.deliver({ type: "bundle", from: 0, to: 5, ticks: [] });
    // Rattrapage partiel : il reste du retard avant même la coupure.
    client.pump(2);
    expect(client.lag).toBeGreaterThan(0);

    client.reconnect();
    expect(client.state.reconnecting).toBe(true);
    expect(client.state.lag).toBe(0);
  });

  it("plusieurs reconnect() consécutifs comptent les tentatives, remises à zéro par le welcome", async () => {
    const { transport, client } = await ready();
    client.reconnect();
    client.reconnect();
    client.reconnect();
    expect(client.state.attempts).toBe(3);

    transport.deliver({
      type: "welcome",
      protocol: 1,
      playerId: 1,
      isHost: true,
      players: [{ id: 1, name: "alice" }],
      state: "lobby",
      tick: 0,
    });
    expect(client.state.attempts).toBe(0);
  });
});

describe("reportGoodwill (docs/protocol.md §14.2)", () => {
  /** Rejoint une salle donnée, hôte ou non, jusqu'à ce que le sim existe. */
  async function readyInRoom(room: string, isHost: boolean): Promise<{ transport: FakeTransport; client: LockstepClient }> {
    const transport = new FakeTransport();
    const client = new LockstepClient({
      transport,
      createSim: (seed) => Promise.resolve(FakeSim.fresh(seed)),
      restoreSim: (data) => Promise.resolve(FakeSim.fromSnapshot(data)),
    });
    client.join(room, isHost ? "alice" : "bob");
    transport.deliver({
      type: "welcome",
      protocol: 2,
      playerId: 1,
      isHost,
      players: [{ id: 1, name: isHost ? "alice" : "bob" }],
      state: "lobby",
      tick: 0,
    });
    transport.deliver({ type: "start", seed: 5, width: 16, height: 16, tick: 0 });
    await waitFor("sim créé", () => client.sim !== null);
    return { transport, client };
  }

  /** Les `goodwill_report` envoyés, décodés. */
  function goodwillReportsSent(transport: FakeTransport): { type: string; values: number[] }[] {
    return transport.sent
      .map((t) => JSON.parse(t) as { type: string; values?: number[] })
      .filter((m): m is { type: string; values: number[] } => m.type === "goodwill_report");
  }

  it("un invité n'envoie rien : ce n'est pas sa colonie à remonter", async () => {
    const { transport, client } = await readyInRoom("tile-1732", false);
    transport.sent.length = 0;

    client.reportGoodwill([-45, 12, 55]);

    expect(goodwillReportsSent(transport)).toEqual([]);
  });

  it("l'hôte d'une salle de case envoie", async () => {
    const { transport, client } = await readyInRoom("tile-1732", true);
    transport.sent.length = 0;

    client.reportGoodwill([-45, 12, 55]);

    expect(goodwillReportsSent(transport)).toEqual([{ type: "goodwill_report", values: [-45, 12, 55] }]);
  });

  it("pas de doublon si la réputation n'a pas changé depuis le dernier rapport", async () => {
    const { transport, client } = await readyInRoom("tile-1732", true);
    transport.sent.length = 0;

    client.reportGoodwill([-45, 12, 55]);
    client.reportGoodwill([-45, 12, 55]);
    client.reportGoodwill([-45, 12, 55]);
    expect(goodwillReportsSent(transport)).toHaveLength(1);

    // Une valeur différente relance bien un rapport.
    client.reportGoodwill([-45, 12, 60]);
    expect(goodwillReportsSent(transport)).toHaveLength(2);
    expect(goodwillReportsSent(transport)[1]).toEqual({ type: "goodwill_report", values: [-45, 12, 60] });
  });

  it("salle simple (hors monde) : même hôte, aucune émission", async () => {
    const { transport, client } = await readyInRoom("demo", true);
    transport.sent.length = 0;

    client.reportGoodwill([-45, 12, 55]);

    expect(goodwillReportsSent(transport)).toEqual([]);
  });
});
