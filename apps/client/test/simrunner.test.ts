/**
 * La cadence du jeu, éprouvée sans navigateur, sans WASM et sans Worker.
 *
 * `SimRunner` n'a ni timer ni `postMessage` : on lui donne une horloge à la
 * main (`advance(nowMs)`) et on regarde ce qu'il répond. Le sim est remplacé
 * par un faux qui compte les ticks et pilote ses numéros de version : ce qui
 * est vérifié ici est la boucle, pas le gameplay.
 */

import { describe, expect, it } from "vitest";

import { HASH_EVERY_FRAMES } from "../src/worker/protocol";
import {
  BASE_TICK_MS,
  foodFreshnessOf,
  MAX_TICKS_PER_STEP,
  SimRunner,
  type LockstepLike,
  type RunnerSim,
} from "../src/worker/SimRunner";

class FakeSim implements RunnerSim {
  readonly width = 4;
  readonly height = 3;
  /** Ticks exécutés au total. */
  ticks = 0;
  mapV = 1;
  overlayV = 1;
  indoorV = 1;
  fireV = 1;
  hashCalls = 0;
  disposed = false;
  applied: string[] = [];

  urgentPatient(): number | undefined { return undefined; }
  firstAid(): Uint32Array { return new Uint32Array(); }

  tick(): number {
    return this.ticks;
  }

  step(n: number): void {
    this.ticks += n;
  }

  applyEncoded(bytes: Uint8Array): void {
    this.applied.push(bytes.join(","));
  }

  hash(): string {
    this.hashCalls += 1;
    return `h${this.ticks}`;
  }

  snapshot(): Uint8Array {
    return new Uint8Array([1, 2, 3]);
  }

  mapVersion(): number {
    return this.mapV;
  }

  overlayVersion(): number {
    return this.overlayV;
  }

  indoorVersion(): number {
    return this.indoorV;
  }

  indoor(): Uint8Array {
    return this.cells(0);
  }

  /** Cases en feu simulées ; `fire()` renvoie tout éteint par défaut, écrasable par les tests. */
  fireCountValue = 0;
  fireBuf: Uint8Array | null = null;

  fireVersion(): number {
    return this.fireV;
  }

  fireCount(): number {
    return this.fireCountValue;
  }

  fire(): Uint8Array {
    return this.fireBuf ?? this.cells(0);
  }

  /** Bêtes de la colonie simulées ; écrasable par les tests. */
  livestockCountValue = 0;

  livestockCount(): number {
    return this.livestockCountValue;
  }

  private cells(fill: number): Uint8Array {
    return new Uint8Array(this.width * this.height).fill(fill);
  }

  tiles(): Uint8Array {
    return this.cells(3);
  }

  features(): Uint8Array {
    return this.cells(1);
  }

  zones(): Uint8Array {
    return this.cells(2);
  }

  designations(): Uint8Array {
    return this.cells(0);
  }

  /** Ids simulés dans le tampon `pawns` : muable, pour éprouver le cache des noms. */
  pawnIds: number[] = [1];
  /** Nombre d'appels à `pawnName`, pour vérifier qu'il n'est pas fait à chaque frame. */
  nameCalls = 0;

  pawns(): Int32Array {
    const out: number[] = [];
    for (const id of this.pawnIds) out.push(id, 256, 512, 0, 800, 900, 700, 0, -1, 0, 0, 1000);
    return new Int32Array(out);
  }

  itemsBuf: Int32Array = new Int32Array([1, 0, 5, 2, 2]);

  items(): Int32Array {
    return this.itemsBuf;
  }

  /** Fraîcheur simulée par id de pile ; absente = -1 (non périssable ou id inconnu). */
  freshnessById = new Map<number, number>();

  itemFreshness(id: number): number {
    return this.freshnessById.get(id) ?? -1;
  }

  blueprints(): Int32Array {
    return new Int32Array(0);
  }

  events(): Int32Array {
    return new Int32Array(0);
  }

  priorities(): Int32Array {
    return new Int32Array([1, 3, 3, 3, 3, 3, 3]);
  }

