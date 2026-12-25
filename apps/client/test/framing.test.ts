import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { bandShift, CAMERA_ELEVATION, type ClearBand, colonyCenter, freeSpot, keepInside, noteTop, overlaps, type Rect, sideShift, START_ZOOM, zoomAround } from "../src/framing";
import { FACTION } from "../src/render/terrain";
import { PAWN_STRIDE, Renderer } from "../src/render/Renderer";

function pawn(id: number, x: number, z: number, faction: number = FACTION.Colony): number[] {
  const row = Array<number>(PAWN_STRIDE).fill(0);
  row[0] = id;
  row[1] = x * 256;
  row[2] = z * 256;
  row[10] = faction;
  return row;
}

describe("cadrage de départ", () => {
  it("centre sur les colons, sans pillards, bêtes ni bétail", () => {
    const pawns = Int32Array.from([
      ...pawn(1, 60, 40), ...pawn(2, 64, 44), ...pawn(3, 62, 42),
      ...pawn(4, 0, 0, FACTION.Raider), ...pawn(5, 120, 120, FACTION.Animal),
      ...pawn(6, 100, 100), // bétail : faction colonie, mais dans le tampon `animals`
    ]);
    const animals = Int32Array.from([5, 0, 0, 6, 0, 0]);
    expect(colonyCenter(pawns, animals)).toEqual({ x: 62, z: 42 });
  });

  it("ne cadre rien sans colon", () => {
    expect(colonyCenter(Int32Array.from(pawn(4, 3, 3, FACTION.Raider)), new Int32Array())).toBeNull();
  });

  it("ouvre au-delà du seuil d'affichage des noms", () => {
    // `NAME_LABEL_MIN_ZOOM` de `Renderer.ts` : les noms doivent être lisibles d'emblée.
    expect(START_ZOOM).toBeGreaterThanOrEqual(1.6);
  });
});

describe("étiquette de carte", () => {
  it("reste entière à l’écran tant que sa cible y est", () => {
    const half = 122;
    expect(keepInside(195, half, 390)).toBe(195);
    for (const x of [0, 60, 95, 330, 390]) {
      const u = keepInside(x, half, 390);
      expect(u - half).toBeGreaterThanOrEqual(8);
      expect(u + half).toBeLessThanOrEqual(390 - 8);
    }
  });

  it("passe au-dessus de sa cible devant un message, s’efface sans place", () => {
    const top = (blocked: Parameters<typeof noteTop>[4]) => noteTop(73, 408, 244, 50, blocked);
    const toast = { x: 10, y: 470, width: 340, height: 60 };
    expect(top([])).toBe(446);
    expect(top([{ ...toast, y: 496 }])).toBe(446); // bord à bord
    expect(top([toast])).toBe(320);
    expect(top([toast, { x: 8, y: 155, width: 374, height: 240 }])).toBeNull();
    expect(top([{ ...toast, x: 317 }])).toBe(446); // minicarte à côté
  });

  it("ne passe pas sous les commandes du bureau", () => {
    const dock = { x: 285, y: 828, width: 870, height: 58 };
    expect(noteTop(802, 775, 244, 50, [dock])).toBe(687);
  });

  it("sort avec sa cible, sans saut au bord", () => {
    expect(keepInside(-1, 122, 390)).toBeCloseTo(keepInside(0, 122, 390) - 1);
    expect(keepInside(391, 122, 390)).toBeCloseTo(keepInside(390, 122, 390) + 1);
    expect(keepInside(-400, 122, 390) + 122).toBeLessThan(0);
  });
});

