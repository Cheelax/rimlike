import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CAMERA_ELEVATION, colonyGroups, overlaps, type Rect, START_ZOOM } from "../src/framing";
import { Opening } from "../src/opening";
import { PAWN_STRIDE, Renderer } from "../src/render/Renderer";

type Tiles = readonly (readonly [x: number, z: number])[];
type Screen = { readonly hud: readonly Rect[]; readonly toast?: Rect; readonly panel?: "reading" | "open"; readonly guide?: boolean };
const box = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const START: Tiles = [[20, 21], [19, 20], [21, 20]];

/** Interfaces relevées sur les captures. Une fiche remplace « Premiers pas » et la minicarte. */
const bars = [box(8, 8, 374, 94), box(8, 107, 374, 43), box(8, 160, 374, 50), box(10, 733, 60, 29), box(8, 778, 374, 58)];
const GUIDE: Screen = { hud: [...bars, box(8, 221, 299, 265), box(304, 704, 78, 58)], toast: box(107, 552, 176, 42), guide: true };
const FICHE: Screen = { hud: [...bars, box(8, 221, 374, 351)], panel: "open" };
/** La même avant la réponse de ses lectures : plus courte, sans « Lieu de rassemblement ». Et avec le rappel d'aide d'un profil neuf. */
const SHORT: Screen = { hud: [...bars, box(8, 221, 374, 229)], panel: "reading" };
const AIDE = GUIDE.toast;
/** À deux : pas de « Premiers pas », le centre est libre. */
const COOP: Screen = { hud: [...bars, box(304, 704, 78, 58)] };
const low = [box(8, 8, 524, 94), box(8, 107, 524, 43), box(8, 435, 524, 58)];
const LOW_GUIDE: Screen = { hud: [...low, box(8, 160, 524, 50), box(8, 221, 299, 58), box(10, 372, 436, 47), box(454, 361, 78, 58)], guide: true };
const LOW_FICHE: Screen = { hud: [...low, box(8, 170, 524, 249)], panel: "open" };
const LOW_SHORT: Screen = { hud: [...low, box(8, 170, 524, 229)], panel: "reading" };
const DESK: Screen = { hud: [box(16, 12, 804, 68), box(16, 88, 663, 34), box(16, 138, 474, 51), box(16, 205, 300, 224), box(1216, 572, 208, 232), box(20, 756, 416, 48), box(285, 828, 870, 58), box(1345, 20, 72, 72)], guide: true };

function game(width = 390, height = 844, tiles: Tiles = START, back = false) {
  const target = new THREE.Vector3(), camera = { zoom: START_ZOOM, updateProjectionMatrix: () => {} };
  let moves = 0;
  const view = Object.assign(Object.create(Renderer.prototype), {
    camera, viewportWidth: width, viewportHeight: height, targetAzimuth: 0, controls: { target, minZoom: 0.4, maxZoom: 8 }, clearBand: () => null, applyCameraOrbit: () => { moves++; },
  }) as Renderer;
  let now = 1000, at = tiles;
  const groups = () => colonyGroups(Int32Array.from(at.flatMap(([x, z], id) => {
    const row = Array<number>(PAWN_STRIDE).fill(0);
    [row[0], row[1], row[2]] = [id, x * 256, z * 256];
    return row;
  })), new Int32Array());
  const opening = new Opening(view), finger = (id: number, x: number, y: number) => ({ pointerId: id, pointerType: "touch", clientX: x, clientY: y });
  return {
    opening, camera, target, view,
    moves: () => moves,
    walk: (to: Tiles) => { at = to; },
    down: (id = 1, x = 200, y = 560) => opening.press(finger(id, x, y)),
    slide: (id: number, x: number, y: number) => opening.slide(finger(id, x, y)),
    up: (id = 1) => opening.lift(finger(id, 0, 0)),
    /** Première image : comme `App.tsx`, le milieu des colons au centre de l'écran, puis le cadrage de départ. */
    first() {
      const mean = (i: 0 | 1) => at.reduce((sum, t) => sum + t[i], 0) / at.length;
      view.frameOn(mean(0), mean(1), START_ZOOM);
      moves = 0;
      opening.start(groups()[0], back);
    },
    /** Lectures du HUD, une toutes les 100 ms, dans les conditions de `guideRects`. */
    wait(ms: number, { hud, toast, panel, guide = false }: Screen) {
      const small = width <= 760;
      for (const end = now + ms; now < end; now += 100)
        opening.tick(now, panel ?? null, (always) => always || small && (guide || panel) ? { during: toast ? [toast, ...hud] : hud, after: hud } : null, groups);
    },
    /** Colons entiers à l'écran, hors de l'interface. */
    seen({ hud }: Screen) {
      const px = camera.zoom * height / 48;
      return at.filter(([x, z]) => {
        const feet = height / 2 + (z - target.z) * px * Math.sin(CAMERA_ELEVATION);
        const drawn = box(width / 2 + (x - target.x) * px - 0.39 * px, feet - 0.78 * px, 0.78 * px, 0.86 * px);
        return drawn.x >= 0 && drawn.y >= 0 && drawn.x + drawn.width <= width && drawn.y + drawn.height <= height && !hud.some((b) => overlaps(b, drawn));
      }).length;
    },
  };
}

