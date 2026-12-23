import { useEffect, useRef, type ReactNode } from "react";

/**
 * Étiquettes et alertes du bas. `alarm` occupe sa propre ligne au-dessus de la
 * rangée : sur petit écran celle-ci défile, l'urgence reste en place. `held`,
 * juste dessous, annonce le choix qui attend que la carte soit libre. Téléphone
 * couché, les deux passent en haut à droite si aucun feuillet n'y est.
 */
export function StatusBar({ alarm, held, children }: { alarm?: ReactNode; held?: ReactNode; children: ReactNode }) {
  const stack = useRef<HTMLDivElement>(null), alerts = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Petit écran : feuillets et messages s’arrêtent au-dessus, quelle que soit la hauteur des alertes.
    const watch = new ResizeObserver((entries) => {
      for (const { target, contentRect } of entries) {
        document.documentElement.style.setProperty(target === alerts.current ? "--alert-height" : "--status-height", `${contentRect.height}px`);
      }
    });
    for (const box of [stack.current, alerts.current]) if (box) watch.observe(box);
    return () => watch.disconnect();
  }, []);
  return <div ref={stack} className="status-stack">
    <div ref={alerts} className="status-alerts">
      {alarm && <div className="colony-status status-alarm">{alarm}</div>}
      {held && <div className="colony-status status-alarm status-held">{held}</div>}
    </div>
    <div className="colony-status">{children}</div>
  </div>;
}
