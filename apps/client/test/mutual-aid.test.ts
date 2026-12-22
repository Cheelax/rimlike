import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { PROTOCOL_VERSION, decodeServerMessage, encodeMessage, isWellFormedCommand, type AidOrder } from "@rimlike/protocol";
import { startServer } from "../../server/src/server.js";
import { LockstepClient } from "../src/net/LockstepClient";
import { WsTransport } from "../src/net/WsTransport";
import { initSync, WasmSim } from "../src/wasm/sim.js";

it("lie chaque mouvement au checkpoint malgré la concurrence, la coupure et deux redémarrages", async () => {
  initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });
  const dir = mkdtempSync(join(tmpdir(), "rimlike-aid-"));
  let now = 0;
  const start = () => startServer({ port: 0, log: () => {}, worldSubdivisions: 2, worldDayScale: 1,
    worldNow: () => now, worldStateFile: join(dir, "world.json"), caravanTickMs: 30, merchantCount: 0 });
  let server = await start();
  const clients: LockstepClient[] = [];
  const sims: WasmSim[] = [];
  const errors: string[] = [];
  const room = (tile: number) => {
    const transport = new WsTransport(server.url);
    const client = new LockstepClient({ transport, createSim: async () => { throw Error("snapshot absent"); },
      onSim: () => {
        const frozen = client.consumeFrozenTicks();
        if (frozen) client.issue(WasmSim.encode_fast_forward(frozen));
      },
      restoreSim: async bytes => {
        const sim = WasmSim.restore(bytes);
        sims.push(sim);
        return { tick: () => sim.tick(), hash: () => sim.hash(), step: n => sim.step(n),
          applyEncoded: b => sim.apply_encoded(b), snapshot: () => sim.snapshot() };
      } });
    clients.push(client);
    client.join("tile-" + tile, "visiteur");
    return transport;
  };
  const connect = (name: string, token: string) => {
    const socket = new WsTransport(server.url);
    socket.onMessage(raw => {
      const m = decodeServerMessage(raw);
      if (m?.type === "world_error") errors.push(m.code);
    });
    socket.send(encodeMessage({ type: "world_join", name, token, protocol: PROTOCOL_VERSION }));
    return socket;
  };
  const until = async (test: () => boolean) => {
    for (let i = 0; i < 500; i++) {
      for (const c of clients) c.pump(64);
      if (test()) return;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw Error("Délai dépassé " + errors.join(", "));
  };
  const restart = async () => {
    await server.close();
    clients.length = 0;
    server = await start();
  };
  function stock(tile: number) {
    const sim = WasmSim.restore(server.world.snapshotFor("tile-" + tile)!.data);
    try { return sim.aid_status()[0]; } finally { sim.free(); }
  }
  try {
    const a = server.world.createPlayer("Aube");
    const b = server.world.createPlayer("Orme");
    const debt = WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/debt-v17.bin", import.meta.url)));
    const food = new WasmSim(3n, 32, 32);
    sims.push(debt, food);
    debt.set_zone(0, 0, 0, debt.width() - 1, debt.height() - 1);
    debt.set_zone(1, 0, 0, 0, 0);
    food.set_zone(1, 0, 0, 31, 31);
    food.arrive_caravan(Uint8Array.of(1, 0, 0, 1, 3, 14));
    for (const [tile, player, sim] of [[4, a, debt], [5, b, food]] as const) {
      expect(server.world.settle(tile, player.key).ok).toBe(true);
      sim.step(1);
      server.world.saveSnapshot("tile-" + tile, { data: sim.snapshot(), tick: sim.tick(), width: sim.width(), height: sim.height() });
    }
    const alice = connect(a.name, a.token);
    const bob = connect(b.name, b.token);
    const first = room(4);
    room(5);
    await until(() => clients.every(c => c.sim !== null));
    const ask: AidOrder = { type: "aid_order", action: "ask", serial: Number(debt.contract()[0]), camp: 4, donor: 5, count: 6 };
    const send = encodeMessage({ ...ask, action: "send", count: 3 });
    expect(isWellFormedCommand(Uint8Array.of(34, 1, 2, 3, 4, 5, 6, 7, 8, 2, 3, 0, 0, 0, 0))).toBe(false);
    bob.send(encodeMessage(ask));
    await until(() => errors.length === 1);
    alice.send(encodeMessage(ask));
    alice.send(encodeMessage(ask));
    await until(() => server.world.aid.length === 1 && errors.length === 2);
    alice.send(send);
    await until(() => errors.length === 3);
    first.simulateDrop();
    await until(() => !server.room("tile-4"));
    bob.send(send);
    bob.send(send);
    await until(() => server.world.aid[0]?.state === "travelling" && errors.length === 4);
    expect(stock(5)).toBe(11);
    expect(server.world.caravans.count).toBe(1);
    await restart();
    now += 500_000;
    await until(() => server.world.caravans.pendingArrivals(4).length === 1);
    const again = connect(b.name, b.token);
    again.send(send);
    again.send(encodeMessage({ type: "caravan_delivered", id: server.world.aid[0]!.caravan }));
    await until(() => errors.length === 6);
    room(4);
    await until(() => server.world.aid[0]?.state === "delivered");
    expect(stock(4)).toBe(3);
    await restart();
    room(4);
    await until(() => clients[0]!.sim !== null);
    expect(server.world.caravans.pendingArrivals(4)).toEqual([]);
    expect([stock(4), stock(5)]).toEqual([3, 11]);
  } finally {
    await server.close();
    for (const s of sims) s.free();
    rmSync(dir, { recursive: true, force: true });
  }
}, 15000);
