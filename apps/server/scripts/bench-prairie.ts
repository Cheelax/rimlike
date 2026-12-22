/** Fréquence réelle avec deux salles actives et les délais du monde à K30. */
import { Prairie } from "../src/prairie.js";
import { sharedWorld, WorldState } from "../src/world.js";
import type { Room } from "../src/room.js";
import { Biome } from "@rimlike/world";

let count = 0;
const starts: number[] = [];
const times: number[] = [];
for (let seed = 1; seed <= 32; seed++) {
  let now = 0;
  const globe = sharedWorld(4, seed);
  const state = new WorldState({ world: globe, now: () => now, dayScale: 30 });
  const tile = globe.tiles.find((t) => t.biome === Biome.Grassland && t.neighbors.some((n) => state.isLand(n)))!;
  const a = tile.id;
  const b = tile.neighbors.find((n) => state.isLand(n))!;
  state.settle(a, "Orme");
  state.settle(b, "Aube");
  const rooms = new Map([a, b].map((n) => [state.roomFor(n), { readyForAid: true, tick: 601 } as Room]));
  const prairie = new Prairie(
    state,
    globe,
    rooms,
    () => false,
    (op) => {
      op.side.fires = op.count;
    },
    async () => true,
  );
  let first = true;
  const start = performance.now();
  for (let i = 0; i < 60 * 24; i++) {
    now = i * 300000;
    prairie.tick();
    if (state.fronts[0]?.deadline > state.hours) {
      count++;
      if (first) starts.push(Math.floor(i / 24));
      first = false;
    }
  }
  times.push(((performance.now() - start) * 1000) / 1440);
}
times.sort((a, b) => a - b);
starts.sort((a, b) => a - b);
console.log({ count, starts, usMedian: times[15], us95: times[30] });
