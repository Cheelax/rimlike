import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FirstStepsPanel } from "../src/FirstStepsPanel";
import { afterEach, describe, expect, it, vi } from "vitest";
import { colonyLost, craftingPlan, emptyFoodStocks, hasShelter, hasShelterPlans, FIRST_STEPS, loadFirstSteps, nextStep, saveFirstSteps, SPEED_UP_AFTER, suggestSpeedUp, type FirstStepId, type FirstStepsFrame, type FirstStepsMapLayers } from "../src/firstSteps";
import { ANIMAL_STRIDE, BLUEPRINT_STRIDE, BUILD_KIND, DESIGNATION, FACTION, FEATURE, ZONE } from "../src/render/terrain";
import { PAWN_STRIDE } from "../src/render/Renderer";
import { TOOLS } from "../src/tools";

function pawn(id: number, faction: number = FACTION.Colony): number[] {
  const row = Array<number>(PAWN_STRIDE).fill(0);
  row[0] = id;
  row[10] = faction;
  return row;
}
function plans(...kinds: number[]): Int32Array {
  return Int32Array.from(kinds.flatMap((kind, i) => {
    const row = Array<number>(BLUEPRINT_STRIDE).fill(0);
    row[0] = i + 1;
    row[1] = kind;
    row[3] = i;
    return row;
  }));
}
function fixture(): { frame: FirstStepsFrame; layers: FirstStepsMapLayers } {
  return {
    frame: { stored: new Uint32Array(19), craftTargets: new Uint32Array(19), blueprints: new Int32Array(), pawns: Int32Array.from([...pawn(1), ...pawn(2), ...pawn(3)]), animals: new Int32Array() },
    layers: { shelter: false, features: new Uint8Array(64), zones: new Uint8Array(64), designations: new Uint8Array(64) },
  };
}
function complete(id: FirstStepId, frame: FirstStepsFrame, layers: FirstStepsMapLayers): boolean {
  return FIRST_STEPS.find((step) => step.id === id)!.isComplete(frame, layers);
}

