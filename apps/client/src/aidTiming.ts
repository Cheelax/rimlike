import { awaiting, type SentChoice } from "./encounters";

/** Temps réel théorique à la vitesse choisie, même en pause. */
export function aidTime(ticks: number, speed: number) {
  const seconds = ticks / (60 * speed);
  return seconds < 0.1 ? "< 0,1 s" : seconds.toFixed(1).replace(".", ",") + " s";
}

export function aidComparison(first: number | undefined, due: number, speed: number) {
  if (first === undefined) return "Aucun secours disponible";
  if (first === 0xffffffff) return "Blessé hors trajet · délai inconnu";
  const delta = due - first;
  const margin = delta === 0 ? "même instant · ordre décisif"
    : aidTime(Math.abs(delta), speed) + (delta > 0 ? " de marge" : " trop tard");
  return "Compression ≈ " + aidTime(first, speed) + " · " + margin;
}

export function aidRows(aid: Uint32Array) {
  const rows = [];
  const width = aid[2] === 3 || aid[2] === 5 ? 10 : 9;
  for (let i = aid[2] === 5 ? 6 : 4; i < aid.length;) {
    const [id, job, melee, hands, danger, walk, first, finish, count] = aid.subarray(i, i + 9);
    const reason = width === 10 ? aid[i + 9] & 255 : undefined;
    const cover = aid[2] === 5 ? aid[i + 9] >>> 8 : 0;
    i += width;
    const points = aid.slice(i, i + count * 2);
    rows.push({ id, job, melee, hands, danger, walk, first, finish, points, reason, cover });
    i += count * 2;
  }
  return rows;
}

/**
 * Page d'un ordre de secours (`decide`, App.tsx). Le moteur refuse tout ordre dont le numéro est
 * périmé, et chacun de ceux qu'il applique le change : un seul à la fois, tous blessés confondus.
 * Annuler (`cancelled`, le secouriste) ne le change pas et a donc sa propre page, mais porte ce numéro
 * comme les autres : donnée après un ordre du même numéro, l'annulation serait refusée. Elle l'attend.
 */
export function aidPage(row: Uint32Array, cancelled?: number): string {
  return cancelled === undefined ? "aid " + row[0] : `aid ${row[0]} ${cancelled}`;
}

type Sent = Readonly<Record<string, SentChoice>>;

/** Durée d'un avis « Ordre non confirmé », en temps réel hors pause. */
const NOTICE_MS = 10_000;

/** Note un choix parti. L'ordre de secours qu'il remplace sur sa page garde son avis et ce qu'il lui reste à vivre. */
export function recordSent(sent: Sent, page: string, next: SentChoice): Sent {
  const old = sent[page];
  return { ...sent, ...(old?.aid && { ["ordre " + old.aid.order]: old }), [page]: next };
}

/**
 * Horloge des avis, une par partie, lue à la cadence du HUD. L'avis naît quand l'ordre n'attend plus le moteur, puis ne
 * compte que le temps réel : ni le tick ni la vitesse ne le raccourcissent ou ne le rappellent. `hold` note l'instant
 * exact de chaque pause et de chaque reprise : leur nombre ne change pas la durée, arrondie une seule fois à la lecture
 * du HUD qui suit les dix secondes.
 */
export function aidClock() {
  let last: number | undefined, held = false, live = 0;
  const hold = (now: number, paused: boolean) => {
    if (last !== undefined && !held) live += now - last;
    last = now;
    held = paused;
  };
  return {
    hold,
    age(sent: Sent, tick: number, now: number): Sent {
      hold(now, held);
      const ms = live;
      live = 0;
      let next = sent;
      for (const [key, s] of Object.entries(sent)) {
        if (!s.aid || s.effective || awaiting(s, tick)) continue;
        const shown = s.shown === undefined ? 0 : Math.min(NOTICE_MS, s.shown + ms);
        if (shown !== s.shown) next = { ...next, [key]: { ...s, shown } };
      }
      return next;
    },
  };
}

/**
 * Ordres de secours sans preuve d'effet, tant que leur avis dure (`aidClock`), du plus ancien au plus récent. Le Journal
 * n'est pas une preuve : il nomme les colons par leur prénom, et la même ligne peut venir de l'ordre d'un autre joueur.
 * Un ordre redonné aux mêmes colons remplace le premier.
 */
export function aidLapsed(sent: Sent, tick: number): SentChoice[] {
  const orders = Object.values(sent);
  return orders.filter((s) => s.aid && !s.effective && !awaiting(s, tick) && s.shown !== undefined && s.shown < NOTICE_MS && !orders.some((o) =>
    o.aid && o.aid.order > s.aid!.order && o.aid.patient === s.aid!.patient && o.aid.medic === s.aid!.medic && !o.aid.cancel === !s.aid!.cancel))
    .sort((a, b) => a.aid!.order - b.aid!.order);
}

/** Phrases des ordres de secours. Le prénom ne suit jamais « de » ni « que » : ni « de Antoine », ni élision à calculer. */
export const aidPhrase = {
  treat: (medic: string, patient: string) => `${medic} soigne ${patient}`,
  meet: (patient: string, medic: string) => `rendez-vous à couvert entre ${patient} et ${medic}`,
  replace: (medic: string, owner: string, patient: string) => `${medic} remplace ${owner} pour soigner ${patient}`,
  cancel: (medic: string) => `annuler l’ordre donné à ${medic}`,
  /** Le secouriste blessé finit son soin avant d'être soigné. */
  finishing: (patient: string) => `termine de panser ${patient}`,
  dropped: (owner: string) => `Le trajet confié à ${owner} sera abandonné.`,
};

export const medicReasons = [
  "", "Déjà au chevet ou soin commencé.", "Plus de saignement.",
  "Blessé déplacé, délai du secours en cours inconnu.",
  "Trajet trop dangereux (feu ou plusieurs ennemis).", "Aucun gain de temps.",
];
