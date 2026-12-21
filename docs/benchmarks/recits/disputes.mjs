// Après pnpm build:wasm, lancer node docs/benchmarks/recits/disputes.mjs
import { readFileSync } from "node:fs";
import { initSync, WasmSim } from "../../../apps/client/src/wasm/sim.js";

initSync({ module: readFileSync(new URL("../../../apps/client/src/wasm/sim_bg.wasm", import.meta.url)) });
console.log("échelle,graine,ouverture,billet,conversation");
for (const scale of [1, 30]) {
  for (let seed = 1; seed <= 12; seed++) {
    const s = WasmSim.new_scaled(BigInt(seed), 64, 64, 4, scale);
    while (s.tick() < 120000 && s.story()[1] !== "Les mots de trop") s.step(60);
    const results = [scale, seed];
    if (s.story()[1] === "Les mots de trop") {
      results.push(s.tick());
      for (const [choice, word] of ["billet", "se reparlent"].entries()) {
        const t = WasmSim.restore(s.snapshot());
        t.apply_encoded(WasmSim.encode_choose_story(Number(s.story()[0]), choice));
        while (t.tick() - s.tick() < 120000 && !t.story_notes().some(line => line.includes(word))) t.step(60);
        results.push(t.story_notes().some(line => line.includes(word)) ? t.tick() - s.tick() : "");
        t.free();
      }
    } else results.push("", "", "");
    console.log(results.join(","));
    s.free();
  }
}