describe("conditions des premiers pas", () => {
  it("présente sept étapes dans l'ordre prévu et commence par le stockage", () => {
    const { frame, layers } = fixture();
    expect(FIRST_STEPS.map((step) => step.id)).toEqual(["stockpile", "chop", "campfire", "beds", "growing", "bow", "enclosure"]);
    expect(nextStep(frame, layers)?.id).toBe("stockpile");
    for (const step of FIRST_STEPS) {
      expect(step.title.trim()).not.toBe("");
      expect(step.instruction.trim()).not.toBe("");
      expect(step.isComplete(frame, layers)).toBe(false);
      for (const id of step.tools) expect(TOOLS.some((tool) => tool.id === id)).toBe(true);
    }
  });
  it("demande une zone de stockage, pas une culture ni du bois", () => {
    const { frame, layers } = fixture();
    frame.stored[0] = 12;
    layers.zones[0] = ZONE.Growing;
    expect(complete("stockpile", frame, layers)).toBe(false);
    layers.zones[1] = ZONE.Stockpile;
    expect(nextStep(frame, layers)?.id).toBe("campfire");
  });
  it("passe du stockage à la coupe dès qu'une seule case est tracée", () => {
    const { frame, layers } = fixture();
    layers.zones[63] = ZONE.Stockpile;
    expect(nextStep(frame, layers)?.id).toBe("chop");
  });
  it("valide une désignation de coupe, mais pas de minage ou de récolte", () => {
    const { frame, layers } = fixture();
    layers.designations.set([DESIGNATION.Mine, DESIGNATION.Harvest]);
    expect(complete("chop", frame, layers)).toBe(false);
    layers.designations[63] = DESIGNATION.Chop;
    expect(complete("chop", frame, layers)).toBe(true);
  });
  it("valide du bois en stock, mais pas une autre ressource", () => {
    const { frame, layers } = fixture();
    frame.stored[1] = 100;
    expect(complete("chop", frame, layers)).toBe(false);
    frame.stored[0] = 1;
    expect(complete("chop", frame, layers)).toBe(true);
  });
  it("valide le plan d'un feu de camp puis son bâtiment", () => {
    const { frame, layers } = fixture();
    expect(complete("campfire", { ...frame, blueprints: plans(BUILD_KIND.Bed) }, layers)).toBe(false);
    expect(complete("campfire", { ...frame, blueprints: plans(BUILD_KIND.Campfire) }, layers)).toBe(true);
    layers.features[0] = FEATURE.Campfire;
    expect(complete("campfire", frame, layers)).toBe(true);
  });
  it("additionne lits construits et plans jusqu'au nombre de colons", () => {
    const { frame, layers } = fixture();
    layers.features[0] = FEATURE.Bed;
    expect(complete("beds", { ...frame, blueprints: plans(BUILD_KIND.Bed) }, layers)).toBe(false);
    expect(complete("beds", { ...frame, blueprints: plans(BUILD_KIND.Bed, BUILD_KIND.Bed) }, layers)).toBe(true);
  });
  it("ne demande pas de lit pour le bétail, les animaux, les pillards ou les marchands", () => {
    const { frame, layers } = fixture();
    const animals = new Int32Array(ANIMAL_STRIDE * 2);
    animals[0] = 4;
    animals[ANIMAL_STRIDE] = 5;
    const mixed = { ...frame, pawns: Int32Array.from([...frame.pawns, ...pawn(4), ...pawn(5, FACTION.Animal), ...pawn(6, FACTION.Raider), ...pawn(7, FACTION.Trader)]), animals, blueprints: plans(BUILD_KIND.Bed, BUILD_KIND.Bed, BUILD_KIND.Bed) };
    expect(complete("beds", mixed, layers)).toBe(true);
    expect(complete("beds", { ...mixed, pawns: Int32Array.from([...mixed.pawns, ...pawn(8)]) }, layers)).toBe(false);
  });
  it("ne valide pas les lits quand il n'y a plus de colon", () => {
    const { frame, layers } = fixture();
    expect(complete("beds", { ...frame, pawns: new Int32Array() }, layers)).toBe(false);
  });
  it("demande une zone de culture, pas seulement une plante", () => {
    const { frame, layers } = fixture();
    layers.features[0] = FEATURE.Crop;
    layers.zones[0] = ZONE.Stockpile;
    expect(complete("growing", frame, layers)).toBe(false);
    layers.zones[1] = ZONE.Growing;
    expect(complete("growing", frame, layers)).toBe(true);
  });
  it("demande à la fois un poste construit et un objectif d'arcs positif", () => {
    const { frame, layers } = fixture();
    frame.craftTargets[8] = 1;
    expect(complete("bow", { ...frame, blueprints: plans(BUILD_KIND.CraftingSpot) }, layers)).toBe(false);
    layers.features[0] = FEATURE.CraftingSpot;
    expect(complete("bow", frame, layers)).toBe(true);
    frame.craftTargets[8] = 0;
    frame.craftTargets[6] = 1;
    expect(complete("bow", frame, layers)).toBe(false);
  });
  it("reste à 6/7 devant une ligne, une enceinte ouverte ou une porte sans pièce attenante", () => {
    const { frame, layers } = fixture();
    const map = { features: layers.features, width: 8 };
    const indoor = new Uint8Array(64);
    const line = { ...frame, blueprints: plans(...Array(25).fill(BUILD_KIND.Wall), BUILD_KIND.Door) };
    expect(hasShelterPlans(line.blueprints)).toBe(true);
    const all = FIRST_STEPS.map((step) => step.id);
    expect(nextStep(line, layers, all.slice(0, 6))?.id).toBe("enclosure");
    map.features.fill(FEATURE.WallWood, 0, 25);
    map.features[25] = FEATURE.DoorStone;
    expect(hasShelter(map, indoor)).toBe(false);
    indoor[34] = 1; // diagonale
    expect(hasShelter(map, indoor)).toBe(false);
    map.features[25] = FEATURE.None;
    indoor[26] = 1;
    expect(hasShelter(map, indoor)).toBe(false);
    const doorPlan = { ...frame, blueprints: plans(BUILD_KIND.Door) };
    expect(nextStep(doorPlan, layers, all.slice(0, 6))?.id).toBe("enclosure");
    for (const door of [FEATURE.DoorWood, FEATURE.DoorStone]) {
      map.features[25] = door;
      layers.shelter = hasShelter(map, indoor);
      expect(nextStep(frame, layers, all.slice(0, 6))).toBeNull();
    }
    indoor.fill(0);
    layers.shelter = hasShelter(map, indoor);
    expect(nextStep(frame, layers, all)?.id).toBe("enclosure");
  });
  it("lève l’alerte dès le premier aliment en stock", () => {
    const { frame } = fixture();
    frame.stored[0] = 242;
    frame.stored[9] = 1;
    expect(emptyFoodStocks(frame.stored)).toBe(true);
    for (const kind of [2, 3, 4, 12]) {
      frame.stored[kind] = 1;
      expect(emptyFoodStocks(frame.stored)).toBe(false);
      frame.stored[kind] = 0;
    }
  });
  it("revient à null quand toutes les conditions sont remplies, sans muter le frame", () => {
    const { frame, layers } = fixture();
    layers.zones.set([ZONE.Stockpile, ZONE.Growing]);
    layers.designations[0] = DESIGNATION.Chop;
    layers.features.set([FEATURE.Campfire, FEATURE.Bed, FEATURE.Bed, FEATURE.Bed, FEATURE.CraftingSpot, FEATURE.DoorWood]);
    layers.shelter = true;
    frame.craftTargets[8] = 1;
    const before = structuredClone({ frame, layers });
    expect(nextStep(frame, layers)).toBeNull();
    expect({ frame, layers }).toEqual(before);
  });
  it("garde les coches de session quand une désignation ou un stock disparaît", () => {
    const { frame, layers } = fixture();
    expect(nextStep(frame, layers, ["stockpile", "chop"])?.id).toBe("campfire");
    expect(nextStep(frame, layers, FIRST_STEPS.map((step) => step.id))?.id).toBe("enclosure");
  });
});

