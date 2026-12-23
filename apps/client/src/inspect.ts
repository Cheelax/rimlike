/**
 * Panneau d'inspection : ce qu'il y a sur une case et ce qu'on en sait.
 * Logique pure, sans DOM ni Three.js ni sim (testée dans
 * `test/inspect.test.ts`) : elle ne lit que les tampons et couches déjà reçus
 * du Worker, plus quelques valeurs ponctuelles lues par RPC (`InspectExtras`).
 * Rien ici n'émet de commande : inspecter ne change pas la partie.
 *
 * Comme dans RimWorld, un clic répété sur la même case passe à l'élément
 * suivant de la pile (`targetsAt` puis `nextTarget`).
 */
import { ITEM_STRIDE } from "./render/stacks";
import {
  BLUEPRINT_STRIDE,
  BUILD_KIND,
  DESIGNATION,
  FEATURE,
  ITEM_NAMES,
  JOB_LABELS,
  MATERIAL_NAMES,
  TERRAIN,
  ZONE,
  formatTemperature,
  freshnessPercent,
} from "./render/terrain";

/** Contrat `sim-wasm::PAWN_STRIDE`, sans importer le moteur de rendu Three.js. */
const PAWN_STRIDE = 12;

/** Un élément inspectable. Les pawns gardent leur propre fiche (`App.tsx`). */
export type InspectTarget =
  | { readonly kind: "pawn"; readonly id: number }
  | { readonly kind: "item"; readonly id: number }
  | { readonly kind: "blueprint"; readonly id: number }
  | { readonly kind: "feature"; readonly x: number; readonly y: number }
  | { readonly kind: "zone"; readonly x: number; readonly y: number }
  | { readonly kind: "ground"; readonly x: number; readonly y: number };

/** Couches de carte telles que reçues du Worker (`onMap`, `onOverlays`, `onIndoor`, `onFire`). */
export interface InspectLayers {
  readonly width: number;
  readonly height: number;
  readonly tiles: Uint8Array;
  readonly features: Uint8Array;
  readonly zones: Uint8Array | null;
  readonly designations: Uint8Array | null;
  readonly indoor: Uint8Array | null;
  readonly fire: Uint8Array | null;
}

/** Tampons du frame courant utiles à l'inspection. */
export interface InspectFrame {
  readonly pawns: Int32Array;
  readonly items: Int32Array;
  readonly blueprints: Int32Array;
  readonly names: Readonly<Record<number, string>>;
}

/** Valeurs lues par RPC pour la cible courante ; `undefined` tant qu'elles n'ont pas répondu. */
export interface InspectExtras {
  /** Fraîcheur en ‰, −1 si la pile ne se gâte pas. */
  readonly freshness?: number;
  /** Id du colon qui a réservé la pile, −1 si personne. */
  readonly reservedBy?: number;
  /** Maturité du plant en ‰, −1 sans plant. */
  readonly growth?: number;
  /** Température de la case, en dixièmes de degré. */
  readonly temperature?: number;
  readonly canGather?: number;
}

/** Ce que le panneau affiche : un titre, une ligne d'accroche, des faits « libellé : valeur ». */
export interface InspectView {
  readonly title: string;
  readonly subtitle: string;
  readonly facts: readonly (readonly [string, string])[];
}

/**
 * Pile de la case `(x, y)`, dans l'ordre où un clic répété la parcourt :
 * pawns (celui visé à l'écran d'abord, puis par id), piles au sol, chantier,
 * élément (plante, rocher, construction), zone, sol. Le sol est toujours là
 * pour une case de la carte ; hors carte, la liste est vide.
 */
