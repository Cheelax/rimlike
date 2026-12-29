import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { overlaps, type Placed, type Rect, START_ZOOM } from "../src/framing";
import { NOTE_HEIGHT, NOTE_WIDTH, placeNote } from "../src/render/annotations";
import { Renderer } from "../src/render/Renderer";

it("évite les bords et déplace les étiquettes qui se chevauchent", () => {
  const used: Placed[] = [];
  const place = () => placeNote(320, 300, 800, 600, used);
  expect(Array.from({ length: 7 }, place)).toEqual(["left", "right", "leftBelow", "rightBelow", "leftBeside", "rightBeside", null]);
  expect(placeNote(17, 211, 800, 600, [])).toBe("right");
  expect(placeNote(740, 211, 800, 600, [])).toBe("left");
  expect(placeNote(320, 90, 800, 600, [])).toBe("leftBelow");
  // Étiquette de l'abri, 244 × 50, sous le colon ou à sa place habituelle.
  const note = (x: number, y: number) => [{ x, y, width: 244, height: 50 }];
  expect(placeNote(320, 300, 800, 600, [], 0, note(198, 338))).toBe("left");
  expect(placeNote(320, 300, 800, 600, [], 0, note(100, 230))).toBe("right");
  expect(placeNote(320, 300, 800, 600, [], 0, note(198, 230))).toBe("leftBelow");
  expect(placeNote(320, 300, 800, 600, [], 0, [{ x: 0, y: 0, width: 800, height: 600 }])).toBeNull();
  // Bureau : message à gauche du carnet, sur la place habituelle du nom de Julie.
  expect(placeNote(846, 120, 1440, 900, [])).toBe("rightBelow");
  expect(placeNote(846, 120, 1440, 900, [], 0, [{ x: 872, y: 147, width: 178, height: 36 }])).toBe("leftBelow");
  expect(placeNote(-50, 340, 800, 600, [])).toBeNull();
});

it("un trait ne coupe ni un autre trait, ni un cartouche, ni la tête d'un colon", () => {
  const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
  const placed = (box: Rect, line: Placed["line"]) => [{ box, line }];
  const far = rect(700, 500, 106, 43);
  // Porteur en 320, 300 : à gauche, son trait va de 317, 297 à 283, 265.
  expect(placeNote(320, 300, 800, 600, placed(far, [283, 297, 317, 265]))).toBe("right");
  expect(placeNote(320, 300, 800, 600, placed(far, [250, 297, 270, 280]))).toBe("left");
  // Sur la place de gauche, le cartouche couvrirait ce trait.
  expect(placeNote(320, 300, 800, 600, placed(far, [200, 240, 220, 250]))).toBe("right");
  const face = rect(290, 270, 12, 12), crowd = { people: [{ id: 2, body: rect(0, 0, 0, 0), face, colonist: true }], own: 1 };
  expect(placeNote(320, 300, 800, 600, [], 0, [], crowd)).toBe("right");
  // Même une place déjà tenue.
  expect(placeNote(320, 300, 800, 600, [], 0, [], { ...crowd, kept: "left", hold: true })).toBeNull();
});

it("un nom cède sa place, même tenue, à une étiquette de rencontre et à son trait", () => {
  const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
  const away = rect(700, 500, 60, 33), off = [700, 533, 700, 540] as const;
  const place = (box: Rect, line: Placed["line"], kept?: "left") => placeNote(320, 300, 800, 600, [], 0, [], { people: [], own: 1, kept, hold: !!kept, tips: [{ box, line }] });
  // Porteur en 320, 300 : à gauche, cartouche de 179 à 285 en largeur, trait de 317, 297 à 283, 265.
  expect(place(away, off)).toBe("left");
  expect(place(rect(200, 200, 60, 40), off)).toBe("right");
  // Étiquette sur le trait seul, trait de l'étiquette sur le cartouche, puis deux traits qui se coupent.
  expect(place(rect(292, 270, 16, 14), off)).toBe("right");
  expect(place(away, [230, 200, 230, 330])).toBe("right");
  expect(place(away, [283, 297, 317, 270])).toBe("right");
  expect(place(rect(200, 200, 60, 40), off, "left")).toBeNull();
  expect(place(away, off, "left")).toBe("left");
});

