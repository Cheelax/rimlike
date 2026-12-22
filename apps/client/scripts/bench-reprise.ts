/** Ordre → deux carnets ou lot de salle (--orders). Clients et serveur dans le même processus Node. */
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { decodeServerMessage, encodeMessage, PROTOCOL_VERSION } from "@rimlike/protocol";
import { startServer } from "../../server/src/server.js";
import { WsTransport } from "../src/net/WsTransport.js";
import { initSync, WasmSim } from "../src/wasm/sim.js";

initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });
const sim = WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/debt-v17.bin", import.meta.url)));
sim.step(1);
const orders = process.argv.includes("--orders");
for (const size of [2, 96]) {
  const dir = mkdtempSync(join(tmpdir(), "reprise-"));
  const file = join(dir, "monde.json");
  const server = await startServer({ port: 0, log: () => {}, worldSubdivisions: 4, worldStateFile: file,
    merchantCount: 0, worldDayScale: 1, worldNow: () => 0 });
  try {
    const world = server.world;
    const owners = ["Aube", "Orme"].map(name => world.createPlayer(name));
    const tiles: number[] = [];
    for (let tile = 0; tiles.length < size && tile < 2562; tile++) {
      if (!world.settle(tile, owners[tiles.length % 2]!.key).ok) continue;
      tiles.push(tile);
      world.saveSnapshot("tile-" + tile, { ...(orders && { verifiedAid: true }), tick: sim.tick(), width: sim.width(), height: sim.height(), data: sim.snapshot() });
    }
    if (tiles.length !== size) throw Error("Monde incomplet");
    const camp = tiles[0]!, donor = tiles[1]!;
    const seen = [-1, -1];
    const sockets = owners.map(({ name, token }, i) => {
      const ws = new WsTransport(server.url);
      ws.onMessage(raw => {
        const msg = decodeServerMessage(raw);
        if (msg?.type === "aid_book") seen[i] = msg.entries.filter(e => e.state === "declined").length;
      });
      ws.send(encodeMessage({ type: "world_join", name, token, protocol: PROTOCOL_VERSION }));
      return ws;
    });
    async function wait(n: number) {
      const end = performance.now() + 5000;
      while (seen.some(x => x < n)) {
        if (performance.now() > end) throw Error("Carnet absent");
        await new Promise(resolve => setImmediate(resolve));
      }
    }
    await wait(0);
    const room = orders ? new WsTransport(server.url) : null;
    let joined = false, target = 0;
    if (room) {
      world.aid.push({ camp, donor, serial: Number(sim.contract()[0]), wanted: 6, sent: 6,
        deadline: 100, caravan: "test", state: "delivered", payment: "due" });
      room.onMessage(raw => {
        const msg = decodeServerMessage(raw);
        if (msg?.type === "snapshot") joined = true;
        if (msg?.type === "bundle") target += msg.ticks.flatMap(t => t.commands).length;
      });
      room.send(encodeMessage({ type: "join", room: "tile-" + camp, name: "Aube", protocol: PROTOCOL_VERSION }));
      const deadline = Date.now() + 5000;
      while (!joined && Date.now() < deadline) await sleep(1);
      if (!joined) throw Error("Salle absente");
    }
    const times: number[] = [];
    let rss = 0, early = 0;
    for (let serial = 1; serial <= 66; serial++) {
      if (room) {
        const start = performance.now();
        room.send(encodeMessage({ type: "command", payload: WasmSim.encode_set_craft_target(6, serial),
          receipt: serial.toString(16).padStart(32, "0") }));
        while (target < serial && performance.now() - start < 5000) await sleep(1);
        if (target !== serial) throw Error("Lot perdu");
        if (serial <= 5) continue;
        times.push(performance.now() - start);
        rss = Math.max(rss, process.memoryUsage.rss());
        const snapshots = JSON.parse(readFileSync(file, "utf8")).state.snapshots;
        const saved = snapshots.find((s: { room: string }) => s.room === "tile-" + camp);
        const disk = WasmSim.restore(Buffer.from(saved.data, "base64"));
        if (disk.craft_targets()[6] !== serial) early++;
        disk.free();
        continue;
      }
      await sleep(50);
      world.aid.push({ camp, donor, serial, wanted: 6, sent: 0, deadline: 100, caravan: "", state: "open" });
      const start = performance.now();
      sockets[1]!.send(encodeMessage({ type: "aid_order", action: "decline", camp, donor, serial, count: 6 }));
      await wait(serial);
      if (serial <= 5) continue;
      times.push(performance.now() - start);
      rss = Math.max(rss, process.memoryUsage.rss());
      if (JSON.parse(readFileSync(file, "utf8")).state.aid?.[serial - 1]?.state !== "declined") early++;
    }
    times.sort((a, b) => a - b);
    await sleep(100);
    console.log({ size, bytes: statSync(file).size, median: times[30], p95: times[57], rssMiB: rss / 1048576, early });
  } finally {
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
sim.free();
