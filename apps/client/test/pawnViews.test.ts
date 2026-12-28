/**
 * Une vue de personnage est gardée par numéro. Une autre partie, chargée dans la même session, donne souvent ce numéro
 * à un autre : un pillard était dessiné en cerf, sans nom. Vrai `Renderer`, sans contexte WebGL.
 */
import { readFileSync } from "node:fs";
import type * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PAWN_FLAGS } from "../src/render/Renderer";
import { ANIMAL_FLAG, FACTION } from "../src/render/terrain";
import { animals, type Being, open, pawns } from "./scene";

/** Tout ce qui distingue une silhouette d'une autre. */
function look({ views, markers, markerMaterials }: ReturnType<typeof open>, id: number) {
  const v = views.get(id)!;
  return {
    animal: v.animal, hostile: v.hostile, portrait: v.portraitIndex, belt: v.belt !== undefined, color: v.baseColor.getHex(), parts: v.group.children.length, named: v.nameSprite.visible,
    collar: v.collar.visible, pack: v.pack.visible, hunted: v.huntMarker.visible, marker: Object.entries(markerMaterials).find(([, m]) => m === markers.get(id)!.material)![0],
  };
}

const KINDS: Record<string, Being> = {
  cerf: { id: 6, faction: FACTION.Animal, species: 0 }, lapin: { id: 6, faction: FACTION.Animal, species: 1 }, sanglier: { id: 6, faction: FACTION.Animal, species: 2 },
  "cerf de la colonie": { id: 6, faction: FACTION.Colony, species: 0 }, colon: { id: 6, faction: FACTION.Colony }, pillard: { id: 6, faction: FACTION.Raider }, marchand: { id: 6, faction: FACTION.Trader },
};

describe("personnages après le chargement d'une autre partie", () => {
  it("un pillard qui reprend le numéro d'un cerf est un pillard, avec son nom", () => {
    const stale = open();
    stale.show(KINDS.cerf);
    // Témoin : une vue jugée encore bonne est gardée, comme avant. C'est la capture : un cerf sans nom.
    stale.views.get(6)!.portraitIndex = 6;
    stale.show(KINDS.pillard);
    expect(look(stale, 6)).toMatchObject({ animal: true, hostile: false, named: false });

    const scene = open();
    scene.show(KINDS.cerf);
    scene.show(KINDS.pillard);
    expect(look(scene, 6)).toMatchObject({ animal: false, hostile: true, portrait: 6, named: true, marker: "raider" });
  });

  it("toute silhouette remplace toute autre, à chaque chargement, sans rien laisser", () => {
    for (const [from, a] of Object.entries(KINDS)) for (const [to, b] of Object.entries(KINDS)) {
      const scene = open(), fresh = [a, b].map((being) => { const neuve = open(); neuve.show(being); return look(neuve, 6); });
      for (let load = 0; load < 6; load++) {
        scene.show([a, b][load % 2]);
        expect(look(scene, 6), `${from} puis ${to}, chargement ${load + 1}`).toEqual(fresh[load % 2]);
        expect([scene.views.size, scene.markers.size, scene.root.children.length]).toEqual([1, 1, 2]);
      }
    }
  });

  it("vraies parties : chacune reprend ses personnages, aller et retour", async () => {
    const wasm = await import("../src/wasm/sim.js");
    const { memory } = wasm.initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });
    /** Partie neuve, raid ou non, sauvegardée puis relue. */
    const saved = (seed: bigint, raid: boolean) => {
      const sim = wasm.WasmSim.new_scaled(seed, 128, 128, 4, 1);
      sim.step(2);
      if (raid) { sim.trigger_raid(); sim.step(60); }
      const back = wasm.WasmSim.restore(sim.snapshot());
      const read = (at: number, length: number) => new Int32Array(memory.buffer, at, length).slice();
      const state = [read(back.pawns_ptr(), back.pawns_len()), read(back.animals_ptr(), back.animals_len())] as const;
      sim.free();
      back.free();
      return state;
    };
    const games = [saved(1n, false), saved(2n, true)], scene = open();
    const fresh = games.map((game) => { const neuve = open(); neuve.draw(...game); return new Map([...neuve.views.keys()].map((id) => [id, look(neuve, id)])); });
    // Sans ce recoupement, l'essai ne prouverait rien : les deux pillards ont le numéro d'un cerf de l'autre partie.
    const reused = [...fresh[1]].filter(([id, now]) => now.hostile && fresh[0].get(id)?.animal);
    expect(reused.length).toBeGreaterThan(0);
    for (let load = 0; load < 6; load++) {
      scene.renderer.resetMeals(); // comme `App.tsx` à la première image d'une partie chargée
      scene.draw(...games[load % 2]);
      expect(new Map([...scene.views.keys()].sort((a, b) => a - b).map((id) => [id, look(scene, id)]))).toEqual(fresh[load % 2]);
      expect(scene.root.children).toHaveLength(2 * scene.views.size);
    }
  });
});

