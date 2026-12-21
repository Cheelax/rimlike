import type { ColonistBadge } from "./ColonistBar";
import { JOB_LABELS } from "./render/terrain";

/** Une activité observée ne garantit ni proximité ni disponibilité au prochain tick. */
export function idleContext(
  selected: number,
  colonists: readonly Pick<ColonistBadge, "id" | "job" | "downed" | "sleeping">[],
  posture: number,
) {
  const idle = colonists.filter(c => c.job === JOB_LABELS[0] && !c.downed && !c.sleeping);
  if (!idle.some(c => c.id === selected)) return null;
  if (posture === 1 || posture === 2) {
    return {
      label: posture === 1 ? "défense à la porte" : "veille à l’abri",
      detail: "Pendant la défense, un colon peut être inactif parce qu’il tient son poste.",
    };
  }
  return {
    label: idle.length === 1 ? "seul sans tâche" : `${idle.length} colons sans tâche`,
    detail: "Les colons proches peuvent bavarder une fois les besoins, les urgences et le travail pris en compte.",
  };
}
