export type SiteEffect = "moved" | "cancelled" | "refused" | "unknown" | "received";

/**
 * Ce que la couche réseau attend d'un sim : le strict nécessaire au lockstep.
 *
 * `SimHandle` l'implémente pour de vrai. Les tests branchent un faux sim
 * déterministe, ce qui permet d'éprouver le lockstep sans WASM ni rendu.
 */
export interface SimLike {
  /** Nombre de ticks déjà appliqués, donc prochain tick à exécuter. */
  tick(): number;
  /** Échelle du jour portée par la carte, celle qui fait foi. */
  dayScale?(): number;
  /** Avance de `n` ticks. En lockstep, toujours `step(1)` par tick. */
  step(n: number): void;
  dispose?(): void;
  pendingLen?(): number;
  stepWithSite?(rank: number, plan: number): SiteEffect;
  /** Cet ordre, mis en file maintenant, changera-t-il l'état au prochain pas ? Faux s'il sera refusé ou sans preuve. */
  changes?(bytes: Uint8Array): boolean;
  /** Met en attente une commande encodée ; appliquée au prochain `step`. */
  applyEncoded(bytes: Uint8Array): void;
  /** Hash d'état, comparé par le serveur pour détecter une désync. */
  hash(): string;
  /** État complet, pour le joueur qui rejoint en cours. */
  snapshot(): Uint8Array;
}

/**
 * Fabrique un sim neuf quand la partie démarre.
 *
 * `biome` vient de `start.biome` (`docs/protocol.md` §3.2) : le biome de la
 * case du globe, dont la carte hérite. Il est passé à la **construction** parce
 * que c'est le seul moment où il compte — il n'existe pas de commande pour le
 * changer, après le premier tick ce serait une autre carte. `undefined` en
 * salle simple : la fabrique prend alors le biome par défaut du sim
 * (`DEFAULT_BIOME`, la forêt tempérée).
 *
 * `dayScale` vient de `start.dayScale`, par le même chemin et pour la même
 * raison : l'échelle du jour se fixe à la construction (`WasmSim.new_scaled`),
 * il n'y a pas de commande pour la changer. `undefined` : `DEFAULT_DAY_SCALE`
 * (1), le rythme d'origine. En multi, **aucun client ne la choisit** — un seul
 * qui construirait à une autre échelle divergerait au premier tick.
 */
export type CreateSim = (
  seed: number,
  width: number,
  height: number,
  biome?: number,
  dayScale?: number,
) => Promise<SimLike>;

/** Rebâtit un sim depuis le snapshot du host (rejoint en cours). */
export type RestoreSim = (bytes: Uint8Array) => Promise<SimLike>;
