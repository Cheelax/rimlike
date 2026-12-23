import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const root = new URL(".",import.meta.url);
for (const name of ["temoin","annulation","minage","poste","foret","foret-poste","cartes"]) {
  const forest=name.startsWith("foret");
  const env={...process.env,PASSAGES:"1",ACCES:"1"};
  for(const key of ["TRACE_ACCESS","PENURIE","ACCESS_MINE","ACCESS_EXTRA","CANCEL_BENCH","POST_AUDIT","POST_MOVE"]) delete env[key];
  if(name!=="cartes") Object.assign(env,{TRACE_ACCESS:forest?"TemperateForest-1-16":"Desert-1-28",ACCESS_TICK:"94200",ACCESS_PAWN:forest?"1":"3",POST_AUDIT:"1"});
  if(name==="annulation") env.CANCEL_BENCH="1";
  if(name==="minage") env.ACCESS_MINE="15,22";
  if(name.endsWith("poste")) env.POST_MOVE="1";
  const {status,stderr,stdout}=spawnSync("target/release/rimlike-sim.exe",["carnet"],{env,encoding:"utf8",maxBuffer:32000000});
  assert.equal(status,0,stderr.slice(-500));
  if(!forest && name!=="cartes") assert.deepEqual(readFileSync("target/bench.bin"),readFileSync("crates/sim/tests/fixtures/bench-v48.bin"));
  const rows=stderr.trim().split(/\r?\n/).map(x=>x.trimEnd()).filter(x=>/^(bilan|vrai|manqué|début|suivi|travail|accès|poste|recherche|offre|repas|94[0-9]{3} |95[0-9]{3} )/.test(x));
  if(name==="cartes"){
    const summaries=rows.filter(x=>x.startsWith("bilan "));
    assert.equal(summaries.length,88);
    const previous=readFileSync(new URL("../audit.txt",root),"utf8").split(/\r?\n/).filter(x=>x.startsWith("bilan ")).slice(-88);
    const stable=lines=>lines.map(x=>x.split(" ").filter((_,i)=>i!==3).join(" "));
    assert.deepEqual(stable(summaries),stable(previous));
  }
  writeFileSync(new URL(name+".txt",root),rows.join("\n")+"\n"+stdout.trim().replaceAll("\r","")+"\n");
  console.log(name,rows.filter(x=>/^(début|poste|recherche|vrai)/.test(x)));
}
