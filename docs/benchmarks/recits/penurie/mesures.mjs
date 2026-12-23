import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
function read(file) {
  const [head,...rows] = readFileSync(new URL(file,import.meta.url),"utf8").trim().split(/\r?\n/);
  const keys = head.split(",");
  return rows.map(line => Object.fromEntries(line.split(",").map((v,i)=>[keys[i],v])));
}
const a = read("avant.csv"), b = read("apres.csv");
assert.equal(a.length,72);
assert.equal(b.length,a.length);
const pages = r => r.pages.split("-").map(Number);
const sum = (rs,fn) => rs.reduce((acc,r)=>acc+Number(typeof fn === "string" ? r[fn] : fn(r)),0);
function repeats(r) {
  const seen = new Set();
  let n=0;
  for (const id of pages(r)) {
    if ([0,1,2,4,5,7,8,20,21].includes(id)) continue;
    if (seen.has(id)) n++;
    seen.add(id);
  }
  return n;
}
for (const [i,r] of b.entries()) {
  for (const k of ["biome","k","days","seed"]) assert.equal(a[i][k],r[k]);
  if (!pages(r).includes(31)) assert.equal(a[i].hash,r.hash);
  if (r.biome==="Desert" && [10,19,31].includes(+r.seed))
    console.log(r.seed,[a[i],r].map(t=>[t.hungry,t.food10,t.deaths,t.intake,t.hash]));
}
for (const k of [1,30]) for (const biome of ["Desert","TemperateForest"]) {
  for (const set of [a,b]) {
    const rs=set.filter(r=>+r.k===k && r.biome===biome);
    const samples=sum(rs,"days")*24*k;
    console.log(biome,k,set===a?"avant":"apres",{
      pages:sum(rs,"opened"),duplicates:sum(rs,repeats),variety:sum(rs,"distinct")/rs.length,
      cache:sum(rs,r=>pages(r).filter(x=>x===31).length),fast:sum(rs,"fast"),slow:sum(rs,"slow"),
      hungry:100*sum(rs,"hungry")/samples, free:sum(rs,"free")/samples,stored:sum(rs,"stored")/samples,
      food10:sum(rs,"food10")/rs.length,stone:sum(rs,"stone")/rs.length,
      intake:sum(rs,"intake")/1e6,busy:sum(rs,"busy"),alive:sum(rs,"alive"),
      deaths:sum(rs,"deaths"),lost:rs.filter(r=>!+r.alive).length,ms:sum(rs,"ms")
    });
  }
}
const branches=read("choix.csv");
for (const group of ["cache","libre-Desert","libre-TemperateForest"]) {
  for (let c=0;c<4;c++) {
    const rs=branches.filter(r=>r.source.startsWith(group)&&+r.choice===c);
    console.log(group,c,rs.length,rs.filter(r=>+r.outcome).length,sum(rs,"busy"),sum(rs,"hungry"),sum(rs,"intake"),sum(rs,"alive"));
  }
}
