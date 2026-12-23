import { aidRows } from "../src/aidTiming";
import { encodeMedicSupport } from "../src/sim/commands";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { startServer } from "../../server/src/server.js";
import { LockstepClient } from "../src/net/LockstepClient";
import { ReconnectingTransport } from "../src/net/Transport";
import { WsTransport } from "../src/net/WsTransport";
import { initSync, WasmSim } from "../src/wasm/sim.js";

// Ancienne fin 0x524a, produite avant la relève par desert_intervention.
const scene = readFileSync(new URL("../../../crates/sim/tests/fixtures/relief-25.bin", import.meta.url));
const { memory } = initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });

const prairie = readFileSync(new URL("../../../crates/sim/tests/fixtures/butcher-2.bin", import.meta.url));

const raid = WasmSim.new_in_biome(30n, 64, 64, 6);
raid.trigger_raid();
raid.step(900);
const wounded = Buffer.from(raid.snapshot());
raid.free();

const pursuit = readFileSync(new URL("../../../crates/sim/tests/fixtures/aid-v15.bin", import.meta.url));

const hungry = WasmSim.restore(scene);
hungry.hunt(90, true);
hungry.step(36196 - 31200);
const portion = Buffer.from(hungry.snapshot());
hungry.free();

// Même raid que rescue::tests::redirect_after_fall. La coupure doit
// transmettre le nouveau chemin avant la compression.
const forest = WasmSim.new_in_biome(4n, 64, 64, 4);
forest.trigger_raid();
forest.step(1185);
const row = forest.first_aid(1);
const k = 14 + 2 * row[12];
const transfer = WasmSim.encode_replace_medic(row[0], row[1], 1, 3, 2, row[k + 1], row[k + 6], row[k + 4]);
forest.apply_encoded(transfer);
forest.apply_encoded(transfer);
forest.step(616);
const fallen = Buffer.from(forest.snapshot());
forest.free();

