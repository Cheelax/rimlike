// Depuis la racine après la construction WASM, sans réseau ni minuteur.
import { readFileSync } from "node:fs";
import { initSync, WasmSim } from "../../../apps/client/src/wasm/sim.js";

initSync({ module: readFileSync(new URL("../../../apps/client/src/wasm/sim_bg.wasm", import.meta.url)) });

function supply(sim) {
  if (!sim.tick()) {
    sim.set_zone(1, 30, 30, 34, 34);
    sim.set_zone(2, 35, 30, 38, 33);
  }
  if (sim.tick() % 1800 === 0) sim.designate(3, 0, 0, 63, 63);
}

function branch(snapshot, choice) {
  const camp = WasmSim.restore(snapshot);
  const [, patient, medic] = camp.reunion();
  for (let d = 0; d < 1802; ++d) {
    supply(camp);
    if (d === 42 && choice !== null) camp.apply_encoded(WasmSim.encode_reunion(patient, medic, choice));
    camp.step(1);
  }
  const [stage, , , , together] = camp.reunion();
  camp.free();
  return [stage, together];
}

console.log("carte,raid_observe,tick,patient,secouriste,rencontre,contact_rencontre,repos,contact_repos,silence,contact_silence");
for (const [prefix, biome] of [["F", 4], ["D", 6]]) {
  for (let seed = 1; seed <= 32; seed++) {
    const camp = WasmSim.new_in_biome(BigInt(seed), 64, 64, biome);
    let raid = false;
    while (camp.tick() < 86400) {
      supply(camp);
      // Le moteur examine les duos au début de chaque multiple de 60.
      camp.step(camp.tick() % 60 === 0 ? 1 : 59);
      raid ||= camp.raid_status()[1] > 0;
      if (camp.reunion().length) break;
    }
    const row = [prefix + seed, Number(raid), camp.tick()];
    if (camp.reunion().length) {
      const snapshot = camp.snapshot();
      row.push(...camp.reunion().slice(1, 3));
      for (const choice of [1, 0, null]) row.push(...branch(snapshot, choice));
    } else row.push(...Array(8).fill(""));
    console.log(row.join(","));
    camp.free();
  }
}
