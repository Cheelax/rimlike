import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

function load(name) {
  const [header, ...lines] = readFileSync(new URL(name + ".csv", import.meta.url), "utf8").trim().split(/\r?\n/);
  const keys = header.split(",");
  return lines.map(line => {
    const fields = line.split(",");
    assert.equal(fields.length, keys.length);
    const r = Object.fromEntries(keys.map((k,i) => [k, ["biome","hash","pages","checkpoints"].includes(k) ? fields[i] : Number(fields[i])]));
    r.pages = r.pages.split("-").map(Number);
    r.points = r.checkpoints.split("-").map(p => p.split(":").map(Number));
    assert.equal(r.pages.length, r.opened);
    assert.equal(r.points.length, r.opened);
    assert(r.points.every(p=>p.length === 13 && p.every(Number.isFinite)));
    assert.equal(r.pages.filter((id,i,a)=>a.slice(Math.max(0,i-5),i).includes(id)).length,r.repeats5);
    assert.equal(new Set(r.pages).size, r.distinct);
    return r;
  });
}

function measure(r, n) {
  const pages = r.pages.slice(0,n);
  const [tick,,raids,fires,down,deaths,crises,alive,food10,wood,stone,value,ms] = r.points[pages.length-1];
  const days = n ? (tick+1)/(14400*r.k) : r.days;
  const stats = n ? {raids,fires,down,deaths,crises,alive,food10,wood,stone,value,ms} : r;
  const draws = [], sequels = [];
  let returns = 0, offers = 0, recent = 0;
  pages.forEach((id,i) => {
    if (r.points[i][1]) { assert.equal(id,21); returns++; }
    else if (id === 21) offers++;
    else if ([1,2,4,5,7,8].includes(id)) sequels.push(id);
    else if (![0,20].includes(id)) {
      draws.push(id);
      if (pages.slice(Math.max(0,i-5),i).includes(id)) recent++;
    }
  });
  const distinct = new Set(pages).size;
  return { ...stats, days, count: pages.length, distinct, offers, returns, sequels: sequels.length,
    repeatedSequels: sequels.length-new Set(sequels).size, draws: draws.length,
    different: new Set(draws).size, duplicates: draws.length-new Set(draws).size, recent, lost: +(stats.alive===0) };
}

const before = load("avant"), after = load("apres");
assert.equal(before.length,88);
assert.equal(after.length,88);
const key = r => [r.biome,r.k,r.days,r.seed];
assert.deepEqual(before.map(key),after.map(key));
const variety = [], safety = [];
for (const k of [1,30]) for (const biome of ["Desert","TemperateForest"]) {
  const group = rows => rows.filter(r => r.k === k && r.biome === biome);
  const a = group(before), b = group(after);
  for (const g of [a,b]) assert.deepEqual(g.map(r => r.seed), Array.from({length:k===1?32:12},(_,i)=>i+1));
  for (const equal of [false,true]) {
    const [x,y] = [a,b].map(g => g.map((r,i) => measure(r,equal ? Math.min(a[i].opened,b[i].opened) : undefined)));
    const delta = x.map((r,i) => y[i].distinct-r.distinct);
    const label = [biome === "Desert" ? "Désert" : "Forêt", k, equal ? "pages" : "durée"];
    const sums = rows => key => rows.reduce((v,r)=>v+r[key],0);
    const pair = fn => [x,y].map(rows=>fn(sums(rows),rows.length)).join(" → ");
    const total = key => pair(sum => sum(key));
    const mean = key => pair((sum,n) => (sum(key)/n).toFixed(2));
    const groupTotals = (...keys) => pair(sum => keys.map(sum).join("/"));
    const wins = [1,0,-1].map(s=>delta.filter(d=>Math.sign(d)===s).length).join("/");
    assert.equal(sums(x)("recent") + sums(y)("recent"), 0);
    if(equal) assert.equal(sums(x)("count"), sums(y)("count"));
    variety.push([...label,total("count"),mean("distinct"),wins,mean("different"),
      groupTotals("duplicates","draws"),groupTotals("offers","returns"),
      groupTotals("sequels","repeatedSequels")]);
    safety.push([...label, mean("days"),pair(sum => (sum("count")/sum("days")).toFixed(2)),
      groupTotals("raids","fires","crises","down"),groupTotals("alive","deaths","lost"),
      mean("food10"),mean("wood"),mean("stone"),mean("value"),mean("ms")]);
  }
}
function table(columns, rows) {
  console.log([columns, columns.map(()=>"---"), ...rows].map(row=>"| "+row.join(" | ")+" |").join("\n"));
}
table(["Biome","K","Paires","Pages","Variété","+/=/−","Variété tirée","Doublons/tirages","Offres/retours","Suites/répétées"],variety);
console.log();
table(["Biome","K","Paires","Jours","Pages/j","R/F/C/T","V/D/P","Vivres","Bois","Pierre","Valeur","ms"],safety);
