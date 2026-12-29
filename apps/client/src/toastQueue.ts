/**
 * File des notifications (toasts) : pure, sans DOM ni minuterie. Le Journal
 * garde tout ; cette file ne sert qu'à ne pas couvrir la vue pendant un raid
 * ou après une avance rapide (fiche `colons-lisibles`).
 */

/** Notifications visibles à la fois ; les plus anciennes sont repliées. */
export const MAX_VISIBLE_TOASTS = 4;

export interface QueuedToast<T> {
  /** Identifiant du premier envoi : un doublon fusionné garde la clé React d'origine. */
  readonly id: number;
  readonly text: string;
  /** Cible du dernier envoi fusionné (`eventFocus.ts`). */
  readonly target: T;
  /** Envois identiques fusionnés dans celui-ci, 1 au moins. */
  readonly count: number;
  /** Instant (même horloge que `now`) au-delà duquel `pruneToasts` le retire. */
  readonly expires: number;
}

/**
 * Ajoute un envoi en fin de file. Un texte identique encore affiché fusionne :
 * compteur incrémenté, durée de vie relancée, et il repasse en tête (le plus récent).
 */
export function addToast<T>(
  list: readonly QueuedToast<T>[],
  toast: { id: number; text: string; target: T },
  now: number,
  ttl: number,
): QueuedToast<T>[] {
  const same = list.find((t) => t.text === toast.text && t.expires > now);
  const rest = list.filter((t) => t !== same);
  if (same) return [...rest, { ...same, target: toast.target, count: same.count + 1, expires: now + ttl }];
  return [...rest, { ...toast, count: 1, expires: now + ttl }];
}

/** Retire les notifications échues ; renvoie la même liste si rien ne change. */
export function pruneToasts<T>(list: readonly QueuedToast<T>[], now: number): readonly QueuedToast<T>[] {
  return list.some((t) => t.expires <= now) ? list.filter((t) => t.expires > now) : list;
}

/** Sans les messages de la page `title`, quand elle les affiche déjà. */
export function withoutPage<T>(list: readonly QueuedToast<T>[], title?: string): readonly QueuedToast<T>[] {
  if (!title) return list;
  // Le dallage reporté change de titre, pas ses messages.
  const subject = title === "Reprendre le seuil" ? "Les pieds au sec" : title;
  return list.filter((t) => !t.text.startsWith(subject));
}

/** Les plus récentes d'abord, au plus `max`, et le nombre de plus anciennes repliées. */
export function visibleToasts<T>(
  list: readonly QueuedToast<T>[],
  max = MAX_VISIBLE_TOASTS,
): { shown: QueuedToast<T>[]; folded: number } {
  const shown = list.slice(-max).reverse();
  return { shown, folded: list.length - shown.length };
}

/** Texte affiché : « Un pillard est mort ×2 » pour un doublon fusionné. */
export function toastLabel(toast: { text: string; count: number }): string {
  return toast.count > 1 ? `${toast.text} ×${toast.count}` : toast.text;
}
