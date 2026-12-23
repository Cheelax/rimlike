import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { initSync, WasmSim } from "../../../../../../../../../../../apps/client/src/wasm/sim.js";
import { recoverSite } from "../../../../../../../../../../../apps/client/src/net/recoverSite.ts";

initSync({ module: readFileSync("apps/client/src/wasm/sim_bg.wasm") });
const samples = [];
const restore = async bytes => {
  const sim = WasmSim.restore(bytes);
  return {
    tick: () => sim.tick(), snapshot: () => sim.snapshot(), step: n => sim.step(n),
    pendingLen: () => sim.pending_len(), applyEncoded: data => sim.apply_encoded(data),
    stepWithSite: (rank, id) => ["unknown","refused","moved","cancelled"][sim.step_with_site(rank,id)],
    dispose: () => sim.free(),
  };
};
for (const map of ["desert","foret"]) {
  const sim = WasmSim.restore(readFileSync(new URL("../../"+map+".bin",import.meta.url)));
  sim.step(120);
  const from = sim.tick();
  const [,plan,,,pawn] = sim.passage_risks();
  const [,x,y] = sim.build_post(plan,pawn);
  const bytes = WasmSim.encode_secure_build(plan,pawn,x,y,false);
  const order = { player: 2, plan, bytes, receipt: "fixture" };
  for (const ticks of [60, 480]) {
    const reference = WasmSim.restore(sim.snapshot());
    reference.apply_encoded(bytes);
    reference.step(ticks);
    const snapshot = reference.snapshot();
    reference.free();
    const history = { from, to: from + ticks - 1, ticks: [
      { tick: from, commands: [{ player: 2, receipt: order.receipt, payload: bytes }] },
    ] };
    const ms = [];
    for (let i = -5; i < 30; i++) {
      const t = performance.now();
      const checkpoint = { from, data: sim.snapshot() };
      const result = await recoverSite(restore,checkpoint,order,history,snapshot);
      const elapsed = performance.now()-t;
      assert.deepEqual(result,{ result:"moved", tick: from+1 });
      if (i>=0) ms.push(Number(elapsed.toFixed(3)));
    }
    const sorted = ms.toSorted((a,b) => a-b);
    samples.push({ map, ticks, bytes:sim.snapshot().length, ms, median:(sorted[14]+sorted[15])/2, p95:sorted[28] });
  }
  sim.free();
}
writeFileSync(new URL("cout.json",import.meta.url),JSON.stringify(samples,null,2)+"\n");
