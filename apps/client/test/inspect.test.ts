/**
 * Fonctions pures de `inspect.ts` : pile d'une case, clic répété, fiches.
 * Pas de sim, pas de rendu : des couches et tampons fabriqués à la main.
 */
import { describe, expect, it } from "vitest";

import { describeTarget, nextTarget, sameTarget, targetsAt, type InspectFrame, type InspectLayers, type InspectTarget } from "../src/inspect";
import { DESIGNATION, FEATURE, TERRAIN, ZONE } from "../src/render/terrain";

const W = 4;
const H = 4;

function layers(patch: Partial<InspectLayers> = {}): InspectLayers {
  return {
    width: W,
    height: H,
    tiles: new Uint8Array(W * H).fill(TERRAIN.Grass),
    features: new Uint8Array(W * H),
    zones: new Uint8Array(W * H),
    designations: new Uint8Array(W * H),
    indoor: new Uint8Array(W * H),
    fire: new Uint8Array(W * H),
    ...patch,
  };
}

/** Pawn au format `PAWN_STRIDE` = 12 : id, x, y (24.8), puis le reste ; index 7 = job. */
function pawn(id: number, x: number, y: number, job = 0): number[] {
  return [id, x * 256 + 128, y * 256 + 128, 0, 0, 0, 0, job, -1, 0, 0, 100];
}

function frame(patch: Partial<InspectFrame> = {}): InspectFrame {
  return { pawns: new Int32Array(), items: new Int32Array(), blueprints: new Int32Array(), names: {}, ...patch };
}

const at = (i: number) => i; // lisibilité des index de case

describe("targetsAt", () => {
  it("empile pawns, piles, chantier, élément, zone puis sol", () => {
    const l = layers();
    l.features[at(1 * W + 2)] = FEATURE.Bed;
    l.zones![at(1 * W + 2)] = ZONE.Stockpile;
    const f = frame({
      pawns: new Int32Array([...pawn(9, 2, 1), ...pawn(3, 2, 1), ...pawn(4, 0, 0)]),
      items: new Int32Array([20, 0, 5, 2, 1, 21, 1, 3, 0, 0]),
      blueprints: new Int32Array([30, 3, 0, 2, 1, 0, 5, 0]),
    });
    expect(targetsAt(2, 1, l, f, null)).toEqual([
      { kind: "pawn", id: 3 },
      { kind: "pawn", id: 9 },
      { kind: "item", id: 20 },
      { kind: "blueprint", id: 30 },
      { kind: "feature", x: 2, y: 1 },
      { kind: "zone", x: 2, y: 1 },
      { kind: "ground", x: 2, y: 1 },
    ]);
  });

  it("met d'abord le pawn visé à l'écran, sans doublon", () => {
    const f = frame({ pawns: new Int32Array([...pawn(3, 1, 1), ...pawn(9, 1, 1)]) });
    expect(targetsAt(1, 1, layers(), f, 9).map((t) => ("id" in t ? t.id : t.kind))).toEqual([9, 3, "ground"]);
  });

  it("une case nue ne contient que son sol ; hors carte, rien", () => {
    expect(targetsAt(0, 0, layers(), frame(), null)).toEqual([{ kind: "ground", x: 0, y: 0 }]);
    expect(targetsAt(-1, 0, layers(), frame(), null)).toEqual([]);
    expect(targetsAt(W, 0, layers(), frame(), null)).toEqual([]);
  });
});

describe("nextTarget", () => {
  const list: InspectTarget[] = [
    { kind: "pawn", id: 1 },
    { kind: "item", id: 7 },
    { kind: "ground", x: 0, y: 0 },
  ];

  it("premier clic : le haut de la pile", () => {
    expect(nextTarget(list, null)).toEqual(list[0]);
  });

  it("clic répété : l'élément suivant, puis on reboucle", () => {
    expect(nextTarget(list, { kind: "pawn", id: 1 })).toEqual(list[1]);
    expect(nextTarget(list, { kind: "item", id: 7 })).toEqual(list[2]);
    expect(nextTarget(list, { kind: "ground", x: 0, y: 0 })).toEqual(list[0]);
  });

  it("une cible d'une autre case repart du haut ; une pile vide ne donne rien", () => {
    expect(nextTarget(list, { kind: "ground", x: 3, y: 3 })).toEqual(list[0]);
    expect(nextTarget([], null)).toBeNull();
  });

  it("sameTarget compare genre et identité", () => {
    expect(sameTarget({ kind: "item", id: 1 }, { kind: "item", id: 1 })).toBe(true);
    expect(sameTarget({ kind: "item", id: 1 }, { kind: "blueprint", id: 1 })).toBe(false);
    expect(sameTarget({ kind: "zone", x: 1, y: 2 }, { kind: "ground", x: 1, y: 2 })).toBe(false);
    expect(sameTarget(null, null)).toBe(true);
  });
});