export function targetsAt(
  x: number,
  y: number,
  layers: InspectLayers,
  frame: InspectFrame,
  pickedPawn: number | null,
): InspectTarget[] {
  if (x < 0 || y < 0 || x >= layers.width || y >= layers.height) return [];
  const out: InspectTarget[] = [];
  if (pickedPawn !== null) out.push({ kind: "pawn", id: pickedPawn });
  const here: number[] = [];
  for (let o = 0; o + PAWN_STRIDE <= frame.pawns.length; o += PAWN_STRIDE) {
    const id = frame.pawns[o];
    if (id === pickedPawn) continue;
    if (Math.floor(frame.pawns[o + 1] / 256) === x && Math.floor(frame.pawns[o + 2] / 256) === y) here.push(id);
  }
  for (const id of here.sort((a, b) => a - b)) out.push({ kind: "pawn", id });
  for (let o = 0; o + ITEM_STRIDE <= frame.items.length; o += ITEM_STRIDE) {
    if (frame.items[o + 3] === x && frame.items[o + 4] === y) out.push({ kind: "item", id: frame.items[o] });
  }
  for (let o = 0; o + BLUEPRINT_STRIDE <= frame.blueprints.length; o += BLUEPRINT_STRIDE) {
    if (frame.blueprints[o + 3] === x && frame.blueprints[o + 4] === y) out.push({ kind: "blueprint", id: frame.blueprints[o] });
  }
  const i = y * layers.width + x;
  if (layers.features[i] !== FEATURE.None) out.push({ kind: "feature", x, y });
  if (layers.zones && layers.zones[i] !== ZONE.None) out.push({ kind: "zone", x, y });
  out.push({ kind: "ground", x, y });
  return out;
}

export function sameTarget(a: InspectTarget | null, b: InspectTarget | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.kind !== b.kind) return false;
  if ("id" in a && "id" in b) return a.id === b.id;
  return "x" in a && "x" in b && a.x === b.x && a.y === b.y;
}

/**
 * Élément suivant de la pile : celui qui suit `current` s'il y est (en
 * bouclant), le premier sinon. Un clic sur une autre case repart donc du haut
 * de sa pile.
 */
export function nextTarget(list: readonly InspectTarget[], current: InspectTarget | null): InspectTarget | null {
  if (list.length === 0) return null;
  const i = list.findIndex((t) => sameTarget(t, current));
  return list[(i + 1) % list.length];
}

/** Libellés des sols, index = `sim::map::Terrain`. */
export const TERRAIN_LABELS = ["Eau profonde", "Eau peu profonde", "Sable", "Herbe", "Terre", "Gravier", "Plancher", "Dallage", "Neige"] as const;

const BUILD_LABELS = ["Mur", "Porte", "Sol", "Lit", "Feu de camp", "Poste de fabrication", "Tombe", "Établi de recherche", "Piège à pointes", "Forge"] as const;

/** Constantes du sim reprises pour l'affichage (`crates/sim/src/jobs.rs::yield_of`, `farm::CROP_YIELD`). */
const WOOD_PER_TREE = 20;
const STONE_PER_ROCK = 15;
const BERRIES_PER_BUSH = 8;
const VEGETABLES_PER_CROP = 6;

const OWNER: readonly [string, string] = ["Propriétaire", "la colonie"];

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function colonistName(frame: InspectFrame, id: number): string {
  return frame.names[id] || `Colon ${id}`;
}

function pawnJob(frame: InspectFrame, id: number): string | null {
  for (let o = 0; o + PAWN_STRIDE <= frame.pawns.length; o += PAWN_STRIDE) {
    if (frame.pawns[o] === id) return JOB_LABELS[frame.pawns[o + 7]] ?? null;
  }
  return null;
}

function orderFact(layers: InspectLayers, i: number, designation: number, label: string): readonly [string, string] {
  const marked = layers.designations !== null && layers.designations[i] === designation;
  return ["Ordre", marked ? label : "aucun"];
}

function fireFact(layers: InspectLayers, i: number): (readonly [string, string])[] {
  const level = layers.fire?.[i] ?? 0;
  return level > 0 ? [["Feu", `en flammes (${level}/3)`]] : [];
}

function temperatureFact(extras: InspectExtras): readonly [string, string] {
  return ["Température", extras.temperature === undefined ? "…" : formatTemperature(extras.temperature)];
}

