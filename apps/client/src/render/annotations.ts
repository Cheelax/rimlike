import * as THREE from "three";
import type { Rect } from "../framing";

export const NOTE_WIDTH = 142;
export const NOTE_HEIGHT = 75;
export const SIDES = ["left", "right", "leftBelow", "rightBelow", "leftBeside", "rightBeside"] as const;
export type Side = typeof SIDES[number];
type Line = readonly [x: number, y: number, toX: number, toY: number];
/** Un nom déjà placé : son cartouche et le trait qui le relie à son porteur. */
export interface Placed { readonly box: Rect; readonly line: Line }
/** Un personnage dessiné, corps et tête à l'écran. */
export interface Person { readonly id: number; readonly body: Rect; readonly face: Rect; readonly colonist: boolean }
interface Crowd {
  readonly people: readonly Person[];
  /** Le porteur : son propre dessin ne gêne pas son nom. */
  readonly own: number;
  /** Place du nom à l'image d'avant, gardée tant qu'elle convient. `hold` : elle ou rien, corps dégagés. */
  readonly kept?: Side;
  readonly hold?: boolean;
  /** Pillard observé, sans portrait à l'écran : son nom reste, même sur un visage si rien d'autre n'est libre. */
  readonly urgent?: boolean;
}
/** Écart demandé à une place neuve, pas à celle déjà tenue : un voisin qui la frôle ne fait pas aller et venir le nom. */
const CLEARANCE = 4;
/** Marge de chaque bord entre l'image d'une tête et son dessin, qui en occupe 82 %. */
const MARGIN = 0.09;
const near = (a: Rect, b: Rect, by: number) => a.x < b.x + b.width + by && b.x < a.x + a.width + by && a.y < b.y + b.height + by && b.y < a.y + a.height + by;
/** Deux traits se coupent. */
const cross = (a: Line, b: Line): boolean => {
  const turn = ([x, y, toX, toY]: Line, u: number, v: number) => Math.sign((toX - x) * (v - y) - (toY - y) * (u - x));
  return turn(a, b[0], b[1]) !== turn(a, b[2], b[3]) && turn(b, a[0], a[1]) !== turn(b, a[2], a[3]);
};
/** Un trait passe sur un rectangle : il en coupe une diagonale, ou l'un de ses bouts est dedans. */
const over = (line: Line, { x, y, width, height }: Rect) => {
  const inside = (u: number, v: number) => u > x && u < x + width && v > y && v < y + height;
  return inside(line[0], line[1]) || inside(line[2], line[3]) || cross(line, [x, y, x + width, y + height]) || cross(line, [x, y + height, x + width, y]);
};
/** Un cartouche sans son ombre. */
const card = ({ x, y }: Rect): Rect => ({ x: x + 1, y, width: 104, height: 40 });
const shrink = ({ x, y, width, height }: Rect, by: number): Rect => ({ x: x + by, y: y + by, width: width - 2 * by, height: height - 2 * by });

/** Les cartouches gardent une taille écran fixe. Six places, dessus, dessous
 * puis à côté : d'abord sans toucher un personnage, sinon sans toucher le
 * visage d'un colon. Un trait ne coupe ni un autre nom, ni son trait, ni un
 * visage : on lirait le nom du voisin. Au-delà, l'étiquette est masquée : le
 * portrait donne déjà le nom. `blocked` : éléments de l'interface à ne pas recouvrir. */
