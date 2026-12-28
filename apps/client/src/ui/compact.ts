import { useCallback, useSyncExternalStore } from "react";
import { overlaps, type ClearBand, type Rect } from "../framing";

/** Mêmes seuils que les feuilles de style du HUD : téléphone debout ou tablette étroite, puis téléphone couché. */
export const COMPACT = "(max-width: 760px), (max-height: 500px)";
const SIDEWAYS = "(max-height: 500px) and (min-width: 561px)";
/** Fenêtre étroite et très basse : ni languette repliée, ni place perdue au-dessus d'une page (`fieldbook.css`). */
export const LOW = "(max-width: 560px) and (max-height: 500px)";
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

/** Vrai quand une page repliée n'a plus de place à elle : son étiquette dans la rangée la rouvre. */
export const useLow = () => useMedia(LOW);

/** Petit écran debout où une ligne d'étiquettes de plus laisse sa place à la page ouverte, urgence et chantier compris (`leafUnder`). */
export const TALL = "(max-width: 760px) and (min-height: 600px)";
export const useTall = () => useMedia(TALL);

/** Vrai quand le pointeur principal est un doigt : ni clic droit, ni clavier. */
export const useTouch = () => useMedia("(pointer: coarse)");

/** Le carnet d'entraide ou le feu de prairie toucherait le panneau ouvert. `wide` : Travail, Troc et Aide. */
export const useCrowded = (wide: boolean) => useMedia(`(max-width: ${wide ? 1054 : 839}px), (max-height: 500px)`);

/** Fenêtres où le panneau ouvert prend la largeur de la rangée du bas. Ailleurs sur petit écran, il est à côté d'elle. */
export const titleMedia = (wide: boolean) => wide ? COMPACT : "(max-width: 560px)";
/**
 * Petit écran : le raid se lit dans le titre du panneau ouvert plutôt que dans la rangée, qu'il peut cacher. Décidé par
 * la fenêtre et le panneau, jamais par une mesure (`data-row`) : le rappel change la hauteur du titre, donc la mesure,
 * et l'un défaisait l'autre sans fin. `wide` : comme `useCrowded`.
 */
export const useRaidTitle = (wide: boolean) => useMedia(titleMedia(wide));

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

/** Feuillet, page ou carnet ouvert. */
const OPEN_SHEET = '.traveler[data-open="true"], .beacon-page[data-open="true"], .aid-panel';
/** Plancher d'un feuillet ouvert, celui des feuilles de style. Fenêtre très basse (`LOW`), il cède devant les commandes. */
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

/**
 * Petit écran debout de plus de 500 px de haut : à sa place habituelle et à son plancher, la page ouverte couvrirait-elle
 * l'urgence, l'annonce ou un chantier ? `pile` : hauteur de tout ce qui est au-dessus des commandes. Repères des feuilles de
 * style : la page n'est jamais mesurée, elle vient peut-être d'être déplacée. `tab` : languette d'un récit au-dessus d'elle.
 * `before` : déjà déplacée, il lui faut une ligne de plus pour revenir (voir `foldsFor`).
 */
export function leafUnder(width: number, height: number, pile: number, page: "leaf" | "tab" | "aid", before = false): boolean {
  const narrow = width <= 560, low = !narrow && height <= 580;
  const top = page === "aid" ? 180 : (narrow ? 155 : low ? 170 : 204) + (page === "leaf" ? 0 : narrow ? 65 : 64);
  const least = low && page !== "aid" ? 96 : SHEET_LEAST;
  return top + least + (before ? 20 : 0) > height - (narrow ? 82 : 96) - pile;
}

/** « Premiers pas », entier ou réduit à son titre. */
const GUIDE = ".first-steps:not(.traveler, .beacon-page, .aid-panel)";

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

/** Le retour d'un ordre de chantier, sur une ligne, 5 px d'écart compris. */
export const RECEIPT = 35;
/** Titre et « Voir la dernière issue » : la zone des chantiers ne descend pas dessous. */
export const SITE_LEAST = 64;
/** Un panneau large : son titre et deux lignes de « Travail ». Les chantiers défilent plutôt que de les lui prendre. */
export const PANEL_ROOM = 128;

