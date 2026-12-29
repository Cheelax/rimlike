import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ColonistBar } from "../src/ColonistBar";
import { CHOICE, ENDED, frontSheet, heldSheet, type SheetId } from "../src/encounters";
import { cross, drawnBox, over, overlaps, placeTips, type Rect, type Tip, TIP_DROP, type TipSpots } from "../src/framing";
import { StarPage } from "../src/StarPage";
import { TradePanel } from "../src/TradePanel";
import { StockPanel } from "../src/ui/StockPanel";
import { nextPanel, type PanelId } from "../src/ui/navigation";
import { open } from "./scene";
import { clearBand, COMPACT, DESK_TAB, deskFoldsFor, deskGuide, dropPointerFocus, dropPressedFocus, fitHud, foldsFor, GUIDE_ROOM, GUIDE_TAB, guideRects, hudRects, keyboardButton, leafUnder, lentRects, LOW, PANEL_ROOM, RECEIPT, revealCell, SHEET_LEAST, SITE_LEAST, siteRoom, titleMedia } from "../src/ui/compact";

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
  it("compte les messages, les commandes et la minicarte sur tous les écrans", () => {
    for (const compact of [false, true]) {
      hud(compact, desk);
      expect(hudRects().map((r) => r.x)).toEqual([872, 285, 1336]);
    }
  });

  it("compte la consigne de l'outil sur petit écran, et chaque ressource, portrait ou étiquette au bureau", () => {
    hud(true, { "tool-hint": [10, 500, 200, 34], "colony-status": [10, 540, 300, 47] });
    expect(hudRects().map((r) => r.y)).toEqual([500, 540]);
    // 761 × 501 : le reste de la ligne laisse voir la carte, un nom peut s'y poser.
    hud(false, { "resource-strip > *": [16, 88, 90, 34], "resource-strip": [16, 88, 729, 34], "colonist-bar > *": [16, 126, 130, 40],
      "colony-status > *": [20, 350, 200, 48], "colony-header": [16, 12, 729, 68], panel: [365, 170, 380, 200] });
    expect(hudRects().map((r) => [r.x, r.y, r.width])).toEqual([[16, 88, 90], [16, 126, 130], [20, 350, 200], [16, 12, 729], [365, 170, 380]]);
  });

  it("un message cède au retour de chantier, que la carte évite aussi", () => {
    const toast = hud(true, { "colony-status > [data-result]": [8, 157, 344, 37], toast: [8, 155, 218, 40] }, true)[1];
    expect(hudRects().map((r) => r.height)).toContain(37);
    expect(toast.style.visibility).toBe("hidden");
  });

  it("un message est entier ou absent : jamais sur un chantier, jamais rogné par sa zone", () => {
    // 600 × 330, fiche ouverte : zone des messages arrêtée au-dessus du chantier.
    const items = { "status-risks": [8, 171, 270, 46], toasts: [8, 108, 300, 60], toast: [8, 108, 243, 28] } as const;
    const shown = (toast: readonly [number, number, number, number], compact = true) => {
      const box = hud(compact, { ...items, toast }, true, true)[2]!;
      Object.assign(window, { innerWidth: 600 });
      hudRects();
      return box.style.visibility === "";
    };
    expect(shown([8, 108, 243, 28])).toBe(true);
    expect(shown([8, 142, 300, 43])).toBe(false); // sur le chantier
    expect(shown([8, 130, 300, 39])).toBe(true); // au ras de la zone, au pixel d'arrondi près
    expect(shown([8, 130, 300, 40.5])).toBe(false); // rogné, sans rien toucher
    // Au bureau la zone n'est pas bornée : seuls les éléments couverts comptent.
    expect(shown([700, 130, 300, 60], false)).toBe(true);
  });

  it("petit écran : un message ne monte ni sur l'en-tête, ni hors de l'écran, avec ou sans panneau", () => {
    const shown = (toast: readonly [number, number, number, number], { compact = true, panel = false, zone = -4 } = {}) => {
      const boxes = hud(compact, { "colony-header": [8, 8, 374, 56], toasts: [10, zone, 286, 114], toast }, panel);
      Object.assign(window, { innerWidth: 1440 });
      hudRects();
      return boxes[2]!.style.visibility === "";
    };
    for (const panel of [false, true]) {
      // 390 × 380, raid et urgence, page repliée : le plus récent tient, les deux suivants étaient sur la pause.
      expect(shown([10, 75, 228, 35], { panel })).toBe(true);
      expect(shown([10, 34, 243, 35], { panel })).toBe(false);
      expect(shown([10, -4, 286, 31], { panel })).toBe(false);
      // Au-dessus de l'en-tête sans le toucher : il n'en resterait qu'un liseré.
      expect(shown([10, -30, 286, 35], { panel })).toBe(false);
    }
    // 390 × 844 : la même pile est loin de l'en-tête, rien ne cède.
    for (const y of [460, 498, 539]) expect(shown([10, y, 286, 35], { zone: 460 })).toBe(true);
    // Au bureau, la règle ne s'applique pas.
    expect(shown([10, 34, 243, 35], { compact: false })).toBe(true);
  });

  it("page ouverte, fenêtre très basse : un message ne se devine plus derrière l'urgence ou un chantier", () => {
    // 540 × 320 : urgence et chantier fixés en haut, au-dessus des messages.
    for (const [y, expected] of [[62, "hidden"], [20, "hidden"], [150, ""]] as const) {
      const toast = hud(true, { "status-alarm": [8, 8, 524, 48], "status-risks": [8, 61, 524, 46], toast: [10, y, 340, 34] })[2];
      hudRects();
      expect(toast.style.visibility, String(y)).toBe(expected);
    }
  });

  it("cache un message sous un feuillet, sauf à côté d'un panneau sur petit écran", () => {
    const over = { "first-steps": [8, 155, 374, 300], toast: [10, 430, 218, 60] } as const;
    for (const [compact, panel, expected] of [[true, false, "hidden"], [false, false, "hidden"], [true, true, ""]] as const) {
      const toast = hud(compact, over, panel)[1];
      toast.style.visibility = "hidden"; // reste d'une lecture précédente
      hudRects();
      expect(toast.style.visibility).toBe(expected);
    }
  });
});

it("partie neuve : ce que les colons évitent, seulement debout et avec « Premiers pas » ou une fiche", () => {
  const at = (y: number) => ({ style: {}, getBoundingClientRect: () => ({ x: 8, y, width: 299, height: 40 }) });
  const read = (compact: boolean, sideways: boolean, guide: boolean, always = false, fiche = false) => {
    vi.stubGlobal("window", { matchMedia: (text: string) => ({ matches: text === COMPACT ? compact : sideways }) });
    vi.stubGlobal("getComputedStyle", () => ({ visibility: "" }));
    vi.stubGlobal("document", {
      querySelector: (s: string) => s.startsWith(".first-steps:not(") && guide || s.endsWith(", .has-panel") && fiche ? {} : null,
      querySelectorAll: (s: string) => s === ".toast, .notice" ? [at(552)] : [at(221)],
    });
    const free = guideRects(always);
    return free && [free.during, free.after].map((part) => part.map((r) => r.y));
  };
  expect(read(true, false, true)).toEqual([[552, 221], [221]]);
  // Bureau, téléphone couché, guide masqué : la vue de départ ne change pas.
  expect([read(false, false, true), read(true, true, true), read(true, false, false)]).toEqual([null, null, null]);
  // À deux, sans « Premiers pas » : la fiche ouverte par un appui couvre le centre à son tour.
  expect(read(true, false, false, false, true)).toEqual([[552, 221], [221]]);
  // Copie de secours sans vue : l'interface est évitée partout.
  for (const [compact, sideways] of [[false, false], [true, true], [true, false]]) expect(read(compact, sideways, false, true)![1]).toEqual([221]);
});

describe("place prêtée par un message, panneau ouvert", () => {
  /** Portraits cachés tant qu'un message se voit, comme `fieldbook.css` ; `folded` : cachés de toute façon. */
  function screen({ compact = true, panel = true, folded = false, toast = "" } = {}) {
    const element = (y: number, visibility = "") => ({ style: { visibility }, getBoundingClientRect: () => ({ x: 8, y, width: 374, height: 50 }) });
    const toasts = [element(155, toast)], zone = element(156), bar = element(160), strip = element(107);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: compact }) });
    vi.stubGlobal("getComputedStyle", (e: unknown) => ({
      visibility: e === bar && (folded || toasts.some((t) => t.style.visibility !== "hidden")) ? "hidden" : "",
    }));
    vi.stubGlobal("document", {
      querySelector: () => (panel ? {} : null),
      querySelectorAll: (s: string) => (s === ".toast" ? toasts : s === ".toasts" ? [zone] : [bar, strip]),
    });
    return { toasts, tops: () => { const lent = lentRects(); return lent && [lent.zone, lent.after].map((part) => part.map((r) => r.y)); } };
  }

  it("donne la zone du message et l'interface d'après, portraits revenus, puis rend le message", () => {
    const { toasts, tops } = screen();
    expect(tops()).toEqual([[156], [160, 107]]);
    expect(toasts[0]!.style.visibility).toBe("");
    // Portraits repliés pour une autre raison : ils ne reviendront pas avec la fin du message.
    expect(screen({ folded: true }).tops()).toEqual([[156], [107]]);
  });

  it("ne compte rien sans message visible, sans panneau ou sur grand écran", () => {
    for (const state of [{ toast: "hidden" }, { panel: false }, { compact: false }]) {
      const { toasts, tops } = screen(state);
      expect(tops()).toBeNull();
      expect(toasts[0]!.style.visibility).toBe(state.toast ?? "");
    }
  });
});

