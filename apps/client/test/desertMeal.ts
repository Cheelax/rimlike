import { WasmSim } from "../src/wasm/sim.js";

// Désert 4 du banc alimentaire, 120 ticks après la première prise.
export function desertMeal(memory: WebAssembly.Memory) {
  const sim = WasmSim.new_scaled(4n, 48, 48, 6, 1);
  sim.designate(1, 17, 17, 30, 30);
  sim.build(4, 0, 21, 24, 21, 24);
  for (const n of [1800, 348]) {
    const animals = new Int32Array(memory.buffer, sim.animals_ptr(), sim.animals_len()).slice();
    for (let i = 0; i < animals.length; i += 3) sim.hunt(animals[i], true);
    if (!sim.tick()) {
      sim.set_zone(1, 22, 22, 26, 26);
      sim.set_zone(2, 27, 22, 29, 24);
    }
    sim.designate(3, 14, 14, 33, 33);
    sim.step(n);
  }
  return sim;
}
