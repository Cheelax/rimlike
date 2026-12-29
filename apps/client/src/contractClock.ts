import { TICKS_PER_SECOND } from "./worker/SimRunner";

/** « 1 min 5 s » : durée réelle de `ticks` à cette vitesse. */
export function realTime(ticks: number, speed: number): string {
  const seconds = Math.ceil(ticks / (TICKS_PER_SECOND * speed));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [
    hours && `${hours} h`,
    (hours || minutes) && `${minutes} min`,
    `${seconds % 60} s`,
  ].filter(Boolean).join(" ");
}

/** Les ticks reçus intègrent déjà l'échelle du jour, même après chargement. */
export function contractClock(contract: readonly string[], speed: number, paused: boolean) {
  const answering = !!contract[3];
  const ticks = Number(contract[5]);
  // Au tick exact de l'échéance, le moteur peut encore montrer l'ancienne phase.
  const label = ticks <= 0
    ? (answering ? "Répondre maintenant" : "Retour imminent")
    : `${answering ? "Répondre sous" : "Retour dans"} ${realTime(ticks, speed)}`;
  return `${label} à ×${speed}${paused ? " · Pause" : ""}`;
}

/** Entre deux lectures du HUD, seules les transitions exigent un rendu immédiat. */
export function contractChanged(before: readonly string[], after: readonly string[]) {
  return before[0] !== after[0] || before[3] !== after[3];
}