/**
 * Grand écran : hauteur de la zone des chantiers à risque dans la rangée, dont le haut ne dépasse pas `top`. `others` :
 * les autres étiquettes, place du retour comprise même absent, pour que rien ne bouge sous l'appui qui le fait venir.
 */
export function siteRoom(window: number, others: number, top: number): number {
  return Math.max(SITE_LEAST, window - 96 - top - others);
}

/** Dernière mesure : tant que la scène ne change pas, un texte qui bouge chaque seconde ne fait rien clignoter. */
let last = { scene: "", row: 0, bare: 0, sites: 0 };

/** Grand écran : feuillets et panneaux qui partagent la largeur de la rangée, et place du carnet de droite. */
function deskHud() {
  const { innerWidth: width, innerHeight: height } = window;
  const story = document.querySelector(".traveler"), panel = document.querySelector(PANELS), bar = document.querySelector(".colonist-bar");
  const left = (e: Element) => e.getBoundingClientRect().left;
  const badges = bar?.lastElementChild ? Math.min(bar.getBoundingClientRect().right, bar.lastElementChild.getBoundingClientRect().right) : 0;
  // La rangée finit à 580 px au plus, la page de gauche à 382 px.
  const wide = width < 952 && story?.getAttribute("data-open") === "true" ? story : null;
  const aid = document.querySelector(".aid-panel");
  // Le carnet d'entraide et le feu de prairie prennent la place de la page de gauche dès 840 px de large.
  const page = document.querySelector(".beacon-page:not(.frost-return)") ?? (aid && left(aid) < 390 ? aid : null);
  // Colonne libre entre la page de gauche, qui finit à 382 px, et ce qui tient la droite, boussole comprise.
  const edge = Math.min(width - 68, ...[story, panel, aid].flatMap((e) => e && e !== page ? [left(e)] : []));
  // 390 px et la largeur : `.site-risks` dans `fieldbook.css`.
  const aside = page !== null && height <= 760 && edge - 8 - 390 >= Math.min(321, width - 466);
  return {
    /** Les chantiers à risque passent à droite de la page. */
    aside,
    /** Sinon, ce qui est au-dessus d'eux : une page ou un panneau large. */
    cover: aside ? "" : page ? "page" : panel && left(panel) < 341 ? "panel" : "",
    sheet: page ?? wide,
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
  const desk = compact ? null : deskHud(), vital = Boolean(row?.querySelector(".vital"));
  // Avant les mesures : à côté de la page, les chantiers ne comptent plus dans la rangée.
  root.dataset.sites = desk?.aside ? "aside" : "";
  const riskLines = document.querySelector<HTMLElement>(".status-risks"), risks = natural(riskLines);
  const heights = {
    window: window.innerHeight,
    guide: document.querySelector(GUIDE) ? GUIDE_TAB : 0,
    sheet: document.querySelector(OPEN_SHEET)?.getBoundingClientRect().top ?? 0,
    alerts: tall(".status-alarm"),
    // Grand écran, la consigne est une étiquette de la rangée : sa hauteur y est déjà comptée.
    hint: compact ? tall(".tool-hint") : 0,
    risks: risks && risks + 5,
    row: natural(row),
  };
  const sites = desk && row ? row.querySelector<HTMLElement>(".site-risks") : null, sent = row?.querySelector<HTMLElement>("[data-result]"), receipt = sent ? 1 : 0;
  const awaited = receipt ? 0 : RECEIPT, reminder = document.querySelector(".meal-return, .frost-return");
  /** Part de la rangée prise par le retour d'un ordre, ou gardée pour lui. */
  let line = sent ? sent.offsetHeight + 5 : 0;
  /** Fiche, panneau ou récit de côté : la rangée telle qu'elle sera avec le retour, pour qu'il ne le fasse pas monter en arrivant. */
  let ahead = 0;
  if (desk?.aside && sites) heights.row += awaited;
  else if (desk && sites) {
    const others = heights.row - sites.offsetHeight, full = natural(sites);
    // Au-dessus : l'en-tête, « Premiers pas » sur une ligne, une page réduite à 96 px, un panneau large ou un rappel.
    const top = Math.max(desk.cover === "page" ? 192 : desk.cover ? 88 + PANEL_ROOM + 8 : heights.guide ? 88 + DESK_TAB + 2 : 88,
      reminder ? reminder.getBoundingClientRect().bottom + 8 : 0);
    const room = siteRoom(heights.window, others + awaited, top);
    root.style.setProperty("--site-room", `${room}px`);
    // Tant que le retour n'est pas là, la zone prend sa place (`.site-risks`) : bornée, son haut ne bouge pas quand il arrive.
    // Une page le compte toujours d'avance ; un panneau garde cette hauteur si les chantiers tiennent en entier.
    if (desk.cover === "page" || desk.cover && full > room) {
      heights.row = others + Math.min(full, room) + awaited;
      line = line || awaited;
    } else {
      heights.row = others + Math.min(full, room + awaited);
      if (!desk.cover) ahead = others + Math.min(full, room) + awaited;
    }
  }
  /** Ce qui décide du haut d'une page ou d'un panneau : le même avant, pendant et après le retour, qui l'aurait fait monter puis rester en haut. */
  const bare = Math.max(ahead, heights.row - (desk?.cover ? line : 0));
  // Petit écran, « Premiers pas » masqué ou rendu : les replis se recalculent sans leur marge.
  // Grand écran, la hauteur réservée ne redescend qu'avec une étiquette, l'urgence, l'avis ou ses détails, l'outil, le feuillet, le panneau ou la fenêtre.
  // Pendant l'urgence, une étiquette de moins (le retour d'un ordre, un raid fini) ne déplace pas une page ou une fiche ouverte.
  const scene = compact ? `petit ${heights.guide}` : [window.innerWidth, window.innerHeight, desk?.sheet?.getAttribute("aria-label"), desk?.panel?.className,
    desk?.aside, vital, !row ? "" : !desk?.sheet && !desk?.panel ? `${row.childElementCount} ${sites?.childElementCount}` : vital ? "" : row.childElementCount - receipt, row?.querySelector(".tool-hint") ? "outil" : "",
    row?.querySelector("details[open]") ? "détails" : row?.querySelector(".aid-unconfirmed") ? "avis" : ""].join(" ");
  const same = scene === last.scene;
  const kept = same ? last : { row: 0, bare: 0, sites: 0 };
  last = { scene, row: Math.max(kept.row, heights.row), bare: Math.max(kept.bare, bare), sites: Math.max(kept.sites, desk?.aside ? natural(sites) : 0) };
  const { folds, room }: ReturnType<typeof foldsFor> = !desk
    ? foldsFor(heights, window.matchMedia(SIDEWAYS).matches,
      document.querySelector(".traveler, .beacon-page, .aid-panel, .has-panel") !== null, window.innerWidth <= 560, same ? root.dataset.fold : "")
    // Un rappel posé sous l'en-tête garde sa place : la page ne monte pas dessous.
    : { room: Infinity, folds: reminder ? []
      // Une fiche s'ouvre depuis les portraits : ils restent sous un double-clic tant qu'elle garde 120 px.
      : desk.panel ? deskFoldsFor(heights.window, last.bare, heights.window <= 580 ? 170 : 205, 152, desk.panel.matches(".panel") ? 120 : 200)
        : desk.sheet ? deskFoldsFor(heights.window, last.bare) : [] };
  // À côté de la page, les chantiers partagent son haut : elle monte aussi s'il leur manque de la place.
  if (last.sites && !reminder) {
    const wanted = deskFoldsFor(heights.window, last.row, 200, 0, last.sites);
    if (wanted.length > folds.length) folds.splice(0, folds.length, ...wanted);
  }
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
  const site = riskLines?.offsetHeight ? riskLines.offsetHeight + 5 : 0;
  set("--risks-height", site);
  // Page ouverte et pile trop haute pour elle : l'urgence et les chantiers passent au-dessus de la page. Avant `--status-height`,
  // qui ne compte alors plus que la rangée. Même largeur aux deux places (`fieldbook.css`), donc même hauteur : rien n'oscille.
  const leaf = compact && window.innerHeight > 500 && heights.alerts + site > 0 && !document.querySelector(".has-panel") ? document.querySelector(OPEN_SHEET) : null;
  root.dataset.leaf = leaf && leafUnder(window.innerWidth, window.innerHeight, heights.alerts + site + heights.row,
    leaf.matches(".aid-panel") ? "aid" : leaf.matches(".beacon-page") && document.querySelector(".traveler") ? "tab" : "leaf", root.dataset.leaf === "under") ? "under" : "";
  set("--hint", folds.includes("hint") ? 0 : heights.hint);
  set("--guide-room", Math.min(room, window.innerHeight));
  // En dernier : les replis viennent de changer la place de la pile.
  set("--status-height", compact ? document.querySelector<HTMLElement>(".status-stack")?.offsetHeight ?? 0 : last.row);
  // Petit écran : un panneau, ou une page sur une fenêtre très basse, qui touche la rangée la cache en entier, clavier compris. Le fermer la rend.
  const over = compact && row ? document.querySelector(PANELS) ?? document.querySelector(OPEN_SHEET) : null;
  root.dataset.row = over && overlaps(over.getBoundingClientRect(), row!.getBoundingClientRect()) ? "under" : "";
  // Chantiers à côté d'une page : la zone l'emporte sur la minicarte, plus ou moins grande selon la carte.
  const map = desk?.aside && sites ? document.querySelector(".minimap") : null;
  root.dataset.map = map && overlaps(map.getBoundingClientRect(), sites!.getBoundingClientRect()) ? "under" : "";
  return folds.includes("guide");
}

/**
 * Petit écran : bouton quitté au clavier pour un panneau qui peut le cacher, à reprendre à la fermeture. Rien après un
 * clic ou un doigt : Espace doit rester la pause.
 */
export function keyboardButton(): HTMLElement | null {
  const at = document.activeElement as HTMLElement | null;
  return query().matches && at?.matches("button:focus-visible") ? at : null;
}

/**
 * Bouton pressé à la souris ou au doigt : il rend le clavier, sinon Espace le rejouerait au lieu de mettre en pause.
 * Vrai s'il l'a rendu. Un bouton atteint au clavier garde le sien.
 */
export function dropPointerFocus(): boolean {
  const at = document.activeElement as HTMLElement | null;
  if (!at?.matches("button:not(:focus-visible)")) return false;
  at.blur();
  return true;
}

/**
 * Clic de souris ou de doigt, n'importe où dans la partie : le bouton pressé rend le clavier, pour qu'Espace reste la
 * pause. Rien si l'appui a donné le focus à autre chose. Une boîte de dialogue le garde : elle retient les raccourcis.
 */
export function dropPressedFocus(e: MouseEvent): void {
  if (e.detail === 0) return; // clavier
  const pressed = (e.target as Element).closest<HTMLElement>("button, summary, [role=button]");
  if (pressed && pressed === document.activeElement && !pressed.closest("dialog")) pressed.blur();
}

/**
 * Case de « Travail » atteinte au clavier : Chromium ne défile pas pour une case en partie visible, alors qu'il peut
 * n'en rester que 3 px. Elle est amenée entière à droite de la colonne des noms, collante, mesurée car un nom peut
 * l'élargir. Rien au pointeur : la case se déroberait sous l'appui.
 */
export function revealCell(cell: Element): void {
  if (!cell.matches(".work-cell:focus-visible")) return;
  const table = cell.closest<HTMLElement>(".work-table-scroll"), name = table?.querySelector<HTMLElement>("tbody th");
  if (table && name) table.style.scrollPaddingLeft = `${name.offsetWidth}px`;
  cell.scrollIntoView({ block: "nearest", inline: "nearest" });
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

/** Rectangles des éléments visibles : un élément caché garde le sien. */
const rects = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
  .filter((e) => getComputedStyle(e).visibility !== "hidden").map((e) => e.getBoundingClientRect());

/** Portraits au bureau. Trop nombreux, ils défilent : leur barre de défilement tient alors toute la largeur sous eux. */
const portraits = () => {
  const bar = document.querySelector(".colonist-bar");
  return bar && bar.scrollWidth > bar.clientWidth ? ".colonist-bar" : ".colonist-bar > *";
};

/** L'interface sans ses messages. Petit écran, ces rangées prennent la largeur ; au bureau, la carte se voit entre leurs éléments. */
const fixedRects = () => rects(".first-steps, .relief-panel, .command-dock, .minimap, .colony-header, .field-compass, " + PANELS + ", "
  + (query().matches ? ".colony-status, .colony-status > [data-result], .tool-hint, .colonist-bar, .resource-strip" : ".colony-status > *, .resource-strip > *, " + portraits()));

/**
 * Petit écran debout, partie neuve : ce que les colons de départ évitent, messages compris (`during`), puis sans eux
 * (`after`). Null sans « Premiers pas » ni fiche ouverte, ou téléphone couché, où ils tiennent la droite : le centre est
 * libre. `always` : partie reprise, dont les colons dispersés se cadrent sur tous les écrans.
 */
export function guideRects(always = false): { readonly during: Rect[]; readonly after: Rect[] } | null {
  if (!always && (!query().matches || window.matchMedia(SIDEWAYS).matches || !document.querySelector(GUIDE + ", .has-panel"))) return null;
  // Une place prêtée par un message n'est pas libre : les ressources y reviennent après sa lecture.
  const after = lentRects()?.after ?? fixedRects();
  return { during: [...rects(".toast, .notice"), ...after], after };
}

/**
 * Rectangles de l'interface que les étiquettes de la carte évitent, sur tous les écrans.
 * Un message qui déborderait sous un feuillet attend, caché, que la place se libère.
 */
export function hudRects(): Rect[] {
  const compact = query().matches;
  const sheets = rects(".first-steps, .relief-panel");
  // Grand écran : les feuilles de style leur donnent une place libre. S'ils en débordent, ils attendent aussi,
  // l'étiquette de raid reste dans la rangée et le Journal garde tout.
  const desk = compact ? [] : [...sheets, ...rects(PANELS + ", .colony-status > *, " + portraits())];
  // Téléphone couché, la hauteur manque : un message n'y monte pas non plus sur les colons ou les ressources.
  const above = window.matchMedia(SIDEWAYS).matches ? rects(".resource-strip, .colonist-bar") : [];
  // Petit écran : un message cède toujours devant l'en-tête, qui porte la pause, l'urgence, l'annonce, un chantier, son retour
  // et le titre d'un panneau. À côté d'un panneau, rien d'autre ne compte.
  const first = compact ? rects(".colony-header, .status-alarm, .status-risks, .colony-status > [data-result], .panel-title") : [];
  const covers = !compact ? desk : document.querySelector(".has-panel") ? first : [...first, ...sheets, ...above];
  // À côté d'un panneau, leur zone rogne ce qui dépasse en bas. Sans lui, la pile monte et peut sortir par le haut de l'écran.
  // Un message est entier, ou attend.
  const zone = compact ? rects(".toasts")[0] : undefined;
  for (const toast of document.querySelectorAll<HTMLElement>(".toast")) {
    const box = toast.getBoundingClientRect();
    const cut = zone !== undefined && (box.y < 0 || box.y + box.height > zone.y + zone.height + 1);
    toast.style.visibility = cut || covers.some((s) => overlaps(s, box)) ? "hidden" : "";
  }
  return [...rects(".toast"), ...fixedRects()];
}

/**
 * Confirmation brève (« Partie chargée ») que les étiquettes de la carte évitent aussi. À part de `hudRects`, qui sert à
 * cadrer le pillard observé : un message de deux secondes ne doit pas déplacer la vue.
 */
export const noticeRects = (): Rect[] => rects(".notice");

/**
 * Petit écran, panneau ouvert : la place qu'un message ne prête que le temps de sa lecture. Sa zone (`zone`) absorbe
 * les appuis, et ce qu'il remplace revient ensuite : `after` est l'interface sans lui. Les messages sont cachés le temps
 * de la lire, sans image entre les deux. À lire après `hudRects`, qui a déjà fait céder ceux qui débordent.
 */
export function lentRects(): { readonly zone: Rect[]; readonly after: Rect[] } | null {
  const shown = [...document.querySelectorAll<HTMLElement>(".toast")].filter((toast) => toast.style.visibility !== "hidden");
  if (!query().matches || !shown.length || !document.querySelector(".has-panel")) return null;
  const zone = rects(".toasts");
  for (const toast of shown) toast.style.visibility = "hidden";
  const after = fixedRects();
  for (const toast of shown) toast.style.visibility = "";
  return { zone, after };
}
