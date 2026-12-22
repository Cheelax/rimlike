/** Coût du rejeu natif, hors attente réseau. Lancer après build:native et build:wasm. */
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WorldStore } from "../../server/src/persistence.js";
import { WorldState, sharedWorld } from "../../server/src/world.js";
import { initSync, WasmSim } from "../../client/src/wasm/sim.js";
import { NativeSimProcess } from "../../server/src/native-sim.js";

initSync({ module: readFileSync(new URL("../../client/src/wasm/sim_bg.wasm", import.meta.url)) });
const sim = WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/debt-v17.bin", import.meta.url)));
sim.step(1);
const base = sim.snapshot();
sim.free();
const dir = mkdtempSync(join(tmpdir(), "passage-"));
const file = join(dir, "monde.json");
const world = new WorldState({world: sharedWorld(2, 1)});
world.settle(4, "Aube");
world.settle(5, "Orme");
const store = new WorldStore({file, subdivisions: 2, worldSeed: 1});
const disk: number[] = [];
const engine = await NativeSimProcess.start();
try {
  const samples = [[], []] as number[][];
  for (let i = 0; i < 72; i++) {
    const mode = i % 2;
    const start = performance.now();
    const state = await engine.restore("camp", base);
    const [id,,job] = state.scouts!.find(s => s[3])!;
    const frames = Array.from({ length: 300 }, (): Uint8Array[] => []);
    if (mode) frames[0].push(Uint8Array.of(34, 1, 2, 3, 4, 5, 6, 7, 8, 3, job, id, id >>> 8, id >>> 16, id >>> 24));
    await engine.step("camp", state.tick, frames);
    const result = await engine.snapshot("camp");
    await engine.remove("camp");
    if (mode && result.data.at(-5) !== 1) throw Error("Retour non confirmé");
    if (i >= 10) samples[mode].push(performance.now() - start);
    if (mode) {
      for (const tile of [4,5]) world.saveSnapshot("tile-" + tile, {
        tick: result.tick, width: state.width, height: state.height, data: result.data, verifiedAid: true,
      });
      if (!await store.saveChecked(world)) throw Error("Échec du renommage");
      if (i >= 10) disk.push(performance.now() - start);
    }
  }
  disk.sort((a,b) => a - b);
  console.log("Passage et sauvegarde", statSync(file).size, "octets, ms, médiane", disk[15], "p95", disk[29]);
  for (const [mode, times] of samples.entries()) {
    times.sort((a,b) => a - b);
    console.log(mode ? "Passage" : "Détour", "ms, médiane", times[15], "p95", times[29]);
  }
} finally {
  await engine.close();
  rmSync(dir, {recursive: true, force: true});
}
