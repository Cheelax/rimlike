/** Cadrage de départ : pur, lit le tampon `pawns` sans rien décider du jeu. */
import { ANIMAL_STRIDE, FACTION } from "./render/terrain";

/** Contrat `sim-wasm::PAWN_STRIDE`, sans importer le moteur de rendu Three.js. */
const PAWN_STRIDE = 12;
const FX_ONE = 256;

/**
 * Zoom de la caméra à l'ouverture d'une partie : un colon y dépasse largement
 * 16 px de haut en 1440×900 et son nom est affiché (seuil de `Renderer.ts` à 1,6).
 */
export const START_ZOOM = 3;
/** Bornes du zoom de la caméra. */
export const MIN_ZOOM = 0.4, MAX_ZOOM = 8;

/** Élévation de la caméra au-dessus du sol, en radians. */
export const CAMERA_ELEVATION = (55 * Math.PI) / 180;

/** Vue du joueur : point visé, en cases, zoom, et quarts de tour de la boussole. */
export interface View { readonly x: number; readonly z: number; readonly zoom: number; readonly turns: number }

/** Une vue relue d'un stockage, si la caméra peut la reprendre sur une carte de `size` cases de côté. */
export function validView(value: unknown, size: number): View | undefined {
  const { x, z, zoom, turns } = (value ?? {}) as View;
  const within = (n: unknown, min: number, max: number) => typeof n === "number" && n >= min && n <= max;
  return within(x, 0, size) && within(z, 0, size) && within(zoom, MIN_ZOOM, MAX_ZOOM) && Number.isSafeInteger(turns)
    ? { x, z, zoom, turns } : undefined;
}

/** La même vue, au tremblement d'un appui près : le doigt qui se pose traîne la carte de quelques pixels. */
export function sameView(a: View, b: View): boolean {
  return a.zoom === b.zoom && a.turns === b.turns && Math.hypot(a.x - b.x, a.z - b.z) < 0.5;
}

/** Haut et bas, en pixels CSS, de la bande de carte qu'aucun feuillet ne couvre, et sa limite droite si le feuillet est à côté. */
export type ClearBand = readonly [top: number, bottom: number, right?: number];

/** De combien de cases viser plus haut à l'écran pour qu'un point tombe au milieu de la bande. */
export function bandShift(band: ClearBand | null, height: number, pxPerTile: number): number {
  return band ? (band[0] + band[1] - height) / 2 / (pxPerTile * Math.sin(CAMERA_ELEVATION)) : 0;
}

/** De combien de cases viser plus à droite pour qu'un point tombe au milieu de la carte laissée à gauche d'un feuillet. */
export function sideShift(band: ClearBand | null, width: number, pxPerTile: number): number {
  return band?.[2] === undefined ? 0 : (width - band[2]) / 2 / pxPerTile;
}

/** Rectangle écran en pixels CSS ; un `DOMRect` convient. */
export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Cadre de la carte (`.field-frame`) à son plus épais : 5 px d'écart, 4 de trait, 1 d'ombre. */
const FRAME = 10;

/** Place autour d'un point avant l'interface (`blocked`) ou le cadre de la carte, en px ; négative dessous. */
function roomAt(u: number, v: number, width: number, height: number, blocked: readonly Rect[]): number {
  return Math.min(u - FRAME, v - FRAME, width - FRAME - u, height - FRAME - v,
    ...blocked.map((b) => Math.max(b.x - u, u - b.x - b.width, b.y - v, v - b.y - b.height)));
}

/**
 * Point le plus proche de `x`, `y` dont `half` px à la ronde ne touchent ni l'interface (`blocked`) ni le cadre de
 * la carte. Lui-même s'il est libre ; si rien ne l'est assez, le plus dégagé.
 */
export function freeSpot(x: number, y: number, half: number, width: number, height: number, blocked: readonly Rect[]): readonly [x: number, y: number] {
  let best: readonly [number, number] = [x, y], most = -Infinity, near = 0;
  const test = (u: number, v: number) => {
    const room = Math.min(half, roomAt(u, v, width, height, blocked));
    const far = Math.hypot(u - x, v - y);
    if (room > most || room === most && far < near) { best = [u, v]; most = room; near = far; }
  };
  test(x, y);
  if (most === half) return best;
  for (let v = 0; v <= height; v += 4) for (let u = 0; u <= width; u += 4) test(u, v);
  return best;
}