describe("cadrage sous un feuillet", () => {
  it("place la cible au milieu de la bande libre", () => {
    const pxPerTile = 28;
    for (const [height, band] of [[844, [301, 704]], [667, [301, 527]], [844, [556, 704]]] as const) {
      // Viser plus haut fait descendre la cible d'autant, à l'inclinaison de la caméra près.
      const y = height / 2 + bandShift(band, height, pxPerTile) * pxPerTile * Math.sin(CAMERA_ELEVATION);
      expect(y).toBeCloseTo((band[0] + band[1]) / 2);
    }
  });

  it("place la cible au milieu de la carte laissée à gauche, téléphone couché", () => {
    const pxPerTile = 28;
    for (const [width, right] of [[844, 476], [667, 352]] as const) {
      expect(width / 2 - sideShift([104, 283, right], width, pxPerTile) * pxPerTile).toBeCloseTo(right / 2);
    }
  });

  it("ne décale rien sans feuillet", () => {
    expect(bandShift(null, 900, 30)).toBe(0);
    expect(sideShift(null, 844, 30)).toBe(0);
    expect(sideShift([301, 527], 390, 30)).toBe(0); // feuillet au-dessus de la carte
  });

  it("garde le zoom demandé si le trajet tient, recule sinon", () => {
    const route = [15, 15, 18, 15, 20, 15];
    expect(zoomAround(20.5, 15.5, route, 40, 1.6)).toBe(1.6);
    const zoom = zoomAround(20.5, 15.5, route, 10, 1.6);
    expect(zoom).toBeLessThan(1.6);
    // Le point le plus éloigné, à cinq cases, reste dans la vue centrée sur la cible.
    expect(5 * zoom).toBeLessThanOrEqual(10 / 2);
    expect(zoomAround(20.5, 15.5, [], 40, 1.6)).toBe(1.6);
  });
});

