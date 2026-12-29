/** Un nom ne cache pas la tête d'un colon : à 390 px, celui de Mathis en couvrait deux dès l'ouverture d'une partie. */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cross, drawnBox, over, overlaps, placeTips, type Rect, type TipSpots } from "../src/framing";
import { NOTE_WIDTH, noteFoot, type Side } from "../src/render/annotations";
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
const look = (scene: Scene, x: number, z: number, zoom = 3, turns = 0) => { scene.renderer.setView({ x, z, zoom, turns }); scene.camera.updateMatrixWorld(); return scene; };
/** Témoin : les noms remis aux places relevées sur une capture, dans l'ordre des numéros. */
const as = (scene: Scene, height: number, sides: readonly (Side | null)[]) => {
  const gap = 0.21 * 3 * height / 48;
  sides.forEach((side, i) => {
    const view = scene.views.get(i + 1)!;
    view.side = side ?? undefined;
    view.nameSprite.visible = side !== null;
    if (side) view.nameSprite.center.set(side.startsWith("left") ? 1 + gap / NOTE_WIDTH : -gap / NOTE_WIDTH, noteFoot(side));
  });
  return read(scene);
};
/** Aucune tête cachée ni rayée, aucun trait coupé : chaque nom se lit sur son porteur. */
const clear = (scene: Scene, where = "") => {
  const { hidden, struck, tangled } = read(scene);
  expect({ hidden, struck, tangled }, where).toEqual({ hidden: [], struck: [], tangled: [] });
};
/** Un colon cerné par huit autres. */
const RING: Tiles = [[60, 60], [59, 59], [61, 59], [59, 60], [61, 60], [59, 61], [61, 61], [60, 59], [60, 61]];

describe("ouverture d'une partie, places des colons et vue relevées", () => {
  const SEEDS = {
    2: { at: [[58.5, 58.5], [57.5, 57.5], [58.5, 57.5]], view: [60.1, 54.89], old: ["rightBelow", "rightBelow", null], covered: [1], names: 2 },
    5: { at: [[72.5, 71.5], [73.5, 71.5], [71.5, 72.5]], view: [72.5, 66.47], old: ["right", "left", "right"], covered: [1, 2], names: 3 },
  } as const;

  it.each([2, 5] as const)("390 × 844, graine %i : aucune tête cachée, autant de noms", (seed) => {
    const { at, view: [x, z], old, covered, names } = SEEDS[seed];
    const before = look(phone(GUIDE), x, z), after = look(phone(GUIDE), x, z);
    before.show(...colonists(at));
    expect(as(before, 844, old).hidden).toEqual(covered);
    after.show(...colonists(at));
    clear(after);
    expect(read(after).names.size).toBe(names);
  });

  it("sans « Premiers pas » et au bureau : les trois noms, aucune tête cachée", () => {
    for (const { at, view: [x, z] } of Object.values(SEEDS)) for (const scene of [phone(), open(1440, 900, DESK)]) {
      look(scene, x, z).show(...colonists(at));
      clear(scene);
      expect(read(scene).names.size).toBe(3);
    }
  });
});

