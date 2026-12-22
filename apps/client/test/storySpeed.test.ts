import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { initSync } from "../src/wasm/sim.js";
import { SimHandle } from "../src/sim/SimHandle";
import { encodeHarvestMeal } from "../src/sim/commands";
import { SimRunner } from "../src/worker/SimRunner";

beforeAll(() => {
  initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });
});

// Horloge pilotée, sans latence de rendu. Les mesures Chromium sont séparées.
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
