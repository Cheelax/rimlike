/** Un nom ne cache pas la tête d'un colon : à 390 px, celui de Mathis en couvrait deux dès l'ouverture d'une partie. */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { overlaps, type Rect } from "../src/framing";
import { PAWN_FLAGS } from "../src/render/Renderer";
import { FACTION } from "../src/render/terrain";
import { hudRects, noticeRects } from "../src/ui/compact";
import { type Being, open, read } from "./scene";

const box = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
/** Interfaces relevées sur les captures : 390 × 844 sans puis avec « Premiers pas », et bureau. */
const PHONE = [box(8, 8, 374, 94), box(8, 107, 374, 43), box(8, 160, 374, 50), box(10, 714, 143, 47), box(304, 704, 78, 58), box(8, 778, 374, 58)];
const GUIDE = [...PHONE, box(8, 221, 299, 265)];
const DESK = [box(16, 12, 804, 68), box(16, 88, 663, 34), box(16, 138, 474, 51), box(1216, 572, 208, 232), box(20, 756, 416, 48), box(285, 828, 870, 58), box(1345, 20, 72, 72)];
type Tiles = readonly (readonly [x: number, z: number])[];
type Scene = ReturnType<typeof open>;
const colonists = (at: Tiles): Being[] => at.map(([x, z], i) => ({ id: i + 1, faction: FACTION.Colony, x, z }));
const phone = (hud: readonly Rect[] = PHONE) => open(390, 844, hud);
const look = (scene: Scene, x: number, z: number) => { scene.renderer.setView({ x, z, zoom: 3, turns: 0 }); scene.camera.updateMatrixWorld(); return scene; };
/** Témoin : les noms ignorent les personnages, comme avant. */
const blind = (scene: Scene) => {
  Object.assign(scene.renderer, { personAt: () => ({ id: -1, body: box(0, 0, 0, 0), face: box(0, 0, 0, 0), colonist: false }) });
  return scene;
};
/** Un colon cerné par huit autres. */
const RING: Tiles = [[60, 60], [59, 59], [61, 59], [59, 60], [61, 60], [59, 61], [61, 61], [60, 59], [60, 61]];

describe("ouverture d'une partie, places des colons et vue relevées", () => {
  const SEEDS = {
    2: { at: [[58.5, 58.5], [57.5, 57.5], [58.5, 57.5]], view: [60.1, 54.89], covered: [1], names: 2 },
    5: { at: [[72.5, 71.5], [73.5, 71.5], [71.5, 72.5]], view: [72.5, 66.47], covered: [1, 2], names: 3 },
  } as const;

  it.each([2, 5] as const)("390 × 844, graine %i : aucune tête cachée, autant de noms", (seed) => {
    const { at, view: [x, z], covered, names } = SEEDS[seed];
    const before = look(blind(phone(GUIDE)), x, z), after = look(phone(GUIDE), x, z);
    before.show(...colonists(at));
    expect(read(before).hidden).toEqual(covered);
    after.show(...colonists(at));
    expect(read(after).hidden).toEqual([]);
    expect(read(after).names.size).toBe(names);
  });

  it("sans « Premiers pas » et au bureau : les trois noms, aucune tête cachée", () => {
    for (const { at, view: [x, z] } of Object.values(SEEDS)) for (const scene of [phone(), open(1440, 900, DESK)]) {
      look(scene, x, z).show(...colonists(at));
      expect(read(scene).hidden).toEqual([]);
      expect(read(scene).names.size).toBe(3);
    }
  });
});

describe("dernier recours", () => {
  it("un colon cerné perd son nom, que son portrait donne déjà", () => {
    const scene = phone();
    scene.show(...colonists(RING));
    expect(read(scene).hidden).toEqual([]);
    expect(read(scene).names.has(1)).toBe(false);
    expect(read(scene).names.size).toBeGreaterThanOrEqual(4);
  });

  it("le pillard observé et l'apprenti d'une leçon gardent le leur, même cernés", () => {
    const raid = phone(), lesson = phone(), [first, ...others] = colonists(RING);
    raid.renderer.observed = 1;
    raid.show({ ...first, faction: FACTION.Raider }, ...others);
    expect(read(raid).names.has(1)).toBe(true);
    const body = read(raid).faces[0].box;
    expect(read(raid).notes.some((note) => note.id !== 1 && overlaps(note.box, body))).toBe(false);
    Object.assign(lesson.renderer, { lesson: [2, 1, 99] });
    lesson.show(first, ...others);
    expect(read(lesson).names.has(1)).toBe(true);
  });

  it("la tête d'un colon couché est protégée là où elle est dessinée", () => {
    for (const flags of [PAWN_FLAGS.SLEEPING, PAWN_FLAGS.DOWNED]) for (let dx = -3; dx <= 3; dx += 0.5) for (let dz = -2; dz <= 2; dz += 0.5) {
      if (!dx && !dz) continue;
      const scene = open();
      scene.show({ id: 1, faction: FACTION.Colony, flags }, { id: 2, faction: FACTION.Colony, x: 60 + dx, z: 60 + dz });
      expect(read(scene).hidden, `${flags} : ${dx}, ${dz}`).toEqual([]);
    }
  });
});