function describeFeature(feature: number, layers: InspectLayers, i: number, extras: InspectExtras): InspectView | null {
  const fire = fireFact(layers, i);
  switch (feature) {
    case FEATURE.Tree:
      return { title: "Arbre", subtitle: "Plante sauvage", facts: [["Bois à la coupe", `${WOOD_PER_TREE}`], orderFact(layers, i, DESIGNATION.Chop, "à couper"), ...fire] };
    case FEATURE.Bush:
      return { title: "Buisson à baies", subtitle: "Plante sauvage · mûr", facts: [["Baies à la récolte", `${BERRIES_PER_BUSH}`], orderFact(layers, i, DESIGNATION.Harvest, "à récolter"), ...fire] };
    case FEATURE.BushUnripe:
      return { title: "Buisson à baies", subtitle: "Plante sauvage · repousse", facts: [["Croissance", "récolté, repousse en un jour"], ...fire] };
    case FEATURE.Crop:
    case FEATURE.CropRipe: {
      const ripe = feature === FEATURE.CropRipe;
      const growth = ripe ? 1000 : extras.growth;
      return {
        title: "Plant de légumes",
        subtitle: ripe ? "Culture · mûr" : "Culture · en croissance",
        facts: [
          ["Croissance", growth === undefined || growth < 0 ? "…" : `${Math.floor(growth / 10)} %`],
          ["Récolte", `${VEGETABLES_PER_CROP} légumes`],
          ...fire,
        ],
      };
    }
    case FEATURE.Rock:
      return { title: "Rocher", subtitle: "Roche naturelle", facts: [["Pierre à l'extraction", `${STONE_PER_ROCK}`], orderFact(layers, i, DESIGNATION.Mine, "à miner")] };
    case FEATURE.OreRock:
      return { title: "Rocher veiné", subtitle: "Roche naturelle · minerai", facts: [["Minerai à l'extraction", "2 à 3"], orderFact(layers, i, DESIGNATION.Mine, "à miner")] };
    case FEATURE.WallWood:
    case FEATURE.WallStone:
      return { title: "Mur", subtitle: "Construction", facts: [["Matériau", MATERIAL_NAMES[feature === FEATURE.WallWood ? 0 : 1]], OWNER, ...fire] };
    case FEATURE.DoorWood:
    case FEATURE.DoorStone:
      return { title: "Porte", subtitle: "Construction", facts: [["Matériau", MATERIAL_NAMES[feature === FEATURE.DoorWood ? 0 : 1]], OWNER, ...fire] };
    case FEATURE.Bed:
      return { title: "Lit", subtitle: "Meuble", facts: [OWNER, ...fire] };
    case FEATURE.Campfire:
      return { title: "Feu de camp", subtitle: "Cuisine et chauffage", facts: [OWNER, temperatureFact(extras)] };
    case FEATURE.CraftingSpot:
      return { title: "Poste de fabrication", subtitle: "Atelier · armes et vêtements", facts: [OWNER, ...fire] };
    case FEATURE.Grave:
      return { title: "Tombe", subtitle: "Vide", facts: [["Matériau", "pierre"], OWNER] };
    case FEATURE.GraveFilled:
      return { title: "Tombe", subtitle: "Occupée", facts: [["Matériau", "pierre"], OWNER] };
    case FEATURE.ResearchBench:
      return { title: "Établi de recherche", subtitle: "Atelier", facts: [OWNER, ...fire] };
    case FEATURE.SpikeTrap:
      return { title: "Piège à pointes", subtitle: "Défense · armé", facts: [["Matériau", "bois"], OWNER, ...fire] };
    case FEATURE.SpikeTrapSprung:
      return { title: "Piège à pointes", subtitle: "Défense · déclenché, à réarmer", facts: [["Matériau", "bois"], OWNER, ...fire] };
    case FEATURE.Forge:
      return { title: "Forge", subtitle: "Atelier · lingots de métal", facts: [["Matériau", "pierre"], OWNER, temperatureFact(extras)] };
    default:
      return null;
  }
}

/**
 * Fiche d'un élément non-pawn, ou `null` s'il n'existe plus (pile emportée,
 * arbre abattu, chantier achevé) : l'appelant referme alors le panneau.
 */
