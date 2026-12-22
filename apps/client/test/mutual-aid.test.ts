import { writeFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { PROTOCOL_VERSION, decodeServerMessage, encodeMessage, isWellFormedCommand, type AidEntry, type AidBook, type AidOrder } from "@rimlike/protocol";
import { AidEngine, AidReference } from "../../server/src/aid-reference.js";
import { WorldStore } from "../../server/src/persistence.js";
import { startServer } from "../../server/src/server.js";
import { LockstepClient } from "../src/net/LockstepClient";
import { WsTransport } from "../src/net/WsTransport";
import { initSync, WasmSim } from "../src/wasm/sim.js";

it("rejoue depuis la graine malgré un snapshot intermédiaire falsifié et une avance rapide", async () => {
  initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });
  const engine = new AidEngine();
  const options = { seed: 3, width: 32, height: 32, biome: 4, dayScale: 1 };
  const sim = new WasmSim(3n, 32, 32);
  try {
    const reference = new AidReference();
    const zone = WasmSim.encode_set_zone(1, 0, 0, 31, 31);
    reference.record({ from: 0, to: 5999, ticks: [{ tick: 1, commands: [{ player: 1, payload: zone }] }] });
    sim.step(1);
    sim.apply_encoded(zone);
    sim.step(5999);
    const saved = { ...options, tick: 6000, savedAt: 0, data: Uint8Array.of(9), replay: reference.at(6000) };
    const reopened = new AidReference(saved);
    const jump = WasmSim.encode_fast_forward(600);
    reopened.record({ from: 6000, to: 6002, ticks: [{ tick: 6000, commands: [{ player: 1, payload: jump }] }] });
    sim.apply_encoded(jump);
    sim.step(3);
    const data = await engine.reproduce(reopened.at(6003)!, 6003, options);
    expect(Buffer.from(data).equals(sim.snapshot())).toBe(true);
    expect(reopened.at(6004)).toBeNull();
    reopened.record({ from: 6004, to: 6006, ticks: [] });
    expect(reopened.at(6007)).toBeNull();
  } finally {
    sim.free();
    await engine.close();
  }
});

