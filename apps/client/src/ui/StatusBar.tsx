import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { fitHud } from "./compact";

/**
 * Étiquettes et alertes du bas. `alarm` occupe sa propre ligne au-dessus de la
 * rangée : sur petit écran celle-ci défile, l'urgence reste en place. `held`,
 * juste dessous, annonce le choix qui attend que la carte soit libre. Téléphone
 * couché, les deux passent en haut à droite si aucun feuillet n'y est.
 * `lifted` : alertes qu'un choix pressé, tenu au bord de la rangée, couvrirait. Leur ligne est au-dessus des chantiers et d'elle.
 * `risks` : colons qu'un chantier enfermerait, une ligne chacun juste au-dessus de la rangée. Écran debout et panneau
 * ouvert, elles passent entre l'urgence et lui.
 * Grand écran : seule la rangée compte, les feuillets s'arrêtent au-dessus d'elle.
 * `onGuide` dit si « Premiers pas » doit se réduire à son titre.
 */
export function StatusBar({ alarm, held, lifted, risks, onGuide, children }: {
  alarm?: ReactNode; held?: ReactNode; lifted?: ReactNode; risks?: ReactNode; onGuide?: (folded: boolean) => void; children: ReactNode;
}) {
  const stack = useRef<HTMLDivElement>(null), alerts = useRef<HTMLDivElement>(null), row = useRef<HTMLDivElement>(null), site = useRef<HTMLDivElement>(null);
  const atRisk = Boolean(risks);
  // À chaque rendu : l'outil, un feuillet ou une alerte ont pu changer la place.
  useLayoutEffect(() => { onGuide?.(fitHud()); });
  useEffect(() => {
    const fit = () => { onGuide?.(fitHud()); };
    const watch = new ResizeObserver(fit);
    for (const box of [stack.current, alerts.current, site.current, row.current]) if (box) watch.observe(box);
    // Un chantier déplié change la pile sans rendu de React : la place de la page se décide aussitôt. Attendre `watch`
    // déplacerait la pile pendant qu'il la mesure, ce que le navigateur signale comme une boucle.
    const unfold = new MutationObserver(fit);
    if (stack.current) unfold.observe(stack.current, { subtree: true, attributeFilter: ["open"] });
    window.addEventListener("resize", fit);
    return () => {
      watch.disconnect();
      unfold.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [onGuide, atRisk]);
  return <div ref={stack} className="status-stack">
    <div ref={alerts} className="status-alerts">
      {alarm && <div className="colony-status status-alarm">{alarm}</div>}
      {held && <div className="colony-status status-alarm status-held">{held}</div>}
      {lifted && <div className="colony-status status-alarm status-lifted">{lifted}</div>}
    </div>
    {risks && <div ref={site} className="colony-status status-risks">{risks}</div>}
    <div ref={row} className="colony-status">{children}</div>
  </div>;
}
