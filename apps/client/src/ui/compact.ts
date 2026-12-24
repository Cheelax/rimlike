import { useCallback, useSyncExternalStore } from "react";
import { overlaps, type ClearBand, type Rect } from "../framing";

/** Mêmes seuils que les feuilles de style du HUD : téléphone debout ou tablette étroite, puis téléphone couché. */
export const COMPACT = "(max-width: 760px), (max-height: 500px)";
const SIDEWAYS = "(max-height: 500px) and (min-width: 561px)";
const query = () => window.matchMedia(COMPACT);

function useMedia(text: string): boolean {
  const subscribe = useCallback((change: () => void) => {
    const media = window.matchMedia(text);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [text]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(text).matches);
}

/** Vrai quand la place manque pour plus d'un feuillet ouvert. */
export const useCompact = () => useMedia(COMPACT);

/** Vrai quand le pointeur principal est un doigt : ni clic droit, ni clavier. */
export const useTouch = () => useMedia("(pointer: coarse)");

/** Ce qui se replie quand la hauteur manque, dans l'ordre, et revient dès qu'elle suffit. */
export type Fold = "portraits" | "hint" | "resources" | "guide" | "tab" | "strip" | "bar";
/** Titre, consigne de deux lignes et bouton de « Premiers pas ». En dessous, il se réduit à son titre. */
export const GUIDE_ROOM = 172;
/** « Premiers pas » réduit à son titre et à « Ouvrir » : entier, ou caché le temps que la place revienne. */
export const GUIDE_TAB = 56;
/** Le même titre sur grand écran : une ligne, à la hauteur des ressources. */
export const DESK_TAB = 34;
/** Une étiquette de deux lignes : la rangée du bas ne descend jamais sous cette hauteur. */
export const TAG = 52;

/** Hauteurs mesurées en px. `alerts` (urgence et annonce) et `hint` (consigne de l'outil) comptent leurs 5 px d'écart. */
export interface Heights {
  readonly window: number;
  readonly alerts: number;
  readonly row: number;
  readonly hint: number;
  /** Colons qu'un chantier enfermerait, au-dessus de la rangée, 5 px d'écart compris. */
  readonly risks?: number;
  /** `GUIDE_TAB` si « Premiers pas » est affiché. */
  readonly guide?: number;
  /** Haut du feuillet ouvert, 0 sans feuillet. */
  readonly sheet?: number;
}

/** Plancher d'un feuillet ouvert, celui des feuilles de style. */
export const SHEET_LEAST = 160;

/**
 * Partage la hauteur réelle du petit écran : alertes et étiquettes d'abord,
 * indications secondaires ensuite. `beside` : téléphone couché, un feuillet ou un
 * panneau tient la droite, les alertes sont donc à gauche. `room` : place de
 * « Premiers pas ». Les repères fixes sont ceux des feuilles de style.
 * `before` : replis en place. Il faut une ligne de plus pour en sortir, sinon une
 * alerte dont le texte change à chaque seconde ferait clignoter le HUD.
 */
export function foldsFor(h: Heights, sideways: boolean, beside: boolean, narrow: boolean, before = ""): { folds: Fold[]; room: number } {
  const folds: Fold[] = [];
  const fold = (name: Fold, need: number, free: number) => {
    if (need + (before.split(" ").includes(name) ? 20 : 0) > free) folds.push(name);
  };
  const guide = h.guide ?? 0, risks = h.risks ?? 0;
  /** Place du guide à son emplacement, puis avec ce que les replis lui rendent. */
  let room: number, left: number;
  if (sideways) {
    const free = (roof: number) => h.window - 65 - roof;
    const alerts = (beside ? h.alerts : 0) + risks, least = alerts + Math.min(h.row, TAG);
    fold("portraits", alerts + h.row + h.hint, free(162));
    if (h.hint > 0) fold("hint", least + h.hint, free(104));
    fold("resources", least, free(104));
    left = room = beside ? Infinity : h.window - 120 - h.alerts;
  } else {
    room = h.window - (narrow ? 221 + 87 : 205 + 101) - h.alerts - risks - h.row - h.hint;
    left = beside ? Infinity : room;
    // Le titre monte à la place de ce qui se replie.
    const free = (name: Fold, height: number) => {
      fold(name, guide, left);
      if (folds.includes(name)) left += height;
    };
    free("portraits", narrow ? 221 - 155 : 205 - 135);
    if (h.hint > 0) free("hint", h.hint);
    // Sous un feuillet à son plancher, la consigne passerait dessous : elle attend.
    if (h.sheet && h.hint > 0) fold("hint", SHEET_LEAST, h.window - h.sheet - (narrow ? 92 : 109) - h.alerts - risks - h.row - h.hint);
    free("resources", narrow ? 155 - 107 : 135 - 88);
  }
  fold("guide", GUIDE_ROOM, room);
  if (guide > 0) fold("tab", guide, left);
  return { folds, room };
}

/** Panneaux de droite, un seul à la fois. */
const PANELS = ".panel, .work-panel, .craft-panel, .research-panel, .factions-panel, .journal-panel, .trade-panel, .options-panel, .help-panel, .caravan-panel, .stock-panel";

/**
 * Grand écran : ce qui cède sa place à un feuillet ou à un panneau quand la rangée du
 * bas, à 96 px du bord, passe sur plusieurs lignes. Commencé à `top` et arrêté à
 * `least` px du bas au moins, il garde `enough` px, ou ce qu'il avait au-dessus d'une
 * seule ligne si la fenêtre est plus basse.
 */
export function deskFoldsFor(window: number, row: number, top = 200, least = 185, enough = 200): Fold[] {
  const folds: Fold[] = [], wanted = Math.min(enough, window - top - least);
  for (const [name, freed] of [["portraits", 135], ["resources", 88]] as const) {
    if (window - top - Math.max(least, 104 + row) >= wanted) break;
    folds.push(name);
    top = freed;
  }
  return folds;
}

/**
 * Grand écran : « Premiers pas » entier garde 96 px au moins. Si la rangée du bas monte plus haut, il se réduit à son
 * titre (`guide`), qui prend au besoin la place des ressources (`strip`), ou attend que la rangée redescende (`tab`).
 */
export function deskGuide(window: number, row: number): Fold[] {
  const top = window <= 580 ? 170 : 205, free = window - 96 - row;
  if (top + 96 <= free) return [];
  if (top + DESK_TAB <= free) return ["guide"];
  return ["guide", 88 + DESK_TAB <= free ? "strip" : "tab"];
}

/** Dernière mesure : tant que la scène ne change pas, un texte qui bouge chaque seconde ne fait rien clignoter. */
let last = { scene: "", row: 0 };

/** Grand écran : feuillets et panneaux qui partagent la largeur de la rangée, et place du carnet de droite. */
function deskHud() {
  const { innerWidth: width, innerHeight: height } = window;
  const story = document.querySelector(".traveler"), panel = document.querySelector(PANELS), bar = document.querySelector(".colonist-bar");
  const left = (e: Element) => e.getBoundingClientRect().left;
  const badges = bar?.lastElementChild ? Math.min(bar.getBoundingClientRect().right, bar.lastElementChild.getBoundingClientRect().right) : 0;
  // La rangée finit à 580 px au plus, la page de gauche à 382 px.
  const wide = width < 952 && story?.getAttribute("data-open") === "true" ? story : null;
  return {
    sheet: document.querySelector(".beacon-page:not(.frost-return)") ?? wide,
    panel: panel && left(panel) <= 588 ? panel : null,
    /** Fenêtre basse : à 140 px du haut, le carnet couperait « Priorités » ou la boussole. */
    low: story !== null && height <= 760 && (width < 1000 || badges + 8 > left(story)),
  };
}

/** Mesure le HUD, applique les replis aux feuilles de style et dit si « Premiers pas » se réduit à son titre. */
export function fitHud(): boolean {
  const root = document.documentElement, compact = query().matches;
  const tall = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
    .reduce((sum, e) => sum + (e.offsetHeight && e.offsetHeight + 5), 0);
  /** Hauteur naturelle, même bornée et défilante. */
  const natural = (e: HTMLElement | null) => e ? e.scrollHeight + e.offsetHeight - e.clientHeight : 0;
  const row = document.querySelector<HTMLElement>(".status-stack > .colony-status:not(.status-risks)");
  const riskLines = document.querySelector<HTMLElement>(".status-risks"), risks = natural(riskLines);
  const heights = {
    window: window.innerHeight,
    guide: document.querySelector(".first-steps:not(.traveler, .beacon-page, .aid-panel)") ? GUIDE_TAB : 0,
    sheet: document.querySelector('.traveler[data-open="true"], .beacon-page[data-open="true"], .aid-panel')?.getBoundingClientRect().top ?? 0,
    alerts: tall(".status-alarm"),
    // Grand écran, la consigne est une étiquette de la rangée : sa hauteur y est déjà comptée.
    hint: compact ? tall(".tool-hint") : 0,
    risks: risks && risks + 5,
    row: natural(row),
  };
  const desk = compact ? null : deskHud(), vital = Boolean(row?.querySelector(".vital"));
  // Petit écran, « Premiers pas » masqué ou rendu : les replis se recalculent sans leur marge.
  // Grand écran, la hauteur réservée ne redescend qu'avec une étiquette, l'urgence, l'avis ou ses détails, l'outil, le feuillet, le panneau ou la fenêtre.
  // Pendant l'urgence, une étiquette de moins (le retour d'un ordre, un raid fini) ne déplace pas une page ou une fiche ouverte.
  const scene = compact ? `petit ${heights.guide}` : [window.innerWidth, window.innerHeight, desk?.sheet?.getAttribute("aria-label"), desk?.panel?.className,
    vital, vital && (desk?.sheet || desk?.panel) ? "" : row?.childElementCount, row?.querySelector(".tool-hint") ? "outil" : "",
    row?.querySelector("details[open]") ? "détails" : row?.querySelector(".aid-unconfirmed") ? "avis" : ""].join(" ");
  const same = scene === last.scene;
  last = { scene, row: same ? Math.max(last.row, heights.row) : heights.row };
  const { folds, room }: ReturnType<typeof foldsFor> = !desk
    ? foldsFor(heights, window.matchMedia(SIDEWAYS).matches,
      document.querySelector(".traveler, .beacon-page, .aid-panel, .has-panel") !== null, window.innerWidth <= 560, same ? root.dataset.fold : "")
    // Un rappel posé sous l'en-tête garde sa place : la page ne monte pas dessous.
    : { room: Infinity, folds: document.querySelector(".meal-return, .frost-return") ? []
      // Une fiche s'ouvre depuis les portraits : ils restent sous un double-clic tant qu'elle garde 120 px.
      : desk.panel ? deskFoldsFor(heights.window, last.row, heights.window <= 580 ? 170 : 205, 152, desk.panel.matches(".panel") ? 120 : 200)
        : desk.sheet ? deskFoldsFor(heights.window, last.row) : [] };
  // Sous une page de gauche, « Premiers pas » est déjà caché : rien ne lui cède la place.
  if (desk && heights.guide > 0 && !document.querySelector(".beacon-page")) folds.push(...deskGuide(heights.window, last.row));
  if (desk) {
    // Rangée haute : les portraits, puis les ressources, couvriraient sa première ligne, celle d'un chantier. Ils
    // s'effacent sans déplacer page ni fiche, d'où `bar` et non `portraits`.
    const under = (selector: string) => heights.window - 96 - last.row < (document.querySelector(selector)?.getBoundingClientRect().bottom ?? 0);
    if (under(".colonist-bar")) folds.push("bar");
    if (under(".resource-strip") && !folds.includes("strip")) folds.push("strip");
  }
  root.dataset.fold = folds.join(" ");
  root.dataset.story = desk?.low ? "low" : "";
  const set = (name: string, px: number) => root.style.setProperty(name, `${px}px`);
  set("--alert-height", heights.alerts);
  // Après l'urgence, qui borne les lignes de chantier posées sous elle au-dessus d'un panneau.
  set("--risks-height", riskLines?.offsetHeight ? riskLines.offsetHeight + 5 : 0);
  set("--hint", folds.includes("hint") ? 0 : heights.hint);
  set("--guide-room", Math.min(room, window.innerHeight));
  // En dernier : les replis viennent de changer la place de la pile.
  set("--status-height", compact ? document.querySelector<HTMLElement>(".status-stack")?.offsetHeight ?? 0 : last.row);
  return folds.includes("guide");
}

/** Carte libre entre les feuillets et les étiquettes, ou null si rien ne gêne la vue. */
export function clearBand(): ClearBand | null {
  if (!query().matches) return null;
  const bottom = document.querySelector(".colony-status")?.getBoundingClientRect().top ?? window.innerHeight;
  if (window.matchMedia(SIDEWAYS).matches) {
    // Téléphone couché : le feuillet ouvert occupe la droite, la carte reste à gauche.
    const open = [...document.querySelectorAll('.traveler[data-open="true"], .beacon-page[data-open="true"]')];
    if (!open.length) return null;
    const top = document.querySelector(".resource-strip")?.getBoundingClientRect().bottom ?? 0;
    return bottom > top ? [top, bottom, Math.min(...open.map((s) => s.getBoundingClientRect().left))] : null;
  }
  const sheets = [...document.querySelectorAll(".traveler, .beacon-page")];
  if (!sheets.length) return null;
  const top = Math.max(...sheets.map((s) => s.getBoundingClientRect().bottom));
  return bottom > top ? [top, bottom] : null;
}

/**
 * Rectangles de l'interface que les étiquettes de la carte évitent, sur tous les écrans.
 * Un message qui déborderait sous un feuillet attend, caché, que la place se libère.
 */
export function hudRects(): Rect[] {
  const compact = query().matches;
  const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
  const rects = (selector: string) => all(selector)
    .filter((e) => getComputedStyle(e).visibility !== "hidden").map((e) => e.getBoundingClientRect());
  const sheets = rects(".first-steps, .relief-panel");
  // Grand écran : les feuilles de style leur donnent une place libre. S'ils en débordent, ils attendent aussi,
  // l'étiquette de raid reste dans la rangée et le Journal garde tout.
  const desk = compact ? [] : [...sheets, ...rects(PANELS + ", .colony-status > *" + (window.innerWidth < 1200 ? ", .colonist-bar > *" : ""))];
  // Téléphone couché, la hauteur manque : un message n'y monte pas non plus sur les colons, les ressources ou l'en-tête.
  const above = window.matchMedia(SIDEWAYS).matches ? rects(".colony-header, .resource-strip, .colonist-bar") : [];
  // À côté d'un panneau, un message cède seulement devant l'urgence, l'annonce, le retour de chantier et le titre du panneau.
  const covers = !compact ? desk : document.querySelector(".has-panel") ? rects(".status-alarm, .colony-status > [data-result], .panel-title") : [...sheets, ...above];
  for (const toast of all(".toast")) {
    const box = toast.getBoundingClientRect();
    toast.style.visibility = covers.some((s) => overlaps(s, box)) ? "hidden" : "";
  }
  return [...sheets, ...rects(".toast, .command-dock, .minimap, .colony-header, .field-compass, " + PANELS + ", "
    // Petit écran, ces rangées prennent la largeur ; au bureau, la carte se voit entre leurs éléments.
    + (compact ? ".colony-status, .colony-status > [data-result], .tool-hint, .colonist-bar, .resource-strip" : ".colony-status > *, .colonist-bar > *, .resource-strip > *"))];
}
