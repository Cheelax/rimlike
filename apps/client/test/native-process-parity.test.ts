import { desertMeal } from "./desertMeal";
import { desertTrail } from "./desertTrail";
/**
 * Preuve directe, sans hash recopié : le processus Rust piloté depuis Node
 * reçoit exactement les mêmes octets postcard que le WASM.
 */
import { aidRows } from "../src/aidTiming";
import { encodeMedicSupport } from "../src/sim/commands";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NativeSimProcess } from "../../server/src/native-sim";

let wasm: typeof import("../src/wasm/sim.js");
let memory: WebAssembly.Memory;
let native: NativeSimProcess;
beforeAll(async () => {
  wasm = await import("../src/wasm/sim.js");
  memory = wasm.initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) }).memory;
  native = await NativeSimProcess.start();
});
afterAll(async () => { await native?.close(); });

describe("le vrai processus natif produit le même état que le WASM", () => {
  it("restaure les rations en cours et tranche les ordres concurrents", async () => {
    const sim = desertMeal(memory);
    const map = "rations";
    const on = wasm.WasmSim.encode_ration(true);
    const off = wasm.WasmSim.encode_ration(false);
    try {
      await native.restore(map, sim.snapshot());
      for (let i = 0; i < 13; i++) {
        const commands = i === 0 ? [on, off, on, wasm.WasmSim.encode_build(5, 0, 20, 24, 20, 24)]
          : i === 12 ? [off, on] : [];
        commands.forEach(command => sim.apply_encoded(command));
        sim.step(600);
        await native.step(map, sim.tick() - 600, Array.from({ length: 600 }, (_, j) => j ? [] : commands));
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(sim.snapshot())).toBe(true);
        const copy = wasm.WasmSim.restore(snapshot);
        try {
          expect(copy.ration_advice()).toEqual(sim.ration_advice());
          expect(copy.rations()).toEqual(sim.rations());
          expect(copy.rations()[0]).toBe(i === 12 ? 3 : 1);
        } finally { copy.free(); }
        if (i === 10) {
          expect(sim.rations().slice(2).some((v, j) => j % 5 === 3 && v > 0)).toBe(true);
          await native.remove(map);
          await native.restore(map, sim.snapshot());
        }
      }
    } finally { sim.free(); await native.remove(map); }
  });

  it("reprend le feu après deux placements simultanés et compare la consommation", async () => {
    const sim = desertMeal(memory);
    const map = "feu";
    try {
      sim.build(5, 0, 20, 24, 20, 24);
      sim.step(1452);
      const [phase, x, y] = sim.kitchen();
      expect(phase).toBe(1);
      const fire = wasm.WasmSim.encode_build(4, 0, x, y, x, y);
      await native.restore(map, sim.snapshot());
      for (let i = 0; i < 10; i++) {
        const commands = i ? [] : [fire, wasm.WasmSim.encode_cancel_build(x, y, x, y), fire, fire];
        for (const command of commands) sim.apply_encoded(command);
        const n = i ? 600 : 20;
        await native.step(map, sim.tick(), Array.from({ length: n }, (_, j) => j ? [] : commands));
        sim.step(n);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(sim.snapshot())).toBe(true);
        const restored = wasm.WasmSim.restore(snapshot);
        try {
          expect(restored.kitchen()).toEqual(sim.kitchen());
        } finally { restored.free(); }
        if (!i) {
          expect([2, 14, 15, 16, 17, 18]).toContain(sim.kitchen()[0]);
          expect(sim.blueprints_len()).toBe(8);
          await native.remove(map);
          await native.restore(map, sim.snapshot());
        }
      }
      expect(sim.blueprints_len()).toBe(0);
      expect(sim.kitchen()[0]).toBeGreaterThanOrEqual(4);
      expect(sim.kitchen().slice(12).some((v, i) => i % 2 === 1 && v !== 1)).toBe(true);
    } finally {
      sim.free();
      await native.remove(map);
    }
  });

  it("reprend le chantier du poste et suit les trois premières prises crues", async () => {
    const sim = desertMeal(memory);
    const map = "repas";
    try {
      expect(sim.has_carcass()).toBe(true);
      await native.restore(map, sim.snapshot());
      for (let i = 0; i < 10; i++) {
        const commands = i ? [] : [0, 1].map(() => wasm.WasmSim.encode_build(5, 0, 20, 24, 20, 24));
        for (const command of commands) sim.apply_encoded(command);
        await native.step(map, sim.tick(), Array.from({ length: 600 }, (_, j) => j ? [] : commands));
        sim.step(600);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(sim.snapshot())).toBe(true);
        if (!i) {
          await native.remove(map);
          await native.restore(map, sim.snapshot());
        }
      }
      const pawns = new Int32Array(memory.buffer, sim.pawns_ptr(), sim.pawns_len());
      for (const i of [4, 16, 28]) expect(pawns[i]).toBeGreaterThan(500);
    } finally {
      sim.free();
      await native.remove(map);
    }
  });

  it("passe la piste en désert après restauration de l’attente", async () => {
    const sim = desertTrail();
    const map = "relais-pierre";
    try {
      await native.restore(map, sim.snapshot());
      for (const n of [610, 300, 500, 500]) {
        const commands = sim.tick() === 18611 ? [3, 3, 2].map(c => wasm.WasmSim.encode_seek_stone(c)) : [];
        for (const command of commands) sim.apply_encoded(command);
        await native.step(map, sim.tick(), Array.from({ length: n }, (_, i) => i ? [] : commands));
        sim.step(n);
        expect(Buffer.from((await native.snapshot(map)).data).equals(sim.snapshot())).toBe(true);
      }
      expect(Array.from(sim.stars().slice(18, 20))).toEqual([5, 2]);
    } finally {
      sim.free();
      await native.remove(map);
    }
  });

  it("reprend la piste de la pierre après deux ordres opposés", async () => {
    const bytes = readFileSync(new URL("../../../crates/sim/tests/fixtures/stone-v36.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(bytes);
    const map = "pierre";
    try {
      expect(bytes.equals(browser.snapshot())).toBe(true);
      await native.restore(map, bytes);
      for (const n of [1, 50, 180, 130, 300, 500, 500, 500]) {
        const commands = browser.tick() === 16081 ? [1, 0, 2].map(c => wasm.WasmSim.encode_seek_stone(c)) : [];
        for (const command of commands) browser.apply_encoded(command);
        await native.step(map, browser.tick(), Array.from({ length: n }, (_, i) => i ? [] : commands));
        browser.step(n);
        if (commands.length) expect(browser.stars()[18]).toBe(10);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(browser.snapshot())).toBe(true);
        await native.remove(map);
        await native.restore(map, snapshot);
      }
      expect(browser.stars()[18]).toBe(4);
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it.each([1, 30])("reprend la pause à l’ombre à K%i", async k => {
    const bytes = readFileSync(new URL(`../../../crates/sim/tests/fixtures/shade${k}.bin`, import.meta.url));
    const browser = wasm.WasmSim.restore(bytes);
    const map = "ombre";
    try {
      await native.restore(map, bytes);
      for (const n of [1, 45, 180, 400]) {
        const commands = [2, 0, 1].map(choice => wasm.WasmSim.encode_choose_story(1, choice));
        for (const command of commands) browser.apply_encoded(command);
        await native.step(map, browser.tick(), Array.from({ length: n }, (_, i) => i ? [] : commands));
        browser.step(n);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(browser.snapshot())).toBe(true);
        const copy = wasm.WasmSim.restore(snapshot);
        expect(copy.story()).toEqual(browser.story());
        copy.free();
        await native.remove(map);
        await native.restore(map, snapshot);
      }
      expect(browser.story_notes()).toContain("shade");
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("retrouve le secouriste et reprend le trajet dans les deux sens", async () => {
    const browser = wasm.WasmSim.new_scaled(4n, 64, 64, 4, 1);
    const map = "merci";
    try {
      browser.trigger_raid();
      browser.step(5641);
      expect(Array.from(browser.reunion().slice(0, 3))).toEqual([0, 1, 3]);
      await native.restore(map, browser.snapshot());
      for (const n of [1, 120, 250, 400]) {
        const commands = [1, 0].map(choice => wasm.WasmSim.encode_reunion(1, 3, choice));
        for (const command of commands) browser.apply_encoded(command);
        await native.step(map, browser.tick(), Array.from({ length: n }, (_, i) => i ? [] : commands));
        browser.step(n);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(browser.snapshot())).toBe(true);
        const copy = wasm.WasmSim.restore(snapshot);
        expect(copy.hash()).toBe(browser.hash());
        copy.free();
        await native.remove(map);
        await native.restore(map, snapshot);
      }
      expect(browser.reunion()[0]).toBe(3);
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("reprend la nuit en chemin puis sous les étoiles", async () => {
    const browser = wasm.WasmSim.new_scaled(3n, 48, 48, 4, 1);
    const map = "etoiles";
    try {
      browser.step(8281);
      await native.restore(map, browser.snapshot());
      for (const n of [1, 50, 180, 400, 500]) {
        const commands = [2, 0].map(choice => wasm.WasmSim.encode_watch_stars(choice));
        for (const command of commands) browser.apply_encoded(command);
        await native.step(map, browser.tick(), Array.from({ length: n }, (_, i) => i ? [] : commands));
        browser.step(n);
        if (n === 1) expect(browser.stars()[0]).toBe(1);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(browser.snapshot())).toBe(true);
        await native.remove(map);
        await native.restore(map, snapshot);
      }
      expect(browser.stars()[0]).toBe(3);
      expect(browser.stars()[4]).toBe(1);
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("reprend le premier chantier pendant la démonstration et la pratique", async () => {
    const browser = wasm.WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/lesson-v34.bin", import.meta.url)));
    const map = "chantier";
    try {
      await native.restore(map, browser.snapshot());
      for (const n of [1, 100, 200, 400, 120, 400]) {
        const commands = browser.lesson()[0] === 4
          ? [wasm.WasmSim.encode_assign_build(browser.lesson()[16]), wasm.WasmSim.encode_assign_build()]
          : [true, false].map(v => wasm.WasmSim.encode_teach_build(v));
        for (const command of commands) browser.apply_encoded(command);
        await native.step(map, browser.tick(), Array.from({ length: n }, (_, i) => i ? [] : commands));
        browser.step(n);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(browser.snapshot())).toBe(true);
        await native.remove(map);
        await native.restore(map, snapshot);
      }
      expect(browser.lesson()[0]).toBe(4);
      expect(browser.lesson()[11]).toBe(442);
      expect(browser.lesson()[15]).toBe(8);
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it.each(["first-v32", "basket-v31", "return-v32", "waiting-v32"])("reprend le panier %s sans doubler le repas", async (fixture) => {
    const browser = wasm.WasmSim.restore(readFileSync(new URL(`../../../crates/sim/tests/fixtures/${fixture}.bin`, import.meta.url)));
    const map = "panier";
    const share = wasm.WasmSim.encode_harvest_meal(true);
    try {
      // La cuisine a déjà réservé la récolte. L'accord attend le prochain surplus.
      if (fixture === "return-v32") browser.step(1);
      await native.restore(map, browser.snapshot());
      const queued = fixture === "return-v32" || fixture === "first-v32";
      for (const n of queued ? [1, 800, 800, 800, 500, 700] : [1, 200, 200, 200]) {
        browser.apply_encoded(share);
        await native.step(map, browser.tick(), Array.from({length: n}, (_, i) => i ? [] : [share]));
        browser.step(n);
        if (n === 1 && queued) expect(browser.harvest_meal()[0]).toBe(8);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(browser.snapshot())).toBe(true);
        await native.remove(map);
        await native.restore(map, snapshot);
      }
      expect(browser.harvest_meal()[0]).toBe(fixture === "waiting-v32" ? 7 : 3);
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("transfère une seule fois le foyer et restaure les deux marches", async () => {
    const browser = wasm.WasmSim.new_scaled(6n,64,64,5,30);
    const map = "releve";
    try {
      browser.set_climate(340,0);
      browser.step(601);
      browser.apply_encoded(Uint8Array.of(34,1,2,3,4,5,6,7,8,4,0,1,0,0,0));
      browser.step(300);
      browser.apply_encoded(Uint8Array.of(34,1,2,3,4,5,6,7,9,7,1,0,0,0,0));
      browser.step(240);
      expect(browser.fire_relief(2)[0]).toBe(30);
      await native.restore(map,browser.snapshot());
      const change = Uint8Array.of(34,30,1,4,5,1,0,0,0,9,1,2,0,0,0);
      const competing = Uint8Array.of(34,30,1,3,4,3,0,0,0,9,1,2,0,0,0);
      for (const n of [1,100,500]) {
        const orders = n === 1 ? [change,change,competing] : [];
        for (const b of orders) browser.apply_encoded(b);
        await native.step(map,browser.tick(),Array.from({length:n},(_,i) => i ? [] : orders));
        browser.step(n);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(browser.snapshot())).toBe(true);
        if (n === 1) {
          expect(browser.fire_relief(1)[0]).toBe(30);
          expect(browser.fire_relief(3)).toHaveLength(0);
          await native.remove(map);
          await native.restore(map,snapshot);
        }
      }
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("reprend le retour de garde entre deux pas, y compris avec rappel en double", async () => {
    const browser = wasm.WasmSim.new_scaled(1n,64,64,5,30);
    const map = "retour";
    try {
      const state = await native.restore(map, browser.snapshot());
      const [id] = state.scouts!.find(s => s[3])!;
      const guard = Uint8Array.of(34, 1, 2, 3, 4, 5, 6, 7, 8, 4, 0, id, id >>> 8, id >>> 16, id >>> 24);
      const recall = guard.slice();
      recall.set([8,35],9);
      for (const [orders,n] of [[[guard],120], [[recall,recall],3], [[],400]] as const) {
        for (const order of orders) browser.apply_encoded(order);
        await native.step(map, browser.tick(), Array.from({length:n}, (_,i) => i ? [] : [...orders]));
        browser.step(n);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(browser.snapshot())).toBe(true);
        if (n === 3) {
          expect(browser.fire_watch()[1]).toBe(36);
          expect(snapshot.at(-5)).toBe(0);
          await native.remove(map);
          await native.restore(map,snapshot);
        }
      }
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it.each([4,6,7])("prairie, action %i et reprise au milieu du travail", async action => {
    const browser = wasm.WasmSim.new_scaled(1n,64,64,5,30);
    const map = "prairie";
    try {
      const state = await native.restore(map, browser.snapshot());
      const [id] = state.scouts!.find(s => s[3])!;
      const order = Uint8Array.of(34, 0, 2, 3, 4, 5, 6, 7, 8, action, 2, id, id >>> 8, id >>> 16, id >>> 24);
      browser.apply_encoded(order);
      for (const start of [true,false]) {
        await native.step(map, browser.tick(), Array.from({length:150}, (_,i) => start && !i ? [order] : []));
        browser.step(150);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(browser.snapshot())).toBe(true);
        if (start) {
          await native.remove(map);
          await native.restore(map,snapshot);
        } else if (action !== 7) expect(snapshot.at(-5)).toBeGreaterThan(0);
      }
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("garde le même éclaireur au retour après une sauvegarde à mi-chemin", async () => {
    const browser = wasm.WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/debt-v17.bin", import.meta.url)));
    const map = "passage";
    try {
      browser.step(1);
      const state = await native.restore(map, browser.snapshot());
      const [id,,job] = state.scouts!.find(s => s[3])!;
      const order = Uint8Array.of(34, 1, 2, 3, 4, 5, 6, 7, 8, 3, job, id, id >>> 8, id >>> 16, id >>> 24);
      browser.apply_encoded(order);
      for (const outbound of [true, false]) {
        await native.step(map, browser.tick(), Array.from({ length: 150 }, (_, i) => outbound && i === 0 ? [order] : []));
        browser.step(150);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(browser.snapshot())).toBe(true);
        expect(snapshot.at(-5)).toBe(outbound ? 0 : 1);
        if (outbound) {
          await native.remove(map);
          await native.restore(map, snapshot);
        }
      }
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("relit le reçu du relais et applique une seule livraison", async () => {
    const browser = new wasm.WasmSim(2n, 32, 32);
    const map = "entraide";
    try {
      browser.set_zone(1, 12, 16, 20, 20);
      browser.step(1);
      await native.restore(map, browser.snapshot());
      for (const action of [2, 1]) {
        const order = Uint8Array.of(34, action, 2, 3, 4, 5, 6, 7, 8, action, 4, 0, 0, 0, 0);
        await native.step(map, browser.tick(), [[order, order]]);
        browser.apply_encoded(order);
        browser.apply_encoded(order);
        browser.step(1);
        const snapshot = (await native.snapshot(map)).data;
        expect([...snapshot.slice(-14, -4)]).toEqual([...order.slice(1, 11)]);
        expect(browser.aid_status()[0]).toBe(action === 2 ? 4 : 0);
        expect(browser.hash()).toBe((await native.inspect(map)).hash);
      }
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("détache la dette v17 au premier pas sans rejouer les repas", async () => {
    const bytes = readFileSync(new URL("../../../crates/sim/tests/fixtures/debt-v17.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(bytes);
    const map = "dette";
    try {
      await native.restore(map, bytes);
      expect((await native.inspect(map)).hash).toBe(browser.hash());
      const serial = browser.contract()[0];
      await native.step(map, browser.tick(), [[]]);
      browser.step(1);
      expect((await native.inspect(map)).hash).toBe(browser.hash());
      expect(browser.contract()[0]).toBe(serial);
      expect(browser.contract()[5]).toBe("28798");
      expect(browser.story()).toEqual([]);
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("retrouve le contrat avant et après le retour de Basile", async () => {
    const map = "basile";
    const browser = new wasm.WasmSim(2n, 32, 32);
    try {
      browser.set_zone(1, 12, 16, 20, 20);
      browser.set_zone(2, 12, 11, 20, 15);
      browser.step(28_920);
      expect(browser.story()[1]).toBe("La part du marchand");
      for (const label of ["Accepter", "Récupérer les sangles", "Honorer"]) {
        const page = label === "Honorer" ? browser.contract() : browser.story();
        expect(page[3]).toContain(label);
        await native.restore(map, browser.snapshot());
        const tick = browser.tick();
        const orders = [0, 1].map(c => wasm.WasmSim.encode_choose_story(Number(page[0]), c));
        if (label === "Honorer") {
          expect(browser.story()[1]).toBe("Le coffre à double fond");
          orders.splice(1, 0, wasm.WasmSim.encode_choose_story(Number(browser.story()[0]), 1));
          orders.push(orders[0]);
        }
        for (const order of orders) browser.apply_encoded(order);
        browser.step(1);
        await native.step(map, tick, [orders]);
        if (label === "Honorer") {
          expect((await native.inspect(map)).settlement).toEqual([Number(page[0]), true]);
        }
        const resumed = wasm.WasmSim.restore((await native.snapshot(map)).data);
        expect(resumed.hash()).toBe(browser.hash());
        expect(resumed.story()).toEqual(browser.story());
        expect(resumed.contract()).toEqual(browser.contract());
        resumed.free();
        await native.remove(map);
        if (label === "Accepter") browser.step(3_719);
        if (label === "Récupérer les sangles") browser.step(25_080);
      }
      expect(browser.story()[6]).toContain("Briser le fond");
      expect(browser.contract()).toEqual([]);
      expect(browser.story_notes().join(" ")).toContain("Promesse tenue");
    } finally {
      browser.free();
    }
  });

  it("reprend les deux trajets de secours depuis la v15", async () => {
    const browser = wasm.WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/aid-v15.bin", import.meta.url)));
    try {
      for (const n of [25, 80, 210]) {
        await native.restore("suivi", browser.snapshot());
        await native.step("suivi", browser.tick(), Array.from({ length: n }, () => []));
        browser.step(n);
        expect((await native.inspect("suivi")).hash).toBe(browser.hash());
        await native.remove("suivi");
      }
      expect(browser.story_notes().join(" ")).toContain("pansement terminé");
    } finally {
      browser.free();
    }
  });

  it.each([false, true])("garde les deux soins depuis la compression v42 et après reprise, repli %s", async meet => {
    const bytes = readFileSync(new URL("../../../crates/sim/tests/fixtures/compression-v42.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(bytes);
    const map = "soutien";
    if (meet) browser.step(42);
    try {
      const row = browser.first_aid(3);
      expect(Array.from(row.slice(2, 6))).toEqual([5, meet ? 7494 : 7536, 1, meet ? 138 : 180]);
      const order = encodeMedicSupport(row, 3, aidRows(row)[0], meet);
      for (const n of [100, 70, 140, 250, 250, 210]) {
        await native.restore(map, browser.snapshot());
        const frames: Uint8Array[][] = Array.from({ length: n }, () => []);
        if (n === 100) {
          frames[0] = [order, order];
          for (const cmd of frames[0]) browser.apply_encoded(cmd);
        }
        await native.step(map, browser.tick(), frames);
        browser.step(n);
        expect((await native.inspect(map)).hash).toBe(browser.hash());
        const copy = wasm.WasmSim.restore((await native.snapshot(map)).data);
        try {
          expect(copy.first_aid(3)).toEqual(browser.first_aid(3));
          if (n === 100) expect(copy.first_aid(3)[4]).toBe(2);
          if (meet && n === 70) expect(copy.story_notes().join(" ")).toContain("repli de 6 cases");
          if (meet && n === 250) expect(copy.story_notes().join(" ")).toContain("saignement arrêté");
          if (browser.tick() === 2275) expect(copy.first_aid(3)[3]).toBe(0xffffffff);
        } finally { copy.free(); }
        await native.remove(map);
      }
    } finally { browser.free(); }
  });

  it("transfère le secours de Louis à Hugo et reprend en marche", async () => {
    const bytes = readFileSync(new URL("../../../crates/sim/tests/fixtures/medic-v40.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(bytes);
    const map = "remplacement";
    try {
      const order = wasm.WasmSim.encode_replace_medic(0, 28971, 3, 1, 2, 0, 464, 1);
      for (const n of [100, 250, 250]) {
        await native.restore(map, browser.snapshot());
        const frames: Uint8Array[][] = Array.from({ length: n }, () => []);
        if (n === 100) {
          frames[0] = [order, order];
          for (const cmd of frames[0]) browser.apply_encoded(cmd);
        }
        await native.step(map, browser.tick(), frames);
        browser.step(n);
        expect((await native.inspect(map)).hash).toBe(browser.hash());
        const copy = wasm.WasmSim.restore((await native.snapshot(map)).data);
        try {
          expect(copy.first_aid(3)).toEqual(browser.first_aid(3));
          if (n === 100) expect(copy.first_aid(3)[4]).toBe(2);
        } finally { copy.free(); }
        await native.remove(map);
      }
    } finally { browser.free(); }
  });

  it("reprend le secours en plein raid du désert", async () => {
    const browser = wasm.WasmSim.new_in_biome(30n, 64, 64, 6);
    const map = "secours";
    try {
      browser.trigger_raid();
      browser.step(900);
      expect(browser.urgent_patient()).toBe(1);
      const [serial, seen, , due, helper, job] = browser.first_aid(1);
      expect(due).toBe(3801); // 1 000 de sang, perte de 26 dès le pas suivant.
      const order = wasm.WasmSim.encode_first_aid(serial, seen, 1, helper, job, false);
      for (const n of [100, 250]) {
        await native.restore(map, browser.snapshot());
        const frames: Uint8Array[][] = Array.from({ length: n }, () => []);
        if (n === 100) {
          frames[0] = [order, order];
          for (const cmd of frames[0]) browser.apply_encoded(cmd);
        }
        await native.step(map, browser.tick(), frames);
        browser.step(n);
        expect((await native.inspect(map)).hash).toBe(browser.hash());
        const copy = wasm.WasmSim.restore((await native.snapshot(map)).data);
        try {
          expect(copy.urgent_patient()).toBe(browser.urgent_patient());
          expect(copy.first_aid(1)).toEqual(browser.first_aid(1));
        } finally { copy.free(); }
        await native.remove(map);
      }
      expect(browser.story_notes().join(" ")).toContain("pansement terminé");
    } finally {
      browser.free();
    }
  });

  it("suit le premier repas manqué depuis la v29 dans les deux sens", async () => {
    const bytes = readFileSync(new URL("../../../crates/sim/tests/fixtures/feed-v29.bin", import.meta.url));
    const sim = wasm.WasmSim.restore(bytes);
    const map = "repas";
    try {
      await native.restore(map, bytes);
      for (const ticks of [1619, 300]) {
        const cmd = wasm.WasmSim.encode_set_zone(ticks === 300 ? 1 : 0, 24, 30, 24, 30);
        sim.apply_encoded(cmd);
        await native.step(map, sim.tick(), Array.from({ length: ticks }, (_, j) => j ? [] : [cmd]));
        sim.step(ticks);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(sim.snapshot())).toBe(true);
        const restored = wasm.WasmSim.restore(snapshot);
        try {
          expect(restored.hash()).toBe(sim.hash());
          expect(restored.missed_meal()[7]).toBe(ticks === 300 ? 3 : 0);
        } finally { restored.free(); }
        await native.remove(map);
        await native.restore(map, sim.snapshot());
      }
    } finally {
      sim.free();
      await native.remove(map);
    }
  });

  it("livre une seule ration et relit le transport dans les deux sens", async () => {
    const bytes = readFileSync(new URL("../../../crates/sim/tests/fixtures/feed-v29.bin", import.meta.url));
    const sim = wasm.WasmSim.restore(bytes);
    const map = "fourrage";
    try {
      await native.restore(map, bytes);
      const r = sim.frost(true);
      const cmd = wasm.WasmSim.encode_bring_fodder(r[27], r[28], r[29], r[30]);
      for (const ticks of [1, 100, 300, 1500, 1800, 1800, 1800]) {
        const orders = ticks === 1 ? [cmd, cmd] : [];
        for (const bytes of orders) sim.apply_encoded(bytes);
        await native.step(map, sim.tick(), Array.from({ length: ticks }, (_, j) => j ? [] : orders));
        sim.step(ticks);
        const snapshot = (await native.snapshot(map)).data;
        expect(Buffer.from(snapshot).equals(sim.snapshot())).toBe(true);
        if (ticks === 100) {
          const restored = wasm.WasmSim.restore(snapshot);
          try { expect(restored.hash()).toBe(sim.hash()); } finally { restored.free(); }
          await native.remove(map);
          await native.restore(map, sim.snapshot());
        }
      }
      expect(sim.frost(false)[14]).toBe(1);
      expect(Array.from(sim.frost(false).slice(18, 20))).toEqual([0, 5]);
    } finally {
      sim.free();
      await native.remove(map);
    }
  });

  it.each([1, 2])("gelée depuis la sauvegarde v27, choix %i", async action => {
    const bytes = readFileSync(new URL("../../../crates/sim/tests/fixtures/frost-v27.bin", import.meta.url));
    const sim = wasm.WasmSim.restore(bytes);
    const map = "gelee" + action;
    try {
      await native.restore(map, bytes);
      for (let i = 0; i <= 8; i++) {
        const row = sim.frost(true);
        const command = i === 1 ? wasm.WasmSim.encode_frost(action, row[17], row[18]) : undefined;
        if (command) sim.apply_encoded(command);
        const ticks = i ? 900 : 1;
        await native.step(map, sim.tick(), Array.from({ length: ticks }, (_, j) => command && !j ? [command] : []));
        sim.step(ticks);
        expect((await native.inspect(map)).hash).toBe(sim.hash());
        if (i === 1) {
          const restored = wasm.WasmSim.restore((await native.snapshot(map)).data);
          try { expect(restored.hash()).toBe(sim.hash()); } finally { restored.free(); }
          await native.remove(map);
          await native.restore(map, sim.snapshot());
        }
      }
      expect(sim.frost(false)[14]).toBe(1);
      expect(sim.frost(false)[action === 1 ? 9 : 11]).toBeGreaterThan(0);
    } finally {
      sim.free();
      await native.remove(map);
    }
  });

  it("retrouve le relais après la crise du guide sur une partie v26", async () => {
    const sim = wasm.WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/lise-v26.bin", import.meta.url)));
    const map = "relais";
    try {
      await native.restore(map, sim.snapshot());
      for (const [ticks, stage, command] of [
        [561, 11, wasm.WasmSim.encode_beacon(9, 1, 10, false)],
        [299, 4, wasm.WasmSim.encode_beacon(10, 3, 9, false)],
        [342, 6, undefined], [900, 6, undefined], [900, 6, undefined],
      ] as const) {
        if (command) sim.apply_encoded(command);
        await native.step(map, sim.tick(), Array.from({ length: ticks }, (_, i) => command && !i ? [command] : []));
        sim.step(ticks);
        expect(sim.beacon(false)[6]).toBe(stage);
        expect((await native.inspect(map)).hash).toBe(sim.hash());
        if (stage === 11) {
          const snapshot = (await native.snapshot(map)).data;
          const restored = wasm.WasmSim.restore(snapshot);
          try { expect(restored.hash()).toBe(sim.hash()); } finally { restored.free(); }
          await native.remove(map);
          await native.restore(map, sim.snapshot());
        }
      }
    } finally {
      sim.free();
      await native.remove(map);
    }
  });

  it.each([8, 9])("suit Lise après la pluie, décision %i", async phase => {
    const sim = wasm.WasmSim.new_scaled(4n, 128, 128, 4, 1);
    const map = "miroir";
    try {
      sim.step(7600);
      sim.apply_encoded(wasm.WasmSim.encode_beacon(0, 2, 0, false));
      sim.step(398);
      sim.apply_encoded(wasm.WasmSim.encode_beacon(2, 3, 1, false));
      sim.step(1029);
      const row = sim.beacon(true);
      expect(row[6]).toBe(1);
      expect(row[10]).toBe(0);
      expect(row.length).toBeGreaterThan(12);
      await native.restore(map, sim.snapshot());
      const choice = wasm.WasmSim.encode_beacon(phase, row[12], row[13], false);
      for (const n of [1, 1000, 1000, 1000, 1000, 1000]) {
        if (n === 1) sim.apply_encoded(choice);
        await native.step(map, sim.tick(), Array.from({ length: n }, () => n === 1 ? [choice] : []));
        sim.step(n);
        expect((await native.inspect(map)).hash).toBe(sim.hash());
      }
      expect(sim.beacon(false)[6]).toBe(phase - 2);
      expect(sim.story_notes().join(" ")).toContain("la lampe sous la pluie");
    } finally {
      sim.free();
      await native.remove(map);
    }
  });

  it("prépare la lanterne avant le premier orage naturel", async () => {
    const sim = wasm.WasmSim.new_scaled(4n, 128, 128, 4, 1);
    const map = "pluie";
    try {
      sim.step(7600);
      expect(sim.weather()).toBe(1);
      expect(sim.beacon(true).slice(0, 4)).toEqual(Uint32Array.of(0, 57, 72, 3654));
      await native.restore(map, sim.snapshot());
      for (const [n, order] of [
        [398, wasm.WasmSim.encode_beacon(0, 2, 0, false)],
        [429, wasm.WasmSim.encode_beacon(2, 3, 1, false)],
        [1000], [1000], [827], [1],
      ] as const) {
        if (order) sim.apply_encoded(order);
        await native.step(map, sim.tick(), Array.from({ length: n }, (_, i) => i || !order ? [] : [order]));
        sim.step(n);
        expect((await native.inspect(map)).hash).toBe(sim.hash());
        expect(sim.weather()).toBe(sim.tick() < 11255 ? 1 : 2);
        if (sim.tick() >= 8427) expect(sim.beacon(false)[0]).toBe(4);
      }
    } finally {
      sim.free();
      await native.remove(map);
    }
  });

  it("retrouve les deux gardiens du col après une reprise pendant la montée", async () => {
    const browser = wasm.WasmSim.new_scaled(38n, 64, 64, 4, 1);
    const map = "balise";
    try {
      browser.step(24_401);
      await native.restore(map, browser.snapshot());
      for (const n of [300, 413, 500, 500]) {
        const row = browser.beacon(true);
        const orders = row[0] === 0
          ? [wasm.WasmSim.encode_beacon(0, 2, row[13], false), wasm.WasmSim.encode_beacon(0, 1, row[7], false)]
          : row[0] === 2 ? [wasm.WasmSim.encode_beacon(2, 1, row[7], false)] : [];
        for (const order of orders) browser.apply_encoded(order);
        await native.step(map, browser.tick(), Array.from({ length: n }, (_, i) => i ? [] : orders));
        browser.step(n);
        expect((await native.inspect(map)).hash).toBe(browser.hash());
        if (n === 300) {
          await native.remove(map);
          await native.restore(map, browser.snapshot());
        }
      }
      expect(browser.beacon(false)[0]).toBe(4);
      expect(browser.story_notes().some(t => t.includes("Louis a tenu le volet. Sophie"))).toBe(true);
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("ignore les deux ordres périmés après reconstruction au même tick", async () => {
    const initial = readFileSync(new URL("../../../crates/sim/tests/fixtures/bench-v48.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(initial);
    const map = "remplacement-plan";
    try {
      await native.restore(map, initial);
      const orders = [
        wasm.WasmSim.encode_cancel_build(16, 21, 16, 21),
        // Le bois rendu au sol autorise uniquement un plancher à ce tick.
        wasm.WasmSim.encode_build(2, 0, 16, 21, 16, 21),
        wasm.WasmSim.encode_secure_build(240, 3, 0, 0, true),
        wasm.WasmSim.encode_secure_build(240, 3, 16, 20, false),
      ];
      for (const order of orders) browser.apply_encoded(order);
      await native.step(map, browser.tick(), [orders]);
      browser.step(1);
      expect((await native.inspect(map)).hash).toBe(browser.hash());
      const plans = new Int32Array(memory.buffer, browser.blueprints_ptr(), browser.blueprints_len());
      expect(plans.some((id, i) => i % 8 === 0 && id !== 240 && plans[i+3] === 16 && plans[i+4] === 21)).toBe(true);
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it.each(["poste", "annuler", "témoin"])("dernière issue, ordre double %s", async action => {
    const initial = readFileSync(new URL("../../../crates/sim/tests/fixtures/bench-v48.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(initial);
    const map = "issue";
    try {
      await native.restore(map, initial);
      expect(Array.from(browser.passage_risks())).toEqual([1, 240, 16, 21, 3, 1]);
      const order = wasm.WasmSim.encode_secure_build(240, 3, 16, 20, action === "annuler");
      for (const n of [15, 406]) {
        const frames: Uint8Array[][] = Array.from({ length: n }, () => []);
        if (action !== "témoin" && n === 15) frames[0] = [order, order];
        for (const bytes of frames[0]) browser.apply_encoded(bytes);
        await native.step(map, browser.tick(), frames);
        browser.step(n);
        expect((await native.inspect(map)).hash).toBe(browser.hash());
        if (n === 15) {
          await native.remove(map);
          await native.restore(map, browser.snapshot());
        }
      }
      expect(Array.from(browser.passage_risks())).toHaveLength(1);
      const ptr = browser.pawns_ptr();
      const pawns = new Int32Array(memory.buffer, ptr, browser.pawns_len());
      expect(pawns[24]).toBe(3);
      expect((pawns[25] >> 8) === 15).toBe(action === "témoin");
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("désert : du double ordre de minage au repas, reprise en cours de travail", async () => {
    const initial = readFileSync(new URL("../../../crates/sim/tests/fixtures/desert-access-v48.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(initial);
    const map = "sortie";
    try {
      await native.restore(map, initial);
      const [, x, y] = browser.meal_plan(3);
      const mine = wasm.WasmSim.encode_designate(2, x, y, x, y);
      for (const [n, status] of [[600, 11], [322, 1], [197, 4], [409, 6]]) {
        const frames: Uint8Array[][] = Array.from({ length: n }, () => []);
        if (n === 600) frames[0] = [mine, mine];
        for (const order of frames[0]) browser.apply_encoded(order);
        await native.step(map, browser.tick(), frames);
        browser.step(n);
        expect((await native.inspect(map)).hash).toBe(browser.hash());
        const plan = browser.meal_plan(3);
        expect(plan[0]).toBe(status);
        if (status === 4) expect(plan[3]).toBe(205);
        if (status === 11) {
          expect(plan[8]).toBe(2);
          await native.remove(map);
          await native.restore(map, browser.snapshot());
        }
      }
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("retrouve le même repas après le percement et la reprise du chantier", async () => {
    const initial = readFileSync(new URL("../../../crates/sim/tests/fixtures/access-v48.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(initial);
    const map = "passage";
    try {
      await native.restore(map, initial);
      expect(Array.from(browser.food_access(6))).toEqual([7, 3, 19, 16, 6, 150000, 0xffffffff, 6, 0]);
      for (const n of [100, 800]) {
        const frames: Uint8Array[][] = Array.from({ length: n }, () => []);
        if (n === 100) frames[0] = [wasm.WasmSim.encode_designate(2, 16, 16, 16, 16)];
        for (const order of frames[0]) browser.apply_encoded(order);
        await native.step(map, browser.tick(), frames);
        browser.step(n);
        expect((await native.inspect(map)).hash).toBe(browser.hash());
        if (n === 100) {
          await native.remove(map);
          await native.restore(map, browser.snapshot());
        }
      }
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it.each([false, true])("reprend le repas porté, annulation %s", async cancel => {
    const initial = readFileSync(new URL("../../../crates/sim/tests/fixtures/meal-4.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(initial);
    const map = "apport";
    try {
      await native.restore(map, initial);
      for (const n of [125, 200]) {
        const row = browser.meal_plan(2);
        const k = 12 + 2 * row[11];
        const frames: Uint8Array[][] = Array.from({ length: n }, () => []);
        if (n === 125) frames[0] = [wasm.WasmSim.encode_bring_meal(row[1], 2, row[3], row[4], row[k + 1], row[k + 2])];
        else if (cancel) frames[0] = [wasm.WasmSim.encode_portion(row[1], 2, row[3], row[4], true)];
        for (const order of frames[0]) browser.apply_encoded(order);
        await native.step(map, browser.tick(), frames);
        browser.step(n);
        expect((await native.inspect(map)).hash).toBe(browser.hash());
        if (n === 125) {
          expect(browser.portion_offer(2)[0]).toBe(13);
          await native.remove(map);
          await native.restore(map, browser.snapshot());
        }
      }
      expect(browser.story_notes().filter(t => t.includes("se souvient"))).toHaveLength(cancel ? 0 : 2);
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it.each([false, true])("recharge la portion de Gabriel, annulation %s", async cancel => {
    const initial = readFileSync(new URL("../../../crates/sim/tests/fixtures/relief-25.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(initial);
    const map = "portion";
    try {
      browser.hunt(90, true);
      browser.step(36196 - 31200);
      await native.restore(map, browser.snapshot());
      for (const n of [100, 300]) {
        const [, serial, pawn, item, job] = browser.portion_offer(1);
        const frames: Uint8Array[][] = Array.from({ length: n }, () => []);
        if (n === 100 || cancel) {
          const cmd = wasm.WasmSim.encode_portion(serial, pawn, item, job, n === 300);
          frames[0] = [cmd, cmd];
          for (const order of frames[0]) browser.apply_encoded(order);
        }
        await native.step(map, browser.tick(), frames);
        browser.step(n);
        expect((await native.inspect(map)).hash).toBe(browser.hash());
        if (n === 100) {
          expect(browser.portion_offer(1)[0]).toBe(2);
          await native.remove(map);
          await native.restore(map, browser.snapshot());
        }
      }
      const notes = browser.story_notes().join(" ");
      expect(notes.includes("a mangé sa portion")).toBe(!cancel);
      expect(notes.includes("retrait annulé")).toBe(cancel);
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it.each([false, true])("reprend le transport de la dépouille, annulation %s", async cancel => {
    const bytes = readFileSync(new URL("../../../crates/sim/tests/fixtures/butcher-2.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(bytes);
    const map = "butcher";
    try {
      await native.restore(map, bytes);
      for (let i = 0; i < 4; i++) {
        const frames: Uint8Array[][] = Array.from({ length: 600 }, () => []);
        if (i === 0 || (i === 2 && cancel)) {
          const [, serial, item, pawn, x, y, job] = browser.butcher_offer();
          const cmd = wasm.WasmSim.encode_assign_butcher(serial, item, pawn, x, y, job, i === 2);
          frames[0] = [cmd, cmd];
          for (const order of frames[0]) browser.apply_encoded(order);
        }
        await native.step(map, browser.tick(), frames);
        browser.step(600);
        expect((await native.inspect(map)).hash).toBe(browser.hash());
        if (i === 1) {
          expect(browser.butcher_offer()[7]).toBe(1);
          await native.remove(map);
          await native.restore(map, browser.snapshot());
        }
      }
      const notes = browser.story_notes().join(" ");
      expect(notes.includes("a dépecé la prise · +12 viande, +3 cuir")).toBe(!cancel);
      expect(notes.includes("mission annulée")).toBe(cancel);
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it.each([false, true])("arbitre deux ordres de relève sur une sauvegarde v11 (acceptation en premier %s)", async accept => {
    const bytes = readFileSync(new URL("../../../crates/sim/tests/fixtures/relief-25.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(bytes);
    const map = "relief";
    try {
      await native.restore(map, bytes);
      const [pawn, animal, , helper, job] = browser.relief_offer();
      const orders = [accept, !accept].map(choice => wasm.WasmSim.encode_relieve(pawn, helper, animal, job, choice));
      for (const order of orders) browser.apply_encoded(order);
      for (let i = 0; i < 68; i++) {
        const frames: Uint8Array[][] = Array.from({ length: 600 }, () => []);
        if (i === 0) frames[0] = orders;
        await native.step(map, browser.tick(), frames);
        browser.step(frames.length);
        if (i === 0) expect(browser.story_notes().includes("Lucas part chasser pour Gabriel.")).toBe(accept);
        if (i === 0 || i === 19 || i === 67) expect((await native.inspect(map)).hash).toBe(browser.hash());
      }
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("déplace le lieu au même tick et reprend les trajets", async () => {
    const map = "lieu";
    const browser = new wasm.WasmSim(42n, 64, 64);
    try {
      await native.restore(map, browser.snapshot());
      const tiles = Array.from({ length: 64 }, (_, x) => x).filter(x => browser.can_gather(x, 32));
      const frames: Uint8Array[][] = Array.from({ length: 500 }, () => []);
      frames[0] = tiles.slice(0, 2).map(x => wasm.WasmSim.encode_gathering(true, x, 32));
      for (const commands of frames) {
        for (const bytes of commands) browser.apply_encoded(bytes);
        browser.step(1);
      }
      await native.step(map, 0, frames);
      expect(browser.gathering()[0]).toBe(tiles[1]);
      expect((await native.inspect(map)).hash).toBe(browser.hash());
      await native.remove(map);
      await native.restore(map, browser.snapshot());
      browser.step(300);
      await native.step(map, 500, Array.from({ length: 300 }, () => []));
      expect((await native.inspect(map)).hash).toBe(browser.hash());
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("reprend la v8 et débite une seule réparation pour deux ordres concurrents", async () => {
    const map = "bow";
    const bytes = readFileSync(new URL("../../../crates/sim/tests/fixtures/bow-v8.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(bytes);
    try {
      await native.restore(map, bytes);
      expect(browser.story()[9]).toContain("6 → 0");
      const tick = browser.tick();
      const orders = [0, 1].map(c => wasm.WasmSim.encode_choose_story(1, c));
      for (const order of orders) browser.apply_encoded(order);
      browser.step(1);
      await native.step(map, tick, [orders]);
      expect(browser.stored_totals()[0]).toBe(0);
      expect(browser.story()[6]).toContain("+1 arc");
      expect(browser.story_notes()).toContain("−6 bois du stock");
      expect((await native.inspect(map)).hash).toBe(browser.hash());
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  for (const [biome, dayScale] of [[1, 1], [2, 30], [4, 30], [6, 1]] as const) {
    it(`biome ${biome}, échelle ${dayScale}`, async () => {
      const map = `parity-${biome}-${dayScale}`;
      const browser = wasm.WasmSim.new_scaled(17n, 32, 32, biome, dayScale);
      try {
        const initial = await native.create(map, { seed: 17, width: 32, height: 32, biome, dayScale });
        expect(initial.hash).toBe(browser.hash());
        const frames: Uint8Array[][] = Array.from({ length: 900 }, () => []);
        frames[0] = [wasm.WasmSim.encode_set_difficulty(2), wasm.WasmSim.encode_set_calendar(12)];
        frames[2] = [wasm.WasmSim.encode_set_zone(1, 12, 12, 16, 16)];
        frames[5] = [wasm.WasmSim.encode_designate(1, 0, 0, 31, 31)];
        frames[300] = [wasm.WasmSim.encode_trigger_raid()];
        for (const commands of frames) {
          for (const bytes of commands) browser.apply_encoded(bytes);
          browser.step(1);
        }
        expect(await native.step(map, 0, frames)).toBe(Number(browser.tick()));
        const result = await native.inspect(map);
        expect(result.hash).toBe(browser.hash());
        expect(result.raid_status).toEqual(Array.from(browser.raid_status()));

        // Natifs -> navigateur, puis navigateur -> nouvelle carte native.
        const saved = await native.snapshot(map);
        const reopened = wasm.WasmSim.restore(saved.data);
        try {
          expect(reopened.hash()).toBe(browser.hash());
          reopened.step(120);
          const restored = await native.restore(map + "-restored", reopened.snapshot());
          expect(restored.hash).toBe(reopened.hash());
          await native.step(map, saved.tick, Array.from({ length: 120 }, () => []));
          expect((await native.inspect(map)).hash).toBe(reopened.hash());
        } finally { reopened.free(); }
      } finally {
        browser.free();
        await native.remove(map);
        await native.remove(map + "-restored");
      }
    });
  }

  it("retrouve le duo après reprise en plein récit sur carte rapide", async () => {
    const map = "deferred-bond";
    const bytes = readFileSync(new URL("../../../crates/sim/tests/fixtures/before-quarrel.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(bytes);
    try {
      expect(browser.snapshot()).toEqual(new Uint8Array(bytes));
      browser.step(120);
      expect(browser.story()[1]).toBe("Les dents du peigne");
      await native.restore(map, browser.snapshot());
      const resumed = wasm.WasmSim.restore((await native.snapshot(map)).data);
      try {
        const tick = browser.tick();
        await native.step(map, tick, Array.from({ length: 1141 }, () => []));
        browser.step(1141);
        resumed.step(1141);
        expect(browser.story()[2]).toContain("Marie et Eva");
        expect(resumed.story()).toEqual(browser.story());
        expect((await native.inspect(map)).hash).toBe(browser.hash());
      } finally {
        resumed.free();
      }
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it.each([0, 1])("reprend la dispute en cours et conserve le choix %i", async (choice) => {
    const map = "bond-" + choice;
    const browser = wasm.WasmSim.new_scaled(7n, 64, 64, 4, 30);
    try {
      browser.step(47_204);
      expect(browser.story()[1]).toBe("Les mots de trop");
      await native.restore(map, browser.snapshot());
      const orders = [choice, 1 - choice].map(c => wasm.WasmSim.encode_choose_story(3, c));
      for (const order of orders) browser.apply_encoded(order);
      browser.step(1);
      await native.step(map, 47_204, [orders]);
      const resumed = wasm.WasmSim.restore((await native.snapshot(map)).data);
      try {
        expect(resumed.story_notes()).toEqual(browser.story_notes());
        resumed.step(600);
        await native.step(map, 47_205, Array.from({ length: 600 }, () => []));
        expect(resumed.story_notes().join(" ")).toContain(choice ? "s’évitent" : "billet");
        expect((await native.inspect(map)).hash).toBe(resumed.hash());
      } finally {
        resumed.free();
      }
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it("retrouve le tirage pondéré après la rigole et un aller-retour natif", async () => {
    const map = "variete";
    const bytes = readFileSync(new URL("../../../crates/sim/tests/fixtures/carnet-v47.bin", import.meta.url));
    const sim = wasm.WasmSim.restore(bytes);
    try {
      expect(Buffer.from(sim.snapshot()).equals(bytes)).toBe(true);
      sim.apply_encoded(wasm.WasmSim.encode_choose_story(7, 0));
      sim.step(71_253 - sim.tick());
      expect(sim.story()).toEqual([]);
      await native.restore(map, sim.snapshot());
      await native.step(map, sim.tick(), [[]]);
      sim.step(1);
      const data = (await native.snapshot(map)).data;
      expect(Buffer.from(data).equals(sim.snapshot())).toBe(true);
      const copy = wasm.WasmSim.restore(data);
      try {
        expect(copy.story().slice(0, 2)).toEqual(["8", "La tente sans mât"]);
        expect(copy.hash()).toBe(sim.hash());
      } finally { copy.free(); }
    } finally { sim.free(); await native.remove(map); }
  });

  it.each([0, 1])("exploite une seule fois la cache, choix %i", async choice => {
    const map = "cache-" + choice;
    const sim = wasm.WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/cache-v48.bin", import.meta.url)));
    try {
      await native.restore(map, sim.snapshot());
      expect(sim.story()[1]).toBe("La cache sous la dalle");
      expect((await native.inspect(map)).hash).toBe(sim.hash());
      const commands = [choice, 1 - choice].map(c => wasm.WasmSim.encode_choose_story(Number(sim.story()[0]), c));
      commands.forEach(c => sim.apply_encoded(c));
      sim.step(1);
      await native.step(map, 59_822, [commands]);
      const copy = wasm.WasmSim.restore((await native.snapshot(map)).data);
      try {
        expect(copy.story()).toEqual(sim.story());
        copy.step(1200);
        sim.step(1200);
        await native.step(map, 59_823, Array.from({ length: 1200 }, () => []));
        expect(copy.story_notes().filter(t => t.includes(choice ? "15 pierres au sol" : "2 baies au sol"))).toHaveLength(1);
        expect(copy.hash()).toBe(sim.hash());
        expect(Buffer.from((await native.snapshot(map)).data).equals(sim.snapshot())).toBe(true);
      } finally { copy.free(); }
    } finally { sim.free(); await native.remove(map); }
  });

  it.each([false, true])("retrouve le repère de pierre puis le dallage dans les deux moteurs, report %s", async deferred => {
    const map = "pierre";
    const sim = wasm.WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/pierre-v50.bin", import.meta.url)));
    try {
      await native.restore(map, sim.snapshot());
      const serial = Number(sim.story()[0]);
      const advance = async (command: Uint8Array, count: number) => {
        const tick = sim.tick();
        sim.apply_encoded(command);
        sim.step(count);
        await native.step(map, tick, Array.from({ length: count }, (_, i) => i ? [] : [command]));
        const copy = wasm.WasmSim.restore((await native.snapshot(map)).data);
        try {
          expect(copy.story()).toEqual(sim.story());
          expect(copy.deferred_paving()).toEqual(sim.deferred_paving());
          expect(copy.hash()).toBe(sim.hash());
          expect(Buffer.from(copy.snapshot()).equals(sim.snapshot())).toBe(true);
        } finally { copy.free(); }
      };
      expect(sim.story().slice(17)).toEqual(["21", "27", "mine"]);
      if (deferred) await advance(wasm.WasmSim.encode_choose_story(serial, 3), 1);
      await advance(wasm.WasmSim.encode_designate(2, 21, 27, 21, 27), 600);
      expect((deferred ? sim.deferred_paving() : sim.story()).slice(17)).toEqual(["21", "27", "stockpile"]);
      await advance(wasm.WasmSim.encode_set_zone(1, 21, 27, 21, 27), 60);
      await advance(wasm.WasmSim.encode_choose_story(serial, deferred ? 4 : 1), 1200);
      expect(sim.story_notes().filter(t => t.includes("Dallage incombustible"))).toHaveLength(1);
    } finally { sim.free(); await native.remove(map); }
  });

  it.each([0, 1])("refait une seule fois le seuil, choix %i", async choice => {
    const map = "seuil-" + choice;
    const sim = wasm.WasmSim.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/seuil-v50.bin", import.meta.url)));
    try {
      await native.restore(map, sim.snapshot());
      expect(sim.story()[1]).toBe("Les pieds au sec");
      expect((await native.inspect(map)).hash).toBe(sim.hash());
      const commands = [choice, 1 - choice].map(c => wasm.WasmSim.encode_choose_story(Number(sim.story()[0]), c));
      commands.forEach(c => sim.apply_encoded(c));
      sim.step(1);
      await native.step(map, 102_147, [commands]);
      const copy = wasm.WasmSim.restore((await native.snapshot(map)).data);
      try {
        expect(copy.story()).toEqual(sim.story());
        copy.step(1200);
        sim.step(1200);
        await native.step(map, 102_148, Array.from({ length: 1200 }, () => []));
        expect(copy.story_notes().filter(t => t.includes(choice ? "Dallage incombustible" : "Plancher combustible"))).toHaveLength(1);
        expect(copy.hash()).toBe(sim.hash());
        expect(Buffer.from((await native.snapshot(map)).data).equals(sim.snapshot())).toBe(true);
      } finally { copy.free(); }
    } finally { sim.free(); await native.remove(map); }
  });

  it.each([0, 1])("tire le coffre et conserve son dépôt unique, choix %i", async choice => {
    const map = "coffre-" + choice;
    const sim = wasm.WasmSim.new_scaled(15n, 64, 64, 4, 1);
    try {
      sim.set_zone(1, 24, 24, 40, 40);
      sim.designate(3, 0, 0, 63, 63);
      sim.step(13_200);
      await native.restore(map, sim.snapshot());
      sim.step(1);
      await native.step(map, 13_200, [[]]);
      expect(sim.story()[1]).toBe("Le coffre à double fond");
      expect((await native.inspect(map)).hash).toBe(sim.hash());
      const commands = [choice, 1 - choice].map(c => wasm.WasmSim.encode_choose_story(1, c));
      commands.forEach(c => sim.apply_encoded(c));
      sim.step(1);
      await native.step(map, 13_201, [commands]);
      const copy = wasm.WasmSim.restore((await native.snapshot(map)).data);
      try {
        expect(copy.story()).toEqual(sim.story());
        copy.step(1200);
        sim.step(1200);
        await native.step(map, 13_202, Array.from({ length: 1200 }, () => []));
        expect(copy.story_notes().filter(t => t.includes("Dépôt en"))).toHaveLength(1);
        expect(copy.hash()).toBe(sim.hash());
        expect(Buffer.from((await native.snapshot(map)).data).equals(sim.snapshot())).toBe(true);
      } finally { copy.free(); }
    } finally { sim.free(); await native.remove(map); }
  });

  it("arbitre deux choix de récit puis livre une seule fois après reprise", async () => {
    const map = "story";
    const browser = wasm.WasmSim.new_scaled(1n, 64, 64, 6, 1);
    try {
      browser.step(13_201);
      expect(browser.story()[0]).toBe("1");
      expect((await native.restore(map, browser.snapshot())).hash).toBe(browser.hash());
      const orders = [1, 0].map((c) => wasm.WasmSim.encode_choose_story(1, c));
      for (const order of orders) browser.apply_encoded(order);
      browser.step(1);
      await native.step(map, 13_201, [orders]);
      const resumed = wasm.WasmSim.restore((await native.snapshot(map)).data);
      try {
        expect(resumed.story()[6]).toBe(browser.story()[4]);
        resumed.step(1200);
        browser.step(1200);
        await native.step(map, 13_202, Array.from({ length: 1200 }, () => []));
        expect(resumed.story()).toEqual([]);
        expect(resumed.hash()).toBe(browser.hash());
        expect((await native.inspect(map)).hash).toBe(browser.hash());
      } finally { resumed.free(); }
    } finally {
      browser.free();
      await native.remove(map);
    }
  });

  it.each([[5, 0], [5, 1], [8, 0], [8, 1], [42, 0], [42, 1]])(
    "conserve les apprentissages et le rappel en natif et WASM, graine %i choix %i",
    async (seed, choice) => {
      const map = "memory-" + seed + "-" + choice;
      const milo = seed === 42;
      const browser = wasm.WasmSim.new_scaled(BigInt(seed), 64, 64, milo ? 6 : 4, milo ? 4 : 1);
      try {
        browser.step(milo ? 28_801 : 13_201);
        const serial = Number(browser.story()[0]);
        const order = wasm.WasmSim.encode_choose_story(serial, choice);
        await native.restore(map, browser.snapshot());
        const tick = browser.tick();
        browser.apply_encoded(order);
        browser.step(1);
        await native.step(map, tick, [[order]]);
        const resumed = wasm.WasmSim.restore((await native.snapshot(map)).data);
        try {
          expect(resumed.story_notes()).toEqual(browser.story_notes());
          expect(resumed.story_notes().join(" ")).toContain("250 XP");
          for (let i = 0; i < 50 && Number(resumed.story()[0] ?? 0) <= serial; i++) {
            await native.step(map, resumed.tick(), Array.from({ length: 1000 }, () => []));
            resumed.step(1000);
            browser.step(1000);
          }
          expect(Number(resumed.story()[0])).toBe(serial + 1);
          expect(resumed.story_notes().join(" ")).toContain("Aujourd’hui");
          expect(resumed.hash()).toBe(browser.hash());
          expect((await native.inspect(map)).hash).toBe(browser.hash());
        } finally { resumed.free(); }
      } finally {
        browser.free();
        await native.remove(map);
      }
    },
  );

  for (const action of [0, 1]) {
    it(`reprend le voyageur pendant les secours, choix ${action}`, async () => {
      const map = "traveler-" + action;
      const browser = wasm.WasmSim.new_scaled(42n, 64, 64, 6, 1);
      try {
        browser.step(19_801);
        const state = browser.traveler();
        expect(state[0]).toBe(0);
        const orders = [
          action === 0 ? wasm.WasmSim.encode_host_traveler(state[10], state[7], state[8])
            : wasm.WasmSim.encode_aid_traveler(action, state[10]),
          wasm.WasmSim.encode_aid_traveler(1 - action, state[14]),
          wasm.WasmSim.encode_aid_traveler(2, state[14]),
        ];
        expect((await native.restore(map, browser.snapshot())).hash).toBe(browser.hash());
        for (const bytes of orders) browser.apply_encoded(bytes);
        browser.step(120);
        await native.step(map, 19_801, [orders, ...Array.from({ length: 119 }, () => [])]);
        const resumed = wasm.WasmSim.restore((await native.snapshot(map)).data);
        try {
          expect(resumed.hash()).toBe(browser.hash());
          resumed.step(5_000);
          await native.step(map, 19_921, Array.from({ length: 5_000 }, () => []));
          expect((await native.inspect(map)).hash).toBe(resumed.hash());
          expect(resumed.traveler()[0]).toBe(4 + action);
        } finally { resumed.free(); }
      } finally {
        browser.free();
        await native.remove(map);
      }
    });
  }

  it("reprend une colonie construite de trente jours avec dix habitants", async () => {
    const fixture = readFileSync(new URL("../../../docs/benchmarks/2026-09-19/mature-seed1.bin", import.meta.url));
    const browser = wasm.WasmSim.restore(fixture);
    try {
      const start = await native.restore("mature", fixture);
      expect(start.colonists).toBe(10);
      expect(start.tick).toBe(12_960_000);
      expect(start.hash).toBe(browser.hash());
      browser.step(3_600);
      await native.step("mature", start.tick, Array.from({ length: 3_600 }, () => []));
      expect((await native.inspect("mature")).hash).toBe(browser.hash());
      const snapshot = await native.snapshot("mature");
      const reloaded = wasm.WasmSim.restore(snapshot.data);
      try { expect(reloaded.hash()).toBe(browser.hash()); }
      finally { reloaded.free(); }
    } finally { browser.free(); await native.remove("mature"); }
  });

  it("reprend une défense après l'arrêt complet du processus", async () => {
    const fixture = readFileSync(new URL("../../../crates/sim/tests/fixtures/raid-hold.bin", import.meta.url));
    const first = await NativeSimProcess.start();
    let snapshot: Awaited<ReturnType<NativeSimProcess["snapshot"]>>;
    try {
      const start = await first.restore("raid", fixture);
      await first.step("raid", start.tick, Array.from({ length: 60 }, () => []));
      snapshot = await first.snapshot("raid");
    } finally { await first.close(); }
    const next = await NativeSimProcess.start();
    const browser = wasm.WasmSim.restore(snapshot!.data);
    try {
      const restored = await next.restore("raid", snapshot!.data);
      const frames = Array.from({ length: 300 }, () => []);
      await next.step("raid", restored.tick, frames);
      browser.step(300);
      expect((await next.inspect("raid")).hash).toBe(browser.hash());
    } finally { browser.free(); await next.close(); }
  });
});
