import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { clearBand, COMPACT, hudRects } from "../src/ui/compact";

/** Faux HUD : une classe et un rectangle par élément. */
function hud(compact: boolean, items: Record<string, readonly [number, number, number, number]>, panel = false) {
  const elements = Object.entries(items).map(([name, [x, y, width, height]]) => ({
    name, style: { visibility: "" }, getBoundingClientRect: () => ({ x, y, width, height }),
  }));
  vi.stubGlobal("window", { matchMedia: () => ({ matches: compact }) });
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

  it("garde le même seuil dans les feuilles de style", () => {
    for (const file of ["colony", "fieldbook"]) {
      expect(readFileSync(new URL(`../src/ui/${file}.css`, import.meta.url), "utf8")).toContain("@media " + COMPACT + " {");
    }
  });
});
