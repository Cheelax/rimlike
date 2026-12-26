/**
 * Quel feuillet passe devant quand plusieurs rencontres se croisent. Lit les
 * tampons déjà reçus, ne décide rien du jeu.
 */
export type SheetId = "reunion" | "stars" | "lesson" | "meal" | "frost" | "basket" | "beacon" | "story" | "traveler";

/** Page terminée, rencontre en cours, choix ouvert. */
export const ENDED = 0, RUNNING = 1, CHOICE = 2;

export interface Sheet {
  readonly id: SheetId;
  readonly rank: number;
  /** Ni replié par le joueur, ni caché par un panneau. */
  readonly open: boolean;
}

type Row = ArrayLike<number>;
const phased = (phase: number) => phase === 0 ? CHOICE : phase < 3 ? RUNNING : ENDED;

const RANKS = {
  reunion: (d: Row) => phased(d[0]),
  // Au-delà de 18 valeurs, la nuit est finie : c'est la piste de la pierre qui compte.
  stars: (d: Row) => d.length <= 18 ? phased(d[0])
    : d[18] === 0 || (d[18] === 10 && d[38] === 0) ? CHOICE : d[18] < 4 || d[18] === 10 ? RUNNING : ENDED,
  lesson: (d: Row) => d[0] === 0 ? CHOICE : d[0] < 4 ? RUNNING : ENDED,
  meal: (d: Row) => d[7] ? ENDED : CHOICE,
  // 13 : garde encore en poste ; 24 : ration déjà en route.
  frost: (d: Row) => d[14] || d[0] > 2 ? ENDED : !d[0] || (d[0] === 2 && d[13] && !d[24]) ? CHOICE : RUNNING,
  basket: (d: Row) => d[0] === 0 ? CHOICE : d[0] < 3 || d[0] === 8 ? RUNNING : ENDED,
  beacon: (d: Row) => d[6] ? (d[6] === 1 || d[6] === 11 ? CHOICE : d[6] < 6 ? RUNNING : ENDED)
    : d[0] === 0 || d[0] === 2 ? CHOICE : d[0] < 4 ? RUNNING : ENDED,
  traveler: (d: Row) => d[0] === 0 ? CHOICE : d[0] < 4 ? RUNNING : ENDED,
};

export function rankOf(kind: keyof typeof RANKS, data: Row): number {
  return data.length ? RANKS[kind](data) : ENDED;
}

/** `story()`, `contract()` et le dallage reporté : l'indice 6 porte le choix déjà fait. */
export function storyRank(page: readonly string[]): number {
  return !page.length ? ENDED : page[6] ? RUNNING : CHOICE;
}

/** Numéro du contrat dont le marchand attend la réponse, délai en cours. */
export function contractDue(contract: readonly string[]): string | undefined {
  return contract[3] && !contract[6] ? contract[0] : undefined;
}

/** Ticks avant l'expiration d'un choix ouvert. La leçon et le repas manqué n'en ont pas. */
const LEFT: Partial<Record<keyof typeof RANKS, (d: Row) => number | undefined>> = {
  reunion: (d) => d[3],
  stars: (d) => d.length > 18 ? d[24] : d[3],
  // Après minuit, le second choix de la garde n'a pas d'échéance propre.
  frost: (d) => d[0] ? undefined : d[4],
  basket: (d) => d[9],
  beacon: (d) => d[6] ? d[9] : d[3],
  traveler: (d) => d[3],
};

export function choiceLeft(kind: keyof typeof RANKS, data: Row): number | undefined {
  return LEFT[kind]?.(data);
}

/** Délai d'un choix encore jouable, pour l'étiquette d'une page rangée ou passée derrière une autre. Rien s'il est fait ou sans échéance. */
export function openLeft(kind: keyof typeof RANKS, data: Row): number | undefined {
  return rankOf(kind, data) === CHOICE ? choiceLeft(kind, data) : undefined;
}

export interface AidAim { readonly patient: number; readonly medic: number; readonly cancel?: boolean }

