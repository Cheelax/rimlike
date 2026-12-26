/**
 * Protocole entre le thread principal (React + Three) et le Worker de
 * simulation. Types discriminés par `type` : chaque message est complet à lui
 * seul, il n'y a aucun état partagé entre les deux côtés.
 *
 * Pourquoi un Worker : la boucle de jeu tournait dans `requestAnimationFrame`,
 * que le navigateur bride à ~1/s sur un onglet masqué. En solo le temps se
 * figeait, en multi le client décrochait du lockstep. Les timers d'un Worker
 * dédié continuent de tourner, onglet visible ou non.
 *
 * Règle de partage : le Worker possède le sim (donc le WASM) et, en multi, le
 * `LockstepClient` et sa WebSocket. Le thread principal ne possède que le
 * rendu et l'UI. Tous les tampons envoyés sont des **copies** (les vues
 * zéro-copie sur la mémoire WASM ne survivraient pas au transfert) et leurs
 * `ArrayBuffer` sont transférés, jamais clonés.
 */

import type { SiteEffect } from "../net/SimLike";
import type { LockstepState } from "../net/LockstepClient";

/** Un `frame` sur `HASH_EVERY_FRAMES` porte le hash : il coûte une sérialisation complète. */
export const HASH_EVERY_FRAMES = 30;

// --- Thread principal → Worker ---

/**
 * Premier message, une seule fois par Worker. En solo le sim est créé tout de
 * suite ; en multi le Worker se connecte et attend le démarrage de la salle.
 */
export type InitMessage =
  | {
      readonly type: "init";
      readonly mode: "solo";
      readonly seed: number;
      readonly width: number;
      readonly height: number;
      /** Dose de menace choisie à l'accueil (`render/terrain.ts::DIFFICULTY`). */
      readonly difficulty: number;
      /** Biome choisi à l'accueil solo ; en multi, il vient du serveur. */
      readonly biome: number;
      /**
       * Échelle du jour choisie à l'accueil solo (`soloDayScale.ts`) :
       * l'échelle du monde par défaut, 1 pour une « partie rapide ». En multi,
       * elle vient du serveur (`start.dayScale`) et ce champ n'existe pas.
       */
      readonly dayScale: number;
    }
  | {
      readonly type: "init";
      readonly mode: "multi";
      readonly server: string;
      readonly room: string;
      readonly name: string;
    };

export type SiteResult = "late" | "queued" | "pending" | SiteEffect;

export type MainToWorker =
  | InitMessage
  /** Commande encodée (voir `sim/commands.ts`). Seul chemin des actions du joueur. */
  /** `order` : numéro d'envoi d'un ordre de secours, dont l'effet revient par `effective`. */
  | { readonly type: "issue"; readonly bytes: Uint8Array; readonly site?: number; readonly order?: number }
  | { readonly type: "setPaused"; readonly paused: boolean }
  | { readonly type: "storySpeed"; readonly enabled: boolean }
  | { readonly type: "setSpeed"; readonly speed: number }
  /**
   * Réservé à l'hôte, en lobby. `difficulty` (`render/terrain.ts::DIFFICULTY`)
   * n'est jamais envoyée au serveur (`packages/protocol` l'ignore) : elle ne
   * quitte pas ce client, qui l'émettra lui-même en première commande une
   * fois son propre sim adopté (voir `worker/startDifficulty.ts`).
   */
  | {
      readonly type: "startGame";
      readonly seed: number;
      readonly width: number;
      readonly height: number;
      readonly difficulty?: number;
    }
  /** Demande un snapshot : `localStorage` n'existe pas dans un Worker. */
  | { readonly type: "save" }
  | { readonly type: "load"; readonly bytes: Uint8Array }
  /** Crochet de dev : appelle une méthode du sim ou du lockstep. Voir `sim.worker.ts`. */
  | { readonly type: "debug"; readonly id: number; readonly method: string; readonly args: readonly unknown[] }
  /**
   * Fermeture propre de la salle, envoyée juste avant que le thread principal
   * ne termine ce Worker (`SimBridge.dispose`, `docs/protocol.md` §14.4) :
   * dernière occasion pour l'hôte de remonter sa réputation, pour ne pas
   * perdre le dernier raid repoussé ou le dernier tribut versé en attendant le
   * prochain rapport périodique. Sans effet en solo ou pour un invité (voir
   * `LockstepClient.reportGoodwill`, appelée sans condition côté Worker).
   */
  | { readonly type: "leave" };