  skills(): Int32Array {
    return new Int32Array([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  }

  health(): Int32Array {
    return new Int32Array([1, 1000, 100, 0]);
  }

  animals(): Int32Array {
    return new Int32Array(0);
  }

  pawnName(id: number): string {
    this.nameCalls += 1;
    return `pawn${id}`;
  }

  storedTotals(): Uint32Array {
    return new Uint32Array([1, 2, 3, 4, 5, 6]);
  }

  craftTargets(): Uint32Array {
    return new Uint32Array([0, 0, 0, 0, 0, 0, 0, 0, 0]);
  }

  weapons(): Int32Array {
    return new Int32Array(0);
  }

  apparel(): Int32Array {
    return new Int32Array(0);
  }

  traits(): Int32Array {
    return new Int32Array(0);
  }

  /** Manifestes de caravane en attente : pilotable, le `frame` les porte. */
  departures = 0;

  departuresCount(): number {
    return this.departures;
  }

  weather(): number {
    return 1;
  }

  timeOfDay(): number {
    return 120;
  }

  ticksPerDay(): number {
    return 14400;
  }

  season(): number {
    return 1;
  }

  /** Forêt tempérée : le biome du constructeur ordinaire du sim. */
  biome(): number {
    return 4;
  }

  dayOfYear(): number {
    return 20;
  }

  yearDays(): number {
    return 60;
  }

  outdoorTemperature(): number {
    return 120;
  }

  difficultyValue = 2;

  difficulty(): number {
    return this.difficultyValue;
  }

  wealthValue = 0;

  wealth(): number {
    return this.wealthValue;
  }

  raidStatusValue = new Uint32Array([0, 0, 0, 0, 0, 0xffffffff]);

  deferredPaving(): string[] { return []; }
  story(): string[] { return []; }
  aidStatus() { return []; }
  contract() { return []; }
  reunion(): number[] { return []; }
  stars(): number[] { return []; }
  lesson(): number[] { return []; }
  harvestMeal(): number[] { return []; }
  missedMeal() { return []; }
  frost() { return []; }
  beacon() { return []; }
  gathering() { return []; }
  storyNotes() { return {}; }
  traveler() { return new Uint32Array(); }
  travelerName() { return ""; }
  hasCarcass(): boolean { return false; }
  foodShortage(): Uint32Array {
    return new Uint32Array();
  }

  passageRisks(): Uint32Array { return new Uint32Array([0]); }
  raidStatus(): Uint32Array {
    return this.raidStatusValue.slice();
  }

  traderPresentValue = -1;

  traderPresent(): number {
    return this.traderPresentValue;
  }

  traderLeavesInValue = 0;

  traderLeavesIn(): number {
    return this.traderLeavesInValue;
  }

  traderOffers(): Int32Array {
    return new Int32Array(0);
  }

  buyPrices(): Uint32Array {
    return new Uint32Array(19);
  }

  researchStateBuf = new Uint32Array([
    255, 0, 2000, 0, 0, 2500, 0, 0, 2500, 0, 0, 3000, 0, 0, 3000, 0, 0, 3500, 0,
  ]);

  researchState(): Uint32Array {
    return this.researchStateBuf;
  }

  goodwillBuf = new Int32Array([-20, -20, 10]);

  goodwill(): Int32Array {
    return this.goodwillBuf;
  }

  lastRaidFactionValue = -1;

  lastRaidFaction(): number {
    return this.lastRaidFactionValue;
  }

  dispose(): void {
    this.disposed = true;
  }
}

/** Lockstep de laboratoire : on décide du retard et de ce que `pump` rend. */
class FakeLockstep implements LockstepLike {
  lag = 0;
  /** Budgets reçus, dans l'ordre. */
  readonly budgets: number[] = [];
  available = 0;

  pump(maxTicks: number): number {
    this.budgets.push(maxTicks);
    const executed = Math.min(maxTicks, this.available);
    this.available -= executed;
    return executed;
  }
}

/** Runner solo prêt à tourner, avec son premier `frame` déjà consommé. */
function soloStarted(): { runner: SimRunner; sim: FakeSim } {
  const runner = new SimRunner();
  const sim = new FakeSim();
  runner.setSim(sim);
  // Premier `advance` : dt nul, il ne sert qu'à poser l'horloge et à émettre
  // la carte, les calques et un `frame` initial.
  runner.advance(0);
  return { runner, sim };
}

describe("SimRunner en solo", () => {
  it("exécute exactement le nombre de ticks que le temps écoulé autorise", () => {
    const { runner, sim } = soloStarted();
    const out = runner.advance(100);
    expect(out.ticks).toBe(Math.floor(100 / BASE_TICK_MS)); // 6
    expect(sim.ticks).toBe(out.ticks);
  });

  it("borne le rattrapage à huit ticks par appel", () => {
    const { runner, sim } = soloStarted();
    // Une seconde d'un coup vaudrait 60 ticks : on en fait 8 et on lâche le reste.
    expect(runner.advance(1000).ticks).toBe(MAX_TICKS_PER_STEP);
    expect(sim.ticks).toBe(MAX_TICKS_PER_STEP);
    // Le temps en trop a été abandonné, pas mis en réserve.
    expect(runner.advance(1020).ticks).toBe(1);
  });

  it("n'exécute rien en pause et gèle l'accumulateur", () => {
    const { runner, sim } = soloStarted();
    runner.setPaused(true);
    const paused = runner.advance(1000);
    expect(paused.ticks).toBe(0);
    expect(paused.frame).toBeNull();
    expect(sim.ticks).toBe(0);
    // À la reprise, la seconde passée en pause n'est pas rattrapée.
    runner.setPaused(false);
    expect(runner.advance(1020).ticks).toBe(1);
    expect(sim.ticks).toBe(1);
  });

  it("respecte la vitesse x3", () => {
    const { runner, sim } = soloStarted();
    runner.setSpeed(3);
    const out = runner.advance(30);
    expect(out.ticks).toBe(Math.floor(30 / (BASE_TICK_MS / 3))); // 5
    expect(sim.ticks).toBe(5);
    // La même durée à x1 n'aurait donné qu'un tick.
    const solo = soloStarted();
    expect(solo.runner.advance(30).ticks).toBe(1);
  });

  it("émet un `frame` par lot de ticks, et aucun sans tick", () => {
    const runner = new SimRunner();
    const sim = new FakeSim();
    runner.setSim(sim);
    // Le premier `frame` part même sans tick : sinon l'écran resterait vide.
    const start = runner.advance(0);
    expect(start.ticks).toBe(0);
    expect(start.frame).not.toBeNull();
    // Trop peu de temps pour un tick : rien à montrer.
    const idle = runner.advance(1);
    expect(idle.ticks).toBe(0);
    expect(idle.frame).toBeNull();
    // Un lot de plusieurs ticks ne donne qu'un `frame`, celui de l'état final.
    const batch = runner.advance(100);
    expect(batch.ticks).toBe(6);
    expect(batch.frame?.tick).toBe(6);
  });

  it("n'émet carte et calques qu'au changement de version", () => {
    const runner = new SimRunner();
    const sim = new FakeSim();
    runner.setSim(sim);
    const first = runner.advance(0);
    expect(first.map?.mapVersion).toBe(1);
    expect(first.overlays?.overlayVersion).toBe(1);
    expect(first.map?.tiles).toEqual(sim.tiles());

    const same = runner.advance(100);
    expect(same.ticks).toBe(6);
    expect(same.map).toBeNull();
    expect(same.overlays).toBeNull();

    sim.mapV = 2;
    const changed = runner.advance(200);
    expect(changed.map?.mapVersion).toBe(2);
    expect(changed.overlays).toBeNull();

    sim.overlayV = 7;
    const overlaid = runner.advance(300);
    expect(overlaid.map).toBeNull();
    expect(overlaid.overlays?.overlayVersion).toBe(7);
  });

  it("n'émet la couche intérieure qu'au changement de version, séparément des calques", () => {
    const runner = new SimRunner();
    const sim = new FakeSim();
    runner.setSim(sim);
    const first = runner.advance(0);
    expect(first.indoor?.indoorVersion).toBe(1);
    expect(first.indoor?.indoor).toEqual(sim.indoor());

    const same = runner.advance(100);
    expect(same.indoor).toBeNull();
    // Un mur posé (overlayV inchangé) ne rebâtit que l'intérieur, pas les calques.
    sim.indoorV = 3;
    const changed = runner.advance(200);
    expect(changed.indoor?.indoorVersion).toBe(3);
    expect(changed.overlays).toBeNull();
  });

  it("n'émet la couche de feu qu'au changement de version, et porte son compteur dans chaque `frame`", () => {
    const runner = new SimRunner();
    const sim = new FakeSim();
    sim.fireCountValue = 2;
    sim.fireBuf = new Uint8Array([0, 2, 0, 1]);
    runner.setSim(sim);
    const first = runner.advance(0);
    expect(first.fire?.fireVersion).toBe(1);
    expect(first.fire?.fire).toEqual(sim.fire());
    // Le compteur, lui, voyage à chaque `frame`, indépendamment de la version.
    expect(first.frame?.fireCount).toBe(2);

    const same = runner.advance(100);
    expect(same.fire).toBeNull();
    expect(same.frame?.fireCount).toBe(2);

    // Un changement d'intensité (version bougée) rebâtit la couche seule.
    sim.fireV = 5;
    sim.fireCountValue = 0;
    const changed = runner.advance(200);
    expect(changed.fire?.fireVersion).toBe(5);
    expect(changed.overlays).toBeNull();
    expect(changed.indoor).toBeNull();
    expect(changed.frame?.fireCount).toBe(0);
  });

  it("porte le compte de bêtes de la colonie dans chaque `frame` (`sim-wasm::livestock_count`)", () => {
    const runner = new SimRunner();
    const sim = new FakeSim();
    sim.livestockCountValue = 3;
    runner.setSim(sim);
    const first = runner.advance(0);
    expect(first.frame?.livestockCount).toBe(3);

    sim.livestockCountValue = 0;
    const changed = runner.advance(100);
    expect(changed.frame?.livestockCount).toBe(0);
  });

  it("ne porte le hash qu'un `frame` sur trente", () => {
    const { runner, sim } = soloStarted();
    // Le `frame` initial comptait pour un : le prochain hash est trente plus loin.
    expect(sim.hashCalls).toBe(1);
    const hashes: (string | null)[] = [];
    for (let i = 1; i <= HASH_EVERY_FRAMES; i++) {
      const out = runner.advance(i * 100);
      expect(out.frame).not.toBeNull();
      hashes.push(out.frame!.hash);
    }
    expect(hashes.filter((h) => h !== null).length).toBe(1);
    // Et c'est bien le trentième d'après le premier.
    expect(hashes[HASH_EVERY_FRAMES - 1]).not.toBeNull();
    expect(sim.hashCalls).toBe(2);
  });

  it("libère le sim précédent et réémet tout à l'adoption du suivant", () => {
    const { runner, sim } = soloStarted();
    runner.advance(100);
    const next = new FakeSim();
    runner.setSim(next);
    expect(sim.disposed).toBe(true);
    expect(next.disposed).toBe(false);
    // Versions oubliées : la carte et les calques repartent, `frame` compris.
    const out = runner.advance(101);
    expect(out.ticks).toBe(0);
    expect(out.map).not.toBeNull();
    expect(out.overlays).not.toBeNull();
    expect(out.frame).not.toBeNull();
  });

  it("ne recalcule les noms que si la liste des ids change", () => {
    const { runner, sim } = soloStarted();
    expect(sim.nameCalls).toBe(1); // premier `frame` : un pawn, un appel
    const first = runner.advance(100);
    expect(first.frame?.names).toEqual({ 1: "pawn1" });
    expect(sim.nameCalls).toBe(1); // même id : pas de nouvel appel

    // Même liste d'ids sur plusieurs frames : toujours pas de recalcul.
    runner.advance(200);
    runner.advance(300);
    expect(sim.nameCalls).toBe(1);

    // Un pawn de plus : la liste change, les noms sont recalculés.
    sim.pawnIds = [1, 2];
    const grown = runner.advance(400);
    expect(grown.frame?.names).toEqual({ 1: "pawn1", 2: "pawn2" });
    expect(sim.nameCalls).toBe(3); // les deux ids relus

    // Un pawn disparu : la liste change encore, même sans en ajouter.
    sim.pawnIds = [2];
    const shrunk = runner.advance(500);
    expect(shrunk.frame?.names).toEqual({ 2: "pawn2" });
  });

  it("numérote les homonymes seulement, ni un prénom unique ni une bête", () => {
    const { runner, sim } = soloStarted();
    const called: Record<number, string> = { 1: "Maxime", 2: "Marie", 5: "Marie", 7: "Cerf", 8: "Cerf" };
    sim.pawnName = (id) => called[id];
    sim.animals = () => Int32Array.of(7, 0, 0, 8, 0, 0);
    sim.pawnIds = [1, 2, 5, 7, 8];
    expect(runner.advance(100).frame?.names).toEqual({ 1: "Maxime", 2: "Marie n°2", 5: "Marie n°5", 7: "Cerf", 8: "Cerf" });
    // L'autre partie, le prénom redevient unique et retrouve sa forme courte.
    sim.pawnIds = [1, 5];
    expect(runner.advance(200).frame?.names).toEqual({ 1: "Maxime", 5: "Marie" });
  });

  it("ne fait rien tant qu'aucun sim n'est adopté", () => {
    const runner = new SimRunner();
    const out = runner.advance(1000);
    expect(out).toEqual({ ticks: 0, map: null, overlays: null, indoor: null, fire: null, frame: null });
  });

  it("porte la réputation des factions PNJ et la tribu du dernier raid dans chaque `frame`", () => {
    const runner = new SimRunner();
    const sim = new FakeSim();
    sim.goodwillBuf = new Int32Array([-60, 40, 55]);
    sim.lastRaidFactionValue = 1;
    runner.setSim(sim);
    const first = runner.advance(0);
    expect(Array.from(first.frame?.goodwill ?? [])).toEqual([-60, 40, 55]);
    expect(first.frame?.lastRaidFaction).toBe(1);

    sim.lastRaidFactionValue = -1;
    const changed = runner.advance(100);
    expect(changed.frame?.lastRaidFaction).toBe(-1);
  });

  it("porte la fraîcheur la plus basse par genre dans le `frame`", () => {
    const { runner, sim } = soloStarted();
    sim.itemsBuf = new Int32Array([
      1, 4, 5, 0, 0, // pile 1 : légumes (genre 4)
      2, 4, 3, 1, 0, // pile 2 : légumes aussi, plus vieille
      3, 12, 2, 2, 2, // pile 3 : viande (genre 12), genre inconnu du sim (`-1`)
    ]);
    sim.freshnessById.set(1, 800);
    sim.freshnessById.set(2, 300);
    sim.freshnessById.set(3, -1);
    const out = runner.advance(100);
    expect(out.frame?.foodFreshness[4]).toBe(300); // la plus basse des deux piles de légumes
    expect(out.frame?.foodFreshness[12]).toBe(-1); // genre non périssable (ou pile disparue)
    expect(out.frame?.foodFreshness[0]).toBe(-1); // aucune pile de bois sur la carte
  });
});

describe("foodFreshnessOf", () => {
  it("prend le minimum par genre, ignore les genres sans pile valide", () => {
    const sim = new FakeSim();
    sim.freshnessById.set(1, 900);
    sim.freshnessById.set(2, 400);
    const items = new Int32Array([1, 3, 10, 0, 0, 2, 3, 5, 1, 0]); // deux piles de baies (genre 3)
    const out = foodFreshnessOf(sim, items);
    expect(out.length).toBe(19);
    expect(out[3]).toBe(400);
    expect(out[0]).toBe(-1);
  });

  it("renvoie -1 pour un genre entièrement non périssable", () => {
    const sim = new FakeSim();
    // `freshnessById` vide : `itemFreshness` renvoie -1 pour toute pile, comme le bois.
    const items = new Int32Array([1, 0, 40, 0, 0]);
    expect(foodFreshnessOf(sim, items)[0]).toBe(-1);
  });

  it("ignore un genre hors bornes sans planter", () => {
    const sim = new FakeSim();
    sim.freshnessById.set(1, 500);
    const items = new Int32Array([1, 99, 1, 0, 0]);
    expect(() => foodFreshnessOf(sim, items)).not.toThrow();
  });
});

describe("SimRunner en multi", () => {
  it("laisse l'horloge au serveur et borne le rattrapage à huit ticks", () => {
    const lockstep = new FakeLockstep();
    const runner = new SimRunner({ lockstep });
    const sim = new FakeSim();
    runner.setSim(sim);
    runner.advance(0);

    // Rien reçu : le temps qui passe n'avance pas le sim d'un pouce.
    expect(runner.advance(1000).ticks).toBe(0);
    expect(sim.ticks).toBe(0);

    lockstep.available = 20;
    const out = runner.advance(1016);
    expect(out.ticks).toBe(MAX_TICKS_PER_STEP);
    expect(lockstep.budgets.at(-1)).toBe(MAX_TICKS_PER_STEP);
  });

  it("rattrape plus fort au-delà de soixante ticks de retard", () => {
    const lockstep = new FakeLockstep();
    const runner = new SimRunner({ lockstep });
    runner.setSim(new FakeSim());
    runner.advance(0);
    lockstep.lag = 61;
    lockstep.available = 100;
    expect(runner.advance(16).ticks).toBe(30);
    expect(lockstep.budgets.at(-1)).toBe(30);
  });

  it("refuse la pause et les vitesses : l'horloge du serveur ne s'arrête pas", () => {
    const lockstep = new FakeLockstep();
    const runner = new SimRunner({ lockstep });
    const sim = new FakeSim();
    runner.setSim(sim);
    runner.setStorySpeed(true);
    sim.harvestMeal = () => basket();
    sim.passageRisks = () => new Uint32Array([0, 43, 18, 18, 1, 1]);
    sim.urgentPatient = () => { throw new Error("Lecture de secours solo en coop"); };
    runner.setPaused(true);
    runner.setSpeed(3);
    expect(runner.paused).toBe(false);
    expect(runner.speed).toBe(1);
    runner.advance(0);
    lockstep.available = 3;
    const output = runner.advance(16);
    expect(output.ticks).toBe(3);
    expect(output.frame?.slowdown).toBeUndefined();
  });

  it("reporte le retard du lockstep dans le `frame`", () => {
    const lockstep = new FakeLockstep();
    const runner = new SimRunner({ lockstep });
    runner.setSim(new FakeSim());
    lockstep.lag = 12;
    const out = runner.advance(0);
    expect(out.frame?.lag).toBe(12);
  });
});

function basket(second = 0, left = 7200) {
  return [0, 1, 2, 24, 20, 8, 2, 6, 0, left, second];
}

describe("Retour à ×1 pour les récits", () => {
  function start() {
    const runner = new SimRunner();
    const sim = new FakeSim();
    runner.setSim(sim);
    runner.setSpeed(10);
    runner.advance(0);
    return { sim, runner };
  }

  it("suit le plan malgré une interruption, un autre colon et une nouvelle pose à la même case", () => {
    const { sim, runner } = start();
    runner.setStorySpeed(true);
    let id = 43;
    sim.blueprints = () => new Int32Array([id, 1, 0, 18, 18, 5, 5, 0]);
    sim.passageRisks = () => sim.ticks < 3 || (sim.ticks > 5 && sim.ticks < 13)
      ? new Uint32Array([1]) : new Uint32Array([0, id, 18, 18, sim.ticks > 5 ? 2 : 1, 1]);
    expect(runner.advance(20).frame?.slowdown?.reason).toBe("Dernière issue");
    expect(sim.ticks).toBe(3);
    runner.setSpeed(5);
    runner.advance(40);
    runner.advance(60);
    expect(runner.speed).toBe(5);
    id++;
    expect(runner.advance(80).frame?.slowdown?.previous).toBe(5);
  });

  it("présente aussi une issue chargée au dernier tick et respecte la pause", () => {
    const { runner } = start();
    runner.setStorySpeed(true);
    const load = () => {
      const sim = new FakeSim();
      sim.blueprints = () => new Int32Array([43, 1, 0, 18, 18, 5, 5, 0]);
      sim.passageRisks = () => new Uint32Array([0, 43, 18, 18, 1, 1]);
      runner.setSim(sim);
    };
    load();
    runner.setPaused(true);
    expect(runner.advance(30).frame?.slowdown).toBeUndefined();
    runner.setPaused(false);
    expect(runner.advance(50).frame?.slowdown).toBeUndefined();
    load();
    const out = runner.advance(100);
    expect(out.ticks).toBe(0);
    expect(out.frame?.slowdown?.previous).toBe(10);
  });

  it("ralentit une seule fois à la proposition de chantier", () => {
    const { sim, runner } = start();
    runner.setStorySpeed(true);
    sim.lesson = () => [0];
    expect(runner.advance(20).frame?.slowdown?.reason).toBe("Premier chantier à deux");
    expect(runner.speed).toBe(1);
    runner.setSpeed(10);
    sim.lesson = () => [1];
    runner.advance(40);
    expect(runner.speed).toBe(10);
  });

  it("reste facultatif et ne réagit pas à une offre déjà affichée", () => {
    const { sim, runner } = start();
    sim.harvestMeal = () => basket();
    runner.advance(20);
    runner.setStorySpeed(true);
    runner.advance(40);
    expect(runner.speed).toBe(10);
  });

  it("regroupe deux choix et respecte la reprise manuelle jusqu'au retour du panier", () => {
    const { sim, runner } = start();
    runner.setStorySpeed(true);
    sim.harvestMeal = () => basket();
    sim.traveler = () => new Uint32Array([0, 8, 9, 300]);
    expect(runner.advance(20).frame?.slowdown).toEqual({
      reason: "Premier panier · Le foulard rouge", previous: 10, revision: 1,
    });
    expect(runner.speed).toBe(1);
    // Le temps restant du lot de 20 ms est désormais consommé à ×1.
    expect(runner.advance(40).ticks).toBe(2);
    runner.setSpeed(5);
    sim.harvestMeal = () => basket(0, 6000);
    expect(runner.advance(60).frame?.slowdown).toBeUndefined();
    expect(runner.speed).toBe(5);
    sim.harvestMeal = () => basket(1);
    expect(runner.advance(80).frame?.slowdown?.previous).toBe(5);
  });

  it("coupe un lot accéléré au tick précis de la nouvelle offre", () => {
    const { sim, runner } = start();
    runner.setStorySpeed(true);
    sim.harvestMeal = () => sim.ticks >= 4 ? basket() : [];
    const frame = runner.advance(30);
    expect(frame.ticks).toBe(4);
    expect(frame.frame?.slowdown?.previous).toBe(10);
    expect(sim.ticks).toBe(4);
  });

  it("ignore la sauvegarde et distingue deux numéros consécutifs du carnet", () => {
    const { runner } = start();
    runner.setStorySpeed(true);
    const restored = new FakeSim();
    restored.harvestMeal = () => basket();
    restored.story = () => ["7", "Offre", "", "a", "b", "200", ""];
    runner.setSim(restored);
    expect(runner.advance(20).frame?.slowdown).toBeUndefined();
    restored.story = () => ["8", "Offre", "", "a", "b", "200", ""];
    expect(runner.advance(40).frame?.slowdown?.reason).toBe("Offre");
  });

  it("ne touche ni à la pause ni à la vitesse choisie en pause", () => {
    const { runner, sim } = start();
    runner.setStorySpeed(true);
    runner.setPaused(true);
    sim.harvestMeal = () => basket();
    runner.requestFrame();
    expect(runner.advance(20).frame?.slowdown).toBeUndefined();
    expect(runner.paused).toBe(true);
    runner.setPaused(false);
    runner.advance(40);
    expect(runner.speed).toBe(10);
  });
});