describe("chaque nom se lit sur son porteur", () => {
  const LOUIS_LISA: Tiles = [[72.5, 71.5], [73.5, 71.5], [71.5, 72.5]];
  /** Vue d'une partie chargée : le premier colon est au milieu exact de l'écran. */
  const loaded = (scene: Scene) => look(scene, 72.5, 215.5 / 3);

  it("la lecture voit le croisement relevé après « Charger », graine 5 au bureau", () => {
    const scene = loaded(open(1440, 900, DESK));
    scene.show(...colonists(LOUIS_LISA));
    expect(as(scene, 900, ["right", "left", "left"]).tangled).toEqual(["1×2"]);
  });

  it.each([["1440 × 900", () => open(1440, 900, DESK)], ["390 × 844", () => phone()]] as const)("%s, après « Charger » : trois noms, quelle que soit la partie d'avant", (_, start) => {
    const fresh = loaded(start());
    fresh.show(...colonists(LOUIS_LISA));
    const places = [...read(fresh).names];
    expect(places.length).toBe(3);
    // Les trois colons d'avant, partout autour : leurs numéros resservent.
    for (let i = 0; i < 81; i++) {
      const scene = loaded(start());
      scene.show(...colonists([[70.5 + i % 3, 70.5], [73.5 - Math.floor(i / 3) % 3, 71.5], [71.5 + Math.floor(i / 9) % 3, 72.5 + Math.floor(i / 27)]]));
      const inherited = i % 2 === 0;
      if (!inherited) scene.renderer.resetMeals(); // comme `App.tsx` à la première image d'une partie chargée
      scene.show(...colonists(LOUIS_LISA));
      clear(scene, `partie d'avant ${i}`);
      if (!inherited) expect([...read(scene).names]).toEqual(places);
    }
  });

  it("zooms 1 et 1,6 en venant du zoom 3, aux quatre orientations", () => {
    for (const start of [() => phone(), () => open(1440, 900, DESK)]) for (const turns of [0, 1, 2, 3]) {
      const scene = start();
      for (const zoom of [3, 1.6, 1, 1.6, 3]) for (let image = 0; image < 40; image++) {
        look(scene, 64.5, 63.5, zoom, turns).show(...colonists([[64.5, 63.5], [64.5, 62.5], [65.5, 62.5]]));
        clear(scene, `${turns} quarts de tour, zoom ${zoom}`);
        // Une seconde chance vient après 0,6 s : personne ne reste sans nom, carte dégagée.
        if (zoom < 3 && image === 39) expect(read(scene).names.size, `${turns} quarts de tour, zoom ${zoom}`).toBe(3);
      }
    }
  });
});

describe("« Premier chantier à deux » à 390 × 844, page ouverte", () => {
  /** Louis, Sarah et Marie, l'interface et la vue relevés sur la capture : Marie propose la leçon à Sarah. */
  const TEAM: Tiles = [[20.5, 18.8671875], [20.8515625, 19.8515625], [19.5, 20.5]];
  const PAGE = [box(8, 8, 374, 94), box(8, 107, 374, 43), box(12, 155, 370, 395), box(10, 733, 60, 29), box(75, 733, 73, 29), box(303, 704, 78, 58), box(8, 778, 374, 58)];
  const lesson = (hud: readonly Rect[], phase: number) => {
    const scene = look(phone(hud), 20.168, 13.86);
    Object.assign(scene.renderer, { lesson: [phase, 3, 2] });
    scene.show(...colonists(TEAM));
    return scene;
  };

  it("aucun nom ne couvre une tête, de l'invitation à la fin de la leçon", () => {
    for (const phase of [0, 1, 2, 3]) {
      const scene = lesson(PAGE, phase);
      // Sur la capture, le nom de Sarah est à la même place, et celui de Marie, à 208, 616, couvrait deux têtes.
      expect(read(scene).notes.find(({ id }) => id === 2)!.box.x).toBeCloseTo(79, 0);
      expect(read(scene).faces.filter(({ box: face }) => overlaps(face, box(208, 616, 104, 40))).map(({ id }) => id)).toEqual([1, 2]);
      clear(scene, `phase ${phase}`);
      expect([...read(scene).names.keys()]).toEqual([1, 2]);
    }
  });

  it("page repliée, la vue suit la carte libre : Marie et Sarah ont leur nom", () => {
    const scene = lesson(PHONE, 1);
    look(scene, 20.168, 19).show(...colonists(TEAM));
    clear(scene);
    expect(read(scene).names.has(2) && read(scene).names.has(3)).toBe(true);
  });
});