afterEach(() => vi.unstubAllGlobals());
function storage() {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  });
  return values;
}

describe("persistance tolérante des premiers pas", () => {
  it("active le guide au premier lancement", () => {
    storage();
    expect(loadFirstSteps()).toBeNull();
  });
  it.each(["terminé", "masqué"] as const)("mémorise %s et permet de revoir le guide", (status) => {
    const values = storage();
    saveFirstSteps(status);
    expect(values.get("rimlike.firststeps.v1")).toBe(JSON.stringify(status));
    expect(loadFirstSteps()).toBe(status);
    saveFirstSteps(null);
    expect(loadFirstSteps()).toBeNull();
  });
  it.each(["{illisible", "null", "true", "1", '"inconnu"', '{}', '[]'])("ignore la valeur invalide %s", (raw) => {
    storage().set("rimlike.firststeps.v1", raw);
    expect(loadFirstSteps()).toBeNull();
  });
  it("tolère les lectures, écritures et suppressions bloquées", () => {
    const fail = () => { throw new Error("stockage bloqué"); };
    vi.stubGlobal("localStorage", { getItem: fail, setItem: fail, removeItem: fail });
    expect(loadFirstSteps()).toBeNull();
    expect(() => saveFirstSteps("masqué")).not.toThrow();
    expect(() => saveFirstSteps(null)).not.toThrow();
  });
  it("tolère l'absence de localStorage", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(loadFirstSteps()).toBeNull();
    expect(() => saveFirstSteps("terminé")).not.toThrow();
  });
});

