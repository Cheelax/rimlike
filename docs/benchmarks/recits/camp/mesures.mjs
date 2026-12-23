import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

function rows(file) {
  const [header, ...lines] = readFileSync(file, "utf8").trim().split(/\r?\n/);
  const keys = header.split(",");
  return lines.map(line => {
    const values = line.split(",");
    return Object.fromEntries(keys.map((k, i) => [k, values[i]]));
  });
}
const before = rows("avant.csv");
const after = rows("apres.csv");
const key = r => [r.biome, r.k, r.seed, r.days];
assert.deepEqual(before.map(key), after.map(key));
assert.equal(before.length, 70);
for (const k of ["1", "30"]) for (const biome of ["Desert", "TemperateForest"]) {
  for (const values of [before, after]) {
    const data = values.filter(r => r.k === k && r.biome === biome);
    const sum = name => data.reduce((a, r) => a + Number(r[name]), 0);
    const mean = name => +(sum(name) / data.length).toFixed(2);
    const pages = data.flatMap(r => r.pages.split("-"));
    const repeats = data.flatMap(r => r.pages.split("-").filter((id, i, a) => a.slice(Math.max(0, i-5), i).includes(id)));
    assert.equal(repeats.length, sum("repeats5"));
    assert(!repeats.some(id => +id >= 28));
    console.log(biome, k, values === before ? "avant" : "après",
      [sum("opened"), +(sum("opened") / sum("days")).toFixed(2), mean("distinct"), new Set(pages).size,
       repeats.length, repeats.filter(id => id === "21").length,
       sum("left"), sum("right"), sum("delivered"), mean("food10"), mean("wood"), mean("stone"), mean("value"),
       sum("alive"), data.filter(r => +r.alive > 0).length, mean("ms"),
       ...[28,29,30].map(id => pages.filter(p => +p === id).length)].join(" | "));
  }
}
