import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { Renderer } from "../src/render/Renderer";
import { Presses, tapSlop, throughButton } from "../src/touch";

const finger = (pointerId: number, isPrimary = false) => ({ pointerId, isPrimary, pointerType: "touch" });
const mouse = { pointerId: 1, isPrimary: true, pointerType: "mouse" };

describe("gestes au doigt sur la carte", () => {
  it("un second doigt ne trace ni ne choisit rien, même si le premier est sur l’interface", () => {
    // Le navigateur sait seul où sont tous les doigts : celui de l'interface n'arrive jamais à la carte.
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8").replaceAll("\r\n", "\n");
    expect(app).toMatch(/if \(!e\.isPrimary \|\| presses\.through\(tap\) \|\| portrait\) \{\n        dropGesture\(\);/);
    // Refusé avant que le geste existe : aucun ordre ne peut partir au relâchement.
    const press = app.slice(app.indexOf('on(host, "pointerdown"'), app.indexOf('on(host, "pointermove"'));
    expect(press.indexOf("!e.isPrimary")).toBeLessThan(press.indexOf("down = { x: e.clientX"));
    const world = readFileSync(new URL("../src/WorldScreen.tsx", import.meta.url), "utf8").replaceAll("\r\n", "\n");
    expect(world).toMatch(/onPointerDown = \(e: PointerEvent\) => \{\n      if \(!e\.isPrimary\) \{\n        down = null;[^\n]*\n        return;/);
  });

  describe("doigt posé sur la carte, bouton venu dessous entre-temps", () => {
    const at = (ms: number, x = 199, y = 699) => ({ x, y, at: ms });

    it("retient le clic natif et le focus, puis laisse le bouton répondre", () => {
      const presses = new Presses();
      presses.onMap(finger(1, true), at(1000));
      expect(presses.held).toBe(true); // « mousedown » : le chantier ne prend pas le clavier
      expect(presses.click(at(1090), () => true)).toBe(true); // ni ne se déplie
      expect(presses.press(finger(2, true), at(1700), false)).toBe(false);
      expect(presses.click(at(1790), () => true)).toBe(false);
    });

    it("retient aussi la seconde touche d’une double touche, pas un autre bouton", () => {
      const presses = new Presses();
      presses.onMap(finger(1, true), at(1000));
      expect(presses.press(finger(2, true), at(1150), false)).toBe(true);
      expect(presses.click(at(1200), () => true)).toBe(true);
      expect(presses.press(finger(3, true), at(1300, 199, 760), false)).toBe(false);
    });

    it("ne retient jamais la souris, et abandonne l’appui rendu à un personnage", () => {
      const presses = new Presses();
      presses.onMap(mouse, at(1000));
      expect(presses.held).toBe(false);
      expect(presses.press(mouse, at(1100), false)).toBe(false);
      presses.press(finger(4, true), at(3000), false, 23);
      presses.onMap(finger(5), at(3050, 80)); // second doigt sur la carte
      expect(presses.release(finger(4), at(3100))).toBeNull();
    });

    it("est branché sur la carte, l’appui, le focus et le clic", () => {
      const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
      expect(app).toContain("presses.onMap(e, tap);");
      expect(app).toContain('for (const type of ["pointerdown", "mousedown", "click"] as const)');
      expect(app).toContain("if (!presses.held) return;");
    });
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

  describe("doigt posé sur un personnage, donné par le navigateur à l’alerte voisine", () => {
    const raider = 23;
    const at = (ms: number, x = 301, y = 213) => ({ x, y, at: ms });

    it("choisit ce personnage au relâchement, une fois, et retient le clic de l’alerte", () => {
      const presses = new Presses();
      expect(presses.press(finger(5, true), at(1000), false, raider)).toBe(true);
      expect(presses.release(finger(5), at(1080, 306, 219))).toBe(raider);
      expect(presses.release(finger(5), at(1080))).toBeNull();
      // Le clic arrive ensuite, déplacé dans l'alerte : elle ne s'ouvre pas.
      expect(presses.click(at(1085, 301, 223), () => true)).toBe(true);
      // Appui suivant, sur l'alerte elle-même : elle répond.
      expect(presses.press(finger(6, true), at(1200, 301, 235), false, null)).toBe(false);
      expect(presses.release(finger(6), at(1260, 301, 235))).toBeNull();
      expect(presses.click(at(1265, 301, 235), () => true)).toBe(false);
    });

    it("ne choisit rien si le doigt glisse, si un autre se pose ou si le geste est repris", () => {
      const presses = new Presses();
      const press = (id: number) => presses.press(finger(id, true), at(id * 1000), false, raider);
      press(1);
      expect(presses.release(finger(1), at(1100, 314))).toBeNull();
      press(2);
      presses.onMap(finger(3), at(2100)); // second doigt sur la carte
      expect(presses.release(finger(2), at(2200))).toBeNull();
      press(4); // jamais relâché : le système a repris le geste
      expect(presses.press(finger(5, true), at(5000), false)).toBe(false);
      expect(presses.release(finger(5), at(5100))).toBeNull();
    });

    it("laisse la souris, le second doigt et les appuis répétés sur un bouton", () => {
      const presses = new Presses();
      expect(presses.press(mouse, at(1000), false, raider)).toBe(false);
      expect(presses.release(mouse, at(1050))).toBeNull();
      expect(presses.press(finger(7), at(2000), false, raider)).toBe(false);
      presses.press(finger(8, true), at(3000, 301, 220), false);
      presses.click(at(3010, 301, 220), () => true); // l'alerte vient d'être pressée et n'a pas bougé
      expect(presses.press(finger(9, true), at(3200), false, raider)).toBe(false);
    });

    it("ne vaut que pour l’outil de sélection, au point réel du doigt, et n’envoie aucun ordre", () => {
      const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8").replaceAll("\r\n", "\n");
      expect(app).toContain(`const onMap = toolRef.current === "select" && !pickCamp.current && !igniteArmedRef.current
          && host.contains(document.elementFromPoint(tap.x, tap.y));`);
      const lift = app.slice(app.indexOf("const pawn = presses.release("), app.indexOf("host.click();"));
      expect(lift).toContain("inspectClick(renderer.pickTile(e.clientX, e.clientY), pawn);");
      expect(lift).not.toMatch(/issue\(|focusPawn|focusClear/);
    });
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