/**
 * Personnage dessiné, en cases autour du milieu de son corps : largeur avec l'arme, tête, semelles sous les pieds.
 * Un quarantième de case de moins que le tracé de chaque côté : le contour peut effleurer une étiquette.
 */
const DRAWN = { side: 0.39, top: 0.38, bottom: 0.48 };

/** Tient dans le cadre de la carte, sans toucher `blocked`. */
export function standsClear(box: Rect, width: number, height: number, blocked: readonly Rect[]): boolean {
  return box.x >= FRAME && box.y >= FRAME && box.x + box.width <= width - FRAME && box.y + box.height <= height - FRAME
    && !blocked.some((b) => overlaps(b, box));
}

/** Personnage dessiné, le milieu du corps en `x`, `y`, avec `spread` px de plus autour de lui. */
export function drawnBox(x: number, y: number, pxPerTile: number, spread: readonly [x: number, y: number]): Rect {
  const side = DRAWN.side * pxPerTile + spread[0], top = DRAWN.top * pxPerTile + spread[1];
  return { x: x - side, y: y - top, width: 2 * side, height: top + DRAWN.bottom * pxPerTile + spread[1] };
}

/** Part de `box` hors de l'interface, sur une grille de 8 × 8 points. */
function shown(box: Rect, blocked: readonly Rect[]): number {
  const over = blocked.filter((b) => overlaps(b, box));
  if (!over.length) return 1;
  let seen = 0;
  for (let i = 0; i < 64; i++) {
    const u = box.x + box.width * (i % 8 + 0.5) / 8, v = box.y + box.height * (Math.floor(i / 8) + 0.5) / 8;
    if (!over.some((b) => u >= b.x && u <= b.x + b.width && v >= b.y && v <= b.y + b.height)) seen++;
  }
  return seen / 64;
}

/**
 * Comme `freeSpot`, quand un message couvre une partie de l'écran : parmi les points où le personnage dessiné sera
 * entier une fois le message parti (`after`), celui où il se voit le plus pendant (`during`), puis le plus dégagé,
 * puis le plus proche. Null s'il ne tient entier nulle part, même après. `spread` : place de plus autour de lui, en px.
 */
export function sharedSpot(x: number, y: number, half: number, pxPerTile: number, width: number, height: number,
  during: readonly Rect[], after: readonly Rect[], spread: readonly [x: number, y: number] = [0, 0]): readonly [x: number, y: number] | null {
  const side = DRAWN.side * pxPerTile + spread[0], top = DRAWN.top * pxPerTile + spread[1], bottom = DRAWN.bottom * pxPerTile + spread[1];
  // Au ras de chaque élément aussi : une grille de 4 px manquerait une place juste assez grande.
  const us = [x], vs = [y];
  for (const b of during) {
    us.push(b.x - side - 0.01, b.x + b.width + side + 0.01);
    vs.push(b.y - bottom - 0.01, b.y + b.height + top + 0.01);
  }
  for (let u = 0; u <= width; u += 4) us.push(u);
  for (let v = 0; v <= height; v += 4) vs.push(v);
  let best: readonly [number, number] | null = null, seen = -1, most = 0, near = 0;
  for (const v of vs) for (const u of us) {
    const box = drawnBox(u, v, pxPerTile, spread);
    if (!standsClear(box, width, height, after)) continue;
    const part = shown(box, during);
    if (part < seen) continue;
    const room = Math.min(half, roomAt(u, v, width, height, during)), far = Math.hypot(u - x, v - y);
    if (part > seen || room > most || room === most && far < near) { best = [u, v]; seen = part; most = room; near = far; }
  }
  return best;
}

/** Haut de l'étiquette d'une cible à l'ordonnée `y` : dessous, sinon dessus, hors des rectangles `blocked` ; null sans place. */
export function noteTop(x: number, y: number, width: number, height: number, blocked: readonly Rect[]): number | null {
  return [y + 38, y - 38 - height].find((top) => !blocked.some((b) => overlaps(b, { x, y: top, width, height }))) ?? null;
}

