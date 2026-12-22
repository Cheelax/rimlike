import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { startServer } from "../../server/src/server.js";
import { LockstepClient } from "../src/net/LockstepClient";
import { ReconnectingTransport } from "../src/net/Transport";
import { WsTransport } from "../src/net/WsTransport";
import { initSync, WasmSim } from "../src/wasm/sim.js";

// Ancienne fin 0x524a, produite avant la relève par desert_intervention.
const scene = readFileSync(new URL("../../../crates/sim/tests/fixtures/relief-25.bin", import.meta.url));
initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });

it("relit le désert 25 et garde la relève après une coupure de la seconde connexion", async () => {
  const server = await startServer({ port: 0, log: () => {} });
  const errors: string[] = [];
  const sims: WasmSim[] = [];
  const load = async (data: Uint8Array) => {
    const s = WasmSim.restore(data);
    sims.push(s);
    // Le premier tick de la salle correspond au tick 31 200 de la scène.
    return {
      tick: () => s.tick() - 31200,
      hash: () => s.hash(),
      snapshot: () => s.snapshot(),
      applyEncoded: (bytes: Uint8Array) => s.apply_encoded(bytes),
      step: (n: number) => s.step(n),
    };
  };
  let raw!: WsTransport;
  const guest = new ReconnectingTransport({
    factory: () => (raw = new WsTransport(server.url)), baseDelayMs: 20, maxDelayMs: 100,
  });
  const options = {
    createSim: () => load(scene), restoreSim: load,
    onError: (e: { code: string }) => errors.push(e.code),
  };
  const a = new LockstepClient({ ...options, transport: new WsTransport(server.url) });
  const b = new LockstepClient({ ...options, transport: guest });
  guest.onReconnect(() => b.reconnect());
  async function until(done: () => boolean) {
    const deadline = Date.now() + 4000;
    while (!done()) {
      if (Date.now() > deadline) throw Error("Délai dépassé " + errors.join(", "));
      if (a.sim && b.sim) {
        a.pump(64);
        b.pump(64);
      }
      await new Promise(resolve => setTimeout(resolve, 5));
    }
  }
  try {
    a.join("releve", "Alice");
    await until(() => a.state.phase === "lobby");
    b.join("releve", "Bob");
    await until(() => a.state.players.length === 2);
    a.startGame(25, 64, 64);
    await until(() => !!a.sim && !!b.sim);
    expect(Buffer.from(sims[0].snapshot()).equals(scene)).toBe(true);
    expect(Array.from(sims[0].relief_offer())).toEqual([1, 90, 0, 3, 0, 16, 21, 0]);
    a.issue(WasmSim.encode_relieve(1, 3, 90, 0, true));
    await until(() => a.tick >= 15 && b.tick >= 15);
    expect(sims[0].story_notes().join(" ")).toContain("Lucas part chasser");
    raw.simulateDrop();
    await until(() => sims.length > 2 && b.state.phase === "running" && a.tick === b.tick && b.tick >= 45);
    expect(b.state.lastReconnectAt).not.toBeNull();
    expect(b.sim!.hash()).toBe(a.sim!.hash());
    expect(errors).toEqual([]);
  } finally {
    a.close();
    b.close();
    await server.close();
    sims.forEach(s => s.free());
  }
}, 15000);
