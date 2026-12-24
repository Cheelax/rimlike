import { lapsed, type SentChoice } from "./encounters";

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

/** Ce que le moteur écrit au Journal quand un ordre de secours prend effet (`rescue.rs::aid_note`). */
export function aidProof(medic: string, patient: string, cancel = false): string {
  return `${medic} → ${patient} · ${cancel ? "annulé" : "ordre reçu"}`;
}

/**
 * Ordres de secours restés sans effet, quel que soit le numéro courant : celui d'un autre joueur a pu le changer.
 * Seul le Journal prouve l'effet. Un ordre redonné remplace le premier.
 */
export function aidLapsed(sent: Readonly<Record<string, SentChoice>>, log: readonly { tick: number; text: string }[], tick: number, speed: number): string[] {
  const orders = Object.values(sent);
  return orders.filter((sent) => {
    const { choice, proof, tick: at } = sent;
    return proof !== undefined && lapsed(sent, tick, speed)
      && !log.some((e) => e.tick >= at && e.text.includes(proof))
      && !orders.some((o) => o.choice === choice && o.tick > at);
  }).map((order) => order.choice);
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