// --- Worker → thread principal ---

/** Sol et éléments. Émis seulement quand `mapVersion` change. */
export interface MapMessage {
  readonly type: "map";
  readonly width: number;
  readonly height: number;
  readonly mapVersion: number;
  readonly tiles: Uint8Array;
  readonly features: Uint8Array;
}

/** Zones et désignations. Émis seulement quand `overlayVersion` change. */
export interface OverlaysMessage {
  readonly type: "overlays";
  readonly overlayVersion: number;
  readonly zones: Uint8Array;
  readonly designations: Uint8Array;
}

/**
 * Couche « intérieur » (`sim-wasm::indoor_ptr`, un octet par case : 0 dehors,
 * sinon le numéro de la pièce). Émis seulement quand `indoorVersion` change,
 * comme `overlays` pour `overlayVersion` : c'est un calque à part, pas une
 * zone ou une désignation, et il change à un rythme différent (posé un mur,
 * pas dessiné une zone).
 */
export interface IndoorMessage {
  readonly type: "indoor";
  readonly indoorVersion: number;
  readonly indoor: Uint8Array;
}

/**
 * Couche « feu » (`sim-wasm::fire_ptr`, un octet par case : 0 éteint, sinon
 * l'intensité de 1 à 3, voir `crates/sim/src/fire.rs`). Émise seulement
 * quand `fireVersion` change, comme `indoor` pour `indoorVersion` : le rendu
 * ne rebâtit ses flammes qu'à ce moment, jamais à chaque frame. Le compteur
 * de cases en feu, lui, voyage dans chaque `frame` (`FrameMessage.fireCount`) :
 * c'est un simple nombre, pas une couche à reconstruire.
 */
export interface FireMessage {
  readonly type: "fire";
  readonly fireVersion: number;
  readonly fire: Uint8Array;
}

/**
 * État à afficher, après un lot de ticks. Au plus un par intervalle du Worker,
 * et jamais si aucun tick n'a été exécuté — sauf le premier, juste après
 * l'adoption d'un sim, pour que l'écran ne reste pas vide en pause.
 */
