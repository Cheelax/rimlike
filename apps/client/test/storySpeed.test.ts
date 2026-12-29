import { desertTrail } from "./desertTrail";
import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { initSync } from "../src/wasm/sim.js";
import { SimHandle } from "../src/sim/SimHandle";
import { aidPage, aidRows } from "../src/aidTiming";
import { encodeFirstAid, encodeHarvestMeal, encodeTeachBuild, encodeReplaceMedic } from "../src/sim/commands";
import { SimRunner } from "../src/worker/SimRunner";

beforeAll(() => {
  initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });
});

// Horloge pilotée, sans latence de rendu. Les mesures Chromium sont séparées.
it.each([1, 10])("leçon à ×%i avec trois secondes de réaction", async speed => {
  const snapshot = readFileSync(new URL("../../../docs/benchmarks/recits/autonomie-450.bin", import.meta.url));
  for (const enabled of [false, true]) {
    const runner = new SimRunner();
    const sim = await SimHandle.restore(snapshot);
    try {
      runner.setSim(sim);
      runner.setStorySpeed(enabled);
      runner.setSpeed(speed);
      let now = 0;
      runner.advance(now);
      while (!sim.lesson().length && now < 1500) runner.advance(now += 20);
      expect(sim.lesson()[0]).toBe(0);
      expect(runner.speed).toBe(enabled ? 1 : speed);
      for (let i = 0; i < 150; i++) runner.advance(now += 20);
      sim.applyEncoded(encodeTeachBuild(true));
      runner.setSpeed(10);
      for (let i = 0; i < 60; i++) runner.advance(now += 20);
      expect(sim.lesson()[0]).toBe(speed === 10 && !enabled ? 6 : 4);
      expect(runner.speed).toBe(10);
    } finally {
      runner.setSim(null);
    }
  }
});

it.each([1, 4])("D%i à ×10, réponse trois secondes après le premier affichage", async seed => {
  const snapshot = readFileSync(new URL(`../../../docs/benchmarks/recits/rythme-d${seed}.bin`, import.meta.url));
  for (const enabled of [false, true]) {
    const runner = new SimRunner();
    const sim = await SimHandle.restore(snapshot);
    try {
      runner.setSim(sim);
      runner.setStorySpeed(enabled);
      runner.setSpeed(10);
      let now = 0;
      runner.advance(now);
      while (!sim.harvestMeal().length && now < 1000) runner.advance(now += 20);
      expect(sim.harvestMeal()[0]).toBe(0);
      expect(runner.speed).toBe(enabled ? 1 : 10);
      if (enabled) expect(sim.tick()).toBe(seed === 1 ? 22166 : 24679);
      for (let i = 0; i < 150; i++) runner.advance(now += 20);
      sim.applyEncoded(encodeHarvestMeal(true));
      runner.setSpeed(10);
      while ([0, 1, 2, 8].includes(sim.harvestMeal()[0]) && now < 20000) runner.advance(now += 20);
      expect(sim.harvestMeal()[0]).toBe(enabled ? 3 : 5);
    } finally {
      runner.setSim(null);
    }
  }
});

it.each([false, true])("piste du matin à ×10, retour à ×1 activé = %s", async enabled => {
  const snapshot = readFileSync(new URL("../../../crates/sim/tests/fixtures/stone-v36.bin", import.meta.url));
  const runner = new SimRunner();
  const sim = await SimHandle.restore(snapshot);
  try {
    runner.setSim(sim);
    runner.setStorySpeed(enabled);
    runner.setSpeed(10);
    runner.advance(0);
    runner.advance(20);
    expect(sim.stars()[18]).toBe(0);
    expect(runner.speed).toBe(enabled ? 1 : 10);
    for (let i = 2; i < 170; i++) runner.advance(i * 20);
    expect(sim.stars()[18]).toBe(enabled ? 0 : 7);
  } finally {
    runner.setSim(null);
  }
});

it.each([false, true])("détection du relais à ×10, retour à ×1 activé = %s", async enabled => {
  const waiting = desertTrail();
  const bytes = waiting.snapshot();
  waiting.free();
  const runner = new SimRunner();
  const sim = await SimHandle.restore(bytes);
  try {
    runner.setSim(sim);
    runner.setStorySpeed(enabled);
    runner.setSpeed(10);
    runner.advance(0);
    for (let i = 1; i <= 50; i++) runner.advance(i * 20);
    expect(sim.stars()[38]).toBe(0);
    expect(runner.speed).toBe(enabled ? 1 : 10);
  } finally {
    runner.setSim(null);
  }
});