/** Abscisse du centre d'une étiquette de demi-largeur `half`, gardée entière à l'écran tant que sa cible `x` y est. */
export function keepInside(x: number, half: number, width: number): number {
  const room = half + 8;
  // Au-delà du bord, l'écart reste constant : l'étiquette sort avec sa cible, sans saut.
  const over = (gap: number) => Math.min(Math.max(gap, 0), room);
  return x + over(room - x) - over(x - (width - room));
}

/** Repère d'une rencontre : la pointe de son étiquette, posée au-dessus d'elle, et la taille de celle-ci. */
export interface Tip { readonly u: number; readonly v: number; readonly width: number; readonly height: number }

/** Haut d'une étiquette posée sous son point : leurs deux pointes ne se couvrent pas. */
export const TIP_DROP = 20;

/**
 * Deux étiquettes qui se toucheraient : indice de celle à poser sous son point, -1 si elles tiennent toutes deux au-dessus.
 * C'est la plus basse, elles ne se croisent donc jamais, même sur un seul point. `before` : réponse précédente, gardée à
 * 8 px près, sinon deux lieux à la même hauteur échangeraient leurs places pendant un glissement.
 */
export function tipBelow(a: Tip, b: Tip, before: number): number {
  const spare = before < 0 ? 4 : 12;
  if (Math.abs(a.u - b.u) >= (a.width + b.width) / 2 + spare || Math.abs(a.v - b.v) >= Math.max(a.height, b.height) + spare) return -1;
  if (Math.abs(a.v - b.v) <= 8) return before < 0 ? 1 : before;
  return b.v > a.v ? 1 : 0;
}

/** Zoom qui garde un tracé (couples x, y) autour de sa cible dans `view` cases (vue au zoom 1), sans dépasser `max`. */
export function zoomAround(x: number, z: number, points: ArrayLike<number>, view: number, max: number): number {
  let radius = 0;
  for (let i = 0; i + 1 < points.length; i += 2) {
    radius = Math.max(radius, Math.hypot(points[i] + 0.5 - x, points[i + 1] + 0.5 - z));
  }
  return Math.min(max, view / (2 * radius + 2));
}

/** Places (en cases) des colons d'une colonie, bétail exclu (`faction` 0 mais présent dans `animals`). */
function colonists(pawns: Int32Array, animals: Int32Array): { xs: number[]; zs: number[] } {
  const livestock = new Set<number>();
  for (let o = 0; o + ANIMAL_STRIDE <= animals.length; o += ANIMAL_STRIDE) livestock.add(animals[o]);
  const xs: number[] = [], zs: number[] = [];
  for (let o = 0; o + PAWN_STRIDE <= pawns.length; o += PAWN_STRIDE) {
    if (pawns[o + 10] !== FACTION.Colony || livestock.has(pawns[o])) continue;
    xs.push(pawns[o + 1] / FX_ONE);
    zs.push(pawns[o + 2] / FX_ONE);
  }
  return { xs, zs };
}

/** Centre des colons ; `null` sans colon, la caméra reste où elle est. */
export function colonyCenter(pawns: Int32Array, animals: Int32Array): { x: number; z: number } | null {
  const { xs, zs } = colonists(pawns, animals), mean = (list: number[]) => list.reduce((sum, v) => sum + v, 0) / list.length;
  return xs.length === 0 ? null : { x: mean(xs), z: mean(zs) };
}

/** Un groupe à cadrer entier : son milieu et ses demi-étendues, en cases. */
export interface Group { readonly x: number; readonly z: number; readonly halfX: number; readonly halfZ: number }

/** Tous les colons, puis sans le plus éloigné des autres, jusqu'au dernier : ce qu'il faut essayer de montrer, dans l'ordre. */
export function colonyGroups(pawns: Int32Array, animals: Int32Array): Group[] {
  const { xs, zs } = colonists(pawns, animals), groups: Group[] = [];
  while (xs.length) {
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    groups.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, halfX: (x1 - x0) / 2, halfZ: (z1 - z0) / 2 });
    const x = xs.reduce((sum, v) => sum + v, 0) / xs.length, z = zs.reduce((sum, v) => sum + v, 0) / zs.length;
    const far = xs.map((v, i) => Math.hypot(v - x, zs[i] - z)), last = far.indexOf(Math.max(...far));
    xs.splice(last, 1);
    zs.splice(last, 1);
  }
  return groups;
}
