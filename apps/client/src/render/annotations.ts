import * as THREE from "three";
import { overlaps, type Rect } from "../framing";

export const NOTE_WIDTH = 142;
export const NOTE_HEIGHT = 75;
export type Side = "left" | "right" | "leftBelow" | "rightBelow";
type Box = { x: number; y: number };

/** Les cartouches gardent une taille écran fixe. Essayer l'autre côté avant
 * de masquer une étiquette en cas de foule ou en bord de carte. `blocked` :
 * éléments de l'interface à ne pas recouvrir. */
export function placeNote(x: number, y: number, width: number, height: number, used: Box[], gap = 0, blocked: readonly Rect[] = []): Side | null {
  if (x < 0 || x > width || y < 0 || y > height || used.length >= 32) return null;
  const preferred = x < width / 2 ? "left" : "right";
  for (let i = 0; i < 4; i++) {
    const top = i < 2 ? y - NOTE_HEIGHT : y + 35;
    if (top < 84 || top + 44 > height - 76) continue;
    const side = i % 2 === 0 ? preferred : preferred === "left" ? "right" : "left";
    const start = side === "left" ? x - NOTE_WIDTH - gap : x + 36 + gap;
    if (start < 8 || start + 106 > width - 8) continue;
    if (used.some(b => Math.abs(b.x - start) < 109 && Math.abs(b.y - top) < 43)) continue;
    if (blocked.some(b => overlaps(b, { x: start, y: top, width: 106, height: 43 }))) continue;
    used.push({ x: start, y: top });
    if (i < 2) return side;
    return side === "left" ? "leftBelow" : "rightBelow";
  }
  return null;
}

export function paintNote(name: string, action: string, hostile: boolean, side: Side): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = NOTE_WIDTH * 2;
  canvas.height = NOTE_HEIGHT * 2;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(2, 2);
  const left = side.startsWith("left");
  const below = side.endsWith("Below");
  const x = left ? 1 : 37;
  const start = left ? NOTE_WIDTH - 3 : 3;
  const end = left ? 105 : 37;
  const foot = below ? 3 : 72;
  const ink = hostile ? "#991e18" : "#834018";
  ctx.beginPath();
  ctx.moveTo(start, foot);
  ctx.lineTo(end, below ? 35 : 40);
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
