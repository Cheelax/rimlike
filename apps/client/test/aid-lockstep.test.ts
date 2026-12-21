import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { startServer } from "../../server/src/server.js";
import { LockstepClient } from "../src/net/LockstepClient";
import { ReconnectingTransport } from "../src/net/Transport";
import { WsTransport } from "../src/net/WsTransport";
import { initSync, WasmSim } from "../src/wasm/sim.js";

// Le tick réseau zéro représente le début de la rencontre pour les deux clients.
// Les snapshots circulent intégralement, avec leur vrai tick de simulation.
const offset = 19_801;
function wrap(sim: WasmSim) {
  return {
    tick: () => sim.tick() - offset,
    hash: () => sim.hash(),
    step: (n: number) => sim.step(n),
    applyEncoded: (bytes: Uint8Array) => sim.apply_encoded(bytes),
    snapshot: () => sim.snapshot(),
  };
}

it("retrouve le lieu de soins et le même hash après coupure et renfort", async () => {
  initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });
  const server = await startServer({ port: 0, log: () => {}, roomOptions: { tickRate: 1200, bundleTicks: 18 } });
  const clients: LockstepClient[] = [];
  const sims: WasmSim[] = [];
  const errors: string[] = [];
  const join = (name: string) => {
    let socket: WsTransport;
    let sim: WasmSim;
    let restores = 0;
    const transport = new ReconnectingTransport({
      factory: () => (socket = new WsTransport(server.url)), baseDelayMs: 20, maxDelayMs: 100,
    });
    const client = new LockstepClient({
      transport,
      createSim: async (seed, width, height, biome, scale) => {
        sim = WasmSim.new_scaled(BigInt(seed), width, height, biome ?? 4, scale ?? 1);
        sims.push(sim);
        sim.step(offset);
        return wrap(sim);
      },
      restoreSim: async (bytes) => {
        restores++;
        sim = WasmSim.restore(bytes);
        sims.push(sim);
        return wrap(sim);
      },
      onError: (e) => errors.push(e.code),
      onState: () => {},
    });
    clients.push(client);
    transport.onReconnect(() => client.reconnect());
    client.join("foulard", name);
    return { client, drop: () => socket.simulateDrop(), restored: () => restores, sim: () => sim };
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
    a.client.startGame(42, 64, 64);
    await until(() => clients.every((c) => c.tick >= 3 && c.sim !== null));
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
