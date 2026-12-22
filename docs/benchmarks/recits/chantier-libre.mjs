import { readFileSync } from "node:fs";
import { initSync, WasmSim } from "../../../apps/client/src/wasm/sim.js";

initSync({ module: readFileSync(new URL("../../../apps/client/src/wasm/sim_bg.wasm", import.meta.url)) });
// Même horizon et mêmes murs que l’exemple Rust. Aucune priorité imposée.
console.log("biome,k,seed,offer,phase,xp");
for (const biome of [4, 6]) for (const k of [1, 30]) for (let seed = 1; seed <= 8; seed++) {
  let s = WasmSim.new_scaled(BigInt(seed), 48, 48, biome, k);
  s.designate(biome === 4 ? 1 : 2, 4, 4, 43, 43);
  s.build(0, biome === 4 ? 0 : 1, 19, 20, 29, 20);
  s.step(1);
  while (s.tick() < 3000 * k && !s.lesson().length) {
    const before = s.snapshot();
    s.step(Math.min(500, 3000 * k - s.tick()));
    if (s.lesson().length) {
      s.free();
      s = WasmSim.restore(before);
      while (!s.lesson().length) s.step(1);
    }
  }
  const offer = s.lesson().length ? s.tick() : "";
  if (offer) {
    s.apply_encoded(WasmSim.encode_teach_build(true));
    s.step(3000 * k);
  }
  console.log([biome, k, seed, offer, s.lesson()[0], s.lesson()[11]].join(","));
  s.free();
}
