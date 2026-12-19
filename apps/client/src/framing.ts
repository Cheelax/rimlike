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