it.each(["normal", "coupure", "avant", "débit", "réception", "indisponible", "passage", "refus", "silence", "sortie", "indisponibilité"])(
  "vérifie le don malgré concurrence, coupure et redémarrages · %s", async scenario => {
  initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });
  const dir = mkdtempSync(join(tmpdir(), "rimlike-aid-"));
  let now = 0;
  const start = () => startServer({ port: 0, log: () => {}, worldSubdivisions: 2, worldDayScale: 1,
    worldNow: () => now, worldStateFile: join(dir, "world.json"), caravanTickMs: 30, merchantCount: 0 });
  let server = await start();
  const clients: LockstepClient[] = [];
  const sims: WasmSim[] = [];
  const errors: string[] = [];
  const notices = new Map<string, string>();
  let recovered = false;
  let corrupt = scenario === "débit" ? 5 : scenario === "réception" ? 4 : 0;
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
          applyEncoded: b => {
            sim.apply_encoded(b);
            // Le débit existe en mémoire chez le client, le reçu ne part pas.
            if (scenario === "coupure" && !recovered && tile === 5 && b[0] === 34) transport.simulateDrop();
          }, snapshot: () => {
            const data = sim.snapshot();
            // Même reçu, autre état de carte après la commande interne.
            if (scenario === "avant" && tile === 5 && !recovered) data[0] ^= 1;
            if (tile === corrupt && data.at(-5) === 3 && data.at(-6) === (tile === 5 ? 1 : 2)) {
              data[0] ^= 1;
            }
            return data;
          } };
      } });
    clients.push(client);
    client.join("tile-" + tile, "visiteur");
    return transport;
  };
  const books = new Map<string, AidBook>();
  const file = join(dir, "world.json");
  const stages = (e?: AidEntry) => e?.payment === "paid" ? "payé"
    : e?.pendingStock ?? (e?.path === "fast" && e.state === "travelling" ? "col" : e?.path === "scouting" ? "sortie" : e?.state);
  const images = new Map<string, Buffer>();
  const confirmed = new Map<string, Set<string>>();
  const premature: string[] = [];
  const released = new Set<string>();
  const original = WorldStore.prototype.saveChecked;
  const spy = scenario === "passage" ? vi.spyOn(WorldStore.prototype, "saveChecked")
    .mockImplementation(async function (this: WorldStore, state) {
      const stage = stages(state.aid[0]);
      const ok = await original.call(this, state);
      if (ok && stage && !images.has(stage)) {
        const image = readFileSync(file);
        if (stages(JSON.parse(image.toString()).state.aid?.[0]) === stage) {
          images.set(stage, image);
          // Fichier renommé, notification encore retenue. Laisser passer un tick du globe.
          await new Promise(resolve => setTimeout(resolve, 45));
          if (!released.has(stage) && Array.from(books.values()).some(b => stages(b.entries[0]) === stage)) premature.push(stage);
        }
      }
      if (ok && stage) released.add(stage);
      return ok;
    }) : undefined;
  const connect = (name: string, token: string) => {
    const socket = new WsTransport(server.url);
    socket.onMessage(raw => {
      const m = decodeServerMessage(raw);
      if (m?.type === "aid_book") {
        books.set(name, m);
        if (m.notice) notices.set(name, m.notice);
        const stage = stages(m.entries[0]);
        if (stage) {
          const owners = confirmed.get(stage) ?? new Set<string>();
          owners.add(name);
          confirmed.set(stage, owners);
        }
      }
      if (m?.type === "world_error") errors.push(m.code);
    });
    socket.send(encodeMessage({ type: "world_join", name, token, protocol: PROTOCOL_VERSION }));
    return socket;
  };
  const until = async (test: () => boolean) => {
    for (let i = 0; i < 2000; i++) {
      for (const c of clients) c.pump(64);
      if (test()) return;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw Error("Délai dépassé " + errors.join(", "));
  };
  let crashImage: Buffer | undefined;
  const restart = async () => {
    await server.close();
    if (crashImage) {
      // Ne pas profiter de la sauvegarde de fermeture ni de la déconnexion.
      writeFileSync(join(dir, "world.json"), crashImage);
      crashImage = undefined;
    }
    books.clear();
    clients.length = 0;
    server = await start();
  };
  // Vérifier le fichier renommé avant que close() force une dernière écriture.
  async function persisted(state: string, tile: number, expected: number) {
    const file = join(dir, "world.json");
    await until(() => {
      if (!existsSync(file)) return false;
      const world = JSON.parse(readFileSync(file, "utf8")).state;
      if (world.aid?.[0]?.state !== state) return false;
      const saved = world.snapshots.find((s: { room: string }) => s.room === "tile-" + tile);
      expect(saved.verifiedAid).toBe(true);
      const sim = WasmSim.restore(Buffer.from(saved.data, "base64"));
      try { expect(sim.aid_status()[0]).toBe(expected); } finally { sim.free(); }
      return true;
    });
  }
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
    if (scenario === "indisponible") {
      const snapshot = server.world.snapshotFor("tile-5")!;
      server.world.saveSnapshot("tile-5", { ...snapshot, replay: null });
      await restart();
    }
    const alice = connect(a.name, a.token);
    const bob = connect(b.name, b.token);
    const first = room(4);
    const second = room(5);
    await until(() => clients.every(c => c.sim !== null));
    const ask: AidOrder = { type: "aid_order", action: "ask", serial: Number(debt.contract()[0]), camp: 4, donor: 5, count: 6 };
    const propose = ["passage", "refus", "silence", "sortie", "indisponibilité"].includes(scenario);
    const amount = scenario === "passage" ? 6 : 3;
    const send = encodeMessage({ ...ask, action: propose ? "propose" : "send", count: amount });
    expect(isWellFormedCommand(Uint8Array.of(34, 1, 2, 3, 4, 5, 6, 7, 8, 2, 3, 0, 0, 0, 0))).toBe(false);
    bob.send(encodeMessage(ask));
    await until(() => errors.length === 1);
    alice.send(encodeMessage(ask));
    alice.send(encodeMessage(ask));
    await until(() => server.world.aid.length === 1 && errors.length === 2);
    alice.send(send);
    await until(() => errors.length === 3);
    if (!propose || scenario === "silence") {
      first.simulateDrop();
      await until(() => !server.room("tile-4"));
    }
    bob.send(send);
    bob.send(send);
    if (scenario === "coupure") {
      await until(() => !server.room("tile-5"));
      expect(stock(5)).toBe(14);
      expect(server.world.caravans.count).toBe(0);
      recovered = true;
      room(5);
      await until(() => !!clients.at(-1)?.sim);
      bob.send(send);
    }
    if (scenario === "avant" || scenario === "débit" || scenario === "indisponible") {
      await until(() => [a, b].every(player => notices.get(player.name)?.includes("Aucun débit")));
      expect(stock(5)).toBe(14);
      expect(server.world.caravans.count).toBe(0);
      expect(server.world.aid[0]?.state).toBe("open");
      if (scenario === "indisponible") return;
      corrupt = 0;
      recovered = true;
      second.simulateDrop();
      await until(() => !server.room("tile-5"));
      room(5);
      await until(() => !!clients.at(-1)?.sim);
      bob.send(send);
    }
    await until(() => server.world.aid[0]?.state === "travelling" && errors.length === 4);
    expect(stock(5)).toBe(14 - amount);
    expect(server.world.caravans.count).toBe(1);
    await persisted("travelling", 5, 14 - amount);
    if (scenario === "passage") await until(() => confirmed.get("travelling")?.size === 2);
    const entry = server.world.aid[0]!;
    if (propose) {
      expect(entry.path).toBe("offered");
      const [pawn,,job] = entry.scouts!.find(s => s[3])!;
      const scout = encodeMessage({ ...ask, action: "scout", pawn, job: scenario === "indisponibilité" ? 33 : job });
      const safe = encodeMessage({ ...ask, action: "safe" });
      bob.send(scout);
      await until(() => errors.length === 5);
      if (scenario === "silence") {
        now += Math.ceil(entry.decideBy! * server.world.clock.hourMs);
        await until(() => entry.path === "expired");
        alice.send(scout);
      } else {
        alice.send(scenario === "refus" ? safe : scout);
        alice.send(scenario === "refus" ? scout : safe);
        if (scenario === "sortie") {
          await until(() => sims.some(s => s.aid_status().includes(34)));
          const host = clients[0]!;
          for (const target of [5, 7]) {
            host.issue(WasmSim.encode_set_craft_target(6, target));
            await until(() => sims.some(s => s.craft_targets()[6] === target));
          }
          crashImage = readFileSync(join(dir, "world.json"));
          // Ordre local encore sans bundle lors de la coupure.
          host.issue(WasmSim.encode_set_craft_target(6, 9));
          first.simulateDrop();
          await until(() => entry.path === "interrupted");
          const disk = JSON.parse(crashImage.toString("utf8")).state;
          expect(disk.aid[0].path).toBe("scouting");
          const saved = disk.snapshots.find((s: { room: string }) => s.room === "tile-4");
          const restored = WasmSim.restore(Buffer.from(saved.data, "base64"));
          sims.push(restored);
          expect(restored.craft_targets()[6]).toBe(7);
        } else if (scenario === "indisponibilité") {
          await until(() => entry.path === "interrupted");
          expect(entry.scout?.[2]).not.toBe(33);
          expect(sims.some(s => s.aid_status().includes(34))).toBe(false);
        } else if (scenario === "passage") {
          await until(() => entry.path === "fast");
          await until(() => confirmed.get("col")?.size === 2);
          expect(entry.gain).toBe(6);
          expect(server.world.caravans.get(entry.caravan)).toMatchObject({
            arrivesAt: 38, route: [5, 50, 84, 25, 88, 4],
          });
        } else await until(() => entry.path === "refused");
      }
      await until(() => errors.length === 6);
      if (scenario !== "passage") expect(server.world.caravans.get(entry.caravan)?.arrivesAt).toBe(entry.safeArrival);
      expect(errors).toEqual(Array(6).fill("not_owner"));
    }
    await restart();
    expect(server.world.aid[0]?.path).toBe(entry.path);
    if (scenario === "sortie") {
      const resumed = WasmSim.restore(server.world.snapshotFor("tile-4")!.data);
      sims.push(resumed);
      expect(resumed.craft_targets()[6]).toBe(7);
      expect(resumed.aid_status().includes(34)).toBe(true);
      resumed.step(300);
      expect(resumed.aid_status().includes(34)).toBe(false);
      expect(resumed.snapshot().at(-5)).toBe(1);
      expect(resumed.aid_status()).toHaveLength(2 + 3 * 3);
      expect(server.world.aid[0]?.recovery).toBe(true);
    }
    expect(server.world.caravans.get(entry.caravan)?.arrivesAt).toBe(entry.safeArrival! - (entry.gain ?? 0));
    now += 500_000;
    await until(() => server.world.caravans.pendingArrivals(4).length === 1);
    if (scenario === "passage") connect(a.name, a.token);
    const again = connect(b.name, b.token);
    again.send(send);
    again.send(encodeMessage({ type: "caravan_delivered", id: server.world.aid[0]!.caravan }));
    await until(() => errors.length === (propose ? 8 : 6));
    room(4);
    if (scenario === "réception") {
      await until(() => !!notices.get(b.name)?.includes("Caisse en attente"));
      expect(stock(4)).toBe(0);
      expect(server.world.caravans.pendingArrivals(4)).toHaveLength(1);
      corrupt = 0;
      await restart();
      room(4);
    }
    // Le camp fermé pendant le silence rattrape aussi les heures écoulées avant la reprise.
    const arrival = scenario === "silence" ? "late" : "delivered";
    await until(() => server.world.aid[0]?.state === arrival);
    expect(stock(4)).toBe(amount);
    await persisted(arrival, 4, amount);
    if (scenario === "passage") await until(() => confirmed.get("delivered")?.size === 2);
    await restart();
    room(4);
    await until(() => clients[0]!.sim !== null);
    expect(server.world.caravans.pendingArrivals(4)).toEqual([]);
    expect([stock(4), stock(5)]).toEqual([amount, 14 - amount]);
    if (scenario === "passage") {
      connect(a.name, a.token);
      connect(b.name, b.token);
      const paid = sims.at(-1)!;
      expect(paid.contract()[3]).toContain("Honorer");
      const reputation = paid.goodwill()[2];
      const pay = WasmSim.encode_choose_story(ask.serial, 0);
      clients[0]!.issue(pay);
      clients[0]!.issue(pay);
      await until(() => paid.contract().length === 0 && confirmed.get("payé")?.size === 2);
      expect(premature).toEqual([]);
      spy?.mockRestore();
      crashImage = readFileSync(join(dir, "world.json"));
      await restart();
      const after = WasmSim.restore(server.world.snapshotFor("tile-4")!.data);
      sims.push(after);
      expect(after.aid_status()[0]).toBe(0);
      expect(after.goodwill()[2]).toBe(reputation + 5);
      expect(after.contract()).toEqual([]);
      expect(stock(5)).toBe(8);
      expect(server.world.aid[0]?.payment).toBe("paid");

      // Redémarrer depuis chaque image, sans la sauvegarde de fermeture.
      for (const [phase, debit, credit] of [
        ["debit", 14, 0], ["travelling", 8, 0], ["sortie", 8, 0], ["col", 8, 0],
        ["arrived", 8, 0], ["credit", 8, 0], ["delivered", 8, 6], ["payé", 8, 0],
      ] as const) {
        expect(images.has(phase), phase).toBe(true);
        crashImage = images.get(phase);
        now = ["arrived", "credit", "delivered", "payé"].includes(phase) ? 500_000 : 0;
        await restart();
        connect(a.name, a.token);
        connect(b.name, b.token);
        await until(() => books.size === 2);
        const e = server.world.aid[0]!;
        for (const book of books.values()) {
          expect(book.persistence).toBe("disk");
          expect(book.entries[0]).toEqual(e);
        }
        expect([stock(5), stock(4)]).toEqual([debit, credit]);
        expect(e.payment).toBe(phase === "payé" ? "paid" : "due");
        if (phase === "debit" || phase === "credit") expect(e.interruptedStock).toBe(phase);
        if (phase === "sortie") expect(e.path).toBe("interrupted");
        if (phase === "col") expect(e.gain).toBe(6);
        if (phase === "credit") {
          room(4);
          await until(() => e.state === "delivered");
          expect(stock(4)).toBe(6);
          expect(server.world.caravans.pendingArrivals(4)).toEqual([]);
        }
        if (phase === "payé") {
          // Dégel et les deux choix concurrents.
          expect(e.campOrders).toHaveLength(3);
          const channel = room(4);
          await until(() => !!clients[0]?.sim);
          // Même identifiant, effet différent facilement observable si le doublon passe.
          channel.send(encodeMessage({ type: "command", payload: WasmSim.encode_set_craft_target(6, 9),
            receipt: e.campOrders!.at(-1) }));
          clients[0]!.issue(WasmSim.encode_set_craft_target(7, 4));
          await until(() => sims.at(-1)!.craft_targets()[7] === 4);
          expect(sims.at(-1)!.craft_targets()[6]).not.toBe(9);
        }
      }
    }
  } finally {
    spy?.mockRestore();
    await server.close();
    for (const s of sims) s.free();
    rmSync(dir, { recursive: true, force: true });
  }
}, 25000);

