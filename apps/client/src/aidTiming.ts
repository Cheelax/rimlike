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

export const medicReasons = [
  "", "Déjà au chevet ou soin commencé.", "Plus de saignement.",
  "Blessé déplacé, délai du secours en cours inconnu.",
  "Trajet trop dangereux (feu ou plusieurs ennemis).", "Aucun gain de temps.",
];
