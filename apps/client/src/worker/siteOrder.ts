import { BLUEPRINT_STRIDE } from "../render/terrain";
import type { RunnerSim } from "./SimRunner";
import type { SiteResult } from "./protocol";

// applyEncoded met l’ordre en file. Seule l’absence du plan à réception
// prouve ici l’échec. La disparition ultérieure du risque ne suffit pas.
export function queueSiteOrder(
  sim: Pick<RunnerSim, "blueprints" | "applyEncoded">,
  bytes: Uint8Array, plan: number,
): SiteResult {
  const active = sim.blueprints().some((id, i) =>
    i % BLUEPRINT_STRIDE === 0 && (id >>> 0) === plan);
  sim.applyEncoded(bytes);
  return active ? "queued" : "late";
}

export const siteMessages: Record<SiteResult, string> = {
  late: "Trop tard · ordre sans effet, chantier déjà terminé ou retiré",
  queued: "Ordre reçu · exécution non confirmée",
  pending: "Demande en attente",
  moved: "Votre ordre a changé le poste",
  cancelled: "Votre ordre a annulé ce chantier",
  refused: "Votre ordre a été refusé",
  received: "Ordre reçu · effet incertain, vérifier le chantier partagé",
  unknown: "Ordre non confirmé · vérifier le chantier partagé",
};
