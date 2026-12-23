import { desertMeal } from "./desertMeal";
import { desertTrail } from "./desertTrail";
import { memories, pageOf } from "../src/album";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { startServer } from "../../server/src/server.js";
import { LockstepClient } from "../src/net/LockstepClient";
import { ReconnectingTransport } from "../src/net/Transport";
import { WsTransport } from "../src/net/WsTransport";
import { initSync, WasmSim } from "../src/wasm/sim.js";

// Le tick réseau zéro représente le début de la rencontre pour les deux clients.
// Les snapshots circulent intégralement, avec leur vrai tick de simulation.
function wrap(sim: WasmSim, offset: number, places: number[]) {
  return {
    tick: () => sim.tick() - offset,
    hash: () => sim.hash(),
    step: (n: number) => sim.step(n),
    applyEncoded: (bytes: Uint8Array) => {
      if (bytes[0] === 29 && bytes[1] === 1) places.push(bytes[2]); // x < 64
      sim.apply_encoded(bytes);
    },
    snapshot: () => sim.snapshot(),
  };
}

it.each([2, 46_202, 46_201, 102_147, 59_822, 70_000, 13_202, 5_641, 2_148, 18_001, 16_081, 8_281, 500, 22_166, 100_603, 655_561, 6_483, 6_482, 6_480, 0, 28_920, 57_721, 19_801, 13_201, 47_204, 100_800, 24_401, 7_600, 9_027, 10_799])("retrouve le même choix et le même hash après coupure au tick %i", async (offset) => {
  const { memory } = initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });
  const shade = offset === 2;
  const deferred = offset === 46_202;
  const supply = deferred || offset === 46_201;
  const paving = supply || offset === 102_147;
  const cache = offset === 59_822 || paving;
  const weighted = offset === 70_000;
  const camp = offset === 13_202;
  const reunion = offset === 5_641;
  const meal = offset === 2_148;
  const relief = offset === 18_001;
  const stone = offset === 16_081;
  const stars = offset === 8_281;
  const lesson = offset === 500;
  const secondBasket = offset === 100_603;
  const early = offset === 22_166;
  const basket = early || secondBasket || offset === 655_561;
  const returned = offset === 57_721;
  const merchant = offset === 28_920 || returned;
  const missed = offset === 6_483;
  const feed = missed || offset === 6_482;
  const frost = feed || offset === 6_480;
  const relay = offset === 10_799;
  const lise = offset === 9_027;
  const rain = offset === 7_600 || lise;
  const beacon = rain || offset === 24_401;
  const quick = offset === 100_800;
  const server = await startServer({ port: 0, worldDayScale: shade || cache || weighted || camp || reunion || meal || relief || stone || stars || lesson || early || secondBasket || frost || merchant || quick || relay || beacon || offset === 13_201 ? 1 : 30, log: () => {}, roomOptions: { tickRate: 1200, bundleTicks: 18 } });
  const clients: LockstepClient[] = [];
  const sims: WasmSim[] = [];
  const errors: string[] = [];
  const join = (name: string) => {
    let socket: WsTransport;
    let sim: WasmSim;
    let restores = 0;
    const places: number[] = [];
    const transport = new ReconnectingTransport({
      factory: () => (socket = new WsTransport(server.url)), baseDelayMs: 20, maxDelayMs: 100,
    });
    const client = new LockstepClient({
      transport,
      createSim: async (seed, width, height, biome, scale) => {
        sim = shade ? WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/shade1.bin", import.meta.url))) : cache ? WasmSim.restore(readFileSync(new URL(supply ? "../../../crates/sim/tests/fixtures/pierre-v50.bin" : paving ? "../../../crates/sim/tests/fixtures/seuil-v50.bin" : "../../../crates/sim/tests/fixtures/cache-v48.bin", import.meta.url))) : weighted ? WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/carnet-v47.bin", import.meta.url)))
          : meal ? desertMeal(memory) : relief ? desertTrail() : stone ? WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/stone-v36.bin", import.meta.url))) : lesson ? WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/lesson-v34.bin", import.meta.url))) : basket ? WasmSim.restore(readFileSync(new URL(early ? "../../../crates/sim/tests/fixtures/first-v32.bin" : secondBasket
          ? "../../../crates/sim/tests/fixtures/return-v32.bin"
          : "../../../crates/sim/tests/fixtures/basket-v31.bin", import.meta.url))) : frost ? WasmSim.restore(readFileSync(new URL(feed ? "../../../crates/sim/tests/fixtures/feed-v29.bin" : "../../../crates/sim/tests/fixtures/frost-v27.bin", import.meta.url))) : relay ? WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/lise-v26.bin", import.meta.url))) : quick
          ? WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/before-quarrel.bin", import.meta.url)))
          : WasmSim.new_scaled(BigInt(seed), width, height, biome ?? 4, scale ?? 1);
        sims.push(sim);
        if (deferred) sim.step(1);
        if (missed) {
          sim.apply_encoded(WasmSim.encode_set_zone(0, 24, 30, 24, 30));
          sim.step(1);
        }
        if (camp) {
          sim.set_zone(1, 24, 24, 40, 40);
          sim.designate(3, 0, 0, 63, 63);
        }
        if (merchant) {
          sim.set_zone(1, 12, 16, 20, 20);
          sim.set_zone(2, 12, 11, 20, 15);
        }
        if (weighted) {
          sim.apply_encoded(WasmSim.encode_choose_story(7, 0));
          sim.step(offset - sim.tick());
        } else if (reunion) { sim.trigger_raid(); sim.step(offset); }
        else if (stone) sim.step(1);
        else if (relay) {
          sim.apply_encoded(WasmSim.encode_beacon(9, 1, 10, false));
          sim.step(561);
        } else if (returned) {
          sim.step(28_920);
          sim.apply_encoded(WasmSim.encode_choose_story(Number(sim.story()[0]), 0));
          sim.step(3_720);
          sim.apply_encoded(WasmSim.encode_choose_story(Number(sim.story()[0]), 0));
          sim.step(25_081);
        } else if (lise) {
          sim.step(7600);
          sim.apply_encoded(WasmSim.encode_beacon(0, 2, 0, false));
          sim.step(398);
          sim.apply_encoded(WasmSim.encode_beacon(2, 3, 1, false));
          sim.step(1029);
        } else if (!shade && !cache && !meal && !relief && !lesson && !basket && !quick && !frost) sim.step(offset);
        return wrap(sim, offset, places);
      },
      restoreSim: async (bytes) => {
        restores++;
        sim = WasmSim.restore(bytes);
        sims.push(sim);
        return wrap(sim, offset, places);
      },
      onError: (e) => errors.push(e.code),
      onState: () => {},
    });
    clients.push(client);
    transport.onReconnect(() => client.reconnect());
    client.join("foulard", name);
    return { client, places, drop: () => socket.simulateDrop(), restored: () => restores, sim: () => sim };
  };
  async function until(done: () => boolean) {
    for (let i = 0; i < 5000; i++) {
      for (const client of clients) client.pump(64);
      if (done()) return;
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    throw new Error("Délai dépassé " + errors.join(", "));
  }
  try {
    const a = join("alice");
    await until(() => a.client.state.phase === "lobby");
    const b = join("bob");
    await until(() => a.client.state.players.length === 2);
    if (shade) a.client.startGame(1, 32, 32);
    else if (cache) a.client.startGame(supply ? 24 : paving ? 29 : 5, 48, 48);
    else if (weighted) a.client.startGame(1, 48, 48);
    else if (reunion) a.client.startGame(4, 64, 64);
    else if (meal) a.client.startGame(4, 48, 48);
    else if (relief) a.client.startGame(11, 48, 48);
    else if (stone || stars) a.client.startGame(3, 48, 48);
    else if (lesson || basket) a.client.startGame(secondBasket ? 3 : 1, 48, 48);
    else if (merchant) a.client.startGame(2, 32, 32);
    else if (rain) a.client.startGame(4, 128, 128);
    else a.client.startGame(relay || camp ? 15 : beacon ? 38 : quick ? 1 : offset === 47_204 ? 7 : offset === 13_201 ? 5 : 42, 64, 64);
    await until(() => clients.every((c) => c.tick >= 3 && c.sim !== null));
    if (cache) {
      expect(a.sim().story()[1]).toBe(paving ? "Les pieds au sec" : "La cache sous la dalle");
      const serial = Number(a.sim().story()[0]);
      const page = (sim: WasmSim) => deferred ? sim.deferred_paving() : sim.story();
      if (deferred) {
        a.client.issue(WasmSim.encode_choose_story(serial, 3));
        await until(() => !!page(a.sim()).length);
      }
      if (supply) {
        expect(page(a.sim()).slice(17)).toEqual(["21", "27", "mine"]);
        a.client.issue(WasmSim.encode_designate(2, 21, 27, 21, 27));
        await until(() => page(a.sim())[19] === "");
        b.drop();
        await until(() => b.restored() > 0 && b.client.state.phase === "running" &&
          page(b.sim())[19] === "stockpile" && a.client.tick === b.client.tick);
        expect(page(b.sim())).toEqual(page(a.sim()));
        b.client.issue(WasmSim.encode_set_zone(1, 21, 27, 21, 27));
        await until(() => page(a.sim())[12] === "");
      }
      const restores = b.restored();
      a.client.issue(WasmSim.encode_choose_story(serial, deferred ? 4 : 1));
      b.client.issue(WasmSim.encode_choose_story(serial, deferred ? 4 : supply ? 1 : 0));
      await until(() => !!page(a.sim())[6] && a.client.tick === b.client.tick);
      expect(page(b.sim())[6]).toBe(page(a.sim())[6]);
      b.drop();
      await until(() => b.restored() > restores && b.client.state.phase === "running");
      await until(() => !page(a.sim()).length && a.client.tick === b.client.tick);
      expect(b.sim().story_notes().filter(t => (paving ? /Plancher combustible|Dallage incombustible/ : /Dalle brisée|Bloc taillé/).test(t))).toHaveLength(1);
      expect(b.sim().snapshot()).toEqual(a.sim().snapshot());
      expect(errors).toEqual([]);
      return;
    }
    if (weighted) {
      // Reprendre avec la mémoire des tirages avant la huitième page.
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" &&
        !!b.sim().story().length && a.client.tick === b.client.tick);
      expect(b.sim().story().slice(0, 2)).toEqual(["8", "La tente sans mât"]);
      expect(b.sim().snapshot()).toEqual(a.sim().snapshot());
      b.client.issue(WasmSim.encode_choose_story(8, 1));
      await until(() => !!a.sim().story()[6] && a.client.tick === b.client.tick);
      expect(a.sim().story()[6]).toBe("Délier les peaux · +5 cuir");
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(errors).toEqual([]);
      return;
    }
    if (shade) {
      expect(a.sim().story()[1]).toBe("Une place à l’ombre");
      a.client.issue(WasmSim.encode_choose_story(1, 0));
      b.client.issue(WasmSim.encode_choose_story(0, 1));
      await until(() => !!a.sim().story()[6]);
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" &&
        a.client.tick === b.client.tick && a.sim().story_notes().includes("shade"));
      expect(b.sim().snapshot()).toEqual(a.sim().snapshot());
      expect(b.sim().hash()).toEqual(a.sim().hash());
      expect(errors).toEqual([]);
      return;
    }
    if (reunion) {
      expect(Array.from(a.sim().reunion().slice(0, 3))).toEqual([0, 1, 3]);
      a.client.issue(WasmSim.encode_reunion(1, 3, 1));
      b.client.issue(WasmSim.encode_reunion(1, 3, 0));
      await until(() => a.sim().reunion()[0] !== 0);
      const accepted = a.sim().reunion()[0] !== 4;
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" &&
        a.client.tick === b.client.tick && a.sim().reunion()[0] >= 3);
      expect(a.sim().reunion()[0]).toBe(accepted ? 3 : 4);
      expect(b.sim().snapshot()).toEqual(a.sim().snapshot());
      expect(b.sim().hash()).toEqual(a.sim().hash());
      expect(errors).toEqual([]);
      return;
    }
    if (meal) {
      expect(a.sim().has_carcass()).toBe(true);
      const build = WasmSim.encode_build(5, 0, 20, 24, 20, 24);
      a.client.issue(build);
      b.client.issue(build);
      await until(() => a.sim().blueprints_len() === 8);
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" &&
        a.client.tick === b.client.tick && a.sim().tick() >= 3600);
      expect(a.sim().blueprints_len()).toBe(0);
      expect(a.sim().stored_totals()[12]).toBeGreaterThan(0);
      expect(b.sim().snapshot()).toEqual(a.sim().snapshot());
      const [phase, x, y] = a.sim().kitchen();
      expect(phase).toBe(1);
      const fire = WasmSim.encode_build(4, 0, x, y, x, y);
      a.client.issue(WasmSim.encode_ration(true));
      b.client.issue(WasmSim.encode_ration(true));
      a.client.issue(fire);
      b.client.issue(fire);
      await until(() => a.sim().blueprints_len() === 8);
      expect(a.sim().kitchen().slice(1, 3)).toEqual(new Uint32Array([x, y]));
      const restores = b.restored();
      b.drop();
      await until(() => b.restored() > restores && b.client.state.phase === "running" &&
        a.client.tick === b.client.tick && a.sim().blueprints_len() === 0 && a.sim().kitchen()[0] >= 4 && a.sim().tick() >= 8300);
      expect(a.sim().rations()[0]).toBe(1);
      expect(b.sim().ration_advice()).toEqual(a.sim().ration_advice());
      expect(b.sim().rations()).toEqual(a.sim().rations());
      expect(a.sim().rations().slice(2).some((v, i) => i % 5 === 3 && v > 0)).toBe(true);
      expect(b.sim().kitchen()).toEqual(a.sim().kitchen());
      expect(a.sim().kitchen().slice(12).some((v, i) => i % 2 === 1 && v !== 1)).toBe(true);
      expect(b.sim().snapshot()).toEqual(a.sim().snapshot());
      expect(errors).toEqual([]);
      return;
    }
    if (relief) {
      expect(a.sim().stars()[18]).toBe(10);
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" &&
        a.sim().stars()[38] === 0 && b.sim().stars()[38] === 0);
      a.client.issue(WasmSim.encode_seek_stone(3));
      b.client.issue(WasmSim.encode_seek_stone(3));
      await until(() => a.client.tick === b.client.tick && a.sim().stars()[18] === 5);
      expect(a.sim().stars()[19]).toBe(2);
      expect(b.sim().stars()).toEqual(a.sim().stars());
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(b.sim().story_notes()).toEqual(a.sim().story_notes());
      expect(errors).toEqual([]);
      return;
    }
    if (stone) {
      expect(a.sim().stars()[18]).toBe(0);
      a.client.issue(WasmSim.encode_seek_stone(1));
      b.client.issue(WasmSim.encode_seek_stone(1));
      await until(() => a.sim().stars()[18] === 10);
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" &&
        a.client.tick === b.client.tick && a.sim().stars()[18] === 4);
      expect(b.sim().stars()).toEqual(a.sim().stars());
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(b.sim().story_notes()).toEqual(a.sim().story_notes());
      expect(errors).toEqual([]);
      return;
    }
    if (stars) {
      expect(a.sim().stars()[0]).toBe(0);
      a.client.issue(WasmSim.encode_watch_stars(2));
      b.client.issue(WasmSim.encode_watch_stars(1));
      await until(() => a.sim().stars()[0] === 1);
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" &&
        a.client.tick === b.client.tick && a.sim().stars()[0] === 3);
      expect(b.sim().stars()).toEqual(a.sim().stars());
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(b.sim().story_notes()).toEqual(a.sim().story_notes());
      expect(errors).toEqual([]);
      return;
    }
    if (lesson) {
      const teach = WasmSim.encode_teach_build(true);
      a.client.issue(teach);
      b.client.issue(teach);
      await until(() => a.sim().lesson()[0] === 2);
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" &&
        a.client.tick === b.client.tick && a.sim().lesson()[0] === 4);
      expect(b.sim().lesson()[11]).toBeGreaterThan(0);
      const assign = WasmSim.encode_assign_build(a.sim().lesson()[16]);
      a.client.issue(assign);
      b.client.issue(assign);
      await until(() => a.sim().lesson()[15] === 3);
      const previous = b.restored();
      b.drop();
      await until(() => b.restored() > previous && b.client.state.phase === "running" &&
        a.client.tick === b.client.tick && a.sim().lesson()[15] === 8);
      expect(b.sim().story_notes().filter(s => s === "soloBuild")).toHaveLength(1);
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(b.sim().story_notes()).toEqual(a.sim().story_notes());
      const album = (sim: WasmSim) => {
        const notes = sim.story_notes();
        const source = memories({
          lesson: Array.from(sim.lesson()), basket: [], entries: [],
          notes: { lesson: [notes[notes.indexOf("lesson") + 1]] },
          ticksPerDay: sim.ticks_per_day(), clockOffsetTicks: 0,
        });
        return pageOf(source, [1, 0]);
      };
      expect(album(b.sim()).text).toContain("Sarah a réalisé un mur");
      expect(album(b.sim())).toEqual(album(a.sim()));
      expect(errors).toEqual([]);
      return;
    }
    if (basket) {
      const cmd = WasmSim.encode_harvest_meal(true);
      a.client.issue(cmd);
      b.client.issue(cmd);
      await until(() => early || secondBasket
        ? a.sim().harvest_meal()[0] === 8
        : [1, 2].includes(a.sim().harvest_meal()[0]));
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" &&
        a.client.tick === b.client.tick && a.sim().harvest_meal()[0] === 3);
      if (!early && !secondBasket) expect(b.sim().harvest_meal()[5]).toBe(4);
      expect(b.sim().harvest_meal()[10]).toBe(Number(secondBasket));
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(errors).toEqual([]);
      return;
    }
    if (missed) {
      await until(() => a.sim().missed_meal().length === 14 && a.client.tick === b.client.tick);
      expect(b.sim().hash()).toBe(a.sim().hash());
      const [, , , , , , , , , , , , x, y] = a.sim().missed_meal();
      const cmd = WasmSim.encode_set_zone(1, x, y, x, y);
      a.client.issue(cmd);
      b.client.issue(cmd);
      await until(() => a.sim().missed_meal()[11] === 5);
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" &&
        a.client.tick === b.client.tick && a.sim().missed_meal()[7] === 3);
      expect(Array.from(b.sim().missed_meal().slice(7))).toEqual([3, 300]);
      expect(b.sim().frost(false)[18]).toBe(5);
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(errors).toEqual([]);
      return;
    }
    if (feed) {
      const row = a.sim().frost(true);
      expect(row.length).toBeGreaterThan(27);
      const cmd = WasmSim.encode_bring_fodder(row[27], row[28], row[29], row[30]);
      a.client.issue(cmd);
      b.client.issue(cmd);
      await until(() => !!a.sim().frost(false)[24] && a.client.tick === b.client.tick);
      expect(b.sim().hash()).toBe(a.sim().hash());
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" &&
        a.client.tick === b.client.tick && a.sim().frost(false)[24] === 4);
      expect(Array.from(b.sim().frost(false).slice(18, 20))).toEqual([0, 5]);
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(errors).toEqual([]);
      return;
    }
    if (frost) {
      const row = a.sim().frost(true);
      expect(row[16]).toBe(1);
      expect(row[22]).toBe(2);
      a.client.issue(WasmSim.encode_frost(1, row[17], row[18]));
      b.client.issue(WasmSim.encode_frost(2, row[23], row[24]));
      await until(() => !!a.sim().frost(false)[0] && a.client.tick === b.client.tick);
      const winner = a.sim().frost(false)[0];
      expect([1, 2]).toContain(winner);
      expect(b.sim().hash()).toBe(a.sim().hash());
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" && a.client.tick === b.client.tick);
      expect(b.sim().frost(false)[0]).toBe(winner);
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(errors).toEqual([]);
      return;
    }
    if (relay) {
      expect(a.sim().beacon(false)[6]).toBe(11);
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running");
      const row = b.sim().beacon(true);
      expect(row[6]).toBe(11);
      expect(row[15]).toBe(3);
      a.client.issue(WasmSim.encode_beacon(10, row[15], row[16], false));
      b.client.issue(WasmSim.encode_beacon(10, row[15], row[16], false));
      await until(() => a.sim().beacon(false)[6] === 6 && a.client.tick === b.client.tick);
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(b.sim().story_notes().filter(t => t.includes("−8 points"))).toHaveLength(1);
      expect(errors).toEqual([]);
      return;
    }
    if (lise) {
      const row = a.sim().beacon(true);
      expect(row[6]).toBe(1);
      expect(row.length).toBeGreaterThan(12);
      a.client.issue(WasmSim.encode_beacon(9, row[12], row[13], false));
      b.client.issue(WasmSim.encode_beacon(8, row[12], row[13], false));
      await until(() => a.sim().beacon(false)[6] > 1);
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" &&
        a.sim().beacon(false)[6] >= 6 && a.client.tick === b.client.tick);
      expect([6, 7]).toContain(a.sim().beacon(false)[6]);
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(b.sim().story_notes().filter(t => /va chercher Lise|répondre à Lise/.test(t))).toHaveLength(1);
      expect(errors).toEqual([]);
      return;
    }
    if (beacon) {
      const row = a.sim().beacon(true);
      expect(row[0]).toBe(0);
      expect(a.sim().weather()).toBe(rain ? 1 : 2);
      a.client.issue(WasmSim.encode_beacon(0, row[12], row[13], false));
      b.client.issue(WasmSim.encode_beacon(0, row[6], row[7], false));
      await until(() => a.sim().beacon(false)[0] === 1 && a.client.tick === b.client.tick);
      const winner = a.sim().beacon(false)[4];
      expect([1, 2]).toContain(winner);
      expect(b.sim().hash()).toBe(a.sim().hash());
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" && a.client.tick === b.client.tick);
      expect(b.sim().beacon(false)[4]).toBe(winner);
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(b.sim().story_notes().filter(t => t.includes("monte au col"))).toHaveLength(1);
      expect(errors).toEqual([]);
      return;
    }
    if (returned) {
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" && a.client.tick === b.client.tick);
      expect(b.sim().contract()).toEqual(a.sim().contract());
      expect(b.sim().contract()[3]).toContain("Honorer");
      expect(b.sim().story()[1]).toBe("Le coffre à double fond");
      const pay = WasmSim.encode_choose_story(Number(b.sim().contract()[0]), 0);
      a.client.issue(pay);
      b.client.issue(WasmSim.encode_choose_story(Number(b.sim().story()[0]), 1));
      b.client.issue(pay);
      await until(() => !a.sim().contract().length && !!a.sim().story()[6] && a.client.tick === b.client.tick);
      expect(b.sim().story()[6]).toContain("Briser le fond");
      expect(b.sim().story_notes().filter(t => t.includes("Promesse tenue"))).toHaveLength(1);
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(errors).toEqual([]);
      return;
    }
    if (merchant) {
      expect(a.sim().story()[1]).toBe("La part du marchand");
      const serial = Number(a.sim().story()[0]);
      for (const peer of [a, b]) peer.client.issue(WasmSim.encode_choose_story(serial, 0));
      await until(() => !!b.sim().contract()[6] && !!b.sim().story()[3] && a.client.tick === b.client.tick);
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" && a.client.tick === b.client.tick);
      expect(b.sim().contract()).toEqual(a.sim().contract());
      const story = b.sim().story();
      expect(story[1]).toBeTruthy();
      expect(story[0]).not.toBe(b.sim().contract()[0]);
      expect(b.sim().story()).toEqual(a.sim().story());
      expect(b.sim().story_notes().filter(t => t.includes("reçoit deux repas"))).toHaveLength(1);
      const choice = story[11] ? 1 : 0;
      a.client.issue(WasmSim.encode_choose_story(serial, 1));
      b.client.issue(WasmSim.encode_choose_story(Number(story[0]), choice));
      await until(() => !!a.sim().story()[6] && a.client.tick === b.client.tick);
      expect(story[3 + choice]).toContain(a.sim().story()[6]);
      expect(a.sim().contract()[6]).toBeTruthy();
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(errors).toEqual([]);
      return;
    }
    if (offset === 0) {
      const tiles = Array.from({ length: 64 }, (_, x) => x).filter(x => a.sim().can_gather(x, 32));
      a.client.issue(WasmSim.encode_gathering(true, tiles[0], 32));
      b.client.issue(WasmSim.encode_gathering(true, tiles[1], 32));
      await until(() => a.places.length === 2 && b.places.length === 2 && a.client.tick === b.client.tick);
      expect(b.places).toEqual(a.places);
      const winner = a.places[1];
      expect(a.sim().gathering()[0]).toBe(winner);
      expect(b.sim().hash()).toBe(a.sim().hash());
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running" && a.client.tick === b.client.tick);
      expect(b.sim().gathering()[0]).toBe(winner);
      expect(b.sim().hash()).toBe(a.sim().hash());
      b.client.issue(WasmSim.encode_gathering(false, 0, 0));
      await until(() => !a.sim().gathering().length && a.client.tick === b.client.tick);
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(errors).toEqual([]);
      return;
    }
    if (quick) {
      // La dispute survient naturellement pendant le récit précédent.
      await until(() => b.client.tick >= 120);
      expect(b.sim().story()[1]).toBe("Les dents du peigne");
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running");
      await until(() => b.sim().story()[1] === "Les mots de trop");
      b.client.issue(WasmSim.encode_choose_story(Number(b.sim().story()[0]), 1));
      await until(() => a.sim().story_notes().join(" ").includes("se reparlent") && a.client.tick === b.client.tick);
      expect(b.sim().story_notes()).toEqual(a.sim().story_notes());
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(errors).toEqual([]);
      return;
    }
    if (offset === 47_204) {
      expect(a.sim().story()[1]).toBe("Les mots de trop");
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running");
      expect(b.sim().story()[2]).toBe(a.sim().story()[2]);
      a.client.issue(WasmSim.encode_choose_story(3, 0));
      await until(() => b.sim().story_notes().join(" ").includes("prépare un mot"));
      const restores = b.restored();
      b.drop();
      await until(() => b.restored() > restores && b.client.state.phase === "running");
      await until(() => b.sim().story_notes().join(" ").includes("billet") && a.client.tick === b.client.tick);
      expect(b.sim().story_notes()).toEqual(a.sim().story_notes());
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(errors).toEqual([]);
      return;
    }
    if (camp || offset === 13_201) {
      if (camp) expect(a.sim().story()[1]).toBe("Le coffre à double fond");
      expect(a.sim().story()[0]).toBe("1");
      b.drop();
      await until(() => b.restored() > 0 && b.client.state.phase === "running");
      expect(b.sim().story()[1]).toBe(a.sim().story()[1]);
      a.client.issue(WasmSim.encode_choose_story(1, 0));
      b.client.issue(WasmSim.encode_choose_story(1, 1));
      await until(() => !!a.sim().story()[6] && a.client.tick === b.client.tick);
      expect(b.sim().story()[6]).toBe(a.sim().story()[6]);
      expect(a.sim().story_notes().join(" ")).toContain("250 XP");
      const restores = b.restored();
      b.drop();
      await until(() => b.restored() > restores && b.client.state.phase === "running");
      expect(b.sim().story_notes()).toEqual(a.sim().story_notes());
      await until(() => !a.sim().story().length && a.client.tick === b.client.tick);
      if (camp) {
        expect(b.sim().story_notes().filter(t => t.includes("Dépôt en"))).toHaveLength(1);
        expect(b.sim().snapshot()).toEqual(a.sim().snapshot());
      }
      expect(b.sim().hash()).toBe(a.sim().hash());
      expect(errors).toEqual([]);
      return;
    }
    const state = a.sim().traveler();
    expect(state[0]).toBe(0);
    const x = [-1, 1, -2, 2, -3, 3, 4, 5, 6].map((dx) => state[7] + dx)
      .find((v) => a.sim().aid_routes(0, v, state[8]).length)!;
    expect(x).toBeDefined();
    a.client.issue(WasmSim.encode_host_traveler(state[10], x, state[8]));
    await until(() => b.sim().traveler()[0] === 1 && a.client.tick === b.client.tick);
    expect(b.sim().hash()).toBe(a.sim().hash());
    console.info("Avant coupure", a.sim().tick(), a.sim().hash(), b.sim().hash());
    b.drop();
    await until(() => b.restored() > 0 && b.client.state.phase === "running");
    expect(b.sim().traveler()[7]).toBe(x);
    b.client.issue(WasmSim.encode_aid_traveler(2, state[14]));
    await until(() => a.sim().traveler()[0] === 4 && a.client.tick === b.client.tick);
    expect(a.sim().traveler_name(2)).not.toBe("");
    expect(b.sim().hash()).toBe(a.sim().hash());
    console.info("Après reprise", a.sim().tick(), a.sim().hash(), b.sim().hash());
    expect(errors).toEqual([]);
  } finally {
    for (const client of clients) client.close();
    await server.close();
    for (const sim of sims) sim.free();
  }
}, 25_000);
