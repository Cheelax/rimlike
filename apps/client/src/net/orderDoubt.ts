/**
 * Ordres dont une coupure a emporté la réponse. Un message qui expire peut ne
 * jamais être vu : le compte reste jusqu'à la preuve de leur traitement ou
 * l'accord du joueur. Il vit dans cet onglet, par serveur, salle et nom ;
 * rien n'en part, ni vers la salle, ni vers le journal de la partie.
 */
export interface OrderDoubt {
  /** Donnés pendant la coupure : jamais partis. */
  readonly unsent: number;
  /** Partis avant la coupure, sans retour : traités ou non, rien ne le dit. */
  readonly unanswered: number;
  /** Identifiants de ceux qui en portent un, seule preuve possible de leur traitement. */
  readonly receipts: readonly string[];
}

export const NO_DOUBT: OrderDoubt = { unsent: 0, unanswered: 0, receipts: [] };

/** Cumule une coupure de plus : la première reste due tant que le joueur ne l'a pas vue. */
export function addDoubt(before: OrderDoubt = NO_DOUBT, cut: OrderDoubt): OrderDoubt {
  return {
    unsent: before.unsent + cut.unsent,
    unanswered: before.unanswered + cut.unanswered,
    receipts: [...before.receipts, ...cut.receipts],
  };
}

/** Retire les ordres dont le reçu a été retrouvé ; rend le même objet si rien ne change. */
export function proveOrders(doubt: OrderDoubt, seen: readonly string[]): OrderDoubt {
  const receipts = doubt.receipts.filter((id) => !seen.includes(id));
  const proven = doubt.receipts.length - receipts.length;
  return proven === 0 ? doubt : { ...doubt, unanswered: Math.max(0, doubt.unanswered - proven), receipts };
}

/** Titre et explication, ou rien s'il ne reste aucun doute. Ne conclut jamais à un échec. */
export function describeDoubt({ unsent, unanswered }: OrderDoubt): { title: string; text: string } | undefined {
  if (unsent + unanswered === 0) return undefined;
  const count = (n: number) => `${n} ordre${n > 1 ? "s" : ""}`;
  const title = [
    unanswered > 0 && `${count(unanswered)} sans réponse`,
    unsent > 0 && `${count(unsent)} non envoyé${unsent > 1 ? "s" : ""}`,
  ].filter(Boolean).join(" · ");
  const text = [
    unanswered > 0 && "Sans réponse : parti avant la coupure, le serveur l’a peut-être appliqué. Vérifiez sur la carte avant de le redonner.",
    unsent > 0 && "Non envoyé : donné pendant la coupure, il n’est pas parti.",
    "Rien n’est renvoyé automatiquement.",
  ].filter(Boolean).join(" ");
  return { title, text };
}
