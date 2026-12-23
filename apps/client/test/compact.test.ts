import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { clearBand, COMPACT, hudRects } from "../src/ui/compact";

/** Faux HUD : une classe et un rectangle par élément. */
function hud(compact: boolean, items: Record<string, readonly [number, number, number, number]>, panel = false, sideways = false) {
  const elements = Object.entries(items).map(([name, [x, y, width, height]]) => ({
    name, style: { visibility: "" }, getBoundingClientRect: () => ({ x, y, width, height }),
  }));
  vi.stubGlobal("window", { matchMedia: (text: string) => ({ matches: text === COMPACT ? compact : sideways }) });
  vi.stubGlobal("getComputedStyle", (e: { style: object }) => e.style);
  vi.stubGlobal("document", {
    querySelector: () => (panel ? {} : null),
    querySelectorAll: (selector: string) => elements.filter((e) => selector.split(", ").includes("." + e.name)),
  });
  return elements;
}
afterEach(() => vi.unstubAllGlobals());

const desk = { toast: [872, 147, 178, 36], "command-dock": [285, 828, 870, 58], minimap: [1336, 692, 88, 112] } as const;

describe("interface évitée par les étiquettes de la carte", () => {
  it("compte les messages et les commandes au bureau, pas le reste du HUD", () => {
    hud(false, desk);
    expect(hudRects().map((r) => r.x)).toEqual([872, 285]);
  });

  it("compte aussi la minicarte sur petit écran", () => {
    hud(true, desk);
    expect(hudRects().map((r) => r.x)).toEqual([872, 285, 1336]);
  });

  it("cache un message sous un feuillet, seulement sur petit écran et sans panneau ouvert", () => {
    const over = { "first-steps": [8, 155, 374, 300], toast: [10, 430, 218, 60] } as const;
    for (const [compact, panel, expected] of [[true, false, "hidden"], [false, false, ""], [true, true, ""]] as const) {
      const toast = hud(compact, over, panel)[1];
      toast.style.visibility = "hidden"; // reste d'une lecture précédente
      hudRects();
      expect(toast.style.visibility).toBe(expected);
    }
  });
});

describe("téléphone couché, alarme, annonce, consigne et « Premiers pas » ensemble", () => {
  it("cache un message qui monterait sur les portraits, pas téléphone debout", () => {
    const over = { "colonist-bar": [8, 108, 336, 54], toast: [8, 140, 120, 34] } as const;
    for (const [sideways, expected] of [[true, "hidden"], [false, ""]] as const) {
      const toast = hud(true, over, false, sideways)[1];
      hudRects();
      expect(toast.style.visibility).toBe(expected);
    }
  });

  it("garde la rangée, la consigne et un message sous les portraits, et « Premiers pas » utilisable", () => {
    const css = readFileSync(new URL("../src/ui/fieldbook.css", import.meta.url), "utf8");
    const rules = css.slice(css.indexOf("@media (max-height: 500px) and (min-width: 561px) {"));
    const number = (pattern: RegExp) => Number(pattern.exec(rules)?.[1]);
    const roof = number(/--roof: (\d+)px/), hint = number(/--hint: (\d\d)px/);
    // À 667 × 390 : alarme de 72 px sur quatre lignes, annonce de 50, rangée de 48, message de 34.
    const height = 390, alerts = 72 + 5 + 50 + 5;
    expect(height - 65 - 48 - hint - 34).toBeGreaterThanOrEqual(roof);
    // À gauche, l'alarme et l'annonce remontaient sous les portraits.
    expect(height - 65 - 48 - alerts).toBeLessThan(roof);
    // En haut à droite, « Premiers pas » garde son titre, son bouton et de quoi défiler.
    expect(rules).toContain(":not(:has(.traveler, .beacon-page, .aid-panel, .has-panel)) .status-alerts { position: fixed; top: 60px; right: 8px;");
    expect(rules).toContain("max-height: calc(100dvh - 120px - var(--alerts, 0px))");
    expect(height - 120 - alerts).toBeGreaterThan(44 + 52);
  });
});

describe("carte libre à côté des feuillets", () => {
  /** `sideways` : téléphone couché, feuillets à droite. */
  function screen(sideways: boolean, open: readonly DOMRect[], sheets = open) {
    const box = (r: object) => ({ getBoundingClientRect: () => r });
    vi.stubGlobal("window", {
      innerHeight: sideways ? 390 : 667,
      matchMedia: (text: string) => ({ matches: text === COMPACT || sideways }),
    });
    vi.stubGlobal("document", {
      querySelector: (s: string) => box(s === ".resource-strip" ? { bottom: 104 } : { top: sideways ? 283 : 538 }),
      querySelectorAll: (s: string) => (s.includes("data-open") ? open : sheets).map(box),
    });
  }
  const at = (left: number, bottom: number) => ({ left, bottom }) as DOMRect;

  it("garde la gauche téléphone couché, le bas téléphone debout", () => {
    screen(true, [at(476, 330)]);
    expect(clearBand()).toEqual([104, 283, 476]);
    screen(false, [at(8, 455)]);
    expect(clearBand()).toEqual([455, 538]);
  });

  it("rend toute la carte quand il ne reste qu’une languette, téléphone couché", () => {
    screen(true, [], [at(476, 120)]);
    expect(clearBand()).toBeNull();
  });

  it("loge « Carte − » sous la barre des colons et le globe entier à côté de son panneau, téléphone couché", () => {
    const read = (file: string) => readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
    const number = (text: string, pattern: RegExp) => Number(pattern.exec(text)?.[1]);
    const css = read("ui/fieldbook.css"), globe = read("render/GlobeRenderer.ts");
    const height = 390;
    // 60 px sous la minicarte, 62 px de bouton et de cadre ; la barre finit à 162 px.
    const map = height - number(css, /--map: clamp\(64px, 100dvh - (\d+)px, 136px\)/);
    expect(height - 60 - 62 - map).toBeGreaterThan(162);
    const fov = number(globe, /PerspectiveCamera\((\d+),/), distance = number(globe, /START_DISTANCE = ([\d.]+)/);
    const diameter = height * Math.tan(Math.asin(1 / distance)) / Math.tan(fov * Math.PI / 360);
    for (const width of [667, 844]) {
      const panel = Math.min(320, width * number(css, /--world: min\(320px, (\d+)vw\)/) / 100);
      expect(width - panel - 8).toBeGreaterThan(diameter);
    }
  });

  it("garde le même seuil dans les feuilles de style", () => {
    for (const file of ["colony", "fieldbook"]) {
      expect(readFileSync(new URL(`../src/ui/${file}.css`, import.meta.url), "utf8")).toContain("@media " + COMPACT + " {");
    }
  });
});