describe("grand écran : un message ne prend ni texte ni appui", () => {
  it("cède à « Replier », à un panneau, aux étiquettes et, fenêtre étroite, à « Priorités »", () => {
    for (const [name, width, expected] of [["first-steps", 1440, "hidden"], ["journal-panel", 1440, "hidden"],
      ["colony-status > *", 1440, "hidden"], ["colonist-bar > *", 1000, "hidden"], ["colonist-bar > *", 1440, "hidden"], ["minimap", 1000, ""]] as const) {
      const toast = hud(false, { [name]: [300, 180, 200, 60], toast: [390, 196, 240, 36] })[1];
      Object.assign(window, { innerWidth: width });
      hudRects();
      expect(toast.style.visibility, name + width).toBe(expected);
    }
  });

  it("portraits qui défilent : leur barre entière compte, pour les noms comme pour les messages", () => {
    // 1440 × 900 : barre de 135 à 206 px, défilement compris. Le message est à droite du dernier portrait visible.
    const read = (scrollWidth: number, top: number) => {
      const toast = hud(false, { "colonist-bar": [16, 135, 1224, 71], "colonist-bar > *": [17, 138, 115, 51], toast: [1084, top, 340, 36] })[2];
      Object.assign(window, { innerWidth: 1440 });
      Object.assign(document, { querySelector: (s: string) => s === ".colonist-bar" ? { scrollWidth, clientWidth: 1224 } : null });
      return [hudRects().filter((r) => r.x < 1000).map((r) => r.height), toast.style.visibility];
    };
    expect(read(1224, 170)).toEqual([[51], ""]);
    expect(read(1500, 170)).toEqual([[71], "hidden"]);
    expect(read(1500, 212)).toEqual([[71], ""]);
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

  it("l'avertissement du joueur garde sa ligne sans que le feuillet couvre l'urgence", () => {
    // Même calcul que la feuille de style : page à 155 px du haut, pile à 82 px du bas.
    const [, least, gap] = /max-height: clamp\((\d+)px, calc\(100dvh - (\d+)px - var\(--status-height, 47px\) - var\(--hint, 0px\)\), 47dvh\); \}\n  :root\[data-fold~="portraits"\]/.exec(css)!.map(Number);
    const free = (window: number, stack: number) => window - 82 - stack - (155 + Math.max(least, window - gap - stack));
    for (let window = 568; window <= 900; window++) for (const stack of [HELD + BASILE, ALARM + BASILE]) {
      expect(free(window, stack), `${window} ${stack}`).toBeGreaterThanOrEqual(0);
    }
    // Sans feuillet, les deux lignes tiennent au-dessus de la carte repliée, sous le titre du guide.
    const alone = foldsFor({ window: 568, alerts: ALARM + HELD, hint: 0, row: BASILE, guide: GUIDE_TAB }, false, false, true);
    expect(alone.folds).toEqual(["guide"]);
    expect(221 + GUIDE_TAB).toBeLessThanOrEqual(568 - 87 - ALARM - HELD - BASILE);
    // Les deux lignes ensemble ne tiennent pas avec un feuillet : devant l'urgence, il passe dans la rangée.
    expect(free(568, ALARM + HELD + BASILE)).toBeLessThan(0);
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    expect(app).toContain("const sheetOpen = leaf !== undefined || aidOpen || reliefOpen || butcherOpen;");
    expect(app).toContain("const pinned = heldTag || ((!alarm || !pageVisible || !sheetOpen) && ownTag);");
    expect(app).toContain("Children.toArray([!pinnedLost && lostTag, alerts, pinned !== ownTag && ownTag, ");
    expect(app).toContain("{!compact && ownTag}");
  });

  it("la ligne d'une dernière issue compte dans la hauteur, repliée ou ouverte", () => {
    // Titre sur deux lignes, puis ouvert avec ses boutons.
    for (const risks of [57, 160]) {
      for (let window = 568; window <= 900; window += 4) for (const alerts of [0, ALARM]) {
        const { folds } = foldsFor({ window, alerts, hint: 0, row: BASILE, risks, guide: GUIDE_TAB }, false, false, true);
        if (folds.includes("tab") || !folds.includes("guide")) continue;
        const top = folds.includes("resources") ? 107 : folds.includes("portraits") ? 155 : 221;
        expect(top + GUIDE_TAB, `${window} ${alerts} ${risks}`).toBeLessThanOrEqual(window - 87 - alerts - risks - BASILE);
      }
      // Téléphone couché : la pile de gauche tient sous ce qui reste affiché.
      for (const [, window] of couched) {
        const { folds } = foldsFor({ window, alerts: ALARM, hint: 0, row: BASILE, risks: 57 }, true, false, false);
        const roof = folds.includes("resources") ? 56 : folds.includes("portraits") ? 104 : 162;
        expect(window - 65 - roof, String(window)).toBeGreaterThanOrEqual(57 + BASILE);
      }
    }
    // 360 × 568, avec un feuillet à son plancher : ouverte, elle ne le touche pas.
    const [, most] = /\.status-risks \{ max-height: max\((\d+)px, 100dvh - 570px\); \}/.exec(css)!.map(Number);
    expect(155 + SHEET_LEAST).toBeLessThanOrEqual(568 - 82 - most - 5 - BASILE);
  });

  it("la consigne de l'outil passe sous le feuillet ouvert, ou attend s'il est à son plancher", () => {
    const HINT_LINE = 35;
    for (const [narrow, top, below] of [[true, 155, 92], [true, 220, 92], [false, 204, 109], [false, 268, 109]] as const) {
      // Mêmes repères que les feuilles de style.
      expect(css).toContain(`top: ${top}px`);
      expect(css).toContain(`max-height: clamp(${SHEET_LEAST}px, calc(100dvh - ${top + below}px - var(--status-height, 47px) - var(--hint, 0px))`);
      for (let window = 568; window <= 900; window++) for (const { alerts, row } of all) {
        const { folds } = foldsFor({ window, alerts, row, hint: HINT_LINE, sheet: top }, false, true, narrow);
        if (folds.includes("hint")) continue;
        const bottom = top + Math.max(SHEET_LEAST, window - top - below - alerts - row - HINT_LINE);
        expect(bottom, `${window} ${alerts}`).toBeLessThanOrEqual(window - (below - 5) - alerts - row - HINT_LINE);
      }
    }
    // Les trois tailles relevées : lisible sans urgence, et avec l'hémorragie à 390 × 667.
    const folds = (window: number, alerts: number) => foldsFor({ window, alerts, row: BASILE, hint: HINT_LINE, sheet: 155 }, false, true, true).folds;
    for (const [window, alerts] of [[568, 0], [667, ALARM], [844, ALARM]]) expect(folds(window, alerts)).not.toContain("hint");
    expect(folds(568, ALARM + HELD)).toContain("hint");
    // Sans feuillet, rien ne change.
    expect(foldsFor({ window: 568, alerts: 0, row: BASILE, hint: HINT_LINE }, false, true, true).folds).toEqual([]);
    expect(css).toContain(`body:has(:is(.traveler, .beacon-page)[data-open="true"], .aid-panel) .tool-how { display: none; }`);
  });

  it("panneau ouvert : un message remplace les portraits et la boussole, sans déborder sur le panneau", () => {
    expect(css).toContain(`body:has(.has-panel):has(.toast:not([style*="hidden"])) :is(.colonist-bar, .field-compass) { visibility: hidden; }`);
    expect(css).toContain(`.toasts:has(.toast:not([style*="hidden"])) { min-height: 60px; pointer-events: auto; }`);
    // Haut du message et hauteur au plus, puis haut du panneau : 205, 221 et 170 px.
    for (const [rule, panel] of [[/toasts \{ inset: (\d+)px 16px auto; width: auto; max-height: (\d+)px/, 205], [/toasts \{ inset: (\d+)px 8px auto; max-height: (\d+)px/, 221],
      [/toasts \{ top: (88)px; max-height: (\d+)px/, 170], [/toasts \{ top: (107)px; max-height: (\d+)px/, 170]] as const) {
      const [, top, height] = rule.exec(css)!.map(Number);
      expect(height).toBeGreaterThanOrEqual(60);
      expect(top + height, String(rule)).toBeLessThanOrEqual(panel);
    }
  });

  it("panneau ouvert : la zone des messages laisse le chantier à portée, et trois lignes y tiennent", () => {
    // Couché : du bas des ressources, 108 px, à 5 px au-dessus de la pile, posée à 60 px du bas.
    const [, cap, spare] = /--toast-room: min\((\d+)px, 100dvh - (\d+)px - var\(--status-height, 47px\) - var\(--hint, 0px\)\)/.exec(sideways)!.map(Number);
    const top = Number(/body:has\(\.has-panel\) \.toasts \{ inset: (\d+)px auto auto 8px;[^}]*max-height: var\(--toast-room\)/.exec(sideways)![1]);
    for (const [window, stack] of [[320, 97], [330, 97], [360, 150], [430, 47]] as const)
      expect(top + Math.min(cap!, window - spare! - stack)).toBeLessThanOrEqual(window - 60 - stack - 5);
    // Le plancher de la zone ne passe pas outre.
    expect(sideways).toContain(`.toasts:has(.toast:not([style*="hidden"])) { min-height: min(60px, var(--toast-room)); }`);
    const [, pad, size, line] = /body:has\(\.has-panel\) \.toasts \.toast \{ padding: (\d+)px 12px; font-size: (\d+)px; line-height: ([\d.]+); \}/.exec(css)!.map(Number);
    expect(3 * size! * line! + 2 * pad! + 2).toBeLessThanOrEqual(60);
  });

  it("un message bref s'affiche au-dessus des étiquettes et de l'urgence", () => {
    // Pile à 96 px du bas, 82 debout, 60 couché.
    const above = /\.notice \{ top: auto; bottom: max\(32% - 20px, (\d+)px \+ var\(--status-height, 47px\) \+ var\(--hint, 0px\)\)/.exec(colony);
    expect(Number(above?.[1])).toBeGreaterThanOrEqual(96 + 8);
    expect(sideways).toContain(".notice { left: 8px; bottom: calc(65px + var(--status-height, 47px) + var(--hint, 0px)); transform: none; max-width: calc(100% - var(--side) - 24px); }");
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

  it("écran debout : un chantier et son retour passent entre l'urgence et la fiche, qui garde sa place", () => {
    const upright = css.slice(css.indexOf("@media (max-width: 760px) and (min-height: 501px), (max-width: 560px) {"), css.indexOf("/* Tablette : le feuillet commence"));
    expect(upright).toContain("body:has(.has-panel) { --panel-alerts: calc(var(--alert-height, 0px) + var(--risks-height, 0px)); }");
    expect(upright).toContain("body:has(.has-panel) .status-risks { position: fixed; top: calc(var(--panel-top) + var(--alert-height, 0px));");
    const [share, least, kept] = /max-height: min\((\d+)dvh, max\(var\(--site-least, (\d+)px\), 100dvh - var\(--panel-top\) - var\(--alert-height, 0px\) - (\d+)px\)\)/.exec(upright)!.slice(1).map(Number);
    const [, floor, full, spare] = /details\[open\]\) \{ --site-least: max\((\d+)px, min\((\d+)px, 100dvh - var\(--panel-top\) - var\(--alert-height, 0px\) - (\d+)px\)\); \}/.exec(upright)!.map(Number);
    expect(floor).toBe(least);
    for (const [height, top, bottom] of [[568, 170, 82], [640, 221, 82], [667, 221, 82], [844, 221, 82], [915, 221, 82], [501, 170, 96], [1024, 205, 96]]) for (const alerts of [0, ALARM]) {
      const risks = Math.min(height * share / 100, Math.max(least, height - top - alerts - kept)), sheet = height - top - bottom - alerts - risks - 5;
      // Un bouton entier pour le chantier, un titre et des boutons de secours pour la fiche.
      expect(risks, `${height} ${alerts}`).toBeGreaterThanOrEqual(52);
      if (height - alerts >= 550) expect(sheet, `${height} ${alerts}`).toBeGreaterThanOrEqual(190);
      else if (height > 501) expect(sheet, `${height} ${alerts}`).toBeGreaterThanOrEqual(170);
      // Chantier ouvert : son plancher monte, la fiche garde celui d'un feuillet.
      const open = Math.min(height * share / 100, Math.max(floor!, Math.min(full!, height - top - alerts - spare!), height - top - alerts - kept));
      expect(open, `${height} ${alerts}`).toBeGreaterThanOrEqual(risks);
      if (height > 501) expect(height - top - bottom - alerts - open - 5, `${height} ${alerts}`).toBeGreaterThanOrEqual(SHEET_LEAST);
    }
    // 360 × 640, urgence de deux lignes relevée à 69 px : bordure, titre et premier bouton entiers.
    expect(Math.min(full!, 640 - 221 - 69 - spare!)).toBeGreaterThanOrEqual(1 + 44 + 44);
    // `.colony-status` a un bas : sans `auto`, la zone s'étirerait jusqu'à son plafond et écraserait la fiche sous un vide.
    expect(colony).toMatch(/\n\.colony-status \{ position: fixed; bottom: 96px;/);
    expect(upright).toMatch(/body:has\(\.has-panel\) \.status-risks \{ position: fixed;[^}]* bottom: auto; max-height:/);
    // Le retour n'est jamais dans la zone qui défile, qui n'a rien de collé. Rangée cachée par le panneau : au-dessus de lui, sous l'en-tête, à la place des portraits.
    const [, up, tall] = /\[data-result\] \{ position: fixed; top: calc\(var\(--panel-top\) - (\d+)px\); left: 8px; right: 8px; max-width: none; max-height: (\d+)px;/.exec(upright)!.map(Number);
    expect(tall).toBeLessThan(up);
    // En-tête : jusqu'à 103 px sur téléphone, 80 px au-delà de 560 px de large.
    for (const [top, header] of [[170, 103], [221, 103], [170, 80], [205, 80]]) expect(top - up).toBeGreaterThan(header);
    expect(upright).toContain("body:has(.has-panel):has(.colony-status > [data-result]) :is(.colonist-bar, .field-compass) { visibility: hidden; }");
    expect(css.split('.toast:not([style*="hidden"]), .colony-status > [data-result]) .resource-strip { visibility: hidden; }')).toHaveLength(3);
    // Téléphone couché : à gauche de la fiche, rien ne change.
    expect(sideways).not.toContain("--risks-height");
    // Ligne montée ou dépliée après coup : la fiche suit. Le retour garde son texte, l'ordre n'est pas renvoyé.
    const bar = readFileSync(new URL("../src/ui/StatusBar.tsx", import.meta.url), "utf8");
    expect(bar).toContain("[stack.current, alerts.current, site.current, row.current]");
    expect(bar).toContain("[onGuide, atRisk]");
  });

  it("un panneau descend jusqu'au bas de la rangée, qu'il couvre en entier", () => {
    const height = (block: string) => Number(/\.stock-panel \{[^}]*max-height: calc\(100dvh - (\d+)px - var\(--panel-alerts, 0px\)\)/.exec(block)?.[1]);
    const at = (sheet: string, media: string) => sheet.slice(sheet.indexOf(`@media ${media} {`));
    const top = (block: string) => Number(/--panel-top: (\d+)px/.exec(block)![1]);
    const row = (block: string) => Number(/\.status-stack[^{]*\{[^}]*bottom: (\d+)px/.exec(block)![1]);
    const wide = at(colony, COMPACT), narrow = at(colony, "(max-width: 560px)"), low = at(colony, "(max-height: 580px)");
    expect(height(wide)).toBe(top(colony) + row(wide));
    expect(height(narrow)).toBe(top(narrow) + row(narrow));
    // 360 × 568 : haut remonté à 170 px, rangée toujours à 82 px. Il y restait une bande de 6 px.
    expect(height(at(css, "(max-width: 560px) and (max-height: 580px)"))).toBe(top(low) + row(narrow));
  });

  it("petit écran : un panneau qui touche la rangée la cache en entier, sinon elle reste à portée", () => {
    const run = (compact: boolean, panel?: readonly [x: number, y: number, width: number, height: number]) => {
      const dataset: Record<string, string> = {}, at = ([x, y, width, height]: readonly number[]) => ({ getBoundingClientRect: () => ({ x, y, width, height, left: x, right: x! + width!, top: y, bottom: y! + height! }) });
      const row = { ...at([10, 711, 370, 47]), scrollHeight: 47, offsetHeight: 47, clientHeight: 47, childElementCount: 3, querySelector: () => null };
      vi.stubGlobal("window", { innerWidth: 390, innerHeight: 844, matchMedia: (text: string) => ({ matches: compact && text === COMPACT }) });
      vi.stubGlobal("document", {
        documentElement: { dataset, style: { setProperty: () => {} } }, querySelectorAll: () => [],
        querySelector: (s: string) => s === ".status-stack > .colony-status:not(.status-risks)" ? row
          : s.startsWith(".panel, ") && panel ? { ...at(panel), className: "panel", matches: () => true } : null,
      });
      fitHud();
      return dataset.row;
    };
    expect(run(true)).toBe("");
    // Panneau court, au-dessus d'elle ; panneau entier ; panneau de côté, qui s'arrête à sa droite.
    expect(run(true, [8, 221, 374, 300])).toBe("");
    expect(run(true, [8, 221, 374, 541])).toBe("under");
    expect(run(true, [388, 221, 380, 541])).toBe("");
    expect(run(false, [8, 221, 374, 541])).toBe("");
    // `visibility` retire aussi du clavier. Chantiers et retour d'un ordre restent, posés au-dessus du panneau.
    expect(css).toContain(':root[data-row="under"] .status-stack > .colony-status:not(.status-risks) { visibility: hidden; }');
    expect(css).toContain(':root[data-row="under"] body:not(:has(.command-drawer)) .colony-status > [data-result] { visibility: visible; }');
    // Tablette : 10 px à gauche de la rangée, 380 px de panneau et ses 16 px, 8 px entre les deux.
    const [, kept] = /\(min-width: 561px\) and \(max-width: 760px\) and \(min-height: 501px\) \{\s*body:has\(\.has-panel\):not\(:has\(\.work-panel, \.trade-panel, \.help-panel\)\) \{ --beside-map: calc\(100% - (\d+)px\); \}/.exec(css)!.map(Number);
    expect(kept).toBe(10 + 380 + 16 + 8);
  });

  it("téléphone couché : « Travail » et « Troc » ne laissent rien à moitié à côté d'eux ni au clavier derrière", () => {
    const block = sideways.slice(0, sideways.indexOf("/* Les ressources, 8 + 460 px"));
    expect(block).toContain("body:has(.work-panel, .trade-panel) .status-stack > .colony-status { visibility: hidden; }");
    expect(block).toContain("body:has(.work-panel, .trade-panel) :is(.colonist-bar, .field-compass) { visibility: hidden; }");
    // L'urgence n'est pas dans cette règle : ses lignes sont un cran plus bas, dans `.status-alerts`.
    expect(readFileSync(new URL("../src/ui/StatusBar.tsx", import.meta.url), "utf8")).toMatch(/className="status-alerts">\s*\{alarm && <div className="colony-status status-alarm">/);
    // Ressources : cachées tant que le panneau les touche, rendues dès qu'elles tiennent à sa gauche.
    const [, limit] = /@media \(max-height: 500px\) and \(min-width: 561px\) and \(max-width: (\d+)px\) \{\s*body:has\(\.work-panel, \.trade-panel\) \.resource-strip \{ visibility: hidden; \}/.exec(css)!.map(Number);
    const strip = Number(/\.resource-strip \{ top: 60px; left: 8px; width: min\((\d+)px,/.exec(block)![1]), wide = Number(/\.work-panel, \.trade-panel \{ width: min\((\d+)px,/.exec(block)![1]);
    expect(limit! + 1).toBe(8 + strip + 8 + wide + 8);
    // Rendues, l'urgence ne les couvre pas : elle prend la largeur du panneau, à droite.
    const [, from, beside] = /@media \(max-height: 500px\) and \(min-width: (\d+)px\) \{\s*body:has\(\.work-panel, \.trade-panel\) \.status-alerts \{ left: auto; width: (\d+)px; \}/.exec(css)!.map(Number);
    expect(from).toBe(limit! + 1);
    expect(beside).toBe(wide);
  });

  it("un panneau qui frôle la rangée ne la fait jamais clignoter, à toutes les hauteurs", () => {
    // Relevé à 360 × 640 : 172 px sans le rappel, 168 avec. La rangée revenait, le rappel partait, et ainsi de suite.
    const rules = [...(colony + css).matchAll(/([^{}]*\[data-row[^{}]*)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector!, body: body! }));
    expect(rules.length).toBeGreaterThan(0);
    // Ce qui vient de la mesure ne change aucune hauteur : c'est ce qui la garde stable.
    for (const { selector, body } of rules) expect(body.trim(), selector).toMatch(/^visibility: \w+;$/);
    const resizes = rules.some(({ selector }) => selector.includes("panel"));
    for (let height = 150; height <= 200; height++) for (const before of ["", "under"]) {
      const dataset: Record<string, string> = { row: before }, box = (y: number, tall: number) => ({ x: 8, y, width: 344, height: tall, left: 8, right: 352, top: y, bottom: y + tall });
      vi.stubGlobal("window", { innerWidth: 360, innerHeight: 640, matchMedia: (text: string) => ({ matches: text === COMPACT }) });
      vi.stubGlobal("document", {
        documentElement: { dataset, style: { setProperty: () => {} } }, querySelectorAll: () => [],
        querySelector: (s: string) => s === ".status-stack > .colony-status:not(.status-risks)"
          ? { getBoundingClientRect: () => box(511, 47), scrollHeight: 47, offsetHeight: 47, clientHeight: 47, childElementCount: 3, querySelector: () => null }
          : s.startsWith(".panel, ") ? { getBoundingClientRect: () => box(341, height - (resizes && dataset.row === "under" ? 4 : 0)), className: "panel", matches: () => true } : null,
      });
      const seen = Array.from({ length: 6 }, () => { fitHud(); return dataset.row; });
      // La même réponse à chaque rendu, quel que soit l'état de départ.
      expect(seen, `${height} ${before}`).toEqual(Array(6).fill(341 + height > 511 ? "under" : ""));
    }
  });

  it("le raid est à un seul endroit, choisi par la fenêtre et le panneau, jamais par une mesure", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    expect(app).toContain('const widePanel = activePanel === "work" || activePanel === "trade" || activePanel === "help";');
    expect(app).toContain("titled = useRaidTitle(widePanel);");
    expect(app).toContain('!raidInTitle && raidTag("raid-status danger row-raid"),');
    expect(app).not.toMatch(/dataset\.row|data-row/);
    expect(colony + css).not.toMatch(/panel-raid \{[^}]*display/);
    // Panneau étroit : la rangée reste à sa gauche dès 561 px, et garde le raid. Large : il la prend sur tout petit écran.
    expect(titleMedia(false)).toBe("(max-width: 560px)");
    expect(titleMedia(true)).toBe(COMPACT);
  });

  it("540 × 320 : le panneau garde son titre et du contenu, sous l'urgence et le chantier", () => {
    const low = css.slice(css.indexOf("@media (max-width: 560px) and (max-height: 500px) {"), css.indexOf("/* Téléphone couché : la colonne de droite porte"));
    const [, calm] = /body:has\(\.has-panel\) \{ --panel-top: (\d+)px; \}/.exec(low)!.map(Number);
    const [, busy] = /body:has\(\.has-panel\):has\(\.status-alarm, \.status-risks\) \{ --panel-top: (\d+)px; \}/.exec(low)!.map(Number);
    const [, under] = /\.stock-panel\) \{ max-height: calc\(100dvh - var\(--panel-top\) - (\d+)px - var\(--panel-alerts, 0px\)\); \}/.exec(low)!.map(Number);
    // En-tête jusqu'à 103 px, commandes sur 66 px, rangée entre 82 et 134 px du bas.
    expect(calm).toBeGreaterThan(103);
    expect(under).toBeGreaterThanOrEqual(66 + 8);
    expect(under).toBeLessThanOrEqual(82);
    // Marges, bordure, titre de deux lignes : 13 + 1 + 4 + 44 + 8 + 1. L'urgence à 480 px de large, un chantier replié, 5 px chacun.
    const title = 71, alarm = 69, site = 52 + 5;
    for (const height of [320, 330, 360, 480, 500]) {
      expect(height - calm! - under!, String(height)).toBeGreaterThanOrEqual(title + 44);
      expect(height - busy! - under! - alarm - site, String(height)).toBeGreaterThanOrEqual(title + 40);
    }
    // Le retour d'un ordre serait hors de l'écran à 64 px au-dessus du panneau.
    expect(low).toContain("body:has(.has-panel) .colony-status > [data-result] { top: auto; bottom: 8px; }");
    const dock = Number(/\.command-dock \{ position: fixed; z-index: (\d+);/.exec(colony)![1]);
    expect(Number(/\.status-stack \{ z-index: (\d+); \}/.exec(low)![1])).toBeGreaterThan(dock);
    // Après les règles qu'il remplace, à priorité égale.
    expect(css.indexOf(low)).toBeGreaterThan(css.indexOf("top: calc(var(--panel-top) - 64px)"));
  });

  it("540 × 320 sans panneau : l'en-tête s'arrête au-dessus de l'urgence, du chantier et du raid", () => {
    const low = css.slice(css.indexOf("@media (max-width: 560px) and (max-height: 500px) {"), css.indexOf("/* Téléphone couché : la colonne de droite porte"));
    const narrow = colony.slice(colony.indexOf("@media (max-width: 560px) {\n  .colony-header"));
    const [, top, tall, pad] = /\.colony-header \{ left: 8px; right: 8px; top: (\d+)px; height: (\d+)px; padding: (\d+)px/.exec(narrow)!.map(Number);
    const [, under] = /\.status-stack, \.minimap \{ bottom: (\d+)px; \}/.exec(narrow)!.map(Number);
    const [, short] = /body:has\(\.status-alarm, \.status-risks\) \.colony-header \{ height: (\d+)px; \}/.exec(low)!.map(Number);
    const [, taken] = /\.status-stack \{ max-height: calc\(100dvh - (\d+)px\); \}/.exec(low)!.map(Number);
    // Les vitesses et le menu, 44 px, restent entiers : le jour et la météo passent sur leur ligne, à la place du titre.
    expect(short).toBe(44 + 2 * pad! + 2);
    expect(low).toContain(".colony-heading { display: none; }");
    expect(low).toMatch(/\.colony-calendar \{ grid-area: 1 \/ 1;/);
    // La pile, à `under` px du bas, ne monte jamais dans l'en-tête. L'urgence et la rangée du raid ne cèdent rien.
    expect(taken).toBe(top! + short! + under!);
    expect(low).toContain(".status-stack .colony-status:not(.status-risks) { flex: none; }");
    // Relevé à 540 × 320 : urgence 48, chantier replié 46, rangée 48, 5 px d'écart. L'ancien en-tête en couvrait 17 px.
    const row = 48, site = 46, stack = 48 + 5 + site + 5 + row;
    expect(320 - under! - stack).toBe(86);
    expect(top! + tall!).toBe(86 + 17);
    // Deux lignes de texte ou trois : le chantier garde son titre entier.
    for (const height of [320, 330, 360, 400, 500]) for (const alarm of [48, 63]) {
      expect(height - taken! - alarm - 5 - 5 - row, `${height} ${alarm}`).toBeGreaterThanOrEqual(site);
    }
    // Un choix annoncé en plus : à droite de l'urgence, jamais sur une ligne prise au chantier.
    expect(low).toMatch(/\.status-alerts:has\(> \.status-alarm \+ \.status-held\):has\(\+ \.status-risks\) \{ display: flex; flex: none;[^}]*overflow-x: auto;/);
    // À 390 × 844, l'en-tête garde ses deux lignes : la règle n'existe que dans ce bloc.
    expect((colony + css).split(".colony-header { height: 56px; }")).toHaveLength(2);
  });

  /** Les blocs des fenêtres très basses, et la valeur en px d'une de leurs hauteurs. */
  const lowest = css.slice(css.indexOf(`@media ${LOW} {`), css.indexOf("/* Téléphone couché : la colonne de droite porte"));
  const [base, beside, tight, least] = [LOW, "(max-width: 560px) and (max-height: 417px)", "(max-width: 560px) and (max-height: 400px)", "(max-width: 560px) and (max-height: 360px)"]
    .map((media) => lowest.slice(lowest.indexOf(`@media ${media} {`)).split("\n}\n")[0]!);
  /** Le même rangement au-dessus de 500 px de haut, quand la page n'a plus sa place (`leafUnder`). */
  const moved = css.slice(css.indexOf("/* Page ouverte, urgence, annonce ou chantier"), css.indexOf("/* Le panneau commence à 170 px"));
  const compiled = new Map<string, (...args: unknown[]) => number>();
  const px = (text: string, height: number, vars: Record<string, number>): number => {
    let value = compiled.get(text);
    if (!value) {
      const plain = text.replace(/var\((--[\w-]+)(?:, \w+)?\)/g, 'vars["$1"]').replaceAll("calc", "").replace(/(\d+)dvh/g, "($1 * height / 100)").replace(/(\d)px/g, "$1");
      value = new Function("min", "max", "clamp", "height", "vars", "return " + plain) as (...args: unknown[]) => number;
      compiled.set(text, value);
    }
    return value(Math.min, Math.max, (a: number, b: number, c: number) => Math.max(a, Math.min(b, c)), height, vars);
  };
  const read = (block: string, rule: RegExp) => {
    const found = rule.exec(block);
    expect(found, String(rule)).not.toBeNull();
    return found![1]!;
  };

  it("fenêtre très basse : une page ouverte s'arrête au-dessus des commandes, sa dernière réponse entière", () => {
    const calm = read(base, /\n {2}body \{ --leaf-top: (\d+px); --leaf-end: 74px; \}/), alert = read(base, /\n {2}body:has\(\.status-alarm, \.status-risks\) \{ --leaf-top: (\d+px); \}/);
    const both = read(tight, /:has\(\.status-alarm\):has\(\.status-risks\) \{ --leaf-top: (\d+px); --leaf-end: 70px; \}/);
    const leaf = read(base, /\{ --leaf: ([^;]+); top: var\(--leaf\);/), most = read(base, /top: var\(--leaf\); max-height: ([^;]+); \}/);
    const zone = read(base, /\.status-risks \{ position: fixed;[^}]*max-height: ([^;]+); \}/);
    // Les pages, le carnet d'entraide et le feu de prairie : la même règle.
    expect(base).toContain('body .first-steps:is(.traveler, .beacon-page)[data-open="true"], body .first-steps.aid-panel { --leaf:');
    // Titre de 56 px, bordure de 2 px, la réponse la plus haute relevée. Commandes à 66 px du bas.
    const title = 56, rim = 2, answer = 90;
    for (let height = 320; height <= 500; height++) for (const alarm of [0, 53, 68]) for (const site of [0, 46, 166]) {
      const name = [height, alarm, site].join(" ");
      const crammed = alarm > 0 && site > 0 && height <= 400, end = crammed ? 70 : 74;
      const from = px(crammed ? both : alarm || site ? alert : calm, height, {});
      const risks = site && Math.min(site, alarm ? 52 : px(zone, height, {})) + 5;
      const top = px(leaf, height, { "--leaf-top": from, "--alert-height": alarm, "--risks-height": risks }), tall = px(most, height, { "--leaf": top, "--leaf-end": end });
      expect(top + tall, name).toBeLessThanOrEqual(height - 66 - 4);
      // Toujours sous l'en-tête, de 95, 56 ou 46 px. L'urgence et le chantier restent au-dessus d'elle.
      expect(from, name).toBeGreaterThanOrEqual(crammed ? 4 + 46 : alarm || site ? 64 : 103);
      expect(top, name).toBe(from + alarm + risks);
      const sticky = alarm || site || height <= 400 ? 0 : title;
      // Sous 342 px, une urgence de trois lignes ou un chantier déplié ne laissent entiers que les boutons d'une à trois lignes.
      expect(tall - rim - sticky, name).toBeGreaterThanOrEqual(crammed && height < 342 && (alarm > 53 || site > 46) ? 68 : answer);
    }
    expect(base).toContain("body:has(.status-alarm, .status-risks) .first-steps:is(.traveler, .beacon-page) .first-steps-heading { position: static; }");
    expect(tight).toContain("body .first-steps:is(.traveler, .beacon-page) .first-steps-heading { position: static; }");
    // Nulle part ailleurs : 561 × 320 et 390 × 844 gardent leurs règles.
    expect(moved.length).toBeGreaterThan(0);
    expect((colony + css).replace(lowest, "").replace(moved, "")).not.toMatch(/--leaf|--shelf/);
  });

  it("de 501 px de haut à 844, page ouverte : l'urgence, l'annonce et le chantier restent entiers, la réponse aussi", () => {
    const bare = css.replace(lowest, "").replace(moved, "");
    /** Dernière valeur d'une règle dans les blocs d'un même @media, hors du nouveau. */
    const blocks = bare.split("\n@media ");
    const rule = (media: string, selector: string) => {
      const bodies = blocks.filter((block) => block.startsWith(media + " {")).flatMap((block) => block.split("\n}\n")[0]!.split("\n"))
        .filter((line) => line.startsWith("  " + selector + " {"));
      expect(bodies.length, media + selector).toBeGreaterThan(0);
      return bodies.map((line) => ({ top: /(?:top|inset): (\d+)px/.exec(line)?.[1], most: /max-height: (.+?); }/.exec(line)?.[1] }))
        .reduce((all, one) => ({ top: one.top ?? all.top, most: one.most ?? all.most }));
    };
    const leaf = "body .first-steps:is(.traveler, .beacon-page)", tab = "body:has(.traveler) .first-steps.beacon-page", aid = ".first-steps.aid-panel";
    const [phone, short, tablet, low] = ["(max-width: 560px)", "(max-width: 560px) and (max-height: 760px)", "(min-width: 561px) and (max-width: 760px) and (min-height: 581px)",
      "(min-width: 561px) and (max-width: 760px) and (min-height: 501px) and (max-height: 580px)"];
    const book = /\.first-steps\.aid-panel \{ left: auto; right: 16px; top: (\d+)px;/.exec(colony)![1]!;
    /** Place habituelle, lue dans les feuilles de style : haut et hauteur la plus grande. */
    const usual = (narrow: boolean, height: number, page: "leaf" | "tab" | "aid") => {
      if (page === "aid") return { top: book, most: rule(narrow ? phone : "(max-width: 760px) and (min-height: 501px), (max-width: 560px)", aid).most };
      const at = rule(narrow ? phone : height > 580 ? tablet : low, page === "tab" ? tab : leaf);
      return narrow && height <= 760 ? { ...at, most: rule(short, page === "tab" ? tab : leaf).most } : at;
    };
    const [wideTop, phoneTop] = [...moved.matchAll(/--leaf-top: (\d+)px; --leaf-end: \d+px;/g)].map((m) => Number(m[1]));
    const [wideEnd, phoneEnd] = [...moved.matchAll(/--leaf-end: (\d+)px;/g)].map((m) => Number(m[1]));
    const start = read(moved, /--leaf: ([^;]+);/), most = read(moved, /\{ top: var\(--leaf\); max-height: ([^;]+); \}/);
    const zone = (vital: boolean) => read(css, vital ? /\.status-alerts:has\(\.vital\) \+ \.status-risks \{ max-height: ([^;]+); \}/ : /\.aid-panel\) \.status-risks \{ max-height: (max\(96px[^;]+); \}/);
    const [calmZone, vitalZone] = [zone(false), zone(true)];
    let swapped = 0;
    for (const width of [320, 560, 561, 760]) for (const page of ["leaf", "tab", "aid"] as const) {
      const narrow = width <= 560, under = narrow ? 82 : 96;
      for (let height = 501; height <= 844; height++) {
        const place = usual(narrow, height, page);
        // Urgence de 2, 3 ou 4 lignes, choix annoncé, chantier replié ou déplié, 5 px d'écart compris.
        for (const alarm of [0, 53, 68, 84]) for (const held of [0, 53, 70]) for (const site of [0, 46, 166]) for (const row of [47, 53]) {
          const risks = site && Math.min(site, px(alarm ? vitalZone : calmZone, height, {})) + 5, pile = alarm + held + risks + row;
          if (pile === row) continue;
          const name = [width, height, page, alarm, held, site, row].join(" ");
          if (!leafUnder(width, height, pile, page)) {
            // À sa place, elle s'arrête au-dessus de la pile.
            const bottom = Number(place.top) + px(place.most!, height, { "--status-height": pile, "--hint": 0 });
            if (bottom > height - under - pile) expect.fail(`${name} : la page descend à ${bottom}`);
            continue;
          }
          swapped++;
          const from = narrow ? phoneTop! : wideTop!, end = narrow ? phoneEnd! : wideEnd!;
          const top = px(start, height, { "--leaf-top": from, "--alert-height": alarm + held, "--risks-height": risks });
          const tall = px(most, height, { "--leaf": top, "--leaf-end": end, "--status-height": row });
          // Sous l'en-tête, l'urgence, l'annonce et le chantier ; au-dessus des commandes ; une réponse de 90 px entière.
          if (top !== from + alarm + held + risks || top + tall > height - end || tall < 92) expect.fail(`${name} : page de ${top}, haute de ${tall}`);
          // La rangée n'est couverte que si la page n'a pas 160 px sans elle.
          if (top + tall > height - under - row && tall > 160) expect.fail(`${name} : rangée couverte pour rien`);
          // À peine déplacée, elle ne revient pas : la même pile donne la même place.
          if (!leafUnder(width, height, pile, page, true)) expect.fail(`${name} : oscille`);
          if (narrow && height === 844) expect.fail(`${name} : un téléphone de 844 px change`);
        }
      }
    }
    expect(swapped).toBeGreaterThan(0);
    // L'en-tête, 8 + 95 px ou 12 + 68 px, reste au-dessus.
    expect([phoneTop, wideTop]).toEqual([8 + 95 + 4, 12 + 68 + 8]);
    // 540 × 501, urgence, chantier replié et rangée : le cas relevé, jusqu'à la dernière hauteur touchée. L'urgence seule y tenait.
    expect([501, 548, 549].map((height) => leafUnder(540, height, 53 + 51 + 48, "leaf"))).toEqual([true, true, false]);
    expect(leafUnder(540, 501, 53 + 48, "leaf")).toBe(false);
    // Une ligne de marge pour revenir, comme les autres replis.
    expect([549, 568, 569].map((height) => leafUnder(540, height, 53 + 51 + 48, "leaf", true))).toEqual([true, true, false]);
  });

  it("page déplacée : l'urgence garde sa largeur, le raid passe dans l'en-tête et le récit en attente dans la rangée", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8"), on = ':root[data-leaf="under"]';
    // Une largeur de plus ou de moins changerait le nombre de lignes, donc la mesure qui a déplacé la page.
    expect(colony).toMatch(/\.status-stack \{ position: fixed; left: 10px;[^}]*max-width: var\(--beside-map\);/);
    expect(moved).toMatch(/\.status-alerts \{ position: fixed; top: var\(--leaf-top\); left: 10px; max-width: var\(--beside-map\);[^}]*align-items: flex-start; gap: 5px; \}/);
    expect(moved).toContain(on + " .status-risks { position: fixed; top: calc(var(--leaf-top) + var(--alert-height, 0px)); bottom: auto; left: 10px; max-width: var(--beside-map); }");
    // La largeur elle-même ne dépend jamais de la place de la page.
    expect(css + colony).not.toMatch(/data-leaf[^{]*\{[^}]*--beside-map:/);
    expect(moved).toContain(on + " .page-raid { display: block; grid-area: 1 / 1; }");
    expect(moved).toContain(on + " :is(.row-raid, .colony-header:has(> .page-raid) .colony-heading) { display: none; }");
    // La languette cachée a son étiquette, qui ne se montre que là.
    expect(moved).toContain('.first-steps[data-open="false"]) { visibility: hidden; }');
    expect(css).toContain('  .page-raid, :root:not([data-leaf="under"]) .row-tab { display: none; }');
    expect(app).toContain("const storyTab = compact && leaf !== undefined && leaf !== storySheet.id;");
    expect(app.match(/ => bringStory\("(story|traveler)"\), .* \? undefined : "row-tab"\);/g)).toHaveLength(2);
  });

  it("fenêtre très basse, page ouverte : la pause, les vitesses et le raid restent dans l'en-tête, sans rien dessus", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    // Urgence et chantier : l'en-tête garde ses boutons de 44 px entiers, et l'urgence commence dessous.
    const [, top, tall] = /:has\(\.status-alarm\):has\(\.status-risks\) \.colony-header \{ top: (\d+)px; height: (\d+)px; padding: 0 10px; \}/.exec(tight)!.map(Number);
    expect(tall).toBe(44 + 2);
    expect(Number.parseInt(read(tight, /:has\(\.status-risks\) \{ --leaf-top: (\d+px);/))).toBeGreaterThanOrEqual(top! + tall! + 4);
    expect(base).toContain(".aid-panel) .status-alerts { position: fixed; top: var(--leaf-top);");
    // Page ouverte, il ne se cache que faute de place : un choix annoncé sous l'urgence, en plus du chantier, sur moins de 361 px.
    const page = 'body:not(:has(.has-panel)):has(:is(.traveler, .beacon-page)[data-open="true"], .aid-panel)';
    const hides = lowest.split("\n").filter((line) => line.startsWith("  " + page) && /\.colony-header \{[^}]*(hidden|none)/.test(line));
    expect(hides).toEqual([`  ${page}:has(.status-alarm + .status-held):has(.status-risks) .colony-header { visibility: hidden; }`]);
    expect(least).toContain(hides[0]);
    // Le raid prend la place du titre, ou du jour s'il n'y a qu'une ligne. Une seule étiquette : celle de la rangée s'efface.
    expect(app).toContain('const raidInHeader = compact && !panelOpen && raidTag("panel-raid page-raid", ');
    expect(app).toMatch(/<h1>La colonie<\/h1><\/div><\/div>\n *\{raidInHeader\}\n/);
    expect(base).toContain(".page-raid { display: none; grid-area: 1 / 1; }");
    expect(base).toContain(page + " .page-raid { display: block; }");
    expect(base).toContain(page + " :is(.row-raid, .colony-header:has(> .page-raid) .colony-heading) { display: none; }");
    expect(base).toContain(page + ":has(.status-alarm, .status-risks) .colony-header:has(> .page-raid) .colony-calendar { display: none; }");
    expect(css).toMatch(/\.colony-header > button\.panel-raid,\n {2}\.panel-title > button\.panel-raid \{[^}]* height: 44px;/);
    // Ailleurs, elle est cachée, sauf quand la page a dû céder sa place à l'urgence.
    expect((colony + css).replace(lowest, "").replace(moved, "").split("\n").filter((line) => line.includes("page-raid")))
      .toEqual(['  .page-raid, :root:not([data-leaf="under"]) .row-tab { display: none; }']);
  });

  it("fenêtre très basse : observer le raid depuis l'en-tête range la page, même un outil de pose en main", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    // Le code même de l'application.
    const leave = /raidTag\("panel-raid page-raid", (\(\) => \{[^\n]*?\})\);/.exec(app)![1]!;
    const busy = /const leaf = heldSheet\(nextLeaf, shownLeaf\.current, order, ([^\n]*)\);/.exec(app)![1]!;
    let asked: SheetId | "map" | undefined, book = true;
    new Function("openBook", "ask", `return ${leave}`)((open: boolean) => { book = open; }, (id: "map") => { asked = id; })();
    expect([asked, book]).toEqual(["map", false]);
    for (const rank of [CHOICE, ENDED]) for (const placing of [false, true]) {
      const order = [{ id: "lesson", rank, open: true }] as const;
      const leaf = (wanted?: SheetId | "map") => {
        const nextLeaf = frontSheet(order, wanted, true);
        const held = new Function("compact", "tracing", "placing", "wanted", "nextLeaf", "return " + busy)(true, false, placing, wanted, nextLeaf) as boolean;
        return heldSheet(nextLeaf, "lesson", order, held);
      };
      expect([leaf(), leaf(asked)], `${rank} ${placing}`).toEqual(["lesson", undefined]);
    }
  });

  it("fenêtre très basse : une page repliée attend dans la rangée, celle qui est ouverte cache la rangée qu'elle touche", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8"), beacon = readFileSync(new URL("../src/BeaconPage.tsx", import.meta.url), "utf8");
    expect(app).toContain("const storyTucked = compact && leaf !== storySheet.id && (low || ");
    expect(app).toContain('away={low ? () => ask("map") : undefined}');
    expect(beacon.match(/<button onClick=\{away \?\? /g)).toHaveLength(2);
    expect(app).toContain('add("beacon", shelved("beacon") && (waiting("beacon") || (compact && ');
    const run = (page: readonly [y: number, height: number] | undefined) => {
      const dataset: Record<string, string> = {}, at = (y: number, height: number) => ({ getBoundingClientRect: () => ({ x: 8, y, width: 524, height, top: y, bottom: y + height }) });
      const row = { ...at(190, 48), scrollHeight: 48, offsetHeight: 48, clientHeight: 48, childElementCount: 3, querySelector: () => null };
      vi.stubGlobal("window", { innerWidth: 540, innerHeight: 320, matchMedia: (text: string) => ({ matches: text === COMPACT }) });
      vi.stubGlobal("document", {
        documentElement: { dataset, style: { setProperty: () => {} } }, querySelectorAll: () => [],
        querySelector: (s: string) => s === ".status-stack > .colony-status:not(.status-risks)" ? row : s.startsWith('.traveler[data-open="true"], ') && page ? at(...page) : null,
      });
      fitHud();
      return dataset.row;
    };
    expect([run(undefined), run([107, 60]), run([107, 139])]).toEqual(["", "", "under"]);
    // Le feu de prairie est dans la rangée : il reste visible quand elle se cache.
    expect(css).toContain(':root[data-row="under"] body:not(:has(.command-drawer)) .prairie { visibility: visible; }');
  });

  it("fenêtre très basse : « Carte − » et la carte tiennent sous l'en-tête, les ressources et les portraits", () => {
    const shelf = Number(read(base, /body \{ --shelf: (\d+)px;/)), folded = Number(read(base, /:root\[data-fold~="portraits"\] body \{ --shelf: (\d+)px; \}/));
    const above = read(base, /--map: ([^;]+); \}/), left = read(beside, /--map: ([^;]+); \}/);
    expect(base).toContain(".minimap { flex-direction: column-reverse; }");
    expect(beside).toContain(".minimap { flex-direction: row-reverse; align-items: flex-end; }");
    expect(base).toContain(".minimap-canvas { width: var(--map); height: var(--map); }");
    // Marge et bordure de 7 px, bouton de 65 × 44, écart de 4, posé à 82 px du bas. Ressources jusqu'à 151 px, portraits jusqu'à 201.
    for (let height = 320; height <= 500; height++) for (const portraits of [true, false]) {
      // Sous 356 px, la rangée seule suffit à replier les portraits.
      if (portraits && foldsFor({ window: height, alerts: 0, row: 48, hint: 0 }, false, false, true).folds.includes("portraits")) continue;
      const row = height <= 417, map = px(row ? left : above, height, { "--shelf": portraits ? shelf : folded });
      const top = height - 82 - (row ? Math.max(map, 44) : 44 + 4 + map) - 14, name = [height, portraits].join(" ");
      expect(map, name).toBeGreaterThanOrEqual(48);
      expect(top, name).toBeGreaterThan(portraits ? 201 : 151);
      // À gauche du bouton, elle ne prend rien à la rangée, qui s'arrête à 172 px du bord moins sa marge de 10.
      if (row) expect(8 + 14 + 65 + 4 + map, name).toBeLessThanOrEqual(172 - 10);
      expect(height - 82 - 7 - 44, name).toBeGreaterThan(151);
    }
    expect(px(above, 500, { "--shelf": shelf })).toBe(136);
  });

  it("petit écran : le raid se lit dans le titre de toute fiche et de tout panneau qui cachent son étiquette", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    // Ce que l'observer ferme est joué dans le test suivant.
    expect(app).toContain('const raidInTitle = panelOpen && titled && raidTag("panel-raid", () => {');
    // Fiches : la croix commune l'apporte. Aucune n'a la sienne.
    expect(app).toContain('const selectionClose = <>{raidInTitle}<button className="panel-close"');
    const sheets = app.match(/<(?:div|section) className="panel(?: inspect-panel)?"/g)!;
    expect(app.match(/<\/span>\{selectionClose\}<\/div>/g)).toHaveLength(sheets.length);
    expect(app).toContain('<div className="panel-title">Options{raidInTitle}<button className="panel-close"');
    for (const name of ["CraftingPanel", "ResearchPanel", "FactionsPanel", "HelpPanel", "JournalPanel", "CaravanPanel"]) {
      expect(readFileSync(new URL(`../src/${name}.tsx`, import.meta.url), "utf8"), name).toMatch(/<div className="panel-title">.*\{alert\}<button className="panel-close"/);
      expect(app, name).toMatch(new RegExp(`<${name}\\b[^]{0,1500}?alert=\\{raidInTitle\\}`));
    }
    expect(app.match(/alert=\{raidInTitle\}/g)).toHaveLength(8);
    expect(app).toContain('<div className="panel-title">Travail{raidInTitle}<button className="panel-close"');
    expect(app).toMatch(/<TradePanel[^]{0,400}alert=\{raidInTitle\}/);
    const trade = { traderName: "Quentin", offers: [], stored: [], buyPrices: [], onTrade: () => {}, onClose: () => {} };
    expect(renderToStaticMarkup(createElement(TradePanel, { ...trade, alert: createElement("b", null, "Raid") }))).toContain("Quentin</span><b>Raid</b><button");
    expect(renderToStaticMarkup(createElement(TradePanel, trade))).toContain("Quentin</span><button");
    expect(app).toMatch(/<StockPanel [^\n]*alert=\{raidInTitle\}/);
    const stock = { stored: [], freshness: [], onClose: () => {} };
    expect(renderToStaticMarkup(createElement(StockPanel, { ...stock, alert: createElement("b", null, "Raid") }))).toContain("Réserves<b>Raid</b><button");
    // Pas plus haut que la croix : le contenu garde sa place.
    const block = sideways.slice(0, sideways.indexOf("/* Les ressources, 8 + 460 px"));
    const cross = /\.panel-close \{ width: 44px; height: (\d+)px; \}/.exec(colony)![1];
    const small = css.slice(css.indexOf("@media " + COMPACT + " {"), css.indexOf("@media (max-width: 760px) and (min-height: 501px), (max-width: 560px) {"));
    const [, height, pad, size, line] = /\n  \.panel-title > button\.panel-raid \{ flex: 1 0 clamp\(90px, 32vw, 120px\); min-width: 0; height: (\d+)px; padding: (\d+)px 8px;[^}]*font-size: (\d+)px; line-height: ([\d.]+);/.exec(small)!.map(Number);
    // Un nom long passe à la ligne au lieu de réduire le raid à rien ou de pousser la croix dehors.
    expect(small).toContain(".panel-title > span { min-width: 0; overflow-wrap: anywhere; }");
    expect(height).toBe(Number(cross));
    // Une ligne pour la posture, deux pour le raid, la bordure : rien de rogné.
    expect(3 * size! * line! + 2 * pad! + 2).toBeLessThanOrEqual(height!);
    expect(small).toContain("-webkit-line-clamp: 2;");
    expect(block).toContain("body:has(.work-panel, .trade-panel) .status-stack > .colony-status { visibility: hidden; }");
    expect(block).toContain(".panel-raid span { -webkit-line-clamp: 1; }");
  });

  it("observer depuis un titre ferme le panneau et la fiche dessous, la croix du panneau rend la fiche", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    // Le code même de l'application, joué sur un état réduit au panneau et aux trois sortes de fiche.
    const leave = /raidTag\("panel-raid", (\(\) => \{[^\n]*?\})\);/.exec(app)![1]!;
    const clear = /\n      clearSelection\(\) \{\n([^]*?)\n      \},/.exec(app)![1]!;
    const close = /\n  const closePanel = (\(\) => \{[^\n]*\});\n/.exec(app)![1]!;
    // Ouvrir ou fermer un panneau ne touche pas à la sélection : sa croix rend la fiche.
    expect(/\n  const setPanel = [^]*?\n  \};/.exec(app)![0]).not.toMatch(/[sS]elect|setStats/);
    const none = { selected: null, selection: [], inspect: null };
    const sheets = { aucune: none, colon: { ...none, selected: { id: 1 }, selection: [1] }, plusieurs: { ...none, selected: { id: 1 }, selection: [1, 2] }, case: { ...none, inspect: { title: "Arbre" } } };
    for (const [name, sheet] of Object.entries(sheets)) for (const open of ["work", "factions", null] as const) {
      const panelRef: { current: PanelId | null } = { current: open };
      let stats: object = { ...sheet, tick: 9 }, picked: readonly number[] = sheet.selection;
      const closePanel = new Function("panelRef", "setPanel", `return ${close}`)(panelRef, (id: PanelId, value: boolean) => { panelRef.current = nextPanel(panelRef.current, id, value); }) as () => void;
      const clearSelection = new Function("applySelection", "setStats", clear)
        .bind(null, (ids: readonly number[]) => { picked = ids; }, (next: (prev: object) => object) => { stats = next(stats); }) as () => void;
      const observe = new Function("closePanel", "actionsRef", `return ${leave}`)(closePanel, { current: { clearSelection } }) as () => void;
      closePanel();
      expect({ panel: panelRef.current, stats, picked }, name).toEqual({ panel: null, stats: { ...sheet, tick: 9 }, picked: sheet.selection });
      panelRef.current = open;
      observe();
      expect({ panel: panelRef.current, stats, picked }, `${name} ${open}`).toEqual({ panel: null, stats: { ...none, tick: 9 }, picked: [] });
    }
    // Chaque croix de panneau ne ferme que lui.
    for (const name of ["le travail", "les options"]) expect(app).toContain(`aria-label="Fermer ${name}" onClick={closePanel}`);
    // Rangée, à côté d'un panneau de tablette : rien ne se ferme.
    expect(app).toContain('!raidInTitle && raidTag("raid-status danger row-raid"),');
  });

  it("« Travail » au clavier : chaque case est entière à droite des noms, dans les deux sens", () => {
    // Relevé sur le tableau de 600 px : bord gauche des sept cases, largeur d'une case et de la colonne des noms.
    const cells = [114, 187, 259, 311, 400, 462, 523], wide = 50, margin = 4;
    for (const names of [113, 150]) for (const view of [276, 316, 331, 346, 368, 386, 526, 598]) {
      const table = { style: { scrollPaddingLeft: "" }, querySelector: () => ({ offsetWidth: names }) };
      let left = 0;
      /** Défilement « nearest » du navigateur, marges comprises. */
      const nearest = (at: number) => {
        const from = left + parseFloat(table.style.scrollPaddingLeft || "0"), to = left + view, start = at - margin, end = at + wide + margin;
        if (start < from) left += start - from;
        else if (end > to) left += end - to;
        left = Math.max(0, Math.min(600 - view, left));
      };
      const reach = (at: number, keyboard = true) => {
        const scrollIntoView = vi.fn(() => nearest(at));
        revealCell({ matches: (s: string) => s === ".work-cell:focus-visible" && keyboard, closest: () => table, scrollIntoView } as unknown as Element);
        if (keyboard) expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
        else expect(scrollIntoView).not.toHaveBeenCalled();
      };
      // Une colonne de noms plus large repousse les cases d'autant.
      const moved = cells.map((at) => Math.min(at + names - 113, 600 - wide));
      for (const at of [...moved, ...moved, ...[...moved].reverse()]) {
        reach(at);
        expect(at - left, `${view} ${names} ${at}`).toBeGreaterThanOrEqual(names);
        expect(at + wide - left, `${view} ${names} ${at}`).toBeLessThanOrEqual(view);
      }
      // À la souris ou au doigt, rien ne bouge sous l'appui.
      const before = left;
      reach(moved[6]!, false);
      expect(left).toBe(before);
    }
    expect(readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8")).toMatch(/className="work-table-scroll"[^\n]*onFocus=\{\(e\) => revealCell\(e\.target\)\}/);
    expect(colony).toContain(`.work-panel .work-cell { width: ${wide}px; height: 42px; scroll-margin: ${margin}px; }`);
  });

  it("un champ atteint au clavier s'arrête sous le titre collant d'un panneau", () => {
    const room = Number(/\.stock-panel \{[^}]*scroll-padding-top: (\d+)px;/.exec(colony)![1]);
    const [, below] = /\.panel-title \{[^}]*padding-bottom: (\d+)px;/.exec(colony)!.map(Number), [, above] = /\.panel-title \{ --title[^}]*padding-top: (\d+)px;/.exec(colony)!.map(Number);
    // Marge du panneau, titre remonté d'un pixel, croix, filet : petit écran, puis bureau.
    for (const [pad, cross] of [[13, 44], [16, 30]] as const) expect(room).toBeGreaterThanOrEqual(pad - 1 + above! + cross + below! + 1);
    // 568 × 320 avec une urgence : une case de « Travail » tient encore dessous.
    expect(320 - 120 - 53 - 2 - room).toBeGreaterThanOrEqual(42);
  });

  it("petit écran : le bouton quitté au clavier reprend le focus à la fermeture, jamais après un clic", () => {
    const focus = (compact: boolean, visible: boolean) => {
      const button = { matches: (s: string) => s === "button:focus-visible" && visible };
      vi.stubGlobal("window", { matchMedia: () => ({ matches: compact }) });
      vi.stubGlobal("document", { activeElement: button });
      return keyboardButton() !== null;
    };
    expect(focus(true, true)).toBe(true);
    expect(focus(true, false)).toBe(false);
    expect(focus(false, true)).toBe(false);
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    // Pris avant que le panneau ne le cache, rendu seulement si le clavier n'est nulle part.
    expect(app).toMatch(/if \(dropPointerFocus\(\)\) leftButton\.current = null;\n    else if \(next && !panelRef\.current\) leftButton\.current = keyboardButton\(\);\n    panelRef\.current = next;/);
    expect(app).toContain("if (document.activeElement === document.body) leftButton.current?.focus({ preventScroll: true });");
  });

  it("un bouton pressé à la souris rend le clavier, pour qu'Espace reste la pause", () => {
    const drops = (tag: string, visible: boolean) => {
      const blur = vi.fn();
      vi.stubGlobal("document", { activeElement: { matches: (s: string) => s === "button:not(:focus-visible)" && tag === "button" && !visible, blur } });
      const dropped = dropPointerFocus();
      expect(blur).toHaveBeenCalledTimes(dropped ? 1 : 0);
      return dropped;
    };
    expect(drops("button", false)).toBe(true);
    // Atteint au clavier, il le garde ; un champ de saisie aussi.
    expect(drops("button", true)).toBe(false);
    expect(drops("input", false)).toBe(false);
  });

  it("tout bouton pressé à la souris ou au doigt rend le clavier, jamais au clavier ni dans un dialogue", () => {
    const click = ({ detail = 1, focused = true, dialog = false, role = "button" } = {}) => {
      const blur = vi.fn(), pressed = { blur, closest: (s: string) => (s === "dialog" && dialog ? {} : null) };
      vi.stubGlobal("document", { activeElement: focused ? pressed : {} });
      // La cible est souvent l'icône ou le texte du bouton.
      dropPressedFocus({ detail, target: { closest: (s: string) => (s.split(", ").includes(role) ? pressed : null) } } as unknown as MouseEvent);
      return blur.mock.calls.length === 1;
    };
    for (const role of ["button", "summary", "[role=button]"]) expect(click({ role }), role).toBe(true);
    expect(click({ detail: 0 })).toBe(false); // Entrée ou Espace
    expect(click({ focused: false })).toBe(false); // l'appui a mené le focus ailleurs
    expect(click({ dialog: true })).toBe(false); // l'album retient les raccourcis tant qu'il a le focus
    expect(click({ role: "input" })).toBe(false);
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    expect(app).toContain('on(window, "click", dropPressedFocus);');
    // Un message ou une ligne du Journal au clavier : Espace l'active sans basculer la pause.
    expect(app).toContain('e.target.closest("button, summary, [role=button]") && (e.code === "Space" || e.key === "Enter")) return;');
    // Fermé à la souris, le tiroir ne rend pas le clavier au bouton qui le rouvrirait.
    expect(readFileSync(new URL("../src/ui/CommandDock.tsx", import.meta.url), "utf8")).toContain("if (event.detail === 0) trigger.current?.focus();");
  });

  it("le texte d'un panneau ne défile pas au-dessus de son titre", () => {
    const cover = /\.panel-title \{ --title: #1e261ffc;[^}]*background: var\(--title\); box-shadow: 0 -(\d+)px 0 var\(--title\)/.exec(colony);
    // Marge intérieure la plus grande : 20 px, celle du globe.
    expect(Number(cover?.[1])).toBeGreaterThanOrEqual(20);
    expect(css).toContain(".panel .panel-title { --title: #fbf0d7fc; }");
  });

  it("« Premiers pas » ne dépasse pas derrière une fiche, et sa version ouverte ne cache plus l'en-tête", () => {
    const compact = css.slice(css.indexOf("@media " + COMPACT + " {"));
    expect(compact).toContain("body:has(.traveler, .has-panel) .first-steps:not(.traveler, .beacon-page, .aid-panel) { visibility: hidden; }");
    expect(compact).toContain("body:has(.guide-open):not(:has(.has-panel)) :is(.tool-hint, .resource-strip, .colonist-bar, .field-compass) { visibility: hidden; }");
  });

  it("ne met aucun ordre de secours dans la rangée d'un petit écran", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    expect(app.match(/\borders\}/g)).toEqual(["orders}"]);
    expect(app).toContain("{!compact && orders}");
    const alerts = app.slice(app.indexOf("const alerts = Children.toArray(["), app.indexOf("const hunger ="));
    expect(alerts).not.toMatch(/encode|sendSupport/);
    // La fiche dit la conséquence juste avant le bouton de remplacement.
    const warning = app.indexOf("aidPhrase.dropped(stats.names[helpers[0].id])} Gain incertain"), order = app.lastIndexOf("replaceButton(aid,");
    expect(warning).toBeGreaterThan(0);
    expect(order).toBeGreaterThan(warning);
  });
});

describe("repères d'une rencontre sur la carte", () => {
  it("passent sous toute l'interface, qui garde son texte et ses appuis", () => {
    const read = (file: string) => readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
    const styles = read("styles.css") + read("ui/colony.css") + read("ui/fieldbook.css");
    const level = (sheet: string, selector: string) => [...sheet.matchAll(new RegExp(`(?:^|\\n) *\\${selector} \\{([^}]*)\\}`, "g"))]
      .flatMap(([, rule]) => [...rule.matchAll(/z-index: (\d+)/g)].map((m) => Number(m[1])));
    expect(level(read("stars.css"), ".star-marker")).toEqual([0]);
    for (const name of [".status-stack", ".colony-status", ".tool-hint", ".colonist-bar", ".resource-strip", ".minimap", ".colony-header", ".command-dock", ".first-steps", ".toasts", ".notice"]) {
      const levels = level(styles, name);
      expect(levels.length, name).toBeGreaterThan(0);
      expect(Math.min(...levels), name).toBeGreaterThan(0);
    }
    // Rien ne se devine à travers une alerte, même éteinte.
    expect(styles).toContain(".colony-status .danger { background: #542c28;");
    expect(styles).toContain(".raid-status:disabled:not(:has(.aid-sent)) { filter: brightness(.7); }");
  });

  it("n'élargissent jamais la page, même quand leur lieu est hors de la vue", () => {
    const read = (file: string) => readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
    const stars = read("stars.css"), styles = read("styles.css") + read("ui/colony.css") + read("ui/fieldbook.css");
    // Un élément fixe ne compte pas dans la largeur de la page, un élément absolu si.
    expect([...stars.matchAll(/^\.star-marker(?:\[[^\]]*\])? \{([^}]*)\}/gm)].flatMap(([, rule]) => rule.match(/position: \w+/g) ?? [])).toEqual(["position: fixed"]);
    expect(styles).not.toContain("star-marker");
    // Même origine que la scène, d'où viennent ses coordonnées.
    expect(stars).toContain(".star-marker { position: fixed; top: 0; left: 0;");
    expect(styles).toContain("div.scene { position: fixed; inset: 0;");
    // Étoiles, piste et retrouvailles : le même repère, sans copie.
    expect(read("StarPage.tsx").match(/className="star-marker"/g)).toHaveLength(1);
    for (const page of ["StonePage.tsx", "ReunionPage.tsx"]) {
      expect(read(page), page).toContain("<Markers renderer={renderer}");
      expect(read(page), page).not.toContain("star-marker");
    }
  });

  /** « Près du camp » et « Horizon dégagé », ou deux prénoms, posés comme par `Markers`. */
  const marks = (scene: ReturnType<typeof open>, at: readonly (readonly [number, number])[], lift: number, last: TipSpots | null = null, now = 0) => {
    const tips = at.map(([x, y], i) => { const [u, v] = scene.renderer.starPoint(x, y); return tip(u, v, [137, 151][i], lift && scene.renderer.tilePx); });
    const placed = placeTips(tips, lift, scene.width, scene.height, [], last, now);
    const above = tips.map(({ u, v, width, height }) => ({ x: u - width / 2, y: v - lift - height, width, height }));
    return { placed, sides: placed.spots.map((spot) => spot?.down), tips, above, shown: boxes(placed) };
  };
  /** Point, étiquette, et ce qu'elle montre : un colon si `tile` donne la taille d'une case, sinon un lieu. */
  const tip = (u: number, v: number, width: number, tile = 0): Tip => ({ u, v, width, height: 33, shown: tile ? drawnBox(u, v - 0.4 * tile, tile, [0, 0]) : box(u - 6, v - 6, 12, 12) });
  /** Cadres posés, hors de tout écran pour une étiquette effacée. */
  const boxes = ({ spots }: TipSpots): Rect[] => spots.map((spot, i) => spot?.box ?? box(-9999 * (i + 1), 0, 0, 0));
  const box = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
  /** Ce qui trompe : cadres qui se touchent, trait ou pointe sur l'autre étiquette ou sur ce qu'elle montre, traits croisés. */
  const wrong = (tips: readonly Tip[], { spots: [a, b] }: TipSpots): string[] => !a || !b ? [] : [
    overlaps(a.box, b.box) && "cadres", (over(a.line, b.box) || over(b.line, a.box)) && "trait sur l'autre", cross(a.line, b.line) && "traits croisés",
    (overlaps(a.box, tips[1].shown) || overlaps(b.box, tips[0].shown) || over(a.line, tips[1].shown) || over(b.line, tips[0].shown)) && "colon couvert",
  ].filter((fault) => fault !== false);

  it("deux repères proches se lisent tous les deux, sur chaque écran et chaque orientation", () => {
    const view = (width: number, height: number, z: number, zoom = 1.65, turns = 0) => {
      const scene = open(width, height);
      scene.renderer.setView({ x: 60, z, zoom, turns });
      scene.camera.updateMatrixWorld();
      return scene;
    };
    const night = [[67, 80], [59, 80]] as const, near = marks(view(844, 390, 80), night, 0), wide = marks(view(390, 844, 80), night, 0);
    // Capture, téléphone couché : 107 px entre deux lieux dont les étiquettes en demandent 144.
    expect(Math.round(near.tips[0].u - near.tips[1].u)).toBe(107);
    expect([overlaps(near.above[0], near.above[1]), near.sides, overlaps(near.shown[0], near.shown[1])]).toEqual([true, [false, true], false]);
    // Téléphone debout, assez de place : le second ne bouge pas. Le premier, 37 px hors de l'écran, a sa place entière au bord.
    expect(wide.shown[1]).toEqual(wide.above[1]);
    expect([wide.sides, Math.round(wide.tips[0].u), wide.shown[0].x + 137]).toEqual([[false, false], 427, 382]);
    for (const [width, height] of [[390, 844], [844, 390], [667, 390], [1440, 900]]) for (const turns of [0, 1, 2, 3]) for (const [zoom, lift] of [[1.65, 0], [2, 54], [1, 0]]) {
      const scene = view(width, height, 60, zoom, turns);
      for (let dx = -8; dx <= 8; dx++) for (let dy = -8; dy <= 8; dy++) {
        const { sides, above, shown, tips } = marks(scene, [[60, 60], [60 + dx, 60 + dy]], lift), where = `${width}×${height}, ${turns}, zoom ${zoom}, écart ${dx} ${dy}`;
        expect(overlaps(shown[0], shown[1]), where).toBe(false);
        // Au bord de l'écran, elles se rapprochent.
        if (sides.includes(true) && tips.every(({ u, v }) => u > 90 && u < width - 90 && v > 110 && v < height - 60)) expect(Math.abs(above[0].x + above[0].width / 2 - above[1].x - above[1].width / 2), where).toBeLessThan(148);
      }
    }
  });

  it("ne s'échangent pas quand la carte glisse, ni quand le duo se rejoint", () => {
    const scene = open(390, 844);
    const seen = new Set<string>();
    let last: TipSpots | null = null;
    for (let x = 57; x <= 63; x += 0.13) {
      scene.renderer.setView({ x, z: 60 + x / 7, zoom: 1.65, turns: 0 });
      scene.camera.updateMatrixWorld();
      last = marks(scene, [[60, 60], [56, 60]], 0, last, x * 100).placed;
      seen.add(last.spots.map((spot) => spot?.down).join(" "));
    }
    expect([...seen]).toEqual(["false true"]);
    // Le premier arrive de plus haut, à gauche, jusqu'à la case voisine, un peu plus bas à la fin.
    const walk: string[] = [];
    last = null;
    let before = "false false";
    for (let step = 0; step <= 60; step++) {
      const { placed, sides, shown, tips } = marks(scene, [[52 + 7 * step / 60, 57 + 3.1 * step / 60], [60, 60]], 54, last, step * 60), below = sides.join(" ");
      expect(overlaps(shown[0], shown[1]), String(step)).toBe(false);
      // Encore hors de l'écran, il n'est annoncé qu'au bord.
      if (tips[0].u >= 0 && below !== before) walk.push(before = below);
      last = placed;
    }
    expect(walk).toEqual(["false true"]);
  });

  it("sous son point, un repère garde sa pointe vers lui, et ses appuis", () => {
    const stars = readFileSync(new URL("../src/stars.css", import.meta.url), "utf8"), page = readFileSync(new URL("../src/StarPage.tsx", import.meta.url), "utf8");
    expect(stars).toContain(".star-marker[data-below]::after { top: -7px; bottom: auto; }");
    expect(page).toContain('toggleAttribute("data-below", down)');
    // Glissée de côté, l'étiquette garde sa pointe sur le point. L'interface lue est celle que les noms évitent.
    expect(page).toContain('setProperty("--aim", aim + "px")');
    expect(stars).toContain("left: calc(50% + var(--aim, 0px));");
    expect(page).toContain("placeTips(tips, lift, window.innerWidth, window.innerHeight, view.blocked, last, performance.now())");
    // Écartée de sa place, un trait la relie à ce qu'elle montre, sans prendre l'appui de la carte.
    expect(stars).toMatch(/\.star-marker::before \{[^}]*pointer-events: none;[^}]*height: var\(--stem, 0px\);[^}]*rotate\(var\(--lean, 0rad\)\)/);
    expect(page).toContain('setProperty("--stem", (stem ? Math.hypot(toX - x, toY - y) : 0) + "px")');
    // Le rendu les demande à chaque image avant de placer les noms, et les oublie avec la page.
    expect(page).toContain("renderer.current.tips = place;");
    expect(page).toContain("renderer.current.tips = () => [];");
    const reunion = readFileSync(new URL("../src/ReunionPage.tsx", import.meta.url), "utf8");
    expect([reunion.includes("pawn: patientId, label: patient"), reunion.includes("pawn: medicId, label: medic")]).toEqual([true, true]);
  });

  /** Interface relevée sur les captures, page de rencontre ouverte. Largeur, hauteur, éléments, puis une case en px. */
  const screens: Record<string, readonly [number, number, readonly Rect[], number]> = {
    debout: [390, 844, [box(9, 9, 372, 93), box(9, 107, 372, 43), box(12, 155, 369, 269), box(9, 779, 372, 56), box(304, 705, 78, 57), box(10, 733, 60, 29)], 21],
    couché: [844, 390, [box(8, 8, 828, 50), box(492, 62, 344, 270), box(8, 336, 828, 48), box(8, 300, 300, 30)], 21],
    étroit: [667, 390, [box(8, 8, 651, 50), box(330, 62, 329, 270), box(8, 336, 651, 48)], 21],
    bureau: [1440, 900, [box(17, 13, 802, 66), box(17, 89, 662, 32), box(17, 139, 473, 49), box(17, 200, 364, 228), box(1345, 19, 72, 74), box(20, 776, 60, 28), box(286, 828, 868, 57), box(1312, 668, 112, 136)], 45],
  };
  const whole = (b: Rect, [width, height, hud]: typeof screens[string]) =>
    b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height && !hud.some((h) => overlaps(h, b));

  it("Zoe et Victor se lisent au-dessus de la barre du bas, qui cachait Zoe sous son point", () => {
    // Points et largeurs des captures, vue par défaut, Victor arrivé à une case de Zoe.
    for (const [name, victor, zoe] of [["debout", tip(165.5, 798, 81, 21), tip(186.5, 816, 67, 21)], ["bureau", tip(793.5, 759, 81, 45), tip(838.5, 795, 67, 45)]] as const) {
      const [width, height, hud] = screens[name], tips = [victor, zoe];
      const free = placeTips(tips, 54, width, height * 2, [], null, 0);
      // Sans barre ni bord, Zoe resterait dessous : c'est là que la barre la couvrait.
      expect(free.spots.map((s) => s?.down), name).toEqual([false, true]);
      expect(whole(boxes(free)[1], screens[name]), name).toBe(false);
      const placed = placeTips(tips, 54, width, height, hud, null, 0), shown = boxes(placed);
      expect(placed.spots.map((s) => s?.down), name).toEqual([false, false]);
      expect(shown.map((b) => whole(b, screens[name])), name).toEqual([true, true]);
      expect(overlaps(shown[0], shown[1]), name).toBe(false);
      // Victor, plus haut sur la carte, garde le nom du haut. Celui de Zoe ne couvre pas son corps, et chaque pointe ou trait arrive sur la largeur de son colon.
      expect(shown[0].y, name).toBeLessThan(shown[1].y);
      expect(wrong(tips, placed), name).toEqual([]);
      placed.spots.forEach((s, i) => expect(Math.abs(s!.line[2] - tips[i].u), name).toBeLessThan(tips[i].shown.width / 2 + 3));
    }
  });

  it("empilées, chaque étiquette mène à son colon sans que sa pointe tombe sur l'autre", () => {
    // Relevés des captures : nom, taille d'une case, Victor, Zoe. Ouverture, « Voir le duo », bords, page dépliée.
    const pairs = [["debout", 21, 165.5, 798, 186.5, 816], ["debout", 52.75, 169, 554, 221, 597], ["debout", 21, 19, 731, 40, 748], ["debout", 21, 174, 438, 195, 455],
      ["couché", 24.4, 226, 184, 250, 204], ["couché", 13.4, 226, 184, 239, 195], ["étroit", 24.4, 226, 184, 250, 204],
      ["bureau", 45, 793.5, 759, 838.5, 795], ["bureau", 56.25, 692, 424, 748, 470], ["bureau", 45, 5, 753, 50, 790]] as const;
    const old: string[] = [];
    for (const [name, tile, u, v, toU, toV] of pairs) {
      const [width, height, hud] = screens[name], tips = [tip(u, v, 81, tile), tip(toU, toV, 67, tile)], placed = placeTips(tips, 54, width, height, hud, null, 0), where = `${name} ${u} ${v}`;
      expect(boxes(placed).map((b) => whole(b, screens[name])), where).toEqual([true, true]);
      expect(wrong(tips, placed), where).toEqual([]);
      // Le trait, ou la pointe, arrive sur la largeur de son colon.
      placed.spots.forEach((s, i) => expect(Math.abs(s!.line[2] - tips[i].u), where).toBeLessThan(tips[i].shown.width / 2 + 3));
      // Témoin : toutes deux au-dessus, l'une sur l'autre, la pointe du haut tombait sur celle du bas.
      if (over([u, toV - 54 - 33 - 4, u, toV - 54 - 33 + 3], box(toU - 33.5, toV - 54 - 33, 67, 33))) old.push(where);
    }
    expect(old.length).toBeGreaterThan(5);
    // Deux points confondus : l'une dessus, l'autre dessous.
    const one = [tip(300, 180, 81, 24), tip(300, 180, 67, 24)], [width, height, hud] = screens.couché;
    expect(placeTips(one, 54, width, height, hud, null, 0).spots.map((s) => s?.down)).toEqual([false, true]);
  });

  it("colon juste hors de l'écran : les deux étiquettes si elles tiennent, sinon celle de l'autre", () => {
    const [width, height, hud] = screens.debout, tips = [tip(-11, 700, 81, 21), tip(10, 717, 67, 21)], both = placeTips(tips, 54, width, height, hud, null, 0), zoe = both.spots[1];
    expect(boxes(both).map((b) => whole(b, screens.debout))).toEqual([true, true]);
    expect(wrong(tips, both)).toEqual([]);
    // Sans place au-dessus de Zoe, qui garde la sienne.
    const alone = placeTips(tips, 54, width, height, [...hud, box(0, 430, 390, 190), box(100, 620, 290, 150)], null, 0);
    expect(alone.spots.map((s) => s !== null)).toEqual([false, true]);
    // Zoe seule à l'écran : son trait va jusqu'à elle.
    expect(Math.abs(zoe!.line[2] - 10)).toBeLessThan(11);
  });

  it("près de l'interface et des bords, deux étiquettes ne se touchent jamais et ne perdent pas une place visible", () => {
    for (const [name, screen] of Object.entries(screens)) for (const [lift, first, second] of [[54, 81, 67], [54, 130, 67], [0, 137, 151]]) {
      const [width, height, hud, tile] = screen;
      const faults: string[] = [], moving: string[] = [];
      let before = 0, after = 0, count = 0;
      for (let v = 20; v < height; v += 97) for (let u = 5; u < width; u += 131) for (const dx of [-3, -1, 0, 1, 2, 5]) for (const dy of [-2, -1, 0, 1, 2]) {
        const tips = [tip(u, v, first, lift && tile), tip(u + dx * tile, v + dy * tile * 0.819, second, lift && tile)], where = `${name}, ${lift}, ${u} ${v}, écart ${dx} ${dy}`;
        const placed = placeTips(tips, lift, width, height, hud, null, 0), shown = boxes(placed);
        // Les deux points sur la même case ne sont pas deux lieux.
        const bad = dx || dy ? wrong(tips, placed) : [];
        if (bad.length) faults.push(where + " : " + bad.join(", "));
        // Rien ne bouge tout seul : la même scène, un peu plus tard, garde les mêmes places.
        if (count++ % 11 === 0) {
          let next = placed;
          for (let i = 1; i <= 6; i++) next = placeTips(tips, lift, width, height, hud, next, i * 700);
          const later = boxes(placeTips(tips, lift, width, height, hud, next, 9000));
          if (boxes(next).some(({ x, y }, i) => x !== later[i].x || y !== later[i].y)) moving.push(where);
        }
        // Ce que donnait la première règle : la plus basse dessous si elles se touchent, sans regarder l'interface.
        const close = Math.abs(dx) * tile < (first + second) / 2 + 4 && Math.abs(dy) * tile * 0.819 < 37, low = close ? Number(dy >= 0) : -1;
        const old = tips.map((t, i) => box(t.u - t.width / 2, i === low ? t.v + TIP_DROP : t.v - lift - t.height, t.width, t.height));
        before += old.filter((b) => whole(b, screen)).length;
        after += shown.filter((b) => whole(b, screen)).length;
      }
      expect([faults, moving], name).toEqual([[], []]);
      expect(after, `${name}, ${lift}`).toBeGreaterThan(before);
    }
  }, 30_000);

  it("au bord de l'écran ou d'un feuillet, l'étiquette glisse et sa pointe reste sur le point", () => {
    // Un seul repère, celui de la piste : à droite, contre le feuillet du téléphone couché, sous l'en-tête, derrière la barre.
    for (const [name, u, v, down] of [["debout", 365, 600, false], ["debout", 25, 600, false], ["couché", 450, 200, false], ["bureau", 600, 140, true], ["debout", 200, 805, false]] as const) {
      const [width, height, hud] = screens[name], one = [tip(u, v, 130)], { spots: [s] } = placeTips(one, 0, width, height, hud, null, 0), where = `${name} ${u} ${v}`;
      expect(whole(s!.box, screens[name]), where).toBe(true);
      expect(s!.down, where).toBe(down);
      expect(Math.abs(s!.line[2] - u), where).toBeLessThan(9);
    }
    // Lieu loin hors de la vue : rien à montrer, et rien à moitié caché.
    const [width, height, hud] = screens.debout, { spots: [away] } = placeTips([tip(900, 600, 130)], 0, width, height, hud, null, 0);
    expect(away).toBeNull();
  });

  it("au-dessus de la barre, un doigt qui tremble ne fait pas sauter les étiquettes", () => {
    const [width, height, hud] = screens.debout;
    const sides: string[] = [];
    let last: TipSpots | null = null, now = 0;
    for (let v = 560; v <= 860; v++) for (const shake of [0, 4, 0]) {
      last = placeTips([tip(165.5, v + shake, 81, 21), tip(186.5, v + shake + 18, 67, 21)], 54, width, height, hud, last, now += 16);
      const side = last.spots.map((s) => (s?.down ? "dessous" : "dessus")).join(" ");
      if (side !== sides.at(-1)) sides.push(side);
    }
    expect(sides).toEqual(["dessus dessous", "dessus dessus"]);
  });

  /** Ce qu'on suit d'une image à la suivante : une étiquette saute si elle change de côté ou bouge de plus de 9 px, à l'écran et par rapport à son point. */
  const follow = () => {
    let before: (readonly number[] | null)[] = [], frame = 0;
    const jumps: { i: number; frame: number }[] = [];
    return { jumps, next: (tips: readonly Tip[], { spots }: TipSpots) => {
      const now = spots.map((s, i) => s && [s.box.x, s.box.y, tips[i].u, tips[i].v]);
      now.forEach((a, i) => {
        const b = before[i];
        if (b === undefined || !a && !b) return;
        if (!a || !b || Math.min(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(a[0] - a[2] - b[0] + b[2], a[1] - a[3] - b[1] + b[3])) > 9) jumps.push({ i, frame });
      });
      before = now;
      frame++;
    } };
  };

  it("à deux joueurs, Zoe juste sous l'écran garde son étiquette au-dessus de la barre, tournée vers elle", () => {
    // Relevé chez l'hôte puis l'invité, téléphone debout, page ouverte, zoom 3. L'écran finit à 844, la barre commence à 778.
    const hud = [box(9, 9, 372, 93), box(12, 155, 369, 269), box(9, 778, 372, 57), box(304, 704, 78, 58), box(10, 733, 60, 29)];
    for (const [victor, zoe] of [[tip(339, 357, 81, 52.75), tip(128, 876, 67, 52.75)], [tip(336, 347, 81, 52.75), tip(125, 865, 67, 52.75)]]) {
      const tips = [victor, zoe], placed = placeTips(tips, 54, 390, 844, hud, null, 0), [up, low] = placed.spots;
      // Témoin : sa place habituelle, juste au-dessus d'elle, est sous la barre.
      expect(overlaps(box(zoe.u - 33.5, zoe.v - 54 - 33, 67, 33), hud[2])).toBe(true);
      expect(boxes(placed).map((b) => whole(b, [390, 844, hud, 0]))).toEqual([true, true]);
      expect(wrong(tips, placed)).toEqual([]);
      expect([low!.down, low!.line[3] > low!.line[1], Math.abs(low!.line[2] - zoe.u) < 4]).toEqual([false, true, true]);
      expect(Math.abs(up!.line[2] - victor.u)).toBeLessThan(4);
    }
  });

  it("Victor rejoint Zoe : les deux étiquettes restent entières et ne sautent presque pas", () => {
    // Marche relevée, téléphone couché, vue de la page : tick, puis place dessinée de Victor. Zoe ne bouge pas.
    const walk = [[0, 469, 122], [60, 434, 152], [120, 398, 180], [156, 378, 198], [192, 378, 224], [240, 365, 250], [264, 363, 262], [288, 352, 274], [303, 352, 282]];
    const hud = [box(8, 8, 828, 46), box(478, 60, 358, 270), box(8, 334, 828, 50), box(8, 60, 459, 44), box(8, 286, 60, 44)], seen = follow(), faults: string[] = [];
    let last: TipSpots | null = null;
    for (let t = 0; t <= 303; t += 0.5) {
      const k = Math.max(1, walk.findIndex(([at]) => at >= t)), [a, u, v] = walk[k - 1], [b, toU, toV] = walk[k], s = (t - a) / (b - a);
      const tips = [tip(u + (toU - u) * s, v + (toV - v) * s + 6, 81, 13.4), tip(365, 299, 67, 13.4)];
      last = placeTips(tips, 54, 844, 390, hud, last, t * 1000 / 60);
      seen.next(tips, last);
      faults.push(...wrong(tips, last), ...boxes(last).filter((r) => !whole(r, [844, 390, hud, 0])).map((r) => `${t} : ${r.x} ${r.y}`));
    }
    expect(faults).toEqual([]);
    // Relevé avant, à l'écran : treize sauts.
    expect(seen.jumps.length).toBeLessThanOrEqual(4);
  });

  it("sortie et retour par les quatre bords : jamais coupées ni couvertes, elles reviennent, sans clignoter sous un doigt qui tremble", () => {
    for (const [name, screen] of Object.entries(screens)) for (const down of [false, true]) {
      const [width, height, hud, tile] = screen, size = down ? height : width, seen = follow(), faults = new Set<string>(), out = [0, 0];
      let last: TipSpots | null = null, now = 0;
      const at = (q: number) => {
        const u = down ? width * 0.35 : q, v = down ? q : height * 0.62, tips = [tip(u, v, 81, tile), tip(u - tile, v + tile, 67, tile)];
        last = placeTips(tips, 54, width, height, hud, last, now += 16);
        seen.next(tips, last);
        for (const fault of [...wrong(tips, last), ...boxes(last).some((r) => r.x > -9000 && !whole(r, screen)) ? ["coupée"] : []]) faults.add(`${q} : ${fault}`);
        // Point juste hors de l'écran : combien de fois son étiquette l'annonce encore. Au bord, il n'y a pas toujours place pour deux.
        tips.forEach((t, i) => { if (last!.spots[i] && (t.u < 0 || t.u > width || t.v < 0 || t.v > height)) out[i]++; });
        return last.spots;
      };
      const middle = Math.round(size * (down ? 0.6 : 0.3)), path = [middle, -110, size + 110, middle], where = `${name}, ${down ? "haut et bas" : "gauche et droite"}`;
      const start = at(middle).map((s) => s !== null);
      for (let leg = 1; leg < path.length; leg++) for (let q = path[leg - 1]; q !== path[leg]; q += Math.sign(path[leg] - path[leg - 1])) for (const shake of [0, 3, 0]) at(q + shake);
      for (let i = 0; i < 60; i++) at(middle);
      expect([...faults], where).toEqual([]);
      expect(at(middle).map((s) => s !== null), where).toEqual(start);
      expect(out[0] + out[1], where).toBeGreaterThan(400);
      // Deux sauts de la même étiquette en moins de 12 images : un clignotement.
      const flicker = seen.jumps.filter(({ i, frame }, n) => seen.jumps.slice(0, n).some((j) => j.i === i && frame - j.frame < 12));
      expect(flicker.length, where).toBeLessThanOrEqual(1);
    }
  }, 30_000);

  /** Téléphone couché, page des retrouvailles ouverte, Victor à une case de Zoe : la carte libre balayée par 99 vues, 11 sur 9. */
  const band: typeof screens[string] = [844, 390, [box(8, 8, 828, 46), box(476, 60, 360, 270), box(8, 334, 828, 50), box(8, 60, 459, 44), box(8, 286, 60, 44)], 13.4];
  const views = Array.from({ length: 99 }, (_, i) => [Math.round(6 + Math.floor(i / 9) * 46.2), Math.round(20 + i % 9 * 38.75)] as const);
  const duo = (x: number, y: number) => [tip(x - 13, y - 11, 81, 13.4), tip(x, y, 67, 13.4)];
  /** Un colon que ni l'interface ni le bord ne cachent. */
  const bare = ({ u, v }: Tip) => u >= 0 && v >= 0 && !band[2].some((r) => u >= r.x && u <= r.x + r.width && v >= r.y && v <= r.y + r.height);
  const pose = (tips: readonly Tip[], last: TipSpots | null, now: number) => placeTips(tips, 54, 844, 390, band[2], last, now);
  const cut = (placed: TipSpots) => boxes(placed).some((r) => r.x > -9000 && !whole(r, band));

  it("sur la carte libre, au repos, chaque colon visible a son étiquette, quel que soit le chemin", () => {
    const missing: string[] = [], faults: string[] = [];
    let targets = 0, now = 0, last: TipSpots | null = null;
    for (const [x, y] of views) {
      const tips = duo(x, y), judge = (placed: TipSpots, start: string) => {
        tips.forEach((t, i) => { if (bare(t) && !placed.spots[i]) missing.push(`${["Victor", "Zoe"][i]} ${x},${y} depuis ${start}`); });
        if (cut(placed) || wrong(tips, placed).length) faults.push(`${x},${y} depuis ${start}`);
      };
      targets += tips.filter(bare).length;
      // D'une vue à la suivante, puis 0,9 s d'arrêt, comme sur le relevé.
      for (let i = 0; i < 54; i++) last = pose(tips, last, now += 1000 / 60);
      judge(last!, "la vue d'avant");
      // Puis avec une étiquette, ou les deux, disparue juste avant.
      const cold = pose(tips, null, 0), [victor, zoe] = cold.spots;
      judge(cold, "rien");
      for (const spots of [[null, null], [null, zoe], [victor, null]]) {
        let next: TipSpots = { ...cold, spots, moved: 0 };
        for (let t = 50; t <= 900; t += 50) next = pose(tips, next, t);
        judge(next, spots.map((s) => (s ? "une" : "aucune")).join(" et "));
      }
    }
    // Relevé avant : onze cibles sur 138 sans étiquette.
    expect([targets, missing, faults]).toEqual([137, [], []]);
  }, 30_000);

  it("contre la page, deux étiquettes qui tiennent tout juste restent toutes les deux", () => {
    // Zoe à 8 px de la page. L'une se rapprochait de son colon, l'autre n'avait plus de place à l'image suivante.
    for (const y of [59, 98, 136, 175, 214, 253, 291, 330]) {
      const tips = duo(468, y);
      let last = pose(tips, null, 0);
      for (let i = 1; i <= 120; i++) {
        last = pose(tips, last, i * 1000 / 60);
        expect([last.spots.map((s) => s !== null), cut(last), wrong(tips, last)], `${y}, image ${i}`).toEqual([[true, true], false, []]);
      }
    }
  });

  it("deux lieux l'un sous l'autre, tout juste la place : les deux repères s'affichent, l'un au-dessus de l'autre", () => {
    const [width, height, hud] = screens.étroit;
    // Une page sans lieu à montrer ne pose rien, d'une image à l'autre.
    expect(placeTips([], 0, width, height, hud, placeTips([], 0, width, height, hud, null, 0), 16).spots).toEqual([]);
    for (const u of [86, 115, 202]) {
      const tips = [tip(u, 274, 137), tip(u, 294, 151)], placed = placeTips(tips, 0, width, height, hud, null, 0);
      expect(boxes(placed).map((b) => whole(b, screens.étroit)), String(u)).toEqual([true, true]);
      expect(wrong(tips, placed), String(u)).toEqual([]);
    }
  });

  it("d'une vue à l'autre sur la carte libre, aucune étiquette n'est coupée ni ne manque plus d'une demi-seconde", () => {
    const faults = new Set<string>(), gone = [0, 0];
    let longest = 0, last: TipSpots | null = null, now = 0;
    for (const down of [false, true]) for (let row = 0; row < (down ? 11 : 9); row++) {
      const [x, y] = views[down ? row * 9 : row];
      last = null;
      for (let q = 0; q <= (down ? 310 : 462); q += 3) {
        const tips = down ? duo(x, 20 + q) : duo(6 + q, y);
        last = pose(tips, last, now += 1000 / 60);
        if (cut(last) || wrong(tips, last).length) faults.add(`${down ? "colonne" : "ligne"} ${row}, ${q}`);
        tips.forEach((t, i) => { gone[i] = bare(t) && !last!.spots[i] ? gone[i] + 1 : 0; longest = Math.max(longest, gone[i]); });
      }
    }
    expect([...faults]).toEqual([]);
    // Au bord du feuillet, il n'y a pas toujours place pour deux au passage. Relevé avant : environ une seconde.
    expect(longest).toBeLessThanOrEqual(30);
  });

  it("laissent leurs choix sur la page quand ils sont hors de la vue", () => {
    const data = [0, 0, 0, 1800, 0, 0, 0, 1, 67, 80, 1, 1, 1, 30, 40, 1, 1, 1];
    const page = renderToStaticMarkup(createElement(StarPage, { data, names: "Marie et Louis", renderer: { current: null }, order: () => {}, fold: () => {}, album: () => {} }));
    const leaf = page.slice(page.indexOf("<aside"));
    expect(page.match(/class="star-marker"/g)).toHaveLength(2);
    expect(leaf).not.toContain("star-marker");
    for (const place of ["67, 80", "30, 40"]) expect(leaf).toContain(place);
    expect(leaf).toContain("Préserver leur repos");
    // Seul « Observer » attend un lieu, que ces deux boutons choisissent sans le repère.
    expect(leaf.match(/disabled=""/g)).toHaveLength(1);
  });
});

describe("portraits", () => {
  const read = (file: string) => readFileSync(new URL("../src/ui/" + file, import.meta.url), "utf8");
  const colony = read("colony.css"), css = read("fieldbook.css");
  const badge = (id: number, name: string) => ({ id, name, initial: "M", color: "#000000", hp: 100, downed: false, sleeping: false, sick: false, mood: 80, job: "", traits: [] });

  it("d'homonymes : le numéro n'est jamais coupé, un prénom unique garde sa carte", () => {
    const names = ["Maxime", "Marie n°2", "Marie-Antoinette n°1234"];
    const html = renderToStaticMarkup(createElement(ColonistBar, { colonists: names.map((name, id) => badge(id, name)), selection: [], onSelect: () => {}, onFocus: () => {} }));
    expect([...html.matchAll(/class="(colonist-badge[^"]*)"/g)].map((m) => m[1])).toEqual(["colonist-badge", "colonist-badge twin", "colonist-badge twin"]);
    for (const name of names) expect(html).toContain(`<span class="colonist-name">${name}</span>`);
    // Sans « flex: none », la barre pleine ramène la carte à sa largeur minimale et le numéro devient « … ».
    expect([...(colony + css).matchAll(/\.twin[^{]*\{([^}]*)\}/g)].map((m) => m[1].trim())).toEqual(["flex: none; width: max-content; padding-right: 14px;"]);
    for (const [, rule] of (colony + css).matchAll(/\.colonist-(?:badge|name)[^{},]*\{([^}]*)\}/g)) expect(rule).not.toContain("max-width");
  });

  it("la barre défile et s'arrête avant la boussole sur téléphone", () => {
    expect(colony).toMatch(/\.colonist-bar \{[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto;/);
    const [, right, width] = /\.field-compass \{ top: 163px; right: (\d+)px; width: (\d+)px; \}/.exec(css)!.map(Number);
    const [, stop] = /\.colonist-bar \{ top: 158px; right: (\d+)px; \}/.exec(css)!.map(Number);
    // Le cadre de la carte et sa bordure décalent la boussole de 3 px.
    expect(stop).toBeGreaterThan(right + width + 3);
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
    expect(colony).toContain("top: 180px; max-height: calc(100dvh - 290px)");
    expect(desk).toContain(".first-steps.aid-panel { max-height: max(96px, calc(100dvh - max(290px, 284px + var(--status-height, 47px)))); }");
    // Dès 840 px, le carnet d'entraide et le feu de prairie suivent la page de gauche, replis compris.
    expect(desk).toContain(".first-steps.aid-panel { top: var(--page-top); max-height: max(96px, calc(100dvh - var(--page-top) - max(168px, 104px + var(--status-height, 47px)))); }");
  });

  it("« Premiers pas » ne couvre ni l'urgence ni l'avis, quelle que soit la hauteur de la rangée", () => {
    const desk = css.slice(css.indexOf("/* Grand écran : la rangée du bas"), css.indexOf("/* Petit écran : App"));
    expect(desk).toContain(`body .first-steps.guide-tab { display: flex; align-items: center; height: ${DESK_TAB}px;`);
    expect(desk).toContain(`:root[data-fold~="strip"] .first-steps.guide-tab { top: 88px; }`);
    expect(desk).toContain("body .first-steps.guide-open { top: 88px; max-height: max(34px, calc(100dvh - 192px - var(--status-height, 47px))); }");
    expect(desk).toContain(`:root[data-fold~="strip"] .resource-strip, body:has(.guide-open) :is(.resource-strip, .colonist-bar),`);
    for (let window = 501; window <= 1000; window++) for (let row = 40; row <= 320; row += 3) {
      const folds = deskGuide(window, row), top = window <= 580 ? 170 : 205, free = window - 96 - row, at = `${window} ${row}`;
      const [from, tall] = !folds.length ? [top, Math.max(96, window - top - 104 - row)] : [folds.includes("strip") ? 88 : top, DESK_TAB];
      if (folds.includes("tab")) expect(free, at).toBeLessThan(88 + DESK_TAB);
      else expect(from + tall, at).toBeLessThanOrEqual(free);
      // Ouvert à la demande, il s'arrête aussi au-dessus.
      if (folds.length && !folds.includes("tab")) expect(88 + Math.max(34, window - 192 - row), at).toBeLessThanOrEqual(free);
    }
    // 761 × 501, « Détails » ouvert, en marche puis en pause. Fermé, ou sur une fenêtre plus haute, il reste entier.
    expect(deskGuide(501, 208)).toEqual(["guide", "strip"]);
    expect(deskGuide(501, 199)).toEqual(["guide"]);
    for (const [window, row] of [[501, 101], [501, 139], [600, 154], [900, 208]]) expect(deskGuide(window, row)).toEqual([]);
    expect(deskGuide(560, 208)).toEqual(["guide"]);
  });

  it("la consigne de l'outil est une étiquette de la rangée, seule à nommer l'outil", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    const row = app.slice(app.indexOf("<StatusBar "), app.indexOf("</StatusBar>"));
    expect(row).toContain("{!compact && toolHint}");
    expect(app).toContain("{compact && toolHint}");
    expect(colony).toContain(".colony-status > .tool-hint { position: static; transform: none;");
    expect(colony + readFileSync(new URL("../src/ui/CommandDock.tsx", import.meta.url), "utf8")).not.toContain("active-tool-label");
  });

  it("l'urgence posée sur l'en-tête a un fond opaque, survolée ou non", () => {
    expect(colony).toMatch(/body:has\(\.command-drawer\) \.colony-status > \.vital \{ background: #[0-9a-f]{6}; \}/);
    expect(colony).toMatch(/body:has\(\.command-drawer\) \.colony-status > \.vital:hover \{ background: #[0-9a-f]{6}; \}/);
  });
});

describe("grand écran : aucun élément n'en couvre un autre, aux limites des dispositions", () => {
  const css = ["colony", "fieldbook"].map((file) => readFileSync(new URL(`../src/ui/${file}.css`, import.meta.url), "utf8")).join("\n").replace(/\/\*[^]*?\*\//g, "");
  /** Coupe au séparateur, hors des parenthèses. */
  function parts(text: string, separator: string): string[] {
    const found = [""];
    let depth = 0;
    for (const c of text) {
      if (c === "(") depth++;
      if (c === ")") depth--;
      if (c === separator && depth === 0) found.push("");
      else found[found.length - 1] += c;
    }
    return found.map((part) => part.trim()).filter(Boolean);
  }
  /** Déclarations en vigueur à cette taille, par sélecteur ; la dernière écrite l'emporte. */
  const sheets = new Map<string, Map<string, Record<string, string>>>();
  function sheet(width: number, height: number) {
    const key = width + " " + height, known = sheets.get(key);
    if (known) return known;
    const rules = new Map<string, Record<string, string>>();
    sheets.set(key, rules);
    const add = (selectors: string, body: string) => {
      for (const selector of parts(selectors, ",")) {
        const rule = rules.get(selector) ?? {};
        rules.set(selector, rule);
        for (const line of parts(body, ";")) {
          const name = line.slice(0, line.indexOf(":")).trim(), value = line.slice(line.indexOf(":") + 1).trim();
          if (name !== "inset") rule[name] = value;
          else {
            const [top, right = top, bottom = top, left = right] = parts(value, " ");
            Object.assign(rule, { top, right, bottom, left });
          }
        }
      }
    };
    const applies = (media: string) => media.split(",").some((query) => {
      const limits = [...query.matchAll(/\((min|max)-(width|height): (\d+)px\)/g)];
      return limits.length > 0 && limits.every(([, edge, side, px]) => {
        const size = side === "width" ? width : height;
        return edge === "min" ? size >= Number(px) : size <= Number(px);
      });
    });
    for (const [, media, body, selectors, own] of css.matchAll(/@media ([^{]+)\{((?:[^{}]*\{[^{}]*\})*)\s*\}|([^{}@]+)\{([^{}]*)\}/g)) {
      if (selectors !== undefined) add(selectors, own);
      else if (applies(media)) for (const [, inner, rule] of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) add(inner, rule);
    }
    return rules;
  }

  /** `aid` : carnet d'entraide ou feu de prairie. */
  type Open = { page?: boolean; aid?: boolean; story?: boolean; panel?: "work-panel" | "panel" };
  type Box = readonly [left: number, top: number, right: number, bottom: number];
  /** Applique `fitHud`, puis place chaque élément comme le ferait la feuille de style, à sa hauteur la plus grande. */
  function layout(width: number, height: number, row: number, { page, aid, story, panel }: Open, badges = 490) {
    const dataset: Record<string, string> = {};
    const at = (left: number, right = left) => ({ getBoundingClientRect: () => ({ left, right }) });
    const panelWidth = panel === "work-panel" ? 680 : 380;
    vi.stubGlobal("window", { innerWidth: width, innerHeight: height, matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("document", {
      documentElement: { dataset, style: { setProperty: () => {} } }, querySelectorAll: () => [],
      querySelector: (s: string) => s === ".status-stack > .colony-status:not(.status-risks)"
        ? { scrollHeight: row, offsetHeight: 0, clientHeight: 0, childElementCount: 3, querySelector: () => null }
        : s === ".beacon-page:not(.frost-return)" ? (page ? { getAttribute: () => "page " + row } : null)
          : s === ".aid-panel" ? (aid ? { ...at(width < 840 ? width - 351 : 16), getAttribute: () => "entraide " + row } : null)
          : s === ".traveler" ? (story ? { ...at(width - 330), getAttribute: (name: string) => name === "data-open" ? "true" : "carnet " + row } : null)
            : s.startsWith(".panel, ") ? (panel ? { ...at(width - 16 - panelWidth), className: panel + row, matches: () => panel === "panel" } : null)
              : s === ".colonist-bar" ? { ...at(16, width - 200), lastElementChild: at(badges - 100, badges) } : null,
    });
    fitHud();
    const folds = parts(dataset.fold, " "), rules = sheet(width, height);
    const states = folds.map((name) => `:root[data-fold~="${name}"]`);
    /** Du moins au plus prioritaire. */
    const pick = (name: string, ...selectors: string[]) => selectors.reduce<string | undefined>((value, s) => rules.get(s)?.[name] ?? value, undefined);
    const wide = ":is(.work-panel, .trade-panel, .help-panel)", other = ":is(.panel, .craft-panel, .research-panel, .factions-panel, .journal-panel, .options-panel, .caravan-panel, .stock-panel)";
    const hasWide = "body:has(.work-panel, .trade-panel, .help-panel)";
    const bodies = ["body", ...(page || aid ? ["body:has(.beacon-page, .aid-panel)"] : []), ...(panel ? ["body:has(.has-panel)"] : []), ...(panel === "work-panel" ? [hasWide] : [])];
    const vars: Record<string, string | undefined> = {
      "--status-height": row + "px", "--hint": "0px", "--panel-alerts": "0px",
      "--page-top": pick("--page-top", ":root", ...states),
      "--panel-top": pick("--panel-top", "body", ...states.map((s) => s + " body")),
      "--toast-left": pick("--toast-left", ...bodies), "--toast-right": pick("--toast-right", ...bodies),
    };
    const px = (text?: string): number | undefined => {
      if (text === undefined || text === "auto") return undefined;
      const plain = text.replace(/var\((--[\w-]+)(?:, [^()]*)?\)/g, (_, name: string) => `(${vars[name]})`)
        .replace(/100dvh/g, String(height)).replace(/100(%|vw)/g, String(width)).replace(/px/g, "")
        .replace(/calc\(/g, "(").replace(/\b(min|max)\(/g, "Math.$1(");
      return Number(new Function("return " + plain)());
    };
    /** `tall` : hauteur connue ; sinon la hauteur maximale. */
    const box = (selectors: string[], tall?: number): Box => {
      const get = (name: string) => px(pick(name, ...selectors));
      const w = get("width")!, h = tall ?? get("max-height")!;
      const left = get("left") ?? width - get("right")! - w, top = get("top") ?? height - get("bottom")! - h;
      return [left, top, left + w, top + h];
    };
    const boxes: Record<string, Box> = {
      rangée: [20, height - 96 - row, 20 + px(pick("max-width", ".colony-status"))!, height - 96],
      commandes: [16, height - 76, width - 16, height - 14],
      messages: box([".toasts", ...(panel ? ["body:has(.has-panel) .toasts"] : []), ...(panel === "work-panel" ? [hasWide + " .toasts"] : []),
        ...(story ? ['body:has(.traveler[data-open="true"]) .toasts'] : panel ? [] : ['body:has(.status-stack):not(:has(.traveler[data-open="true"], .has-panel)) .toasts'])], 59),
    };
    if (!folds.includes("portraits")) {
      const top = px(pick("top", ".colonist-bar"))!;
      boxes.portraits = [16, top, badges, top + (height <= 580 ? 40 : 55)];
    }
    if (!folds.includes("resources")) boxes.ressources = [16, 88, width > 800 ? 679 : 549, 122];
    if (page) boxes.page = box([".first-steps", ".first-steps.beacon-page", ".first-steps.beacon-page:not(.frost-return)"]);
    else if (aid) boxes.entraide = box([".first-steps", ".first-steps.aid-panel"]);
    else if (panel !== "work-panel") boxes.guide = box([".first-steps"]);
    if (story) boxes.carnet = box([".first-steps", ".first-steps.traveler", ...(dataset.story === "low" ? [':root[data-story="low"] .first-steps.traveler'] : [])]);
    if (panel) boxes.panneau = box(["." + panel, panel === "panel" ? other : wide]);
    if (!story && !panel) boxes.minicarte = [width - 224, height - 96 - 233, width - 16, height - 96];
    const compass = (story || panel) && pick("visibility", ...states.map((s) => s + " body:has(.traveler, .has-panel) .field-compass")) === "hidden";
    // Le cadre de la carte et sa bordure décalent la boussole de 9 px.
    const size = px(pick("width", ".field-compass"))!, top = px(pick("top", ".field-compass"))! + 9, right = width - 9 - px(pick("right", ".field-compass"))!;
    if (!compass) boxes.boussole = [right - size, top, right, top + size];
    return { boxes, folds };
  }

  const WIDTHS = [761, 800, 801, 839, 840, 951, 952, 983, 984, 985, 999, 1000, 1024, 1199, 1200, 1280, 1283, 1284, 1285, 1431, 1432, 1440];
  const HEIGHTS = [501, 580, 581, 600, 720, 760, 761, 768, 900];
  const OPEN: Open[] = [{}, { page: true }, { story: true }, { page: true, story: true }, { panel: "panel" }, { panel: "work-panel" }];

  for (const open of OPEN) it(`feuillets et panneau : ${JSON.stringify(open)}`, () => {
    // Au-dessus de 700 px, la consigne de l'outil ajoute sa ligne à l'urgence, au raid et à l'avertissement.
    for (const width of WIDTHS) for (const height of HEIGHTS) for (const row of height < 580 ? [48, 101] : height <= 700 ? [48, 101, 154] : [48, 101, 154, 188]) {
      const names = Object.entries(layout(width, height, row, open).boxes);
      for (const [i, [a, p]] of names.entries()) {
        expect(p.every(Number.isFinite), `${width}×${height} ${row} ${a}`).toBe(true);
        for (const [b, q] of names.slice(i + 1)) {
          const hit = p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
          expect(hit, `${width}×${height}, rangée ${row} : ${a} [${p}] et ${b} [${q}]`).toBe(false);
        }
      }
    }
  });

  // Une salle du monde n'a pas « Premiers pas ». Moins large, ou à côté d'un panneau trop proche, ce sont des cas exclus plus bas.
  for (const open of [{ aid: true }, { aid: true, story: true }, { aid: true, panel: "panel" }, { aid: true, panel: "work-panel" }] as Open[]) it(`carnet d'entraide ou feu de prairie : ${JSON.stringify(open)}`, () => {
    for (const width of WIDTHS.filter((w) => w > (open.panel === "work-panel" ? 1054 : 839))) for (const height of HEIGHTS) for (const row of height < 580 ? [48, 101] : height <= 700 ? [48, 101, 154] : [48, 101, 154, 188]) {
      const { entraide, ...others } = layout(width, height, row, open).boxes;
      expect(entraide.every(Number.isFinite)).toBe(true);
      expect(entraide[3] - entraide[1]).toBeGreaterThanOrEqual(96);
      for (const [name, q] of Object.entries(others)) {
        const hit = entraide[0] < q[2] && q[0] < entraide[2] && entraide[1] < q[3] && q[1] < entraide[3];
        expect(hit, `${width}×${height}, rangée ${row} : entraide [${entraide}] et ${name} [${q}]`).toBe(false);
      }
    }
  });

  it("carnet d'entraide et panneau : aux limites où ils se toucheraient, l'un cède à l'autre", () => {
    const code = readFileSync(new URL("../src/ui/compact.ts", import.meta.url), "utf8");
    const [, wide, narrow] = /useCrowded = \(wide: boolean\) => useMedia\(`\(max-width: \$\{wide \? (\d+) : (\d+)\}px\), \(max-height: 500px\)`\)/.exec(code)!.map(Number);
    // 16 px de marge de chaque côté, 8 px entre les deux : 335 px de carnet, 680 ou 380 px de panneau.
    expect(css).toMatch(/\.first-steps\.aid-panel \{[^}]*width: min\(335px/);
    expect(css).toContain(".work-panel { width: min(680px, calc(100% - 32px)); }");
    expect(wide + 1).toBe(16 + 335 + 8 + 680 + 16);
    // En dessous de 840 px, le carnet est à droite, comme tous les panneaux.
    expect(css).toMatch(new RegExp(`@media \\(min-width: ${narrow + 1}px\\) \\{\\s*\\.first-steps\\.aid-panel \\{ left: 16px; right: auto; \\}`));
    expect(narrow + 1).toBeGreaterThanOrEqual(16 + 335 + 8 + 380 + 16);
    // Il commence alors à la largeur moins 351 px : la marge des chantiers et du retour ne laisse rien les suivre sur leur ligne.
    const [, least, most, map, own] = /body:has\(\.aid-panel\) \.colony-status > :is\(\.site-risks, \[data-result\]\) \{ min-width: (\d+)px; margin-right: calc\(min\((\d+)px, 100vw - (\d+)px\) - (\d+)px\); \}/.exec(css)!.map(Number);
    expect(css).toContain(`max-width: min(${most}px, calc(100% - ${map}px)); font-size: 11px; }`);
    for (let width = 761; width <= narrow; width++) {
      const row = Math.min(most, width - map), margin = row - own;
      // De 310 px (retour d'un ordre) à 321 px (chantiers et leur barre), 5 px d'écart : rien de plus de 11 px ne tient après, et rien ne déborde.
      for (const box of [least, 321]) {
        expect(row - box - margin - 5, String(width)).toBeLessThanOrEqual(11);
        expect(box + margin, String(width)).toBeLessThanOrEqual(row);
      }
      expect(20 + 321, String(width)).toBeLessThan(width - 351);
    }
    // Même colonne que le récit : il s'efface, et revient à la fermeture.
    expect(css).toMatch(new RegExp(`@media \\(max-width: ${narrow}px\\), \\(max-height: 500px\\) \\{\\s*body:has\\(\\.aid-panel\\) \\.first-steps\\.traveler \\{ visibility: hidden; \\}`));
  });

  it("grande colonie : les messages passent sous les portraits et leur barre de défilement, à toutes les largeurs", () => {
    for (const width of WIDTHS) for (const height of HEIGHTS) for (const row of [48, 101]) for (const open of OPEN) {
      const { portraits, messages } = layout(width, height, row, open, width - 200).boxes;
      if (!portraits) continue;
      // Cartes de 51 px, ou 43 en fenêtre basse, 9 px de marge et 11 px de défilement.
      const bottom = portraits[1] + (height <= 580 ? 63 : 71);
      expect(messages[1], `${width}×${height}, rangée ${row}, ${JSON.stringify(open)}`).toBeGreaterThan(bottom);
    }
  });

  it("fenêtre basse : les messages restent à droite des chantiers posés à côté d'une page", () => {
    const [, left, own, rest] = /data-sites="aside"\] \.site-risks \{ position: fixed;[^}]*left: (\d+)px; width: min\((\d+)px, calc\(100% - (\d+)px\)\)/.exec(css)!.map(Number);
    for (const width of WIDTHS.filter((w) => w >= 1200)) for (const height of HEIGHTS.filter((h) => h <= 760)) {
      const { messages } = layout(width, height, 48, { page: true }).boxes;
      expect(messages[0], `${width}×${height}`).toBeGreaterThan(left + Math.min(own, width - rest));
      expect(messages[2] - messages[0], `${width}×${height}`).toBeGreaterThanOrEqual(240);
    }
  });

  it("« Travail » garde la place de défiler et les messages celle d'être lus", () => {
    for (const width of WIDTHS) for (const height of HEIGHTS) for (const row of [48, 101, 154]) for (const open of OPEN) {
      const { panneau, messages } = layout(width, height, row, open).boxes;
      if (open.panel === "work-panel") expect(panneau[3] - panneau[1], `${width}×${height} ${row}`).toBeGreaterThanOrEqual(150);
      expect(messages[2] - messages[0], `${width}×${height}`).toBeGreaterThanOrEqual(140);
    }
  });

  it("une fiche ouverte depuis un portrait ne le retire pas sous le double-clic", () => {
    for (const height of HEIGHTS) for (const row of [48, 101]) expect(layout(800, height, row, { panel: "panel" }).folds).toEqual([]);
    expect(layout(800, 501, 101, { panel: "work-panel" }).folds).toEqual(["portraits", "resources"]);
  });

  it("le carnet ne descend au bureau que si les portraits arrivent jusqu'à lui", () => {
    expect(layout(1280, 720, 48, { story: true }).boxes.carnet[1]).toBe(140);
    const { boxes } = layout(1280, 720, 48, { story: true }, 990);
    expect(boxes.carnet[1]).toBe(200);
    expect(boxes.portraits[3]).toBeLessThanOrEqual(200);
  });
});

describe("grand écran : chaque chantier à risque reste accessible", () => {
  type Open = { page?: boolean; story?: boolean; fiche?: boolean; work?: boolean };
  type Box = readonly [left: number, top: number, right: number, bottom: number];
  /** Hauteurs relevées avec une urgence : un chantier, puis deux et leur écart ; les autres étiquettes, zone dans la rangée ou à côté. */
  const ONE = 139, TWO = 281, BESIDE = [106, 141], AWAY = [134, 136];

  /** Passe par `fitHud`, puis place les éléments comme les feuilles de style. Rend l'écran avec ou sans le retour de l'ordre. */
  function place(width: number, height: number, open: Open, cards: number, map = 128) {
    // Canevas d'un pixel et demi par case, son cadre, et le bouton « Carte − » au-dessus.
    const minimap: Box = [width - 32 - 1.5 * map, height - 96 - 41 - 1.5 * map, width - 16, height - 96];
    const style = new Map<string, string>(), dataset: Record<string, string> = {};
    let receipt = 0;
    const at = (left: number, bottom = 0) => ({ getBoundingClientRect: () => ({ left, right: left, bottom }) });
    const name = [width, height, JSON.stringify(open), cards].join(" "), aside = () => dataset.sites === "aside";
    /** Sans retour d'ordre, la zone prend aussi la place qu'il aura. */
    const shown = () => Math.min(cards, parseInt(style.get("--site-room") ?? "9999") + (receipt ? 0 : RECEIPT));
    const zoneBox = (): Box => {
      const pageTop = dataset.fold!.includes("resources") ? 88 : dataset.fold!.includes("portraits") ? 135 : 200, rowTop = height - 96 - others() - (aside() ? 0 : shown());
      return aside()
        ? [390, pageTop, 390 + Math.min(321, width - 466), pageTop + Math.min(cards, Math.max(SITE_LEAST, height - pageTop - 104 - parseInt(style.get("--status-height")!)))]
        : [20, rowTop, 341, rowTop + shown()];
    };
    const rect = ([x, y, right, bottom]: Box) => ({ x, y, width: right - x, height: bottom - y });
    const sites = { childElementCount: 1, getBoundingClientRect: () => rect(zoneBox()), get scrollHeight() { return cards; }, get offsetHeight() { return shown(); }, get clientHeight() { return shown(); } };
    const others = () => (aside() ? AWAY : BESIDE)[receipt]!;
    const row = {
      get scrollHeight() { return others() + (aside() ? 0 : shown()); }, offsetHeight: 0, clientHeight: 0,
      get childElementCount() { return cards + receipt; },
      querySelector: (s: string) => s === ".site-risks" ? sites : s === ".vital" ? {} : s === "[data-result]" && receipt ? { offsetHeight: RECEIPT - 5 } : null,
    };
    const low = height <= 580, portraits = low ? 169 : 195;
    vi.stubGlobal("window", { innerWidth: width, innerHeight: height, matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("document", {
      documentElement: { dataset, style: { setProperty: (key: string, value: string) => style.set(key, value) } }, querySelectorAll: () => [],
      querySelector: (s: string) => s === ".status-stack > .colony-status:not(.status-risks)" ? row
        : s.startsWith(".beacon-page") ? (open.page ? { ...at(16), getAttribute: () => name } : null)
          : s === ".traveler" ? (open.story ? { ...at(width - 330), getAttribute: (key: string) => key === "data-open" ? "true" : name } : null)
            : s.startsWith(".panel, ") ? (open.fiche ? { ...at(width - 396), className: name, matches: () => true } : open.work ? { ...at(width - 696), className: name, matches: () => false } : null)
              : s === ".colonist-bar" ? at(16, portraits) : s === ".resource-strip" ? at(16, 122) : s === ".minimap" ? { getBoundingClientRect: () => rect(minimap) }
                : s.startsWith(".first-steps:not(") ? {} : null,
    });
    return (withReceipt: boolean) => {
      receipt = withReceipt ? 1 : 0;
      fitHud();
      const settled = JSON.stringify([dataset, ...style]);
      // Bornée, la zone ne change pas la mesure suivante.
      fitHud();
      expect(JSON.stringify([dataset, ...style]), name).toBe(settled);
      const folds = dataset.fold!.split(" "), status = parseInt(style.get("--status-height")!);
      const pageTop = folds.includes("resources") ? 88 : folds.includes("portraits") ? 135 : 200;
      const zone = zoneBox();
      const boxes: Record<string, Box> = { "l'en-tête": [16, 12, width - 16, 80], "la boussole": [width - 68, 80, width - 21, 170], "l'urgence": [20, height - 96 - others(), 580, height - 96] };
      if (!folds.includes("portraits") && !folds.includes("bar")) boxes["les portraits"] = [16, low ? 126 : 135, width - 200, portraits];
      if (!folds.includes("resources") && !folds.includes("strip")) boxes["les ressources"] = [16, 88, 549, 122];
      if (open.page) boxes["la page"] = [16, pageTop, 382, pageTop + Math.max(96, height - pageTop - Math.max(185, 104 + status))];
      else if (!folds.includes("tab")) {
        const top = folds.includes("strip") ? 88 : low ? 170 : 205;
        boxes["« Premiers pas »"] = [16, top, 316, top + (folds.includes("guide") ? DESK_TAB : Math.max(96, height - top - 104 - status))];
      }
      // Un récit ou un panneau la cache déjà.
      if (!open.story && !open.fiche && !open.work && dataset.map !== "under") boxes["la minicarte"] = minimap;
      if (open.story) boxes["le récit"] = [width - 330, 88, width - 18, height - 96];
      if (open.work) {
        const top = folds.includes("resources") ? 88 : folds.includes("portraits") ? 135 : low ? 170 : 205;
        boxes["« Travail »"] = [width - 696, top, width - 16, width <= 1284 ? top + Math.max(96, height - top - 104 - status) : height - 100];
      }
      if (open.fiche) boxes["la fiche"] = [width - 396, 88, width - 16, height - 96];
      const top = folds.includes("resources") ? 88 : folds.includes("portraits") ? 135 : low ? 170 : 205;
      /** Haut d'une fiche, et son bas jusqu'à 984 px de large. */
      const sheet = [top, top + Math.max(96, height - top - 104 - status)] as const;
      return { zone, boxes, sheet, aside: aside(), tab: folds.includes("tab"), map: dataset.map };
    };
  }

  const SIZES = [[761, 501], [761, 520], [800, 501], [900, 501], [900, 540], [900, 560], [900, 570], [900, 580], [900, 581], [900, 761], [1024, 560], [1024, 600], [1024, 768], [1280, 720], [1440, 900]] as const;
  const OPEN: Open[] = [{}, { page: true }, { fiche: true }, { work: true }, { page: true, fiche: true }, { page: true, story: true }];

  for (const open of OPEN) for (const cards of [ONE, TWO]) it(`${cards === ONE ? "un chantier" : "deux chantiers"}, ouverts : ${JSON.stringify(open)}`, () => {
    for (const [width, height] of SIZES) {
      const see = place(width, height, open, cards), steps = [see(false), see(true), see(false)];
      for (const [i, { zone, boxes, tab }] of steps.entries()) {
        const id = `${width}×${height}, ${["avant", "pendant", "après"][i]} le retour`;
        for (const [other, box] of Object.entries(boxes)) {
          const hit = zone[0] < box[2] && box[0] < zone[2] && zone[1] < box[3] && box[1] < zone[3];
          expect(hit, `${id} : chantiers [${zone}] et ${other} [${box}]`).toBe(false);
        }
        // Un chantier entier sans défiler, sauf si une page et la colonne de droite, ou « Travail », prennent la place : titre et « Voir » alors.
        expect(zone[3] - zone[1], id).toBeGreaterThanOrEqual(open.work || open.page && (open.fiche || open.story) ? SITE_LEAST : ONE);
        if (!open.page) expect(tab, id).toBe(false);
        // « Travail » : son titre et une ligne entière au moins. Fenêtre basse : juste au-dessus des chantiers une fois le retour là, à moins de sa ligne sinon.
        const work = boxes["« Travail »"];
        if (work) expect(work[3] - work[1], id).toBeGreaterThanOrEqual(104);
        if (work && height <= 580) {
          expect(zone[1] - work[3], id).toBeGreaterThanOrEqual(8);
          expect(zone[1] - work[3], id).toBeLessThan(i === 1 ? 9 : 8 + RECEIPT);
        }
      }
      // Le retour prend au plus sa ligne au bas de la zone. Bornée, elle ne change pas de haut, et tout revient ensuite.
      const [before, during, after] = steps.map(({ zone }) => zone[3] - zone[1]) as [number, number, number];
      expect(after, `${width}×${height}`).toBe(before);
      expect(before - during).toBeGreaterThanOrEqual(0);
      expect(before - during).toBeLessThanOrEqual(RECEIPT);
      if (before - during === RECEIPT) expect(steps[1]!.zone[1], `${width}×${height}`).toBe(steps[0]!.zone[1]);
      // La page ne bouge ni à l'arrivée du retour ni à son départ, fenêtre haute comprise ; « Travail » garde au moins son haut.
      if (open.page) expect(new Set(steps.map(({ boxes }) => String(boxes["la page"]))).size, `${width}×${height}`).toBe(1);
      if (open.work) expect(new Set(steps.map(({ boxes }) => boxes["« Travail »"]![1])).size, `${width}×${height}`).toBe(1);
      // À côté de la page, rien ne bouge du tout.
      if (steps[0]!.aside) expect(steps.map(({ zone }) => zone)).toEqual([steps[0]!.zone, steps[0]!.zone, steps[0]!.zone]);
      if (open.page && !open.fiche && !open.story) expect(steps[0]!.aside).toBe(height <= 760);
    }
  });

  it("une fiche ne monte pas quand le retour d'un ordre arrive ou s'efface, et reste au-dessus des chantiers", () => {
    for (const [width, height] of [[761, 501], [890, 667], [900, 675], [890, 690], [984, 690], [900, 700], [900, 708], [900, 709], [900, 720], [900, 780], [984, 900]] as const) for (const cards of [ONE, TWO]) {
      const see = place(width, height, { fiche: true }, cards), steps = [see(false), see(true), see(false)];
      expect(new Set(steps.map(({ sheet }) => sheet[0])).size, `${width}×${height}, ${cards}`).toBe(1);
      if (height >= 667 && cards === ONE) for (const { sheet, zone } of steps) {
        expect(sheet[1], `${width}×${height}`).toBeLessThanOrEqual(zone[1]);
        expect(sheet[1] - sheet[0], `${width}×${height}`).toBeGreaterThanOrEqual(120);
      }
    }
    // Fenêtre assez haute pour le retour : les portraits restent sous le double-clic qui ouvre la fiche.
    expect(place(900, 720, { fiche: true }, ONE)(false).sheet[0]).toBe(205);
  });

  it("la minicarte ne s'efface que si la zone placée à côté d'une page l'atteint, à la taille de la carte", () => {
    const under = (width: number, height: number, cards: number, map?: number, open: Open = { page: true }) => place(width, height, open, cards, map)(false).map;
    // Partie normale, 128 × 128 : dès un chantier sur une fenêtre basse. Petite carte d'essai : elle reste plus bas.
    expect(under(761, 501, ONE)).toBe("under");
    expect(under(934, 501, ONE)).toBe("under");
    expect(under(761, 501, ONE, 48)).toBe("");
    // Assez large ou assez haut, ou sans page : elle reste.
    for (const [width, height] of [[935, 501], [1024, 600], [1440, 900], [761, 760]] as const) expect(under(width, height, ONE), `${width}×${height}`).toBe("");
    expect(under(761, 501, TWO, 128, {})).toBe("");
    expect(readFileSync(new URL("../src/ui/fieldbook.css", import.meta.url), "utf8")).toContain(':root[data-map="under"] .minimap { visibility: hidden; }');
  });

  it("« Travail » : une ligne entière tient sous son titre, même à son plancher", () => {
    const css = readFileSync(new URL("../src/ui/fieldbook.css", import.meta.url), "utf8"), colony = readFileSync(new URL("../src/ui/colony.css", import.meta.url), "utf8");
    const [, top, bottom] = /\(max-height: 580px\) \{\n  \.work-panel \{ padding: (\d+)px 16px; \}\n  \.work-panel \.panel-title \{ padding: 0 0 (\d+)px; \}/.exec(css)!.map(Number);
    // Bordures du panneau, bouton de fermeture et filet du titre, puis la case la plus haute.
    const head = 2 + top! + 30 + bottom! + 1;
    const [, cell = 0, margin = 0] = /\.work-panel \.work-cell \{ width: 50px; height: (\d+)px; scroll-margin: (\d+)px; \}/.exec(colony)!.map(Number);
    expect(head + cell).toBeLessThanOrEqual(96);
    const under = Number(/\.work-panel \{ scroll-padding-top: (\d+)px; \}/.exec(css)![1]);
    expect(under).toBeGreaterThanOrEqual(head - 2 - 1);
    // Atteinte au clavier, elle y tient avec sa marge.
    expect(under + cell + 2 * margin).toBeLessThanOrEqual(96 - 2);
    expect(head + 2 * cell).toBeLessThanOrEqual(PANEL_ROOM + 2);
  });

  it("garde le titre et « Voir la dernière issue », et les repères de la feuille de style", () => {
    expect(siteRoom(501, 141, 124)).toBe(140);
    expect(siteRoom(501, 300, 192)).toBe(SITE_LEAST);
    const css = readFileSync(new URL("../src/ui/fieldbook.css", import.meta.url), "utf8");
    expect(css).toMatch(new RegExp(`\\.colony-status > \\.site-risks \\{[^}]*max-height: calc\\(var\\(--site-room, 100dvh\\) \\+ ${RECEIPT}px\\);[^}]*overflow: hidden auto;[^}]*scrollbar-gutter: stable;`));
    // Avant la règle « à côté de la page », de même force : c'est elle qui doit l'emporter.
    const held = css.indexOf(".colony-status:has(> [data-result]) > .site-risks { max-height: var(--site-room, none); }");
    expect(held).toBeGreaterThan(0);
    expect(css.indexOf(':root[data-sites="aside"] .site-risks {')).toBeGreaterThan(held);
    // Carte défilée jusqu'à « Finir depuis » : le nom du colon et la raison de l'attente restent lisibles, sans déplacer le focus.
    expect(css).toMatch(/\.site-risks \.passage-risk > strong \{ position: sticky; top: 0; z-index: 1; [^}]*background: #[0-9a-f]{6}; \}/);
    expect(css).toMatch(/\.site-risks \.site-acts\[data-waiting\] \{ position: sticky; bottom: 0; background: #[0-9a-f]{6}; \}/);
    // 761 × 501, page et récit, retour de l'ordre là : nom, « Voir » (28 px) et raison sur deux lignes tiennent ensemble.
    const pad = Number(/\.site-risks \.passage-risk \{ padding-top: (\d+)px; \}/.exec(css)![1]), line = Number(/\.site-risks \.site-wait \{ line-height: ([\d.]+); \}/.exec(css)![1]);
    const [, up, inner] = /\.site-risks \.passage-risk > strong \{[^}]*margin: -(\d+)px 0; padding: (\d+)px 0;/.exec(css)!.map(Number);
    const name = 1 + pad + 18, see = name + 5;
    expect(see + 28 + 2 * 12 * line).toBeLessThanOrEqual(siteRoom(501, 124, 192));
    // Le fond du nom, défilé ou non, ne mord pas sur « Voir » et ne remonte pas hors de sa carte.
    expect(name + inner!).toBeLessThanOrEqual(see);
    expect(pad).toBeGreaterThanOrEqual(up!);
    expect(css).toContain(`:root[data-sites="aside"] .site-risks { position: fixed; top: var(--page-top); left: 390px; width: min(321px, calc(100% - 466px)); max-height: max(${SITE_LEAST}px, calc(100dvh - var(--page-top) - 104px - var(--status-height, 47px))); }`);
    // Petit écran : la zone des chantiers est bornée et défile déjà.
    expect(readFileSync(new URL("../src/ui/colony.css", import.meta.url), "utf8")).toContain(".status-risks { flex-direction: column; max-height: 40dvh; overflow: hidden auto; }");
  });
});

describe("mesure du HUD", () => {
  /** Faux écran : hauteurs des alertes et de la rangée, nombre d'étiquettes, page de gauche. */
  function screen(at: { compact?: boolean; width: number; height: number; alerts?: number; row: number; tags?: number; vital?: boolean; page?: string; reminder?: boolean; guide?: boolean; tool?: boolean; open?: boolean; lost?: boolean; risks?: number; portraits?: number; stores?: number; leaf?: boolean }) {
    const style = new Map<string, string>(), dataset: Record<string, string> = {};
    const state = { ...at };
    const row = {
      get scrollHeight() { return state.row; }, offsetHeight: 0, clientHeight: 0,
      getBoundingClientRect: () => ({ x: 10, y: state.height - 82 - state.row, width: 300, height: state.row }),
      get childElementCount() { return state.tags ?? 3; },
      querySelector: (s: string) => (({ ".vital": state.vital, ".tool-hint": state.tool, "details[open]": state.open, ".aid-unconfirmed": state.lost } as Record<string, boolean | undefined>)[s] ? {} : null),
    };
    vi.stubGlobal("window", {
      get innerWidth() { return state.width; }, get innerHeight() { return state.height; },
      matchMedia: (text: string) => ({ matches: text === COMPACT && !!state.compact }),
    });
    vi.stubGlobal("document", {
      documentElement: { dataset, style: { setProperty: (name: string, value: string) => style.set(name, value) } },
      querySelectorAll: (s: string) => (s === ".status-alarm" && state.alerts ? [{ offsetHeight: state.alerts - 5 }] : []),
      querySelector: (s: string) => s === ".status-stack > .colony-status:not(.status-risks)" ? row
        : s === ".status-stack" ? { offsetHeight: (state.alerts ?? 0) + state.row }
          : s === ".status-risks" ? (state.risks ? { scrollHeight: state.risks, offsetHeight: state.risks, clientHeight: state.risks } : null)
          : s === ".beacon-page:not(.frost-return)" || s === ".beacon-page" ? (state.page ? { getAttribute: () => state.page } : null)
            : s === ".colonist-bar" || s === ".resource-strip" ? { getBoundingClientRect: () => ({ left: 16, right: 549, bottom: s === ".colonist-bar" ? state.portraits ?? 0 : state.stores ?? 0 }) }
            : s === ".meal-return, .frost-return" ? (state.reminder ? {} : null)
              : s.startsWith(".first-steps:not(") ? (state.guide ? {} : null)
                : s.startsWith('.traveler[data-open="true"]') && state.leaf ? { matches: (own: string) => own === ".beacon-page", getBoundingClientRect: () => ({ x: 8, y: 155, top: 155, width: 344, height: 100 }) } : null,
    });
    return (next: Partial<typeof at> = {}) => {
      Object.assign(state, next);
      fitHud();
      return [dataset.fold, style.get("--status-height"), style.get("--risks-height"), dataset.leaf].slice(0, state.leaf !== undefined ? 4 : state.risks === undefined ? 2 : 3);
    };
  }

  it("761 × 501 : « Premiers pas » se réduit quand « Détails » s'ouvre et revient quand il se ferme", () => {
    const fit = screen({ width: 761, height: 501, row: 101, vital: true, lost: true, guide: true });
    expect(fit()).toEqual(["", "101px"]);
    expect(fit({ open: true, row: 208 })).toEqual(["guide strip", "208px"]);
    // L'urgence perd une ligne : rien ne clignote.
    expect(fit({ row: 191 })).toEqual(["guide strip", "208px"]);
    expect(fit({ open: false, row: 101 })).toEqual(["", "101px"]);
    // L'avis expire déplié, l'urgence reste : tout revient aussi.
    expect(fit({ open: true, row: 208 })[0]).toBe("guide strip");
    expect(fit({ open: false, lost: false, row: 48 })).toEqual(["", "48px"]);
    // Masqué par le joueur ou caché sous une page : les ressources restent.
    expect(fit({ open: true, lost: true, row: 208, guide: false })[0]).toBe("");
    expect(fit({ guide: true, page: "Premier panier" })[0]).not.toContain("strip");
  });

  // Hauteurs relevées avec une urgence et un chantier à risque : avant l'ordre, avec son retour, puis une fois effacé.
  for (const [width, height, before, during] of [
    [761, 501, "guide strip bar", "guide tab bar strip"],
    [900, 560, "guide", "guide strip bar"],
    [1024, 600, "guide", "guide strip"],
    [1440, 900, "", ""],
  ] as const) it(`${width} × ${height} : portraits et ressources laissent sa place au chantier, le temps du retour seulement`, () => {
    const portraits = height <= 580 ? 169 : 195;
    const fit = screen({ width, height, row: 244, tags: 8, vital: true, guide: true, portraits, stores: 122 });
    for (const [row, tags, expected] of [[244, 8, before], [305, 9, during], [246, 8, before]] as const) {
      const [folds] = fit({ row, tags }), top = height - 96 - row;
      expect(folds).toBe(expected);
      // Rien de visible au-dessus ne descend jusqu'à la première ligne, qui reste sous l'en-tête.
      expect(top).toBeGreaterThanOrEqual(80);
      if (!folds!.includes("bar")) expect(portraits).toBeLessThanOrEqual(top);
      if (!folds!.includes("strip")) expect(122).toBeLessThanOrEqual(top);
      const guide = folds!.includes("tab") ? 0 : folds!.includes("strip") ? 88 + DESK_TAB : folds!.includes("guide") ? (height <= 580 ? 170 : 205) + DESK_TAB : 0;
      expect(guide).toBeLessThanOrEqual(top);
    }
    // Texte de l'urgence sur une ligne de moins : rien ne clignote.
    expect(fit({ row: 230 })[0]).toBe(before);
  });

  it("grand écran : fiche ouverte, la fin du retour ne la déplace pas et les portraits se cachent sans la faire monter", () => {
    const fit = screen({ width: 900, height: 560, row: 101, tags: 8, vital: true, page: "Premier panier", portraits: 169, stores: 122 });
    const open = fit({ row: 305, tags: 9 });
    expect(fit({ row: 244, tags: 8 })).toEqual(open);
    const css = readFileSync(new URL("../src/ui/fieldbook.css", import.meta.url), "utf8");
    // `bar` ne touche ni au haut des pages ni à celui des fiches.
    expect(css.match(/data-fold~="bar"/g)).toHaveLength(1);
    expect(css).toContain(':root:is([data-fold~="portraits"], [data-fold~="bar"]) .colonist-bar');
  });

  it("petit écran : mesure les lignes de chantier pour que le panneau commence dessous", () => {
    const fit = screen({ compact: true, width: 390, height: 844, row: 50, risks: 120 });
    expect(fit()[2]).toBe("125px");
    expect(fit({ risks: 0 })[2]).toBe("0px");
  });

  it("petit écran : la page ne cède sa place qu'ouverte, sous une urgence ou un chantier, au-dessus de 500 px, et la reprend", () => {
    const fit = screen({ compact: true, width: 540, height: 501, alerts: 53, risks: 46, row: 48, leaf: true });
    const place = (next: Parameters<typeof fit>[0] = {}) => fit(next)[3];
    expect([place(), place(), place()]).toEqual(["under", "under", "under"]);
    expect(place({ height: 500 })).toBe("");
    expect(place({ height: 501 })).toBe("under");
    expect(place({ risks: 0 })).toBe("under"); // 3 px libres : elle attend une ligne de plus.
    expect(place({ alerts: 0 })).toBe("");
    expect(place({ alerts: 53 })).toBe("");
    expect(place({ risks: 46, leaf: false })).toBe("");
    expect(place({ leaf: true, height: 844, width: 390 })).toBe("");
  });

  it("petit écran : agrandie, la fenêtre rend à la page la place d'un chargement neuf, chantier compris", () => {
    const [css, colony] = ["fieldbook", "colony"].map((name) => readFileSync(new URL(`../src/ui/${name}.css`, import.meta.url), "utf8")) as [string, string];
    // Le piège : ces lignes héritent d'un `bottom`. Fixées par le haut sans l'annuler, elles s'étirent, et leur mesure avec.
    const inherited = Number(/^\.colony-status \{ position: fixed; bottom: (\d+)px;/m.exec(colony)![1]);
    const pinned = (colony + css).split("\n").filter((line) => /(\.status-(risks|alarm|held)|\.colony-status) \{ position: fixed;/.test(line) && /[ ;]top: /.test(line));
    expect(pinned.length).toBeGreaterThanOrEqual(3);
    for (const line of pinned) expect(line).toMatch(/ bottom: auto;/);
    const zone = pinned.find((line) => line.startsWith('  :root[data-leaf="under"]'))!;
    for (const width of [540, 561, 600, 760]) {
      const at = { compact: true, width, height: 501, alerts: 53, risks: 46, row: 48, leaf: true };
      const heights = [501, 590, 640, 885, 1000, 1200, 885, 590, 501];
      const fresh = heights.map((height) => screen({ ...at, height })()[3]);
      const fit = screen(at);
      let place = "";
      const live = heights.map((height) => {
        const stretched = Math.min(Math.max(52, height - 570), height - inherited - (width <= 560 ? 107 : 88) - 53);
        return place = fit({ height, risks: place && !zone.includes(" bottom: auto;") ? stretched : 46 })[3]!;
      });
      expect(live, String(width)).toEqual(fresh);
      expect([live[0], live[3], live[5]], String(width)).toEqual(["under", "", ""]);
    }
  });

  it("540 × 549 : déplier un chantier déplace la page d'un coup, avant l'image, et une seconde mesure ne change rien", () => {
    const fit = screen({ compact: true, width: 540, height: 549, alerts: 53, risks: 46, row: 48, leaf: true });
    expect(fit()[3]).toBe("");
    const opened = fit({ risks: 52 });
    expect(opened[3]).toBe("under");
    expect([fit(), fit()]).toEqual([opened, opened]);
    // Replié, il manque encore la ligne de marge ; 20 px plus haut, la page revient.
    expect(fit({ risks: 46 })[3]).toBe("under");
    expect(fit({ height: 569 })[3]).toBe("");
    // Le dépli natif ne passe pas par React : décidé dans `ResizeObserver`, il changeait la pile déjà mesurée.
    const bar = readFileSync(new URL("../src/ui/StatusBar.tsx", import.meta.url), "utf8");
    expect(bar).toContain('new MutationObserver(fit);\n    if (stack.current) unfold.observe(stack.current, { subtree: true, attributeFilter: ["open"] });');
    expect(bar).toContain("unfold.disconnect();");
  });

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

  it("grand écran : quitter l'outil pendant l'urgence rend aussitôt la hauteur de sa consigne", () => {
    const fit = screen({ width: 768, height: 1024, row: 135, vital: true });
    expect(fit({ tool: true, row: 169 })).toEqual(["", "169px"]);
    expect(fit({ tool: false, row: 135 })).toEqual(["", "135px"]);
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
