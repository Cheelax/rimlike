import { describe, expect, it } from "vitest";
import { bandShift, CAMERA_ELEVATION, colonyCenter, keepInside, noteTop, sideShift, START_ZOOM, zoomAround } from "../src/framing";
import { FACTION } from "../src/render/terrain";
import { PAWN_STRIDE } from "../src/render/Renderer";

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