it.each([[5, 19510], [11, 18489]])("désert %i, le second témoin mange avant tout relais", async (seed, meal) => {
  const waiting = desertTrail(BigInt(seed));
  const bytes = waiting.snapshot();
  waiting.free();
  const sim = await SimHandle.restore(bytes);
  const vegetables = () => {
    const stacks = sim.items();
    let count = 0;
    for (let i = 0; i < stacks.length; i += 5)
      if (stacks[i + 1] === 3) count += stacks[i + 2];
    return count;
  };
  try {
    sim.step(meal - sim.tick() - 1);
    const stock = vegetables();
    expect(sim.stars()[38]).toBe(2);
    sim.step(1);
    expect(vegetables()).toBe(stock - 5);
    expect(sim.stars()[30]).toBe(0);
    expect(Array.from(sim.stars().slice(38, 40))).toEqual([0, 2]);
    expect(sim.stars()[44]).toBe(750000);
  } finally {
    sim.dispose();
  }
});

it.each([false, true])("secours à ×10, lecture de trois secondes avec aide = %s", async enabled => {
  const bytes = readFileSync(new URL("../../../docs/benchmarks/recits/remplacement-avant.bin", import.meta.url));
  const sim = await SimHandle.restore(bytes);
  const runner = new SimRunner();
  try {
    runner.setStorySpeed(enabled);
    runner.setSim(sim);
    runner.setSpeed(10);
    runner.advance(0);
    const out = runner.advance(20);
    expect(runner.paused).toBe(false);
    expect(runner.speed).toBe(enabled ? 1 : 10);
    if (enabled) {
      expect(out.ticks).toBe(1);
      expect(out.frame?.slowdown?.reason).toBe("Remplacer le secouriste");
    }
    for (let ms = 40; ms <= 3020; ms += 20) runner.advance(ms);
    const row = sim.firstAid(3);
    if (enabled) {
      const [owner, helper] = aidRows(row);
      expect(helper.reason).toBe(0);
      sim.applyEncoded(encodeReplaceMedic(row[0], row[1], 3, owner.id, helper));
      runner.advance(3040);
      runner.setSpeed(10);
      runner.advance(3060);
      expect(runner.speed).toBe(10);
      expect(sim.firstAid(3)[2]).toBe(2);
    } else {
      expect(row).toHaveLength(0);
    }
  } finally { runner.setSim(null); }
});

it("un remplacement refusé garde sa page, un appliqué en ouvre une autre et périme les suivants", async () => {
  const sim = await SimHandle.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/medic-v40.bin", import.meta.url)));
  try {
    const before = sim.firstAid(3), [owner, helper] = aidRows(before);
    expect([before[2], helper.reason]).toEqual([3, 0]);
    // Titulaire périmé : le moteur refuse, la même page rend la main après son délai.
    sim.applyEncoded(encodeReplaceMedic(before[0], before[1], 3, helper.id, helper));
    sim.step(1);
    const after = sim.firstAid(3);
    expect(aidPage(after)).toBe(aidPage(before));
    sim.applyEncoded(encodeReplaceMedic(after[0], after[1], 3, owner.id, aidRows(after)[1]));
    // Donné dans la même pause, il porte l'ancien numéro : refusé, d'où un seul ordre à la fois.
    sim.applyEncoded(encodeReplaceMedic(after[0], after[1], 3, helper.id, owner));
    sim.step(1);
    const done = sim.firstAid(3);
    expect(aidRows(done)[0].id).toBe(helper.id);
    expect(aidPage(done)).not.toBe(aidPage(after));
    // Annulation donnée après un ordre du même numéro, dans la même pause : refusée sans un mot. Elle doit donc l'attendre.
    const stale = encodeFirstAid(after[0], after[1], 3, helper.id, aidRows(done)[0].job, true);
    expect(sim.changes(stale)).toBe(false);
    sim.applyEncoded(stale);
    sim.step(1);
    expect(sim.firstAid(3)[2]).toBe(2);
    // Dans l'autre sens, les deux passent au même pas : annuler ne change pas le numéro.
    const now = sim.firstAid(3);
    expect(aidPage(now, helper.id)).not.toBe(aidPage(now));
    for (const order of [encodeFirstAid(now[0], now[1], 3, helper.id, aidRows(now)[0].job, true),
      encodeFirstAid(now[0], now[1], 3, helper.id, 0, false)]) {
      const hash = sim.hash();
      expect(sim.changes(order)).toBe(true);
      expect(sim.hash()).toBe(hash); // la preuve ne touche pas à la partie
      sim.applyEncoded(order);
    }
    sim.step(1);
    expect(sim.firstAid(3)[2]).toBe(2);
    expect(aidPage(sim.firstAid(3))).not.toBe(aidPage(now));
  } finally { sim.dispose(); }
});

