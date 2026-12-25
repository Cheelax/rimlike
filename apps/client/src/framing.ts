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

/** Élévation de la caméra au-dessus du sol, en radians. */
export const CAMERA_ELEVATION = (55 * Math.PI) / 180;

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
export function roomAt(u: number, v: number, width: number, height: number, blocked: readonly Rect[]): number {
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

/** Zoom qui garde un tracé (couples x, y) autour de sa cible dans `view` cases (vue au zoom 1), sans dépasser `max`. */
export function zoomAround(x: number, z: number, points: ArrayLike<number>, view: number, max: number): number {
  let radius = 0;
  for (let i = 0; i + 1 < points.length; i += 2) {
    radius = Math.max(radius, Math.hypot(points[i] + 0.5 - x, points[i + 1] + 0.5 - z));
  }
  return Math.min(max, view / (2 * radius + 2));
}

/**
 * Centre (en cases) des colons d'une colonie, bétail exclu (`faction` 0 mais
 * présent dans `animals`) ; `null` sans colon, la caméra reste où elle est.
 */
export function colonyCenter(pawns: Int32Array, animals: Int32Array): { x: number; z: number } | null {
  const livestock = new Set<number>();
  for (let o = 0; o + ANIMAL_STRIDE <= animals.length; o += ANIMAL_STRIDE) livestock.add(animals[o]);
  let x = 0, z = 0, n = 0;
  for (let o = 0; o + PAWN_STRIDE <= pawns.length; o += PAWN_STRIDE) {
    if (pawns[o + 10] !== FACTION.Colony || livestock.has(pawns[o])) continue;
    x += pawns[o + 1];
    z += pawns[o + 2];
    n++;
  }
  return n === 0 ? null : { x: x / n / FX_ONE, z: z / n / FX_ONE };
}