describe("pillard observé à 390 × 844", () => {
  const box = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
  /** Relevé sur les captures, « Premiers pas » masqué puis ouvert. */
  const FREE = [box(8, 8, 374, 94), box(8, 107, 374, 43), box(8, 160, 374, 50), box(10, 714, 143, 47), box(160, 714, 59, 47), box(304, 704, 78, 58), box(8, 778, 374, 58)];
  const GUIDE = [...FREE, box(8, 221, 299, 265)];
  type Tiles = readonly (readonly [x: number, z: number])[];

  /** Raid dessiné par le vrai `syncPawns`, le premier pillard cadré : corps et étiquette de chacun, en px. Sans `observed`, les noms ignorent les corps : c'est le témoin. */
  function draw(hud: readonly Rect[], raiders: Tiles, observed: number | null, from: Tiles | null = null, alpha = 1) {
    const width = 390, height = 844, px = START_ZOOM * height / 48, target = new THREE.Vector3();
    const camera = new THREE.OrthographicCamera(-24 * width / height, 24 * width / height, 24, -24, 0.1, 2000);
    camera.zoom = START_ZOOM;
    camera.updateProjectionMatrix();
    const pawns = new Map<number, { nameSprite: THREE.Sprite }>(), part = () => new THREE.Object3D();
    const createPawn = () => ({
      group: part(), carry: part(), zz: part(), hpBack: part(), hpFill: part(), club: part(), spear: part(), bow: part(), collar: part(), pack: part(), huntMarker: part(),
      portrait: new THREE.Sprite().translateY(0.86), nameSprite: new THREE.Sprite(), nameMat: new THREE.SpriteMaterial(), bodyMat: new THREE.SpriteMaterial(), hpMat: new THREE.MeshBasicMaterial(),
      baseColor: new THREE.Color(), portraitIndex: 0, nameShown: null, hostile: true, animal: false,
    });
    const view = Object.assign(Object.create(Renderer.prototype), {
      camera, viewportWidth: width, viewportHeight: height, azimuth: 0, targetAzimuth: 0, controls: { target, update: () => {} }, clearBand: () => null, tips: () => [], blocked: hud, observed,
      names: { 1: "Grim", 2: "Cole", 3: "Talon" }, nameTexture: () => null, nameTextures: new Map(), notePoint: new THREE.Vector3(), pawns, createPawn, pawnRoot: new THREE.Group(),
      markers: new Map(), markerMaterials: {}, sun: { shadow: {} }, starData: [], lesson: [], portraits: { region: () => null }, weaponByPawn: new Map(), apparelByPawn: new Map(),
      animalByPawn: new Map(), clock: 0, ...observed === null && { personAt: () => ({ id: -1, body: box(0, 0, 0, 0), face: box(0, 0, 0, 0), colonist: false }) }, selectedIds: new Set(), selectionRings: [], workMarks: [], sites: new Set(),
    }) as Renderer;
    const buffer = (at: Tiles) => Int32Array.from(at.flatMap(([x, z], i) => [i + 1, x * 256, z * 256, 0, 0, 0, 0, 12, 0, 0, 1, 100]));
    view.focusClear(raiders[0][0], raiders[0][1], hud);
    camera.updateMatrixWorld();
    const framed = target.clone();
    view.syncPawns(buffer(raiders), from && buffer(from), alpha, 0);
    expect(target).toEqual(framed); // les noms ne déplacent jamais la vue
    const screen = (x: number, y: number, z: number) => {
      const p = new THREE.Vector3(x, y, z).project(camera);
      return [(1 + p.x) * width / 2, (1 - p.y) * height / 2] as const;
    };
    return raiders.map(([toX, toZ], i) => {
      const [x, z] = from ? [from[i][0] + (toX - from[i][0]) * alpha, from[i][1] + (toZ - from[i][1]) * alpha] : [toX, toZ];
      const [fx, fy] = screen(x, 0, z), [u, v] = screen(x, 0.6, z), sprite = pawns.get(i + 1)!.nameSprite;
      // Le cartouche n'occupe que 104 × 40 px de l'image de l'étiquette, comme `paintNote`.
      const note = box(u - sprite.center.x * NOTE_WIDTH + (sprite.center.x >= 1 ? 1 : 37), v - (1 - sprite.center.y) * NOTE_HEIGHT + (sprite.center.y === 1 ? 35 : 0), 104, 40);
      return { body: box(fx - 0.39 * px, fy - 0.78 * px, 0.78 * px, 0.86 * px), note: sprite.visible ? note : null };
    });
  }
  const covered = (drawn: ReturnType<typeof draw>) => drawn.slice(1).some(({ note }) => note !== null && overlaps(note, drawn[0].body));

  it("le nom d'un voisin caché sous « Premiers pas » ne le recouvre plus", () => {
    const raiders: Tiles = [[60, 60], [59, 59]];
    const after = draw(GUIDE, raiders, 1);
    // Les deux étiquettes relevées sur la capture : celle du voisin, à 191, 515, le recouvrait.
    expect(overlaps(box(191, 515, 104, 40), after[0].body)).toBe(true);
    expect(covered(after)).toBe(false);
    expect([Math.round(after[0].note!.x), Math.round(after[0].note!.y)]).toEqual([244, 558]); // même place, même nom
  });

  it("carte dégagée : un nom gênant change de place au lieu de disparaître", () => {
    const raiders: Tiles = [[60, 60], [58, 59], [58, 62]];
    const before = draw(FREE, raiders, null), after = draw(FREE, raiders, 1);
    expect([covered(before), covered(after)]).toEqual([true, false]);
    expect(after.every(({ note }) => note !== null)).toBe(true);
    expect(after.map(({ body }) => body)).toEqual(before.map(({ body }) => body)); // la vue n'a pas bougé
  });

  it("aucun nom sur lui, où que soit son voisin", () => {
    let hidden = 0;
    for (const hud of [FREE, GUIDE]) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      if (!dx && !dz) continue;
      const raiders: Tiles = [[60, 60], [60 + dx, 60 + dz]];
      if (covered(draw(hud, raiders, null))) hidden++;
      expect(covered(draw(hud, raiders, 1)), `${dx}, ${dz}`).toBe(false);
    }
    expect(hidden).toBeGreaterThan(0);
  });

  it("suit sa place dessinée entre deux états, et ne protège rien une fois parti", () => {
    const from: Tiles = [[60, 59], [59, 58]], to: Tiles = [[60, 60], [59, 59]];
    expect(covered(draw(GUIDE, to, 1, from, 0.5))).toBe(false);
    expect(draw(GUIDE, to, 9)).toEqual(draw(GUIDE, to, null));
  });

  it("dans l'application : le pillard de « Observer le raid », oublié au chargement d'une partie", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    expect(app).toContain("watchRaider(id) { watched = { id, frames: 2 }; renderer.observed = id; },");
    expect(app).toMatch(/freshSim = true;\n        opening\.end\(\);\n        renderer\.observed = null;/);
  });
});
