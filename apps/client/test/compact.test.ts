import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { clearBand, COMPACT, foldsFor, GUIDE_ROOM, hudRects } from "../src/ui/compact";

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

  it("laisse l'urgence lisible à côté d'un panneau : le message cède", () => {
    const toast = hud(true, { "status-alarm": [8, 126, 283, 79], toast: [8, 108, 200, 34] }, true, true)[1];
    hudRects();
    expect(toast.style.visibility).toBe("hidden");
  });
});

describe("partage de la hauteur sur petit écran", () => {
  const css = readFileSync(new URL("../src/ui/fieldbook.css", import.meta.url), "utf8");
  const colony = readFileSync(new URL("../src/ui/colony.css", import.meta.url), "utf8");
  const sideways = css.slice(css.indexOf("@media (max-height: 500px) and (min-width: 561px) {"));
  // Hauteurs relevées à l'écran, avec les 5 px d'écart : urgence sur quatre lignes, annonce, consigne « Lit ».
  const ALARM = 84, HELD = 55, HINT = 69, BASILE = 50;
  const all = [0, HELD, ALARM, ALARM + HELD].flatMap((alerts) => [0, HINT].map((hint) => ({ alerts, hint, row: BASILE })));
  const couched = [[568, 320], [640, 360], [740, 360], [667, 375], [667, 390], [844, 390]] as const;

  it("téléphone couché : tout ce qui reste affiché tient entre le haut et la barre de commandes", () => {
    for (const [, window] of couched) for (const h of all) for (const beside of [false, true]) {
      const { folds, room } = foldsFor({ window, ...h }, true, beside, false);
      const roof = folds.includes("resources") ? 56 : folds.includes("portraits") ? 104 : 162;
      const hint = folds.includes("hint") ? 0 : h.hint;
      // Même calcul que `.status-stack` : la rangée de Basile entière, sous les alertes qui sont à gauche.
      expect(window - 65 - roof - hint, `${window} ${JSON.stringify(h)} ${beside}`).toBeGreaterThanOrEqual((beside ? h.alerts : 0) + BASILE);
      if (beside) continue;
      // Rien n'est à droite : la consigne reste lisible, le guide a sa place ou se réduit à une ligne qui tient.
      expect(folds).not.toContain("hint");
      expect(folds.includes("guide") || room >= GUIDE_ROOM).toBe(true);
      expect(room).toBeGreaterThanOrEqual(56);
    }
  });

  it("ne replie rien sans nécessité et rend tout quand la place revient", () => {
    for (const [, window] of couched) expect(foldsFor({ window, alerts: 0, hint: 0, row: BASILE }, true, false, false).folds).toEqual([]);
    expect(foldsFor({ window: 320, alerts: 0, hint: HINT, row: BASILE }, true, false, false).folds).toEqual(["portraits"]);
    expect(foldsFor({ window: 320, alerts: 0, hint: 0, row: BASILE }, true, false, false, "portraits guide").folds).toEqual([]);
  });

  it("ne clignote pas quand l'urgence gagne ou perd une ligne", () => {
    const guide = (alerts: number, before: string) => foldsFor({ window: 375, alerts, hint: 0, row: BASILE }, true, false, false, before).folds.join(" ");
    expect(guide(ALARM, "")).toBe("guide");
    expect(guide(ALARM - 15, "guide")).toBe("guide");
    expect(guide(0, "guide")).toBe("");
  });

  it("téléphone debout : « Premiers pas » s'arrête au-dessus de la consigne « Lit »", () => {
    for (const window of [667, 844]) for (const h of all) {
      const { folds, room } = foldsFor({ window, ...h }, false, false, true);
      const hintTop = window - 87 - h.alerts - h.row - h.hint;
      const bottom = 221 + (folds.includes("guide") ? 56 : Math.min(Math.max(172, window - 495), room));
      expect(bottom).toBeLessThanOrEqual(hintTop);
    }
    expect(foldsFor({ window: 667, alerts: ALARM + HELD, hint: HINT, row: BASILE }, false, false, true).folds).toEqual(["guide"]);
    expect(foldsFor({ window: 844, alerts: ALARM + HELD, hint: 0, row: BASILE }, false, false, true).folds).toEqual([]);
  });

  it("garde les repères des feuilles de style", () => {
    for (const [fold, roof] of [["portraits", 104], ["resources", 56]] as const) {
      expect(sideways).toContain(`:root[data-fold~="${fold}"] body { --roof: ${roof}px; }`);
    }
    expect(sideways).toContain("body { --roof: 162px; --panel-top: 60px; }");
    expect(sideways).toContain("max-height: calc(100dvh - 65px - var(--roof) - var(--hint, 0px))");
    expect(sideways).toContain("max-height: calc(100dvh - 120px - var(--alerts, 0px))");
    expect(css).toContain("max-height: min(max(172px, calc(100dvh - 495px)), var(--guide-room, 100dvh))");
    expect(css).toContain(".tool-hint { bottom: calc(87px + var(--status-height, 47px)); }");
    // Couché, le bouton de l'étape suit le texte au lieu de le couvrir.
    expect(sideways).toContain(".first-steps-do { position: static; }");
  });

  it("garde l'urgence au-dessus des panneaux, qui commencent dessous", () => {
    expect(colony).toContain("body:has(.has-panel) .status-alerts { position: fixed; top: var(--panel-top);");
    expect(colony).toContain("top: calc(var(--panel-top) + var(--panel-alerts, 0px))");
    expect(sideways).toContain("body:has(.has-panel):not(:has(.work-panel, .trade-panel)) { --panel-alerts: 0px; }");
  });

  it("ne met aucun ordre de secours dans la rangée d'un petit écran", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    expect(app.match(/\borders\}/g)).toEqual(["orders}"]);
    expect(app).toContain("{!compact && orders}");
    const alerts = app.slice(app.indexOf("const alerts = <>"), app.indexOf("const hunger ="));
    expect(alerts).not.toMatch(/encode|sendSupport/);
    // La fiche dit la conséquence juste avant le bouton de remplacement.
    const warning = app.indexOf("sera abandonné. Gain incertain"), order = app.lastIndexOf("encodeReplaceMedic(");
    expect(warning).toBeGreaterThan(0);
    expect(order).toBeGreaterThan(warning);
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