export function placeNote(x: number, y: number, width: number, height: number, used: Placed[], gap = 0, blocked: readonly Rect[] = [],
  { people, own, kept, hold = false, urgent = false }: Crowd = { people: [], own: 0 }): Side | null {
  if (x < 0 || x > width || y < 0 || y > height || used.length >= 32) return null;
  const [first, other] = x < width / 2 ? ["left", "right"] as const : ["right", "left"] as const;
  const sides: Side[] = hold ? [] : [first, other, `${first}Below`, `${other}Below`, `${first}Beside`, `${other}Beside`];
  if (kept) sides.unshift(kept);
  const free = sides.map((side) => ({ side, box: noteBox(x, y, gap, side), line: noteLine(x, y, gap, side) })).filter(({ box }) =>
    box.y >= 84 && box.y + 44 <= height - 76 && box.x >= 8 && box.x + 106 <= width - 8
    && !used.some((u) => Math.abs(u.box.x - box.x) < 109 && Math.abs(u.box.y - box.y) < 43) && !blocked.some((b) => near(b, box, 0)));
  const clear = (part: "body" | "face") => free.find(({ side, box, line }) =>
    !used.some((u) => cross(u.line, line) || over(u.line, card(box)) || over(line, card(u.box)))
    && !people.some((p) => p.id !== own && ((part === "body" || p.colonist) && near(p[part], box, side === kept ? 0 : CLEARANCE)
      || p.colonist && over(line, shrink(p.face, side === kept ? p.face.width * MARGIN : 0)))));
  const found = clear("body") ?? (hold ? undefined : clear("face") ?? (urgent ? free[0] : undefined));
  if (!found) return null;
  used.push(found);
  return found.side;
}

/** Cartouche d'une étiquette à l'écran, ombre comprise. */
export function noteBox(x: number, y: number, gap: number, side: Side): Rect {
  return { x: side.startsWith("left") ? x - NOTE_WIDTH - gap : x + 36 + gap,
    y: side.endsWith("Below") ? y + 35 : side.endsWith("Beside") ? y - 20 : y - NOTE_HEIGHT, width: 106, height: 43 };
}

/** Trait du porteur au cartouche, tel que `paintNote` le dessine. */
export function noteLine(x: number, y: number, gap: number, side: Side): Line {
  const out = side.startsWith("left") ? -1 : 1, down = side.endsWith("Below") ? 1 : side.endsWith("Beside") ? 0 : -1;
  return [x + out * (gap + 3), y + down * 3, x + out * (gap + 37), y + down * 35];
}

/** Hauteur du colon dans l'image de l'étiquette, de bas (0) en haut (1) : le `center` du sprite. */
export const noteFoot = (side: Side) => side.endsWith("Below") ? 1 : side.endsWith("Beside") ? 1 - 20 / NOTE_HEIGHT : 0;

export function paintNote(name: string, action: string, hostile: boolean, side: Side): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = NOTE_WIDTH * 2;
  canvas.height = NOTE_HEIGHT * 2;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(2, 2);
  const left = side.startsWith("left");
  const below = side.endsWith("Below"), beside = side.endsWith("Beside");
  const x = left ? 1 : 37;
  const start = left ? NOTE_WIDTH - 3 : 3;
  const end = left ? 105 : 37;
  const foot = beside ? 20 : below ? 3 : 72;
  const ink = hostile ? "#991e18" : "#834018";
  ctx.beginPath();
  ctx.moveTo(start, foot);
  ctx.lineTo(end, beside ? 20 : below ? 35 : 40);
  ctx.strokeStyle = "#ffefd1";
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(start, foot, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.strokeStyle = "#fff6dc";
  ctx.stroke();
  if (below) ctx.translate(0, 35);
  ctx.fillStyle = "#3e2d1f5c";
  ctx.fillRect(x + 1, 3, 104, 40);
  ctx.fillStyle = "#f9efd6";
  ctx.fillRect(x, 0, 104, 40);
  ctx.fillStyle = ink;
  ctx.fillRect(x, 38, 104, 2);
  ctx.font = "600 12px Segoe UI, sans-serif";
  ctx.fillText(action, x + 7, 33, 91);
  ctx.fillStyle = hostile ? ink : "#28261d";
  ctx.font = "bold 16px Georgia, serif";
  ctx.fillText(name, x + 7, 18, 91);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Deux trames opposées restent différenciables sans perception des couleurs. */
export function hatch(growing: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = growing ? "#70461da0" : "#f7e5bba8";
  ctx.fillRect(0, 0, 96, 96);
  ctx.strokeStyle = growing ? "#482b18aa" : "#175665b0";
  ctx.lineWidth = 1.7;
  for (let x = -96; x <= 96; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, growing ? 0 : 96);
    ctx.lineTo(x + 96, growing ? 96 : 0);
    ctx.stroke();
  }
  ctx.strokeRect(0, 0, 96, 96);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
