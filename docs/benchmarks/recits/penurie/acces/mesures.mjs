import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
function read(name) {
  const [header,...lines] = readFileSync(new URL(name+".csv",import.meta.url),"utf8").trim().split(/\r?\n/);
  const keys = header.split(",");
  return lines.map(line => Object.fromEntries(line.split(",").map((v,i)=>[keys[i],v])));
}
const a = read("avant"), b = read("apres");
assert.equal(a.length,88);
assert.equal(b.length,a.length);
for (const [i,row] of a.entries()) {
  for (const key of ["biome","k","seed","hash","meals","urgent","delay","max_delay","hungry","intake"]) {
    assert.equal(row[key],b[i][key],key);
  }
}
for (const biome of ["Desert","TemperateForest"]) for (const k of ["1","30"]) {
  const group = rows => rows.filter(r=>r.biome===biome && r.k===k);
  const rows = group(b);
  const sum = (key, source=rows) => source.reduce((n,r)=>n+Number(r[key]),0);
  console.log(biome,k, "ms",sum("ms",group(a)),sum("ms"), "max",Math.max(...rows.map(r=>+r.max_delay)));
  console.log(Object.fromEntries(["hungry","meals","urgent","delay","checks","blocked","weak","reserved","access_us","deaths"].map(key=>[key,sum(key)])));
}
