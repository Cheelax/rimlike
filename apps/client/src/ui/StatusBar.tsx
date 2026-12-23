import { useEffect, useRef, type ReactNode } from "react";

/**
 * Étiquettes et alertes du bas. `alarm` occupe sa propre ligne au-dessus de la
 * rangée : sur petit écran celle-ci défile, l'urgence reste en place. `held`,
 * juste dessous, annonce le choix qui attend que la carte soit libre.
 */
export function StatusBar({ alarm, held, children }: { alarm?: ReactNode; held?: ReactNode; children: ReactNode }) {
  const stack = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Petit écran : feuillets et messages s’arrêtent au-dessus, quelle que soit la hauteur des alertes.
    const watch = new ResizeObserver(([entry]) =>
      document.documentElement.style.setProperty("--status-height", `${entry.contentRect.height}px`));
    if (stack.current) watch.observe(stack.current);
    return () => watch.disconnect();
  }, []);
  return <div ref={stack} className="status-stack">
    {alarm && <div className="colony-status status-alarm">{alarm}</div>}
    {held && <div className="colony-status status-alarm status-held">{held}</div>}
    <div className="colony-status">{children}</div>
  </div>;
}
