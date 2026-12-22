import { WasmSim } from "../src/wasm/sim.js";

// Désert 11, horizon, ordres du scénario géré. Les deux témoins ont faim.
export function desertTrail(seed = 11n) {
  const sim = WasmSim.new_scaled(seed, 48, 48, 6, 1);
  sim.set_zone(1, 22, 22, 26, 26);
  sim.set_zone(2, 27, 22, 29, 24);
  for (let tick = 0; tick <= 18_000; tick += 1800) {
    const r = tick < 14_400 ? 14 : 0;
    sim.designate(3, r, r, 47 - r, 47 - r);
    if (tick === 7200) {
      sim.step(8281 - tick);
      sim.apply_encoded(WasmSim.encode_watch_stars(seed === 11n ? 2 : 1));
    }
    if (tick === 16_200) {
      sim.step(61);
      sim.apply_encoded(WasmSim.encode_seek_stone(1));
    }
    sim.step(Math.min(tick + 1800, 18_001) - sim.tick());
  }
  return sim;
}
