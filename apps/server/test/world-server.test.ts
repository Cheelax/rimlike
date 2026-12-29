/**
 * Tests d'intégration de la couche monde : `GET /world`, les messages de
 * monde sur de vrais WebSockets, et le cycle complet d'une colonie —
 * fondation, salle « case », snapshot de conservation, fermeture, réouverture.
 *
 * Le globe de test est à la subdivision 2 (162 cases) pour rester instantané.
 */

import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { gunzipSync } from "node:zlib";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  DEFAULT_BIOME,
  DEFAULT_GOODWILL,
  NO_PLAYER,
  PROTOCOL_VERSION,
  WORLD_DAY_SCALE,
  WORLD_HOUR_MS,
  maxFrozenTicks,
  ticksPerHour,
  type Caravan,
  type CaravanSummary,
} from "@rimlike/protocol";
import {
  Biome,
  climateForTile,
  deserializeWorld,
  findRoute,
  movementCost,
  tileCount,
  type WorldWire,
} from "@rimlike/world";

import { startServer, type RunningServer } from "../src/server.js";
import { DEFAULT_WORLD_SEED, sharedWorld } from "../src/world.js";
import { TestClient, bytes } from "./helpers.js";

const SUBDIVISIONS = 2;
const globe = sharedWorld(SUBDIVISIONS, DEFAULT_WORLD_SEED);
const landTile = globe.tiles.findIndex((tile) => movementCost(tile.biome) !== null);
const oceanTile = globe.tiles.findIndex((tile) => movementCost(tile.biome) === null);

/**
 * Cases terrestres atteignables depuis `landTile`, de la plus proche à la plus
 * lointaine : `nearTile` sert de destination habitée, `emptyTile` de case vierge
 * où une caravane fondera une colonie.
 */
const reachable = globe.tiles
  .filter((tile) => tile.id !== landTile && movementCost(tile.biome) !== null)
  .map((tile) => ({ id: tile.id, route: findRoute(globe, landTile, tile.id) }))
  .filter((entry): entry is { id: number; route: NonNullable<typeof entry.route> } => entry.route !== null)
  .sort((a, b) => a.route.hours - b.route.hours || a.id - b.id);
const nearTile = reachable[0]!.id;
const emptyTile = reachable[1]!.id;
/** La destination la plus lointaine : un trajet assez long pour être annulé. */
const farTile = reachable.at(-1)!.id;
/** Case terrestre d'un autre continent : l'océan la rend inatteignable. */
const unreachableTile = globe.tiles.find(
  (tile) => tile.id !== landTile && movementCost(tile.biome) !== null && findRoute(globe, landTile, tile.id) === null,
)!.id;

/** Une heure de jeu en 20 ms : le trajet le plus court dure ~80 ms. */
const HOUR_MS = 20;
const manifest = bytes(7, 0, 255, 3);
const summary: CaravanSummary = { pawns: 2, items: [[0, 30], [4, 5]] };


interface RawResponse {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: Buffer;
}