it.each([
  ["établi", readFileSync(new URL("../../../crates/sim/tests/fixtures/bench-v48.bin", import.meta.url)), 94020],
  ["sortie", readFileSync(new URL("../../../crates/sim/tests/fixtures/desert-access-v48.bin", import.meta.url)), 103800],
  ["minage", readFileSync(new URL("../../../crates/sim/tests/fixtures/access-v48.bin", import.meta.url)), 0],
  ["rendez-vous", readFileSync(new URL("../../../crates/sim/tests/fixtures/compression-v42.bin", import.meta.url)), 1965],
  ["soutien", readFileSync(new URL("../../../crates/sim/tests/fixtures/compression-v42.bin", import.meta.url)), 1965],
  ["triage", fallen, 1801],
  ["remplacement", readFileSync(new URL("../../../crates/sim/tests/fixtures/medic-v40.bin", import.meta.url)), 28971],
  ["secours", wounded, 900],
  ["suivi", pursuit, 1250],
  ["apport", readFileSync(new URL("../../../crates/sim/tests/fixtures/meal-4.bin", import.meta.url)), 111000],
  ["portion", portion, 36196],
  ["relève", scene, 31200],
  ["dépeçage", prairie, 102000],
] as const)("garde la mission de %s après une coupure de la seconde connexion", async (mission, initial, offset) => {
  const server = await startServer({ port: 0, log: () => {} });
  const meeting = mission === "rendez-vous";
  const errors: string[] = [];
  const sims: WasmSim[] = [];
  const load = async (data: Uint8Array) => {
    const s = WasmSim.restore(data);
    sims.push(s);
    // Le premier tick de la salle correspond au tick de la scène.
    return {
      tick: () => s.tick() - offset,
      hash: () => s.hash(),
      snapshot: () => s.snapshot(),
      applyEncoded: (bytes: Uint8Array) => s.apply_encoded(bytes),
      step: (n: number) => s.step(n),
      pendingLen: () => s.pending_len(),
      stepWithSite: (rank: number, plan: number) =>
        (["unknown", "refused", "moved", "cancelled"] as const)[s.step_with_site(rank, plan)],
    };
  };
  let raw!: WsTransport;
  const guest = new ReconnectingTransport({
    factory: () => (raw = new WsTransport(server.url)), baseDelayMs: 20, maxDelayMs: 100,
  });
  const options = {
    createSim: () => load(initial), restoreSim: load,
    onError: (e: { code: string }) => errors.push(e.code),
  };
  const a = new LockstepClient({ ...options, transport: new WsTransport(server.url) });
  const b = new LockstepClient({ ...options, transport: guest });
  guest.onReconnect(() => b.reconnect());
  async function until(done: () => boolean) {
    const deadline = Date.now() + (mission === "sortie" ? 36000 : mission === "minage" ? 22000 : mission === "établi" || mission === "portion" || mission === "apport" || mission === "soutien" || meeting ? 10000 : 4000);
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
    expect(Buffer.from(sims[0].snapshot()).equals(initial)).toBe(true);
    if (mission === "établi") {
      const replies: string[] = [];
      for (const [i, client] of [a, b].entries()) {
        expect(Array.from(sims[i].passage_risks())).toEqual([1, 240, 16, 21, 3, 1]);
        expect(Array.from(sims[i].build_post(240, 3)).slice(0, 3)).toEqual([0, 16, 20]);
        client.issueSite(WasmSim.encode_secure_build(240, 3, 16, 20, i === 1), 240, result => {
          replies[i] = result;
        });
      }
      await until(() => a.tick >= 15 && b.tick >= 15);
      expect([["moved", "refused"], ["refused", "cancelled"]]).toContainEqual(replies);
    } else if (mission === "sortie") {
      for (const [i, client] of [a, b].entries()) {
        const [, x, y, , , mine] = sims[i].meal_plan(3);
        expect([x, y, mine]).toEqual([15, 22, 1]);
        client.issue(WasmSim.encode_designate(2, x, y, x, y));
      }
      await until(() => a.tick >= 15 && b.tick >= 15);
    } else if (mission === "minage") {
      const mine = WasmSim.encode_designate(2, 16, 16, 16, 16);
      a.issue(mine);
      b.issue(mine);
      await until(() => a.tick >= 15 && b.tick >= 15);
    } else if (mission === "soutien" || meeting) {
      if (meeting) await until(() => a.tick >= 42 && b.tick >= 42);
      const row = sims[0].first_aid(3);
      const cmd = encodeMedicSupport(row, 3, aidRows(row)[0], meeting);
      a.issue(cmd);
      b.issue(cmd);
      const cut = meeting ? 210 : 24;
      await until(() => a.tick >= cut && b.tick >= cut);
      expect(sims[0].first_aid(3)[2]).toBe(2);
    } else if (mission === "triage") {
      await until(() => a.tick >= 3 && b.tick >= 3);
      expect(sims[0].first_aid(1)[4]).toBe(3);
      expect(sims[0].first_aid(1)[10]).toBeLessThan(164);
    } else if (mission === "suivi") {
      await until(() => a.tick >= 21 && b.tick >= 21);
      expect(sims[0].story_notes().join(" ")).toContain("trajet recalculé");
    } else if (mission === "remplacement") {
      const cmd = WasmSim.encode_replace_medic(0, offset, 3, 1, 2, 0, 464, 1);
      a.issue(cmd);
      b.issue(cmd);
      await until(() => a.tick >= 15 && b.tick >= 15);
      expect(sims[0].first_aid(3)[2]).toBe(2);
    } else if (mission === "secours") {
      const offer = sims[0].first_aid(1);
      const k = 13 + 2 * offer[12];
      a.issue(WasmSim.encode_first_aid(0, 900, 1, offer[4], offer[5], false));
      b.issue(WasmSim.encode_first_aid(0, 900, 1, offer[k], offer[k + 1], false));
      await until(() => a.tick >= 15 && b.tick >= 15);
      expect(sims[0].first_aid(1)[2]).toBe(2);
      expect(sims[0].story_notes().filter(t => t.includes("ordre reçu"))).toHaveLength(1);
    } else if (mission === "apport") {
      const row = sims[0].meal_plan(2);
      const k = 12 + 2 * row[11];
      const cmd = WasmSim.encode_bring_meal(row[1], 2, row[3], row[4], row[k + 1], row[k + 2]);
      a.issue(cmd);
      b.issue(cmd);
      await until(() => a.tick >= 125 && b.tick >= 125);
      expect(sims[0].portion_offer(2)[0]).toBe(13);
    } else if (mission === "portion") {
      const [, serial, pawn, item, job] = sims[0].portion_offer(1);
      const cmd = WasmSim.encode_portion(serial, pawn, item, job, false);
      a.issue(cmd);
      b.issue(cmd);
      await until(() => a.tick >= 15 && b.tick >= 15);
      expect(sims[0].portion_offer(1)[0]).toBe(2);
      expect(sims[0].story_notes().filter(t => t.includes("portion réservée"))).toHaveLength(1);
    } else if (mission === "dépeçage") {
      const [, serial, item, pawn, x, y, job] = sims[0].butcher_offer();
      const cmd = WasmSim.encode_assign_butcher(serial, item, pawn, x, y, job, false);
      a.issue(cmd);
      b.issue(cmd);
      await until(() => a.tick >= 15 && b.tick >= 15);
      expect(sims[0].butcher_offer()[0]).toBe(2);
      expect(sims[0].story_notes().filter(t => t.includes("prend en charge"))).toHaveLength(1);
    } else {
      expect(Array.from(sims[0].relief_offer())).toEqual([1, 90, 0, 3, 0, 16, 21, 0]);
      a.issue(WasmSim.encode_relieve(1, 3, 90, 0, true));
      await until(() => a.tick >= 15 && b.tick >= 15);
      expect(sims[0].story_notes().join(" ")).toContain("Lucas part chasser");
    }
    raw.simulateDrop();
    await until(() => sims.length > 2 && b.state.phase === "running" && a.tick === b.tick && b.tick >= 45);
    expect(b.state.lastReconnectAt).not.toBeNull();
    if (mission === "établi") {
      expect(Array.from(sims.at(-1)!.passage_risks())).toHaveLength(1);
      expect(b.sim!.hash()).toBe(a.sim!.hash());
      const restored = sims.at(-1)!;
      const ptr = restored.pawns_ptr();
      const pawns = new Int32Array(memory.buffer, ptr, restored.pawns_len());
      expect(pawns[24]).toBe(3);
      expect(pawns[25] >> 8).toBeGreaterThan(15);
      // Les deux ordres peuvent arriver dans un ordre différent au relais.
      const redirected = restored.blueprints_len() > 0;
      await until(() => a.tick === b.tick && b.tick >= 425);
      if (redirected) {
        const end = new Int32Array(memory.buffer, restored.pawns_ptr(), restored.pawns_len());
        expect([end[25] >> 8, end[26] >> 8]).toEqual([16, 20]);
      }
      expect(b.sim!.hash()).toBe(a.sim!.hash());
    } else if (mission === "sortie") {
      const restored = sims.at(-1)!;
      expect(restored.meal_plan(3)[7]).toBe(1);
      expect(restored.meal_plan(3)).toEqual(sims[0].meal_plan(3));
      await until(() => a.tick === b.tick && b.tick >= 1600);
      expect(restored.meal_plan(3)[0]).toBe(6);
      expect(restored.food_access(3)).toEqual(sims[0].food_access(3));
    } else if (mission === "minage") {
      const restored = sims.at(-1)!;
      expect(restored.food_access(6)[8]).toBe(0);
      await until(() => a.tick === b.tick && b.tick >= 900);
      expect(restored.food_access(6)).toEqual(sims[0].food_access(6));
      expect(restored.food_access(6)[4] ?? 0).toBeLessThan(6);
    }
    expect(b.sim!.hash()).toBe(a.sim!.hash());
    if (mission === "soutien" || meeting) {
      const restored = sims.at(-1)!;
      expect(restored.first_aid(3)).toEqual(sims[0].first_aid(3));
      if (meeting) expect(restored.story_notes().join(" ")).toContain("repli de 6 cases");
      else expect(restored.first_aid(1)[4]).toBe(3);
      expect(restored.story_notes().filter(t => t.includes("Thomas → Zoe · ordre reçu"))).toHaveLength(1);
      await until(() => a.tick === b.tick && b.tick >= 400);
      if (meeting) expect(restored.story_notes().join(" ")).toContain("saignement arrêté");
      expect(b.sim!.hash()).toBe(a.sim!.hash());
    }
    if (mission === "suivi") {
      await until(() => a.tick === b.tick && b.tick >= 90);
      expect(b.sim!.hash()).toBe(a.sim!.hash());
      expect(sims.at(-1)!.story_notes().filter(t => t.includes("trajet recalculé"))).toHaveLength(2);
    }
    if (mission === "triage") {
      expect(sims.at(-1)!.first_aid(1)).toEqual(sims[0].first_aid(1));
      await until(() => a.tick === b.tick && b.tick >= 165);
      expect(b.sim!.hash()).toBe(a.sim!.hash());
      expect(sims[0].first_aid(1)[3]).toBe(0xffffffff);
    }
    if (mission === "remplacement") {
      const restored = sims.at(-1)!;
      expect(restored.first_aid(3)).toEqual(sims[0].first_aid(3));
      expect(restored.first_aid(3)[4]).toBe(2);
      expect(restored.story_notes().filter(t => t.includes("ordre reçu"))).toHaveLength(1);
    }
    if (mission === "secours") {
      expect(sims.at(-1)!.first_aid(1)[2]).toBe(2);
      expect(sims.at(-1)!.urgent_patient()).toBe(sims[0].urgent_patient());
      expect(sims.at(-1)!.first_aid(1)).toEqual(sims[0].first_aid(1));
      expect(sims.at(-1)!.story_notes().filter(t => t.includes("ordre reçu"))).toHaveLength(1);
    }
    if (mission === "apport") {
      expect(sims.at(-1)!.portion_offer(2)[0]).toBe(13);
      await until(() => a.tick === b.tick && b.tick >= 340);
      expect(b.sim!.hash()).toBe(a.sim!.hash());
      expect(sims.at(-1)!.story_notes().filter(t => t.includes("se souvient"))).toHaveLength(2);
    }
    if (mission === "portion") {
      expect(sims.at(-1)!.portion_offer(1)[0]).toBe(2);
      await until(() => a.tick === b.tick && b.tick >= 390);
      expect(b.sim!.hash()).toBe(a.sim!.hash());
      expect(sims.at(-1)!.story_notes().filter(t => t.includes("a mangé sa portion"))).toHaveLength(1);
    }
    expect(errors).toEqual([]);
  } finally {
    a.close();
    b.close();
    await server.close();
    sims.forEach(s => s.free());
  }
}, 40000);
