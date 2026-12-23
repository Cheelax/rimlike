import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const root = "docs/benchmarks/recits/penurie/acces/sortie/";
const trace = () => readFileSync("target/access.log","utf8").trim().split(/\r?\n/).map(line => {
  const [tick,hunger] = line.split(" ").map(Number);
  const [plan,access] = line.match(/\[[\d, ]*\]/g).map(s => JSON.parse(s));
  return {tick,hunger,plan,access,line};
});
function run(start, mine, extra=false) {
  const env = {...process.env, TRACE_ACCESS:"Desert-1-28", ACCESS_PAWN:"3", ACCESS_TICK:String(start), ACCES:"1"};
  delete env.ACCESS_EXTRA;
  if (extra) env.ACCESS_EXTRA="1";
  delete env.ACCESS_MINE;
  if (mine) env.ACCESS_MINE = mine;
  const [header,data] = execFileSync("target/release/rimlike-sim.exe",["carnet"],{env,encoding:"utf8"}).trim().split(/\r?\n/);
  const result = Object.fromEntries(header.split(",").map((k,i)=>[k,data.split(",")[i]]));
  return {result,rows:trace()};
}
const base=run(103800);
assert.equal(base.result.hash,"6ccbe2d0970443ca");
writeFileSync(root+"temoin.txt",readFileSync("target/access.log"));
const csv=["depart,ordre,ouvrier,ouverture,pile,prise,delai,satiete,faim_camp,releves_bloques,pierre,hash"];
for(const r of base.rows.filter(r=>r.tick>=103800 && r.tick%600===0)){
  // Le repère historique vise l'établi au seul tour 109200.
  const options = new Set([r.tick===109200 ? "" : "15,22",r.plan[5] ? r.plan.slice(1,3).join(",") : ""]);
  for(const mine of options){
    const {result,rows}=run(r.tick,mine);
    assert.deepEqual(rows.find(v=>v.tick===r.tick),r);
    const worker=rows.find(v=>/ (?:true|false) Some\(\d+\) /.test(v.line))?.line.match(/Some\((\d+)\)/)?.[1];
    const open=rows.find(v=>v.access.some((n,i)=>i%9===8 && n && v.access[i-1]));
    const i=rows.findIndex((v,i)=>i && v.hunger>rows[i-1].hunger);
    const eat=rows[i];
    csv.push([r.tick,mine.replace(",","/"),worker,open?.tick,rows[i-1]?.plan[3],eat?.tick,eat && eat.tick-r.tick,eat?.hunger,result.hungry,result.blocked,result.stone,result.hash].join(","));
    if(r.tick===103800) writeFileSync(root+"minage.txt",readFileSync("target/access.log"));
  }
}
writeFileSync(root+"branches.csv",csv.join("\n")+"\n");
run(114600,"15,22",true);
writeFileSync(root+"suite.txt",readFileSync("target/access.log"));
