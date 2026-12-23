// Échantillonnage systématique sans filtrer la température ou le relief.
import { writeFileSync } from "node:fs";
import { Biome, climateForTile, generateWorld } from "@rimlike/world";
import { mixTileSeed } from "../src/world.js";

const globe = generateWorld(4, 1);
const rows = ["biome,tile,seed,base,amplitude"];
for (const biome of [Biome.Desert, Biome.TemperateForest]) {
  const tiles = globe.tiles.filter(t => t.biome === biome);
  if (tiles.length < 32) throw Error("Échantillon incomplet");
  for (let i = 0; i < 32; i++) {
    const tile = tiles[Math.floor((i + 0.5) * tiles.length / 32)];
    const { baseTemperature, amplitude } = climateForTile(tile);
    rows.push([biome, tile.id, mixTileSeed(globe.seed, tile.id), baseTemperature, amplitude].join(","));
  }
}
writeFileSync(new URL("../../../crates/sim/tests/fixtures/shade-climates.csv", import.meta.url), rows.join("\n") + "\n");