export interface FrameMessage {
  /** Une seule émission par ralentissement. La révision protège les clics en transit. */
  readonly slowdown?: { previous: number; reason: string; revision: number };
  readonly type: "frame";
  readonly tick: number;
  readonly timeOfDay: number;
  readonly ticksPerDay: number;
  readonly weather: number;
  /** Température extérieure, en **dixièmes de degré** (`sim::outdoor_temperature`). */
  readonly temperature: number;
  /** Saison courante, suivant `sim::climate::Season` (0 printemps … 3 hiver). */
  readonly season: number;
  /**
   * Biome de la carte, suivant `sim::Biome` (mêmes valeurs que
   * `packages/world/src/biomes.ts`, `BIOME_NAMES` pour les libellés). Fixé à la
   * construction du sim depuis la case du globe (`start.biome`,
   * `docs/protocol.md` §3.2) : constant d'une frame à l'autre, comme
   * `yearDays`, et porté ici pour la même raison — un entier ne justifie pas
   * un canal à part.
   */
  readonly biome: number;
  /** Jour de l'année courant, dans `0..yearDays`. */
  readonly dayOfYear: number;
  /** Jours d'une année de jeu (quatre saisons), constant (`sim::climate::YEAR_DAYS`). */
  readonly yearDays: number;
  /** `null` sauf un `frame` sur `HASH_EVERY_FRAMES`. */
  readonly hash: string | null;
  readonly pawns: Int32Array;
  readonly items: Int32Array;
  readonly blueprints: Int32Array;
  readonly events: Int32Array;
  readonly priorities: Int32Array;
  /** Compétences : `[id, (niveau, xp)×7]` par colon (`sim-wasm::SKILL_STRIDE`). */
  readonly skills: Int32Array;
  /** Santé : `[id, sang, conscience %, blessures]` par pawn (`sim-wasm::HEALTH_STRIDE`). */
  readonly health: Int32Array;
  /**
   * Faune vivante : `[id, espèce, drapeaux]` par bête, sauvage **et**
   * apprivoisée (`sim-wasm::ANIMAL_STRIDE`, `render/terrain.ts::ANIMAL_FLAG`) :
   * la faction du tampon `pawns` les départage (2 sauvage, 0 colonie).
   */
  readonly animals: Int32Array;
  /**
   * Nom de chaque pawn vivant, par id. Recalculé seulement quand la liste des
   * ids change (voir `SimRunner`) : pas un appel à `pawn_name` par frame.
   */
  readonly names: Record<number, string>;
  readonly stored: Uint32Array;
  /** Objectifs de fabrication courants, indexés par `ItemKind` (19 entrées, `sim-wasm::craft_targets`). */
  readonly craftTargets: Uint32Array;
  /**
   * Arme équipée de chaque pawn armé, aplatie : `[id, genre]×n` (`sim::ItemKind`
   * 6 gourdin, 7 épieu, 8 arc). Absent des mains nues. Recalculé chaque frame
   * depuis le tampon `pawns` (`SimHandle.weapons`) : petit, pas besoin de RPC.
   */
  readonly weapons: Int32Array;
  /**
   * Habit de chaque pawn habillé, aplatie : `[id, genre]×n` (`sim::ItemKind`
   * 14 tunique, 15 manteau). Absent sur le dos nu. Recalculé chaque frame
   * depuis le tampon `pawns` (`SimHandle.apparel`), même limite que `weapons`.
   */
  readonly apparel: Int32Array;
  /**
   * Traits de caractère de chaque colon, aplatis : `[id, t0, t1]×n`
   * (`sim::Trait`, 0 à 11), `-1` quand un trait est absent. Contrairement à
   * `weapons`/`apparel`, une ligne existe pour chaque pawn (recalculé chaque
   * frame depuis le tampon `pawns`, `SimHandle.traits`), pas seulement pour
   * ceux qui en portent un.
   */
  readonly traits: Int32Array;
  /**
   * Manifestes de caravane en attente d'expédition (`Sim::departures`). C'est
   * le déclencheur de l'hôte : tant qu'il est non nul, il reste des départs à
   * envoyer au serveur monde puis à retirer de la file (`docs/protocol.md`
   * §12.7). Le manifeste lui-même se lit par `rpc("departure", i)` : il n'a
   * rien à faire dans un `frame` émis soixante fois par seconde.
   */
  readonly departures: number;
  /**
   * Cases en feu (`sim-wasm::fire_count`), à zéro s'il n'y a aucun incendie.
   * Un simple nombre, recalculé chaque frame comme `wealth` ou `difficulty` :
   * la couche elle-même (`FireMessage`) ne voyage, elle, que quand
   * `fireVersion` change.
   */
  readonly fireCount: number;
  /**
   * Bêtes de la colonie vivantes (`sim-wasm::livestock_count`), tous genres
   * confondus. Un simple nombre, recalculé chaque frame comme `wealth` ou
   * `fireCount` ; le détail par espèce se lit dans `animals` croisé avec la
   * faction de `pawns` (voir `AGENTS.md`).
   */
  readonly livestockCount: number;
  /** Retard du lockstep en ticks. Toujours 0 en solo. */
  readonly lag: number;
  /** Ticks par seconde mesurés dans le Worker. */
  readonly tps: number;
  /** Dose de menace courante, suivant `render/terrain.ts::DIFFICULTY`. */
  readonly difficulty: number;
  /** Richesse de la colonie (`sim-wasm::wealth`), pour le HUD stock. */
  readonly wealth: number;
  /** Incomplet puis groupes plan, x, y, colon, surface. */
  readonly passageRisks: Uint32Array;
  /** [posture (0 libre, 1 tenir, 2 veille), hostiles, préavis, forces, id]. */
  readonly raidStatus: Uint32Array;
  /** Pénurie [colon, piles réservées, gibier] ou MAX × 3, puis éventuellement [colon, cible, fatigue]. Vide sans alerte. */
  readonly hasCarcass: boolean;
  readonly foodShortage: Uint32Array;
  /** Série, titre, récit, deux choix, ticks restants, choix retenu, x et y, deux coûts puis deux motifs de blocage (vide si disponible). En 13, libellé de centrage pour une personne. En 14, texte du délai si la page ne prévoit pas de dépôt différé. En 15, refus explicite et repère sur la carte. */
  readonly deferredPaving: string[];
  readonly story: string[];
  /** Légumes libres, délai en ticks puis triplets id, activité, disponible pour la reconnaissance. Vide en solo. */
  readonly aidStatus: number[];
  /** Dette ou retour, au format de story, avec son propre numéro de décision. */
  readonly contract: string[];
  /** Phase, patient, secouriste, délai, temps ensemble puis positions si présents. */
  readonly reunion: number[];
  /** Nuit, duo, délai, site, observation, étoiles, période puis deux sites (v36).
   * Dès 18, piste facultative de la pierre du matin (docs/protocol.md, v39, relais en phase 10 dès 37). */
  readonly stars: number[];
  /** Premier chantier à deux. Phase, duo, case, type, niveaux, activité, démonstration, XP, travail et plan.
   * En phase 4, suivi autonome puis plan éventuel et XP (docs/protocol.md, v35). */
  readonly lesson: number[];
  /** Panier, dont retour, minimum à garder et faim continue aux indices 10 à 12, motif d’attente en 13. */
  readonly harvestMeal: number[];
  /** Bête, espèce, x, y, gel, réservées, hors stock, issue, délai,
   * puis tant que la faim persiste, réservées, hors stock, stock, [x, y, réservataire éventuel]. */
  readonly missedMeal: number[];
  readonly frost: number[];
  /** Balise (six entiers) puis traversée de Lise éventuelle, voir docs/protocol.md. */
  readonly beacon: number[];
  /** x, y puis colons présents dans le carré de trois cases de côté. */
  readonly gathering: number[];
  /** p + id pour la fiche, e + séquence pour la ligne de journal. */
  readonly storyNotes: Record<string, string[]>;
  /** Vide ou [phase, x, y, délai, travail, objectif, renfort, campX, campY, id du soignant (u32::MAX sinon),
   * ...[id, trait actif + 1 (0 sinon), secondes au camp, secondes sur place]]. */
  readonly traveler: Uint32Array;
  /** Prénoms du témoin, du soignant et du renfort ayant réellement travaillé. */
  readonly witnesses: string[];
  /**
   * Id du marchand avec qui on peut traiter (`sim-wasm::trader_present`), −1
   * s'il n'y en a pas. C'est un pawn de faction 3 : son nom, sa position et sa
   * santé se lisent dans les tampons habituels.
   */
  readonly traderPresent: number;
  /** Ticks avant que le marchand ne reprenne la route ; 0 s'il n'y en a pas. */
  readonly traderLeavesIn: number;
  /**
   * Étal du marchand, à plat : `[genre, quantité, prix unitaire de vente] × n`
   * (`sim-wasm::trader_offers`). Vide si personne à qui parler.
   */
  readonly traderOffers: Int32Array;
  /**
   * Prix unitaire d'achat par genre, indexé par `ItemKind` (19 entrées,
   * `sim-wasm::buy_prices`) : ce que la colonie touche en cédant une unité,
   * indépendant de la présence du marchand.
   */
  readonly buyPrices: Uint32Array;
  /**
   * Fraîcheur la plus basse par genre, indexée par `ItemKind` (19 entrées) :
   * le ‰ restant (`sim-wasm::item_freshness`) de la pile la plus proche de
   * disparaître parmi celles de ce genre sur la carte, −1 si aucune pile n'en
   * existe ou si le genre ne périme pas. Recalculée chaque frame depuis
   * `items` (voir `SimRunner.foodFreshnessOf`), pour la pastille de fraîcheur
   * du HUD stock (`App.tsx`).
   */
  readonly foodFreshness: Int32Array;
  /**
   * Où en est la recherche (`sim-wasm::research_state`) : 19 entiers,
   * `[courante, (avancement, coût, acquise) × 6]` dans l'ordre de
   * `sim::research::Tech`. `courante` vaut 255 quand personne ne cherche rien.
   * Voir `apps/client/src/research.ts::decodeResearch`.
   */
  readonly researchState: Uint32Array;
  /**
   * Réputation de la colonie auprès des trois factions PNJ, dans l'ordre des
   * ids (`sim-wasm::goodwill`, contrat `AGENTS.md` : 0 Clan des Cendres,
   * 1 Fraternité du Fer, 2 Guilde des Colporteurs). Voir
   * `apps/client/src/factions.ts::relationLabel` pour le palier affiché.
   */
  readonly goodwill: Int32Array;
  /** Tribu du dernier raid (`sim-wasm::last_raid_faction`), −1 si aucune. */
  readonly lastRaidFaction: number;
}

