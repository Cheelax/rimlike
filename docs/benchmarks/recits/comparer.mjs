// node docs/benchmarks/recits/comparer.mjs > paires.csv
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const maps = new Map();
const totals = {};
for (const version of ["avant", "apres"]) {
  const csv = readFileSync(new URL(version + ".csv", import.meta.url), "utf8");
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  const keys = header.split(",");
  for (const line of lines) {
    const values = line.split(",");
    assert.equal(values.length, keys.length);
    const row = Object.fromEntries(keys.map((k, i) =>
      [k, ["biome", "policy", "hash"].includes(k) ? values[i] : Number(values[i])]));
    const id = row.biome + "," + row.seed;
    if (!maps.has(id)) maps.set(id, {});
    const map = maps.get(id);
    const name = version + "_" + row.policy;
    assert.ok(!map[name], "Ligne en double " + id + name);
    row.suites = row.s1 + row.s2 + row.s4 + row.s5 + row.s7 + row.s8;
    // Référence à K30 : 20 bois par coupe et 3 cuirs par cerf dépecé.
    row.material_seconds = row.paid_wood * 6 + row.paid_leather * 20;
    map[name] = row;
    const total = totals[name] ??= {};
    for (const [k, n] of Object.entries(row)) {
      if (typeof n !== "number" || k === "seed" || k === "mean_gap" || k === "unique") continue;
      assert.ok(Number.isFinite(n));
      total[k] = (total[k] ?? 0) + n;
    }
  }
}
assert.equal(maps.size, 12);
const fields = ["alive", "deaths", "stock_food10", "stock_wood", "stock_stone", "stock_value",
  "work_ticks", "material_seconds", "suites", "memories"];
console.log(["biome", "seed", "version", ...fields.map(k => "delta_" + k)].join(","));
for (const [id, map] of maps) {
  assert.equal(map.avant_none.hash, map.apres_none.hash, "Silence modifié " + id);
  for (const v of ["avant", "apres"]) {
    const all = map[v + "_all"], select = map[v + "_select"];
    console.log([id, v, ...fields.map(k => all[k] - select[k])].join(","));
  }
}
console.error(JSON.stringify(totals, null, 2));