describe("appui pendant le chargement", () => {
  it("sans geste, puis avec un appui avant, pendant ou juste après la première image : les trois colons", () => {
    const plain = game();
    plain.first();
    expect(plain.seen(GUIDE)).toBeLessThan(3); // sans cadrage, « Premiers pas » les couvre
    plain.wait(1600, GUIDE);
    expect(plain.seen(GUIDE)).toBe(3);
    const taps: Record<string, (g: ReturnType<typeof game>) => void> = {
      avant: (g) => { g.down(); g.up(); g.first(); },
      "encore posé": (g) => { g.down(); g.first(); g.wait(200, GUIDE); g.up(); },
      "entre l'image et le cadrage": (g) => { g.first(); g.down(); g.wait(100, GUIDE); g.up(); },
      "double appui": (g) => { g.down(); g.up(); g.first(); g.down(); g.up(); },
      "repris par le système": (g) => { g.first(); g.down(); g.up(); },
      "doigt qui tremble": (g) => { g.first(); g.down(); g.slide(1, 206, 566); g.target.x -= 0.12; g.up(); },
    };
    for (const [name, tap] of Object.entries(taps)) {
      const g = game();
      tap(g);
      expect(g.moves(), name).toBe(0); // jamais de saut sous le doigt
      g.wait(1600, GUIDE);
      expect(g.seen(GUIDE), name).toBe(3);
      expect(g.target.x, name).toBeCloseTo(plain.target.x);
      expect(g.target.z, name).toBeCloseTo(plain.target.z);
    }
  });

  it("la fiche ouverte par l'appui ne cache pas les colons, sa fermeture non plus", () => {
    for (const [name, screen] of [["solo", GUIDE], ["invité", COOP]] as const) for (const open of [600, 20_000]) {
      const g = game();
      g.first(); g.down(); g.up();
      g.wait(500, screen); // la fiche suit la lecture du HUD
      g.wait(open, FICHE);
      expect(g.seen(FICHE), name + ", fiche ouverte").toBe(3);
      g.down(2, 346, 261); g.up(2); // la croix
      g.wait(300, screen);
      expect(g.seen(screen), name + ", fiche fermée").toBe(3);
      // Ensuite la vue est au joueur, quoi que fasse l'interface.
      g.wait(2000, screen);
      const moves = g.moves();
      g.wait(1000, { hud: [box(0, 0, 390, 844)], guide: true });
      expect(g.moves(), name).toBe(moves);
    }
  });

  it("fiche en deux hauteurs, avec ou sans le rappel d'aide : un mouvement au plus, jamais de retour", () => {
    // Le nombre de lectures à la hauteur provisoire ne change rien : 100 ms, 450 ms, ou un Worker très lent.
    for (const reading of [0, 100, 500, 5000]) for (const toast of [undefined, AIDE]) for (const tiles of [START, [[20, 21], [19, 20], [20, 20]], [[20, 20], [21, 20], [19, 20]]] as Tiles[]) {
      for (const [name, screen] of [["solo", { ...GUIDE, toast }], ["invité", { ...COOP, toast }]] as const) {
        const g = game(390, 844, tiles), label = `${name}, ${reading} ms, ${toast ? "avec" : "sans"} rappel`;
        g.first(); g.down(); g.up();
        g.wait(400, screen);
        const framed = g.moves();
        g.wait(reading, { ...SHORT, toast });
        expect(g.moves(), label + ", hauteur provisoire").toBe(framed);
        g.wait(1000, { ...FICHE, toast });
        expect(g.moves() - framed, label).toBeLessThanOrEqual(1);
        expect(g.seen(FICHE), label).toBe(3);
        // Le rappel s'en va, un autre message passe : rien ne bouge plus.
        const { x, z } = g.target;
        g.wait(300, FICHE); g.wait(300, { ...FICHE, toast: box(8, 155, 374, 600) });
        expect([g.target.x, g.target.z], label).toEqual([x, z]);
      }
    }
  });

  it("le rappel d'aide frôlé par le premier cadrage ne le fait pas refaire", () => {
    const g = game();
    g.first();
    g.wait(300, GUIDE);
    expect(g.moves()).toBe(1);
    // Fiche plus courte que « Premiers pas » : les colons y sont déjà visibles.
    g.wait(400, { ...SHORT, panel: "open", toast: AIDE }); g.wait(400, { ...FICHE, toast: AIDE });
    expect(g.moves()).toBe(1);
    expect(g.seen(FICHE)).toBe(3);
  });

  it("540 × 501 : sans place sous la fiche, la vue attend qu'elle se ferme, même si un seul colon y tenait", () => {
    for (const short of [0, 500]) {
      const g = game(540, 501);
      g.first(); g.down(); g.up();
      g.wait(400, LOW_GUIDE);
      const framed = g.moves();
      g.wait(short, LOW_SHORT); g.wait(5000, LOW_FICHE);
      // Une fiche courte et complète n'y change rien : tous les colons, ou l'attente.
      g.wait(500, { ...LOW_SHORT, panel: "open" });
      expect(g.moves()).toBe(framed);
      g.wait(200, LOW_GUIDE);
      expect(g.seen(LOW_GUIDE)).toBe(3);
    }
    // Fiche venue avant tout cadrage : sa fermeture le donne.
    const g = game(540, 501);
    g.first(); g.down(); g.up();
    g.wait(500, LOW_SHORT); g.wait(5000, LOW_FICHE);
    expect(g.moves()).toBe(0);
    g.wait(200, LOW_GUIDE);
    expect(g.seen(LOW_GUIDE)).toBe(3);
  });

  it("dans l'application : la fiche dit dans la page si ses lectures manquent, et se complète dès qu'elles ont répondu", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    expect(app).toContain('aria-label="Inspection" aria-busy={stats.inspecting}>');
    expect(app).toContain("const panel = document.querySelector('.panel[aria-busy=\"true\"]') ? \"reading\" : document.querySelector(\".has-panel\") ? \"open\" : null;");
    // Aucune lecture de la fiche n'échappe à l'attente, refus compris.
    const block = app.slice(app.indexOf("const reads: Promise<void>[] = [];"), app.indexOf("if (fiche.inspecting) void Promise.all(reads)"));
    expect(block.match(/bridge\.rpc\(/g)).toHaveLength(5);
    expect(block.match(/reads\.push\(bridge\.rpc\(.*\.catch\(ignore\)\);/g)).toHaveLength(5);
    // Fiche fermée ou autre case entre-temps : rien n'est réaffiché.
    expect(app).toContain("inspected === null || targetKey(inspected) !== key || inspectRead === key) return;");
  });
});

describe("la vue est au joueur dès qu'il la déplace", () => {
  it("glisser commencé avant ou après la première image, pincement, minicarte, boussole, molette et flèches", () => {
    const gestures: Record<string, (g: ReturnType<typeof game>) => void> = {
      "glissé avant, gardé posé": (g) => { g.down(); g.slide(1, 200, 500); g.first(); g.wait(300, GUIDE); g.up(); },
      "posé avant, glissé après": (g) => { g.down(); g.first(); g.wait(200, GUIDE); g.slide(1, 200, 500); g.up(); },
      "glissé puis ramené": (g) => { g.first(); g.down(); g.slide(1, 200, 500); g.slide(1, 200, 560); g.up(); },
      pincement: (g) => { g.first(); g.down(1); g.down(2, 100, 600); g.up(1); g.up(2); },
      "pincement commencé avant, un doigt levé": (g) => { g.down(1); g.down(2, 100, 600); g.up(1); g.first(); g.up(2); },
      "minicarte ou portrait": (g) => { g.first(); g.target.x += 5; },
      zoom: (g) => { g.first(); g.camera.zoom = 2.5; },
      boussole: (g) => { g.first(); g.view.rotate(1); },
      "molette ou flèche": (g) => { g.first(); g.opening.end(); },
    };
    for (const [name, gesture] of Object.entries(gestures)) {
      const g = game();
      gesture(g);
      const { x, z } = g.target;
      g.wait(2000, GUIDE); g.wait(2000, FICHE); g.wait(1000, GUIDE);
      expect(g.moves(), name).toBe(0);
      expect([g.target.x, g.target.z], name).toEqual([x, z]);
    }
  });

  it("deux doigts levés avant la première image ne retiennent rien", () => {
    const g = game();
    g.down(1); g.down(2, 100, 600); g.up(1); g.up(2);
    g.first();
    g.wait(300, GUIDE);
    expect(g.seen(GUIDE)).toBe(3);
  });

  it("dans l'application : la molette et les flèches y mettent fin, pas un appui ni une autre touche", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    const body = /const unwatch = \(e: [^)]*\) => \{([^]*?)\n    \};/.exec(app)![1];
    const ends = (e: object) => {
      const state = { watched: {} as object | null, ended: false, opening: { end() { state.ended = true; } } };
      new Function("state", "e", `with (state) {${body}\n}`)(state, e);
      expect(state.watched).toBeNull(); // le pillard à cadrer cède à tout geste, comme avant
      return state.ended;
    };
    expect([{ type: "wheel" }, { type: "keydown", key: "ArrowLeft" }].map(ends)).toEqual([true, true]);
    expect([{ type: "pointerdown" }, { type: "keydown", key: " " }, { type: "keydown", key: "Enter" }].map(ends)).toEqual([false, false, false]);
    expect(app).toContain('[["pointerdown", press], ["pointermove", slide], ["pointerup", lift], ["pointercancel", lift]] as const');
    expect(app).toContain('if (!document.querySelector(".overlay")) opening.press(e);');
    expect(app).toMatch(/freshSim = true;\n        opening\.end\(\);/);
  });
});