describe("dernier recours", () => {
  it("un colon cerné perd son nom, que son portrait donne déjà", () => {
    const scene = phone();
    scene.show(...colonists(RING));
    clear(scene);
    expect(read(scene).names.has(1)).toBe(false);
    expect(read(scene).names.size).toBeGreaterThanOrEqual(2);
  });

  it("le pillard observé garde le sien, même cerné", () => {
    const raid = phone(), [first, ...others] = colonists(RING);
    raid.renderer.observed = 1;
    raid.show({ ...first, faction: FACTION.Raider }, ...others);
    expect(read(raid).names.has(1)).toBe(true);
    const body = read(raid).faces[0].box;
    expect(read(raid).notes.some((note) => note.id !== 1 && overlaps(note.box, body))).toBe(false);
  });

  it("un colon en leçon se place avant les autres, mais jamais sur une tête", () => {
    const cornered = phone();
    Object.assign(cornered.renderer, { lesson: [2, 1, 99] });
    cornered.show(...colonists(RING));
    clear(cornered);
    expect(read(cornered).names.has(1)).toBe(false);
    for (const pupil of [3, 8]) {
      const before = phone(), after = phone();
      before.show(...colonists(RING));
      expect(read(before).names.has(pupil)).toBe(false);
      Object.assign(after.renderer, { lesson: [2, 99, pupil] });
      after.show(...colonists(RING));
      clear(after);
      expect(read(after).names.has(pupil), `apprenti ${pupil}`).toBe(true);
    }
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

  /** L'un des deux travaille, l'autre marche. */
  const teaching = () => {
    const scene = phone();
    Object.assign(scene.renderer, { lesson: [2, 1, 2] });
    return scene;
  };

  it.each([["390 × 844", () => phone(), 65, 5], ["390 × 844, leçon en cours", teaching, 70, 4.5], ["1440 × 900", () => open(1440, 900, DESK), 65, 11]] as const)("%s, cinq secondes de marche à douze", (_, start, moves, least) => {
    const scene = start(), last = new Map<number, string>(), lost = new Map<number, number>();
    let changes = 0, shown = 0;
    for (let image = 0; image < 300; image++) {
      scene.show(...crowd(image / 60));
      const { names } = read(scene);
      clear(scene, `image ${image}`);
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

describe("grande colonie au bureau", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("aucun nom sous la barre de défilement des portraits, tous restent affichés", () => {
    const bar = box(16, 135, 1224, 71), cards = Array.from({ length: 13 }, (_, i) => box(17 + 123 * i, 138, 116, 51));
    const others = DESK.filter((r) => r.y !== 138), twelve = colonists([57, 60, 63].flatMap((z) => [55, 58, 61, 64].map((x) => [x, z] as const)));
    const under = (hud: readonly Rect[], z: number) => {
      const scene = look(open(1440, 900, [...others, ...hud]), 60, z);
      scene.show(...twelve);
      clear(scene, String(z));
      return [read(scene).notes.filter((n) => overlaps(n.box, bar)).length, read(scene).names.size];
    };
    // Avant : chaque portrait comptait, jamais la barre qui apparaît dessous. Quatre noms y étaient coupés.
    expect(under(cards, 60.5)).toEqual([4, 12]);
    vi.stubGlobal("window", { innerWidth: 1440, matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("getComputedStyle", () => ({ visibility: "visible" }));
    const find = (s: string) => s.split(", ").flatMap((name) => name === ".colonist-bar" ? [bar] : name === ".colonist-bar > *" ? cards : []);
    vi.stubGlobal("document", { querySelector: () => ({ scrollWidth: 1600, clientWidth: 1224 }), querySelectorAll: (s: string) => find(s).map((r) => ({ getBoundingClientRect: () => r })) });
    expect(under(hudRects(), 60.5)).toEqual([0, 12]);
    for (let z = 59; z <= 66; z += 0.25) expect(under(hudRects(), z)[0], String(z)).toBe(0);
  });
});

describe("retrouvailles", () => {
  const screens = { debout: [390, 844, PHONE], bureau: [1440, 900, DESK], couché: [844, 390, [box(8, 8, 828, 50), box(492, 62, 344, 270), box(8, 336, 828, 48)]], étroit: [667, 390, [box(8, 8, 651, 50), box(330, 62, 329, 270), box(8, 336, 651, 48)]] } as const;
  /** Les étiquettes « ✦ Victor » et « ✦ Zoe », posées comme par `Markers` pendant que le rendu place les noms. */
  const meet = ({ renderer, width, height }: Scene) => {
    let last: TipSpots | null = null, now = 0;
    return () => {
      const tile = renderer.tilePx;
      const tips = [1, 2].map((id, i) => { const [u, v] = renderer.pawnPoint(id)!; return { u, v, width: [81, 67][i], height: 33, shown: drawnBox(u, v - 0.4 * tile, tile, [0, 0]) }; });
      last = placeTips(tips, 54, width, height, renderer.blocked, last, now += 16);
      return last.spots.filter((spot) => spot !== null);
    };
  };
  const covered = (scene: Scene, tips: ReturnType<ReturnType<typeof meet>>) => read(scene).notes.filter(({ box: note, line }) => {
    const mark = [line[0][0], line[0][1], line[100][0], line[100][1]] as const;
    return tips.some((tip) => overlaps(tip.box, note) || over(mark, tip.box) || over(tip.line, note) || cross(mark, tip.line));
  }).length;

  it("aucune étiquette ne couvre un nom ni son trait, en marche comme aux bords, et les noms reviennent après", () => {
    for (const [name, [width, height, hud]] of Object.entries(screens)) {
      let before = 0, after = 0, seen = 0, unnamed = 0;
      for (const zoom of [1.65, 3]) for (const turns of [0, 1, 2, 3]) {
        const scene = open(width, height, hud), tips = meet(scene);
        for (let step = 0; step < 60; step++) {
          // Le duo passe par le milieu et les quatre bords, Victor finit de le rejoindre, un troisième colon est à deux cases.
          const turn = step / 60 * 2 * Math.PI, left = Math.max(0, 1 - step / 30) * 4, far = zoom > 2 ? 0.5 : 1;
          look(scene, 60 + 9 * far * Math.cos(turn), 60 + 14 * far * Math.sin(turn), zoom, turns);
          const all = colonists([[59 - left, 59 - left / 2], [60, 60], [62, 60]]);
          scene.renderer.tips = () => [];
          scene.show(...all);
          // Témoin : les noms placés sans les étiquettes, comme avant.
          let placed = tips();
          before += covered(scene, placed);
          scene.renderer.tips = () => (placed = tips());
          scene.show(...all);
          after += covered(scene, placed);
          // Victor et Zoe, sur la carte libre, se reconnaissent à leur nom ou à leur étiquette.
          for (const id of [1, 2]) {
            const [u, v] = scene.renderer.pawnPoint(id)!;
            if (u < 0 || v < 0 || u > width || v > height || scene.renderer.blocked.some((r) => overlaps(r, box(u, v, 0, 0)))) continue;
            seen++;
            if (!read(scene).names.has(id) && !placed.some(({ at }) => Math.hypot(at[0] - u, at[1] - v) < 1)) unnamed++;
          }
        }
      }
      expect(before, name).toBeGreaterThan(10);
      expect(after, name).toBe(0);
      // La vue bouge ici d'une case par image, bien plus vite qu'en jeu.
      expect(unnamed / seen, name).toBeLessThan(0.06);
    }
    const scene = look(open(...screens.bureau), 60, 60), all = colonists([[59, 59], [60, 60], [62, 60]]);
    scene.show(...all);
    const free = read(scene).names.size;
    scene.renderer.tips = meet(scene);
    scene.show(...all);
    scene.renderer.tips = () => [];
    for (let i = 0; i < 40; i++) scene.show(...all);
    expect(read(scene).names.size).toBe(free);
  });

  it("l'étiquette suit le colon là où il est dessiné, entre deux cases", () => {
    const scene = look(open(...screens.debout), 60, 60);
    expect(scene.renderer.pawnPoint(1)).toBeUndefined();
    const at = (x: number) => { scene.show(...colonists([[x, 60]])); return scene.renderer.pawnPoint(1)!; };
    const [from, half, to] = [at(60), at(60.5), at(61)];
    expect(half[0]).toBeCloseTo((from[0] + to[0]) / 2, 6);
    expect(to[0] - from[0]).toBeCloseTo(scene.renderer.tilePx, 6);
    // Même point que celui de la case, une fois arrivé.
    expect(to).toEqual(scene.renderer.starPoint(60, 59.5).map((v) => expect.closeTo(v, 6)));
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
