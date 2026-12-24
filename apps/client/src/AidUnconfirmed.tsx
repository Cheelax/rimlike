import { aidPhrase } from "./aidTiming";
import type { SentChoice } from "./encounters";

/**
 * Ordres de secours sans preuve d'effet, collés au bas de la fiche : lisibles où qu'elle soit défilée, sans rien
 * décaler sous le doigt. `medic` est le secouriste que le moteur donne au blessé, par identité : son secours a sa
 * propre ligne et n'est jamais attribué à l'ordre du joueur.
 */
export function AidUnconfirmed({ lost, patient, medic, names }: {
  lost: readonly SentChoice[]; patient: number; medic?: number; names: Readonly<Record<number, string>>;
}) {
  if (!lost.length) return null;
  const here = lost.filter((s) => s.aid?.patient === patient);
  const running = medic !== undefined && here.length > 0 && aidPhrase.treat(names[medic], names[patient]);
  return <div className="aid-unconfirmed" role="status">
    {running && <p className="aid-running"><strong>Secours en cours</strong> · {running}</p>}
    {lost.map(({ choice, aid }) => <p key={aid?.order}><strong>Ordre non confirmé</strong> · votre ordre : {choice}</p>)}
    <p>{running && here.some(({ aid }) => aid?.medic === medic && !aid?.cancel)
      ? "Rien ne prouve que ce secours vienne de votre ordre."
      : "Un soin annoncé peut venir d’un autre ordre. Vérifiez avant de redonner le vôtre."}</p>
  </div>;
}
