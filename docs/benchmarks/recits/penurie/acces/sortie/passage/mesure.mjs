import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const root = new URL(".", import.meta.url);
const out = [];
for (const name of ["temoin", "annulation", "ouverture", "cartes"]) {
  const env = {...process.env, PASSAGES:"1", ACCES:"1"};
  for (const k of ["PENURIE","TRACE_ACCESS","ACCESS_MINE","ACCESS_EXTRA","CANCEL_BENCH"]) delete env[k];
  if (name !== "cartes") Object.assign(env, {TRACE_ACCESS:"Desert-1-28", ACCESS_TICK:"94200", ACCESS_PAWN:"3"});
  if (name === "annulation") env.CANCEL_BENCH = "1";
  if (name === "ouverture") env.ACCESS_MINE = "15,22";
  const {status,stderr,stdout} = spawnSync("target/release/rimlike-sim.exe",["carnet"],{env,encoding:"utf8",maxBuffer:16000000});
  assert.equal(status,0,stderr.slice(-500));
  const rows = stderr.trim().split(/\r?\n/).map(x=>x.trimEnd());
  if (name !== "cartes") {
    assert.deepEqual(readFileSync("target/bench.bin"),readFileSync("crates/sim/tests/fixtures/bench-v48.bin"));
    writeFileSync(new URL(name+".txt",root),rows.filter(x=>/^\d|^repas/.test(x)).join("\n")+"\n");
    out.push("empreinte "+stdout.trim().split("\n").at(-1).split(",")[17]);
  }
  out.push(name,...rows.filter(x=>/^(bilan|vrai|manqué)/.test(x)));
  console.log(name, rows.at(-1));
}
writeFileSync(new URL("audit.txt",root),out.join("\n")+"\n");