export function describeTarget(
  target: InspectTarget,
  layers: InspectLayers,
  frame: InspectFrame,
  extras: InspectExtras,
): InspectView | null {
  switch (target.kind) {
    case "pawn":
      return null;
    case "item": {
      for (let o = 0; o + ITEM_STRIDE <= frame.items.length; o += ITEM_STRIDE) {
        if (frame.items[o] !== target.id) continue;
        const kind = frame.items[o + 1];
        const x = frame.items[o + 3];
        const y = frame.items[o + 4];
        const name = ITEM_NAMES[kind] ?? "objet";
        const inStock = layers.zones !== null && layers.zones[y * layers.width + x] === ZONE.Stockpile;
        const facts: (readonly [string, string])[] = [["Quantité", `${frame.items[o + 2]}`]];
        if (extras.freshness !== undefined) {
          facts.push(["Fraîcheur", extras.freshness < 0 ? "ne se gâte pas" : `${freshnessPercent(extras.freshness)} %`]);
        }
        if (extras.reservedBy !== undefined) {
          const by = extras.reservedBy;
          const job = by >= 0 ? pawnJob(frame, by) : null;
          facts.push(["Réservation", by < 0 ? "libre" : `${colonistName(frame, by)}${job ? ` (${job})` : ""}`]);
        }
        facts.push(["Rangement", inStock ? "en zone de stockage" : "hors stockage"]);
        const corpse = kind === 5 || (kind >= 9 && kind <= 11);
        return { title: capitalize(name), subtitle: corpse ? "Dépouille au sol" : "Pile au sol", facts };
      }
      return null;
    }
    case "blueprint": {
      for (let o = 0; o + BLUEPRINT_STRIDE <= frame.blueprints.length; o += BLUEPRINT_STRIDE) {
        if (frame.blueprints[o] !== target.id) continue;
        const kind = frame.blueprints[o + 1];
        const material = MATERIAL_NAMES[frame.blueprints[o + 2]] ?? "?";
        const delivered = frame.blueprints[o + 5];
        const required = frame.blueprints[o + 6];
        const work = frame.blueprints[o + 7];
        return {
          title: `Chantier : ${(BUILD_LABELS[kind] ?? "construction").toLowerCase()}`,
          subtitle: kind === BUILD_KIND.Floor ? "Plan de sol" : "Plan de construction",
          facts: [
            ["Matériau", material],
            ["Livré", `${delivered} / ${required} ${material}`],
            ["Travaux", delivered < required ? "en attente des matériaux" : work > 0 ? "en cours" : "à commencer"],
            OWNER,
          ],
        };
      }
      return null;
    }
    case "feature": {
      const i = target.y * layers.width + target.x;
      return describeFeature(layers.features[i], layers, i, extras);
    }
    case "zone": {
      const i = target.y * layers.width + target.x;
      const zone = layers.zones?.[i] ?? ZONE.None;
      if (zone === ZONE.Stockpile) {
        return { title: "Zone de stockage", subtitle: "Zone", facts: [["Accepte", "tout (pas de filtre)"], OWNER] };
      }
      if (zone === ZONE.Growing) {
        return { title: "Parcelle cultivée", subtitle: "Zone", facts: [["Culture", "légumes"], ["Sol", isSoil(layers.tiles[i]) ? "cultivable" : "stérile, rien n'y pousse"], OWNER] };
      }
      return null;
    }
    case "ground": {
      const i = target.y * layers.width + target.x;
      const terrain = layers.tiles[i];
      const room = layers.indoor?.[i] ?? 0;
      return {
        title: TERRAIN_LABELS[terrain] ?? "Sol",
        subtitle: `Case (${target.x}, ${target.y})`,
        facts: [
          ...(terrain === TERRAIN.StoneFloor || terrain === TERRAIN.WoodFloor
            ? [["Passage", "Coût 90"], ["Feu", terrain === TERRAIN.StoneFloor ? "Sol incombustible · les piles restent exposées" : "Planches combustibles"]] as [string, string][]
            : []),
          ["Fertilité", isSoil(terrain) ? "cultivable" : "stérile"],
          temperatureFact(extras),
          ["Abri", room > 0 ? `intérieur, pièce ${room}` : "dehors"],
          ...fireFact(layers, i),
        ],
      };
    }
  }
}

/** Même règle que `sim::map::Map::is_soil` : on ne sème que sur l'herbe et la terre. */
function isSoil(terrain: number): boolean {
  return terrain === TERRAIN.Grass || terrain === TERRAIN.Dirt;
}

/** Clé stable d'une cible, pour savoir si les valeurs lues par RPC la concernent encore. */
export function targetKey(t: InspectTarget): string {
  return "id" in t ? `${t.kind}:${t.id}` : `${t.kind}:${t.x}:${t.y}`;
}
