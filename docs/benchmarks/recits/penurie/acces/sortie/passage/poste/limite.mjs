import { readFileSync,writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import {initSync,WasmSim} from "../../../../../../../../apps/client/src/wasm/sim.js";

const {memory}=initSync({module:readFileSync("apps/client/src/wasm/sim_bg.wasm")});
const initial=readFileSync("crates/sim/tests/fixtures/bench-v48.bin");
const rows=[];
for(const elapsed of [0,379,380,381]){
  const sim=WasmSim.restore(initial);
  sim.step(elapsed);
  const tick=sim.tick();
  const risk=[...sim.passage_risks()];
  assert.equal(risk[1]===240,tick<94401);
  const hash=sim.hash();
  const samples=[];
  for(let n=0;n<11;n++){
    const start=performance.now();
    for(let i=0;i<1000;i++) sim.build_post(240,3);
    if(n) samples.push(performance.now()-start);
  }
  assert.equal(hash,sim.hash());
  sim.apply_encoded(WasmSim.encode_secure_build(240,3,16,20,false));
  sim.step(500);
  const ptr=sim.pawns_ptr();
  const p=new Int32Array(memory.buffer,ptr,sim.pawns_len());
  const where=[p[25]>>8,p[26]>>8];
  assert.equal(where[0]===15 && where[1]===21,tick>=94401);
  rows.push({tick,risk,where,samples});
  sim.free();
}
writeFileSync(new URL("limite.json",import.meta.url),JSON.stringify(rows,null,2)+"\n");