it.each(["mémoire", "échec"])("ne confirme pas la sauvegarde en mode %s", async mode => {
  const dir = mkdtempSync(join(tmpdir(), "rimlike-aid-"));
  const file = join(dir, "world.json");
  const server = await startServer({ port: 0, log: () => {}, worldSubdivisions: 2,
    worldStateFile: mode === "mémoire" ? "" : file, merchantCount: 0, caravanTickMs: 100 });
  const spy = mode === "échec" ? vi.spyOn(WorldStore.prototype, "saveChecked").mockResolvedValue(false) : undefined;
  try {
    const a = server.world.createPlayer("Aube");
    const b = server.world.createPlayer("Orme");
    server.world.settle(4, a.key);
    server.world.settle(5, b.key);
    server.world.aid.push({ camp: 4, donor: 5, serial: 1, wanted: 6, sent: 0, deadline: 100, caravan: "", state: "open" });
    const ws = new WsTransport(server.url);
    const books: AidBook[] = [];
    ws.onMessage(raw => {
      const m = decodeServerMessage(raw);
      if (m?.type === "aid_book") books.push(m);
    });
    ws.send(encodeMessage({ type: "world_join", name: b.name, token: b.token, protocol: PROTOCOL_VERSION }));
    ws.send(encodeMessage({ type: "aid_order", action: "decline", serial: 1, count: 6, camp: 4, donor: 5 }));
    await vi.waitFor(() => expect(books.length).toBeGreaterThan(1));
    if (mode === "mémoire") {
      expect(books.at(-1)?.persistence).toBe("memory");
      expect(books.at(-1)?.entries[0]?.state).toBe("declined");
      expect(existsSync(file)).toBe(false);
    } else {
      expect(books.at(-1)).toMatchObject({ persistence: "uncertain", entries: [] });
      spy!.mockRestore();
      await vi.waitFor(() => expect(books.at(-1)?.entries[0]?.state).toBe("declined"));
      expect(books.at(-1)?.persistence).toBe("disk");
      expect(JSON.parse(readFileSync(file, "utf8")).state.aid[0].state).toBe("declined");
    }
  } finally {
    spy?.mockRestore();
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
