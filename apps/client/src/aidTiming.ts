/** Temps réel théorique à la vitesse choisie, même en pause. */
export function aidTime(ticks: number, speed: number) {
  const seconds = ticks / (60 * speed);
  return seconds < 0.1 ? "< 0,1 s" : seconds.toFixed(1).replace(".", ",") + " s";
}

export function aidComparison(first: number | undefined, due: number, speed: number) {
  if (first === undefined) return "Aucun secours disponible";
  if (first === 0xffffffff) return "Blessé hors trajet · délai inconnu";
  const delta = due - first;
  const margin = delta === 0 ? "même tick · ordre décisif"
    : aidTime(Math.abs(delta), speed) + (delta > 0 ? " de marge" : " trop tard");
  return "Compression ≈ " + aidTime(first, speed) + " · " + margin;
}