describe("partie interrompue reprise", () => {
  /** Colons dispersés après quelques heures de jeu, au bord de la vue de départ ou bien au-delà. */
  const walked: Tiles = [[55, 58], [66, 63], [61, 70]];

  it("sans vue gardée : toute la colonie dans la carte libre, sur petit et grand écran", () => {
    for (const [width, height, screen] of [[390, 844, GUIDE], [1440, 900, DESK]] as const) {
      const g = game(width, height, walked, true);
      g.first();
      expect(g.seen(screen), `${width}, avant`).toBeLessThan(3);
      g.wait(1600, screen);
      expect(g.seen(screen), `${width}`).toBe(3);
      expect(g.camera.zoom).toBeGreaterThanOrEqual(1);
    }
  });

  it("trop dispersée pour l'écran : le groupe le plus serré, jamais une carte vide", () => {
    const g = game(390, 844, [[10, 10], [12, 11], [120, 100]], true);
    g.first();
    g.wait(1600, GUIDE);
    expect(g.seen(GUIDE)).toBe(2);
  });

  it("un geste garde la main, et sans survivant la vue ne bouge pas", () => {
    const g = game(1440, 900, walked, true);
    g.first(); g.down(); g.slide(1, 300, 300); g.up();
    g.wait(2000, DESK);
    expect(g.moves()).toBe(0);
    const empty = game(1440, 900, walked, true);
    empty.first();
    empty.walk([]);
    empty.wait(2000, DESK);
    expect(empty.moves()).toBe(0);
  });

  it("la vue du joueur revient telle quelle, dès la première image", () => {
    const { view, target, camera } = game();
    const kept = { x: 67.25, z: 40.5, zoom: 2.4, turns: -1 };
    view.setView(kept);
    expect(view.view()).toEqual(kept);
    expect([target.x, target.z, camera.zoom]).toEqual([67.25, 40.5, 2.4]);
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    // Rien ne la recadre une fois la copie lue ; sans elle, la colonie est cadrée.
    expect(app).toMatch(/if \(resuming\?\.view\) \{\n[^\n]*\n            renderer\.setView\(resuming\.view\);\n            framedOnColony = true;/);
    expect(app).toMatch(/else if \(!rescued\.view\) \{\n          framedOnColony = false;\n          scattered = true;/);
    expect(app).toContain("if (!resuming && (scattered || f.tick < 60)) opening.start(");
  });

  it("la vue part avec la copie, et une dernière fois au départ du joueur", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    expect(app).toContain("view: renderer.view(),");
    expect(app).toContain("const hidden = () => { if (document.hidden) keepLeaving(); };");
    expect(app).toMatch(/if \(!unsaved\(\)\) return;\n        keepLeaving\(\);\n        e\.preventDefault\(\);/);
    // Une autre partie chargée ne laisse pas sa vue dans la copie de la précédente.
    expect(app).toContain('if (!rescued) rescueData = "";');
  });
});
