import type { JournalEntry } from "./JournalPanel";
import { EVENT_STRIDE, eventLabel } from "./render/terrain";

const themes = ["Relève", "Dépeçage", "Repas", "Secours", "Balise", "Gel", "Étoiles", "Piste", "Retrouvailles"];

export function storyEntry(kind: number, arg: number, seq: number,
  storyLabel: (kind: number, arg: number) => string, notes: Record<string, string[]>) {
  return [themes[kind - 54] ?? storyLabel(kind, arg), ...(notes["e" + seq] ?? [])].join(" · ");
}

/** Le retour à une sauvegarde peut changer le choix, à séquence identique.
 * Reprendre les faits du snapshot sans déclencher de toast ni de pause. */
export function restoredJournal(
  previous: JournalEntry[], events: Int32Array, names: Record<number, string>, witnesses: string[],
  storyLabel: (kind: number, arg: number) => string = () => "",
  notes: Record<string, string[]> = {},
): JournalEntry[] {
  const end = events.length ? events[events.length - EVENT_STRIDE] : -1;
  const kept = previous.filter((e) => e.seq <= end && (e.kind < 45 || e.kind > 62));
  for (let i = 0; i + EVENT_STRIDE <= events.length; i += EVENT_STRIDE) {
    const kind = events[i + 2], arg = events[i + 3];
    if (kind < 45 || kind > 62) continue;
    const fallback = kind === 45 ? witnesses[0] : kind === 49 ? witnesses[2] : witnesses[1];
    const text = kind >= 51 ? storyEntry(kind, arg, events[i], storyLabel, notes) : eventLabel(kind, arg, names, undefined, { [arg]: fallback });
    kept.push({ seq: events[i], tick: events[i + 1], kind, arg, text });
  }
  return kept.sort((a, b) => a.seq - b.seq);
}