describe("personnages d'une même partie", () => {
  it("une vue sert tant que le personnage est le même : marche, blessure, chasse, apprivoisement", () => {
    const scene = open(), deer: Being = { id: 6, faction: FACTION.Animal, species: 0 }, colonist: Being = { id: 7, faction: FACTION.Colony, x: 62 };
    scene.show(deer, colonist);
    const [first, second] = [scene.views.get(6), scene.views.get(7)];
    const from = pawns([deer, colonist]), to = pawns([{ ...deer, z: 61 }, { ...colonist, z: 61 }]);
    for (let image = 0; image <= 60; image++) scene.draw(to, animals([deer]), from, image / 60);
    scene.draw(to, animals([deer]), from, 0.5);
    expect(scene.views.get(6)!.group.position.z).toBe(60.5);
    scene.show({ ...deer, mark: ANIMAL_FLAG.Hunted }, { ...colonist, flags: PAWN_FLAGS.DOWNED });
    expect(look(scene, 6).hunted).toBe(true);
    scene.show({ ...deer, faction: FACTION.Colony }, colonist);
    expect(look(scene, 6)).toMatchObject({ animal: true, collar: true });
    expect(scene.views.get(6)).toBe(first);
    expect(scene.views.get(7)).toBe(second);
  });

  it("un remplacement garde la vue, la sélection et la position exacte", () => {
    const scene = open(), at = scene.target.clone();
    scene.renderer.setSelection([6]);
    scene.show({ ...KINDS.cerf, x: 50, z: 50 });
    scene.show({ ...KINDS.pillard, x: 61, z: 62 });
    expect(scene.target).toEqual(at);
    expect(scene.rings.map((ring) => [ring.visible, ring.position.x, ring.position.z])).toEqual([[true, 61, 62]]);
    expect([scene.views.get(6)!.group.position.x, scene.views.get(6)!.group.position.z]).toEqual([61, 62]);
    // Le clic lit ce numéro sur le corps dessiné.
    expect(scene.views.get(6)!.group.children[0].userData.pawnId).toBe(6);
  });

  it("rend ce qui est au personnage, jamais ce qu'il partage avec les autres", () => {
    for (const next of [[KINDS.cerf], []]) {
      const scene = open(), freed: string[] = [];
      scene.show({ ...KINDS.colon, flags: PAWN_FLAGS.CARRYING });
      const view = scene.views.get(6)!;
      expect(view.carry.geometry).toBe(scene.crate);
      for (const [name, item] of Object.entries({ caisse: scene.crate, catalogue: scene.common, repère: scene.markerGeometry, couleur: scene.markerMaterials.colony, corps: view.bodyMat })) {
        (item as THREE.EventDispatcher<{ dispose: object }>).addEventListener("dispose", () => { freed.push(name); });
      }
      scene.show(...next);
      expect(new Set(freed)).toEqual(new Set(["corps"]));
    }
  });

  it("tous les chargements passent par la même image", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    // Bouton « Charger », reprise d'une partie interrompue et scène de test.
    expect(app.match(/bridge\.load\(/g)).toHaveLength(3);
    expect(app).toContain('label: "Charger", hint: "Reprendre la sauvegarde locale"');
    expect(app.match(/renderer\.setAnimals\(f\.animals\);/g)).toHaveLength(1);
    expect(app.match(/renderer\.resetMeals\(\);/g)).toHaveLength(1);
  });
});