describe("pas de clignotement", () => {
  /** Six colons au travail, six qui vont et viennent entre eux à trois cases par seconde. */
  const crowd = (seconds: number): Being[] => Array.from({ length: 12 }, (_, i) => {
    const way = (seconds * 3 + i * 1.7) % 18;
    return { id: i + 1, faction: FACTION.Colony, ...i % 2 ? { x: 56 + i % 4 * 2.5, z: 56 + Math.floor(i / 4) * 3 } : { x: 55 + 9 - Math.abs(way - 9), z: 55 + i * 0.7 } };
  });

  it.each([["390 × 844", () => phone(), 70, 5.5], ["1440 × 900", () => open(1440, 900, DESK), 45, 11.5]] as const)("%s, cinq secondes de marche à douze", (_, start, moves, least) => {
    const scene = start(), last = new Map<number, string>(), lost = new Map<number, number>();
    let changes = 0, shown = 0;
    for (let image = 0; image < 300; image++) {
      scene.show(...crowd(image / 60));
      const { hidden, names } = read(scene);
      expect(hidden, `image ${image}`).toEqual([]);
      shown += names.size;
      for (let id = 1; id <= 12; id++) {
        const side = names.get(id) ?? "", before = last.get(id) ?? side;
        if (side !== before) changes++;
        if (before && !side) lost.set(id, image);
        // Un nom masqué ne revient pas aussitôt.
        if (!before && side && lost.has(id)) expect(image - lost.get(id)!).toBeGreaterThanOrEqual(35);
        last.set(id, side);
      }
    }
    expect(changes).toBeLessThanOrEqual(moves);
    expect(shown / 300).toBeGreaterThan(least);
  });

  it("la place d'un nom reste quand la vue glisse, et un voisin lointain ne la prend pas", () => {
    const scene = open(), sides = new Set<string | undefined>();
    for (let x = 54; x <= 66; x += 0.25) {
      look(scene, x, 60).show({ id: 2, faction: FACTION.Colony });
      sides.add(read(scene).names.get(2));
    }
    expect(sides.size).toBe(1);
    // Il arrive avec un numéro plus petit, donc avant lui dans le tampon.
    scene.show({ id: 1, faction: FACTION.Colony, z: 60.8 }, { id: 2, faction: FACTION.Colony });
    expect(read(scene).names.get(2)).toBe([...sides][0]);
  });
});

describe("message « Partie chargée »", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("les étiquettes l'évitent, le cadrage du pillard observé l'ignore", () => {
    const notice = box(107, 552, 176, 42);
    vi.stubGlobal("window", { innerWidth: 390, matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("getComputedStyle", () => ({ visibility: "visible" }));
    vi.stubGlobal("document", { querySelector: () => null, querySelectorAll: (selector: string) => selector.includes(".notice") ? [{ getBoundingClientRect: () => notice }] : [] });
    expect(noticeRects()).toEqual([notice]);
    expect(hudRects()).toEqual([]);
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    expect(app).toContain("const taken = [...hud, ...noticeRects()];\n      renderer.blocked = [...taken, ...noteRect];");
    expect(app).toContain("noteTop(x, v, width, height, taken)");

    // Sur la graine 5, il coupait les noms de Louis et de Lisa.
    const scene = look(phone([...GUIDE, notice]), 72.5, 66.47);
    scene.show(...colonists([[72.5, 71.5], [73.5, 71.5], [71.5, 72.5]]));
    expect(read(scene).notes.some((note) => overlaps(note.box, notice))).toBe(false);
    expect(read(scene).hidden).toEqual([]);
  });
});