describe("pillard observé sur petit écran", () => {
  const box = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
  /** Où tombe le corps, au zoom d'ouverture, d'un pillard cadré par `focusClear`, ou par `focusOn` sans `hud`. */
  function body(width: number, height: number, band: ClearBand | null, hud?: readonly Rect[], zoom = START_ZOOM): Rect {
    const px = zoom * height / 48, target = new THREE.Vector3();
    const view = Object.assign(Object.create(Renderer.prototype), {
      camera: { zoom }, viewportWidth: width, viewportHeight: height, targetAzimuth: 0, controls: { target }, clearBand: () => band, applyCameraOrbit: () => {},
    }) as Renderer;
    if (hud) view.focusClear(20, 30, hud);
    else view.focusOn(20, 30);
    const feet = height / 2 + (30 - target.z) * px * Math.sin(CAMERA_ELEVATION);
    return box(width / 2 + (20 - target.x) * px - 0.31 * px, feet - 0.8 * px, 0.62 * px, 0.8 * px);
  }
  const covered = (pawn: Rect, hud: readonly Rect[]) => hud.some((b) => overlaps(b, pawn));

  // Interface relevée sur les captures : en-tête, ressources, page ou « Premiers pas », urgence, chantier, rangée, commandes.
  const page360 = [box(8, 8, 344, 94), box(8, 107, 344, 43), box(8, 155, 344, 168), box(10, 390, 340, 63), box(10, 460, 270, 44), box(8, 510, 344, 47), box(8, 574, 344, 58)];
  const guide390 = [box(8, 8, 374, 94), box(8, 107, 374, 43), box(8, 160, 330, 50), box(346, 166, 36, 36), box(8, 222, 299, 297), box(10, 580, 286, 77),
    box(10, 664, 269, 44), box(8, 714, 288, 47), box(304, 704, 78, 58), box(8, 778, 374, 58)];
  const page568 = [box(8, 8, 552, 46), box(8, 78, 283, 78), box(8, 162, 269, 44), box(8, 212, 284, 48), box(299, 60, 261, 168), box(8, 264, 552, 52)];

  it("le montre en entier là où le centre de l'écran est couvert", () => {
    for (const [name, width, height, hud] of [["360 page", 360, 640, page360], ["390 sans page", 390, 844, guide390], ["568 page", 568, 320, page568]] as const) {
      // Ancien cadrage, bande absente au moment de l'appui : dessous.
      expect(covered(body(width, height, null), hud), name).toBe(true);
      const seen = body(width, height, null, hud);
      expect(covered(seen, hud), name).toBe(false);
      expect(seen.x >= 0 && seen.x + seen.width <= width && seen.y >= 0 && seen.y + seen.height <= height, name).toBe(true);
    }
    // Page revenue : entre elle et l'urgence, comme depuis la rangée.
    const seen = body(360, 640, [323, 390], page360);
    expect(covered(seen, page360)).toBe(false);
    expect(seen.y).toBeGreaterThan(323);
    expect(seen.y + seen.height).toBeLessThan(390);
  });

  it("Travail ouvert, message à la place des portraits : cadré d'emblée là où il restera visible", () => {
    // 390 × 844, relevé sur les captures : « Travail », un chantier au-dessus, la rangée dessous.
    const fixed = [box(8, 8, 374, 94), box(8, 107, 374, 43), box(8, 221, 374, 46), box(8, 272, 374, 405), box(8, 714, 374, 47), box(8, 778, 374, 58)];
    const toasts = [box(139, 155, 243, 37), box(8, 197, 374, 20)], zone = box(8, 155, 374, 62), portraits = [box(8, 160, 330, 50), box(346, 166, 36, 36)];
    // Sans la place prêtée : à gauche du message, dans sa zone, puis sous les portraits.
    const lent = body(390, 844, null, [...fixed, ...toasts]);
    expect(covered(lent, [zone])).toBe(true);
    expect(covered(lent, portraits)).toBe(true);
    const during = body(390, 844, null, [...fixed, ...toasts, zone, ...portraits]), after = body(390, 844, null, [...fixed, ...portraits]);
    expect(covered(during, [zone, ...portraits])).toBe(false);
    // Le même point qu'une fois le message parti : un second appui ne le déplace pas.
    expect(during).toEqual(after);
    // Entre le panneau et la rangée, 37 px pour 42 : le milieu du corps y est, à 3 px près de chaque côté.
    expect(during.y).toBeGreaterThan(677 - 4);
    expect(during.y + during.height).toBeLessThan(714 + 4);
  });

  it("garde le cadrage habituel quand il est libre, avec ou sans page", () => {
    const top = [box(8, 8, 374, 94), box(8, 778, 374, 58)];
    for (const [band, hud] of [[null, top], [[323, 569], [...top, box(8, 155, 374, 168), box(8, 569, 374, 60)]]] as const) {
      const free = body(390, 844, band, hud), usual = body(390, 844, band);
      expect(free.x).toBeCloseTo(usual.x);
      expect(free.y).toBeCloseTo(usual.y);
    }
  });

  it("prend le point le plus proche, ou le plus dégagé faute de place", () => {
    expect(freeSpot(50, 50, 10, 200, 100, [])).toEqual([50, 50]);
    expect(freeSpot(50, 50, 10, 200, 100, [box(0, 0, 60, 100)])).toEqual([72, 48]);
    // Rien ne tient : le milieu du plus grand vide.
    const [x, y] = freeSpot(50, 50, 40, 200, 100, [box(0, 0, 160, 100)]);
    expect(x).toBe(180);
    expect(y).toBeGreaterThanOrEqual(20);
    expect(y).toBeLessThanOrEqual(80);
  });

  it("attend l'interface redessinée, et cède à tout geste du joueur", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    // Rangée et titre passent par le même chemin ; les autres cadrages ne changent pas.
    expect(app.match(/watchRaider\(raid\.target\)/g)).toHaveLength(1);
    expect(app).toContain("watched = { id, frames: 2 };");
    expect(app).toMatch(/for \(const type of \["pointerdown", "wheel", "keydown"\] as const\) \{\n      window\.addEventListener\(type, unwatch, true\);/);
    // Mesuré au moment de cadrer, jamais avant.
    expect(app).toMatch(/--watched\.frames === 0\) \{[^}]*watched = null;\n        hud = hudRects\(\);\n[^\n]*\n        if \(raider\) renderer\.focusClear\(raider\.x, raider\.y, \[\.\.\.hud, \.\.\.lentRects\(\)\]\);/);
  });
});
