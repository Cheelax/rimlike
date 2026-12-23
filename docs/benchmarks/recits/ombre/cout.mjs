// Exécuter depuis la racine après la construction du WASM.
import { readFileSync } from "node:fs";
import { initSync, WasmSim } from "../../../../apps/client/src/wasm/sim.js";

initSync({ module: readFileSync("apps/client/src/wasm/sim_bg.wasm") });
const bytes = readFileSync(process.argv[2]);
const sample = WasmSim.restore(bytes);
const offer = sample.story();
sample.free();
if (!offer[15]?.startsWith("Décaler")) throw Error("Décalage indisponible");
const orders = [0, 1, 2].map(choice => WasmSim.encode_choose_story(Number(offer[0]), choice));
const measures = orders.map(() => []);
for (let round = 0; round < 36; round++) {
  for (let i = 0; i < 3; i++) {
    const choice = (round + i) % 3;
    const sim = WasmSim.restore(bytes);
    const start = performance.now();
    sim.apply_encoded(orders[choice]);
    sim.step(900);
    const elapsed = performance.now() - start;
    if (round >= 6) measures[choice].push(elapsed);
    sim.free();
  }
}
for (const [choice, times] of measures.entries()) {
  times.sort((a, b) => a - b);
  console.log(choice, "médiane ms", (times[14] + times[15]) / 2, "p90 ms", times[26]);
}