/** Choix déjà parti pour une page : le moteur garde le premier, un second ne vaudrait rien. */
export interface SentChoice {
  readonly choice: string;
  readonly tick: number;
  /** Ordre de secours : numéro d'envoi et colons visés, par identité et jamais par prénom. */
  readonly aid?: AidAim & { readonly order: number };
  /** Le moteur a accepté cet ordre précis (`SimHandle.changes`). Absent : refusé, perdu ou sans preuve. */
  readonly effective?: boolean;
  /** Temps réel hors pause déjà passé sous les yeux du joueur, en ms, depuis la première apparition de son avis (`aidClock`). */
  readonly shown?: number;
}

/** Au-delà (2 s à ×1), l'ordre a été refusé ou perdu : la page redonne la main. */
const SENT_TICKS = 120;

/** En pause, les ticks n'avancent pas : le choix attend aussi longtemps qu'elle. */
export function awaiting(sent: SentChoice | undefined, tick: number): boolean {
  return sent !== undefined && tick - sent.tick <= SENT_TICKS;
}

/** État du choix parti, jamais annoncé comme appliqué. `cut` : connexion tombée, rien ne dit même qu'il soit parti. */
export function sentLine(paused: boolean, choice?: string, cut = false): string {
  if (cut) return ["Connexion coupée", choice, "à vérifier au retour"].filter(Boolean).join(" · ");
  return [paused ? "Choix retenu" : "Choix envoyé", choice, paused ? "s’applique à la reprise" : "en attente de confirmation"]
    .filter(Boolean).join(" · ");
}

/** Un autre choix ouvert que la page `leaf` attend-il ? Sinon, la replier rend la carte. */
export function choiceWaits(sheets: readonly Sheet[], leaf?: SheetId): boolean {
  return sheets.some((s) => s.open && s.rank === CHOICE && s.id !== leaf);
}

/**
 * Feuillet affiché pendant que la carte sert (`busy` : doigt posé, outil de pose
 * en main) : celui qui l'était déjà (`shown`), s'il est encore ouvert. Un nouveau
 * attend, annoncé en bas par App.
 */
export function heldSheet(front: SheetId | undefined, shown: SheetId | undefined, sheets: readonly Sheet[], busy: boolean): SheetId | undefined {
  if (!busy) return front;
  return sheets.some((s) => s.id === shown && s.open) ? shown : undefined;
}

/** Ce qui reprend la main sur la demande du joueur : un choix, un nouveau récit, un voyageur présent, un contrat à honorer. Jamais une fin. */
export function newsOf(sheets: readonly Sheet[], story: string | undefined, traveler: number, due?: string): string[] {
  const news: string[] = sheets.filter((s) => s.rank === CHOICE).map((s) => s.id);
  if (story !== undefined) news.push("récit " + story);
  if (traveler !== ENDED) news.push("voyageur");
  if (due !== undefined) news.push("contrat " + due);
  return news;
}

/**
 * Feuillet à déplier : le premier de la liste, sauf une page terminée, qui
 * attend la fin des choix ouverts. `asked` est la demande du joueur (`"map"` :
 * aucun feuillet, il regarde la carte). `alone` : petit écran, un choix passe
 * devant une rencontre en cours, qui passe devant une page terminée ; replié, il
 * garde la carte libre. Le voyageur reparti n'y revient que sur demande.
 */
export function frontSheet(sheets: readonly Sheet[], asked?: SheetId | "map", alone = false): SheetId | undefined {
  if (alone && asked === "map") return undefined;
  const open = sheets.filter((s) => s.open && !(alone && s.id === "traveler" && s.rank === ENDED && asked !== s.id));
  const wanted = open.find((s) => s.id === asked);
  if (wanted) return wanted.id;
  const choice = open.find((s) => s.rank === CHOICE);
  if (choice && (alone || open[0].rank === ENDED)) return choice.id;
  if (alone && sheets.some((s) => s.rank === CHOICE)) return undefined;
  return ((alone && open.find((s) => s.rank === RUNNING)) || open[0])?.id;
}
