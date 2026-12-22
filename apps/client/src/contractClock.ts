import { TICKS_PER_SECOND } from "./worker/SimRunner";

/** Les ticks reçus intègrent déjà l'échelle du jour, même après chargement. */
export function contractClock(contract: readonly string[], speed: number, paused: boolean) {
  const answering = !!contract[3];
  const seconds = Math.ceil(Number(contract[5]) / (TICKS_PER_SECOND * speed));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const duration = [
    hours && `${hours} h`,
    (hours || minutes) && `${minutes} min`,
    `${seconds % 60} s`,
  ].filter(Boolean).join(" ");
  // Au tick exact de l'échéance, le moteur peut encore montrer l'ancienne phase.
  const label = seconds <= 0
    ? (answering ? "Répondre maintenant" : "Retour imminent")
    : `${answering ? "Répondre sous" : "Retour dans"} ${duration}`;
  return `${label} à ×${speed}${paused ? " · Pause" : ""}`;
}

/** Entre deux lectures du HUD, seules les transitions exigent un rendu immédiat. */
export function contractChanged(before: readonly string[], after: readonly string[]) {
  return before[0] !== after[0] || before[3] !== after[3];
}