describe("proposition de passer à ×2", () => {
  it("remplace ×2 par les actions alimentaires et distingue les plans du bâtiment", () => {
    const panel = (emptyFood: boolean, shortageShown = false) => renderToStaticMarkup(createElement(FirstStepsPanel, {
      shortageShown,
      completed: FIRST_STEPS.slice(0, 6).map((s) => s.id), speed: 1, plans: true, emptyFood, hasCrops: true,
      onInspect: vi.fn(), onTool: vi.fn(), onSpeed: vi.fn(), onHide: vi.fn(), onCraft: vi.fn(),
    }));
    const empty = panel(true);
    expect(empty).toContain("6/7");
    expect(empty).toContain("Plans posés");
    expect(empty).toContain("Réserves alimentaires vides");
    expect(empty).toContain("Récolter");
    expect(empty).toContain("Inspecter les cultures");
    expect(empty).not.toContain("×2");
    expect(panel(true, true)).not.toContain("Réserves alimentaires vides");
    expect(panel(true, true)).toContain("Récolter");
    expect(panel(false, true)).not.toContain("×2");
    expect(panel(false)).not.toContain("Réserves alimentaires vides");
    expect(panel(false)).toContain("Vitesse ×2");
  });
  it("se réduit à son titre quand la place manque, sans bouton d'action", () => {
    const panel = (emptyFood: boolean) => renderToStaticMarkup(createElement(FirstStepsPanel, {
      folded: true, shortageShown: false, completed: [], speed: 1, plans: false, emptyFood, hasCrops: false,
      onInspect: vi.fn(), onTool: vi.fn(), onSpeed: vi.fn(), onHide: vi.fn(), onCraft: vi.fn(),
    }));
    expect(panel(false)).toContain(FIRST_STEPS[0].title);
    expect(panel(false).match(/<button.*?<\/button>/g)).toEqual(['<button aria-expanded="false">Ouvrir</button>']);
    expect(panel(true)).toContain("Réserves alimentaires vides");
  });
  it("vient après les premiers travaux et s'efface dès ×2 ou plus", () => {
    expect(SPEED_UP_AFTER).toBe("chop");
    expect(suggestSpeedUp([], 1)).toBe(false);
    expect(suggestSpeedUp(["stockpile"], 1)).toBe(false);
    expect(suggestSpeedUp(["stockpile", "chop"], 1)).toBe(true);
    expect(suggestSpeedUp(["stockpile", "chop"], 2)).toBe(false);
    expect(suggestSpeedUp(["stockpile", "chop", "campfire"], 10)).toBe(false);
  });
});

it("ne demande plus rien sans survivant, sans confondre avec un chargement", () => {
  expect(colonyLost(0, 0)).toBe(false); // aucune image lue encore
  expect(colonyLost(0, 3)).toBe(false);
  expect(colonyLost(5_000, 1)).toBe(false);
  expect(colonyLost(5_000, 0)).toBe(true);
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  // En solo seulement : ailleurs, les colons ont pu partir en caravane.
  expect(app).toContain('const lost = session?.mode === "solo" && !inWorld && colonyLost(stats.tick, stats.colonists);');
  expect(app).toContain("firstStepsVisible && !lost && (");
  // Le guide revient à la partie suivante : son absence n'est pas enregistrée comme un choix du joueur.
  expect(app.match(/hideFirstSteps\b/g)).toHaveLength(2);
});

it("distingue le poste du feu et suit le bois déjà livré", () => {
  const fire = [1, BUILD_KIND.Campfire, 0, 5, 6, 8, 8, 0];
  expect(craftingPlan(Int32Array.from(fire))).toBeNull();
  expect(craftingPlan(Int32Array.from([...fire, 2, BUILD_KIND.CraftingSpot, 0, 20, 24, 6, 10, 0])))
    .toEqual({ x: 20, y: 24, delivered: 6, cost: 10 });
});
