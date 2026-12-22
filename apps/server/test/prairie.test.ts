import { expect, it } from "vitest";
import { decodeServerMessage, encodeMessage, type AidOrder, type PrairieFront } from "@rimlike/protocol";
import { sharedWorld, WorldState } from "../src/world.js";
import { Prairie, forecast, risk, type Intervention } from "../src/prairie.js";
import type { Room } from "../src/room.js";

function fixture() {
  const globe = sharedWorld(4, 1);
  let now = 0;
  const state = new WorldState({ world: globe, now: () => now, hourMs: 10000 });
  const tile = globe.tiles.find((t) =>
    t.neighbors.some((n) => n > t.id && state.isLand(n) && forecast(globe, t.id, n, 0) !== undefined),
  )!;
  const a = tile.id;
  const b = tile.neighbors.find((n) => n > a && state.isLand(n) && forecast(globe, a, n, 0) !== undefined)!;
  state.settle(a, "Orme");
  state.settle(b, "Aube");
  const rooms = new Map([a, b].map((n) => [state.roomFor(n), { readyForAid: true, tick: 601 } as Room]));
  const ops: Intervention[] = [];
  const prairie = new Prairie(
    state,
    globe,
    rooms,
    (name) => ops.some((o) => state.roomFor(o.side.tile) === name),
    (o) => ops.push(o),
    async () => true,
  );
  prairie.tick();
  return {
    a,
    b,
    state,
    rooms,
    ops,
    prairie,
    advance: () => {
      now += 46000;
      prairie.tick();
    },
  };
}

it("une seule alerte et deux propriétaires, sans attente du camp absent", () => {
  const { a, b, state, rooms, ops, prairie, advance } = fixture();
  for (let i = 0; i < 30; i++) prairie.tick();
  expect(state.fronts).toHaveLength(1);
  const book = {
    type: "aid_book" as const,
    entries: [],
    fronts: state.fronts,
    hours: 0,
    hourMs: 10000,
    tickMs: 500,
  };
  expect(decodeServerMessage(encodeMessage(book))).toEqual(book);
  rooms.delete(state.roomFor(a));
  advance();
  expect(state.fronts[0].up.absent).toBe(true);
  expect(ops.map((o) => [o.side.tile, o.count])).toEqual([[b, 2]]);
});

it("refuse le voisin, sérialise les choix concurrents et attend le travail réel", () => {
  const { a, b, state, ops, prairie, advance } = fixture();
  const order: AidOrder = {
    type: "aid_order",
    action: "break",
    camp: a,
    donor: b,
    serial: 0,
    count: 1,
    pawn: 1,
    job: 0,
  };
  const rejects: string[] = [];
  const reject = (s: string) => rejects.push(s);
  prairie.order("Aube", order, reject);
  prairie.order("Orme", order, reject);
  prairie.order("Orme", { ...order, action: "beat" }, reject);
  expect(rejects).toHaveLength(2);
  expect(ops).toHaveLength(1);
  advance();
  expect(ops).toHaveLength(1);
  ops.pop()!.side.work = 3;
  prairie.tick();
  expect(ops.map((o) => o.count)).toEqual([1, 1]);
  prairie.order("Aube", { ...order, camp: b, donor: a }, reject);
  expect(rejects).toHaveLength(3);
  expect(state.fronts).toHaveLength(1);
});

it("l’aval ne protège pas l’amont, les bandes se cumulent", () => {
  const f: PrairieFront = {
    day: 1,
    wind: 2,
    deadline: 45,
    up: { tile: 1 },
    down: { tile: 2, action: "break", work: 4 },
  };
  expect(risk(f, f.up)).toBe(2);
  expect(risk(f, f.down)).toBe(1);
  f.up.action = "break";
  f.up.work = 0;
  expect(risk(f, f.down)).toBe(1);
  f.up.work = 4;
  expect(risk(f, f.down)).toBe(0);
});
