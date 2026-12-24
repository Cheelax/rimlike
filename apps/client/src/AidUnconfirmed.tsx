import { useLayoutEffect, useRef } from "react";
import { aidPhrase } from "./aidTiming";
import type { SentChoice } from "./encounters";

/** L'avis a quitté la fiche, trop basse pour lui, et tient dans la rangée du bas. Grand écran seulement. */
export const IN_ROW = 4;
/** Hauteur de fiche à laisser sous le titre : un bouton de secours entier. */
const LEAST = 48;

/** Vrai si l'avis (`tall`) prend trop de la place libre sous le titre de la fiche (`free`) et peut encore se resserrer. */
export const crowds = (level: number, last: number, free: number, tall: number) => level < last && free - tall < LEAST;

/**
 * Ordres de secours sans preuve d'effet, collés au bas de la fiche : lisibles où qu'elle soit défilée, sans rien
 * décaler sous le doigt. `medic` est le secouriste que le moteur donne au blessé, par identité : son secours a sa
 * propre ligne et n'est jamais attribué à l'ordre du joueur.
 * `level` : 0 tout, 1 le conseil sous « Détails », 2 le secours en cours aussi, 3 les ordres précédents aussi, avec leur
 * nombre, puis `IN_ROW`. Le dernier ordre (`lost` est chronologique) reste toujours écrit. `onTight` demande le palier
 * suivant, avant l'affichage, jusqu'à `last`.
 */
export function AidUnconfirmed({ lost, patient, medic, names, level = 0, last = 0, onTight }: {
  lost: readonly SentChoice[]; patient: number; medic?: number; names: Readonly<Record<number, string>>;
  level?: number; last?: number; onTight?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // À chaque rendu : l'urgence ou la rangée ont pu changer la hauteur de la fiche.
  useLayoutEffect(() => {
    const box = ref.current, panel = box?.closest(".panel"), title = panel?.querySelector(".panel-title");
    if (!box || !panel || !title) return;
    const free = panel.getBoundingClientRect().bottom - parseFloat(getComputedStyle(panel).paddingBottom) - title.getBoundingClientRect().bottom;
    // Borne l'avis (colony.css) : il défile chez lui plutôt que de passer sous le titre.
    box.style.setProperty("--free", `${Math.max(0, free)}px`);
    // Ce que le joueur a déplié ne compte pas : seul l'avis replié doit laisser la place.
    const more = box.querySelector("details"), folded = more?.querySelector("summary");
    if (crowds(level, last, free, box.scrollHeight - (more && folded ? more.offsetHeight - folded.offsetHeight : 0))) onTight?.();
  });
  if (!lost.length) return null;
  const here = lost.filter((s) => s.aid?.patient === patient);
  const phrase = medic !== undefined && here.length > 0 && aidPhrase.treat(names[medic], names[patient]);
  const running = phrase && <span className="aid-running"><strong>Secours en cours</strong> · {phrase}</span>;
  const older = level >= 3 ? lost.length - 1 : 0;
  const mine = lost.map(({ choice, aid }, i) => <span key={aid?.order}><strong>Ordre non confirmé</strong> · votre ordre : {choice}
    {level > 0 && i === lost.length - 1 && <> · <u>{older > 0 && `${older} autre${older > 1 ? "s" : ""} · `}Détails</u></>}</span>);
  const advice = <span>{phrase && here.some(({ aid }) => aid?.medic === medic && !aid?.cancel)
    ? "Rien ne prouve que ce secours vienne de votre ordre."
    : "Un soin annoncé peut venir d’un autre ordre. Vérifiez avant de redonner le vôtre."}</span>;
  return <div ref={ref} className={"aid-unconfirmed" + (level === IN_ROW ? " danger" : "")} role="status">
    {level < 2 && running}
    {level === 0 ? <>{mine}{advice}</> : <details><summary>{mine.slice(older)}</summary>{mine.slice(0, older)}{level >= 2 && running}{advice}</details>}
  </div>;
}
