import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Renderer } from "../src/render/Renderer";
import { Fingers, tapSlop, throughButton } from "../src/touch";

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