export type WorkerToMain =
  | MapMessage
  | OverlaysMessage
  | IndoorMessage
  | FireMessage
  | FrameMessage
  /** À chaque changement d'état du `LockstepClient` (lobby, joueurs, désync…). */
  | { readonly type: "net"; readonly state: LockstepState }
  | { readonly type: "saved"; readonly bytes: Uint8Array }
  /** Cet ordre-là est accepté par le moteur. Un refus ou un doute ne dit rien. */
  | { readonly type: "effective"; readonly order: number }
  | { readonly type: "siteResult"; plan: number; tick: number; result: SiteResult }
  /** Fin d'un `load`. `error` non vide si la sauvegarde était illisible. */
  | { readonly type: "loaded"; readonly error?: string }
  | { readonly type: "error"; readonly message: string }
  /** Réponse à un `debug`. `error` non vide si l'appel a échoué. */
  | { readonly type: "debugResult"; readonly id: number; readonly value: unknown; readonly error?: string };

/**
 * `ArrayBuffer` à transférer avec un message, dans l'ordre des champs.
 *
 * Le transfert évite une copie de plus (les tampons sont déjà des copies
 * fraîches côté Worker) : après `postMessage` ils sont détachés côté Worker,
 * ce qui est sans conséquence puisqu'ils sont rebâtis à chaque frame.
 */
