import { Icon } from "./ui/Icon";
/**
 * Panneau « Journal » (touche N) : les événements reçus depuis le début de la
 * session, les plus récents en haut, avec un filtre menaces/colonie.
 *
 * Purement présentationnel : `App.tsx` accumule les entrées dans un `useRef`
 * depuis la boucle qui alimente déjà les toasts (`sim.events()`), jamais un
 * second lecteur. `text` est figé au moment de la réception (`eventLabel` avec
 * les `names` d'alors), pas recalculé ici. `kind` et `arg`, eux, voyagent pour
 * que `resolveTarget` (`eventFocus.ts` via `App.tsx`) recalcule la cible d'un
 * clic à **chaque rendu** : un pawn mort depuis la réception redevient `null`
 * sans qu'on ait besoin de le suivre ici (mission « clic sur un événement » §3).
 */

import type { ReactNode } from "react";
import { eventCategory, formatEventTime, type EventCategory } from "./render/terrain";
import type { EventTarget } from "./eventFocus";

export interface JournalEntry {
  readonly seq: number;
  readonly tick: number;
  readonly kind: number;
  readonly arg: number;
  readonly text: string;
}

export type JournalFilter = "all" | EventCategory;

export interface JournalPanelProps {
  /** Avertissement propre à ce joueur : il ne vient pas du sim et ne part jamais vers les autres. */
  readonly own?: { readonly title: string; readonly text: string; readonly onSeen: () => void };
  readonly openAlbum: () => void;
  /** Du plus ancien au plus récent (comme reçu) ; le panneau affiche l'inverse. */
  readonly entries: readonly JournalEntry[];
  readonly ticksPerDay: number;
  readonly clockOffsetTicks: number;
  readonly filter: JournalFilter;
  readonly onFilterChange: (filter: JournalFilter) => void;
  /** Alerte à garder lisible quand le panneau cache la rangée du bas. */
  readonly alert?: ReactNode;
  readonly onClose: () => void;
  /**
   * Cible d'une entrée (`eventFocus.ts`), recalculée à chaque rendu — donc à
   * chaque ouverture ou rafraîchissement du panneau, jamais figée à la
   * réception : un colon mort ou parti depuis n'affiche plus le repère et ne
   * répond plus au clic.
   */
  readonly resolveTarget: (kind: number, arg: number) => EventTarget;
  /** Recentre la caméra sur la cible d'une entrée et sélectionne le pawn visé, le cas échéant. */
  readonly onActivate: (kind: number, arg: number) => void;
}

const FILTERS: { id: JournalFilter; label: string }[] = [
  { id: "all", label: "Tout" },
  { id: "threat", label: "Menaces" },
  { id: "colony", label: "Colonie" },
];

export function JournalPanel({
  own, openAlbum, entries,
  ticksPerDay,
  clockOffsetTicks,
  filter,
  onFilterChange,
  alert,
  onClose,
  resolveTarget,
  onActivate,
}: JournalPanelProps) {
  const shown = (filter === "all" ? entries : entries.filter((e) => eventCategory(e.kind) === filter))
    .slice()
    .reverse();
  return (
    <div className="journal-panel" onContextMenu={(e) => e.preventDefault()}>
      <div className="panel-title">Journal{alert}<button className="panel-close" aria-label="Fermer : Journal" onClick={onClose}><Icon name="close" size={18} /></button></div>
      {own && <section className="journal-own">
        <strong>{own.title}</strong>
        <small>Pour vous seul, sur cet appareil</small>
        <p>{own.text}</p>
        <button onClick={own.onSeen}>C’est noté</button>
      </section>}
      <button className="wide" onClick={openAlbum}>Album local · Créer une page illustrée</button>
      <div className="journal-filters">
        {FILTERS.map((f) => (
          <button key={f.id} className={f.id === filter ? "active" : ""} onClick={() => onFilterChange(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      <ul className="journal-list">
        {shown.length === 0 && <li className="empty">Rien à montrer</li>}
        {shown.map((e) => {
          const target = resolveTarget(e.kind, e.arg);
          return (
            <li
              key={e.seq}
              className={target ? "clickable" : undefined}
              role={target ? "button" : undefined}
              tabIndex={target ? 0 : undefined}
              onClick={target ? () => onActivate(e.kind, e.arg) : undefined}
              onKeyDown={
                target
                  ? (ev) => {
                      if (ev.key !== "Enter" && ev.key !== " ") return;
                      ev.preventDefault(); // Espace ferait défiler la liste
                      onActivate(e.kind, e.arg);
                    }
                  : undefined
              }
            >
              <span className="journal-time">{formatEventTime(e.tick, ticksPerDay, clockOffsetTicks)}</span> · {e.text}
              {target && <span className="journal-target">⌖</span>}
            </li>
          );
        })}
      </ul>
      <button className="wide" onClick={onClose}>
        Fermer
      </button>
    </div>
  );
}