it("deux homonymes pour le même blessé : la preuve suit le colon et l'ordre, pas le prénom", async () => {
  const sim = await SimHandle.create({ seed: 131n, width: 64, height: 64 });
  let snapshot: Uint8Array, row = new Uint32Array(), twins: ReturnType<typeof aidRows> = [];
  try {
    // Raids jusqu'à ce que les deux « Marie » puissent partir soigner Maxime (colon 1).
    for (let k = 0; k < 200 && twins.length < 2; k++) {
      if (k % 5 === 0) sim.triggerRaid();
      sim.step(30);
      row = sim.firstAid(1);
      if (row[2] === 1) twins = aidRows(row).filter((h) => sim.pawnName(h.id) === "Marie" && h.danger === 0);
    }
    expect(twins).toHaveLength(2);
    snapshot = sim.snapshot();
  } finally { sim.dispose(); }
  const order = (h: { id: number; job: number }) => encodeFirstAid(row[0], row[1], 1, h.id, h.job, false);
  const lines: string[] = [];
  for (const [first, second] of [twins, [...twins].reverse()]) {
    const copy = await SimHandle.restore(snapshot);
    try {
      expect(copy.changes(order(second))).toBe(true); // seule, elle partirait
      expect(copy.changes(order(first))).toBe(true);
      copy.applyEncoded(order(first));
      expect(copy.changes(order(second))).toBe(false); // l'autre joueur est passé devant
      expect(copy.changes(order(first))).toBe(false); // même action donnée deux fois : la seconde n'a rien fait
      copy.applyEncoded(order(second));
      copy.step(1);
      const now = copy.firstAid(1);
      expect([now[2], aidRows(now)[0].id]).toEqual([2, first.id]);
      lines.push(Object.values(copy.storyNotes()).flat().find((text) => text.includes("ordre reçu"))!);
    } finally { copy.dispose(); }
  }
  // Le Journal, lui, écrit la même chose dans les deux sens : il ne prouve rien.
  expect(lines[0]).toContain("Marie → Maxime");
  expect(lines[1]).toBe(lines[0]);
});

it("sans preuve possible, un ordre reste non confirmé", async () => {
  const sim = await SimHandle.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/medic-v40.bin", import.meta.url)));
  try {
    const row = sim.firstAid(3), [owner, helper] = aidRows(row);
    const order = encodeReplaceMedic(row[0], row[1], 3, owner.id, helper);
    expect(sim.changes(order)).toBe(true);
    expect(sim.changes(Uint8Array.of(0xee))).toBe(false);
    // Commande entrée hors de la file suivie : on ne sait plus ce qui précède l'ordre.
    sim.moveTo(owner.id, 1, 1);
    expect(sim.changes(order)).toBe(false);
  } finally { sim.dispose(); }
});

it("ralentit à la compression quand le titulaire blessé peut être aidé", async () => {
  const sim = await SimHandle.create({ seed: 4n, width: 64, height: 64, biome: 4, dayScale: 1 });
  const runner = new SimRunner();
  try {
    sim.triggerRaid();
    sim.step(1185);
    const row = sim.firstAid(1);
    sim.applyEncoded(encodeReplaceMedic(row[0], row[1], 1, 3, aidRows(row)[1]));
    sim.step(779);
    runner.setStorySpeed(true);
    runner.setSim(sim);
    runner.setSpeed(10);
    runner.advance(0);
    const out = runner.advance(20);
    expect(out.ticks).toBe(1);
    expect(out.frame?.slowdown?.reason).toBe("Soigner le secouriste");
    expect(sim.firstAid(3)[2]).toBe(5);
    expect(runner.speed).toBe(1);
  } finally { runner.setSim(null); }
});
