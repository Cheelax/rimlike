import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { clearBand, COMPACT, deskFoldsFor, fitHud, foldsFor, GUIDE_ROOM, GUIDE_TAB, hudRects } from "../src/ui/compact";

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

  it("laisse lire le titre d'un panneau large : le message cède", () => {
    const toast = hud(true, { "panel-title": [20, 118, 528, 60], toast: [8, 108, 200, 34] }, true, true)[1];
    hudRects();
    expect(toast.style.visibility).toBe("hidden");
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

  it("téléphone debout : le titre du guide est entier au-dessus de la consigne et des alertes, ou caché", () => {
    for (let window = 320; window <= 900; window += 8) for (const h of all) {
      const { folds } = foldsFor({ window, ...h, guide: GUIDE_TAB }, false, false, true);
      if (folds.includes("tab") || !folds.includes("guide")) continue;
      const top = folds.includes("resources") ? 107 : folds.includes("portraits") ? 155 : 221;
      const below = window - 87 - h.alerts - h.row - (folds.includes("hint") ? 0 : h.hint);
      expect(top + GUIDE_TAB, `${window} ${JSON.stringify(h)}`).toBeLessThanOrEqual(below);
    }
    const busy = { alerts: ALARM + HELD, hint: HINT, row: BASILE, guide: GUIDE_TAB };
    const folds = (window: number, before = "") => foldsFor({ window, ...busy }, false, false, true, before).folds;
    // 360 × 568 : les portraits cèdent leur place, la consigne et les ressources restent.
    expect(folds(568)).toEqual(["portraits", "guide"]);
    expect(folds(568, "portraits guide")).toEqual(["portraits", "guide"]);
    expect(folds(480)).toEqual(["portraits", "hint", "resources", "guide"]);
    expect(folds(320)).toContain("tab");
    // L'alerte passée, tout revient.
    expect(foldsFor({ ...busy, window: 568, alerts: 0, hint: 0 }, false, false, true, "portraits guide").folds).toEqual([]);
    // Guide masqué par le joueur : rien ne se replie pour lui.
    expect(foldsFor({ ...busy, window: 568, guide: 0 }, false, false, true).folds).toEqual(["guide"]);
  });

  it("téléphone couché : le titre du guide tient toujours aux tailles prises en charge", () => {
    for (const [, window] of couched) for (const h of all) {
      expect(foldsFor({ window, ...h, guide: GUIDE_TAB }, true, false, false).folds).not.toContain("tab");
    }
  });

  it("n'écrase jamais le titre du guide et le monte à la place libérée", () => {
    expect(css).toContain("body .first-steps.guide-tab { max-height: none; }");
    const narrow = css.slice(css.indexOf("Jamais plus bas que les étiquettes et alertes"));
    expect(narrow).toContain(`:root[data-fold~="portraits"] .first-steps.guide-tab { top: 155px; }`);
    expect(narrow).toContain(`:root[data-fold~="resources"] .first-steps.guide-tab { top: 107px; }`);
    // Ouvert : 107 + (hauteur - 194 - pile) s'arrête 5 px au-dessus de la pile, posée à 82 px du bas.
    expect(narrow).toContain("inset: 107px 8px auto; width: auto; max-height: calc(100dvh - 194px - var(--status-height, 47px))");
  });

  it("laisse au-dessus du tiroir la place de l'urgence", () => {
    // Barre, son écart au bas de l'écran et les 10 px qui la séparent du tiroir.
    const drawers = [...(colony + css).matchAll(/\.command-drawer \{ max-height: calc\(100dvh - (\d+)px\)/g)].map((m) => Number(m[1]));
    expect(drawers).toEqual([190, 190, 126]);
    // Debout, l'urgence prend jusqu'à cinq lignes à 8 px du haut ; couchée, deux sur toute la largeur.
    expect(190 - (8 + 58 + 10)).toBeGreaterThanOrEqual(8 + 95);
    expect(126 - (4 + 52 + 10)).toBeGreaterThanOrEqual(8 + 48);
    const last = css.slice(css.lastIndexOf("@media " + COMPACT + " {"));
    expect(last).toContain(".status-stack { z-index: 11; }");
    expect(last).toContain(".status-alerts { position: fixed; inset: 8px 8px auto;");
    expect(colony).toContain("body:has(.command-drawer) .colony-status > .vital { position: fixed; top: 12px; left: 16px; }");
  });

  it("écran étroit : l'en-tête laisse entiers le menu et la météo", () => {
    const [, title] = /grid-template-columns: minmax\((\d+)px, 1fr\) minmax\(0, auto\) auto; gap: 5px 7px/.exec(colony)!.map(Number);
    expect(colony).toContain(".time-controls button { flex: 1 1 30px; min-width: 0; }");
    // Marges, cadre et écarts, titre, menu : il reste environ 23 px par vitesse à 320 px.
    expect((320 - 16 - 22 - 14 - title - 36 - 7) / 6).toBeGreaterThanOrEqual(23);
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

describe("grand écran : feuillets et rangée du bas", () => {
  const css = readFileSync(new URL("../src/ui/fieldbook.css", import.meta.url), "utf8");
  const colony = readFileSync(new URL("../src/ui/colony.css", import.meta.url), "utf8");
  // Une, deux puis trois lignes d'étiquettes, d'après une capture à 1024 × 768.
  const LINES = [48, 101, 154];
  /** Haut et hauteur de la page de gauche, comme dans la feuille de style. */
  const page = (window: number, row: number) => {
    const folds = deskFoldsFor(window, row);
    const top = folds.includes("resources") ? 88 : folds.includes("portraits") ? 135 : 200;
    return { folds, top, height: window - top - Math.max(185, 104 + row) };
  };

  it("la page de gauche s'arrête au-dessus de la rangée, sur une à trois lignes", () => {
    for (let window = 501; window <= 1000; window++) for (const row of LINES) {
      const { top, height } = page(window, row);
      expect(top + height, `${window} ${row}`).toBeLessThanOrEqual(window - 96 - row - 8);
      // Jamais sous le plancher de la feuille de style, ni moins haute qu'avant sauf si elle a déjà 200 px.
      expect(height, `${window} ${row}`).toBeGreaterThanOrEqual(Math.min(200, window - 385));
      expect(height).toBeGreaterThanOrEqual(96);
    }
  });

  it("ne change rien sur une ligne, ne replie les portraits que si la page manque de place", () => {
    for (const window of [501, 600, 720, 768, 900]) expect(page(window, 48)).toEqual({ folds: [], top: 200, height: window - 385 });
    for (const window of [720, 768, 900]) expect(page(window, 101).folds).toEqual([]);
    expect(page(600, 101)).toEqual({ folds: ["portraits"], top: 135, height: 260 });
  });

  it("garde les repères des feuilles de style", () => {
    const desk = css.slice(css.indexOf("/* Grand écran : la rangée du bas"), css.indexOf("/* Petit écran : App"));
    expect(colony).toContain(".colony-status { position: fixed; bottom: 96px; left: 20px;");
    expect(desk).toContain(":root { --page-top: 200px; }");
    expect(desk).toContain(`:root[data-fold~="portraits"] { --page-top: 135px; }`);
    expect(desk).toContain(`:root[data-fold~="resources"] { --page-top: 88px; }`);
    expect(desk).toContain("calc(100dvh - var(--page-top) - max(185px, 104px + var(--status-height, 47px)))");
    // Haut de chaque feuillet, puis 104 px sous lui : l'écart de 8 px et les 96 px de la rangée.
    for (const top of [205, 170]) {
      expect(desk).toContain(` .first-steps { max-height: max(96px, calc(100dvh - ${top + 104}px - var(--status-height, 47px))); }`);
    }
    for (const [rule, top, least] of [["inset: 196px 18px", 196, 119], ["top: 140px", 140, 115]] as const) {
      expect(css).toContain(rule);
      expect(desk).toContain(`.first-steps.traveler { max-height: max(96px, calc(100dvh - ${top}px - max(${least}px, 104px + var(--status-height, 47px)))); }`);
    }
    for (const [top, before] of [[202, 370], [180, 290]]) {
      expect(colony).toContain(`top: ${top}px; max-height: calc(100dvh - ${before}px)`);
      expect(desk).toContain(`.first-steps.aid-panel { max-height: max(96px, calc(100dvh - max(${before}px, ${top + 104}px + var(--status-height, 47px)))); }`);
    }
    // La fenêtre où le carnet de droite, large de 312 px, commence avant la fin de la rangée.
    expect(920 - 18 - 312).toBeGreaterThanOrEqual(20 + 560 + 8);
  });

  it("l'urgence posée sur l'en-tête a un fond opaque, survolée ou non", () => {
    expect(colony).toMatch(/body:has\(\.command-drawer\) \.colony-status > \.vital \{ background: #[0-9a-f]{6}; \}/);
    expect(colony).toMatch(/body:has\(\.command-drawer\) \.colony-status > \.vital:hover \{ background: #[0-9a-f]{6}; \}/);
  });
});

describe("mesure du HUD", () => {
  /** Faux écran : hauteurs des alertes et de la rangée, nombre d'étiquettes, page de gauche. */
  function screen(at: { compact?: boolean; width: number; height: number; alerts?: number; row: number; tags?: number; vital?: boolean; page?: string; reminder?: boolean; guide?: boolean }) {
    const style = new Map<string, string>(), dataset: Record<string, string> = {};
    const state = { ...at };
    const row = {
      get scrollHeight() { return state.row; }, offsetHeight: 0, clientHeight: 0,
      get childElementCount() { return state.tags ?? 3; }, querySelector: () => (state.vital ? {} : null),
    };
    vi.stubGlobal("window", {
      get innerWidth() { return state.width; }, get innerHeight() { return state.height; },
      matchMedia: (text: string) => ({ matches: text === COMPACT && !!state.compact }),
    });
    vi.stubGlobal("document", {
      documentElement: { dataset, style: { setProperty: (name: string, value: string) => style.set(name, value) } },
      querySelectorAll: (s: string) => (s === ".status-alarm" && state.alerts ? [{ offsetHeight: state.alerts - 5 }] : []),
      querySelector: (s: string) => s === ".status-stack > .colony-status" ? row
        : s === ".status-stack" ? { offsetHeight: (state.alerts ?? 0) + state.row }
          : s === ".beacon-page:not(.frost-return)" ? (state.page ? { getAttribute: () => state.page } : null)
            : s === ".meal-return, .frost-return" ? (state.reminder ? {} : null)
              : s.startsWith(".first-steps:not(") ? (state.guide ? {} : null) : null,
    });
    return (next: Partial<typeof at> = {}) => {
      Object.assign(state, next);
      fitHud();
      return [dataset.fold, style.get("--status-height")];
    };
  }

  it("grand écran : la place suit la rangée sans suivre un texte qui change chaque seconde", () => {
    const fit = screen({ width: 1024, height: 600, row: 48, page: "Premier panier" });
    expect(fit()).toEqual(["", "48px"]);
    expect(fit({ vital: true, tags: 5, row: 101 })).toEqual(["portraits", "101px"]);
    // Le délai perd un chiffre, puis le raid s'efface : rien ne bouge pendant l'urgence.
    for (const next of [{ row: 48 }, { row: 101 }, { row: 48, tags: 4 }]) expect(fit(next)).toEqual(["portraits", "101px"]);
    // Une ligne de plus est prise tout de suite.
    expect(fit({ row: 154 })).toEqual(["portraits", "154px"]);
    // L'urgence passée, la page fermée ou la fenêtre changée, tout revient.
    expect(fit({ vital: false, row: 48 })).toEqual(["", "48px"]);
    expect(fit({ vital: true, row: 101 })).toEqual(["portraits", "101px"]);
    expect(fit({ page: undefined, row: 48 })).toEqual(["", "48px"]);
    expect(fit({ height: 768, row: 101, page: "Premier panier" })).toEqual(["", "101px"]);
  });

  it("grand écran : la page ne monte pas sous un rappel posé près de l'en-tête", () => {
    expect(screen({ width: 1024, height: 600, row: 101, vital: true, page: "Passage", reminder: true })()).toEqual(["", "101px"]);
  });

  it("360 × 568 : les portraits reviennent dès « Masquer », sans osciller", () => {
    // Urgence, annonce, consigne et étiquettes de Basile : 16 px libres sous les portraits.
    const fit = screen({ compact: true, width: 360, height: 568, alerts: 194, row: 50, guide: true });
    expect(fit()[0]).toBe("portraits guide");
    expect(fit()[0]).toBe("portraits guide");
    expect(fit({ guide: false })[0]).toBe("guide");
    // L'urgence gagne puis perd une ligne : un seul repli, puis stable.
    expect(fit({ alerts: 209 })[0]).toBe("guide");
    expect(fit({ alerts: 224 })[0]).toBe("portraits guide");
    for (const alerts of [209, 224, 209]) expect(fit({ alerts })[0]).toBe("portraits guide");
    expect(fit({ alerts: 0 })[0]).toBe("");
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