/** GET brut : `fetch` décompresse et masque `content-encoding`. */
async function rawGet(port: number, path: string, headers: Record<string, string>): Promise<RawResponse> {
  return new Promise<RawResponse>((resolve, reject) => {
    const req = httpRequest({ host: "127.0.0.1", port, path, method: "GET", headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

/** Attend une condition sur l'état du serveur (pas sur un flux de messages). */
async function until(label: string, predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error(`délai dépassé en attendant : ${label}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

let server: RunningServer;
const clients: TestClient[] = [];

async function connect(target: RunningServer = server): Promise<TestClient> {
  const client = await TestClient.connect(target.url);
  clients.push(client);
  return client;
}

/** Un client déjà entré dans le monde. `token` : reconnexion sous un jeton connu. */
async function joinWorld(name: string, target: RunningServer = server, token?: string): Promise<TestClient> {
  const client = await connect(target);
  client.send(token === undefined ? { type: "world_join", name } : { type: "world_join", name, token });
  await client.next("world_welcome");
  return client;
}

/** La clé de joueur reçue dans le premier `world_welcome` d'un client. */
function keyOf(client: TestClient): string {
  return client.ofType("world_welcome")[0]!.playerKey;
}

beforeEach(async () => {
  server = await startServer({ port: 0, log: () => {}, worldSubdivisions: SUBDIVISIONS });
});

afterEach(async () => {
  for (const client of clients) {
    client.close();
  }
  clients.length = 0;
  await server.close();
});

describe("GET /world", () => {
  it("sert un WorldWire désérialisable du bon nombre de cases", async () => {
    const response = await rawGet(server.port, "/world", { "accept-encoding": "identity" });
    expect(response.status).toBe(200);
    expect(response.headers["content-encoding"]).toBeUndefined();
    expect(response.headers["cache-control"]).toBe("public, max-age=3600");

    const payload = JSON.parse(response.body.toString("utf8")) as {
      seed: number;
      subdivisions: number;
      generatedAt: number;
      wire: WorldWire;
    };
    expect(payload.seed).toBe(DEFAULT_WORLD_SEED);
    expect(payload.subdivisions).toBe(SUBDIVISIONS);
    expect(Number.isSafeInteger(payload.generatedAt)).toBe(true);
    expect(payload.wire.tileCount).toBe(tileCount(SUBDIVISIONS));

    // Le client fera exactement ça : désérialiser et rendre.
    const world = deserializeWorld(payload.wire);
    expect(world.tiles).toHaveLength(tileCount(SUBDIVISIONS));
    expect(world.seed).toBe(DEFAULT_WORLD_SEED);
    expect(world.tiles.map((t) => t.biome)).toEqual(globe.tiles.map((t) => t.biome));
  });

  it("compresse quand le client l'accepte", async () => {
    const plain = await rawGet(server.port, "/world", { "accept-encoding": "identity" });
    const zipped = await rawGet(server.port, "/world", { "accept-encoding": "gzip, deflate" });

    expect(zipped.status).toBe(200);
    expect(zipped.headers["content-encoding"]).toBe("gzip");
    expect(zipped.headers["vary"]).toBe("Accept-Encoding");
    expect(zipped.body.length).toBeLessThan(plain.body.length);
    expect(gunzipSync(zipped.body).toString("utf8")).toBe(plain.body.toString("utf8"));
  });

  it("sert un ETag stable et répond 304 quand le client l'a déjà", async () => {
    const first = await rawGet(server.port, "/world", { "accept-encoding": "identity" });
    const second = await rawGet(server.port, "/world", { "accept-encoding": "gzip" });
    const etag = first.headers.etag;
    expect(typeof etag).toBe("string");
    expect(etag).toContain(String(SUBDIVISIONS));
    // Le globe ne change pas : le même ETag, quelle que soit la compression.
    expect(second.headers.etag).toBe(etag);

    const cached = await rawGet(server.port, "/world", {
      "accept-encoding": "identity",
      "if-none-match": etag as string,
    });
    expect(cached.status).toBe(304);
    expect(cached.body.length).toBe(0);
  });

  it("annonce le globe dans /health", async () => {
    const response = await fetch(`http://127.0.0.1:${server.port}/health`);
    expect(await response.json()).toEqual({
      ok: true,
      rooms: 0,
      roomsByState: { lobby: 0, running: 0, desynced: 0 },
      connections: 0,
      // `merchants` : les marchands itinérants en circulation (§13). Ils
      // naissent au premier tick du monde, ce serveur vient de démarrer.
      world: { seed: DEFAULT_WORLD_SEED, subdivisions: SUBDIVISIONS, tiles: 162, settlements: 0, merchants: 0 },
      // Valeurs par défaut des garde-fous : aucune n'est précisée à `startServer` ici.
      limits: {
        maxMessageBytes: 262_144,
        maxSnapshotBytes: 8_388_608,
        maxMessagesPerSecond: 120,
        maxConnectionsPerIp: 16,
        maxRooms: 500,
        maxPlayersPerRoom: 4,
      },
      // Persistance non précisée à `startServer` : mode mémoire (persistence.test.ts la teste).
      persistence: { enabled: false, file: null, lastSavedAt: null },
    });
  });
});

describe("s'installer sur le globe", () => {
  it("annonce la fondation aux deux joueurs connectés au monde", async () => {
    const alice = await joinWorld("alice");
    const bob = await joinWorld("bob");

    const welcome = bob.ofType("world_welcome")[0]!;
    expect(welcome.settlements).toEqual([]);
    expect(welcome.world).toEqual({ seed: DEFAULT_WORLD_SEED, subdivisions: SUBDIVISIONS, tiles: 162 });
    expect(welcome.name).toBe("bob");
    // Un jeton neuf, jamais rejoué : ce message-ci est le seul qui le porte.
    expect(typeof welcome.token).toBe("string");
    expect(welcome.token!.length).toBeGreaterThan(0);
    expect(typeof welcome.playerKey).toBe("string");
    const aliceKey = alice.ofType("world_welcome")[0]!.playerKey;
    await alice.waitUntil("bob visible", () =>
      (alice.ofType("world_players").at(-1)?.players ?? []).some((p) => p.name === "bob" && p.online),
    );

    alice.send({ type: "settle", tile: landTile });
    const settled = await alice.next("settled");
    expect(settled.tile).toBe(landTile);
    expect(settled.room).toBe(`tile-${landTile}`);
    expect(settled.seed).toBeGreaterThanOrEqual(0);

    for (const client of [alice, bob]) {
      const list = (await client.nth("world_settlements")).settlements;
      expect(list).toEqual([
        {
          tile: landTile,
          owner: aliceKey,
          ownerName: "alice",
          room: `tile-${landTile}`,
          seed: settled.seed,
          createdAt: expect.any(Number) as unknown as number,
        },
      ]);
    }
    expect(server.world.settlementCount).toBe(1);
  });

  it("refuse l'océan, une case prise, une case inconnue et un joueur hors monde", async () => {
    const alice = await joinWorld("alice");
    alice.send({ type: "settle", tile: oceanTile });
    expect((await alice.next("world_error")).code).toBe("not_land");

    alice.send({ type: "settle", tile: landTile });
    await alice.next("settled");

    const bob = await joinWorld("bob");
    bob.send({ type: "settle", tile: landTile });
    expect((await bob.next("world_error")).code).toBe("occupied");

    bob.send({ type: "settle", tile: 9999 });
    expect((await bob.next("world_error")).code).toBe("bad_tile");

    const carol = await connect();
    carol.send({ type: "settle", tile: landTile });
    expect((await carol.next("world_error")).code).toBe("not_in_world");
  });

  it("libère la case à l'abandon, et seulement pour son propriétaire", async () => {
    const alice = await joinWorld("alice");
    const bob = await joinWorld("bob");
    alice.send({ type: "settle", tile: landTile });
    await alice.next("settled");
    await bob.nth("world_settlements");

    bob.send({ type: "abandon", tile: landTile });
    expect((await bob.next("world_error")).code).toBe("not_owner");

    alice.send({ type: "abandon", tile: landTile });
    expect((await bob.nth("world_settlements", 1)).settlements).toEqual([]);
    expect(server.world.settlementCount).toBe(0);

    alice.send({ type: "abandon", tile: landTile });
    expect((await alice.next("world_error")).code).toBe("not_settled");
  });

  it("retire un joueur du monde sur world_leave", async () => {
    const alice = await joinWorld("alice");
    const bob = await joinWorld("bob");
    await alice.waitUntil(
      "deux joueurs en ligne",
      () => (alice.ofType("world_players").at(-1)?.players ?? []).filter((p) => p.online).length === 2,
    );

    bob.send({ type: "world_leave" });
    // bob quitte le monde, mais reste un joueur **connu** (`docs/protocol.md`
    // §11.2) : la table garde son nom, seul `online` change.
    await alice.waitUntil(
      "bob hors ligne",
      () => alice.ofType("world_players").at(-1)?.players.find((p) => p.name === "bob")?.online === false,
    );
    const last = alice.ofType("world_players").at(-1)!.players;
    expect(last.find((p) => p.name === "alice")?.online).toBe(true);
    expect(last).toHaveLength(2);

    bob.send({ type: "settle", tile: landTile });
    expect((await bob.next("world_error")).code).toBe("not_in_world");
  });
});

describe("identité par jeton", () => {
  it("reconnexion par jeton : même playerKey, colonies retrouvées ; sans jeton, un tout autre joueur", async () => {
    const alice = await joinWorld("alice");
    const welcome = alice.ofType("world_welcome")[0]!;
    const token = welcome.token!;
    expect(typeof token).toBe("string");
    alice.send({ type: "settle", tile: landTile });
    await alice.next("settled");

    // Même nom, mais aucun jeton : un joueur neuf, sans aucun droit sur la
    // colonie d'alice — l'identité est le jeton, jamais le nom (§11.2).
    const impostor = await joinWorld("alice");
    expect(impostor.ofType("world_welcome")[0]!.playerKey).not.toBe(welcome.playerKey);
    impostor.send({ type: "settle", tile: landTile });
    expect((await impostor.next("world_error")).code).toBe("occupied");
    impostor.send({ type: "abandon", tile: landTile });
    expect((await impostor.next("world_error")).code).toBe("not_owner");

    // Alice, elle, reconnue par son jeton (un autre onglet, un autre nom
    // affiché) : sa colonie est bien retrouvée, et elle peut l'abandonner.
    const reconnected = await joinWorld("alice sur mobile", server, token);
    const backWelcome = reconnected.ofType("world_welcome")[0]!;
    expect(backWelcome.playerKey).toBe(welcome.playerKey);
    // Reconnue : le jeton n'est pas rejoué, il n'a été envoyé qu'une fois.
    expect(backWelcome.token).toBeUndefined();
    expect(backWelcome.settlements.map((s) => s.tile)).toEqual([landTile]);
    expect(backWelcome.settlements[0]!.ownerName).toBe("alice sur mobile");

    reconnected.send({ type: "abandon", tile: landTile });
    const afterAbandon = await reconnected.next("world_settlements");
    expect(afterAbandon.settlements).toEqual([]);
  });

  it("refuse un jeton inconnu et ferme la connexion", async () => {
    const client = await connect();
    client.send({ type: "world_join", name: "alice", token: "jeton-invente" });
    expect((await client.next("world_error")).code).toBe("bad_token");
    await client.waitUntil("connexion fermée", () => client.closed);
  });
});

describe("salle d'une case", () => {
  it("impose la graine de la case au démarrage et accueille un visiteur", async () => {
    const alice = await joinWorld("alice");
    alice.send({ type: "settle", tile: landTile });
    const settled = await alice.next("settled");

    alice.send({ type: "join", room: settled.room, name: "alice" });
    const hostWelcome = await alice.nth("welcome");
    expect(hostWelcome.isHost).toBe(true);
    expect(hostWelcome.state).toBe("lobby");

    const bob = await joinWorld("bob");
    bob.send({ type: "visit", tile: landTile });
    const destination = await bob.next("settled");
    expect(destination).toEqual(settled);
    bob.send({ type: "join", room: destination.room, name: "bob" });
    expect((await bob.nth("welcome")).isHost).toBe(false);

    // L'hôte propose n'importe quelle graine : c'est celle de la case qui part.
    alice.send({ type: "start", seed: 424_242, width: 64, height: 64 });
    const climate = climateForTile(globe.tiles[landTile]!);
    for (const client of [alice, bob]) {
      const start = await client.nth("start");
      expect(start.seed).toBe(settled.seed);
      // Le monde vient de naître pour ce test (horloge réelle, non pilotée) :
      // pas une heure de jeu ne s'est encore écoulée, donc le jour 0. alice
      // n'a encore rien remonté : sa réputation est celle de tout le monde
      // (§14).
      expect(start).toEqual({
        type: "start",
        seed: settled.seed,
        width: 64,
        height: 64,
        tick: 0,
        climate,
        dayOfYear: 0,
        biome: globe.tiles[landTile]!.biome,
        // Tous les clients de la salle reçoivent la **même** échelle du jour,
        // hôte comme invité : c'est le serveur qui la fixe (§3.2).
        dayScale: WORLD_DAY_SCALE,
        goodwill: DEFAULT_GOODWILL,
      });
    }
  });

  it("impose la même échelle du jour à une salle « case » et à une salle nommée", async () => {
    // Le serveur n'a qu'un rythme : la valeur mesurée (30) par défaut, la
    // valeur demandée sinon — et elle vaut pour toute salle (§3.2).
    const scaled = await startServer({ port: 0, log: () => {}, worldSubdivisions: SUBDIVISIONS, worldDayScale: 12 });
    try {
      expect(scaled.dayScale).toBe(12);
      // Une seule horloge : l'heure de jeu du monde en découle.
      expect(scaled.world.clock.hourMs).toBe(120_000);

      const alice = await joinWorld("alice", scaled);
      alice.send({ type: "settle", tile: landTile });
      const settled = await alice.next("settled");
      alice.send({ type: "join", room: settled.room, name: "alice" });
      await alice.nth("welcome");
      alice.send({ type: "start", seed: 1, width: 64, height: 64 });
      expect((await alice.nth("start")).dayScale).toBe(12);

      const bob = await joinWorld("bob", scaled);
      bob.send({ type: "join", room: "salle nommée", name: "bob" });
      await bob.nth("welcome");
      bob.send({ type: "start", seed: 7, width: 64, height: 64 });
      expect((await bob.nth("start")).dayScale).toBe(12);
    } finally {
      await scaled.close();
    }
  });

  it("omet dayScale à l'échelle 1 : le start d'une partie rapide est celui d'avant", async () => {
    const plain = await startServer({ port: 0, log: () => {}, worldSubdivisions: SUBDIVISIONS, worldDayScale: 1 });
    try {
      expect(plain.world.clock.hourMs).toBe(10_000);
      const alice = await joinWorld("alice", plain);
      alice.send({ type: "join", room: "rapide", name: "alice" });
      await alice.nth("welcome");
      alice.send({ type: "start", seed: 3, width: 64, height: 64 });
      const start = await alice.nth("start");
      expect(start.dayScale).toBeUndefined();
      expect(start).toEqual({ type: "start", seed: 3, width: 64, height: 64, tick: 0 });
    } finally {
      await plain.close();
    }
  });

  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52])("refuse proprement le protocole ancien v%i", async (protocol) => {
    // v2 ignore l'échelle du jour ; v3 ne sait pas relire les jobs de
    // défense et de pillage. La v4 ignore la rencontre du voyageur.
    // La v5 ignore le choix de la case et la v6 les récits.
    // La v7 ignore les apprentissages du carnet.
    // La v8 ne prélève pas les matériaux.
    // La v9 ignore le billet et le silence du duo.
    // La v10 ignore le lieu de rassemblement.
    // La v11 ignore les décisions de relève.
    // La v12 ignore le dépeçage confié.
    // La v13 ignore le retrait d’une portion.
    // La v14 ignore le secours sur ordre.
    // La v15 ne suit pas le blessé.
    // La v16 ignore la part du marchand.
    // La v17 immobilise le carnet pendant la dette.
    // La v18 ignore les reçus de caravane.
    // La v19 ignore les éclaireurs.
    // La v20 ignore le front de prairie.
    // La v21 ignore le rappel.
    // La v26 ignore le relais de Lise.
    // La v27 ignore la première gelée.
    // La v28 ignore le transport de fourrage.
    // La v29 ignore le premier repas manqué.
    // La v30 ignore le premier panier.
    // La v31 ignore le retour du panier et le seuil de réserve.
    // La v32 ignore le premier accord en attente et son annulation.
    // La v33 ignore le premier chantier à deux.
    // La v34 ignore le premier ouvrage autonome.
    // La v35 ignore la veille, la v36 la piste du lendemain.
    // La v39 ne sait pas appliquer les rations.
    // La v40 ne peut pas transférer un soin automatique.
    // La v41 poursuit le trajet périmé.
    // La v42 ignore le soutien et la v43 le repli du secouriste.
    // La v44 ne conserve pas le duo après une compression.
    // La v45 ignore les découvertes du camp.
    // La v46 ne conserve pas les anciens tirages du carnet.
    // La v47 ignore la cache sous la dalle.
    // La v48 ignore le poste de montage.
    // La v49 ignore la réfection du seuil.
    // La v52 ignore le départ décalé à l’ombre.
    expect(PROTOCOL_VERSION).toBe(53);
    const client = await connect();
    client.send({ type: "join", room: "démo", name: "vieux", protocol });
    const error = await client.next("error");
    expect(error.code).toBe("version_mismatch");
    // Et il n'est jamais entré dans la salle.
    expect(client.ofType("welcome")).toEqual([]);
  });

  it("porte le climat de la case dans le start, à base négative sur une case polaire", async () => {
    // Case 36 du globe de test : latitude -90°, banquise, température annuelle
    // très négative — le cas le plus contrasté que ce globe de test propose.
    const polarTile = 36;
    expect(movementCost(globe.tiles[polarTile]!.biome)).not.toBeNull();
    expect(globe.tiles[polarTile]!.temperature).toBeLessThan(0);

    const expected = climateForTile(globe.tiles[polarTile]!);
    expect(expected.baseTemperature).toBeLessThan(0);

    const alice = await joinWorld("alice");
    alice.send({ type: "settle", tile: polarTile });
    const settled = await alice.next("settled");

    alice.send({ type: "join", room: settled.room, name: "alice" });
    await alice.nth("welcome");
    alice.send({ type: "start", seed: 1, width: 32, height: 32 });
    const start = await alice.nth("start");
    expect(start.climate).toEqual(expected);
  });

  it("porte le biome de la case dans le start, et le rappelle au snapshot d'une réouverture", async () => {
    // Case 25 du globe de test : un désert. La case de référence des autres
    // tests (`landTile`) est une forêt tempérée, donc le biome par défaut du
    // sim : elle ne prouverait pas que le champ vient bien de la case.
    const desertTile = 25;
    expect(globe.tiles[desertTile]!.biome).toBe(Biome.Desert);
    expect(globe.tiles[desertTile]!.biome).not.toBe(DEFAULT_BIOME);
    expect(movementCost(globe.tiles[desertTile]!.biome)).not.toBeNull();

    // Horloge accélérée pour le snapshot de conservation, horloge du monde
    // figée pour rouvrir sans temps gelé : comme « conservation du snapshot ».
    const fast = await startServer({
      port: 0,
      log: () => {},
      worldSubdivisions: SUBDIVISIONS,
      roomOptions: { tickRate: 60_000, bundleTicks: 600 },
      worldNow: () => 1_757_000_000_000,
    });
    try {
      const alice = await joinWorld("alice", fast);
      alice.send({ type: "settle", tile: desertTile });
      const settled = await alice.next("settled");
      alice.send({ type: "join", room: settled.room, name: "alice" });
      await alice.nth("welcome");
      alice.send({ type: "start", seed: 1, width: 32, height: 32 });
      // Le `start` porte le biome : chaque client construit son sim avec.
      expect((await alice.nth("start")).biome).toBe(Biome.Desert);

      // La colonie se conserve, puis se vide.
      await alice.nth("request_snapshot");
      const tick = alice.ofType("bundle").at(-1)!.to + 1;
      alice.send({ type: "snapshot", tick, data: bytes(9, 9) });
      await until("snapshot stocké", () => fast.world.snapshotFor(settled.room) !== undefined);
      alice.close();
      await until("salle détruite", () => fast.roomCount === 0);

      // Elle rouvre : pas de `start`, mais le `snapshot` rappelle le biome —
      // pour l'affichage seul, le sim restauré porte déjà sa carte (§11.6).
      const bob = await joinWorld("bob", fast);
      bob.send({ type: "visit", tile: desertTile });
      const destination = await bob.next("settled");
      bob.send({ type: "join", room: destination.room, name: "bob" });
      await bob.nth("welcome");
      expect((await bob.nth("snapshot")).biome).toBe(Biome.Desert);
    } finally {
      await fast.close();
    }
  });

  it("porte le jour de l'année du monde dans le start, cohérent avec son horloge", async () => {
    // Horloge du monde pilotée par le test, comme pour le temps gelé
    // (§11.6) : trente heures de jeu se sont écoulées depuis sa création,
    // soit un jour et demi de monde (`worldDayOfYear(30) === 1`).
    let worldNow = 1_757_000_000_000;
    const fast = await startServer({
      port: 0,
      log: () => {},
      worldSubdivisions: SUBDIVISIONS,
      worldHourMs: HOUR_MS,
      worldNow: () => worldNow,
    });
    try {
      worldNow += 30 * HOUR_MS;
      const alice = await joinWorld("alice", fast);
      alice.send({ type: "settle", tile: landTile });
      const settled = await alice.next("settled");
      alice.send({ type: "join", room: settled.room, name: "alice" });
      await alice.nth("welcome");
      alice.send({ type: "start", seed: 1, width: 32, height: 32 });
      const start = await alice.nth("start");
      expect(start.dayOfYear).toBe(1);
    } finally {
      await fast.close();
    }
  });

  it("refuse de visiter une case libre et de créer la salle d'une case libre", async () => {
    const alice = await joinWorld("alice");
    alice.send({ type: "visit", tile: landTile });
    expect((await alice.next("world_error")).code).toBe("not_settled");

    alice.send({ type: "join", room: `tile-${landTile}`, name: "alice" });
    expect((await alice.next("error")).code).toBe("not_settled");
    expect(server.roomCount).toBe(0);
  });

  it("laisse le mode salle simple inchangé", async () => {
    const alice = await connect();
    alice.send({ type: "join", room: "demo", name: "alice" });
    await alice.nth("welcome");
    alice.send({ type: "start", seed: 12_345, width: 64, height: 64 });
    const start = await alice.nth("start");
    // Hors monde, la graine reste celle du host.
    expect(start.seed).toBe(12_345);
    // Ni climat, ni jour de l'année, ni réputation : une salle simple n'a pas
    // de case, donc personne dont la réputation suivrait (§14).
    expect(start).not.toHaveProperty("climate");
    expect(start).not.toHaveProperty("dayOfYear");
    expect(start).not.toHaveProperty("goodwill");
    // Ni biome : le sim d'une salle simple prend celui du constructeur
    // ordinaire, la forêt tempérée (§3.2).
    expect(start).not.toHaveProperty("biome");
  });
});

describe("garde-fous avant hébergement public", () => {
  it("refuse une fondation au-delà de MAX_ROOMS (server_full)", async () => {
    const guarded = await startServer({ port: 0, log: () => {}, worldSubdivisions: SUBDIVISIONS, maxRooms: 1 });
    try {
      // Une salle ordinaire occupe déjà le seul emplacement disponible : la
      // fondation d'une colonie, qui ouvrirait tôt ou tard sa propre salle
      // « case », est donc refusée avant même de toucher le globe.
      const occupant = await connect(guarded);
      occupant.send({ type: "join", room: "salle-quelconque", name: "occupant" });
      await occupant.next("welcome");

      const alice = await joinWorld("alice", guarded);
      alice.send({ type: "settle", tile: landTile });
      const error = await alice.next("world_error");
      expect(error.code).toBe("server_full");
    } finally {
      await guarded.close();
    }
  });

  it("refuse un nom trop long pour world_join (bad_name)", async () => {
    const client = await connect();
    client.send({ type: "world_join", name: "x".repeat(33) });
    const error = await client.next("world_error");
    expect(error.code).toBe("bad_name");
  });
});

describe("caravanes", () => {
  /** Serveur à horloge de monde accélérée : les caravanes voyagent en ms. */
  let fast: RunningServer;

  beforeEach(async () => {
    fast = await startServer({
      port: 0,
      log: () => {},
      worldSubdivisions: SUBDIVISIONS,
      worldHourMs: HOUR_MS,
      caravanTickMs: 10,
    });
  });

  afterEach(async () => {
    await fast.close();
  });

  /** La dernière liste de caravanes reçue par un client. */
  const caravansOf = (client: TestClient): readonly Caravan[] =>
    client.ofType("world_caravans").at(-1)?.caravans ?? [];

  /** Attend qu'une caravane atteigne un statut, et la renvoie. */
  async function waitCaravan(client: TestClient, id: string, status: Caravan["status"]): Promise<Caravan> {
    await client.waitUntil(
      `caravane ${id} ${status}`,
      () => caravansOf(client).some((c) => c.id === id && c.status === status),
    );
    return caravansOf(client).find((c) => c.id === id)!;
  }

  /** Un joueur entré dans le monde, installé sur une case, sa salle en jeu. */
  async function openColony(name: string, tile: number): Promise<TestClient> {
    const client = await joinWorld(name, fast);
    client.send({ type: "settle", tile });
    await client.next("settled");
    client.send({ type: "join", room: `tile-${tile}`, name });
    await client.nth("welcome");
    client.send({ type: "start", seed: 1, width: 64, height: 64 });
    await client.nth("start");
    return client;
  }

  /** Expédie une caravane de `landTile` vers `toTile` et rend son identifiant. */
  async function depart(client: TestClient, toTile: number): Promise<string> {
    const known = new Set(caravansOf(client).map((c) => c.id));
    client.send({ type: "caravan_depart", fromTile: landTile, toTile, manifest, summary });
    await client.waitUntil("caravane annoncée", () => caravansOf(client).some((c) => !known.has(c.id)));
    return caravansOf(client).find((c) => !known.has(c.id))!.id;
  }

  it("voyage d'une colonie à l'autre et se fait livrer par l'hôte d'arrivée", async () => {
    const alice = await openColony("alice", landTile);
    const bob = await openColony("bob", nearTile);

    // Le monde annonce ses caravanes dès l'entrée, même vides.
    expect(bob.ofType("world_caravans")[0]!.caravans).toEqual([]);

    const aliceKey = keyOf(alice);
    const id = await depart(alice, nearTile);
    for (const client of [alice, bob]) {
      const caravan = await waitCaravan(client, id, "travelling");
      expect(caravan.owner).toBe(aliceKey);
      expect(caravan.ownerName).toBe("alice");
      expect(caravan.fromTile).toBe(landTile);
      expect(caravan.toTile).toBe(nearTile);
      expect(caravan.route[0]).toBe(landTile);
      expect(caravan.route.at(-1)).toBe(nearTile);
      expect(caravan.summary).toEqual(summary);
      expect(caravan.arrivesAt).toBeGreaterThan(caravan.departedAt);
      expect(caravan.progress).toBeLessThan(1);
    }

    // L'horloge tourne : l'hôte de la case d'arrivée reçoit le manifeste.
    const arrival = await bob.nth("caravan_arrive");
    expect(arrival).toEqual({ type: "caravan_arrive", id, tile: nearTile, manifest, summary });
    // Le serveur n'a rien décodé : les octets sont ceux d'alice, tels quels.
    expect(alice.ofType("caravan_arrive")).toEqual([]);
    expect((await waitCaravan(bob, id, "arrived")).progress).toBe(1);

    // L'hôte a injecté le convoi dans sa carte : il le confirme.
    bob.send({ type: "caravan_delivered", id });
    for (const client of [alice, bob]) {
      expect((await waitCaravan(client, id, "delivered")).currentTile).toBe(nearTile);
    }
  });

  it("attend l'ouverture de la salle d'arrivée quand la colonie est fermée", async () => {
    const alice = await openColony("alice", landTile);
    // bob fonde sa colonie mais n'y entre pas : sa salle n'existe pas.
    const bob = await joinWorld("bob", fast);
    bob.send({ type: "settle", tile: nearTile });
    await bob.next("settled");
    expect(fast.roomCount).toBe(1);

    const id = await depart(alice, nearTile);
    await waitCaravan(alice, id, "arrived");
    // Personne à qui livrer : l'arrivée patiente.
    expect(bob.ofType("caravan_arrive")).toEqual([]);

    // bob ouvre sa colonie : elle démarre en lobby, puis reçoit l'arrivée.
    bob.send({ type: "join", room: `tile-${nearTile}`, name: "bob" });
    expect((await bob.nth("welcome")).state).toBe("lobby");
    expect(bob.ofType("caravan_arrive")).toEqual([]);
    bob.send({ type: "start", seed: 1, width: 64, height: 64 });
    await bob.nth("start");

    const arrival = await bob.nth("caravan_arrive");
    expect(arrival.id).toBe(id);
    expect(arrival.manifest).toEqual(manifest);
    bob.send({ type: "caravan_delivered", id });
    await waitCaravan(bob, id, "delivered");
  });

  it("fonde la colonie du propriétaire en arrivant sur une case vierge", async () => {
    const alice = await openColony("alice", landTile);
    const id = await depart(alice, emptyTile);

    // À l'arrivée, la case devient une colonie d'alice… sans salle : la
    // colonie « naît » quand quelqu'un l'ouvre.
    await alice.waitUntil("colonie fondée par la caravane", () =>
      (alice.ofType("world_settlements").at(-1)?.settlements ?? []).some((s) => s.tile === emptyTile),
    );
    const settlements = alice.ofType("world_settlements").at(-1)!.settlements;
    expect(settlements.find((s) => s.tile === emptyTile)!.owner).toBe(keyOf(alice));
    expect(settlements.find((s) => s.tile === emptyTile)!.ownerName).toBe("alice");
    expect(fast.world.settlementCount).toBe(2);
    expect(fast.roomCount).toBe(1);
    await waitCaravan(alice, id, "arrived");
    expect(alice.ofType("caravan_arrive")).toEqual([]);

    // Alice ouvre sa nouvelle colonie : lobby, puis livraison après le start.
    // Une connexion ne tient qu'une salle, alice en ouvre donc une seconde.
    const owner = await connect(fast);
    owner.send({ type: "join", room: `tile-${emptyTile}`, name: "alice" });
    expect((await owner.nth("welcome")).state).toBe("lobby");
    expect(owner.ofType("caravan_arrive")).toEqual([]);
    owner.send({ type: "start", seed: 1, width: 64, height: 64 });
    await owner.nth("start");
    expect((await owner.nth("caravan_arrive")).id).toBe(id);
  });

  it("réémet l'arrivée au nouvel hôte si l'hôte change sans confirmer", async () => {
    const alice = await openColony("alice", landTile);
    const bob = await openColony("bob", nearTile);
    const carol = await connect(fast);
    carol.send({ type: "join", room: `tile-${nearTile}`, name: "carol" });
    await carol.nth("welcome");

    const id = await depart(alice, nearTile);
    expect((await bob.nth("caravan_arrive")).id).toBe(id);
    expect(carol.ofType("caravan_arrive")).toEqual([]);

    // bob s'en va sans confirmer : carol devient hôte et reçoit l'arrivée.
    bob.close();
    expect((await carol.nth("caravan_arrive")).id).toBe(id);
    carol.send({ type: "caravan_delivered", id });
    await waitCaravan(alice, id, "delivered");
  });

  it("fait demi-tour sur caravan_cancel avant la moitié du trajet", async () => {
    const alice = await openColony("alice", landTile);
    // Une destination lointaine : de quoi partir vraiment avant de renoncer.
    const id = await depart(alice, farTile);
    await alice.waitUntil("caravane en chemin", () => {
      const caravan = caravansOf(alice).find((c) => c.id === id);
      return caravan !== undefined && caravan.currentTile !== landTile;
    });

    alice.send({ type: "caravan_cancel", id });
    const returning = await waitCaravan(alice, id, "returning");
    expect(returning.toTile).toBe(landTile);
    expect(returning.fromTile).not.toBe(landTile);
    expect(returning.route.at(-1)).toBe(landTile);
    // Rentrer est une arrivée comme une autre : la salle de départ la reçoit.
    expect((await alice.nth("caravan_arrive")).tile).toBe(landTile);
    await waitCaravan(alice, id, "arrived");
  });

  it("refuse l'océan, la même case, une salle étrangère et une caravane inconnue", async () => {
    const alice = await openColony("alice", landTile);

    alice.send({ type: "caravan_depart", fromTile: landTile, toTile: unreachableTile, manifest, summary });
    expect((await alice.next("world_error")).code).toBe("caravan_no_route");

    alice.send({ type: "caravan_depart", fromTile: landTile, toTile: landTile, manifest, summary });
    expect((await alice.next("world_error")).code).toBe("caravan_same_tile");

    alice.send({ type: "caravan_depart", fromTile: landTile, toTile: 9999, manifest, summary });
    expect((await alice.next("world_error")).code).toBe("bad_tile");

    // bob est dans le monde mais dans aucune salle : il n'expédie rien.
    const bob = await joinWorld("bob", fast);
    bob.send({ type: "caravan_depart", fromTile: landTile, toTile: nearTile, manifest, summary });
    expect((await bob.next("world_error")).code).toBe("caravan_not_in_room");

    const id = await depart(alice, farTile);
    bob.send({ type: "caravan_cancel", id });
    expect((await bob.next("world_error")).code).toBe("not_owner");

    alice.send({ type: "caravan_cancel", id: "c404" });
    expect((await alice.next("world_error")).code).toBe("caravan_not_found");

    alice.send({ type: "caravan_delivered", id: "c404" });
    expect((await alice.next("world_error")).code).toBe("caravan_not_found");

    // Une caravane en vol n'est pas livrable, même par sa salle de départ.
    alice.send({ type: "caravan_delivered", id });
    expect((await alice.next("world_error")).code).toBe("caravan_not_found");

    // Hors monde, aucun ordre de caravane ne passe.
    const dave = await connect(fast);
    dave.send({ type: "caravan_depart", fromTile: landTile, toTile: nearTile, manifest, summary });
    expect((await dave.next("world_error")).code).toBe("not_in_world");
  });

  describe("depuis la connexion monde", () => {
    it("accepte le départ et la livraison depuis la connexion monde, et livre l'arrivée sur les deux connexions de l'hôte", async () => {
      // alice : une connexion de salle (jeu normal) et une connexion monde
      // distincte, reconnue par le même jeton — ce que fera `WorldClient` une
      // fois le relais paresseux du Worker retiré.
      const aliceRoom = await joinWorld("alice", fast);
      const token = aliceRoom.ofType("world_welcome")[0]!.token!;
      const aliceKey = keyOf(aliceRoom);
      aliceRoom.send({ type: "settle", tile: landTile });
      await aliceRoom.next("settled");
      aliceRoom.send({ type: "join", room: `tile-${landTile}`, name: "alice" });
      await aliceRoom.nth("welcome");
      aliceRoom.send({ type: "start", seed: 1, width: 64, height: 64 });
      await aliceRoom.nth("start");

      const aliceWorld = await joinWorld("alice (autre onglet)", fast, token);
      expect(keyOf(aliceWorld)).toBe(aliceKey);

      // Départ envoyé depuis la connexion MONDE, pas la connexion de salle.
      const id = await depart(aliceWorld, farTile);
      for (const client of [aliceRoom, aliceWorld]) {
        const caravan = await waitCaravan(client, id, "travelling");
        expect(caravan.owner).toBe(aliceKey);
        expect(caravan.fromTile).toBe(landTile);
      }

      // Elle rentre avant la moitié : l'arrivée revient sur la case de départ,
      // dont alice est déjà l'hôte sur ses deux connexions.
      await aliceWorld.waitUntil("caravane en chemin", () => {
        const caravan = caravansOf(aliceWorld).find((c) => c.id === id);
        return caravan !== undefined && caravan.currentTile !== landTile;
      });
      aliceWorld.send({ type: "caravan_cancel", id });
      await waitCaravan(aliceWorld, id, "returning");
      await waitCaravan(aliceWorld, id, "arrived");

      // Reçue sur les deux connexions de l'hôte, le client ignorant le doublon.
      expect((await aliceRoom.nth("caravan_arrive")).id).toBe(id);
      expect((await aliceWorld.nth("caravan_arrive")).id).toBe(id);

      // Confirmation depuis la connexion monde : acceptée puisqu'elle est
      // reconnue comme l'hôte de la salle d'arrivée (même clé).
      aliceWorld.send({ type: "caravan_delivered", id });
      for (const client of [aliceRoom, aliceWorld]) {
        expect((await waitCaravan(client, id, "delivered")).currentTile).toBe(landTile);
      }
    });

    it("refuse caravan_depart depuis la connexion monde d'un joueur absent de la salle", async () => {
      await openColony("alice", landTile);
      const outsider = await joinWorld("outsider", fast);
      outsider.send({ type: "caravan_depart", fromTile: landTile, toTile: nearTile, manifest, summary });
      expect((await outsider.next("world_error")).code).toBe("caravan_not_in_room");
    });

    it("accepte caravan_depart par repli sur le nom quand la connexion de salle n'a pas fait world_join", async () => {
      // La salle n'existe que si la case est colonisée : un fondateur
      // distinct s'en charge, sans jamais entrer dans la salle lui-même.
      const founder = await joinWorld("fondateur", fast);
      founder.send({ type: "settle", tile: landTile });
      await founder.next("settled");

      // Connexion de salle « brute » : `join` direct, sans `world_join` sur
      // cette connexion précise — le relais de salle n'a jamais exigé de
      // jeton (docs/protocol.md §11.2).
      const roomOnly = await connect(fast);
      roomOnly.send({ type: "join", room: `tile-${landTile}`, name: "alice" });
      await roomOnly.nth("welcome");

      // Connexion monde d'« alice » : aucun jeton, donc une identité neuve —
      // seul le nom la relie à la connexion de salle, en repli v1.
      const aliceWorld = await joinWorld("alice", fast);

      const known = new Set(caravansOf(aliceWorld).map((c) => c.id));
      aliceWorld.send({ type: "caravan_depart", fromTile: landTile, toTile: nearTile, manifest, summary });
      await aliceWorld.waitUntil("caravane annoncée", () => caravansOf(aliceWorld).some((c) => !known.has(c.id)));
      const caravan = caravansOf(aliceWorld).find((c) => !known.has(c.id))!;
      expect(caravan.fromTile).toBe(landTile);
      expect(caravan.owner).toBe(keyOf(aliceWorld));
    });
  });
});

describe("conservation du snapshot d'une colonie", () => {
  it("stocke le snapshot de l'hôte, puis rouvre la salle à son tick", async () => {
    // Horloge accélérée : 600 ticks par bundle toutes les 10 ms, donc les
    // 1800 ticks entre deux snapshots passent en une quarantaine de ms.
    const fast = await startServer({
      port: 0,
      log: () => {},
      worldSubdivisions: SUBDIVISIONS,
      roomOptions: { tickRate: 60_000, bundleTicks: 600 },
      // Horloge du monde figée : la colonie rouvre sans temps gelé, donc le
      // `snapshot` de réouverture n'emporte aucun `frozenTicks`.
      worldNow: () => 1_757_000_000_000,
    });
    try {
      const alice = await joinWorld("alice", fast);
      alice.send({ type: "settle", tile: landTile });
      const settled = await alice.next("settled");
      alice.send({ type: "join", room: settled.room, name: "alice" });
      await alice.nth("welcome");
      alice.send({ type: "start", seed: 1, width: 64, height: 64 });
      await alice.nth("start");

      // Snapshot de conservation : personne ne l'attend, il est pour le serveur.
      const request = await alice.nth("request_snapshot");
      expect(request.forPlayer).toBe(NO_PLAYER);

      const tick = alice.ofType("bundle").at(-1)!.to + 1;
      alice.send({ type: "snapshot", tick, data: bytes(1, 2, 3, 4) });
      await until("snapshot stocké", () => fast.world.snapshotFor(settled.room) !== undefined);
      const stored = fast.world.snapshotFor(settled.room)!;
      expect(stored.tick).toBe(tick);
      expect(stored.data).toEqual(bytes(1, 2, 3, 4));
      expect(stored.width).toBe(64);
      expect(stored.height).toBe(64);
      // Il n'a été relayé à personne : alice n'a reçu que sa propre trame.
      expect(alice.ofType("snapshot")).toEqual([]);

      // Tout le monde part : la salle disparaît, le snapshot reste.
      alice.close();
      await until("salle détruite", () => fast.roomCount === 0);
      expect(fast.world.snapshotFor(settled.room)?.tick).toBe(tick);
      expect(fast.world.settlementCount).toBe(1);

      // Quelqu'un revient : la salle rouvre en jeu, à partir du snapshot.
      const bob = await joinWorld("bob", fast);
      expect(bob.ofType("world_welcome")[0]!.settlements.map((s) => s.tile)).toEqual([landTile]);
      bob.send({ type: "visit", tile: landTile });
      const destination = await bob.next("settled");
      bob.send({ type: "join", room: destination.room, name: "bob" });

      const welcome = await bob.nth("welcome");
      expect(welcome.state).toBe("running");
      expect(welcome.tick).toBe(tick);
      expect(welcome.seed).toBe(settled.seed);
      expect(welcome.width).toBe(64);
      expect(welcome.height).toBe(64);
      expect(welcome.isHost).toBe(true);

      const snapshot = await bob.nth("snapshot");
      // `goodwill` accompagne toute réouverture de colonie : c'est la valeur
      // du **joueur**, pas celle du sim conservé (§14). `biome` l'accompagne
      // aussi, mais lui n'est qu'informatif : le sim conservé porte déjà sa
      // carte, le champ ne sert qu'à nommer le biome avant la première frame.
      expect(snapshot).toEqual({
        type: "snapshot",
        tick,
        data: bytes(1, 2, 3, 4),
        goodwill: DEFAULT_GOODWILL,
        biome: globe.tiles[landTile]!.biome,
        // Informative comme `biome` : le sim restauré porte déjà son échelle.
        dayScale: WORLD_DAY_SCALE,
      });

      // Puis les bundles reprennent à ce tick, sans rejeu de l'historique.
      await bob.waitUntil("des bundles après la réouverture", () => bob.ofType("bundle").length >= 2);
      const snapshotIndex = bob.received.findIndex((m) => m.type === "snapshot");
      const firstBundleIndex = bob.received.findIndex((m) => m.type === "bundle");
      expect(firstBundleIndex).toBeGreaterThan(snapshotIndex);
      const bundles = bob.ofType("bundle");
      expect(bundles[0]!.from).toBe(tick);
      expect(bundles[1]!.from).toBe(bundles[0]!.to + 1);
      // Personne n'a été sollicité pour un snapshot : le serveur avait l'état.
      expect(bob.ofType("request_snapshot")).toEqual([]);
    } finally {
      await fast.close();
    }
  });

  it("annonce le temps gelé au premier arrivant après une absence", async () => {
    // Horloge du monde pilotée par le test : cinq heures de jeu s'écoulent
    // pendant que la colonie est fermée (une heure de jeu = WORLD_HOUR_MS).
    let worldNow = 1_757_000_000_000;
    const fast = await startServer({
      port: 0,
      log: () => {},
      worldSubdivisions: SUBDIVISIONS,
      roomOptions: { tickRate: 60_000, bundleTicks: 600 },
      worldNow: () => worldNow,
    });
    try {
      const alice = await joinWorld("alice", fast);
      alice.send({ type: "settle", tile: landTile });
      const settled = await alice.next("settled");
      alice.send({ type: "join", room: settled.room, name: "alice" });
      await alice.nth("welcome");
      alice.send({ type: "start", seed: 1, width: 64, height: 64 });
      await alice.nth("start");
      await alice.nth("request_snapshot");

      const tick = alice.ofType("bundle").at(-1)!.to + 1;
      alice.send({ type: "snapshot", tick, data: bytes(1, 2, 3, 4) });
      await until("snapshot stocké", () => fast.world.snapshotFor(settled.room) !== undefined);
      expect(fast.world.snapshotFor(settled.room)?.savedAtHours).toBe(0);

      alice.close();
      await until("salle détruite", () => fast.roomCount === 0);
      worldNow += 5 * WORLD_HOUR_MS;
      // Cinq heures de jeu, converties par la **même** heure que l'horloge du
      // monde : `ticks_par_jour / 24` à l'échelle du serveur (§11.6).
      expect(fast.world.frozenTicksFor(settled.room)).toBe(5 * ticksPerHour(WORLD_DAY_SCALE));

      const bob = await joinWorld("bob", fast);
      bob.send({ type: "visit", tile: landTile });
      const destination = await bob.next("settled");
      bob.send({ type: "join", room: destination.room, name: "bob" });
      const welcome = await bob.nth("welcome");
      expect(welcome.isHost).toBe(true);

      // L'hôte reçoit l'état **et** le temps à rattraper : c'est lui qui
      // émettra `FastForward` en première commande (docs/protocol.md §11.6).
      const snapshot = await bob.nth("snapshot");
      expect(snapshot.tick).toBe(tick);
      expect(snapshot.data).toEqual(bytes(1, 2, 3, 4));
      expect(snapshot.frozenTicks).toBe(90_000);
      expect(snapshot.dayScale).toBe(WORLD_DAY_SCALE);

      // Le joueur repart sans avoir rien rattrapé, puis revient plus tard : le
      // temps gelé est recalculé depuis le même état conservé. Soixante heures
      // de jeu (cinq heures réelles), puis bien plus que le plafond.
      let back = bob;
      for (const [hours, expected] of [
        [60, 1_080_000],
        [24 * 365, maxFrozenTicks(WORLD_DAY_SCALE)],
      ] as const) {
        back.close();
        await until("salle refermée", () => fast.roomCount === 0);
        worldNow = 1_757_000_000_000 + hours * WORLD_HOUR_MS;
        back = await connect(fast);
        back.send({ type: "join", room: settled.room, name: "bob" });
        const again = await back.nth("snapshot");
        expect(again.tick).toBe(tick);
        expect(again.frozenTicks).toBe(expected);
      }
    } finally {
      await fast.close();
    }
  });
});
