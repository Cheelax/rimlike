import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { PROTOCOL_VERSION, decodeServerMessage, encodeMessage, type PrairieFront } from "@rimlike/protocol";
import { startServer } from "../../server/src/server.js";
import { LockstepClient } from "../src/net/LockstepClient";
import { WsTransport } from "../src/net/WsTransport";
import { initSync, WasmSim } from "../src/wasm/sim.js";

it.each(["maintien","rappel","relève"])("reprend sur disque sans rejouer la sortie, %s", async (mode) => {
  const recall = mode === "rappel";
  const relief = mode === "relève";
  let changes = 0;
  initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });
  const dir = mkdtempSync(join(tmpdir(), "prairie-"));
  const file = join(dir, "world.json");
  let now = 0;
  const start = () =>
    startServer({
      port: 0,
      log: () => {},
      worldSeed: 1,
      worldSubdivisions: 4,
      worldDayScale: 30,
      worldNow: () => now,
      worldStateFile: file,
      caravanTickMs: 50,
      merchantCount: 0,
    });
  let server = await start();
  const sims: WasmSim[] = [];
  const clients: LockstepClient[] = [];
  const book = new Map<number, PrairieFront>();
  const tiles = [20, 964];
  let departures = 0;
  let recalls = 0;
  const until = async (test: () => boolean) => {
    for (let i = 0; i < 2000; i++) {
      for (const client of clients) client.pump(64);
      if (test()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw Error("Échéance dépassée");
  };
  try {
    const owners = ["Orme", "Aube"].map((name, i) => {
      const owner = server.world.createPlayer(name);
      const tile = tiles[i];
      server.world.settle(tile, owner.key);
      const sim = WasmSim.new_scaled(i ? 11n : relief ? 6n : 8n, 64, 64, 5, 30);
      if (relief) sim.set_climate(340,0);
      sim.step(601);
      if (relief && !i) {
        sim.apply_encoded(Uint8Array.of(34,1,2,3,4,5,6,7,8,4,0,1,0,0,0));
        sim.step(300);
        sim.apply_encoded(Uint8Array.of(34,1,2,3,4,5,6,7,9,7,1,0,0,0,0));
        sim.step(240);
      }
      server.world.saveSnapshot("tile-" + tile, {
        width: 64,
        height: 64,
        tick: Number(sim.tick()),
        data: sim.snapshot(),
        verifiedAid: true,
      });
      sim.free();
      return owner;
    });
    if (relief) server.world.fronts.splice(0, server.world.fronts.length, {
      day:0, wind:1, deadline:0.5,
      up:{tile:20, action:"break", name:"Nathan", work:3, fires:1}, down:{tile:964, fires:1}
    });
    const reopen = async (image?: Buffer) => {
      await server.close();
      clients.length = 0;
      book.clear();
      if (image) writeFileSync(file, image);
      server = await start();
      return owners.map(({ name, token }, i) => {
        const socket = new WsTransport(server.url);
        socket.onMessage((raw) => {
          const m = decodeServerMessage(raw);
          if (m?.type === "aid_book" && m.fronts?.length) book.set(i, m.fronts[0]);
        });
        socket.send(encodeMessage({ type: "world_join", name, token, protocol: PROTOCOL_VERSION }));
        const client = new LockstepClient({
          transport: new WsTransport(server.url),
          createSim: async () => {
            throw Error("Carte absente");
          },
          restoreSim: async (bytes) => {
            const sim = WasmSim.restore(bytes);
            sims.push(sim);
            return {
              tick: () => sim.tick(),
              hash: () => sim.hash(),
              step: (n) => sim.step(n),
              snapshot: () => sim.snapshot(),
              applyEncoded: (b) => {
                if (b[0] === 34 && b[9] === 4) departures++;
                if (b[0] === 34 && b[9] === 8) recalls++;
                if (b[0] === 34 && b[9] === 9) changes++;
                sim.apply_encoded(b);
              },
            };
          },
        });
        clients.push(client);
        client.join("tile-" + tiles[i], name);
        return socket;
      });
    };
    const sockets = await reopen();
    await until(() => book.size === 2);
    if (relief) {
      const transfer = encodeMessage({type:"aid_order", action:"relief", camp:20, donor:964,
        serial:0, count:1, pawn:2, helper:1, job:1, target:[30,1]});
      await until(() => sims.length === 2);
      sockets[1].send(transfer);
      await until(() => sims.some(s => Number(s.tick()) > 1155));
      expect(changes).toBe(0);
      sockets[0].send(transfer);
      sockets[0].send(transfer);
      sockets[0].send(encodeMessage({type:"aid_order", action:"recall", camp:20, donor:964,
        serial:0, count:1, pawn:2, job:27}));
      await until(() => book.get(1)?.up.recall === "relieved");
      const image = readFileSync(file);
      await reopen(image);
      await until(() => book.size === 2 && sims.length === 4);
      expect(book.get(0)?.up).toMatchObject({work:3, fires:1, recall:"relieved"});
      expect(book.get(1)?.down.fires).toBe(1);
      expect(sims.slice(2).some(s => s.fire_relief(1)[0] === 30)).toBe(true);
      expect(changes).toBe(1);
      expect(recalls).toBe(0);
      return;
    }
    const order = encodeMessage({
      type: "aid_order",
      action: "break",
      camp: 20,
      donor: 964,
      serial: 0,
      count: 1,
      pawn: 1,
      job: 25,
    });
    sockets[1].send(order);
    sockets[0].send(order);
    sockets[0].send(order);
    await until(() => departures === 1);
    if (recall) {
      const back = encodeMessage({type:"aid_order", action:"recall", camp:20, donor:964, serial:0, count:1, pawn:1, job:35});
      sockets[1].send(back);
      await until(() => sims.some(s => s.fire_watch()[1] === 35 && Number(s.tick()) > 660));
      expect(recalls).toBe(0);
      sockets[0].send(back);
      sockets[0].send(back);
      await until(() => recalls === 1);
    }
    const image = readFileSync(file);
    expect(JSON.parse(image.toString()).state.fronts[0].up.until).toBeGreaterThan(601);
    await reopen(image);
    await until(() => book.get(1)?.up.work !== undefined);
    expect(recalls).toBe(Number(recall));
    if (recall) {
      expect(book.get(1)?.up.recall).toBe("withdrawn");
      expect(book.get(1)?.up.orders).toBeUndefined();
      expect(book.get(1)?.up.until).toBeUndefined();
      expect(book.get(1)?.up.work).toBe(0);
    } else expect(book.get(1)?.up.work).toBeGreaterThan(0);
    expect(departures).toBe(1);
    now += 160000;
    await until(() => book.get(0)?.down.fires !== undefined && book.get(1)?.up.fires !== undefined);
    await until(() => JSON.stringify(book.get(0)) === JSON.stringify(book.get(1)));
    expect(book.get(0)?.down.fires).toBeLessThanOrEqual(recall ? 2 : 1);
    expect(book.get(0)?.up.name).toBe("Marie");
  } finally {
    await server.close();
    for (const sim of sims) sim.free();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