describe("describeTarget", () => {
  const fact = (view: ReturnType<typeof describeTarget>, label: string) => view?.facts.find(([l]) => l === label)?.[1];

  it("pile au sol : quantité, fraîcheur, réservation et rangement", () => {
    const l = layers();
    l.zones![1 * W + 1] = ZONE.Stockpile;
    const f = frame({ items: new Int32Array([5, 2, 12, 1, 1]), pawns: new Int32Array(pawn(4, 0, 0, 5)), names: { 4: "Ada" } });
    const view = describeTarget({ kind: "item", id: 5 }, l, f, { freshness: 873, reservedBy: 4 });
    expect(view?.title).toBe("Baies");
    expect(fact(view, "Quantité")).toBe("12");
    expect(fact(view, "Fraîcheur")).toBe("87 %");
    expect(fact(view, "Réservation")).toBe("Ada (transporte)");
    expect(fact(view, "Rangement")).toBe("en zone de stockage");
  });

  it("pile disparue : plus de fiche", () => {
    expect(describeTarget({ kind: "item", id: 5 }, layers(), frame(), {})).toBeNull();
  });

  it("arbre : bois à la coupe et ordre", () => {
    const l = layers();
    l.features[0] = FEATURE.Tree;
    expect(fact(describeTarget({ kind: "feature", x: 0, y: 0 }, l, frame(), {}), "Ordre")).toBe("aucun");
    l.designations![0] = DESIGNATION.Chop;
    const view = describeTarget({ kind: "feature", x: 0, y: 0 }, l, frame(), {});
    expect(view?.title).toBe("Arbre");
    expect(fact(view, "Bois à la coupe")).toBe("20");
    expect(fact(view, "Ordre")).toBe("à couper");
  });

  it("plant : croissance lue par RPC, mûr à 100 %", () => {
    const l = layers();
    l.features[0] = FEATURE.Crop;
    expect(fact(describeTarget({ kind: "feature", x: 0, y: 0 }, l, frame(), { growth: 456 }), "Croissance")).toBe("45 %");
    l.features[0] = FEATURE.CropRipe;
    expect(fact(describeTarget({ kind: "feature", x: 0, y: 0 }, l, frame(), {}), "Croissance")).toBe("100 %");
  });

  it("mur : matériau et propriétaire", () => {
    const l = layers();
    l.features[0] = FEATURE.WallStone;
    const view = describeTarget({ kind: "feature", x: 0, y: 0 }, l, frame(), {});
    expect(view?.title).toBe("Mur");
    expect(fact(view, "Matériau")).toBe("pierre");
    expect(fact(view, "Propriétaire")).toBe("la colonie");
  });

  it("chantier : matériaux livrés", () => {
    const f = frame({ blueprints: new Int32Array([30, 0, 0, 1, 1, 2, 5, 0]) });
    const view = describeTarget({ kind: "blueprint", id: 30 }, layers(), f, {});
    expect(view?.title).toBe("Chantier : mur");
    expect(fact(view, "Livré")).toBe("2 / 5 bois");
    expect(fact(view, "Travaux")).toBe("en attente des matériaux");
  });

  it("sol : terrain, fertilité, température, abri et feu", () => {
    const l = layers();
    l.tiles[0] = TERRAIN.Sand;
    l.indoor![0] = 2;
    l.fire![0] = 3;
    const view = describeTarget({ kind: "ground", x: 0, y: 0 }, l, frame(), { temperature: 210 });
    expect(view?.title).toBe("Sable");
    expect(fact(view, "Fertilité")).toBe("stérile");
    expect(fact(view, "Température")).toBe("21 °C");
    expect(fact(view, "Abri")).toBe("intérieur, pièce 2");
    expect(fact(view, "Feu")).toBe("en flammes (3/3)");
  });

  it("zone de culture : sol cultivable ou non", () => {
    const l = layers();
    l.zones![0] = ZONE.Growing;
    expect(fact(describeTarget({ kind: "zone", x: 0, y: 0 }, l, frame(), {}), "Sol")).toBe("cultivable");
    l.tiles[0] = TERRAIN.Gravel;
    expect(fact(describeTarget({ kind: "zone", x: 0, y: 0 }, l, frame(), {}), "Sol")).toBe("stérile, rien n'y pousse");
  });
});
