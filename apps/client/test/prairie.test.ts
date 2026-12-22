import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { PROTOCOL_VERSION, decodeServerMessage, encodeMessage, type PrairieFront } from "@rimlike/protocol";
import { startServer } from "../../server/src/server.js";
import { LockstepClient } from "../src/net/LockstepClient";
import { WsTransport } from "../src/net/WsTransport";
import { initSync, WasmSim } from "../src/wasm/sim.js";

it.each([false,true])("reprend sur disque sans rejouer la sortie, rappel %s", async (recall) => {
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
      const sim = WasmSim.new_scaled(i ? 11n : 8n, 64, 64, 5, 30);
      sim.step(601);
      server.world.saveSnapshot("tile-" + tile, {
        width: 64,
        height: 64,
        tick: 601,
        data: sim.snapshot(),
        verifiedAid: true,
      });
      sim.free();
      return owner;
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
