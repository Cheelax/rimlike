/** Mesure ordre → deux carnets, serveur et clients dans le même processus. */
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
      world.saveSnapshot("tile-" + tile, { tick: sim.tick(), width: sim.width(), height: sim.height(), data: sim.snapshot() });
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
    const times: number[] = [];
    let rss = 0, early = 0;
    for (let serial = 1; serial <= 66; serial++) {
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
