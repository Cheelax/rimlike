import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { initSync } from "../src/wasm/sim.js";
import { SimHandle } from "../src/sim/SimHandle";
import { encodeSecureBuild } from "../src/sim/commands";
import { queueSiteOrder } from "../src/worker/siteOrder";

beforeAll(() => {
  initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });
});

it.each([
  [380, false, "queued"],
  [381, false, "late"],
  [380, true, "queued"],
  [381, true, "late"],
] as const)("réception après %i ticks, annulation %s", async (ticks, cancel, expected) => {
  const sim = await SimHandle.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/bench-v48.bin", import.meta.url)));
  try {
    const cmd = encodeSecureBuild(240, 3, cancel ? undefined : sim.buildPost(240, 3));
    sim.step(ticks);
    expect(queueSiteOrder(sim, cmd, 240)).toBe(expected);
    expect(sim.pendingLen()).toBe(1);
    sim.step(1);
    expect(sim.buildPost(240, 3)[0]).toBe(expected === "queued" && !cancel ? 2 : 1);
  } finally {
    sim.dispose();
  }
});