export function transferablesOf(message: WorkerToMain): ArrayBuffer[] {
  switch (message.type) {
    case "map":
      return [message.tiles.buffer as ArrayBuffer, message.features.buffer as ArrayBuffer];
    case "overlays":
      return [message.zones.buffer as ArrayBuffer, message.designations.buffer as ArrayBuffer];
    case "indoor":
      return [message.indoor.buffer as ArrayBuffer];
    case "fire":
      return [message.fire.buffer as ArrayBuffer];
    case "frame":
      return [
        message.passageRisks.buffer as ArrayBuffer,
        message.raidStatus.buffer as ArrayBuffer,
        message.foodShortage.buffer as ArrayBuffer,
        message.traveler.buffer as ArrayBuffer,
        message.pawns.buffer as ArrayBuffer,
        message.items.buffer as ArrayBuffer,
        message.blueprints.buffer as ArrayBuffer,
        message.events.buffer as ArrayBuffer,
        message.priorities.buffer as ArrayBuffer,
        message.skills.buffer as ArrayBuffer,
        message.health.buffer as ArrayBuffer,
        message.animals.buffer as ArrayBuffer,
        message.stored.buffer as ArrayBuffer,
        message.craftTargets.buffer as ArrayBuffer,
        message.weapons.buffer as ArrayBuffer,
        message.apparel.buffer as ArrayBuffer,
        message.traits.buffer as ArrayBuffer,
        message.traderOffers.buffer as ArrayBuffer,
        message.buyPrices.buffer as ArrayBuffer,
        message.foodFreshness.buffer as ArrayBuffer,
        message.researchState.buffer as ArrayBuffer,
        message.goodwill.buffer as ArrayBuffer,
      ];
    case "saved":
      return [message.bytes.buffer as ArrayBuffer];
    default:
      // `net`, `loaded`, `error`, `debugResult` : rien de gros à transférer.
      // Un `debugResult` porte des copies, clonées comme n'importe quelle valeur.
      return [];
  }
}
