import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { Renderer } from "../src/render/Renderer";
import { Fingers, Presses, tapSlop, throughButton } from "../src/touch";

const finger = (pointerId: number, isPrimary = false) => ({ pointerId, isPrimary, pointerType: "touch" });
const mouse = { pointerId: 1, isPrimary: true, pointerType: "mouse" };

describe("gestes au doigt sur la carte", () => {
  it("laisse un doigt tracer, et arrête tout dès le deuxième", () => {
    const fingers = new Fingers();
    expect(fingers.press(finger(10, true))).toBe(true);
    expect(fingers.press(finger(11))).toBe(false);
    // Un doigt levé sur deux : celui qui se repose fait encore partie du même geste.
    fingers.release(finger(10));
    expect(fingers.press(finger(12))).toBe(false);
    fingers.release(finger(11));
    fingers.release(finger(12));
    expect(fingers.press(finger(13, true))).toBe(true);
  });

  it("oublie un relâchement perdu et ne compte ni souris ni stylet", () => {
    const fingers = new Fingers();
    fingers.press(finger(10, true)); // jamais relâché
    expect(fingers.press(finger(20, true))).toBe(true);
    expect(fingers.press(mouse)).toBe(true);
    expect(fingers.press({ ...mouse, pointerType: "pen" })).toBe(true);
  });

  it("ignore le second appui d’une double-touche sur un bouton refermé, pas les gestes suivants", () => {
    const daller = { x: 200, y: 400, at: 1000 };
    expect(throughButton(daller, { x: 204, y: 398, at: 1180 })).toBe(true);
    expect(throughButton(daller, { x: 204, y: 398, at: 1600 })).toBe(false);
    expect(throughButton(daller, { x: 120, y: 400, at: 1180 })).toBe(false);
    expect(throughButton(null, daller)).toBe(false);
  });

  it("retient la seconde touche là où le bouton a cédé la place, puis rend la main", () => {
    const presses = new Presses();
    const at = (ms: number) => ({ x: 200, y: 170, at: ms });
    const tap = (ms: number, still = false) => presses.press(finger(ms, true), at(ms), false) || presses.click(at(ms), () => still);
    expect(tap(1000)).toBe(false); // Replier : le feuillet se ferme, la fiche du colon apparaît dessous
    expect(tap(1150)).toBe(true);
    // L'appui retenu ne prolonge pas l'attente.
    expect(tap(1510)).toBe(false);
  });

  it("laisse passer appuis répétés, bouton voisin et souris", () => {
    const presses = new Presses();
    const at = (ms: number, x = 200) => ({ x, y: 170, at: ms });
    presses.press(finger(1, true), at(1000), false);
    presses.click(at(1000), () => true); // bouton toujours sous le doigt : vitesse, quantité, Carte +
    expect(presses.press(finger(2, true), at(1120), false)).toBe(false);
    presses.click(at(1120), () => false);
    expect(presses.press(finger(3, true), at(1200, 240), false)).toBe(false);
    expect(presses.press(mouse, at(1200), false)).toBe(false);
  });

  it("portrait replié : le second appui, même lent, ne vide pas la sélection, puis la carte reprend la main", () => {
    const at = (ms: number, x = 80) => ({ x, y: 170, at: ms });
    const presses = new Presses();
    presses.press(mouse, at(1000), false);
    presses.click(at(1000), () => false, true);
    for (const ms of [1150, 1500, 1800, 2100]) expect(presses.portrait(at(ms)), `${ms}`).toBe(true);
    // Assez rapide, c'est un double-clic : la vue se centre.
    expect([1150, 1499, 1500].map((ms) => presses.through(at(ms)))).toEqual([true, true, false]);
    // Ailleurs, ou plus tard, la carte répond.
    expect(presses.portrait(at(1300, 110))).toBe(false);
    expect(presses.portrait(at(2200))).toBe(false);
    // Tout autre bouton garde le délai d'une double-touche.
    presses.click(at(3000), () => false);
    expect(presses.portrait(at(3100))).toBe(false);
    expect(presses.through(at(3600))).toBe(false);
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    expect(app).toContain('button.matches(".colonist-badge")))');
    // Le clic droit reste un ordre.
    expect(app).toContain("portrait = e.button === 0 && presses.portrait(tap);");
  });

  it("retient un second doigt sur l’interface pendant un geste sur la carte, pas avant ni après", () => {
    const presses = new Presses();
    const at = (ms: number) => ({ x: 60, y: 300, at: ms });
    expect(presses.press(finger(11), at(1000), true)).toBe(true);
    expect(presses.click(at(1010), () => true)).toBe(true); // le bouton touché ne s'active pas
    expect(presses.press(finger(12), at(3000), false)).toBe(false);
    expect(presses.click(at(3010), () => true)).toBe(false);
    // Un relâchement perdu ne condamne pas l'interface : le premier doigt de l'écran passe.
    expect(presses.press(finger(13, true), at(5000), true)).toBe(false);
  });

  it("tolère le tremblement d’un doigt, garde le seuil de la souris", () => {
    expect(tapSlop("touch")).toBeGreaterThan(tapSlop("mouse"));
    expect(tapSlop("mouse")).toBe(5);
  });

  it("trace à un doigt avec un outil, déplace et zoome à deux", () => {
    const view = { controls: {} as { touches?: object; mouseButtons?: { LEFT: unknown; RIGHT: unknown } }, updatePlacementGrid() {} };
    const pans = (on: boolean) => Renderer.prototype.setLeftDragPans.call(view as unknown as Renderer, on);
    pans(false);
    expect(view.controls.touches).toEqual({ ONE: null, TWO: THREE.TOUCH.DOLLY_PAN });
    expect(view.controls.mouseButtons).toMatchObject({ LEFT: null, RIGHT: THREE.MOUSE.PAN });
    pans(true);
    expect(view.controls.touches).toEqual({ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN });
    expect(view.controls.mouseButtons).toMatchObject({ LEFT: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN });
  });
});
