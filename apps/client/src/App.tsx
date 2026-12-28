import type { SiteResult } from "./worker/protocol";
import { siteMessages } from "./worker/siteOrder";
import { BuildPost } from "./BuildPost";
import { MissedMeal } from "./MissedMeal";
import { FrostPage } from "./FrostPage";
import { BeaconPage } from "./BeaconPage";
import { HarvestPage } from "./HarvestPage";
import { StarPage } from "./StarPage";
import { StonePage } from "./StonePage";
import { ReunionPage } from "./ReunionPage";
import { encodeReunion, encodeStars, encodeStone, encodeRation } from "./sim/commands";
import { LessonPage } from "./LessonPage";
import { encodeAssignBuild, encodeTeachBuild, encodeHarvestMeal, encodeBringFodder, encodeFrost, encodeBeacon } from "./sim/commands";
import { summarizeFood } from "./foodAccess";
import { MealRoutes } from "./MealRoutes";
import { CommandDock } from "./ui/CommandDock";
import { Icon } from "./ui/Icon";
import { Kitchen, StockPanel, Rations } from "./ui/StockPanel";
import { isTextEntry, nextPanel, type DockAction, type PanelId } from "./ui/navigation";
import { Children, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { DEFAULT_BIOME, DEFAULT_DAY_SCALE, TICKS_PER_DAY, type SettledMessage } from "@rimlike/protocol";
import { BIOME_NAMES, findRoute, type World } from "@rimlike/world";
import { CaravanPanel, type CaravanColonist, type CaravanDestination } from "./CaravanPanel";
import { ColonistBar, type ColonistBadge } from "./ColonistBar";
import { CraftingPanel } from "./CraftingPanel";
import { eventTarget, type EventFocusCtx, type EventTarget } from "./eventFocus";
import { factionDefinite } from "./factions";
import { FactionsPanel } from "./FactionsPanel";
import { HelpPanel } from "./HelpPanel";
import { FirstStepsPanel } from "./FirstStepsPanel";
import { restoredJournal, storyEntry } from "./travelerJournal";
import { Prairie } from "./Prairie";
import { AidPanel } from "./AidPanel";
import { AidUnconfirmed, IN_ROW } from "./AidUnconfirmed";
import { StoryPage } from "./StoryPage";
import { awaiting, CHOICE, choiceLeft, choiceWaits, contractDue, ENDED, frontSheet, heldSheet, newsOf, openLeft, rankOf, sentLine, storyRank, type AidAim, type SentChoice, type Sheet, type SheetId } from "./encounters";
import { clearBand, dropPointerFocus, dropPressedFocus, guideRects, hudRects, keyboardButton, lentRects, noticeRects, revealCell, useCompact, useCrowded, useLow, useRaidTitle, useTall, useTouch } from "./ui/compact";
import { StatusBar } from "./ui/StatusBar";
import { contractChanged, contractClock, realTime } from "./contractClock";
import { TravelerPage } from "./TravelerPage";
import { aidClock, aidComparison, aidLapsed, aidPage, aidPhrase, aidTime, aidRows, medicReasons, recordSent } from "./aidTiming";
import { raidNotice } from "./raidStatus";
import { idleContext } from "./idleContext";
import { colonyCenter, colonyGroups, keepInside, noteTop, START_ZOOM, type Rect } from "./framing";
import { Opening } from "./opening";
import { addToast, pruneToasts, toastLabel, visibleToasts, withoutPage, type QueuedToast } from "./toastQueue";
import { colonyLost, craftingPlan, emptyFoodStocks, hasShelter, hasShelterPlans, FIRST_STEPS, loadFirstSteps, nextStep, saveFirstSteps, type FirstStepId } from "./firstSteps";
import { AlbumPage } from "./AlbumPage";
import { keepsakes, type Keepsake } from "./album";
import { loadLocal, readRescue, savePlayer, saveRescue, saveRescueView, storageAdvice, type Rescue } from "./pins";
import { JournalPanel, type JournalEntry, type JournalFilter } from "./JournalPanel";
import { Minimap, type MinimapHandle } from "./Minimap";
import { decodeResearch, researchPercent, TECH_METALLURGY, TECHS } from "./research";
import { ResearchPanel } from "./ResearchPanel";
import { decodeOpinions, opinionLabel, sortOpinions, type Opinion } from "./social";
import { TradePanel } from "./TradePanel";
import {
  CaravanDispatcher,
  manifestSummary,
  tileOfRoom,
  type DispatchedDeparture,
} from "./net/CaravanDispatcher";
import type { LockstepError, LockstepState } from "./net/LockstepClient";
import { addDoubt, describeDoubt, NO_DOUBT, proveOrders, type OrderDoubt } from "./net/orderDoubt";
import { fetchRooms, roomDisplayName, roomDay, roomStateLabel, type RoomInfo } from "./net/roomsFetch";
import { ReconnectingTransport, WebSocketTransport } from "./net/Transport";
import { WorldClient, type WorldClientState } from "./net/WorldClient";
import { fetchWorld, type WorldProgress } from "./net/worldFetch";
import { WorldScreen, type CaravanOrder } from "./WorldScreen";
import {
  HEAT_COLD,
  HEAT_HOT,
  PAWN_COLORS,
  PAWN_FLAGS,
  PAWN_STRIDE,
  Renderer,
  type TilePos,
  type TileRect,
} from "./render/Renderer";
import { acquireGl, type SharedGl } from "./render/gl";
import { AUTO_PAUSE_EVENTS, loadAutoPause, saveAutoPause, shouldAutoPause, type AutoPauseSettings } from "./autoPause";
import { Soundscape } from "./audio/Soundscape";
import { newInjury, workSounds } from "./audio/cues";
import { loadSound, saveSound, type SoundSettings, DEFAULT_GRAPHICS, effectivePixelRatio, loadGraphics, saveGraphics, type GraphicsSettings } from "./settings";
import { isSoloBiome, loadSoloBiome, saveSoloBiome, SOLO_BIOMES, type SoloBiome } from "./soloBiome";
import {
  isSoloDayScale,
  loadSoloDayScale,
  saveSoloDayScale,
  SOLO_DAY_SCALES,
  SOLO_DAY_SCALE_LABELS,
  type SoloDayScale,
} from "./soloDayScale";
import {
  ANIMAL_FLAG,
  ANIMAL_STRIDE,
  APPAREL_NAMES,
  BLUEPRINT_STRIDE,
  BUILD_KIND,
  clampCraftTarget,
  DESIGNATION,
  DIFFICULTY,
  DIFFICULTY_LABELS,
  EVENT_STRIDE,
  eventLabel,
  FEATURE,
  formatClock,
  formatInjury,
  formatTemperature,
  formatTraderLeaves,
  formatWealth,
  gameDay,
  freshnessLevel,
  hKeyAction,
  HEALTH_STRIDE,
  ITEM_NAMES,
  JOB_LABELS,
  MATERIAL,
  MATERIAL_NAMES,
  PRIORITY_STRIDE,
  SEASON_LABELS,
  sickHoursRemaining,
  SKILL_STRIDE,
  SLAUGHTER_HINT,
  SPECIES_LABELS,
  formatEventTime,
  SPECIES_MAX_HP,
  TAME_HINT,
  TERRAIN,
  TRAIT_HINTS,
  TRAIT_LABELS,
  WEAPON_NAMES,
  WEATHER_LABELS,
  WORK_LABELS,
  WORK_ORDER,
  xpToNext,
  ZONE,
} from "./render/terrain";
import {
  encodeArriveCaravan,
  encodeAttack,
  encodeBuild,
  encodeCancelBuild,
  encodeClearDepartures,
  encodeDesignate,
  encodeFormCaravan,
  encodeAidTraveler,
  encodeHostTraveler,
  encodeChooseStory,
  encodeGathering,
  encodeRelieve,
  encodeAssignButcher,
  encodePortion, encodeBringMeal,
  encodeFirstAid,
  encodeMedicSupport, encodeReplaceMedic,
  storyLabel,
  encodeGift,
  encodeHunt,
  encodeIgnite,
  encodeMoveTo,
  encodeSetCraftTarget,
  encodeSetDifficulty,
  encodeSetPriority,
  encodeSetResearch,
  encodeSetZone,
  encodeSlaughter,
  encodeTame,
  encodeTrade,
  encodeTriggerRaid,
} from "./sim/commands";
import { initSim, SimHandle } from "./sim/SimHandle";
import { selectInRect, spreadTargets, toggle, type RectPawn } from "./selection";
import { describeTarget, nextTarget, targetKey, targetsAt, type InspectExtras, type InspectTarget, type InspectView } from "./inspect";
import { hasSeenHelp, KEY, markHelpSeen, type Selected, selectionHelp } from "./shortcuts";
import { tradeOffers } from "./trade";
import { TOOLS, type Tool } from "./tools";
import { SimBridge } from "./worker/SimBridge";
import { TemperatureNotice } from "./temperature";
import { loadStorySpeed, saveStorySpeed } from "./storySpeed";
import { Presses, tapSlop } from "./touch";
import type { FrameMessage } from "./worker/protocol";

/** Écart de rendu borné : au retour d'un onglet masqué, la pluie ne bondit pas. */
const MAX_RENDER_DT_MS = 100;
const SAVE_KEY = "rimlike.save.v1";
/** Solo : au-delà de dix secondes de jeu à ×1 depuis la dernière sauvegarde, il y a quelque chose à perdre. */
const UNSAVED_TICKS = 600;
/** Rythme de la copie de secours : au plus trente secondes de jeu perdues si l'onglet disparaît. */
const RESCUE_EVERY_MS = 30_000;
/** Contrat avec `pawn::Faction` et `pawn::HP_MAX`. */
const FACTION_COLONY = 0;
const FACTION_RAIDER = 1;
const FACTION_ANIMAL = 2;
const FACTION_TRADER = 3;
const HP_MAX = 1000;
/** Durée d'affichage d'une notification. */
const TOAST_MS = 6000;
const WAY_BACK = "Pour entrer dans le monde : « Monde », puis « Retour au monde ».";
const RESCUE_FAILED = "Copie de secours impossible";
/** Durée du rappel « Appuyez sur ? pour l'aide » (première partie solo, `shortcuts.ts`). */
const HELP_HINT_MS = 4000;
/** Contrat avec `pawn::Job::code()` : la crise de moral. */
const JOB_BREAK = 14;
/** Le Journal ne garde que les événements les plus récents (mission §3). */
const MAX_JOURNAL_ENTRIES = 200;
/** Couleur du rectangle de sélection multi-colons (Maj + glisser gauche), comme l'anneau de sélection. */
const SELECT_RECT_COLOR = 0xffe066;
/**
 * Éléments infranchissables pour `spreadTargets` (clic droit à plusieurs
 * colons) : même contrat que `map::Feature::passable` côté sim
 * (`crates/sim/src/map.rs`), pas la peine d'y ajouter `Grave`/`SpikeTrap`
 * (franchissables là-bas). N'affecte que le choix d'une case voisine : la
 * marche réelle revient au sim (`MoveTo` pathfinde pour de vrai).
 */
const BLOCKING_FEATURES = new Set<number>([
  FEATURE.Tree,
  FEATURE.Rock,
  FEATURE.WallWood,
  FEATURE.WallStone,
  FEATURE.Campfire,
  FEATURE.CraftingSpot,
  FEATURE.ResearchBench,
  FEATURE.OreRock,
  FEATURE.Forge,
]);

const DEFAULT_SERVER = "ws://localhost:8787";
function newSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000_000;
}
const MAP_SIZE = 128;
/**
 * Vitesses de la partie, **solo seulement** : le multi n'en change jamais,
 * l'horloge du serveur ne s'arrête ni ne s'accélère (décision du 2026-09-04).
 *
 * ×5 et ×10 sont arrivées avec l'échelle du jour (`docs/PLAN.md` §6) : à K = 30
 * un jour de jeu dure 2 h réelles, il faut pouvoir regarder pousser un champ
 * sans y passer l'après-midi. Les touches 1 à 5 les choisissent par rang.
 */
const SOLO_SPEEDS: readonly number[] = [1, 2, 3, 5, 10];
/** Période de sondage de `GET /rooms` tant que l'accueil est affiché (§2 du protocole). */
const ROOMS_POLL_MS = 5000;
/** Attente avant de resonder `GET /rooms` après un changement d'adresse de serveur. */
const ROOMS_SERVER_DEBOUNCE_MS = 500;

/** Boutons du menu Options → Graphismes (`GraphicsSettings`, voir `settings.ts`). */
const PIXEL_RATIO_OPTIONS: readonly GraphicsSettings["pixelRatio"][] = ["auto", 1, 1.5, 2];
const PROP_DENSITY_OPTIONS: readonly GraphicsSettings["propDensity"][] = ["haute", "moyenne", "basse"];

/** Étiquette d'humeur, en pourcentage. */
function moodLabel(mood: number): string {
  if (mood >= 70) return "heureux";
  if (mood >= 40) return "bien";
  if (mood >= 20) return "morose";
  return "au bord de la crise";
}

/**
 * Noms des joueurs connus comme déviants (`docs/protocol.md` §7), pour le
 * bandeau de désync : « vous » pour soi-même, le nom d'affichage pour les
 * autres (repli sur l'id si la liste de joueurs n'a pas suivi). Vide sans
 * majorité jamais connue (`outliers` toujours vide à deux joueurs, ou avant
 * trois hashes) : dans ce cas on ne sait pas dire qui diverge.
 */
function outlierNames(net: LockstepState): string {
  if (net.outliers.length === 0) return "on ne sait pas qui";
  return net.outliers
    .map((id) => (id === net.playerId ? "vous" : (net.players.find((p) => p.id === id)?.name ?? `#${id}`)))
    .join(", ");
}

/** Priorité suivante (`dir` 1) ou précédente (`dir` -1) : 1→2→3→4→0→1. */
function nextPriority(p: number, dir: 1 | -1): number {
  if (dir === 1) return p === 0 ? 1 : p === 4 ? 0 : p + 1;
  return p === 1 ? 0 : p === 0 ? 4 : p - 1;
}

const BUILD_TOOL_KIND: Partial<Record<Tool, number>> = {
  wall: BUILD_KIND.Wall,
  door: BUILD_KIND.Door,
  floor: BUILD_KIND.Floor,
  bed: BUILD_KIND.Bed,
  campfire: BUILD_KIND.Campfire,
  craftingSpot: BUILD_KIND.CraftingSpot,
  researchBench: BUILD_KIND.ResearchBench,
  forge: BUILD_KIND.Forge,
  grave: BUILD_KIND.Grave,
  spikeTrap: BUILD_KIND.SpikeTrap,
};
const WOOD_ONLY: ReadonlySet<Tool> = new Set<Tool>(["bed", "campfire", "craftingSpot", "researchBench", "spikeTrap"]);
/** Tombes et forge n'existent qu'en pierre (contrat sim) : jamais le matériau courant du joueur. */
const STONE_ONLY: ReadonlySet<Tool> = new Set<Tool>(["grave", "forge"]);

/** Une ligne de blessure du panneau Santé, depuis `pawn_injuries` (voir `pawnInjuries`). */
interface InjuryInfo {
  part: number;
  severity: number;
  bleeding: number;
  tended: boolean;
}

/** Une ligne de compétence du panneau Compétences, vide pour un pillard. */
interface SkillInfo {
  work: number;
  level: number;
  xp: number;
  xpToNext: number;
}

interface PawnInfo {
  id: number;
  name: string;
  tile: TilePos;
  hunger: number;
  rest: number;
  mood: number;
  moodLabel: string;
  breaking: boolean;
  hp: number;
  hostile: boolean;
  job: string;
  carrying: string | null;
  /** Drapeau `PAWN_FLAGS.DOWNED` : à terre, hors combat. */
  downed: boolean;
  /** Pourcentage 0-100, dérivé de `health::BLOOD_MAX`. */
  blood: number;
  /** Pourcentage 0-100, déjà tel quel côté sim. */
  consciousness: number;
  /** Rafraîchi à part par `rpc("pawnInjuries", id)`, au plus 4 fois par seconde. */
  injuries: InjuryInfo[];
  /** Vide pour un pillard : le tampon `skills` ne les concerne pas. */
  skills: SkillInfo[];
  /**
   * Heures de maladie restantes (`sim-wasm::pawn_sick`, converties par
   * `sickHoursRemaining`), 0 si le colon va bien. Rafraîchie à part par
   * `rpc("pawnSick", id)`, même rythme que les blessures.
   */
  sickHours: number;
  /** Genre d'arme équipée (`sim::ItemKind`), -1 à mains nues. Lu dans `frame.weapons`. */
  weapon: number;
  /** Genre d'habit porté (`sim::ItemKind` 14 tunique, 15 manteau), -1 le dos nu. Lu dans `frame.apparel`. */
  apparel: number;
  /** Traits de caractère (`sim::Trait`, 0 à 11), 0 à 2 valeurs. Lus dans `frame.traits`. */
  traits: number[];
  /** Niveaux de combat, rafraîchis à part par `rpc("pawnCombatSkills", id)`, même rythme que les blessures. */
  meleeLevel: number;
  meleeXp: number;
  rangedLevel: number;
  rangedXp: number;
  /** Température ressentie, en dixièmes de degré, rafraîchie par `rpc("pawnComfort", id)` au même rythme. */
  comfort: number | null;
  /**
   * Vrai pour une bête **sauvage** (`pawn::Faction::Animal`, lue dans
   * `frame.animals`) : le panneau se réduit à PV/sang/chasse/apprivoisement.
   * Faux pour une bête de la colonie (voir `livestock`).
   */
  animal: boolean;
  /** Espèce (`sim::animals::Species`), -1 si ni `animal` ni `livestock`. */
  species: number;
  /** Marquée gibier (bit `ANIMAL_FLAG.Hunted`), sans effet si `animal` est faux. */
  hunted: boolean;
  /** Marquée pour apprivoisement (bit `ANIMAL_FLAG.TameMarked`), sans effet si `animal` est faux. */
  tameMarked: boolean;
  /**
   * Vrai pour une bête **de la colonie** (faction 0 avec espèce ≥ 0,
   * `sim::livestock::Pawn::is_livestock`) : panneau dédié, bouton Abattre
   * seulement.
   */
  livestock: boolean;
  /** Marquée pour l'abattoir (bit `ANIMAL_FLAG.SlaughterMarked`), sans effet si `livestock` est faux. */
  slaughterMarked: boolean;
  /** Vrai pour le marchand de passage (`pawn::Faction::Trader`) : « Marchand » dans le panneau, bouton Troc. */
  trader: boolean;
  /**
   * Avis sur les camarades (`sim::social::Opinion`), triés par avis
   * décroissant. Rafraîchi à part par `rpc("pawnOpinions", id)`, une fois par
   * seconde (pas au rythme des autres accesseurs ponctuels : un avis ne bouge
   * qu'à la fin d'un bavardage, pas en continu). Vide pour un pillard, un
   * marchand ou une bête.
   */
  relations: Opinion[];
}

interface Stats {
  tick: number;
  day: number;
  hour: string;
  hash: string;
  tps: number;
  fps: number;
  /** Tirages du dernier rendu (`Renderer.drawCalls`), pour le menu Options → Graphismes. */
  drawCalls: number;
  speed: number;
  paused: boolean;
  weather: number;
  /** Saison courante, suivant `sim::climate::Season` (0 printemps … 3 hiver). */
  season: number;
  /**
   * Biome de la carte (`sim::Biome`, mêmes valeurs que `@rimlike/world`) :
   * hérité de la case du globe à la fondation, constant ensuite. Nommé par
   * `BIOME_NAMES` dans la ligne du calendrier.
   */
  biome: number;
  /** Jour de l'année courant, dans `0..yearDays`. */
  dayOfYear: number;
  /** Jours d'une année de jeu (quatre saisons), constant. */
  yearDays: number;
  /** Température extérieure, en dixièmes de degré (`frame.temperature`). */
  temperature: number | null;
  temperatureNotice: string;
  stored: number[];
  shelterPlans: boolean;
  hasCrops: boolean;
  workSkills: Int32Array;
  blueprints: number;
  colonists: number;
  hostiles: number;
  /** Bêtes vivantes (`frame.animals`), ni colons ni ennemis (HUD : « N bêtes »). */
  beasts: number;
  selected: PawnInfo | null;
  /**
   * Sélection courante, ordonnée (voir `selection.ts`) : `selected` ci-dessus
   * en est le premier id (ou l'unique). Surligne toutes les pastilles
   * concernées dans `ColonistBar`, et pilote le panneau « N colons
   * sélectionnés » quand elle en compte plusieurs.
   */
  selection: number[];
  /** Fiche de l'élément inspecté hors pawn (objet, plante, construction, zone, sol), voir `inspect.ts`. */
  inspect: InspectView | null;
  meeting: { x: number; y: number; here: boolean; placed: boolean; present: string[] } | null;
  /** Fiche d'inspection dont des lectures manquent encore : sa hauteur va changer. */
  inspecting: boolean;
  /** Copie du tampon des priorités : `[id, p0..p5]` par colon. */
  priorities: number[];
  /** Nom de chaque pawn vivant, par id (voir `FrameMessage.names`). */
  names: Record<number, string>;
  /** Les colons de la colonie, de quoi composer une caravane. */
  colonistList: CaravanColonist[];
  /** Manifestes de caravane en attente d'expédition (`Sim::departures`). */
  departures: number;
  /** Retard du lockstep, en ticks. Toujours 0 en solo. */
  lag: number;
  /** Objectifs de fabrication courants, indexés par `ItemKind` (`frame.craftTargets`). */
  craftTargets: number[];
  /** Un `Feature::CraftingSpot` existe sur la carte (compté dans `features`). */
  hasCraftingSpot: boolean;
  /**
   * Un `Feature::ResearchBench` existe sur la carte, compté dans `features`
   * au changement de `map_version` seulement (voir `craftingSpotCount`, même
   * schéma). Sans lui, aucun colon ne peut faire avancer une recherche.
   */
  hasResearchBench: boolean;
  /**
   * Un `Feature::Forge` existe sur la carte, compté dans `features` au
   * changement de `map_version`, même schéma que `hasCraftingSpot` et
   * `hasResearchBench`. Sans elle, aucun colon ne peut fondre de lingot.
   */
  hasForge: boolean;
  /** Une pastille par colon de la colonie, pour `ColonistBar` (voir §2 de la mission). */
  colonistBadges: ColonistBadge[];
  /** Ticks d'un jour de jeu (`frame.ticksPerDay`), pour l'horodatage du Journal. */
  ticksPerDay: number;
  clockOffsetTicks: number;
  /** Dose de menace courante, suivant `render/terrain.ts::DIFFICULTY` (`frame.difficulty`). */
  difficulty: number;
  /** Richesse de la colonie (`frame.wealth`), affichée dans le HUD stock. */
  wealth: number;
  /** Posture et préavis calculés dans le sim. */
  story: string[];
  deferredPaving: string[];
  aidStatus: number[];
  contract: string[];
  storyNotes: Record<string, string[]>;
  reunion: number[];
  stars: number[];
  lesson: number[];
  harvestMeal: number[];
  missedMeal: number[];
  frost: number[];
  beacon: number[];
  traveler: Uint32Array;
  witnesses: string[];
  raidStatus: number[];
  hasCarcass: boolean;
  spotPlan: ReturnType<typeof craftingPlan>;
  foodShortage: number[];
  /** Id du marchand présent (`frame.traderPresent`), −1 s'il n'y en a pas. */
  traderPresent: number;
  /** Ticks avant que le marchand ne reprenne la route (`frame.traderLeavesIn`), 0 si absent. */
  traderLeavesIn: number;
  /** Étal du marchand, à plat : `[genre, quantité, prix de vente] × n` (`frame.traderOffers`). */
  traderOffers: number[];
  /** Prix unitaire d'achat par genre, indexé par `ItemKind` (`frame.buyPrices`). */
  buyPrices: number[];
  /**
   * Fraîcheur la plus basse par genre, en ‰ restant, indexée par `ItemKind`
   * (`frame.foodFreshness`) : −1 si aucune pile de ce genre, ou genre non
   * périssable. Pilote la pastille de fraîcheur du HUD stock.
   */
  foodFreshness: number[];
  /**
   * Copie de `frame.researchState` (`sim-wasm::research_state`), 19 entiers :
   * `[courante, (avancement, coût, acquise) × 6]`, décodée par
   * `research.ts::decodeResearch` là où elle sert (HUD, `ResearchPanel`).
   */
  researchState: number[];
  /**
   * Cases en feu (`frame.fireCount`, lui-même `sim-wasm::fire_count`), à zéro
   * s'il n'y a aucun incendie : pilote la ligne rouge « Feu : N case(s) » du
   * HUD. La couche elle-même (les flammes) est portée au Renderer par
   * `SimBridge.onFire`, pas par cet état.
   */
  fireCount: number;
  /**
   * Bêtes de la colonie vivantes (`frame.livestockCount`), tous genres
   * confondus : pilote la ligne « Bétail : N » du HUD, affichée seulement
   * au-dessus de zéro.
   */
  livestockCount: number;
  /**
   * Réputation de la colonie auprès des trois factions PNJ, dans l'ordre des
   * ids (`frame.goodwill`, −100..=100) : voir `FactionsPanel` et
   * `apps/client/src/factions.ts`.
   */
  goodwill: number[];
  /** Tribu du dernier raid (`frame.lastRaidFaction`), −1 si aucune. */
  lastRaidFaction: number;
}

const INITIAL: Stats = {
  tick: 0,
  day: 1,
  hour: "00:00",
  hash: "",
  tps: 0,
  fps: 0,
  drawCalls: 0,
  speed: 1,
  paused: false,
  weather: 0,
  season: 0,
  // Valeur d'attente, remplacée par le biome du premier frame du sim.
  biome: DEFAULT_BIOME,
  dayOfYear: 0,
  yearDays: 60,
  temperature: null,
  temperatureNotice: "",
  shelterPlans: false,
  hasCrops: false,
  workSkills: new Int32Array(),
  stored: new Array(ITEM_NAMES.length).fill(0),
  blueprints: 0,
  colonists: 0,
  hostiles: 0,
  beasts: 0,
  selected: null,
  selection: [],
  inspect: null,
  meeting: null,
  inspecting: false,
  priorities: [],
  names: {},
  colonistList: [],
  departures: 0,
  lag: 0,
  craftTargets: new Array(ITEM_NAMES.length).fill(0),
  hasCraftingSpot: false,
  hasResearchBench: false,
  hasForge: false,
  colonistBadges: [],
  ticksPerDay: TICKS_PER_DAY,
  clockOffsetTicks: 0,
  difficulty: DIFFICULTY.Normal,
  wealth: 0,
  story: [], deferredPaving: [],
  aidStatus: [],
  contract: [],
  storyNotes: {},
  reunion: [],
  stars: [],
  lesson: [],
  harvestMeal: [],
  missedMeal: [],
  frost: [],
  beacon: [],
  traveler: new Uint32Array(),
  witnesses: [],
  raidStatus: [0, 0, 0, 0, 0, 0xffffffff],
  hasCarcass: false,
  spotPlan: null,
  foodShortage: [],
  traderPresent: -1,
  traderLeavesIn: 0,
  traderOffers: [],
  buyPrices: new Array(ITEM_NAMES.length).fill(0),
  foodFreshness: new Array(ITEM_NAMES.length).fill(-1),
  // 255 = aucune recherche en cours, six technologies à 0/0/non acquise.
  researchState: [255, ...new Array(TECHS.length * 3).fill(0)],
  fireCount: 0,
  livestockCount: 0,
  // Réputation de départ (`sim::factions::START_GOODWILL`) : les deux tribus
  // se méfient, la Guilde a entendu parler de la colonie en bien.
  goodwill: [-20, -20, 10],
  lastRaidFaction: -1,
};

interface Actions {
  togglePause(): void;
  changeSpeed(value: number, keepPause?: boolean): void;
  save(): void;
  load(): void;
  triggerRaid(): void;
  setPriority(pawn: number, work: number, priority: number): void;
  currentPriority(pawn: number, work: number): number | null;
  /**
   * Sélectionne un colon, comme un clic sur son pawn dans la scène
   * (`ColonistBar`). `additive` (Maj + clic) l'ajoute à la sélection en cours
   * ou l'en retire, au lieu de la remplacer.
   */
  selectPawn(id: number, additive?: boolean): void;
  clearSelection(): void;
  inspectCrops(): void;
  /** Centre la caméra sur un colon, sans changer le zoom (`ColonistBar`, double clic). */
  focusPawn(id: number): void;
  /** Observe un pillard : petit écran, il est cadré hors de l'interface une fois celle-ci redessinée. */
  watchRaider(id: number): void;
  focusTile(x: number, y: number): void;
  /**
   * Cible d'un événement du sim (`eventFocus.ts`), recalculée sur l'état
   * courant à chaque appel : jamais mémorisée, pour qu'un pawn mort depuis
   * redevienne `null` même longtemps après (mission « clic sur un événement »).
   */
  resolveEventTarget(kind: number, arg: number): EventTarget;
  /**
   * Recentre la caméra sur la cible d'un événement et sélectionne le pawn
   * visé, le cas échéant ; silencieux sans cible (`resolveEventTarget` a
   * renvoyé `null`). Résout la cible à l'instant de l'appel : sert le clic
   * sur une ligne du Journal (`kind`/`arg` toujours disponibles, la cible n'y
   * est jamais figée).
   */
  focusEvent(kind: number, arg: number): void;
  /**
   * Comme `focusEvent`, mais à partir d'une cible déjà résolue : sert le clic
   * sur un toast, dont `target` est figé à la réception (comme `text`) —
   * seule la position d'un pawn est encore relue ici, courante.
   */
  activateTarget(target: EventTarget): void;
}

/**
 * Cible figée à la réception, comme `text` (`JournalPanel.tsx`) : un toast
 * vit quelques secondes, la fraîcheur n'y est pas un enjeu comme pour le
 * Journal. `null` pour les toasts hors sim (réseau, monde) et les genres
 * sans lieu. Doublons et repli : `toastQueue.ts`.
 */
type Toast = QueuedToast<EventTarget>;

/**
 * Mode de jeu choisi à l'accueil. Rien ne démarre avant ce choix. La
 * difficulté et le biome solo sont choisis avant de créer la session, donc
 * ils y voyagent plutôt que d'être relus d'un état qui pourrait changer entre
 * le clic et l'effet qui démarre le Worker (voir `HomeScreen`).
 */
type Session =
  | { mode: "solo"; seed: number; difficulty: number; biome: SoloBiome; dayScale: SoloDayScale; rescue?: Rescue }
  | { mode: "multi"; server: string; room: string; name: string };

/**
 * Session « monde partagé » : elle survit à l'entrée dans une colonie. Tant
 * qu'elle existe, le globe reste chargé et la connexion monde ouverte, ce qui
 * rend le retour à l'écran Monde immédiat.
 */
interface WorldSession {
  server: string;
  name: string;
}

interface JoinForm {
  server: string;
  room: string;
  name: string;
}

/**
 * Paramètres de connexion lus dans l'URL (`?server=…&room=…&name=…`).
 * `room` suffit à déclencher la connexion directe : pratique pour ouvrir deux
 * onglets sur la même salle.
 */
function joinFromUrl(): JoinForm | null {
  const params = new URLSearchParams(window.location.search);
  const room = params.get("room");
  if (room === null || room === "") return null;
  return {
    server: params.get("server") ?? DEFAULT_SERVER,
    room,
    name: params.get("name") ?? "joueur",
  };
}

/**
 * Entrée directe dans le monde partagé (`?server=…&name=…&world=1`). Prioritaire
 * sur `room` : on choisit sa case sur le globe plutôt que de nommer une salle.
 */
function worldFromUrl(): WorldSession | null {
  const params = new URLSearchParams(window.location.search);
  const world = params.get("world");
  if (world === null || world === "" || world === "0") return null;
  return { server: params.get("server") ?? DEFAULT_SERVER, name: params.get("name") ?? "joueur" };
}

/** Où en est le chargement du globe, avant que l'écran Monde n'existe. */
type GlobeLoad =
  | { kind: "loading"; progress: WorldProgress | null }
  | { kind: "ready" }
  | { kind: "failed"; message: string };

function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function App() {
  /**
   * Conteneur de la scène de colonie. Il ne contient pas de canevas à lui : le
   * seul canevas WebGL de l'onglet vient de `render/gl.ts` et s'y installe tant
   * que la colonie est à l'écran (voir l'effet « canevas partagé » plus bas).
   * C'est aussi lui qui reçoit les entrées souris, et non le canevas, pour que
   * l'écran Monde ne les voie jamais pendant qu'on joue.
   */
  const supplyRef = useRef<HTMLDivElement>(null);
  const sceneHostRef = useRef<HTMLDivElement>(null);
  const toolRef = useRef<Tool>("select");
  const materialRef = useRef<number>(0);
  const rendererRef = useRef<Renderer | null>(null);
  const compassRef = useRef<SVGSVGElement>(null);
  /** Contexte WebGL partagé de la partie en cours (`render/gl.ts`), pour le menu Options → Graphismes (`setPixelRatio`). */
  const glRef = useRef<SharedGl | null>(null);
  const actionsRef = useRef<Actions | null>(null);
  const bridgeRef = useRef<SimBridge | null>(null);
  const minimapRef = useRef<MinimapHandle | null>(null);
  /**
   * Dernier message `map` reçu (voir `onMap` dans l'effet de la partie), pour
   * repeindre le fond de la mini-carte dès qu'elle apparaît même si `onMap`
   * a déjà eu lieu avant son montage (en multi, la carte arrive au démarrage
   * de l'hôte, avant que `running` ne fasse apparaître la mini-carte pour un
   * rejoignant). Voir l'effet juste avant le `return` de ce composant.
   */
  const lastMapRef = useRef<{ width: number; height: number; tiles: Uint8Array; features: Uint8Array } | null>(null);
  /**
   * Journal des événements depuis le début de la session : alimenté par la
   * même boucle que les toasts (`notifyEvents`, dans l'effet de la partie),
   * jamais un second lecteur de `sim.events()`. Lu directement en rendu (donc
   * pas de `useState` qui dériverait), rafraîchi visuellement au rythme du
   * HUD (`setStats` force un rendu toutes les 500 ms).
   */
  const eventLogRef = useRef<JournalEntry[]>([]);
  const [tool, setToolState] = useState<Tool>("select");
  const [material, setMaterialState] = useState<number>(0);
  const [stats, setStats] = useState<Stats>(INITIAL);
  const [aidRevision, setAidRevision] = useState(0);
  const [overview, setOverview] = useState<ReturnType<SimHandle["aidOverview"]>>();
  const pickCamp = useRef<((tile: { x: number; y: number } | null) => void) | null>(null);
  const [contractId, showContract] = useState<string>();
  const inContracts = !!stats.contract.length && contractId === stats.contract[0];
  const [returnId, showReturn] = useState<string>();
  const deferred = stats.deferredPaving;
  const returning = !inContracts && !!deferred.length && returnId === deferred[0];
  const returningRef = useRef(false);
  returningRef.current = returning;
  const compact = useCompact(), low = useLow(), tall = useTall();
  const touch = useTouch();
  const [guideFolded, foldGuide] = useState(false);
  /** Feuillet demandé par le joueur, ou la carte seule après « Voir » sur petit écran. */
  const [asked, ask] = useState<SheetId | "map">();
  /** Un doigt est posé sur la carte : aucun nouveau feuillet ne s'ouvre sous lui. */
  const [tracing, setTracing] = useState(false);
  /** Petit écran : le joueur a rouvert la page du voyageur, un récit en cours attend dans son étiquette. */
  const recalled = compact && asked === "traveler" && stats.traveler.length > 0 && !inContracts && !returning;
  const page = inContracts ? stats.contract : returning ? deferred : recalled ? [] : stats.story;
  const paving = returning ? deferred : stats.story;
  const [travelerVisit, openTraveler] = useState(0);
  const [foldedStory, foldStory] = useState("");
  const storyKey = page.length ? page[1] + page[0] : "visite " + travelerVisit;
  const [butcherOpen, setButcherOpen] = useState(false);
  const [cut, setCut] = useState<number[]>([]);
  const [reliefOpen, setReliefOpen] = useState(false);
  const [offer, setOffer] = useState<number[]>([]);
  // Un seul panneau ouvert ; la référence garde les raccourcis à jour dans la boucle de jeu.
  const [activePanel, setActivePanel] = useState<PanelId | null>(null);
  const pageVisible = activePanel === null && !stats.inspect && !stats.selection.length;
  const panelRef = useRef<PanelId | null>(null);
  const showHelpRef = useRef(false);
  const leftButton = useRef<HTMLElement | null>(null);
  type PanelToggle = boolean | ((open: boolean) => boolean);
  const setPanel = (id: PanelId, value: PanelToggle) => {
    const next = nextPanel(panelRef.current, id, value);
    if (dropPointerFocus()) leftButton.current = null;
    else if (next && !panelRef.current) leftButton.current = keyboardButton();
    panelRef.current = next;
    showHelpRef.current = next === "help";
    setActivePanel(next);
  };
  const closePanel = () => { if (panelRef.current) setPanel(panelRef.current, false); };
  // Bouton caché par le panneau : il reprend le clavier, sauf si le joueur l'a déjà ailleurs.
  useLayoutEffect(() => {
    if (activePanel) return;
    if (document.activeElement === document.body) leftButton.current?.focus({ preventScroll: true });
    leftButton.current = null;
  }, [activePanel]);
  const showWork = activePanel === "work";
  const setShowWork = (value: PanelToggle) => setPanel("work", value);
  const showCraft = activePanel === "craft";
  const setShowCraft = (value: PanelToggle) => setPanel("craft", value);
  const showResearch = activePanel === "research";
  const setShowResearch = (value: PanelToggle) => setPanel("research", value);
  const showTrade = activePanel === "trade";
  const setShowTrade = (value: PanelToggle) => setPanel("trade", value);
  const showFactions = activePanel === "factions";
  const setShowFactions = (value: PanelToggle) => setPanel("factions", value);
  const showJournal = activePanel === "journal";
  const setShowJournal = (value: PanelToggle) => setPanel("journal", value);
  const showOptions = activePanel === "options";
  const setShowOptions = (value: PanelToggle) => setPanel("options", value);
  const showHelp = activePanel === "help";
  const setShowHelp = (value: PanelToggle) => setPanel("help", value);
  const [siteNotice, setSiteNotice] = useState<{ text: string; result: SiteResult }>();
  const siteTagRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Petit écran : la rangée a pu défiler de côté. Une seule fois par retour, le joueur garde ensuite la main.
    siteTagRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (!siteNotice || siteNotice.result === "pending") return;
    const timeout = window.setTimeout(() => setSiteNotice(undefined), 5000);
    return () => window.clearTimeout(timeout);
  }, [siteNotice]);
  const [risks, setRisks] = useState<Uint32Array>(() => new Uint32Array([0]));
  const latestRisks = useRef(risks);
  const albumFrame = useRef<Pick<FrameMessage, "reunion" | "stars" | "lesson" | "harvestMeal" | "storyNotes" | "events" | "ticksPerDay" | "tick" | "timeOfDay"> | null>(null);
  const [album, setAlbum] = useState<Keepsake[] | null>(null);
  // Choix partis, par page et phase. La ref tranche entre deux appuis avant le rendu suivant.
  const sentRef = useRef<Record<string, SentChoice>>({});
  const [sentChoices, showSent] = useState(sentRef.current);
  const aidOrders = useRef(0);
  /** Palier de l'avis « Ordre non confirmé » dans la fiche ouverte (`AidUnconfirmed`). */
  const [tight, setTight] = useState({ key: "", level: 0 });
  const albumTick = useRef(0);
  const localPins = useRef<Keepsake[]>([]);
  const [albumWarning, warnAlbum] = useState("");
  const [journalFilter, setJournalFilter] = useState<JournalFilter>("all");
  const [sound, setSound] = useState(loadSound);
  const soundRef = useRef(sound);
  const audio = useRef<Soundscape | null>(null);
  const updateSound = (next: SoundSettings) => {
    soundRef.current = next;
    setSound(next);
    saveSound(next);
    audio.current?.configure(next);
  };

  // Écouter dès l'accueil pour profiter du geste qui ouvre la partie.
  useEffect(() => {
    const configure = () => audio.current?.configure(soundRef.current);
    const unlock = () => {
      if (document.hidden || typeof AudioContext === "undefined") return;
      if (!audio.current) {
        try {
          audio.current = new Soundscape(new AudioContext());
          configure();
        } catch {
          return; // La partie reste jouable sans périphérique sonore.
        }
      }
      audio.current.resume();
    };
    window.addEventListener("click", unlock, true);
    window.addEventListener("keydown", unlock, true);
    document.addEventListener("visibilitychange", configure);
    return () => {
      window.removeEventListener("click", unlock, true);
      window.removeEventListener("keydown", unlock, true);
      document.removeEventListener("visibilitychange", configure);
      audio.current?.close();
      audio.current = null;
    };
  }, []);

  /**
   * Réglages graphiques (menu Options → Graphismes, §settings.ts) : relus au
   * premier rendu, sauvés à chaque changement. `pixelRatio` et `propDensity`
   * s'appliquent à la volée (`gl.ts::setPixelRatio`,
   * `Renderer.setPropDensity`) ; `shadows` ne s'applique qu'au prochain
   * chargement (`gl.ts` lit `loadGraphics().shadows` avant de créer le
   * renderer), le panneau le rappelle.
   */
  const [graphics, setGraphicsState] = useState<GraphicsSettings>(() => loadGraphics());
  const updateGraphics = (patch: Partial<GraphicsSettings>) => {
    const next: GraphicsSettings = { ...graphics, ...patch };
    setGraphicsState(next);
    saveGraphics(next);
    if (patch.pixelRatio !== undefined) {
      glRef.current?.setPixelRatio(effectivePixelRatio(next.pixelRatio, window.devicePixelRatio));
    }
    if (patch.propDensity !== undefined) {
      rendererRef.current?.setPropDensity(next.propDensity);
    }
  };
  const [storySpeed, setStorySpeed] = useState(loadStorySpeed);
  const [slowdown, setSlowdown] = useState<FrameMessage["slowdown"]>();
  /**
   * Réglages de la pause automatique (menu Options → Pause automatique,
   * §autoPause.ts) : relus au premier rendu, sauvés à chaque changement.
   * `autoPauseRef` les rend lisibles depuis `notifyEvents`, dans l'effet
   * persistant de la partie — comme `panelRef` et `toolRef` pour le même
   * besoin (un état React ne se relit pas depuis une fermeture créée avant
   * lui sans passer par une ref à jour).
   */
  const [autoPause, setAutoPauseState] = useState<AutoPauseSettings>(() => loadAutoPause());
  const autoPauseRef = useRef<AutoPauseSettings>(autoPause);
  const updateAutoPause = (next: AutoPauseSettings) => {
    autoPauseRef.current = next;
    setAutoPauseState(next);
    saveAutoPause(next);
  };
  /**
   * Armé par le bouton « Mettre le feu (débogage) » (dev uniquement) : le
   * prochain clic gauche sur la carte émet `encodeIgnite`, puis se désarme
   * (un clic droit l'annule aussi). Pas de raccourci clavier. `igniteArmedRef`
   * le rend lisible depuis le gestionnaire de `pointerup`, comme `toolRef` et
   * `panelRef` pour le même besoin.
   */
  const [igniteArmed, setIgniteArmedState] = useState(false);
  const igniteArmedRef = useRef(false);
  const setIgniteArmed = (v: boolean) => {
    igniteArmedRef.current = v;
    setIgniteArmedState(v);
  };
  const [firstStepsVisible, setFirstStepsVisible] = useState(() => loadFirstSteps() === null);
  const firstStepsActiveRef = useRef(firstStepsVisible);
  const [firstStepsCompleted, setFirstStepsCompleted] = useState<readonly FirstStepId[]>([]);
  const firstStepsCompletedRef = useRef<readonly FirstStepId[]>([]);
  const refreshFirstStepsRef = useRef<(() => void) | null>(null);
  const hideFirstSteps = () => {
    firstStepsActiveRef.current = false;
    setFirstStepsVisible(false);
    saveFirstSteps(firstStepsCompletedRef.current.length === FIRST_STEPS.length ? "terminé" : "masqué");
  };
  const reviewFirstSteps = () => {
    saveFirstSteps(null);
    firstStepsActiveRef.current = true;
    firstStepsCompletedRef.current = [];
    setFirstStepsCompleted([]);
    setFirstStepsVisible(true);
    closePanel();
    // Relire aussi en pause, sans attendre un nouveau tick du Worker.
    refreshFirstStepsRef.current?.();
  };
  const [notice, setNotice] = useState<string | null>(null);
  /** Mode d'affichage des températures (touche I, bouton « Chaleur »). */
  const [heatMode, setHeatMode] = useState(false);
  /**
   * Vrai entre le clic sur « Resynchroniser » (ou une réparation automatique
   * déjà en cours) et la confirmation qui nous concerne : affiche
   * « resynchronisation… » à la place du bouton, remis à faux dès qu'on n'est
   * plus déviant ou que la demande est refusée (`docs/protocol.md` §7).
   */
  const [resyncPending, setResyncPending] = useState(false);
  const [toasts, setToasts] = useState<readonly Toast[]>([]);
  /** Ajoute (ou fusionne) une notification et programme son retrait ; rend le minuteur. */
  const postToast = (id: number, text: string, target: EventTarget): number => {
    setToasts((prev) => addToast(prev, { id, text, target }, performance.now(), TOAST_MS));
    return window.setTimeout(() => setToasts((prev) => pruneToasts(prev, performance.now())), TOAST_MS + 50);
  };
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<JoinForm>(() => joinFromUrl() ?? { server: DEFAULT_SERVER, room: "demo", name: "joueur" });
  const [worldSession, setWorldSession] = useState<WorldSession | null>(() => worldFromUrl());
  const [session, setSession] = useState<Session | null>(() => {
    if (worldFromUrl() !== null) return null;
    const url = joinFromUrl();
    return url === null ? null : { mode: "multi", ...url };
  });
  const [net, setNet] = useState<LockstepState | null>(null);
  /** Serveur, salle et nom : un avertissement ne suit pas le joueur dans une autre salle. */
  const seat = session?.mode === "multi" ? JSON.stringify([session.server, session.room, session.name]) : "";
  /** Ordres laissés sans réponse par une coupure, dans cet onglet seulement. */
  const [doubts, setDoubts] = useState<Readonly<Record<string, OrderDoubt>>>({});
  /** Dernière écriture locale refusée, jusqu'à la suivante qui réussit ou l'accord du joueur. */
  const [storageFailure, setStorageFailure] = useState<{ title: string; text: string }>();
  const [seed, setSeed] = useState<number>(newSeed);
  const [shownSeed, showSeed] = useState<number | null>(null);
  /** Dose de menace choisie à l'accueil, pour la prochaine partie solo. */
  const [homeDifficulty, setHomeDifficulty] = useState<number>(DIFFICULTY.Normal);
  const [homeBiome, setHomeBiome] = useState(loadSoloBiome);
  /** Échelle du jour de la prochaine partie solo, mémorisée comme le biome. */
  const [homeDayScale, setHomeDayScale] = useState(loadSoloDayScale);
  /** Dose de menace choisie par l'hôte dans le lobby, pour la prochaine partie multi. */
  const [multiDifficulty, setMultiDifficulty] = useState<number>(DIFFICULTY.Normal);
  // --- Salles ouvertes : sondage de `GET /rooms`, tant que l'accueil est affiché ---
  const [rooms, setRooms] = useState<readonly RoomInfo[]>([]);
  const [roomsTruncated, setRoomsTruncated] = useState(false);
  /** Échelle du jour annoncée par `GET /rooms` : sert à dater les salles listées. */
  const [roomsDayScale, setRoomsDayScale] = useState(DEFAULT_DAY_SCALE);
  /** Message d'erreur bref (serveur injoignable), jamais un toast répété à chaque sondage. */
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [roomFilter, setRoomFilter] = useState("");
  const [roomsLobbyOnly, setRoomsLobbyOnly] = useState(false);
  /** Adresse serveur effective pour le sondage, mise à jour 500 ms après la dernière frappe. */
  const [roomsServer, setRoomsServer] = useState(form.server);
  /**
   * Case présélectionnée en entrant dans l'écran Monde depuis « Salles
   * ouvertes » (bouton Rejoindre d'une salle « case »). Remise à `null` en
   * quittant le monde ou en repartant du bouton « Monde partagé » ordinaire.
   */
  const [initialWorldTile, setInitialWorldTile] = useState<number | null>(null);
  // --- Monde partagé : le globe et la connexion vivent en dehors de la partie ---
  const worldRef = useRef<WorldClient | null>(null);
  const [globe, setGlobe] = useState<World | null>(null);
  const [globeLoad, setGlobeLoad] = useState<GlobeLoad>({ kind: "loading", progress: null });
  const [worldNet, setWorldNet] = useState<WorldClientState | null>(null);
  /** Graine imposée par la case, reçue avec `settled`. `null` hors monde. */
  const [imposedSeed, setImposedSeed] = useState<number | null>(null);
  /** Identifiants des toasts du monde, hors de portée de ceux du sim et du réseau. */
  const worldToastId = useRef(-1_000_000);
  // --- Caravanes : le panneau, la destination, et l'expéditeur ---
  const caravanOpen = activePanel === "caravan";
  const setCaravanOpen = (value: PanelToggle) => setPanel("caravan", value);
  /** Vrai pendant qu'on choisit la case d'arrivée sur le globe. */
  const [caravanPicking, setCaravanPicking] = useState(false);
  const [caravanTo, setCaravanTo] = useState<number | null>(null);
  /** Manifestes sortis du sim sans destination connue (voir `CaravanDispatcher`). */
  const [caravanWaiting, setCaravanWaiting] = useState(0);
  const dispatcherRef = useRef<CaravanDispatcher | null>(null);
  /**
   * Case et rôle de la salle en cours, lus par la connexion monde — qui vit
   * dans un autre effet et ne doit pas se rouvrir à chaque changement d'hôte.
   */
  const roomTileRef = useRef<number | null>(null);
  const isHostRef = useRef(false);

  const [comparison, compare] = useState<import("@rimlike/world").Passage | null>(null);
  const [foldedMeal, foldMeal] = useState(-1);
  const basket = stats.harvestMeal;
  const [foldedBasket, foldBasket] = useState(-1);
  const basketKey = basket[0] + (basket[10] ? 10 : 0);
  useEffect(() => { if (!basket.length) foldBasket(-1); }, [basket.length]);
  const meal = stats.missedMeal;
  const mealOpen = meal.length > 0 && foldedMeal !== meal[7];
  const [hiddenNight, hideNight] = useState("");
  const nightKey = [stats.frost[0], stats.frost[14]].join("-");
  const nightOpen = stats.frost.length > 0 && hiddenNight !== nightKey;
  const [beaconClosed, closeBeacon] = useState(false);
  const [crossingClosed, closeCrossing] = useState(false);
  const passage = stats.beacon[6];
  /** Languette repliée par le joueur, gardée ici : une fiche ou un panneau démonte la page. */
  const beaconKey = passage ? "lise" : "balise", [foldedBeacon, foldBeacon] = useState("");
  useEffect(() => { if (!stats.beacon.length) foldBeacon(""); }, [stats.beacon.length]);
  const showBeacon = passage ? passage < 6 || !crossingClosed : stats.beacon[0] < 4 || !beaconClosed;
  const multi = session?.mode === "multi";
  /** Case du globe jouée en ce moment, `null` en solo ou en salle nommée. */
  const roomTile = session?.mode === "multi" ? tileOfRoom(session.room) : null;
  const book = worldNet?.aid;
  const ownCamp = roomTile !== null && book && worldNet.settlements.some(
    s => s.tile === roomTile && s.owner === worldNet.playerKey);
  const front = book?.fronts?.find(f => f.up.tile === roomTile || f.down.tile === roomTile);
  const fireKey = roomTile + "-" + front?.day;
  /** Le carnet d'entraide ou le feu de prairie, jamais les deux : ils ont la même place, celle des pages de gauche. */
  const [aidLeaf, setAidLeaf] = useState<string>();
  const bookOpen = aidLeaf === "book", fireOpen = !!ownCamp && !!front && aidLeaf === fireKey, aidOpen = bookOpen || fireOpen;
  /** Un panneau ou une fiche les couvrirait : ils attendent dessous, leur étiquette les ramène. */
  const widePanel = activePanel === "work" || activePanel === "trade" || activePanel === "help";
  const crowded = useCrowded(widePanel), titled = useRaidTitle(widePanel);
  const aidHidden = !pageVisible && crowded;
  const openAid = (leaf?: string) => {
    if (leaf && aidHidden) {
      closePanel();
      actionsRef.current?.clearSelection();
    }
    setAidLeaf(leaf);
  };
  const openBook = (open: boolean) => openAid(open ? "book" : undefined);
  const lesson = stats.lesson;
  const openAlbum = () => {
    // Le journal de session peut conserver des événements d’une autre sauvegarde.
    const frame = albumFrame.current;
    if (!frame) return;
    const entries = [];
    for (let i = 0; i + EVENT_STRIDE <= frame.events.length; i += EVENT_STRIDE) {
      entries.push({ seq: frame.events[i] >>> 0, tick: frame.events[i + 1] >>> 0, kind: frame.events[i + 2] });
    }
    setShowJournal(true);
    albumTick.current = frame.tick;
    setAlbum(keepsakes({
      reunion: frame.reunion, stars: frame.stars, lesson: frame.lesson, basket: frame.harvestMeal, notes: frame.storyNotes, entries,
      ticksPerDay: frame.ticksPerDay,
      clockOffsetTicks: (frame.timeOfDay - frame.tick % frame.ticksPerDay + frame.ticksPerDay) % frame.ticksPerDay,
    }));
  };
  const [foldedLesson, foldLesson] = useState(-1);
  useEffect(() => { if (!lesson.length) foldLesson(-1); }, [lesson.length]);
  const lessonKey = lesson[15] === 8 ? 8 : lesson[0];
  const [foldedStars, foldStars] = useState(-1);
  const stars = stats.stars;
  const starKey = stars.length > 18 ? 20 + Math.max(3, stars[18]) : stars[0] < 3 ? 0 : stars[0];
  useEffect(() => { if (!stars.length) foldStars(-1); }, [stars.length]);
  const [foldedReunion, foldReunion] = useState(-1);
  const reunion = stats.reunion;
  const reunionKey = reunion[0] < 3 ? 0 : reunion[0];
  useEffect(() => { if (!reunion.length) foldReunion(-1); }, [reunion.length]);
  const clear = pageVisible && !aidOpen;
  /** Grand écran : ces trois pages tiennent à côté de la fiche d'un colon. Petit écran : elles passeraient sur elle et sur l'urgence. */
  const free = compact ? clear : activePanel === null && !stats.inspect && !aidOpen;
  const sheets: Sheet[] = [
    { id: "reunion", rank: rankOf("reunion", reunion), open: reunion.length > 0 && foldedReunion !== reunionKey && clear },
    { id: "stars", rank: rankOf("stars", stars), open: stars.length > 0 && foldedStars !== starKey && clear },
    { id: "lesson", rank: rankOf("lesson", lesson), open: lesson.length > 0 && foldedLesson !== lessonKey && clear },
    { id: "meal", rank: rankOf("meal", meal), open: mealOpen && free },
    { id: "frost", rank: rankOf("frost", stats.frost), open: nightOpen && free },
    { id: "basket", rank: rankOf("basket", basket), open: basket.length > 0 && foldedBasket !== basketKey && clear },
    { id: "beacon", rank: rankOf("beacon", stats.beacon), open: stats.beacon.length > 0 && showBeacon && free },
  ];
  const storySheet: Sheet = {
    id: page.length ? "story" : "traveler", rank: page.length ? storyRank(page) : rankOf("traveler", stats.traveler),
    open: page.length + stats.traveler.length > 0 && foldedStory !== storyKey && pageVisible,
  };
  // Grand écran : le carnet garde sa colonne à droite. Petit écran : un seul feuillet ouvert.
  /** Petit écran : le retour du marchand s'ouvre seul, devant les autres choix, qui gardent leur étiquette. */
  const due = compact ? contractDue(stats.contract) : undefined;
  const before = due !== undefined && inContracts ? 0 : 3;
  const order = compact ? [...sheets.slice(0, before), storySheet, ...sheets.slice(before)] : sheets;
  const news = newsOf(sheets, stats.story[0], rankOf("traveler", stats.traveler), due);
  const seenNews = useRef(news);
  /** Une nouvelle annule la demande du joueur dès ce rendu, avant l'effet qui l'efface. */
  const wanted = news.every((n) => seenNews.current.includes(n)) ? asked : undefined;
  const nextLeaf = frontSheet(order, wanted, compact);
  /** Petit écran, outil de pose en main : la carte sert à poser, rien ne s'y ouvre sans demande. */
  const placing = compact && tool !== "select";
  const shownLeaf = useRef<SheetId>(undefined);
  const leaf = heldSheet(nextLeaf, shownLeaf.current, order, (compact && tracing) || (placing && wanted !== "map" && wanted !== nextLeaf));
  shownLeaf.current = leaf;
  /** Choix retenu, annoncé en bas avec son délai jusqu'à ce que le joueur l'ouvre ou quitte l'outil. */
  const held = compact && leaf !== nextLeaf && order.some((s) => s.id === nextLeaf && s.rank === CHOICE) ? nextLeaf : undefined;
  const storyFolded = foldedStory === storyKey || (compact && leaf !== storySheet.id);
  const storyBeside = compact || storySheet.rank === CHOICE;
  /** Petit écran : sans choix à faire, le récit attend dans une étiquette du bas, pas dans une languette de plus. Fenêtre très basse : toujours. */
  const storyTucked = compact && leaf !== storySheet.id && (low || placing || held === storySheet.id || storySheet.rank === ENDED || (leaf !== undefined && storySheet.rank !== CHOICE));
  const storyAway = !pageVisible || storyTucked;
  /** Sa languette est au-dessus d'une autre page, qui peut lui prendre sa place : une étiquette (`.row-tab`) la remplace alors. */
  const storyTab = compact && leaf !== undefined && leaf !== storySheet.id;
  const waiting = (id: SheetId) => leaf !== id && sheets.some((s) => s.id === id && s.open);
  /** Titres des feuillets dans les étiquettes du bas. */
  const labels: Record<SheetId, string> = {
    reunion: "Après le combat",
    stars: stars.length > 18 ? "◆ La pierre du matin" : "✦ Nuit des étoiles",
    lesson: lesson[0] === 4 ? "Carnet · Premier chantier" : "Premier chantier à deux",
    basket: basket[0] === 7 ? "Panier reporté" : basket[10] ? "Retour du panier" : basket[0] === 3 ? "Carnet · Premier panier" : "Premier panier",
    meal: meal[7] ? "Le troupeau" : "Repas manqué",
    frost: "La première gelée",
    beacon: passage ? "Le miroir de Lise" : "La lanterne du col",
    story: page[1],
    traveler: "Le foulard rouge",
  };
  /** Ni ouvert, ni annoncé : le feuillet garde son étiquette dans la rangée. */
  const shelved = (id: SheetId) => leaf !== id && held !== id;
  const rows = { reunion, stars, lesson, basket, meal, frost: stats.frost, beacon: stats.beacon, traveler: stats.traveler };
  const heldLeft = held === undefined ? undefined : held === "story" ? Number(page[5]) : choiceLeft(held, rows[held]);
  /** Rouvre un feuillet depuis les étiquettes du bas. */
  const bring = (id: SheetId) => {
    ask(id);
    if (id === "beacon") foldBeacon("");
    closePanel();
    actionsRef.current?.clearSelection();
    openBook(false);
  };
  /** Petit écran : replier rend la carte, sans déplier une page qui n'attend aucune décision. */
  const rest = () => {
    if (compact) ask(choiceWaits([...sheets, storySheet], leaf) ? undefined : "map");
  };
  const foldStoryPage = (folded: boolean) => {
    foldStory(folded ? storyKey : "");
    if (folded) rest();
    else ask(storySheet.id);
  };
  const bringStory = (id: SheetId) => {
    showContract(undefined);
    showReturn(undefined);
    openTraveler((n) => n + 1);
    foldStory("");
    bring(id);
  };
  const backToStory = () => { showContract(undefined); showReturn(undefined); foldStory(""); };
  useEffect(() => {
    const fresh = news.filter((n) => !seenNews.current.includes(n));
    if (fresh.length) ask(undefined);
    if (fresh.includes("contrat " + due)) {
      showReturn(undefined);
      showContract(due);
      foldStory("");
    }
    seenNews.current = news;
  }, [news.join()]);
  useEffect(() => {
    if (contractId === undefined || stats.contract.length) return;
    // Contrat clos : le feuillet rouvert pour lui rend la main aux autres.
    showContract(undefined);
    ask((id) => id === "story" ? undefined : id);
  }, [contractId, stats.contract.length]);
  // Le carnet d'entraide garde aussi les reçus des ordres traités : une autre preuve d'arrivée.
  useEffect(() => {
    const seen = [...net?.provenReceipts ?? [], ...book?.entries.flatMap((e) => [...e.campOrders ?? [], ...e.donorOrders ?? []]) ?? []];
    setDoubts((prev) => {
      const before = prev[seat];
      const after = before && proveOrders(before, seen);
      return !after || after === before ? prev : { ...prev, [seat]: after };
    });
  }, [seat, doubts, net?.provenReceipts, book]);
  const storyShown = (storyBeside || (leaf !== "reunion" && leaf !== "stars")) && !storyTucked && page.length > 0 && pageVisible && !(ownCamp && bookOpen);
  // Un message ne répète pas la page ouverte. Petit écran : ni sa languette et l'étiquette de carte.
  const toastView = visibleToasts(withoutPage(
    (compact ? pageVisible : storyShown && !storyFolded) ? withoutPage(toasts, page[1]) : toasts,
    // Le repas partagé se lit déjà dans la page du panier.
    leaf === "basket" && basket[0] === 3 ? (basket[10] ? "Repas · Panier reporté" : "Repas · Première récolte") : undefined,
  ));
  const requests = book?.entries.filter(e => (e.camp === roomTile && e.path === "offered") ||
    e.donor === roomTile && e.state === "open" &&
    e.deadline > book.hours + (performance.now() - book.received) / book.hourMs).length;
  const requested = book?.entries.some(e => e.camp === roomTile && e.serial === Number(stats.contract[0]));
  roomTileRef.current = roomTile;

  /**
   * Qui a le globe à l'écran, et qui a la colonie. Les deux écrans restent
   * montés en même temps (revenir au monde ne doit pas retélécharger le globe),
   * mais un seul des deux tient le canevas WebGL partagé : c'est ce booléen qui
   * arbitre, ici et dans la prop `visible` passée à `WorldScreen`.
   */
  const globeVisible =
    worldSession !== null && globe !== null && (session === null || caravanPicking || comparison !== null);
  const sceneVisible = session !== null && !globeVisible;

  /** Une notification de monde, hors de la plage des `seq` du sim. */
  const worldToast = (text: string) => {
    postToast(worldToastId.current--, text, null);
  };

  const setTool = (t: Tool) => {
    closePanel();
    toolRef.current = t;
    setToolState(t);
    rendererRef.current?.setLeftDragPans(t === "select");
  };
  const setMaterial = (m: number) => {
    materialRef.current = m;
    setMaterialState(m);
  };

  /**
   * Le monde partagé : télécharge le globe une fois (`GET /world`), puis ouvre
   * la connexion monde **sur le thread principal**. Le Worker, lui, n'ouvrira
   * la sienne qu'au moment d'entrer dans une salle.
   *
   * Cette connexion reste ouverte pendant la partie : c'est ce que le
   * protocole prévoit (§11.3, monde et salle cohabitent), elle continue de
   * recevoir `world_settlements` pendant qu'on joue, et le retour au globe est
   * immédiat. La fermer imposerait un `world_join` et un nouvel écran d'attente
   * à chaque aller-retour.
   */
  useEffect(() => {
    if (worldSession === null) return;
    let cancelled = false;
    let client: WorldClient | null = null;
    const timers: number[] = [];
    setGlobeLoad({ kind: "loading", progress: null });

    const toast = (text: string) => {
      timers.push(postToast(worldToastId.current--, text, null));
    };
    /**
     * Arrivées déjà injectées depuis cette connexion monde. Le serveur réémet
     * une arrivée tant qu'il n'a pas la confirmation et assume le doublon
     * (§12.5) : mieux vaut un convoi confirmé deux fois que des colons
     * débarqués deux fois. Vivent ici (pas dans l'effet de la partie) : cette
     * connexion survit aux allers-retours entre colonies.
     */
    const deliveredCaravans = new Set<string>();

    void (async () => {
      try {
        const { world } = await fetchWorld(worldSession.server, (progress) => {
          if (!cancelled) setGlobeLoad({ kind: "loading", progress });
        });
        if (cancelled) return;
        setGlobe(world);
        setGlobeLoad({ kind: "ready" });
        // Enveloppée dans `ReconnectingTransport` : la connexion monde tombe
        // et se reconnecte indépendamment de celle de la salle (`docs/protocol.md`
        // §11.3), avec le même délai exponentiel plafonné qu'elle
        // (`net/Transport.ts`). `onReconnect` rejoue `world_join` avec le même
        // jeton (`WorldClient.reconnect`) dès qu'un `Transport` neuf existe.
        const worldTransport = new ReconnectingTransport({
          factory: () => new WebSocketTransport(worldSession.server),
        });
        client = new WorldClient({
          transport: worldTransport,
          name: worldSession.name,
          serverUrl: worldSession.server,
          // Vérification de cohérence : le `world_welcome` doit annoncer le
          // globe qu'on vient de télécharger, sinon les cases ne désignent rien.
          expected: { seed: world.seed, subdivisions: world.subdivisions, tiles: world.tiles.length },
          onState: (state) => {
            if (!cancelled) setWorldNet(state);
          },
          onSettled: (settled: SettledMessage) => {
            if (cancelled) return;
            // Réponse à `settle` comme à `visit` : on quitte le globe et on
            // entre dans la salle de la case, en mode multi ordinaire.
            setImposedSeed(settled.seed);
            setSession({ mode: "multi", server: worldSession.server, room: settled.room, name: worldSession.name });
          },
          onError: (error) => {
            if (!cancelled) toast(`Monde : ${error.message}`);
          },
          onCaravanArrive: (arrival) => {
            // Le serveur l'envoie aussi sur la connexion de salle (le Worker),
            // qui l'ignore désormais (docs/protocol.md §12.4, §12.7) : c'est
            // ici, sur la connexion monde, que le flux d'arrivée se joue.
            //
            // Il faut être en train de jouer précisément cette colonie, sinon
            // il n'y a pas de sim où injecter le convoi : la garde ci-dessous
            // couvre le cas (rare) où cette connexion reste associée à une
            // colonie qu'on ne joue plus dans cet onglet — l'arrivée attend,
            // le serveur la réémettra à la réouverture (§12.5).
            if (roomTileRef.current !== arrival.tile || !isHostRef.current) return;
            if (!deliveredCaravans.has(arrival.id)) {
              const bridge = bridgeRef.current;
              if (bridge === null) return;
              try {
                // Commande lockstep comme un clic du joueur : l'effet arrive
                // avec le bundle, on n'applique rien localement.
                bridge.issue(encodeArriveCaravan(arrival.manifest));
              } catch (e) {
                toast(`Caravane : arrivée impossible (${e instanceof Error ? e.message : String(e)})`);
                return;
              }
              deliveredCaravans.add(arrival.id);
            }
            // Confirmer **après** avoir émis la commande : tant que le
            // serveur n'a pas ce message, il garde l'arrivée.
            client?.deliverCaravan(arrival.id);
          },
        });
        worldTransport.onReconnect(() => client?.reconnect());
        worldRef.current = client;
        client.join();
      } catch (e) {
        if (!cancelled) setGlobeLoad({ kind: "failed", message: e instanceof Error ? e.message : String(e) });
      }
    })();

    return () => {
      cancelled = true;
      for (const t of timers) clearTimeout(t);
      worldRef.current = null;
      client?.close();
      setGlobe(null);
      setWorldNet(null);
      setImposedSeed(null);
    };
  }, [worldSession]);

  /** L'accueil, tel qu'affiché plus bas : ni partie, ni monde en cours. */
  const homeVisible = session === null && worldSession === null;
  /** Partie solo interrompue sans sauvegarde, proposée à l'accueil. */
  const interrupted = useMemo(() => {
    try { return homeVisible ? readRescue(localStorage, MAP_SIZE) : null; }
    catch { return null; } // stockage refusé par le navigateur
  }, [homeVisible]);

  // --- Salles ouvertes : `GET /rooms` en sondage, adresse serveur débattue à part ---
  useEffect(() => {
    const t = window.setTimeout(() => setRoomsServer(form.server), ROOMS_SERVER_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [form.server]);

  useEffect(() => {
    if (!homeVisible) return;
    let cancelled = false;
    const poll = () => {
      void fetchRooms(roomsServer).then(
        (res) => {
          if (cancelled) return;
          setRooms(res.rooms);
          setRoomsTruncated(res.truncated);
          // Le rythme du serveur : sans lui, le « jour N » d'une colonie du
          // monde serait compté à l'échelle 1 (§2, `roomDay`).
          setRoomsDayScale(res.dayScale);
          setRoomsError(null);
        },
        (e: unknown) => {
          // Serveur injoignable : une ligne discrète dans l'accueil, jamais
          // un toast répété à chaque sondage de 5 s.
          if (cancelled) return;
          setRoomsError(e instanceof Error ? e.message : String(e));
        },
      );
    };
    poll();
    const id = window.setInterval(poll, ROOMS_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [homeVisible, roomsServer]);

  // Crochet de dev : la dernière liste reçue, seulement pendant que l'accueil
  // est affiché (voir « Vérifier dans le navigateur », `AGENTS.md`).
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const hook = window as unknown as { __rimlike?: Record<string, unknown> };
    if (!homeVisible) {
      if (hook.__rimlike) delete hook.__rimlike.rooms;
      return;
    }
    hook.__rimlike ??= {};
    hook.__rimlike.rooms = rooms;
    return () => {
      if (hook.__rimlike) delete hook.__rimlike.rooms;
    };
  }, [homeVisible, rooms]);

  /**
   * Le canevas WebGL unique (`render/gl.ts`) passe d'un écran à l'autre : la
   * colonie le prend quand elle est affichée, le globe le lui reprend le temps
   * de viser une case d'arrivée. `detach(host)` ne fait rien si le canevas est
   * déjà parti ailleurs, et `attach` deux fois de suite sur le même conteneur
   * ne fait que remesurer : StrictMode monte deux fois sans conséquence.
   */
  useEffect(() => {
    const host = sceneHostRef.current;
    if (host === null || !sceneVisible) return;
    const gl = acquireGl();
    gl.attach(host);
    return () => {
      gl.detach(host);
      gl.release();
    };
  }, [sceneVisible]);

  /**
   * Crochet de dev sur le contexte partagé : `window.__rimlike.gl.renderer.info.memory`
   * dit combien de géométries et de textures vivent sur le GPU. Un aller-retour
   * globe → colonie → globe doit ramener ces compteurs à leur valeur de départ.
   */
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const gl = acquireGl();
    // Rendu tout de suite : le crochet garde une référence (l'objet est
    // mémoïsé, il ne disparaît pas) sans compter pour un écran, sans quoi le
    // compteur d'utilisateurs ne retomberait jamais à zéro en développement.
    gl.release();
    const hook = window as unknown as { __rimlike?: Record<string, unknown> };
    hook.__rimlike ??= {};
    hook.__rimlike.gl = gl;
    // Volontairement sans nettoyage : le contexte vit aussi longtemps que
    // l'onglet, et le crochet doit rester lisible depuis les deux écrans.
  }, []);

  useEffect(() => {
    const host = sceneHostRef.current;
    if (!host || !session) return;
    const isMulti = session.mode === "multi";
    localPins.current = [];
    albumFrame.current = null;
    setSiteNotice(undefined);
    setStorageFailure(undefined);
    latestRisks.current = new Uint32Array([0]);
    setRisks(latestRisks.current);
    setAlbum(null);
    warnAlbum("");
    let loadedId: string | undefined;
    let loading = false;
    let loadingAlbum: ReturnType<typeof loadLocal> | undefined;
    let currentSeed = session.mode === "solo" ? session.seed : null;
    let loadingSeed: number | null = null;
    /** Copie de secours à reprendre dès que le sim répond, une seule fois. */
    let resuming = session.mode === "solo" ? session.rescue : undefined;
    /** Tick du départ ou de la dernière sauvegarde du joueur ; null : au prochain `frame`. */
    let savedTick: number | null = null;
    let rescueTick = -1;
    /** Copie de secours de la partie affichée : seule celle-là reçoit la vue du joueur à son départ. */
    let rescueData = resuming?.data ?? "";
    let rescueFailed = false;
    showSeed(currentSeed);
    let disposed = false;
    let raf = 0;
    let interval = 0;
    const cleanups: Array<() => void> = [];
    const toastTimers: number[] = [];
    /** Identifiants de toast réseau, hors de la plage des `seq` du sim. */
    let netToastId = -1;

    // Le contexte WebGL est unique et partagé avec l'écran Monde (`render/gl.ts`) :
    // on l'emprunte, on ne le crée pas — et on le rend en fin d'effet.
    const gl = acquireGl();
    const renderer = new Renderer(gl, host);
    renderer.clearBand = clearBand;
    rendererRef.current = renderer;
    glRef.current = gl;
    // Réglages graphiques mémorisés, appliqués dès le lancement de la partie
    // (pas seulement à l'ouverture du menu Options) : densité des props et
    // rapport de pixels. Les ombres, elles, sont déjà tranchées par
    // `acquireGl` avant même la création de ce renderer (voir `gl.ts`).
    const savedGraphics = loadGraphics();
    renderer.setPropDensity(savedGraphics.propDensity);
    gl.setPixelRatio(effectivePixelRatio(savedGraphics.pixelRatio, window.devicePixelRatio));
    renderer.setLeftDragPans(toolRef.current === "select");

    // Première partie solo lancée sur ce navigateur : un rappel discret vers
    // l'aide des raccourcis, jamais répété ensuite (`shortcuts.ts`). Solo
    // seulement (mission) : une partie multi rejointe en premier ne compte
    // pas, l'hôte l'a peut-être déjà vu ailleurs.
    if (!isMulti && !hasSeenHelp()) {
      markHelpSeen();
      setNotice(touch ? "Aide : Menu, puis Aide" : "Appuyez sur ? pour l'aide");
      window.setTimeout(() => setNotice(null), HELP_HINT_MS);
    }

    // --- État vu du thread principal. Le sim, lui, vit dans le Worker ---
    let speed = 1;
    let speedRevision = 0;
    const selectSpeed = (value: number) => {
      speed = value;
      speedRevision++;
      setSlowdown(undefined);
      bridge.setSpeed(value);
      setStats(prev => ({ ...prev, speed, paused }));
    };
    let paused = false;
    const aidTimer = aidClock();
    /** Seul passage de la pause : les avis de secours comptent leur temps réel hors pause, à l'instant près. */
    const setPause = (value: boolean) => {
      aidTimer.hold(performance.now(), value);
      paused = value;
      bridge.setPaused(value);
    };
    /**
     * Sélection courante, ordonnée (voir `selection.ts`) : `selected` reste le
     * premier id (ou l'unique), gardé pour tout ce qui n'affiche qu'un seul
     * colon (panneau simple, `focusPawn`, `__rimlike.selected`). Ne jamais
     * assigner l'un ou l'autre à la main ailleurs que dans `applySelection`,
     * seule à tenir `renderer.setSelection` à jour.
     */
    let selection: number[] = [];
    let selected: number | null = null;
    /**
     * Élément inspecté qui n'est pas un pawn (`inspect.ts`) : exclusif de
     * `selection`, remis à `null` par `applySelection`.
     */
    let inspected: InspectTarget | null = null;
    /** Valeurs lues par RPC pour `inspected` (fraîcheur, réservation, croissance, température). */
    let inspectExtras: { key: string; values: InspectExtras } = { key: "", values: {} };
    /** Cible dont toutes ces lectures ont répondu. */
    let inspectRead = "";
    /** Dernière couche « intérieur » reçue, pour la fiche d'une case. */
    let lastIndoor: Uint8Array | null = null;
    /** Dernier `frame` reçu : seule source de l'état affiché. */
    let lastFrame: FrameMessage | null = null;
    /** Vrai dès que la caméra a été cadrée sur les colons, une fois par partie ouverte. */
    let framedOnColony = false;
    /** Partie chargée, ou copie de secours sans vue : ses colons, dispersés, se cadrent sur tous les écrans. */
    let scattered = false;
    /** Partie chargée sur la carte déjà affichée : la vue du joueur y a encore un sens. */
    let sameMap = false;
    /** Colons à garder à l'écran le temps que l'interface se pose. Déplacer la vue ou charger une partie y met fin, pas un appui. */
    const opening = new Opening(renderer);
    let shelter: boolean | undefined;
    let firstStepsOverlays: { zones: Uint8Array; designations: Uint8Array } | null = null;
    firstStepsCompletedRef.current = [];
    setFirstStepsCompleted([]);
    const refreshFirstSteps = () => {
      const map = lastMapRef.current;
      if (isMulti || worldSession !== null || !firstStepsActiveRef.current || !lastFrame || !map || !firstStepsOverlays) return;
      shelter ??= hasShelter(map, lastIndoor);
      const step = nextStep(lastFrame, { features: map.features, shelter, ...firstStepsOverlays }, firstStepsCompletedRef.current);
      const count = step === null ? FIRST_STEPS.length : FIRST_STEPS.indexOf(step);
      const previousCount = firstStepsCompletedRef.current.length;
      if (count !== previousCount) {
        const completed = FIRST_STEPS.slice(0, count).map((entry) => entry.id);
        firstStepsCompletedRef.current = completed;
        setFirstStepsCompleted(completed);
      }
      // Tant que le panneau reste ouvert, rouvrir l’étape si l’abri disparaît.
      if (step === null && count !== previousCount) saveFirstSteps("terminé");
      if (step !== null && previousCount === FIRST_STEPS.length) saveFirstSteps(null);
    };
    refreshFirstStepsRef.current = refreshFirstSteps;
    let prevPawns: Int32Array | null = null;
    let curPawns: Int32Array = new Int32Array(0);
    /** Instant de réception du dernier `frame`, pour l'interpolation. */
    let lastFrameAt: number | null = null;
    let gestureTime = 0;
    /** Écart réel entre deux `frame`, lissé : dénominateur de l'interpolation. */
    let frameIntervalMs = 0;
    /** Dernier hash reçu : un `frame` sur trente le porte. */
    let lastHash = "";
    let netState: LockstepState | null = null;
    let netReady = false;
    let netError: LockstepError | null = null;
    /** Le joueur sait déjà que sa case est ouverte hors du monde. */
    let outsideWorld = false;
    let lastEventSeq = -1;
    /** Dernier `frozenTicks` déjà annoncé par toast, pour ne le dire qu'une fois. */
    let lastFrozenTicksNotified = 0;
    /** Dernier `lastResyncTick` déjà annoncé par toast, pour ne le dire qu'une fois. */
    let lastResyncNotified: number | null = null;
    /** Dernier `lastReconnectAt` déjà annoncé par toast, pour ne le dire qu'une fois. */
    let lastReconnectNotified: number | null = null;
    /**
     * Vrai tant qu'au moins un genre périssable est sous 20 % de fraîcheur :
     * un seul toast par passage sous ce seuil (§4 mission tombes), pas un par
     * demi-seconde tant que ça dure. Remis à faux dès que plus aucun genre
     * n'y est, pour qu'une rechute ultérieure retoaste.
     */
    let lowFreshnessActive = false;
    /**
     * Vrai jusqu'au premier `frame` d'un sim neuf, chargé ou restauré : rien à
     * interpoler depuis l'état d'avant, et ses événements sont du passé.
     */
    let freshSim = true;
    let thermometer = new TemperatureNotice();
    /** Priorités cliquées, en attente de confirmation par un `frame`. */
    const pendingPriority = new Map<string, number>();
    /**
     * Blessures du colon sélectionné, rafraîchies par `rpc("pawnInjuries", id)`
     * au rythme du HUD (2 fois par seconde, sous la limite de 4 imposée par le
     * sim) plutôt qu'à chaque frame : le tampon `health` ne porte qu'un compte.
     */
    let selectedInjuries: InjuryInfo[] = [];
    let selectedInjuriesId: number | null = null;
    /**
     * Compétences de combat du colon sélectionné, rafraîchies par
     * `rpc("pawnCombatSkills", id)` au même rythme que les blessures : elles ne
     * sont pas dans le tampon `skills`, qui suit `WorkType` (`sim-wasm::pawn_combat_skills`).
     */
    let selectedCombat = { meleeLevel: 0, meleeXp: 0, rangedLevel: 0, rangedXp: 0 };
    let selectedCombatId: number | null = null;
    /** Ressenti du colon sélectionné, rafraîchi par `rpc("pawnComfort", id)` au même rythme. */
    let selectedComfort: number | null = null;
    let selectedComfortId: number | null = null;
    /** Ticks de maladie restants du colon sélectionné, rafraîchis au même rythme. */
    let selectedSick = 0;
    let selectedSickId: number | null = null;
    /**
     * Avis du colon sélectionné sur ses camarades (`sim::social::Opinion`),
     * rafraîchis par `rpc("pawnOpinions", id)` au moment où le panneau
     * s'ouvre (changement de sélection) puis une fois par seconde tant qu'il
     * reste ouvert — plus rare que les autres accesseurs ponctuels
     * ci-dessus (2×/s) : un avis ne bouge qu'à la fin d'un bavardage, jamais
     * en continu, pas la peine d'interroger le sim aussi souvent.
     */
    let selectedRelations: Opinion[] = [];
    let selectedRelationsId: number | null = null;
    /** Dernier instant (`performance.now()`) où `pawnOpinions` a été relu. */
    let relationsRefreshedAt = -Infinity;
    /**
     * Ticks de maladie restants par id, pour le point vert de `ColonistBar` :
     * pas dans le tampon `pawns` (`sim-wasm::PAWN_STRIDE` ne bouge pas), donc
     * rafraîchi ici par colon vivant, au rythme du HUD (2×/s) plutôt qu'à
     * chaque frame. Un tick de retard entre le changement d'état et la
     * pastille, comme les blessures ou le ressenti du colon sélectionné.
     */
    const sickById = new Map<number, number>();
    let lastRenderAt = performance.now();
    let hud: Rect[] = [];
    let hudAt = 0;
    let noteRect: Rect[] = [];
    let framesInWindow = 0;
    let windowStart = lastRenderAt;

    const pushToast = (text: string) => {
      toastTimers.push(postToast(netToastId--, text, null));
    };
    let flashTimer = 0;
    const flash = (msg: string) => {
      setNotice(msg);
      clearTimeout(flashTimer);
      flashTimer = window.setTimeout(() => setNotice(null), 1800);
    };
    /** Un message peut expirer derrière un feuillet : ce compte-ci reste dans une étiquette, puis dans le Journal. */
    const keepDoubt = (cut: OrderDoubt) => {
      if (cut.unsent + cut.unanswered > 0) setDoubts((prev) => ({ ...prev, [seat]: addDoubt(prev[seat], cut) }));
    };
    const showError = (e: unknown) => {
      if (!disposed) setError(e instanceof Error ? (e.stack ?? e.message) : String(e));
    };
    /**
     * Seul point qui change `selection`/`selected` : tient `renderer` à jour
     * dans la foulée (`Renderer.setSelection`), jamais l'inverse. Une sélection
     * à un id se comporte exactement comme avant (`selected` = cet id).
     */
    const applySelection = (ids: number[]) => {
      if (ids.length > 0) closePanel();
      selection = ids;
      selected = ids.length > 0 ? ids[0] : null;
      inspected = null;
      renderer.setInspected(null);
      renderer.setSelection(selection);
    };
    /**
     * Clic gauche simple en mode Sélection sur la case `tile` : élément
     * suivant de sa pile (`inspect.ts::nextTarget`), pawn compris. Rien
     * n'est émis vers le sim.
     */
    const inspectClick = (tile: { x: number; y: number } | null, picked: number | null) => {
      const map = lastMapRef.current;
      if (!map || !lastFrame || !tile) {
        applySelection(picked === null ? [] : [picked]);
        return;
      }
      const [stage, x, y] = lastFrame.traveler;
      if (stage < 4 && tile.x === x && tile.y === y && picked === null) {
        applySelection([]);
        closePanel();
        openTraveler((n) => n + 1);
        ask("traveler");
        return;
      }
      const layers = { ...map, zones: firstStepsOverlays?.zones ?? null, designations: firstStepsOverlays?.designations ?? null, indoor: lastIndoor, fire: lastFire };
      const current: InspectTarget | null = inspected ?? (selection.length === 1 && selected !== null ? { kind: "pawn", id: selected } : null);
      const next = nextTarget(targetsAt(tile.x, tile.y, layers, lastFrame, picked), current);
      if (next === null || next.kind === "pawn") {
        applySelection(next === null ? [] : [next.id]);
        return;
      }
      applySelection([]);
      closePanel();
      inspected = next;
      renderer.setInspected(tile);
    };

    /** Oublie une priorité cliquée dès que le sim la renvoie. */
    const confirmPriorities = (buf: Int32Array) => {
      if (pendingPriority.size === 0) return;
      for (let o = 0; o + PRIORITY_STRIDE <= buf.length; o += PRIORITY_STRIDE) {
        for (let w = 0; w + 1 < PRIORITY_STRIDE; w++) {
          const key = `${buf[o]}:${w}`;
          if (pendingPriority.get(key) === buf[o + 1 + w]) pendingPriority.delete(key);
        }
      }
    };

    /**
     * Un toast par événement du sim jamais vu. `goodwill` et `lastRaidFaction`
     * sont ceux du `frame` courant : `eventLabel` (pure, sans sim) ne les
     * connaît pas de lui-même, ils sont ceux au moment de l'affichage, pas
     * forcément ceux du tick de l'événement (mission « factions » §4).
     *
     * Pause automatique (`autoPause.ts`, solo seulement) : un événement grave
     * met la partie en pause comme un appui sur `Espace`, et son toast (et sa
     * ligne de Journal, qui partage le même `text`) porte « · pause ». Une
     * seule pause par appel (`pauseTriggered`) même si plusieurs événements
     * qualifiés arrivent d'un coup dans le même `frame` : pas de bascule en
     * boucle, `paused` passe une fois à `true`, jamais togglé.
     */
    const notifyEvents = (
      events: Int32Array,
      names: Record<number, string>,
      fresh: boolean,
      goodwill: ArrayLike<number>,
      lastRaidFaction: number,
      notes: Record<string, string[]>,
      previousNames?: Record<number, string>,
    ) => {
      if (fresh) {
        // Ce qu'un sim neuf porte déjà est du passé : on ne le notifie pas.
        lastEventSeq = events.length >= EVENT_STRIDE ? events[events.length - EVENT_STRIDE] : -1;
        return;
      }
      let pauseTriggered = false;
      for (let o = 0; o + EVENT_STRIDE <= events.length; o += EVENT_STRIDE) {
        const seq = events[o];
        if (seq <= lastEventSeq) continue;
        lastEventSeq = seq;
        const tick = events[o + 1];
        const kind = events[o + 2];
        // Une reprise ou une interruption rend le trajet précédent caduc,
        // sans attendre la prochaine lecture périodique à grande vitesse.
        if (kind === 57) {
          setOverview(undefined);
          setAidRevision(v => v + 1);
        }
        audio.current?.event(kind);
        const arg = events[o + 3];
        let text = kind >= 51 && kind <= 62 ? storyEntry(kind, arg, seq, storyLabel, notes) : eventLabel(kind, arg, names, goodwill, previousNames);
        // L'annonce de raid (21) ne porte que la manière d'aborder la colonie
        // (`arg`) : la tribu qui la mène est un champ à part du `frame`
        // (`lastRaidFaction`), posé par le sim au même tick que l'événement —
        // `eventLabel` ne le voit pas, on la complète ici plutôt que d'ajouter
        // un paramètre de plus à une fonction pure pour un seul genre.
        if (kind === 21 && lastRaidFaction >= 0) {
          text += ` — mené par ${factionDefinite(lastRaidFaction)}`;
        }
        if (!text) continue;
        if (shouldAutoPause(kind, autoPauseRef.current, isMulti)) {
          text += " · pause";
          pauseTriggered = true;
        }
        const target = eventTarget(kind, arg, buildEventFocusCtx());
        toastTimers.push(postToast(seq, text, target));
        // Journal : même texte que le toast, figé avec les `names` de l'instant
        // (voir l'en-tête de `JournalPanel.tsx`) — pas un second lecteur d'événements.
        // `arg` voyage aussi : `JournalPanel` recalcule sa cible à chaque rendu
        // (`resolveTarget`), jamais figée comme `text`, pour qu'un pawn mort
        // depuis redevienne non cliquable même longtemps après (mission
        // « clic sur un événement » §3).
        const log = eventLogRef.current;
        log.push({ seq, tick, kind, arg, text });
        if (log.length > MAX_JOURNAL_ENTRIES) log.splice(0, log.length - MAX_JOURNAL_ENTRIES);
      }
      // Déclenchée une seule fois pour tout l'appel, même mécanisme que
      // `Espace` (`bridge.setPaused`) : jamais togglée, et sans effet si la
      // partie est déjà en pause (manuellement, ou par un événement plus tôt
      // dans ce même `frame`).
      if (pauseTriggered && !paused) {
        setPause(true);
      }
    };

    /**
     * L'expéditeur des caravanes, créé juste après le pont (il lit la file des
     * départs par RPC). Déclaré avant lui parce que `onFrame` s'en sert.
     */
    let dispatcher: CaravanDispatcher | null = null;
    /** Nombre de `Feature::CraftingSpot` sur la carte, recompté à chaque `map`. */
    let craftingSpotCount = 0;
    /**
     * Nombre de `Feature::ResearchBench` sur la carte, recompté à chaque `map`
     * seulement (comme `craftingSpotCount`), jamais à chaque frame.
     */
    let researchBenchCount = 0;
    /** Nombre de `Feature::Forge` sur la carte, même schéma que `researchBenchCount`. */
    let forgeCount = 0;
    /**
     * Dernière couche « feu » reçue (`onFire`), pour la mini-carte : elle ne
     * la peint qu'à la cadence du HUD (voir l'intervalle plus bas), jamais à
     * chaque `onFire` (`fireVersion` change bien plus souvent que ça).
     */
    let lastFire: Uint8Array | null = null;

    /**
     * Recherches sans DOM pour `eventTarget` (`eventFocus.ts`), toujours sur
     * l'état **courant** (`curPawns`, `lastFrame`, `lastFire`, `lastMapRef`) :
     * reconstruit à chaque appel, jamais mémorisé, pour qu'un pawn mort ou
     * une case qui ne brûle plus se voient tout de suite, même bien après
     * l'événement (le Journal garde ses entrées toute la session).
     */
    const buildEventFocusCtx = (): EventFocusCtx => ({
      travelerTile() {
        const d = lastFrame?.traveler;
        return d?.length ? { x: d[1], y: d[2] } : null;
      },
      pawnById(id) {
        for (let o = 0; o + PAWN_STRIDE <= curPawns.length; o += PAWN_STRIDE) {
          if (curPawns[o] === id) return { x: curPawns[o + 1] / 256, y: curPawns[o + 2] / 256 };
        }
        return null;
      },
      firstPawnOfFaction(faction) {
        for (let o = 0; o + PAWN_STRIDE <= curPawns.length; o += PAWN_STRIDE) {
          if (curPawns[o + 10] === faction) {
            return { id: curPawns[o], x: curPawns[o + 1] / 256, y: curPawns[o + 2] / 256 };
          }
        }
        return null;
      },
      firstBurningTile() {
        const map = lastMapRef.current;
        if (!map || !lastFire) return null;
        for (let i = 0; i < lastFire.length; i++) {
          if (lastFire[i] !== 0) return { x: i % map.width, y: Math.floor(i / map.width) };
        }
        return null;
      },
      traderId() {
        return lastFrame && lastFrame.traderPresent >= 0 ? lastFrame.traderPresent : null;
      },
    });

    // --- Le Worker de simulation ---
    const bridge = new SimBridge({
      onMap: (m) => {
        shelter = undefined;
        renderer.setMap(m.width, m.height, m.tiles, m.features);
        // Même rappel que le fond 3D : le fond de la mini-carte ne se
        // recalcule, lui aussi, qu'au changement de `mapVersion` (mission
        // mini-carte §1). Gardé à part pour la repeindre dès son montage,
        // même si `onMap` a déjà eu lieu avant (voir `lastMapRef`, un
        // rejoignant multi peut monter la mini-carte après coup).
        lastMapRef.current = { width: m.width, height: m.height, tiles: m.tiles, features: m.features };
        minimapRef.current?.setMap(m.width, m.height, m.tiles, m.features);
        let spots = 0;
        let benches = 0;
        let forges = 0;
        for (const f of m.features) {
          if (f === FEATURE.CraftingSpot) spots++;
          else if (f === FEATURE.ResearchBench) benches++;
          else if (f === FEATURE.Forge) forges++;
        }
        craftingSpotCount = spots;
        researchBenchCount = benches;
        forgeCount = forges;
      },
      onOverlays: (m) => {
        firstStepsOverlays = m;
        renderer.setOverlays(m.zones, m.designations);
      },
      onIndoor: (m) => {
        renderer.setIndoor(m.indoor);
        lastIndoor = m.indoor;
        shelter = undefined;
      },
      onFire: (m) => {
        renderer.setFire(m.fire);
        // Seulement mémorisé : la mini-carte ne le peint qu'à la cadence du
        // HUD (~500 ms, voir l'intervalle plus bas), jamais à ce rythme-ci
        // (`fireVersion` peut changer bien plus souvent qu'un incendie actif).
        lastFire = m.fire;
      },
      onFrame: (f) => {
        renderer.setGathering(f.gathering.length || ![1, 2].includes(f.harvestMeal[0])
          ? f.gathering : f.harvestMeal.slice(3, 5));
        albumFrame.current = f;
        const next = f.passageRisks;
        if (next.length !== latestRisks.current.length || next.some((v, i) => v !== latestRisks.current[i])) {
          latestRisks.current = next;
          renderer.setPassageRisks(next);
          setRisks(next);
        }
        renderer.setStars(f.stars);
        const shade = f.story[1] === "Une place à l’ombre";
        renderer.setShadeRoute(shade ? f.story : []);
        renderer.setLesson(f.lesson);
        const site = returningRef.current || (!f.story[15] && !shade) ? f.deferredPaving : f.story;
        renderer.setStoneSource(site[17] ? { x: Number(site[17]), y: Number(site[18]) } : null);
        renderer.setStorySite(site[15] || site[1] === "Une place à l’ombre" ? { x: Number(site[7]), y: Number(site[8]) } : null);
        renderer.setBeacon(f.beacon);
        const now = performance.now();
        if (freshSim) {
          setOverview(undefined);
          setAidRevision(v => v + 1);
          setAlbum(null);
          renderer.resetMeals();
          eventLogRef.current = restoredJournal(eventLogRef.current, f.events, f.names, f.witnesses, storyLabel, f.storyNotes)
            .slice(-MAX_JOURNAL_ENTRIES);
          openTraveler((n) => n + 1);
          thermometer = new TemperatureNotice();
          // Les pawns d'avant ne sont pas ceux d'après : aucune interpolation,
          // et les priorités cliquées sur l'ancienne colonie n'ont plus cours.
          prevPawns = null;
          frameIntervalMs = 0;
          pendingPriority.clear();
        } else {
          if (lastFrameAt !== null) {
            // Lissé : l'écart varie d'un battement du Worker à l'autre.
            const gap = now - lastFrameAt;
            frameIntervalMs = frameIntervalMs === 0 ? gap : frameIntervalMs * 0.8 + gap * 0.2;
          }
          prevPawns = curPawns;
        }
        lastFrameAt = now;
        curPawns = f.pawns;
        const previous = freshSim ? null : lastFrame;
        if (f.slowdown && f.slowdown.revision === speedRevision && !isMulti) {
          speed = 1;
          setSlowdown(f.slowdown);
        }
        if (lastFrame?.reunion[0] !== f.reunion[0] || f.slowdown || lastFrame?.stars[0] !== f.stars[0] || lastFrame?.stars[18] !== f.stars[18] ||
            (f.stars[18] === 10 && lastFrame?.stars[38] !== f.stars[38]) || lastFrame?.lesson[0] !== f.lesson[0] || lastFrame?.lesson[15] !== f.lesson[15] || lastFrame?.harvestMeal[0] !== f.harvestMeal[0] ||
            contractChanged(lastFrame?.contract ?? INITIAL.contract, f.contract) ||
            (freshSim && f.contract.length)) {
          setStats(prev => ({
            ...prev, reunion: f.reunion, stars: f.stars, lesson: f.lesson, workSkills: f.skills, storyNotes: f.storyNotes,
            harvestMeal: f.harvestMeal, names: f.names, contract: f.contract, story: f.story, paused, speed,
          }));
        }
        lastFrame = f;
        savedTick ??= f.tick;
        if (resuming && !loading) {
          loadingAlbum = { ...resuming, id: "", warning: "" }; // aucune sauvegarde du joueur ne lui correspond
          loadingSeed = resuming.seed;
          try {
            bridge.load(base64ToBytes(resuming.data));
            loading = true;
          } catch {
            resuming = undefined;
            rescueData = "";
            flash("Copie de secours illisible");
          }
        }
        if (!framedOnColony) {
          const center = colonyCenter(f.pawns, f.animals);
          if (resuming?.view) {
            // Dès maintenant, pas une fois la copie lue : un geste fait entre-temps reste au joueur.
            renderer.setView(resuming.view);
            framedOnColony = true;
          } else if (center) {
            const groups = colonyGroups(f.pawns, f.animals);
            if (!sameMap || !opening.keeps(groups, guideRects)) {
              renderer.frameOn(center.x, center.z, START_ZOOM);
              // Une copie de secours s'ouvre ensuite à sa place, et une partie déjà en cours a déjà couru.
              if (!resuming && (scattered || f.tick < 60)) opening.start(groups[0], scattered);
            }
            framedOnColony = true;
          } else if (scattered) framedOnColony = true; // sans survivant, un arrivant ne déplacera pas la vue plus tard
        }
        refreshFirstSteps();
        if (f.hash !== null) lastHash = f.hash;
        renderer.syncItems(f.items);
        renderer.syncBlueprints(f.blueprints);
        renderer.setWeather(f.weather);
        renderer.setTimeOfDay(f.timeOfDay / f.ticksPerDay);
        renderer.setNames(f.names);
        renderer.setTraveler(f.traveler);
        renderer.setWeapons(f.weapons);
        renderer.setApparel(f.apparel);
        renderer.setAnimals(f.animals);
        confirmPriorities(f.priorities);
        notifyEvents(f.events, f.names, freshSim, f.goodwill, f.lastRaidFaction, f.storyNotes, previous?.names);
        const player = audio.current;
        if (player && !document.hidden) {
          player.ambience(f.weather, f.timeOfDay / f.ticksPerDay);
          if (newInjury(previous?.health, f)) player.play("hurt");
          if (!paused && previous && previous.tick !== f.tick) {
            const view = renderer.viewBounds();
            if (view) workSounds(f.pawns, view, player.play);
          }
        }
        freshSim = false;
        // Vider la file des départs est le travail de l'hôte de la case, et de
        // lui seul (docs/protocol.md §12.7). Hors de ce cas, `pump(0)` ne coûte
        // rien et remet l'expéditeur à zéro.
        const mine = roomTileRef.current !== null && (netState?.isHost ?? false);
        void dispatcher?.pump(mine ? f.departures : 0).catch(() => {
          // Worker fermé ou WASM pas encore prêt : le prochain `frame` reprend
          // la file là où elle en est, rien n'est perdu.
        });
      },
      onNet: (state) => {
        netState = state;
        isHostRef.current = state.isHost;
        setNet(state);
        // Un sim restauré depuis le snapshot du host repart de zéro côté rendu.
        if (state.ready && !netReady) {
          freshSim = true;
          // Dit dès l'ouverture : le refus du serveur n'arrive qu'au premier
          // rapport de réputation, une minute plus tard.
          if (state.isHost && worldSession === null && roomTileRef.current !== null) {
            outsideWorld = true;
            pushToast(`Case ouverte sans passer par le globe : la réputation gagnée ici peut ne pas être enregistrée. ${WAY_BACK}`);
          }
        }
        netReady = state.ready;
        if (state.lastError !== null && state.lastError !== netError) {
          netError = state.lastError;
          const outside = state.lastError.code === "not_in_world";
          // Hors de la salle, la carte de connexion donne déjà la raison.
          if (state.phase === "connecting" || state.phase === "closed") { /* rien à répéter */ }
          else if (!outside) pushToast(`Serveur : ${state.lastError.message}`);
          else if (!outsideWorld) pushToast(`Serveur : ${state.lastError.message}. ${WAY_BACK}`);
          // Un refus muet, pas une resynchronisation en cours (§7) : on peut
          // reproposer le bouton tout de suite plutôt que d'attendre en vain.
          if (state.lastError.code === "host_cannot_resync" || state.lastError.code === "resync_cooldown") {
            setResyncPending(false);
          }
        }
        // Réouverture d'une colonie gelée (§11.6) : annoncé dès reçu, avant
        // même que l'hôte n'ait émis l'avance rapide. L'événement 13 du sim
        // confirmera ensuite le compte exact de jours depuis le tampon d'events.
        if (state.frozenTicks > 0 && state.frozenTicks !== lastFrozenTicksNotified) {
          lastFrozenTicksNotified = state.frozenTicks;
          // Des jours **de jeu** : `frozenTicks` est en ticks de carte, donc
          // à l'échelle du jour de la salle (`start.dayScale`, §3.2). Diviser
          // par la constante d'échelle 1 annoncerait trente fois trop de jours.
          const days = Math.floor(state.frozenTicks / (TICKS_PER_DAY * state.dayScale));
          pushToast(days < 1 ? "Colonie rouverte" : days === 1 ? "Colonie rouverte · un jour a passé" : `Colonie rouverte · ${days} jours ont passé`);
        }
        // On n'est plus déviant : la réparation (manuelle ou automatique) a
        // abouti, il n'y a plus rien « en cours » à afficher.
        if (!state.isOutlier) setResyncPending(false);
        if (state.lastResyncTick !== null && state.lastResyncTick !== lastResyncNotified) {
          lastResyncNotified = state.lastResyncTick;
          pushToast(`Resynchronisé au tick ${state.lastResyncTick}`);
        }
        // Reconnexion aboutie (`docs/protocol.md` §4, §8) : les commandes
        // données pendant la coupure n'ont jamais quitté ce client (§5), on ne
        // le tait pas.
        if (state.lastReconnectAt !== null && state.lastReconnectAt !== lastReconnectNotified) {
          lastReconnectNotified = state.lastReconnectAt;
          // Un choix d'avant n'est plus « envoyé » : son compte passe à l'avertissement, chaque page redonne la main.
          showSent(sentRef.current = {});
          keepDoubt({
            unsent: state.lastReconnectLostCommands,
            unanswered: state.lastReconnectUnconfirmed ?? 0,
            receipts: state.missingReceipts ?? [],
          });
          pushToast("Connexion rétablie");
        }
      },
      onSaved: (bytes) => {
        try {
          const old = localStorage.getItem(SAVE_KEY);
          if (old?.startsWith("{")) {
            let replace = true;
            try {
              const previous = loadLocal(localStorage, old);
              replace = !!previous.warning || (previous.pins.length > 0 && previous.id !== loadedId);
            } catch { /* point de reprise illisible */ }
            if (replace && !window.confirm("Remplacer la sauvegarde locale et son album ?")) return;
          }
          loadedId = savePlayer(localStorage, SAVE_KEY, bytesToBase64(bytes), localPins.current, currentSeed);
          rescueTick = -1;
          savedTick = lastFrame?.tick ?? null;
          warnAlbum("");
          setStorageFailure(undefined);
          flash("Partie sauvegardée");
        } catch (e) {
          // Pas un message bref : il couvrirait l'urgence ou un choix, puis s'effacerait.
          setStorageFailure({ title: "Partie non enregistrée", text: storageAdvice(e) });
          rescueFailed = true; // un seul message pour la même cause
          void keepRescue();
        }
      },
      onEffective: (order) => {
        const hit = Object.entries(sentRef.current).find(([, sent]) => sent.aid?.order === order);
        if (hit) showSent(sentRef.current = { ...sentRef.current, [hit[0]]: { ...hit[1], effective: true } });
      },
      onSiteResult: (plan, result, action) => {
        const label = action ? " · " + action : "";
        setSiteNotice({ result, text: "Plan n°" + plan + label + " · " + siteMessages[result] });
      },
      onLoaded: (failure) => {
        loading = false;
        const rescued = resuming;
        resuming = undefined;
        if (failure !== undefined) {
          // La partie neuve reste à l'écran : ses colons, et rien d'elle dans la copie.
          if (rescued) {
            framedOnColony = false;
            rescueData = "";
          }
          flash(`Chargement impossible : ${failure}`);
          return;
        }
        setSiteNotice(undefined);
        setStorageFailure(undefined);
        latestRisks.current = new Uint32Array([0]);
        setRisks(latestRisks.current);
        renderer.setPassageRisks(latestRisks.current);
        setSlowdown(prev => prev && { ...prev, reason: "Partie chargée" });
        loadedId = loadingAlbum?.id;
        localPins.current = loadingAlbum?.pins ?? [];
        warnAlbum(loadingAlbum?.warning ?? "");
        sameMap = !rescued && loadingSeed !== null && loadingSeed === currentSeed;
        currentSeed = loadingSeed;
        showSeed(currentSeed);
        loadingSeed = null;
        showContract(undefined);
        showReturn(undefined);
        ask(undefined);
        showSent(sentRef.current = {});
        freshSim = true;
        opening.end();
        renderer.observed = null; // un autre personnage peut y porter ce numéro
        // Une partie interrompue n'est toujours pas sauvegardée par le joueur.
        savedTick = rescued ? 0 : null;
        rescueTick = -1;
        if (!rescued) rescueData = "";
        // Les coordonnées de la partie d'avant ne valent rien sur une autre carte. Une vue gardée est déjà revenue.
        if (!rescued?.view) {
          framedOnColony = false;
          scattered = true;
        }
        actions.clearSelection(); // la fiche de l'autre partie prendrait la place des colons à cadrer
        setToasts([]);
        flash(loadingAlbum?.warning || (rescued ? "Partie interrompue reprise" : "Partie chargée"));
      },
      onError: showError,
    });
    setSlowdown(undefined);
    showSent(sentRef.current = {});
    bridgeRef.current = bridge;
    // Journal neuf pour cette session (solo neuf, ou nouvelle salle multi) :
    // pas remis à zéro par un `load` ou une resynchronisation en cours de jeu.
    eventLogRef.current = [];
    bridge.start(
      session.mode === "solo"
        ? {
            mode: "solo", seed: session.seed, width: MAP_SIZE, height: MAP_SIZE,
            difficulty: session.difficulty, biome: session.biome, dayScale: session.dayScale,
          }
        : { mode: "multi", server: session.server, room: session.room, name: session.name },
    );
    if (!isMulti) bridge.setStorySpeed(storySpeed);
    // Les `encode*` sont des fonctions du WASM : le thread principal en garde
    // une instance rien que pour encoder. Le sim, lui, n'existe que côté Worker.
    void initSim().catch(showError);

    /**
     * Les manifestes sortent du sim (donc du Worker) par RPC, partent sur la
     * connexion monde, puis quittent la file par une **commande** — au même
     * tick chez tout le monde. Voir `net/CaravanDispatcher.ts`.
     */
    dispatcher = new CaravanDispatcher({
      readDeparture: async (index) => {
        const bytes = await bridge.rpc("departure", index);
        return bytes instanceof Uint8Array ? bytes : new Uint8Array(0);
      },
      describe: (manifest) => manifestSummary(SimHandle.describeManifest(manifest)),
      sendDepart: (departure) => {
        const fromTile = roomTileRef.current;
        if (fromTile === null) return;
        // Par la connexion **monde** (thread principal) : le serveur accepte
        // désormais `caravan_depart` de n'importe quelle connexion d'un joueur
        // présent dans la salle de `fromTile` (docs/protocol.md §12.3, §12.7).
        // Suppose une connexion monde ouverte (toujours le cas pour une salle
        // `tile-N`, atteinte par le globe) ; sans elle, silencieusement rien
        // ne part — cas hors du flux monde, non pris en charge ici.
        worldRef.current?.sendDepart({ fromTile, ...departure });
      },
      issue: (bytes) => bridge.issue(bytes),
      encodeClear: encodeClearDepartures,
      onWaiting: (count) => setCaravanWaiting(count),
    });
    dispatcherRef.current = dispatcher;

    /**
     * Pillard à cadrer dans `frames` images : l'appui ferme un panneau, une page revient et le HUD se replie, ce que
     * la première image fait mesurer (`fitHud`). Le joueur qui reprend la main entre-temps garde sa vue.
     */
    let watched: { readonly id: number; frames: number } | null = null;
    const unwatch = (e: PointerEvent | WheelEvent | KeyboardEvent) => {
      watched = null;
      // Un appui ou une touche de commande ne déplacent pas la vue.
      if (e.type === "wheel" || "key" in e && e.key.startsWith("Arrow")) opening.end();
    };
    for (const type of ["pointerdown", "wheel", "keydown"] as const) {
      window.addEventListener(type, unwatch, true);
      cleanups.push(() => window.removeEventListener(type, unwatch, true));
    }
    const press = (e: PointerEvent) => {
      // Un doigt posé sur la salle d'attente du multijoueur ne tient pas la carte.
      if (!document.querySelector(".overlay")) opening.press(e);
    };
    const slide = (e: PointerEvent) => opening.slide(e);
    const lift = (e: PointerEvent) => opening.lift(e);
    for (const [type, fn] of [["pointerdown", press], ["pointermove", slide], ["pointerup", lift], ["pointercancel", lift]] as const) {
      window.addEventListener(type, fn, true);
      cleanups.push(() => window.removeEventListener(type, fn, true));
    }

    // --- Boucle de rendu : plus un seul tick ici, uniquement du rendu ---
    const draw = (now: number) => {
      framesInWindow++;
      const dt = Math.min(now - lastRenderAt, MAX_RENDER_DT_MS);
      lastRenderAt = now;
      if (lastFrame === null) return; // accueil ou lobby : rien à montrer
      const alpha =
        paused || lastFrameAt === null
          ? 1
          : Math.min((now - lastFrameAt) / Math.max(frameIntervalMs, 1), 1);
      if (!paused) gestureTime += dt / 1000;
      // Dix lectures par seconde suffisent : l'interface bouge au rythme du joueur.
      if (now - hudAt > 100) {
        hudAt = now;
        hud = hudRects();
        const { animals } = lastFrame;
        const panel = document.querySelector('.panel[aria-busy="true"]') ? "reading" : document.querySelector(".has-panel") ? "open" : null;
        opening.tick(now, panel, guideRects, () => colonyGroups(curPawns, animals));
      }
      if (watched && --watched.frames === 0) {
        const raider = buildEventFocusCtx().pawnById(watched.id);
        watched = null;
        hud = hudRects();
        // La place prêtée par un message ne compte pas : le pillard y finirait sous les portraits.
        const lent = lentRects();
        if (raider) renderer.focusClear(raider.x, raider.y, lent ? [...hud, ...lent.zone, ...lent.after] : hud, lent?.after);
      }
      const taken = [...hud, ...noticeRects()];
      renderer.blocked = [...taken, ...noteRect];
      renderer.syncPawns(curPawns, prevPawns, alpha, gestureTime);
      renderer.render(dt / 1000);
      const note = supplyRef.current;
      noteRect = [];
      if (note) {
        const [u, v] = renderer.starPoint(Number(note.dataset.x) - .5, Number(note.dataset.y));
        const width = note.offsetWidth, height = note.offsetHeight;
        const x = keepInside(u, width / 2, window.innerWidth) - width / 2;
        const y = noteTop(x, v, width, height, taken);
        note.style.visibility = y === null ? "hidden" : "";
        if (y !== null) {
          note.style.transform = `translate(${x}px,${y}px)`;
          noteRect = [{ x: x - 4, y: y - 4, width: width + 8, height: height + 8 }];
        }
      }
      if (compassRef.current) {
        const transform = `rotate(${renderer.northRotation}rad)`;
        if (compassRef.current.style.transform !== transform) compassRef.current.style.transform = transform;
      }
    };
    const loop = (now: number) => {
      try {
        draw(now);
      } catch (e) {
        showError(e);
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    /**
     * Seul chemin des actions du joueur : les octets partent au Worker, qui
     * les applique au sim en solo et les envoie au serveur en multi — où elles
     * reviennent dans un bundle, jamais appliquées au clic (docs/protocol.md §5).
     */
    const issue = (payload: Uint8Array) => bridge.issue(payload);
    /** Vrai dès que le sim tourne : avant, il n'y a rien à commander. */
    const live = () => lastFrame !== null;

    /**
     * Recentre la caméra sur une cible déjà résolue (`eventTarget`) et
     * sélectionne le pawn visé, le cas échéant ; silencieux sans cible. Sert
     * le clic sur un toast (`target` figé à la réception, mais la position
     * d'un pawn est encore relue ici, **courante**) et sur une ligne du
     * Journal (`focusEvent`, qui résout `target` juste avant d'appeler ceci).
     */
    const applyEventTarget = (target: EventTarget) => {
      if (!target) return;
      if (target.kind === "tile") {
        // +0.5 : centre de la case, comme le clic sur la mini-carte (`Minimap.tsx`).
        renderer.focusOn(target.x + 0.5, target.y + 0.5);
        const tile = buildEventFocusCtx().travelerTile?.();
        if (tile && tile.x === target.x && tile.y === target.y) {
          closePanel();
          applySelection([]);
          openTraveler((n) => n + 1);
          ask("traveler");
        }
        return;
      }
      // Pawn : sa position courante, jamais celle qu'il avait à l'événement.
      const pos = buildEventFocusCtx().pawnById(target.id);
      if (!pos) return;
      renderer.focusOn(pos.x, pos.y);
      applySelection([target.id]);
    };

    // --- Sauvegarde (solo seulement : l'horloge du multi ne s'arrête pas) ---
    const actions: Actions = {
      togglePause() {
        if (isMulti) return;
        setPause(!paused);
      },
      changeSpeed(value, keepPause = false) {
        if (isMulti) return;
        if (!keepPause) setPause(false);
        selectSpeed(value);
      },
      save() {
        if (loading) return;
        // `localStorage` n'existe pas dans un Worker : il rend les octets, on écrit.
        if (isMulti) return;
        bridge.save();
      },
      load() {
        if (isMulti || loading) return;
        let b64: string | null = null;
        try {
          b64 = localStorage.getItem(SAVE_KEY);
          const saved = localStorage.getItem(SAVE_KEY + ".seed");
          loadingSeed = saved !== null && /^\d{1,10}$/.test(saved) ? Number(saved) : null;
        } catch {
          flash("Stockage indisponible");
          return;
        }
        if (!b64) {
          flash("Aucune sauvegarde");
          return;
        }
        try {
          loadingAlbum = loadLocal(localStorage, b64);
          if ("seed" in loadingAlbum) loadingSeed = loadingAlbum.seed ?? null;
          bridge.load(base64ToBytes(loadingAlbum.data));
          loading = true;
        } catch { flash("Sauvegarde illisible"); }
      },
      triggerRaid() {
        if (!live()) return;
        issue(encodeTriggerRaid());
      },
      setPriority(pawn, work, priority) {
        if (!live()) return;
        pendingPriority.set(`${pawn}:${work}`, priority);
        issue(encodeSetPriority(pawn, work, priority));
      },
      currentPriority(pawn, work) {
        // Valeur du dernier `frame` (moins de 20 ms), corrigée des clics pas
        // encore revenus : deux clics rapprochés s'enchaînent correctement.
        const waiting = pendingPriority.get(`${pawn}:${work}`);
        if (waiting !== undefined) return waiting;
        const pr = lastFrame?.priorities;
        if (!pr) return null;
        for (let o = 0; o + PRIORITY_STRIDE <= pr.length; o += PRIORITY_STRIDE) {
          if (pr[o] === pawn) return pr[o + 1 + work];
        }
        return null;
      },
      clearSelection() {
        applySelection([]);
        // Sans attendre la prochaine lecture du HUD, 500 ms plus tard : le raid observé serait cadré autour de la fiche.
        setStats((prev) => ({ ...prev, selected: null, selection: [], inspect: null }));
      },
      selectPawn(id, additive) {
        applySelection(additive ? toggle(selection, id) : [id]);
      },
      inspectCrops() {
        const map = lastMapRef.current;
        if (!map || !firstStepsOverlays) return;
        const plant = map.features.findIndex((f) => f === FEATURE.Crop || f === FEATURE.CropRipe);
        const i = plant >= 0 ? plant : firstStepsOverlays.zones.indexOf(ZONE.Growing);
        if (i < 0) return;
        const x = i % map.width, y = Math.floor(i / map.width);
        setTool("select");
        applySelection([]);
        inspected = { kind: plant >= 0 ? "feature" : "zone", x, y };
        renderer.setInspected({ x, y });
        renderer.focusOn(x + 0.5, y + 0.5);
      },
      focusTile(x, y) { renderer.focusOn(x + 0.5, y + 0.5); },
      focusPawn(id) {
        // Position courante du colon dans le dernier tampon reçu ; silencieux
        // s'il a disparu entre-temps (mort, parti en caravane).
        for (let o = 0; o + PAWN_STRIDE <= curPawns.length; o += PAWN_STRIDE) {
          if (curPawns[o] === id) {
            renderer.focusOn(curPawns[o + 1] / 256, curPawns[o + 2] / 256);
            break;
          }
        }
      },
      watchRaider(id) { watched = { id, frames: 2 }; renderer.observed = id; },
      resolveEventTarget(kind, arg) {
        return eventTarget(kind, arg, buildEventFocusCtx());
      },
      focusEvent(kind, arg) {
        applyEventTarget(eventTarget(kind, arg, buildEventFocusCtx()));
      },
      activateTarget(target) {
        applyEventTarget(target);
      },
    };
    actionsRef.current = actions;

    // --- Partie solo non sauvegardée : copie de secours, puis avertissement du navigateur ---
    const unsaved = () => !isMulti && !loading && lastFrame !== null && savedTick !== null
      && lastFrame.tick - savedTick > UNSAVED_TICKS;
    const keepRescue = async () => {
      const f = lastFrame;
      if (!unsaved() || f === null || f.tick === rescueTick) return;
      try {
        const bytes = await bridge.rpc("snapshot") as Uint8Array;
        // Sauvegardée, chargée ou quittée entre-temps : cette copie n'a plus d'objet.
        if (disposed || !unsaved()) return;
        const offset = (f.timeOfDay - f.tick % f.ticksPerDay + f.ticksPerDay) % f.ticksPerDay;
        saveRescue(localStorage, {
          data: rescueData = bytesToBase64(bytes), pins: localPins.current, seed: currentSeed, day: gameDay(f.tick, f.ticksPerDay, offset),
          view: renderer.view(),
        });
        rescueTick = f.tick;
        rescueFailed = false;
        setStorageFailure((prev) => prev?.title === RESCUE_FAILED ? undefined : prev);
      } catch (e) {
        if (disposed || rescueFailed) return;
        rescueFailed = true;
        setStorageFailure({ title: RESCUE_FAILED, text: storageAdvice(e) });
      }
    };
    /** Au départ du joueur : la copie suit le Worker et peut ne pas aboutir, la vue s'écrit tout de suite. */
    const keepLeaving = () => {
      if (!unsaved()) return;
      try { saveRescueView(localStorage, rescueData, renderer.view(), MAP_SIZE); }
      catch { /* la copie déjà écrite reste entière, avec sa vue */ }
      void keepRescue();
    };
    if (!isMulti) {
      const timer = window.setInterval(() => void keepRescue(), RESCUE_EVERY_MS);
      const hidden = () => { if (document.hidden) keepLeaving(); };
      // Rechargement, retour arrière ou fermeture : le navigateur demande confirmation, rien n'est retenu de force.
      const leaving = (e: BeforeUnloadEvent) => {
        if (!unsaved()) return;
        keepLeaving();
        e.preventDefault();
        e.returnValue = true; // anciens Chromium
      };
      document.addEventListener("visibilitychange", hidden);
      window.addEventListener("beforeunload", leaving);
      cleanups.push(() => {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", hidden);
        window.removeEventListener("beforeunload", leaving);
      });
    }

    // --- Entrées ---
    const presses = new Presses();
    const tapOf = (e: MouseEvent) => ({ x: e.clientX, y: e.clientY, at: e.timeStamp });
    let down: {
      x: number;
      y: number;
      button: number;
      tile: TilePos | null;
      /** Maj + glisser gauche en mode Sélection : rectangle multi-colons plutôt que panoramique. */
      rectSelect: boolean;
    } | null = null;
    const on = <K extends keyof HTMLElementEventMap>(
      target: HTMLElement | Window,
      type: K | keyof WindowEventMap,
      fn: (e: never) => void,
    ) => {
      target.addEventListener(type as string, fn as EventListener);
      cleanups.push(() => target.removeEventListener(type as string, fn as EventListener));
    };
    const toolColor = () => TOOLS.find((t) => t.id === toolRef.current)?.color ?? 0xffffff;
    /** Camp d'un pawn, lu dans le dernier tampon reçu. `-1` s'il a disparu. */
    const factionOf = (id: number) => {
      for (let o = 0; o + PAWN_STRIDE <= curPawns.length; o += PAWN_STRIDE) {
        if (curPawns[o] === id) return curPawns[o + 10];
      }
      return -1;
    };
    /**
     * Espèce et marquage gibier d'une bête **sauvage**, lus dans le dernier
     * `frame.animals` reçu (stride 3 : id, espèce, drapeaux). `null` si l'id
     * n'est pas celui d'une bête sauvage vivante — en particulier une bête de
     * la colonie (faction 0) n'y répond jamais : elle ne se chasse plus.
     */
    const animalOf = (id: number | null): { species: number; hunted: boolean } | null => {
      if (id === null || factionOf(id) !== FACTION_ANIMAL) return null;
      const buf = lastFrame?.animals;
      if (!buf) return null;
      for (let o = 0; o + ANIMAL_STRIDE <= buf.length; o += ANIMAL_STRIDE) {
        if (buf[o] === id) return { species: buf[o + 1], hunted: (buf[o + 2] & ANIMAL_FLAG.Hunted) !== 0 };
      }
      return null;
    };
    /**
     * Vrai pour une bête **de la colonie** (`sim::livestock`, faction 0 avec
     * une espèce), lue dans `frame.animals` comme `animalOf` — mais sans se
     * limiter à la faune sauvage, puisque c'est justement l'inverse qu'on
     * cherche ici. Exclut le bétail du rectangle de sélection et des ordres
     * multi-colons, comme un pillard ou une bête sauvage.
     */
    const isLivestockId = (id: number): boolean => {
      if (factionOf(id) !== FACTION_COLONY) return false;
      const buf = lastFrame?.animals;
      if (!buf) return false;
      for (let o = 0; o + ANIMAL_STRIDE <= buf.length; o += ANIMAL_STRIDE) {
        if (buf[o] === id) return true;
      }
      return false;
    };
    /** Pawns du tampon courant, prêts pour `selectInRect` (Maj + glisser gauche). */
    const pawnsForSelect = (): RectPawn[] => {
      const out: RectPawn[] = [];
      for (let o = 0; o + PAWN_STRIDE <= curPawns.length; o += PAWN_STRIDE) {
        const id = curPawns[o];
        out.push({
          id,
          x: Math.floor(curPawns[o + 1] / 256),
          y: Math.floor(curPawns[o + 2] / 256),
          faction: curPawns[o + 10],
          livestock: isLivestockId(id),
        });
      }
      return out;
    };
    /**
     * Case franchissable pour `spreadTargets` (clic droit à plusieurs colons) :
     * même contrat que `map::Terrain::walkable` et `map::Feature::passable`
     * côté sim (`crates/sim/src/map.rs`) — pas la peine d'appeler le sim pour
     * choisir une case voisine, la marche réelle lui revient de toute façon
     * (`MoveTo` pathfinde pour de vrai, ceci ne fait que répartir les destinations).
     */
    const isFreeTile = (x: number, y: number): boolean => {
      const map = lastMapRef.current;
      if (!map || x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
      const i = y * map.width + x;
      if (map.tiles[i] === TERRAIN.DeepWater) return false;
      return !BLOCKING_FEATURES.has(map.features[i]);
    };
    const applyTool = (rect: TileRect) => {
      if (!live()) return;
      switch (toolRef.current) {
        case "chop":
          issue(encodeDesignate(DESIGNATION.Chop, rect.x0, rect.y0, rect.x1, rect.y1));
          break;
        case "mine":
          issue(encodeDesignate(DESIGNATION.Mine, rect.x0, rect.y0, rect.x1, rect.y1));
          break;
        case "harvest":
          issue(encodeDesignate(DESIGNATION.Harvest, rect.x0, rect.y0, rect.x1, rect.y1));
          break;
        case "stockpile":
          issue(encodeSetZone(ZONE.Stockpile, rect.x0, rect.y0, rect.x1, rect.y1));
          break;
        case "growing":
          issue(encodeSetZone(ZONE.Growing, rect.x0, rect.y0, rect.x1, rect.y1));
          break;
        case "wall":
        case "door":
        case "floor":
        case "bed":
        case "campfire":
        case "craftingSpot":
          issue(
            encodeBuild(
              BUILD_TOOL_KIND[toolRef.current]!,
              materialRef.current,
              rect.x0,
              rect.y0,
              rect.x1,
              rect.y1,
            ),
          );
          break;
        case "researchBench":
          // L'établi n'existe qu'en bois (contrat sim, qui l'imposerait de
          // toute façon) : jamais `materialRef.current`, comme la tombe force
          // la pierre juste en dessous.
          issue(encodeBuild(BUILD_KIND.ResearchBench, MATERIAL.Wood, rect.x0, rect.y0, rect.x1, rect.y1));
          break;
        case "forge":
          // La forge n'existe qu'en pierre (contrat sim, qui l'imposerait de
          // toute façon) : jamais `materialRef.current`, même schéma que la
          // tombe. Refusée en silence par le sim sans `Tech::Metallurgy`, mais
          // l'outil est déjà grisé dans ce cas (voir le rendu de la barre).
          issue(encodeBuild(BUILD_KIND.Forge, MATERIAL.Stone, rect.x0, rect.y0, rect.x1, rect.y1));
          break;
        case "grave":
          // Les tombes n'existent qu'en pierre (contrat sim, qui l'imposerait
          // de toute façon) : jamais `materialRef.current`, pour ne pas
          // laisser croire que le choix du joueur y change quoi que ce soit.
          issue(encodeBuild(BUILD_KIND.Grave, MATERIAL.Stone, rect.x0, rect.y0, rect.x1, rect.y1));
          break;
        case "spikeTrap":
          // Le piège n'existe qu'en bois (contrat sim, qui l'imposerait de
          // toute façon) : jamais `materialRef.current`, même schéma que
          // l'établi de recherche et la tombe ci-dessus.
          issue(encodeBuild(BUILD_KIND.SpikeTrap, MATERIAL.Wood, rect.x0, rect.y0, rect.x1, rect.y1));
          break;
        case "cancel":
          issue(encodeDesignate(DESIGNATION.None, rect.x0, rect.y0, rect.x1, rect.y1));
          issue(encodeSetZone(ZONE.None, rect.x0, rect.y0, rect.x1, rect.y1));
          issue(encodeCancelBuild(rect.x0, rect.y0, rect.x1, rect.y1));
          break;
        case "select":
          break;
      }
    };
    /** Deuxième doigt, ou geste repris par le système : rien n'est tracé ni choisi. */
    const dropGesture = () => {
      if (down?.rectSelect) renderer.setPanSuspended(false);
      down = null;
      setTracing(false);
      renderer.setDragRect(null);
    };
    // En capture sur la fenêtre : la décision précède les boutons et la minicarte.
    const beforeUi = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || host.contains(e.target)) return;
      if (e.type === "pointerdown") {
        const tap = tapOf(e);
        // Chromium donne un appui au doigt au bouton distant de 10 à 16 px, mais laisse à l'événement son point réel.
        const onMap = toolRef.current === "select" && !pickCamp.current && !igniteArmedRef.current
          && host.contains(document.elementFromPoint(tap.x, tap.y));
        if (!presses.press(e as PointerEvent, tap, down !== null, onMap ? renderer.pickPawn(tap.x, tap.y) : null)) return;
        dropGesture();
      } else if (e.type === "mousedown") {
        if (!presses.held) return; // sinon le bouton venu sous le doigt prendrait le clavier
      } else {
        if (e.detail === 0) return; // clavier
        const button = e.target.closest("button, a, label") ?? e.target;
        if (!presses.click(tapOf(e), () => button.contains(document.elementFromPoint(e.clientX, e.clientY)), button.matches(".colonist-badge"))) return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    for (const type of ["pointerdown", "mousedown", "click"] as const) {
      window.addEventListener(type, beforeUi, true);
      cleanups.push(() => window.removeEventListener(type, beforeUi, true));
    }
    on(window, "click", dropPressedFocus);
    // Sur la fenêtre : le doigt reste rattaché au bouton voisin, pas à la carte.
    on(window, "pointerup", (e: PointerEvent) => {
      const pawn = presses.release(e, tapOf(e));
      if (pawn === null || !live()) return;
      inspectClick(renderer.pickTile(e.clientX, e.clientY), pawn);
      host.click(); // le clic du doigt est retenu : la carte en reçoit un, qui ferme le tiroir comme d'habitude
    });
    on(host, "pointercancel", dropGesture);
    on(host, "pointerdown", (e: PointerEvent) => {
      const tap = tapOf(e), portrait = e.button === 0 && presses.portrait(tap);
      presses.onMap(e, tap);
      // Un doigt de plus, le premier fût-il sur l'interface : le geste zoome ou déplace, il ne trace ni ne choisit rien.
      if (!e.isPrimary || presses.through(tap) || portrait) {
        dropGesture();
        // Double-clic dont le premier appui a replié le portrait : il centre la vue, comme sur lui.
        if (portrait && presses.through(tap) && selected !== null) actionsRef.current?.focusPawn(selected);
        return;
      }
      const tile = renderer.pickTile(e.clientX, e.clientY);
      // Maj + glisser gauche en mode Sélection : rectangle multi-colons plutôt
      // que panoramique (`AGENTS.md`) ; sans Maj, le glisser gauche continue
      // de déplacer la caméra comme avant (`setLeftDragPans` seul décide).
      const rectSelect = toolRef.current === "select" && e.button === 0 && e.shiftKey;
      down = { x: e.clientX, y: e.clientY, button: e.button, tile, rectSelect };
      // La souris peut se relever hors de la carte ; le doigt, lui, y reste rattaché.
      setTracing(e.pointerType !== "mouse");
      if (rectSelect) renderer.setPanSuspended(true);
      if (tile && e.button === 0 && (rectSelect || toolRef.current !== "select")) {
        renderer.setDragRect({ x0: tile.x, y0: tile.y, x1: tile.x, y1: tile.y }, rectSelect ? SELECT_RECT_COLOR : toolColor());
      }
    });
    on(host, "pointermove", (e: PointerEvent) => {
      const tile = renderer.pickTile(e.clientX, e.clientY);
      renderer.setHover(tile);
      if (down && down.button === 0 && down.tile && tile && (down.rectSelect || toolRef.current !== "select")) {
        renderer.setDragRect(
          { x0: down.tile.x, y0: down.tile.y, x1: tile.x, y1: tile.y },
          down.rectSelect ? SELECT_RECT_COLOR : toolColor(),
        );
      }
    });
    on(host, "pointerup", (e: PointerEvent) => {
      if (!down) return;
      const start = down;
      down = null;
      setTracing(false);
      renderer.setDragRect(null);
      if (start.rectSelect) renderer.setPanSuspended(false);
      if (!live()) return;
      const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y) > tapSlop(e.pointerType);
      // Outil de débogage « Mettre le feu » : prend la main sur le clic quel
      // que soit l'outil courant, puis se désarme (mission incendies §4).
      // Clic droit : annule sans rien émettre, comme le reste des outils.
      if (pickCamp.current) {
        if (!moved && start.button === 0 && start.tile) pickCamp.current(start.tile);
        if (!moved && start.button === 2) pickCamp.current(null);
        return;
      }
      if (igniteArmedRef.current) {
        if (start.button === 0) {
          if (!moved && start.tile) issue(encodeIgnite(start.tile.x, start.tile.y));
          setIgniteArmed(false);
        } else if (start.button === 2) {
          setIgniteArmed(false);
        }
        return;
      }
      if (start.rectSelect) {
        // Les colons (faction 0, pas de bête) dont la case tombe dans le
        // rectangle remplacent la sélection courante. Un glisser sans colon
        // dedans ne vide pas la sélection en cours (comme un clic à vide en
        // mode outil ne fait rien).
        if (start.tile) {
          const end = renderer.pickTile(e.clientX, e.clientY) ?? start.tile;
          const ids = selectInRect(pawnsForSelect(), { x0: start.tile.x, y0: start.tile.y, x1: end.x, y1: end.y });
          if (ids.length > 0) applySelection(ids);
        }
        return;
      }
      if (toolRef.current !== "select") {
        if (start.button === 0 && start.tile) {
          const end = renderer.pickTile(e.clientX, e.clientY) ?? start.tile;
          applyTool({
            x0: Math.min(start.tile.x, end.x),
            y0: Math.min(start.tile.y, end.y),
            x1: Math.max(start.tile.x, end.x),
            y1: Math.max(start.tile.y, end.y),
          });
        } else if (start.button === 2 && !moved) {
          setTool("select");
        }
        return;
      }
      if (moved) return;
      if (start.button === 0) {
        const picked = renderer.pickPawn(e.clientX, e.clientY);
        if (e.shiftKey) {
          // Maj + clic dans le vide : rien à ajouter ni retirer, on ne vide
          // pas la sélection en cours.
          if (picked !== null) applySelection(toggle(selection, picked));
        } else {
          inspectClick(renderer.pickTile(e.clientX, e.clientY), picked);
        }
      } else if (start.button === 2 && selection.length > 0 && selected !== null) {
        const colonists = selection.filter((id) => factionOf(id) === FACTION_COLONY && !isLivestockId(id));
        if (colonists.length > 1) {
          // Plusieurs colons sélectionnés : une cible ennemie (ou une bête) les
          // envoie tous l'attaquer ; sinon chacun vers sa propre case autour de
          // celle visée (`spreadTargets`), pour ne pas s'empiler dessus.
          const target = renderer.pickPawn(e.clientX, e.clientY);
          const targetFaction = target !== null ? factionOf(target) : -1;
          const canAttack = targetFaction === FACTION_RAIDER || targetFaction === FACTION_ANIMAL;
          if (target !== null && canAttack) {
            for (const id of colonists) issue(encodeAttack(id, target));
          } else {
            const tile = renderer.pickTile(e.clientX, e.clientY);
            if (tile) {
              const targets = spreadTargets(tile, colonists.length, isFreeTile);
              for (let i = 0; i < colonists.length; i++) {
                const dest = targets[i] ?? tile;
                issue(encodeMoveTo(colonists[i], dest.x, dest.y));
              }
            }
          }
        } else {
          // Un seul colon (ou une sélection à un seul pawn, quel qu'il soit) :
          // comportement inchangé. Clic droit sur un ennemi ou un animal, avec
          // un colon sélectionné : ordre d'attaque. Sinon : déplacement (une
          // bête sélectionnée ne reçoit pas d'ordre d'attaque, le sim
          // l'ignorerait de toute façon).
          const target = renderer.pickPawn(e.clientX, e.clientY);
          const targetFaction = target !== null ? factionOf(target) : -1;
          const canAttack =
            factionOf(selected) !== FACTION_ANIMAL &&
            (targetFaction === FACTION_RAIDER || targetFaction === FACTION_ANIMAL);
          if (target !== null && canAttack) {
            issue(encodeAttack(selected, target));
          } else {
            const tile = renderer.pickTile(e.clientX, e.clientY);
            if (tile) issue(encodeMoveTo(selected, tile.x, tile.y));
          }
        }
      }
    });
    on(host, "pointerleave", () => renderer.setHover(null));
    on(host, "contextmenu", (e: MouseEvent) => e.preventDefault());
    on(window, "keydown", (e: KeyboardEvent) => {
      if (isTextEntry(e.target)) return;
      if (e.target instanceof HTMLElement && e.target.closest("button, summary, [role=button]") && (e.code === "Space" || e.key === "Enter")) return;
      if (e.code === "Space") {
        // Pas de pause en multi : l'horloge du serveur ne s'arrête jamais.
        if (!isMulti) setPause(!paused);
        e.preventDefault();
        return;
      }
      const k = e.key.toUpperCase();
      if ((e.metaKey || e.ctrlKey) && k === KEY.selectAll) {
        // Ctrl/Cmd + A : tous les colons de la colonie (faction 0, pas de bête).
        e.preventDefault();
        const ids: number[] = [];
        for (let o = 0; o + PAWN_STRIDE <= curPawns.length; o += PAWN_STRIDE) {
          const id = curPawns[o];
          if (curPawns[o + 10] === FACTION_COLONY && !isLivestockId(id)) ids.push(id);
        }
        applySelection(ids);
        return;
      }
      if (e.metaKey || e.ctrlKey) return;
      if (k === "H") {
        // La touche H bascule la chasse quand un animal est sélectionné ;
        // sinon elle garde son sens historique (outil Récolter). Voir
        // `hKeyAction`, testé sans DOM dans `terrain.test.ts`.
        const animal = animalOf(selected);
        if (hKeyAction(animal ? animal.species : -1) === "hunt" && selected !== null && animal !== null) {
          issue(encodeHunt(selected, !animal.hunted));
        } else {
          setTool("harvest");
        }
        return;
      }
      const toolHit = TOOLS.find((t) => t.key === k);
      if (toolHit) {
        setTool(toolHit.id);
        return;
      }
      if (k === KEY.material) {
        setMaterial(materialRef.current === 0 ? 1 : 0);
        return;
      }
      if (k === KEY.work) {
        setShowWork((v) => !v);
        return;
      }
      if (k === KEY.craft) {
        setShowCraft((v) => !v);
        return;
      }
      if (k === KEY.research) {
        setShowResearch((v) => !v);
        return;
      }
      if (k === KEY.journal) {
        setShowJournal((v) => !v);
        return;
      }
      if (k === KEY.heat) {
        setHeatMode((v) => !v);
        return;
      }
      switch (k) {
        case "Q":
          renderer.rotate(-1);
          break;
        case "E":
          renderer.rotate(1);
          break;
        // Les touches 1 à 5 choisissent la n-ième vitesse de `SOLO_SPEEDS`
        // (×1, ×2, ×3, ×5, ×10) : le rang, pas le multiplicateur — « 5 » pour
        // ×10 tient sur une rangée de chiffres, « 10 » non.
        case "1":
        case "2":
        case "3":
        case "4":
        case "5": {
          const chosen = SOLO_SPEEDS[Number(k) - 1];
          if (!isMulti && chosen !== undefined) {
            selectSpeed(chosen);
          }
          break;
        }
        case "ESCAPE":
          // L'aide se ferme en tout premier (elle recouvre le reste), puis le
          // menu Options : ni l'un ni l'autre n'a bougé l'outil ou la
          // sélection pendant qu'il était ouvert. L'outil « Mettre le feu »
          // désarmé ensuite, avant l'outil courant.
          if (panelRef.current) closePanel();
          else if (igniteArmedRef.current) setIgniteArmed(false);
          else if (toolRef.current !== "select") setTool("select");
          else applySelection([]);
          break;
      }
    });

    // --- Crochet de debug (dev uniquement) : window.__rimlike ---
    if (import.meta.env.DEV) {
      const debug = {
        /**
         * Exécute une méthode de `SimHandle` dans le Worker, ou du
         * `LockstepClient` si elle est préfixée `lockstep.`. Asynchrone :
         * le sim n'est plus sur ce thread.
         */
        rpc: (method: string, ...args: unknown[]) => bridge.rpc(method, ...args),
        /** Même chemin que l'UI. Le tampon est copié : l'appelant garde le sien. */
        issue: (bytes: Uint8Array) => bridge.issue(bytes.slice()),
        /** Scène de test en mémoire : préserve la sauvegarde locale du joueur. */
        loadSnapshot: (bytes: Uint8Array) => {
          if (multi) throw new Error("Chargement de scène réservé au solo");
          loadingSeed = null;
          if (loading) return;
          loading = true;
          loadingAlbum = undefined;
          bridge.load(bytes.slice());
        },
        get frame() {
          return lastFrame;
        },
        get net() {
          return netState;
        },
        renderer,
        setTool,
        setMaterial,
        actions,
        get paused() {
          return paused;
        },
        set paused(v: boolean) {
          setPause(v);
        },
        get speed() {
          return speed;
        },
        set speed(v: number) {
          if (!isMulti) selectSpeed(v);
        },
        get selected() {
          return selected;
        },
        set selected(v: number | null) {
          applySelection(v === null ? [] : [v]);
        },
        /** Sélection courante, ordonnée (`selection.ts`) : copie, jamais la référence interne. */
        get selection() {
          return selection.slice();
        },
        set selection(ids: number[]) {
          applySelection(ids.slice());
        },
        /** Même chose qu'un clic gauche en mode Sélection sur la case `(x, y)` (captures, tests). */
        inspectTile(x: number, y: number) {
          inspectClick({ x, y }, null);
        },
        /** Copie du Journal des événements accumulé depuis le début de la session. */
        eventLog: () => eventLogRef.current.slice(),
      };
      // `WorldScreen` publie `__rimlike.world` de son côté, et l'effet du
      // canevas partagé `__rimlike.gl` : le crochet de la partie ne doit pas
      // les emporter en remplaçant l'objet.
      const hook = window as unknown as { __rimlike?: Record<string, unknown> };
      const world = hook.__rimlike?.world;
      const sharedGl = hook.__rimlike?.gl;
      const entries = debug as unknown as Record<string, unknown>;
      if (world !== undefined) entries.world = world;
      if (sharedGl !== undefined) entries.gl = sharedGl;
      hook.__rimlike = entries;
    }

    /** Fiche d'inspection (`inspect.ts`) d'après les couches et les lectures déjà reçues. */
    const readInspect = (f: FrameMessage): Pick<Stats, "inspect" | "meeting" | "inspecting"> => {
      const target = inspected, map = lastMapRef.current;
      if (target === null || !map) return { inspect: null, meeting: null, inspecting: false };
      const key = targetKey(target);
      if (inspectExtras.key !== key) {
        inspectExtras = { key, values: {} };
        inspectRead = "";
      }
      const layers = { ...map, zones: firstStepsOverlays?.zones ?? null, designations: firstStepsOverlays?.designations ?? null, indoor: lastIndoor, fire: lastFire };
      const inspect = describeTarget(target, layers, f, inspectExtras.values);
      // Pile emportée, arbre abattu, chantier fini : la fiche se referme.
      if (inspect === null) {
        inspected = null;
        renderer.setInspected(null);
      }
      let meeting: Stats["meeting"] = null;
      if (inspect !== null && "x" in target) {
        const { x, y } = target;
        const here = f.gathering[0] === x && f.gathering[1] === y;
        if (here || inspectExtras.values.canGather) {
          meeting = { x, y, here, placed: f.gathering.length > 0,
            present: f.gathering.slice(2).map(id => f.names[id] || "Colon " + id) };
        }
      }
      return { inspect, meeting, inspecting: inspect !== null && inspectRead !== key };
    };

    // --- HUD ---
    interval = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - windowStart) / 1000;
      const fps = Math.round(framesInWindow / dt);
      framesInWindow = 0;
      windowStart = now;
      const f = lastFrame;
      if (f === null) {
        setStats((prev) => ({ ...prev, tps: 0, fps, drawCalls: renderer.drawCalls, lag: netState?.lag ?? 0 }));
        return;
      }
      const hour = formatClock(f.timeOfDay, f.ticksPerDay);
      let info: PawnInfo | null = null;
      let colonists = 0;
      let hostiles = 0;
      let beasts = 0;
      // Sang par id : le panneau Caravane l'affiche pour chaque colon, une
      // recherche linéaire par colon coûterait un balayage de plus par tour.
      const bloodById = new Map<number, number>();
      for (let h = 0; h + HEALTH_STRIDE <= f.health.length; h += HEALTH_STRIDE) {
        bloodById.set(f.health[h], f.health[h + 1] / 10);
      }
      // Arme équipée par id, depuis `frame.weapons` : pas de RPC, c'est déjà là.
      const weaponById = new Map<number, number>();
      for (let w = 0; w + 2 <= f.weapons.length; w += 2) {
        weaponById.set(f.weapons[w], f.weapons[w + 1]);
      }
      // Habit porté par id, depuis `frame.apparel` : même contrat que `weaponById`.
      const apparelById = new Map<number, number>();
      for (let a = 0; a + 2 <= f.apparel.length; a += 2) {
        apparelById.set(f.apparel[a], f.apparel[a + 1]);
      }
      // Traits par id, depuis `frame.traits` (stride 3, `-1` filtré) : même
      // contrat que `weaponById`/`apparelById`, sans RPC.
      const traitsById = new Map<number, number[]>();
      for (let t = 0; t + 3 <= f.traits.length; t += 3) {
        traitsById.set(
          f.traits[t],
          [f.traits[t + 1], f.traits[t + 2]].filter((v) => v >= 0),
        );
      }
      // Espèce et drapeaux par id, depuis `frame.animals` : pas de RPC non
      // plus. Couvre les bêtes sauvages **et** de la colonie (la faction du
      // tampon `pawns` les départage) : jamais `!== 0` sur les drapeaux, la
      // chasse seule n'en vaut plus la valeur entière (`ANIMAL_FLAG`).
      const animalById = new Map<number, { species: number; flags: number }>();
      for (let a = 0; a + ANIMAL_STRIDE <= f.animals.length; a += ANIMAL_STRIDE) {
        animalById.set(f.animals[a], { species: f.animals[a + 1], flags: f.animals[a + 2] });
      }
      const colonistList: CaravanColonist[] = [];
      const colonistBadges: ColonistBadge[] = [];
      for (let o = 0; o + PAWN_STRIDE <= curPawns.length; o += PAWN_STRIDE) {
        const pid = curPawns[o];
        const faction = curPawns[o + 10];
        const hostile = faction === FACTION_RAIDER;
        const isAnimal = faction === FACTION_ANIMAL;
        // Le marchand n'est ni un colon (pas embarquable en caravane, pas de
        // pastille dans `ColonistBar`), ni un ennemi, ni une bête : sa
        // présence se lit à part, dans `frame.traderPresent`.
        const isTrader = faction === FACTION_TRADER;
        // Bête **de la colonie** (faction 0 avec espèce ≥ 0, `sim::livestock`) :
        // ni colon, ni gibier, ni pillard, ni marchand. Comme le marchand, à
        // exclure de chaque compte et de chaque liste de « colons » ci-dessous.
        const isLivestock = faction === FACTION_COLONY && animalById.has(pid);
        if (hostile) hostiles++;
        else if (isAnimal) beasts++;
        else if (!isTrader && !isLivestock) colonists++;
        if (!hostile && !isAnimal && !isTrader && !isLivestock) {
          const flags = curPawns[o + 3];
          const name = f.names[pid] ?? "";
          colonistList.push({
            id: pid,
            name,
            downed: (flags & PAWN_FLAGS.DOWNED) !== 0,
            hp: (curPawns[o + 11] * 100) / HP_MAX,
            blood: bloodById.get(pid) ?? 0,
          });
          const colorHex = PAWN_COLORS[pid % PAWN_COLORS.length];
          colonistBadges.push({
            id: pid,
            name,
            initial: (name || "?").charAt(0).toUpperCase(),
            color: `#${colorHex.toString(16).padStart(6, "0")}`,
            hp: (curPawns[o + 11] * 100) / HP_MAX,
            downed: (flags & PAWN_FLAGS.DOWNED) !== 0,
            sleeping: (flags & PAWN_FLAGS.SLEEPING) !== 0,
            mood: curPawns[o + 6] / 10,
            job: JOB_LABELS[curPawns[o + 7]] ?? "?",
            sick: (sickById.get(pid) ?? 0) > 0,
            traits: traitsById.get(pid) ?? [],
          });
        }
        if (pid !== selected) continue;
        const id = pid;
        const ck = curPawns[o + 8];
        const mood = curPawns[o + 6] / 10;
        let blood = 0;
        let consciousness = 0;
        for (let h = 0; h + HEALTH_STRIDE <= f.health.length; h += HEALTH_STRIDE) {
          if (f.health[h] !== id) continue;
          blood = f.health[h + 1] / 10;
          consciousness = f.health[h + 2];
          break;
        }
        const skills: SkillInfo[] = [];
        if (!hostile && !isAnimal && !isTrader && !isLivestock) {
          for (let s = 0; s + SKILL_STRIDE <= f.skills.length; s += SKILL_STRIDE) {
            if (f.skills[s] !== id) continue;
            for (let w = 0; w < WORK_LABELS.length; w++) {
              const level = f.skills[s + 1 + w * 2];
              const xp = f.skills[s + 1 + w * 2 + 1];
              skills.push({ work: w, level, xp, xpToNext: xpToNext(level) });
            }
            break;
          }
        }
        const animalInfo = animalById.get(id);
        const species = animalInfo?.species ?? -1;
        const flags = animalInfo?.flags ?? 0;
        // Le PV brut se lit sur l'échelle de l'espèce (`Species::max_hp`),
        // pour une bête sauvage comme pour une bête de la colonie — jamais
        // `HP_MAX` (colons, pillards et marchand seulement).
        const maxHp = isAnimal || isLivestock ? (SPECIES_MAX_HP[species] ?? HP_MAX) : HP_MAX;
        info = {
          id,
          name: f.names[id] ?? "",
          tile: { x: Math.floor(curPawns[o + 1] / 256), y: Math.floor(curPawns[o + 2] / 256) },
          hunger: curPawns[o + 4] / 10,
          rest: curPawns[o + 5] / 10,
          mood,
          moodLabel: moodLabel(mood),
          breaking: curPawns[o + 7] === JOB_BREAK,
          hp: (curPawns[o + 11] * 100) / maxHp,
          hostile,
          job: JOB_LABELS[curPawns[o + 7]] ?? "?",
          carrying: ck >= 0 ? `${curPawns[o + 9]} ${ITEM_NAMES[ck]}` : null,
          downed: (curPawns[o + 3] & PAWN_FLAGS.DOWNED) !== 0,
          blood,
          consciousness,
          injuries: selectedInjuriesId === id ? selectedInjuries : [],
          skills,
          weapon: weaponById.get(id) ?? -1,
          apparel: apparelById.get(id) ?? -1,
          traits: traitsById.get(id) ?? [],
          ...(selectedCombatId === id
            ? selectedCombat
            : { meleeLevel: 0, meleeXp: 0, rangedLevel: 0, rangedXp: 0 }),
          comfort: selectedComfortId === id ? selectedComfort : null,
          sickHours: selectedSickId === id ? sickHoursRemaining(selectedSick, f.ticksPerDay) : 0,
          animal: isAnimal,
          species,
          hunted: (flags & ANIMAL_FLAG.Hunted) !== 0,
          tameMarked: (flags & ANIMAL_FLAG.TameMarked) !== 0,
          livestock: isLivestock,
          slaughterMarked: (flags & ANIMAL_FLAG.SlaughterMarked) !== 0,
          trader: isTrader,
          relations: selectedRelationsId === id ? selectedRelations : [],
        };
      }
      // Blessures, compétences de combat et ressenti du colon sélectionné :
      // rafraîchis ici (2 fois par seconde), affichés à la prochaine passe
      // pour ne pas attendre l'aller-retour.
      if (info !== null) {
        if (selectedInjuriesId !== info.id) {
          selectedInjuriesId = info.id;
          selectedInjuries = [];
        }
        if (selectedCombatId !== info.id) {
          selectedCombatId = info.id;
          selectedCombat = { meleeLevel: 0, meleeXp: 0, rangedLevel: 0, rangedXp: 0 };
        }
        if (selectedComfortId !== info.id) {
          selectedComfortId = info.id;
          selectedComfort = null;
        }
        if (selectedSickId !== info.id) {
          selectedSickId = info.id;
          selectedSick = 0;
        }
        if (selectedRelationsId !== info.id) {
          selectedRelationsId = info.id;
          selectedRelations = [];
          // Sélection neuve : on relit tout de suite, pas au bout d'une seconde.
          relationsRefreshedAt = -Infinity;
        }
        const id = info.id;
        void bridge
          .rpc("pawnInjuries", id)
          .then((raw) => {
            if (selectedInjuriesId !== id) return; // sélection changée entre-temps
            const buf = raw as Int32Array;
            const list: InjuryInfo[] = [];
            for (let o = 0; o + 4 <= buf.length; o += 4) {
              list.push({ part: buf[o], severity: buf[o + 1], bleeding: buf[o + 2], tended: buf[o + 3] !== 0 });
            }
            selectedInjuries = list;
          })
          .catch(() => {
            /* colon disparu entre-temps : rien à afficher au prochain tour */
          });
        void bridge
          .rpc("pawnCombatSkills", id)
          .then((raw) => {
            if (selectedCombatId !== id) return; // sélection changée entre-temps
            const buf = raw as Int32Array;
            if (buf.length < 4) return; // id disparu entre-temps
            selectedCombat = { meleeLevel: buf[0], meleeXp: buf[1], rangedLevel: buf[2], rangedXp: buf[3] };
          })
          .catch(() => {
            /* colon disparu entre-temps : rien à afficher au prochain tour */
          });
        void bridge
          .rpc("pawnComfort", id)
          .then((raw) => {
            if (selectedComfortId !== id) return; // sélection changée entre-temps
            selectedComfort = raw as number;
          })
          .catch(() => {
            /* colon disparu entre-temps : rien à afficher au prochain tour */
          });
        void bridge
          .rpc("pawnSick", id)
          .then((raw) => {
            if (selectedSickId !== id) return; // sélection changée entre-temps
            selectedSick = raw as number;
          })
          .catch(() => {
            /* colon disparu entre-temps : rien à afficher au prochain tour */
          });
        // Une fois par seconde seulement (voir la déclaration de
        // `relationsRefreshedAt`), pas au rythme des autres accesseurs ci-dessus.
        if (now - relationsRefreshedAt >= 1000) {
          relationsRefreshedAt = now;
          void bridge
            .rpc("pawnOpinions", id)
            .then((raw) => {
              if (selectedRelationsId !== id) return; // sélection changée entre-temps
              selectedRelations = sortOpinions(decodeOpinions(raw as Int32Array));
            })
            .catch(() => {
              /* colon disparu entre-temps : rien à afficher au prochain tour */
            });
        }
      } else {
        selectedInjuriesId = null;
        selectedInjuries = [];
        selectedCombatId = null;
        selectedComfortId = null;
        selectedSickId = null;
        selectedRelationsId = null;
        selectedRelations = [];
      }
      // Fiche d'inspection : relue à la cadence du HUD, plus quelques accesseurs
      // en lecture seule par RPC, affichés à la passe suivante. Les premiers le
      // sont dès qu'ils ont tous répondu : la fiche prend aussitôt sa hauteur.
      const map = lastMapRef.current;
      const fiche = readInspect(f);
      if (inspected !== null && fiche.inspect !== null) {
        const target = inspected;
        const key = targetKey(target);
        const reads: Promise<void>[] = [];
        const remember = (field: keyof InspectExtras) => (raw: unknown) => {
          if (inspectExtras.key !== key) return; // cible changée entre-temps
          inspectExtras = { key, values: { ...inspectExtras.values, [field]: raw as number } };
        };
        const ignore = () => {
          /* cible disparue entre-temps : la fiche garde sa dernière valeur */
        };
        if (target.kind === "item") {
          reads.push(bridge.rpc("itemFreshness", target.id).then(remember("freshness")).catch(ignore));
          reads.push(bridge.rpc("itemReservedBy", target.id).then(remember("reservedBy")).catch(ignore));
        } else if ("x" in target) {
          reads.push(bridge.rpc("canGather", target.x, target.y).then(remember("canGather")).catch(ignore));
          reads.push(bridge.rpc("tileTemperature", target.x, target.y).then(remember("temperature")).catch(ignore));
          if (target.kind === "feature") reads.push(bridge.rpc("cropGrowth", target.x, target.y).then(remember("growth")).catch(ignore));
        }
        if (fiche.inspecting) void Promise.all(reads).then(() => {
          // Fiche fermée, autre case, ou déjà complète : la passe suivante du HUD suffit.
          if (disposed || lastFrame === null || inspected === null || targetKey(inspected) !== key || inspectRead === key) return;
          inspectRead = key;
          const complete = readInspect(lastFrame);
          setStats((prev) => ({ ...prev, ...complete }));
        });
      }
      // Pastille « malade » de la barre des colons : un `pawnSick` par colon
      // vivant, comme les autres accesseurs ponctuels ci-dessus (pas dans le
      // tampon `pawns`, `PAWN_STRIDE` ne bouge pas). Rafraîchi ici, affiché à
      // la prochaine passe du HUD (500 ms), sans bloquer `setStats` en attendant.
      for (const c of colonistList) {
        const pid = c.id;
        void bridge
          .rpc("pawnSick", pid)
          .then((raw) => sickById.set(pid, raw as number))
          .catch(() => {
            /* colon disparu entre-temps : la pastille garde sa dernière valeur connue */
          });
      }
      // Pastille de fraîcheur du HUD stock : un toast discret la première
      // fois qu'un genre périssable passe sous 20 % (`freshnessLevel`), pas
      // un par demi-seconde tant que ça dure (voir `lowFreshnessActive`).
      const lowFreshness = f.foodFreshness.some((v) => v >= 0 && freshnessLevel(v) === "bad");
      if (lowFreshness && !lowFreshnessActive) {
        lowFreshnessActive = true;
        pushToast("Des vivres vont se perdre");
      } else if (!lowFreshness) {
        lowFreshnessActive = false;
      }
      // Mini-carte : pawns, feu et rectangle de vue, à la cadence du HUD
      // seulement (jamais à chaque frame, voir l'en-tête de `Minimap.tsx`).
      minimapRef.current?.update(curPawns, f.animals, lastFire, renderer.viewBounds());
      // Le décalage de départ vient du sim (la partie commence au matin).
      const clockOffsetTicks = (f.timeOfDay - f.tick % f.ticksPerDay + f.ticksPerDay) % f.ticksPerDay;
      // Onglet masqué : rien n'est encore apparu, un avis neuf attend le retour du joueur.
      if (!document.hidden) showSent(sentRef.current = aidTimer.age(sentRef.current, f.tick, now));
      setStats({
        tick: f.tick,
        day: gameDay(f.tick, f.ticksPerDay, clockOffsetTicks),
        hour,
        hash: lastHash,
        // Ticks par seconde mesurés dans le Worker, images par seconde ici.
        tps: f.tps,
        fps,
        // Échantillonné à la cadence du HUD (voir `Renderer.drawCalls`), jamais par frame.
        drawCalls: renderer.drawCalls,
        speed,
        paused,
        weather: f.weather,
        season: f.season,
        biome: f.biome,
        dayOfYear: f.dayOfYear,
        yearDays: f.yearDays,
        temperature: f.temperature,
        temperatureNotice: thermometer.read(f, now),
        stored: Array.from(f.stored),
        shelterPlans: hasShelterPlans(f.blueprints),
        hasCrops: Boolean(firstStepsOverlays?.zones.includes(ZONE.Growing) || map?.features.includes(FEATURE.Crop) || map?.features.includes(FEATURE.CropRipe)),
        workSkills: f.skills,
        blueprints: f.blueprints.length / BLUEPRINT_STRIDE,
        colonists,
        hostiles,
        beasts,
        selected: info,
        selection: selection.slice(),
        ...fiche,
        priorities: Array.from(f.priorities),
        names: f.names,
        colonistList,
        colonistBadges,
        departures: f.departures,
        lag: f.lag,
        craftTargets: Array.from(f.craftTargets),
        hasCraftingSpot: craftingSpotCount > 0,
        hasResearchBench: researchBenchCount > 0,
        hasForge: forgeCount > 0,
        ticksPerDay: f.ticksPerDay,
        clockOffsetTicks,
        difficulty: f.difficulty,
        wealth: f.wealth,
        story: f.story, deferredPaving: f.deferredPaving,
        aidStatus: f.aidStatus,
        contract: f.contract,
        storyNotes: f.storyNotes,
        reunion: f.reunion, stars: f.stars, lesson: f.lesson,
        harvestMeal: f.harvestMeal,
        missedMeal: f.missedMeal,
        frost: f.frost,
        beacon: f.beacon,
        traveler: f.traveler,
        witnesses: f.witnesses,
        raidStatus: Array.from(f.raidStatus),
        foodShortage: Array.from(f.foodShortage),
        hasCarcass: f.hasCarcass,
        spotPlan: craftingPlan(f.blueprints),
        traderPresent: f.traderPresent,
        traderLeavesIn: f.traderLeavesIn,
        traderOffers: Array.from(f.traderOffers),
        buyPrices: Array.from(f.buyPrices),
        foodFreshness: Array.from(f.foodFreshness),
        researchState: Array.from(f.researchState),
        fireCount: f.fireCount,
        livestockCount: f.livestockCount,
        goodwill: Array.from(f.goodwill),
        lastRaidFaction: f.lastRaidFaction,
      });
    }, 500);

    return () => {
      disposed = true;
      audio.current?.stop();
      cancelAnimationFrame(raf);
      clearInterval(interval);
      for (const t of toastTimers) clearTimeout(t);
      for (const c of cleanups) c();
      // Salle quittée pendant la coupure, ou « Réessayer » : la connexion suivante ne saura rien de ces ordres.
      if (netState?.atRisk) {
        keepDoubt(netState.atRisk);
        // Dans le même rendu : la carte de connexion additionne les deux comptes.
        setNet(null);
      }
      // Fermeture propre de la salle : dernière chance de remonter la
      // réputation avant que `dispose()` ne termine le Worker (§14.4).
      bridge.leave();
      bridge.dispose();
      // Rend les ressources de cet écran, **pas** le contexte partagé : c'est
      // `release` qui décompte, et il ne détruit jamais le renderer.
      renderer.dispose();
      gl.release();
      actionsRef.current = null;
      rendererRef.current = null;
      glRef.current = null;
      bridgeRef.current = null;
      dispatcherRef.current = null;
      isHostRef.current = false;
      // Une carte neuve (nouvelle partie, nouvelle salle) n'a pas encore de
      // `map` : la mini-carte ne doit pas repeindre celle de la partie d'avant
      // (voir l'effet `[running]` juste avant le `return` du composant).
      lastMapRef.current = null;
      refreshFirstStepsRef.current = null;
    };
  }, [session]);

  /**
   * Mode chaleur (touche I, bouton « Chaleur ») : colore les cases par
   * température. `tileTemperatures()` scrute toute la grille côté sim (16 384
   * appels WASM sur 128×128) : on ne l'appelle qu'à ce rythme (2×/s), et
   * seulement pendant que le mode est actif — jamais à chaque frame.
   */
  useEffect(() => {
    rendererRef.current?.setHeatMode(heatMode);
    if (!heatMode) return;
    let cancelled = false;
    const poll = () => {
      const bridge = bridgeRef.current;
      if (bridge === null || cancelled) return;
      void bridge
        .rpc("tileTemperatures")
        .then((raw) => {
          if (cancelled || !(raw instanceof Int32Array)) return;
          rendererRef.current?.setHeatData(raw);
        })
        .catch(() => {
          // Worker fermé ou partie pas encore démarrée : on retentera au prochain battement.
        });
    };
    poll();
    const id = window.setInterval(poll, 500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [heatMode]);

  /**
   * Itinéraire prévisualisé vers la destination retenue. `findRoute` est le
   * même code que le serveur (`packages/world`) : l'estimation affichée est la
   * bonne, mais c'est la route calculée côté serveur qui voyagera.
   */
  const caravanRoute = useMemo(() => {
    if (globe === null || roomTile === null || caravanTo === null) return null;
    if (globe.tiles[roomTile] === undefined || globe.tiles[caravanTo] === undefined) return null;
    return findRoute(globe, roomTile, caravanTo);
  }, [globe, roomTile, caravanTo]);

  const caravanDestination: CaravanDestination | null =
    globe === null || caravanTo === null || globe.tiles[caravanTo] === undefined
      ? null
      : {
          tile: caravanTo,
          biome: BIOME_NAMES[globe.tiles[caravanTo].biome],
          hours: caravanRoute?.hours ?? null,
          steps: caravanRoute?.tiles.length ?? 0,
          ownerName: worldNet?.settlements.find((s) => s.tile === caravanTo)?.ownerName ?? null,
        };

  /**
   * Forme une caravane : la destination entre dans la file de l'expéditeur
   * **avant** la commande, l'ordre des deux files devant coïncider (le serveur
   * garantit l'ordre des commandes, `docs/protocol.md` §5).
   */
  /**
   * Règle l'objectif de fabrication d'une arme (`render/terrain.ts::WEAPON_NAMES`).
   * Borné à 0..20 par le panneau (`clampCraftTarget`) : le sim, lui, accepte
   * n'importe quel entier.
   */
  const setCraftTarget = (kind: number, target: number) => {
    bridgeRef.current?.issue(encodeSetCraftTarget(kind, clampCraftTarget(target)));
  };

  /**
   * Choisit la technologie cherchée (`ResearchPanel`, clic sur une ligne non
   * acquise), ou l'arrête (255, bouton « Arrêter »). Le sim ignore en silence
   * une technologie déjà acquise ou un numéro invalide.
   */
  const setResearch = (tech: number) => {
    bridgeRef.current?.issue(encodeSetResearch(tech));
  };

  /**
   * Propose un troc au marchand présent (`TradePanel`). Le panneau ne
   * prévalide que pour prévenir : le sim est seul juge (`crates/sim/src/trade.rs`)
   * et refuse en silence un troc mal formé.
   */
  const proposeTrade = (give: number, giveCount: number, take: number, takeCount: number) => {
    bridgeRef.current?.issue(encodeTrade(give, giveCount, take, takeCount));
  };

  /**
   * Offre un tribut à une faction PNJ (`FactionsPanel`). Le sim est seul juge
   * (`crates/sim/src/factions.rs`) et ignore en silence un tribut mal formé ;
   * `giftGain` du panneau n'est qu'une estimation.
   */
  const giftFaction = (faction: number, kind: number, count: number) => {
    bridgeRef.current?.issue(encodeGift(faction, kind, count));
  };

  const formCaravan = (
    pawnIds: readonly number[],
    items: readonly (readonly [number, number])[],
    toTile: number,
    onDispatched?: (departure: DispatchedDeparture) => void,
  ): boolean => {
    const dispatcher = dispatcherRef.current;
    const bridge = bridgeRef.current;
    if (dispatcher === null || bridge === null || roomTile === null) return false;
    // Le serveur refuse une caravane qui n'irait nulle part (`caravan_same_tile`),
    // et les colons seraient déjà sortis de la carte : mieux vaut ne rien former.
    if (toTile === roomTile) return false;
    dispatcher.planDestination(toTile, (departure) => {
      worldToast(`Caravane en route vers la case ${departure.toTile}`);
      onDispatched?.(departure);
    });
    bridge.issue(
      encodeFormCaravan(
        [...pawnIds],
        items.map(([kind]) => kind),
        items.map(([, count]) => count),
      ),
    );
    return true;
  };

  /** Le crochet de dev : tout le flux, sans souris. */
  const sendCaravanOrder = (order: CaravanOrder): Promise<DispatchedDeparture> =>
    new Promise((resolve, reject) => {
      if (roomTile === null) {
        reject(new Error("aucune colonie du monde en cours : il faut être dans une salle tile-N"));
        return;
      }
      if (!isHostRef.current) {
        reject(new Error("seul l'hôte de la salle expédie les caravanes (docs/protocol.md §12.7)"));
        return;
      }
      // Vérifié ici plutôt qu'attendu du serveur : sans route, les colons
      // seraient sortis de la carte pour un convoi que le serveur refuse.
      if (globe !== null && findRoute(globe, roomTile, order.toTile) === null) {
        reject(new Error(`aucune route terrestre entre les cases ${roomTile} et ${order.toTile}`));
        return;
      }
      if (!formCaravan(order.pawnIds, order.items, order.toTile, resolve)) {
        reject(new Error("destination invalide, ou Worker de simulation pas prêt"));
      }
    });

  /**
   * Touche V : ouvrir ou fermer le panneau Caravane. Échap : sortir du mode
   * « choisir la case d'arrivée ». Écouteur à part de celui de la partie, dont
   * les fermetures sont figées à la création de la session.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTextEntry(e.target)) return;
      if (e.metaKey || e.ctrlKey) return;
      const k = e.key.toUpperCase();
      if (comparison) {
        if (k === "ESCAPE") compare(null);
        return;
      }
      if (k === "ESCAPE" && caravanPicking) {
        setCaravanPicking(false);
        return;
      }
      if (k === KEY.caravan && roomTile !== null) {
        setCaravanOpen((open) => !open);
        setCaravanPicking(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [caravanPicking, roomTile, comparison]);

  /** Quitter la salle referme le panneau : il parle d'une colonie précise. */
  useEffect(() => {
    if (roomTile === null) {
      setCaravanOpen(false);
      setCaravanPicking(false);
      compare(null);
      setCaravanTo(null);
    }
  }, [roomTile]);

  /**
   * Touche `?` ou `F1` : ouvre ou ferme l'aide des raccourcis, à tout moment
   * (accueil, lobby, écran Monde ou en partie) — écouteur à part de celui de
   * la partie, comme la touche `V` ci-dessus, puisqu'elle n'a besoin d'aucun
   * état de sim. `Échap` la ferme ; en partie, le gestionnaire de `keydown`
   * de la partie s'en charge aussi en priorité (voir `showHelpRef`), ce
   * doublon est sans effet (`setShowHelp(false)` deux fois de suite).
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTextEntry(e.target)) return;
      if (e.metaKey || e.ctrlKey) return;
      if (e.key === KEY.helpAlt || e.key === KEY.help) {
        e.preventDefault();
        setShowHelp(!showHelpRef.current);
        return;
      }
      if (e.key.toUpperCase() === "ESCAPE" && showHelpRef.current) {
        setShowHelp(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /**
   * Le marchand reprend la route ou meurt (`frame.traderPresent` passe à −1,
   * §4 de la mission) : le panneau Troc n'a plus personne à qui parler, il se
   * ferme avec un message bref plutôt que de disparaître sans un mot.
   */
  useEffect(() => {
    if (stats.traderPresent < 0 && showTrade) {
      setShowTrade(false);
      setNotice("Le marchand est parti");
      const t = window.setTimeout(() => setNotice(null), 1800);
      return () => window.clearTimeout(t);
    }
  }, [stats.traderPresent, showTrade]);

  const sel = stats.selected;
  const diner = sel && !sel.hostile ? sel.id : undefined;
  const { urgent, alert: emergency, selected: aid = new Uint32Array() } = overview ?? {};
  const [preview, setPreview] = useState<number>();
  const patient = activePanel === null && stats.selection.length === 1 && sel && !sel.hostile && !sel.animal && !sel.trader && !sel.livestock ? sel.id : undefined;
  useEffect(() => {
    setOverview(undefined);
    setPreview(undefined);
    if (!session) return;
    let disposed = false;
    let timer: number;
    const inspect = async () => {
      const row = await bridgeRef.current?.rpc("aidOverview", patient).catch(() => undefined) as ReturnType<SimHandle["aidOverview"]> | undefined;
      if (disposed) return;
      setOverview(row?.alert || row?.selected?.length ? row : undefined);
      timer = window.setTimeout(inspect, row?.alert || row?.selected?.length ? 100 : 250);
    };
    void inspect();
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [patient, session, aidRevision]);
  const [aidSerial, seen, aidState, bleed] = aid;
  const helpers = useMemo(() => aidRows(aid), [aid]);
  const rescue = useMemo(() => emergency?.[2] === 3 ? aidRows(emergency) : [], [emergency]);
  const faster = rescue.slice(1).find(h => h.reason === 0);
  function supportRisk(id: number, job: number) {
    const cost = job === 12 ? "quitte le combat" : job === 0 ? "part en renfort" : "interrompt son activité";
    return stats.names[id] + " " + cost + " et risque de rester à portée sans se défendre.";
  }
  const support = emergency?.[2] === 5 ? aidRows(emergency).find(h => h.reason === 0) : undefined;
  function sendSupport(row: Uint32Array, id: number, h: typeof helpers[number], meet = false) {
    if (!decide(aidPage(row), supportName(id, h, meet), () => encodeMedicSupport(row, id, h, meet), { patient: id, medic: h.id })) return;
    closePanel();
    setReliefOpen(false);
    setButcherOpen(false);
    actionsRef.current?.selectPawn(id);
  }
  const route = helpers.find(h => h.id === preview) ?? helpers[0];
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || !route) return;
    renderer.setAidRoute(route.points, route.cover || route.points.length / 2, true);
    return () => renderer.setAidRoute(new Uint32Array(), 0);
  }, [route]);
  const aidLog = eventLogRef.current.filter(e => e.kind === 57 && e.arg === patient).slice(-3);
  const [foodAccess, setFoodAccess] = useState<number[]>([]);
  const [portion, setPortion] = useState<number[]>([]);
  useEffect(() => {
    setPortion([]);
    setFoodAccess([]);
    if (diner === undefined || !session) return;
    let disposed = false;
    let timer: number;
    const inspect = async () => {
      const row = await bridgeRef.current?.rpc("mealReview", diner).catch(() => undefined) as
        { plan: Uint32Array; access: Uint32Array } | undefined;
      if (disposed) return;
      setPortion(Array.from(row?.plan ?? []));
      setFoodAccess(Array.from(row?.access ?? []));
      timer = window.setTimeout(inspect, 400);
    };
    void inspect();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [diner, session]);
  const [mealState, , beneficiary, , , food, amount, foodX, foodY, distance, fresh] = portion;
  const mealLog = diner === undefined ? [] : eventLogRef.current.filter(e => e.kind === 56 && e.arg === diner).slice(-3);
  const supplies = summarizeFood(foodAccess);
  const mealStatus = [
    "", "Portion disponible", "Réservée · en route", "Remise · en attente du repas",
    "Réservée · repas autonome", "Pile introuvable", "Pas faim",
    "Retrait en cours pour " + (stats.names[portion[1]] ?? "un autre colon"), "Indisponible pour le retrait",
    "Aucun aliment au sol", "Aucune part libre", supplies.units ? "Recherche limitée à 8 piles · autre trajet possible" : "Aucun trajet actuel vers les parts libres",
    "En route vers la pile", "Repas en chemin",
  ][mealState];
  const idle = sel && sel.job === JOB_LABELS[0]
    ? idleContext(sel.id, stats.colonistBadges, stats.raidStatus[0])
    : null;
  /**
   * Plusieurs colons sélectionnés (Maj + clic, rectangle, Ctrl/Cmd + A) : le
   * panneau détaillé d'un seul pawn cède la place à la liste courte, plus bas.
   */
  const multiSelection = stats.selection.length > 1;
  // Saison affichée « j.X/Y » : X = jour dans la saison (1-indexé, comme
  // `stats.day`), Y = longueur d'une saison (`sim::climate::SEASON_DAYS`).
  const seasonDays = Math.max(1, Math.floor(stats.yearDays / 4));
  const dayInSeason = (stats.dayOfYear % seasonDays) + 1;
  const raid = raidNotice(stats.raidStatus, stats.ticksPerDay);
  const [hungryId, reserved, gameId, helped, prey, tired] = stats.foodShortage;
  const [, , , helper, previousJob, approach, butcher, opinion] = offer;
  const [phase, , , cook, sx, sy, task, outward, back, cx, cy, corpse] = cut;
  const plan = stats.spotPlan;
  const [advice, setAdvice] = useState<number[]>([]);
  const [rations, setRations] = useState<number[]>([]);
  const [kitchen, setKitchen] = useState<number[]>([]);
  useEffect(() => {
    if (activePanel !== "stock" || !session) {
      setAdvice([]);
      setRations([]);
      setKitchen([]);
      return;
    }
    let disposed = false;
    let timer: number;
    const inspect = async () => {
      const result = await bridgeRef.current?.rpc("kitchen").catch(() => undefined) as Uint32Array | undefined;
      const policy = await bridgeRef.current?.rpc("rations").catch(() => undefined) as Uint32Array | undefined;
      const hint = await bridgeRef.current?.rpc("rationAdvice").catch(() => undefined) as Uint32Array | undefined;
      if (disposed) return;
      setAdvice(Array.from(hint ?? []));
      setRations(Array.from(policy ?? []));
      setKitchen(Array.from(result ?? []));
      timer = window.setTimeout(inspect, 400);
    };
    void inspect();
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [activePanel, session]);
  const lastCut = butcherOpen ? eventLogRef.current.slice().reverse().find(e => e.kind === 55) : undefined;
  useEffect(() => {
    if (!butcherOpen || !session || activePanel !== null || reliefOpen) {
      setButcherOpen(false);
      setCut([]);
      return;
    }
    let disposed = false;
    let timer: number;
    const inspect = async () => {
      const result = await bridgeRef.current?.rpc("butcherOffer").catch(() => undefined) as Uint32Array | undefined;
      if (disposed) return;
      setCut(Array.from(result ?? []));
      timer = window.setTimeout(inspect, 400);
    };
    void inspect();
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setButcherOpen(false); };
    window.addEventListener("keydown", escape);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.removeEventListener("keydown", escape);
    };
  }, [butcherOpen, session, activePanel, reliefOpen]);
  const canRelieve = butcher !== undefined && butcher !== 0xffffffff;
  useEffect(() => {
    if (!reliefOpen || helped === undefined || activePanel !== null || !session) {
      setReliefOpen(false);
      setOffer([]);
      return;
    }
    let disposed = false;
    const inspect = async () => {
      const result = await bridgeRef.current?.rpc("reliefOffer").catch(() => undefined) as Uint32Array | undefined;
      if (disposed) return;
      if (!result || result[0] !== helped || result[1] !== prey) setReliefOpen(false);
      else setOffer(Array.from(result));
    };
    void inspect();
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReliefOpen(false);
    };
    window.addEventListener("keydown", escape);
    const timer = window.setInterval(inspect, 1000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener("keydown", escape);
    };
  }, [reliefOpen, helped, prey, activePanel, session]);
  /** Un seul choix par page : le moteur garde le premier reçu, en pause comme en marche. */
  const decide = (page: string, choice: string, order: () => Uint8Array, aim?: AidAim): boolean => {
    const tick = albumFrame.current?.tick ?? stats.tick;
    if (awaiting(sentRef.current[page], tick)) return false;
    showSent(sentRef.current = recordSent(sentRef.current, page, { choice, tick, aid: aim && { ...aim, order: ++aidOrders.current } }));
    if (aim) bridgeRef.current?.issueAid(order(), aidOrders.current);
    else bridgeRef.current?.issue(order());
    return true;
  };
  const sentOn = (page: string) => {
    const sent = sentChoices[page];
    return awaiting(sent, stats.tick) ? sentLine(stats.paused, sent.choice, !!net?.atRisk) : undefined;
  };
  const supportName = (id: number, h: { id: number }, meet: boolean) =>
    meet ? aidPhrase.meet(stats.names[id], stats.names[h.id]) : aidPhrase.treat(stats.names[h.id], stats.names[id]);
  /** Bouton d'un ordre de secours. Celui qui est parti le dit à sa place, les autres attendent, comme celui de la page `after`. */
  const aidButton = (page: string, choice: string, send: () => void, label: ReactNode, className = "portion-go", after = page) => {
    const sent = sentOn(page);
    return <button className={className} aria-live="polite" disabled={(sent ?? sentOn(after)) !== undefined} onClick={send}>
      {sent && sentChoices[page]?.choice === choice ? <span className="aid-sent">{sent}</span> : label}
    </button>;
  };
  const replaceButton = (row: Uint32Array, id: number, owner: number, h: typeof helpers[number], label: ReactNode, className?: string) => {
    const page = aidPage(row), choice = aidPhrase.replace(stats.names[h.id], stats.names[owner], stats.names[id]);
    return aidButton(page, choice, () => decide(page, choice, () => encodeReplaceMedic(row[0], row[1], id, owner, h), { patient: id, medic: h.id }), label, className);
  };
  const firstAidButton = (h: typeof helpers[number]) => {
    const cancel = aidState === 2, page = aidPage(aid, cancel ? h.id : undefined);
    const choice = cancel ? aidPhrase.cancel(stats.names[h.id]) : supportName(patient!, h, false);
    // Annuler puis envoyer passe dans la même pause. L'inverse non : l'ordre déjà parti périme l'annulation, qui l'attend.
    return aidButton(page, choice, () => decide(page, choice, () => encodeFirstAid(aidSerial, seen, patient!, h.id, h.job, cancel),
      { patient: patient!, medic: h.id, cancel }), cancel ? "Annuler l’ordre" : "Envoyer " + stats.names[h.id], undefined, aidPage(aid));
  };
  const aidLost = aidLapsed(sentChoices, stats.tick);
  // Fiche trop basse : l'avis se resserre, puis la quitte. Il ne revient pas en arrière avant la fin du dernier : il
  // clignoterait, et « Détails » se refermerait sous le doigt à chaque ordre qui arrive ou expire.
  if (!aidLost.length && tight.level) setTight({ key: "", level: 0 });
  const lostKey = [patient, window.innerWidth, window.innerHeight].join(" ");
  const lostLevel = tight.key === lostKey ? tight.level : 0;
  const lostNotice = patient !== undefined && <AidUnconfirmed lost={aidLost} patient={patient} names={stats.names}
    medic={aidState === 2 || aidState === 3 ? helpers[0]?.id : undefined}
    level={lostLevel} last={compact ? IN_ROW - 1 : IN_ROW} onTight={() => setTight({ key: lostKey, level: lostLevel + 1 })} />;
  const reunionPage = "reunion " + reunion[0];
  const starsPage = ["stars", stars[0], stars[18]].join(" ");
  const lessonPage = ["lesson", lesson[0], lesson[15]].join(" ");
  /** Une page par bête : pendant l'attente, elle bouge et la pile proposée avec elle, sans offrir un second rangement. */
  const mealPage = "meal " + meal[0];
  const basketPage = "basket " + basket[0];
  const frostPage = ["frost", stats.frost[0], stats.frost[24]].join(" ");
  const beaconPage = ["beacon", stats.beacon[0], stats.beacon[6]].join(" ");
  const storyPage = (returning ? "reprise " : "story ") + page[1] + page[0];
  const storySent = sentChoices[storyPage];
  const travelerPage = ["traveler", travelerVisit, stats.traveler[0]].join(" ");
  const decideRelief = (accept: boolean) => {
    bridgeRef.current?.issue(encodeRelieve(helped, helper, prey, previousJob, accept));
    setReliefOpen(false);
    if (accept) {
      actionsRef.current?.selectPawn(helper);
      actionsRef.current?.focusPawn(helper);
    }
  };
  const hungry = stats.colonistBadges.find((c) => c.id === hungryId);
  const hasGame = gameId !== undefined && gameId !== 0xffffffff;
  const levels = new Map<number, number[]>();
  for (let i = 0; i + SKILL_STRIDE <= stats.workSkills.length; i += SKILL_STRIDE) {
    levels.set(stats.workSkills[i], WORK_LABELS.map((_, w) => stats.workSkills[i + 1 + 2 * w]));
  }
  const workRows: { id: number; prio: number[] }[] = [];
  for (let o = 0; o + PRIORITY_STRIDE <= stats.priorities.length; o += PRIORITY_STRIDE) {
    workRows.push({ id: stats.priorities[o], prio: stats.priorities.slice(o + 1, o + PRIORITY_STRIDE) });
  }
  // Recherche : décodée une fois ici, réutilisée par le HUD et `ResearchPanel`.
  const researchInfo = decodeResearch(stats.researchState);
  const currentTechInfo = researchInfo.techs.find((t) => t.tech === researchInfo.current) ?? null;
  // Seule technologie qui verrouille quelque chose (voir `research.ts`) :
  // grise l'outil Forge de la barre d'outils tant qu'elle n'est pas acquise.
  const metallurgyDone = researchInfo.techs.find((t) => t.tech === TECH_METALLURGY)?.done ?? false;
  const cyclePriority = (pawn: number, work: number, shown: number, dir: 1 | -1) => {
    const current = actionsRef.current?.currentPriority(pawn, work) ?? shown;
    actionsRef.current?.setPriority(pawn, work, nextPriority(current, dir));
  };
  // Le HUD de colonie n'existe que dans une partie : sans session, l'écran est
  // celui de l'accueil ou du monde, qui ont leur propre interface.
  const running = session !== null && (!multi || (net !== null && net.phase === "running" && net.ready));
  const inWorld = worldSession !== null;
  const canReturn = inWorld || roomTile !== null;
  // En salle partagée, zéro colon peut aussi venir d'un départ en caravane.
  const lost = session?.mode === "solo" && !inWorld && colonyLost(stats.tick, stats.colonists);
  /**
   * La mini-carte se monte en même temps que le HUD (`running`), mais peut
   * apparaître après le `map` déjà reçu par le Worker (un rejoignant multi :
   * la carte arrive au démarrage de l'hôte, avant que `net.ready` ne bascule
   * `running`) : on repeint son fond depuis la dernière carte connue dès
   * qu'elle existe, plutôt que de la laisser vide jusqu'au prochain mur posé.
   */
  useEffect(() => {
    if (!running) return;
    const map = lastMapRef.current;
    if (map) minimapRef.current?.setMap(map.width, map.height, map.tiles, map.features);
  }, [running]);
  /**
   * Quitte la salle et revient au globe, sans retélécharger quoi que ce soit :
   * le Worker (et donc sa connexion) est fermé par le nettoyage de l'effet,
   * mais la connexion monde et le globe restent en place. Une salle de case
   * ouverte par son adresse n'en a pas : on entre alors dans le monde sous le
   * même nom, et la case se rouvre depuis le globe, comme pour tout le monde.
   */
  const backToWorld = () => {
    if (worldSession === null && session?.mode === "multi") {
      setWorldSession({ server: session.server, name: session.name });
      setInitialWorldTile(roomTile);
    }
    setImposedSeed(null);
    setNet(null);
    setStats(INITIAL);
    setSession(null);
  };
  const quitWorld = () => {
    worldRef.current?.leave();
    setWorldSession(null);
    setNet(null);
    setStats(INITIAL);
    setSession(null);
    setInitialWorldTile(null);
  };
  /**
   * Bouton « Réessayer » du bandeau « Serveur injoignable » (`Lobby`,
   * `docs/protocol.md` §4) : la reconnexion automatique (`ReconnectingTransport`)
   * a épuisé ses `MAX_RECONNECT_ATTEMPTS` tentatives, il n'y a plus de
   * `Transport` vivant à relancer. On repart d'un `session` neuf (même
   * référence de champs, nouvel objet) : l'effet ci-dessous le voit comme un
   * changement, ferme le Worker mort et en ouvre un tout neuf, avec sa propre
   * `ReconnectingTransport` fraîche.
   */
  const retryConnection = () => {
    setSession((prev) => (prev === null ? prev : { ...prev }));
  };
  /**
   * Rejoindre une salle listée par « Salles ouvertes » (§2 du protocole) : une
   * salle simple préremplit le champ salle puis connecte tout de suite avec
   * le nom déjà saisi ; une salle « case » ouvre l'écran Monde avec la case
   * présélectionnée, un bouton « Visiter » y est déjà proposé (même flux que
   * `WorldScreen.onVisit`).
   */
  const joinRoom = (room: RoomInfo) => {
    if (room.players >= room.maxPlayers) return; // grisé côté accueil, refusé ici par sécurité
    if (room.isTile) {
      if (room.tile === undefined) return;
      setInitialWorldTile(room.tile);
      setWorldSession({ server: form.server, name: form.name });
      return;
    }
    setForm({ ...form, room: room.name });
    setSession({ mode: "multi", server: form.server, room: room.name, name: form.name });
  };
  // Graine effective d'un `start` : celle de la case l'emporte (le serveur
  // l'impose de toute façon, docs/protocol.md §11.2).
  const startSeed = Math.max(0, Math.floor(imposedSeed ?? seed));
  const toolDescriptions: Partial<Record<Tool, string>> = {
    select: "Inspecter et diriger les colons", chop: "Désigner les arbres à couper", mine: "Extraire pierre et minerai", harvest: "Récolter les ressources mûres", stockpile: "Tracer une zone de stockage", growing: "Tracer une parcelle cultivée", cancel: "Retirer ordres, zones et chantiers", wall: "Délimiter une pièce, case par case", door: "Créer un passage dans un mur", floor: "Poser un plancher ou un dallage", bed: "Un couchage pour un colon", campfire: "Cuisiner et chauffer une pièce", craftingSpot: "Dépecer le gibier, fabriquer armes et vêtements",
  };
  const dockActions: DockAction[] = [
    ...TOOLS.map((t): DockAction => ({ id: t.id, group: t.group, label: t.label, key: t.key, hint: t.hint ?? toolDescriptions[t.id] ?? "Placer sur la grille", active: tool === t.id, disabledReason: t.id === "forge" && !metallurgyDone ? "Rechercher Métallurgie pour débloquer" : undefined, run: () => setTool(t.id) })),
    { id: "stock", group: "colony", label: "Réserves", hint: "Consulter toutes les ressources et leur fraîcheur", run: () => setPanel("stock", true) },
    { id: "work", group: "colony", label: "Travail", key: KEY.work, hint: "Régler les priorités de chaque colon", active: showWork, run: () => setShowWork((v) => !v) },
    { id: "craft", group: "colony", label: "Fabrication", key: KEY.craft, hint: "Objectifs d'armes, vêtements et métal", active: showCraft, run: () => setShowCraft((v) => !v) },
    { id: "research", group: "colony", label: "Recherche", key: KEY.research, hint: "Choisir la prochaine technologie", active: showResearch, run: () => setShowResearch((v) => !v) },
    { id: "journal", group: "colony", label: "Journal", key: KEY.journal, hint: "Événements et alertes de la colonie", active: showJournal, run: () => setShowJournal((v) => !v) },
    { id: "heat", group: "colony", label: "Températures", key: KEY.heat, hint: "Afficher la chaleur de chaque case", active: heatMode, run: () => setHeatMode((v) => !v) },
    { id: "caravan", group: "world", label: "Caravane", key: KEY.caravan, hint: "Envoyer colons et marchandises", disabledReason: roomTile === null ? "Disponible dans le monde partagé" : undefined, active: caravanOpen, run: () => { setCaravanOpen((v) => !v); setCaravanPicking(false); } },
    { id: "trade", group: "world", label: "Troc", hint: "Échanger avec le marchand présent", disabledReason: stats.traderPresent < 0 ? "En attente du passage d'un marchand" : undefined, active: showTrade, run: () => setShowTrade((v) => !v) },
    { id: "factions", group: "world", label: "Factions", hint: "Réputation, relations et tributs", active: showFactions, run: () => setShowFactions((v) => !v) },
    ...(canReturn ? [{ id: "back", group: "world" as const, label: "Retour au monde", hint: "Retrouver le globe partagé", run: backToWorld }] : []),
    { id: "save", group: "game", label: "Sauvegarder", hint: "Enregistrer la partie dans ce navigateur", disabledReason: multi ? "Sauvegarde gérée par le serveur" : undefined, run: () => actionsRef.current?.save() },
    { id: "load", group: "game", label: "Charger", hint: "Reprendre la sauvegarde locale", disabledReason: multi ? "Chargement géré par le serveur" : undefined, run: () => actionsRef.current?.load() },
    { id: "options", group: "game", label: "Options", hint: "Son, difficulté, graphismes et performances", active: showOptions, run: () => setShowOptions((v) => !v) },
    { id: "help", group: "game", label: "Aide", key: "?", hint: "Commandes de la souris et raccourcis", active: showHelp, run: () => setShowHelp((v) => !v) },
    ...(import.meta.env.DEV ? [
      { id: "raid", group: "game" as const, label: "Déclencher un raid", hint: "Outil de développement", run: () => actionsRef.current?.triggerRaid() },
      { id: "ignite", group: "game" as const, label: "Mettre le feu", hint: "Développement : choisir une case", active: igniteArmed, run: () => setIgniteArmed(!igniteArmed) },
    ] : []),
  ];
  // Petit écran : le carnet ouvert affiche déjà le texte de l'étiquette de carte.
  const noted = running && !(compact && !storyFolded);
  // Alertes du bas. Grand écran : près de la barre d'outils. Petit écran : en tête, l'hémorragie sur sa propre ligne.
  const alarm = urgent !== undefined && emergency && <button className="raid-status danger vital" onClick={() => {
    closePanel();
    setReliefOpen(false);
    setButcherOpen(false);
    actionsRef.current?.selectPawn(urgent);
    actionsRef.current?.focusPawn(urgent);
  }}>
    <strong>{stats.names[urgent] ?? "Colon " + urgent} · Hémorragie fatale ≈ {aidTime(emergency[3], stats.speed)} au débit actuel · ×{stats.speed}{stats.paused && " en pause"}</strong>
    <span>{emergency[2] === 5 ? "Secouriste blessé · " + aidPhrase.finishing(stats.names[emergency[4]]) : emergency[2] === 4 ? "Transport en cours" : aidComparison(emergency[10], emergency[3], stats.speed)} · {emergency[2] === 1 && emergency.length > 4 ? "Choisir le secouriste"
      : compact && faster ? stats.names[faster.id] + " peut arriver plus tôt · Comparer"
        : compact && support ? "Choisir un renfort" : "Secours"} →</span>
  </button>;
  // Un appui y donne l'ordre. Petit écran : la rangée les couperait, l'urgence ouvre la fiche, qui dit tout avant le bouton.
  const orders = <>
    {urgent !== undefined && emergency && support && support.cover > 0 && aidButton(aidPage(emergency), supportName(urgent, support, true), () => sendSupport(emergency, urgent, support, true), <>
      <strong>Rendez-vous à couvert · {stats.names[urgent]} rejoint {stats.names[support.id]}</strong>
      <span>Après {stats.names[emergency[4]]} · repli prévu vers ({support.points[2*support.cover]}, {support.points[2*support.cover+1]}) · {support.points.length/2-1-support.cover} cases</span>
      <span>{supportRisk(support.id, support.job)} Si le danger revient, fin du repli.</span>
    </>, "raid-status danger")}
    {urgent !== undefined && emergency && support && aidButton(aidPage(emergency), supportName(urgent, support, false), () => sendSupport(emergency, urgent, support), <>
      <strong>Envoyer {stats.names[support.id]} soigner {stats.names[urgent]}</strong>
      <span>{stats.names[urgent]} {aidPhrase.finishing(stats.names[emergency[4]])} · encore {aidTime(emergency[5], stats.speed)}</span>
      <span>Compression ≈ {aidTime(support.first, stats.speed)} (+{aidTime(60, stats.speed)} max au départ) · {support.danger} ennemi à portée</span>
      <span>{supportRisk(support.id, support.job)}</span>
    </>, "raid-status danger")}
    {urgent !== undefined && emergency && faster && replaceButton(emergency, urgent, rescue[0].id, faster, <>
      <strong>Remplacer {stats.names[rescue[0].id]} par {stats.names[faster.id]} pour {stats.names[urgent]}</strong>
      <span>Compression estimée {aidTime(rescue[0].first, stats.speed)} → {aidTime(faster.first, stats.speed)} · ennemis à portée {rescue[0].danger} → {faster.danger}</span>
      <span>Gain incertain si le blessé bouge ou reçoit un coup.</span>
      <span>{stats.names[faster.id]} cesse de se défendre. Le trajet initial sera abandonné.</span>
    </>, "raid-status danger")}
  </>;
  /** Sans fiche de colon ouverte, un ordre de secours resté sans effet se lit ici, le dernier d'abord : la ligne défile. */
  const lostTag = patient === undefined && aidLost.length > 0 && [...aidLost].reverse().map(({ choice, aid }) => <div key={aid?.order} role="status" className="raid-status danger">
    <strong>Ordre non confirmé</strong><span>Votre ordre · {choice}</span>
  </div>);
  const selectionHelpLine = (who: Selected) => {
    const text = selectionHelp(who, touch);
    return text && <div className="help">{text}</div>;
  };
  const raidTag = (className: string, leave?: () => void) => raid && <button className={className} title={raid.detail}
    aria-label={`Observer le raid : ${raid.label}. ${raid.posture}`}
    onClick={() => {
      leave?.();
      if (raid.target !== null) actionsRef.current?.watchRaider(raid.target);
    }}>
    <strong>{raid.posture}</strong><span>{raid.label}</span>
  </button>;
  const panelOpen = running && (activePanel !== null || !!stats.selected || !!stats.inspect || multiSelection);
  /** Petit écran : une fiche ou un panneau peut cacher la rangée, le raid se lit dans son titre. L'observer ferme le panneau et la fiche dessous. */
  const raidInTitle = panelOpen && titled && raidTag("panel-raid", () => { closePanel(); actionsRef.current?.clearSelection(); });
  /** Petit écran : une page ouverte peut cacher la rangée, le raid se lit alors dans l'en-tête (`.page-raid`, montré par `fieldbook.css`). L'observer range la page. */
  const raidInHeader = compact && !panelOpen && raidTag("panel-raid page-raid", () => { openBook(false); ask("map"); });
  const selectionClose = <>{raidInTitle}<button className="panel-close" aria-label="Fermer la sélection" onClick={() => actionsRef.current?.clearSelection()}><Icon name="close" size={18} /></button></>;
  const alerts = Children.toArray([
    !raidInTitle && raidTag("raid-status danger row-raid"),
    stats.fireCount > 0 && <span className="danger">Incendie · {stats.fireCount} cases</span>,
  ]);
  const hunger = hungry && <button className="raid-status danger food-shortage" onClick={() => {
    setReliefOpen(false);
    const target = hasGame ? gameId : hungry.id;
    closePanel();
    actionsRef.current?.selectPawn(target);
    actionsRef.current?.focusPawn(target);
  }}>
    <strong>{hungry.name} a faim · {reserved ? "Tous les vivres au sol sont réservés" : "Aucun aliment au sol"}</strong>
    <span>{hasGame ? "Repérer du gibier" : `Voir ${hungry.name}`} →</span>
  </button>;
  const pavingTag = deferred.length > 0 && <button className="contract-clock" aria-expanded={returning && pageVisible && !storyFolded}
    onClick={() => {
      actionsRef.current?.clearSelection();
      closePanel();
      openBook(false);
      showContract(undefined);
      foldStory("");
      ask("story");
      showReturn(returning && pageVisible && !storyFolded ? undefined : deferred[0]);
    }}>
    <strong>Seuil · {deferred[6] ? "Pose en cours" : deferred[12] || "Prêt à daller"}</strong>
    <span>{returning ? stats.story[1] || "Fermer" : "Reprendre"} · {Math.ceil(Number(deferred[5]) / 60)} s à ×1</span>
  </button>;
  const contractTag = stats.contract.length > 0 && <button aria-expanded={inContracts && pageVisible && !storyFolded}
    className={stats.contract[3] ? "contract-clock contract-return" : "contract-clock"}
    onClick={() => {
      actionsRef.current?.clearSelection();
      closePanel();
      openBook(false);
      showReturn(undefined);
      foldStory("");
      ask("story");
      showContract(inContracts && pageVisible && !storyFolded ? undefined : stats.contract[0]);
    }}>
    <strong aria-live="polite">Contrats · {stats.contract[3] ? "Basile est de retour" : "Basile"}</strong>
    <span>{contractClock(stats.contract, stats.speed, stats.paused)}</span>
  </button>;
  const heldTag = held !== undefined && (held === "story" && inContracts ? contractTag
    : <button key={held} className="contract-clock contract-return" onClick={() => bring(held)}>
      <strong aria-live="polite">{labels[held]}</strong>
      <span>{heldLeft === undefined ? "À décider" : `À décider sous ${Math.ceil(heldLeft / 60)} s à ×1`} · Ouvrir →</span>
    </button>);
  /** Étiquettes des rencontres rangées ou passées derrière une autre. Un choix encore jouable y garde son délai. */
  const encounterTags = (() => {
    const tags: { readonly id: SheetId; readonly left: number | undefined; readonly tag: ReactNode }[] = [];
    const add = (id: SheetId, show: boolean, open: () => void, className?: string) => {
      if (!show) return;
      const left = id !== "story" ? openLeft(id, rows[id]) : storyRank(stats.story) === CHOICE ? Number(stats.story[5]) : undefined;
      // Petit écran : le délai a sa ligne sous le titre (`fieldbook.css`), sans point entre les deux.
      const urgent = compact && left !== undefined;
      tags.push({ id, left, tag: <button key={id} className={urgent ? className ? "pressing " + className : "pressing" : className} onClick={open}>
        {id === "story" ? stats.story[1] : labels[id]}{left !== undefined && <span className="tag-left">{!urgent && " · "}{realTime(left, stats.speed)} à ×{stats.speed}</span>}
      </button> });
    };
    add("reunion", reunion.length > 0 && shelved("reunion"), () => { foldReunion(-1); bring("reunion"); });
    add("stars", stars.length > 0 && shelved("stars"), () => { foldStars(-1); bring("stars"); });
    add("lesson", lesson.length > 0 && shelved("lesson") && (lesson[0] <= 4 || waiting("lesson")), () => { foldLesson(-1); bring("lesson"); });
    add("basket", basket.length > 0 && shelved("basket") && (basket[0] <= 3 || [7, 8].includes(basket[0]) || waiting("basket")),
      () => { foldBasket(-1); bring("basket"); });
    add("meal", meal.length > 0 && shelved("meal") && (waiting("meal") || (compact && !meal[7])), () => { foldMeal(-1); bring("meal"); });
    add("frost", stats.frost.length > 0 && shelved("frost") && (waiting("frost") || (compact && !stats.frost[14])), () => { hideNight(""); bring("frost"); });
    add("beacon", shelved("beacon") && (waiting("beacon") || (compact && stats.beacon.length > 0 && showBeacon)), () => bring("beacon"));
    const beside = storyAway || recalled;
    add("story", stats.story.length > 0 && (beside || storyTab) && !(held === "story" && page === stats.story), () => bringStory("story"), beside ? undefined : "row-tab");
    add("traveler", stats.traveler.length > 0 && shelved("traveler") && (compact && page.length > 0 || (storyAway || storyTab) && !stats.story.length),
      () => bringStory("traveler"), page.length > 0 || storyAway ? undefined : "row-tab");
    return tags;
  })();
  /** Petit écran : la rangée défile et couperait un délai qui court. Ces étiquettes passent devant, la plus pressée d'abord, qui reste au bord. */
  const pressing = compact ? encounterTags.filter((t) => t.left !== undefined).sort((a, b) => a.left! - b.left!) : [];
  /** Les autres, à leur place : les pages de gauche, puis le carnet (`diary`). */
  const shelfTags = (diary: boolean) => encounterTags.filter((t) => !pressing.includes(t) && (t.id === "story" || t.id === "traveler") === diary).map((t) => t.tag);
  const doubt = doubts[seat] && describeDoubt(doubts[seat]);
  /** Avertissement propre à ce joueur : ordres sans réponse en multijoueur, stockage refusé en solo. */
  const own = doubt ? { ...doubt, onSeen: () => setDoubts((prev) => ({ ...prev, [seat]: NO_DOUBT })) }
    : storageFailure && { ...storageFailure, onSeen: () => setStorageFailure(undefined) };
  const ownTag = own && <button className="raid-status danger" onClick={() => {
    setReliefOpen(false);
    setButcherOpen(false);
    openBook(false);
    setShowJournal(true);
  }}>
    <strong aria-live="polite">{own.title}</strong>
    <span>{doubt ? "Après la coupure" : "La partie s’arrête avec l’onglet"} · Voir →</span>
  </button>;
  // Petit écran : sa ligne à part, que panneaux et rangée ne cachent pas. L'annonce d'un choix passe avant ;
  // avec l'urgence et un feuillet ouvert, il va dans la rangée, sinon les deux ne laisseraient plus sa place au feuillet.
  const sheetOpen = leaf !== undefined || aidOpen || reliefOpen || butcherOpen;
  const pinned = heldTag || ((!alarm || !pageVisible || !sheetOpen) && ownTag);
  // Même règle pour l'ordre non confirmé : la rangée a pu défiler, ou passer derrière un panneau.
  const pinnedLost = compact && (!alarm || !pageVisible || !sheetOpen) && lostTag;
  /** Petit écran : ce qui passe avant les rencontres dans la rangée, la plus grave d'abord. */
  const ahead = compact ? Children.toArray([!pinnedLost && lostTag, alerts, pinned !== ownTag && ownTag, heldTag !== contractTag && contractTag, hunger, pavingTag]) : [];
  // Un choix pressé reste au bord de la rangée : une seule étiquette tient à côté. Écran haut, les autres ont leur ligne
  // au-dessus, et une alerte qui arrive ne déplace que celles-là. Sinon elles suivent le choix, coupées au bord et jamais couvertes.
  const lifted = pressing.length > 0 && tall && !panelOpen ? ahead.slice(0, -1) : [];
  const inRow = ahead.slice(lifted.length), beforeChoice = !pressing.length ? inRow.length : siteNotice ? 0 : 1;
  /** Colon que ce chantier enfermerait. Petit écran : une ligne à lui, son nom entier d'emblée, le reste à la demande. */
  const riskCards = Array.from({ length: (risks.length - 1) / 5 }, (_, n) => {
    const [, planId, x, y, id, size] = risks.subarray(5 * n);
    const key = bridgeRef.current?.scene + "-" + planId + "-" + id;
    const title = <strong>{stats.names[id] ?? "Colon n°" + id} risque de rester enfermé · {size} case{size > 1 && "s"}</strong>;
    const actions = <>
      <button onClick={() => actionsRef.current?.focusTile(x, y)}>Voir la dernière issue ({x}, {y})</button>
      <BuildPost pending={siteNotice?.result === "pending"} renderer={rendererRef.current} bridge={bridgeRef.current} plan={planId} pawn={id} speed={stats.speed} />
    </>;
    return compact ? <details key={key} className="passage-risk danger"><summary>{title}</summary><div>{actions}</div></details>
      : <div key={key} className="passage-risk danger">{title}{actions}</div>;
  });
  /** Retour du dernier ordre de chantier : dans la rangée, jamais sur les commandes du chantier. */
  const siteTag = siteNotice && <div ref={siteTagRef} role="status" data-result={siteNotice.result} className="passage-risk danger"><strong>{siteNotice.text}</strong></div>;
  /** Petit écran : ligne à part au-dessus de la rangée. Grand écran : une étiquette de la rangée, que rien ne croise. */
  const toolHint = tool !== "select" && (
    <div className="tool-hint">
      <b>{TOOLS.find((t) => t.id === tool)?.label} · </b>
      <span className="tool-how">
        {tool === "stockpile"
          ? "Tracez un rectangle pour créer une zone de stockage"
          : tool === "growing"
            ? "Tracez un rectangle sur de l'herbe ou de la terre pour créer une zone de culture"
            : tool === "cancel"
              ? "Tracez un rectangle pour annuler désignations, zones et chantiers"
              : tool in BUILD_TOOL_KIND
                ? `Tracez un rectangle pour poser des plans de ${TOOLS.find((t) => t.id === tool)?.label.toLowerCase()} en ${WOOD_ONLY.has(tool) ? "bois" : STONE_ONLY.has(tool) ? "pierre" : MATERIAL_NAMES[material]}`
                : "Tracez un rectangle sur les éléments à traiter"}{" · "}
      </span>
      {touch ? "« Sélection » pour quitter" : "clic droit ou Échap pour quitter"}
    </div>
  );
  if (error) return <div className="error">{error}</div>;
  return (
    <div onKeyDown={(event) => {
      // Les champs et le défilement au clavier ne doivent pas déplacer la caméra.
      if (isTextEntry(event.target) || (event.key.startsWith("Arrow") && event.target instanceof HTMLElement && event.target.closest("button, [tabindex]"))) event.stopPropagation();
    }}>
      <div ref={sceneHostRef} className="scene" />
      {noted && paving[1] === "Une place à l’ombre" &&
        <div ref={supplyRef} className="stone-note" data-x={paving[7]} data-y={paving[8]}>
          {paving[18]} · {paving[6] || paving[3]}
        </div>}
      {noted && (returning || paving[1] === "Les pieds au sec") && (paving[17] || paving[6] || !paving[12]) &&
        <div ref={supplyRef} className="stone-note" data-x={paving[17] ?? paving[7]} data-y={paving[18] ?? paving[8]}>
          {paving[16] ?? <>{paving[6] || paving[4]} · {paving[6] === paving[3] ? paving[9] : paving[10]}</>}
        </div>}
      {running && <div className={`ui-layout-marker${panelOpen ? " has-panel" : ""}`} aria-hidden="true" />}
      {/* Hors du bloc `running` exprès : l'aide (touche `?`/`F1`) doit rester
          consultable depuis l'accueil ou le lobby, pas seulement en partie. */}
      {showHelp && <HelpPanel alert={raidInTitle} onClose={() => setShowHelp(false)} />}
      {inWorld && globe !== null && worldSession !== null && (
        <WorldScreen
          world={globe}
          net={worldNet}
          name={worldSession.name}
          // Le globe repasse devant la colonie le temps de choisir la case
          // d'arrivée d'une caravane, puis se remasque.
          visible={globeVisible}
          initialTile={initialWorldTile}
          onSettle={(tile) => worldRef.current?.settle(tile)}
          onVisit={(tile) => worldRef.current?.visit(tile)}
          onAbandon={(tile) => worldRef.current?.abandon(tile)}
          onBack={backToWorld}
          onQuit={quitWorld}
          describeIdentity={() => worldRef.current?.identitySummary ?? null}
          onForgetIdentity={() => worldRef.current?.forgetIdentity()}
          pickingFrom={caravanPicking ? roomTile : null}
          onPickTile={(tile) => {
            setCaravanTo(tile);
            setCaravanPicking(false);
            setCaravanOpen(true);
          }}
          onCancelPick={() => setCaravanPicking(false)}
          comparison={comparison}
          closeComparison={() => compare(null)}
          routePreview={caravanRoute?.tiles ?? null}
          onCancelCaravan={(id) => worldRef.current?.cancelCaravan(id)}
          onSendCaravan={sendCaravanOrder}
        />
      )}
      {session === null && inWorld && globe === null && (
        <GlobeLoading load={globeLoad} server={worldSession?.server ?? ""} onCancel={quitWorld} />
      )}
      {session === null && !inWorld ? (
        <HomeScreen
          form={form}
          onChange={setForm}
          difficulty={homeDifficulty}
          onDifficultyChange={setHomeDifficulty}
          biome={homeBiome}
          onBiomeChange={(biome) => {
            setHomeBiome(biome);
            saveSoloBiome(biome);
          }}
          dayScale={homeDayScale}
          onDayScaleChange={(scale) => {
            setHomeDayScale(scale);
            saveSoloDayScale(scale);
          }}
          seed={seed}
          onSeed={setSeed}
          rescue={interrupted}
          onResume={() => interrupted && setSession({
            mode: "solo", seed: interrupted.seed ?? seed, difficulty: homeDifficulty, biome: homeBiome, dayScale: homeDayScale,
            rescue: interrupted,
          })}
          onSolo={() => {
            setSession({ mode: "solo", seed, difficulty: homeDifficulty, biome: homeBiome, dayScale: homeDayScale });
            setSeed(newSeed());
          }}
          onJoin={() => setSession({ mode: "multi", ...form })}
          onWorld={() => {
            setInitialWorldTile(null);
            setWorldSession({ server: form.server, name: form.name });
          }}
          rooms={rooms}
          roomsTruncated={roomsTruncated}
          roomsDayScale={roomsDayScale}
          roomsError={roomsError}
          roomFilter={roomFilter}
          onRoomFilterChange={setRoomFilter}
          roomsLobbyOnly={roomsLobbyOnly}
          onRoomsLobbyOnlyChange={setRoomsLobbyOnly}
          onJoinRoom={joinRoom}
        />
      ) : (
        session !== null &&
        multi &&
        !running && (
          <Lobby
            room={session.mode === "multi" ? session.room : ""}
            net={net}
            kept={doubts[seat]}
            seed={seed}
            onSeed={setSeed}
            imposedSeed={imposedSeed}
            difficulty={multiDifficulty}
            onDifficulty={setMultiDifficulty}
            onBackToWorld={canReturn ? backToWorld : null}
            onRetry={retryConnection}
            onGoHome={quitWorld}
            // Le serveur n'accepte qu'un entier positif comme graine.
            onStart={() => bridgeRef.current?.startGame(startSeed, MAP_SIZE, MAP_SIZE, multiDifficulty)}
          />
        )
      )}

      {/* Pendant le choix de la case d'arrivée, le globe reprend tout l'écran :
          le HUD de colonie et sa barre d'outils passeraient par-dessus. */}
      {running && !caravanPicking && !comparison && (
        <>
          <div className="field-frame" aria-hidden="true">
            <svg ref={compassRef} className="field-compass" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="48" fill="#faf0d6" stroke="currentColor" strokeWidth="2" />
              <circle cx="50" cy="50" r="36" fill="none" stroke="currentColor" />
              {[0, 45, 90, 135, 180, 225, 270, 315].map(angle => (
                <path key={angle} d={angle % 90 ? "M46 50 L50 23 L54 50Z" : "M44 50 L50 14 L56 50Z"}
                  transform={`rotate(${angle} 50 50)`} fill={angle === 0 ? "#b1371f" : "currentColor"} />
              ))}
              <text x="50" y="13" textAnchor="middle" fontFamily="Georgia" fontWeight="bold" fontSize="12">N</text>
            </svg>
          </div>
          <header className="colony-header">
            <div className="colony-heading"><span className="colony-emblem"><Icon name="colony" size={26} /></span><div><span className="eyebrow">{multi ? `Salle ${net?.room ?? ""}` : shownSeed !== null ? `Graine ${shownSeed}` : "Partie solo"}</span><h1>La colonie</h1></div></div>
            {raidInHeader}
            {/* Le biome vient du sim courant, y compris après « Charger ». */}
            <div className="colony-calendar"><strong>Jour {stats.day}<span>{stats.hour}</span></strong><span>{SEASON_LABELS[stats.season] ?? "?"} · {dayInSeason}/{seasonDays} · <span title="Température extérieure selon la saison, l’heure, la météo et les épisodes de froid ou de chaleur">{stats.temperature === null ? "…" : formatTemperature(stats.temperature)}</span> · {WEATHER_LABELS[stats.weather] ?? "?"} · {BIOME_NAMES[stats.biome as keyof typeof BIOME_NAMES] ?? "?"}</span>{stats.temperatureNotice && <small className="temperature-notice" role="status">{stats.temperatureNotice}</small>}</div>
            <div className="time-controls" aria-label="Vitesse de la partie">
              <button className={stats.paused ? "active" : ""} aria-label={stats.paused ? "Reprendre la partie" : "Mettre en pause"} title={multi ? "Le temps est partagé en multijoueur" : "Pause / reprise · Espace"} disabled={multi} onClick={() => actionsRef.current?.togglePause()}><Icon name={stats.paused ? "play" : "pause"} size={17} /></button>
              {SOLO_SPEEDS.map((speed) => <button key={speed} aria-label={`Vitesse ×${speed}`} aria-pressed={!stats.paused && stats.speed === speed} disabled={multi} onClick={() => actionsRef.current?.changeSpeed(speed)}>×{speed}</button>)}
            </div>
            <button className="header-menu icon-button" aria-label="Ouvrir les options" onClick={() => setShowOptions((v) => !v)}><Icon name="menu" /></button>
          </header>
          <div className="resource-strip" aria-label="Ressources principales">
            {[0, 1, 2, 3, 4].map((kind) => <button key={kind} onClick={() => setPanel("stock", true)} title="Voir toutes les réserves"><span aria-hidden="true" className="resource-art" style={{ backgroundPositionX: `${kind * 25}%` }} /><span>{ITEM_NAMES[kind]}</span><b>{stats.stored[kind] ?? 0}</b></button>)}
            <button className="all-stock" aria-label="Toutes les réserves" aria-expanded={activePanel === "stock"} onClick={() => setPanel("stock", (v) => !v)}><Icon name="box" size={16} /><span>{compact ? "Réserves" : "Toutes les réserves"}</span></button>
          </div>
          <StatusBar alarm={compact && alarm} held={compact && (pinnedLost || pinned) && <>{pinnedLost}{pinned}</>}
            lifted={lifted.length > 0 && lifted}
            risks={compact && riskCards.length > 0 && riskCards} onGuide={foldGuide}>
            {compact && siteTag}
            {inRow.slice(0, beforeChoice)}
            {pressing.map((t) => t.tag)}
            {inRow.slice(beforeChoice)}
            {!compact && riskCards.length > 0 && <div className="site-risks danger">{riskCards}</div>}
            {!compact && siteTag}
            {risks[0] === 1 && <span>Autres issues · examen incomplet</span>}
            {!multi && slowdown && <button className="contract-clock" aria-live="polite"
              onClick={() => actionsRef.current?.changeSpeed(slowdown.previous, true)}>
              <strong>×1 · {slowdown.reason}</strong>
              <span>Reprendre ×{slowdown.previous}</span>
            </button>}
            {ownCamp && front && worldNet && roomTile !== null &&
              <Prairie key={fireKey} open={fireOpen} hidden={aidHidden} show={open => openAid(open ? fireKey : undefined)} front={front} tile={roomTile} net={worldNet}
                names={stats.names} herd={stats.livestockCount} fires={stats.fireCount}
                relief={async id => await bridgeRef.current?.rpc("fireRelief",id) as Uint32Array}
                watch={async () => await bridgeRef.current?.rpc("fireWatch") as Uint32Array}
                plan={async id => await bridgeRef.current?.rpc("prairiePlan",id,front.wind) as Uint32Array}
                draw={points => rendererRef.current?.setAidRoute(points,points.length/2,true)}
                send={o => worldRef.current?.orderAid(o)} focus={(x,y) => actionsRef.current?.focusTile(x,y)}
                follow={id => actionsRef.current?.focusPawn(id)} />}
            {shelfTags(false)}
            {ownCamp && <button aria-expanded={bookOpen && !aidHidden} onClick={() => openBook(!bookOpen || aidHidden)}>
              <strong>Entraide{requests ? " · " + requests + (requests === 1 ? " demande" : " demandes") : ""}</strong>
            </button>}
            {!compact && pavingTag}
            {!compact && contractTag}
            {shelfTags(true)}
            <span>{lost ? "Aucun survivant" : <>{stats.colonists} {stats.colonists === 1 ? "colon" : "colons"}</>}{stats.livestockCount === 1 ? " · 1 animal apprivoisé" : stats.livestockCount > 0 ? ` · ${stats.livestockCount} animaux apprivoisés` : ""}</span>
            {stats.blueprints > 0 && <span>{stats.blueprints} {stats.blueprints === 1 ? "chantier" : "chantiers"}</span>}
            {!compact && toolHint}
            {!compact && alarm}
            {!compact && orders}
            {!compact && lostTag}
            {lostLevel === IN_ROW && lostNotice}
            {!compact && alerts}
            {!compact && ownTag}
            {stats.hasCarcass && <button className="raid-status relief-alert" aria-expanded={butcherOpen} onClick={() => {
              closePanel();
              actionsRef.current?.clearSelection();
              setReliefOpen(false);
              setButcherOpen(v => !v);
            }}><strong>Dépouille</strong><span>{stats.hasCraftingSpot ? "Suivre le dépeçage" : plan ? "Poste en chantier" : "Poste manquant"} →</span></button>}
            {helped !== undefined && <button className="raid-status relief-alert" aria-expanded={reliefOpen} onClick={() => {
              closePanel();
              actionsRef.current?.clearSelection();
              actionsRef.current?.focusPawn(prey);
              setReliefOpen(v => !v);
            }}>
              <strong>{tired ? stats.names[helped] + " s’épuise à la chasse" : "Chasse solidaire"}</strong>
              <span>Examiner la relève →</span>
            </button>}
            {!compact && hunger}
            {stats.traderPresent >= 0 && <button onClick={() => setShowTrade(true)}>Marchand · {formatTraderLeaves(stats.traderLeavesIn, stats.ticksPerDay)}</button>}
            {currentTechInfo && <button onClick={() => setShowResearch(true)}>{TECHS[currentTechInfo.tech]?.name} · {researchPercent(currentTechInfo.progress, currentTechInfo.cost)} %</button>}
          </StatusBar>
          {butcherOpen && <section className="relief-panel" aria-label="Dépeçage">
            <button className="relief-close" aria-label="Fermer le dépeçage" onClick={() => setButcherOpen(false)}>×</button>
            <small>CHASSE · RETOUR AU CAMP</small>
            <h3>{phase === 1 ? ITEM_NAMES[corpse].replace("dépouilles", "Dépouille") : phase === 2 || phase === 3 ? stats.names[cook] + (phase === 2 ? " · mission confiée" : " · cuisine automatique") : phase ? "Dépeçage bloqué" : "Aucune dépouille à confier"}</h3>
            {phase === 1 && <>
              <p><b>{stats.names[cook]}</b> {task === 0 ? "est disponible." : "devra interrompre son travail (" + JOB_LABELS[task] + ")."}</p>
              <p><b>{outward} pas</b> jusqu’à la dépouille ({cx}, {cy}), puis <b>{back} pas</b> jusqu’au poste libre ({sx}, {sy}).</p>
              <p>Le poste sera réservé au départ. La viande devra encore être consommée ou cuisinée.</p>
              <div>
                <button className="relief-confirm" onClick={() => { bridgeRef.current?.issue(encodeAssignButcher(cut, false)); actionsRef.current?.focusPawn(cook); }}>Confier à {stats.names[cook]}</button>
                <button onClick={() => actionsRef.current?.focusTile(cx, cy)}>Voir la prise</button>
              </div>
            </>}
            {(phase === 2 || phase === 3) && <>
              <p>{["Vers la dépouille", "Transport au poste", "Dépeçage au poste"][outward]} · {back} pas restants</p>
              <p>Poste réservé ({sx}, {sy}). {phase === 2 && "Annuler libère la mission. La cuisine automatique peut reprendre."}</p>
              <div>
                <button onClick={() => actionsRef.current?.focusPawn(cook)}>Suivre {stats.names[cook]}</button>
                {phase === 2 && <button onClick={() => bridgeRef.current?.issue(encodeAssignButcher(cut, true))}>Annuler la mission</button>}
              </div>
            </>}
            {phase >= 1 && phase <= 3 && <div><button onClick={() => actionsRef.current?.focusTile(sx, sy)}>Voir le poste</button></div>}
            {phase >= 4 && <p>{({
              4: "Dépouille réservée par " + stats.names[cook],
              5: "Raid, incendie ou blessé à secourir. La mission doit attendre.",
              6: "Le dépeçage nécessite un poste de fabrication.",
              7: "Tous les postes de fabrication sont occupés.",
              8: "Aucun trajet trouvé de la dépouille aux postes examinés.",
              9: "Activez la cuisine dans les priorités d’un colon.",
              10: "Les cuisiniers sont occupés. Aucun travail ne peut être interrompu.",
              11: "Les cuisiniers disponibles doivent manger, dormir ou se rétablir.",
              12: "Aucun cuisinier examiné ne peut atteindre cette dépouille.",
            } as Record<number, string>)[phase]}</p>}
            {!stats.hasCraftingSpot && stats.hasCarcass && <>
              <p>{phase !== 6 && "Un poste de fabrication permet de dépecer la prise. "}La viande peut se manger crue, même sans feu.</p>
              <p>{plan ? "Bois livré au poste · " + plan.delivered + "/" + plan.cost : "Poste · 10 bois · choisir une case libre près du stock"}<br />Bois en stock · {stats.stored[0]}</p>
              <div>
                {plan ? <button onClick={() => actionsRef.current?.focusTile(plan.x, plan.y)}>Voir le chantier ({plan.x}, {plan.y})</button>
                  : <button onClick={() => { setButcherOpen(false); setTool("craftingSpot"); }}>Placer le poste</button>}
                {stats.stored[0] < (plan ? plan.cost - plan.delivered : 10) &&
                  <button onClick={() => { setButcherOpen(false); setTool("chop"); }}>Désigner du bois</button>}
              </div>
            </>}
            <div><button onClick={() => { setButcherOpen(false); setPanel("stock", true); }}>Feu et cuisson · Réserves</button></div>
            {lastCut && <p role="status"><b>Journal · {lastCut.tick}</b><br />{lastCut.text}</p>}
          </section>}
          {reliefOpen && offer[0] === helped && offer[1] === prey && offer.length > 0 && (
            <section className="relief-panel" aria-label="Relève à la chasse">
              <button className="relief-close" aria-label="Fermer la relève" onClick={() => setReliefOpen(false)}>×</button>
              <small>{tired ? "FATIGUE · CHASSE EN COURS" : reserved ? "FAIM · VIVRES RÉSERVÉS" : "FAIM · AUCUN ALIMENT AU SOL"}</small>
              <h3>{helper === undefined ? "Personne de disponible" : stats.names[helper] + (canRelieve ? " propose d’aider " : " ne peut pas aider ") + stats.names[helped]}</h3>
              {helper !== undefined && <>
                <p>{opinion ? "Affinité +" + opinion : "Camarade du camp"} · {previousJob === 0 ? "Libre pour l’instant. Les prochaines tâches attendront son retour." : "Interrompt son travail (" + JOB_LABELS[previousJob] + ")."}</p>
                <p><b>{stats.names[prey] ?? "Gibier"}</b> · {approach === 0xffffffff ? "Aucun trajet trouvé" : approach + " pas pour approcher"}</p>
                <p><b>Dépeçage</b> · {canRelieve ? "Poste libre à " + butcher + " pas de la proie" : "Bloqué ou accès non confirmé"}</p>
                <p>La proie peut fuir. Le poste n’est pas réservé. Aucun repas garanti.</p>
              </>}
              <div>
                {canRelieve && <button className="relief-confirm" onClick={() => decideRelief(true)}>Confier à {stats.names[helper]}</button>}
                <button onClick={() => canRelieve ? decideRelief(false) : setReliefOpen(false)}>{canRelieve ? "Garder les tâches" : "Fermer"}</button>
                <button onClick={() => { setReliefOpen(false); actionsRef.current?.selectPawn(prey); actionsRef.current?.focusPawn(prey); }}>Voir la proie</button>
              </div>
            </section>
          )}
          {activePanel === "stock" && <StockPanel stored={stats.stored} freshness={stats.foodFreshness} onClose={closePanel} alert={raidInTitle}>
            {rations.length > 0 && <Rations advice={advice} data={rations} names={stats.names} day={stats.ticksPerDay}
              change={enabled => bridgeRef.current?.issue(encodeRation(enabled))} />}
            {kitchen.length > 0 && <Kitchen data={kitchen} names={stats.names}
              focus={(x, y) => actionsRef.current?.focusTile(x, y)}
              tool={t => { closePanel(); setTool(t); }}
              build={(x, y) => bridgeRef.current?.issue(encodeBuild(BUILD_KIND.Campfire, MATERIAL.Wood, x, y, x, y))}
              cancel={(x, y) => bridgeRef.current?.issue(encodeCancelBuild(x, y, x, y))} />}
          </StockPanel>}

          {session?.mode === "solo" && worldSession === null && firstStepsVisible && !lost && (
            <FirstStepsPanel folded={guideFolded} plans={stats.shelterPlans} emptyFood={emptyFoodStocks(stats.stored)}
              shortageShown={!!hungry}
              hasCrops={stats.hasCrops} onInspect={() => actionsRef.current?.inspectCrops()}
              completed={firstStepsCompleted} onHide={hideFirstSteps} onTool={setTool} onCraft={() => setShowCraft(true)} speed={stats.speed} onSpeed={(value) => actionsRef.current?.changeSpeed(value)} />
          )}

          {ownCamp && bookOpen && globe && worldNet && roomTile !== null &&
            <AidPanel hidden={aidHidden} doubt={doubt} compare={compare} key={"aid-" + roomTile} tile={roomTile} net={worldNet} globe={globe} contract={stats.contract}
              status={stats.aidStatus} send={o => worldRef.current?.orderAid(o)} close={() => openBook(false)} />}
          {leaf === "reunion" && <ReunionPage data={reunion} notes={stats.storyNotes} renderer={rendererRef}
            sent={sentOn(reunionPage)}
            order={choice => decide(reunionPage, choice ? "se retrouver" : "laisser souffler", () => encodeReunion(reunion[1], reunion[2], choice))}
            fold={() => { foldReunion(reunionKey); rest(); }} album={openAlbum} />}
          {leaf === "stars" && stars.length > 18 && <StonePage data={stars} notes={stats.storyNotes}
            renderer={rendererRef} sent={sentOn(starsPage)}
            order={choice => decide(starsPage, ["ne pas partir", "suivre la piste", "renoncer à la sortie", "passer la piste"][choice], () => encodeStone(choice))}
            fold={() => { foldStars(starKey); rest(); }} album={openAlbum} />}
          {leaf === "stars" && stars.length === 18 && <StarPage data={stars} names={stats.storyNotes.stars?.[0]} result={stats.storyNotes.starsResult?.[0]}
            renderer={rendererRef} sent={sentOn(starsPage)}
            order={choice => decide(starsPage, ["préserver leur repos", "observer près du camp", "observer à l’horizon dégagé", "écourter la sortie"][choice], () => encodeStars(choice))}
            fold={() => { foldStars(starKey); rest(); }} album={openAlbum} />}
          {leaf === "lesson" && <LessonPage openAlbum={openAlbum} levels={levels} data={lesson} names={stats.names} memory={stats.storyNotes.lesson?.[0]}
            result={stats.storyNotes.soloBuild?.[0]}
            sent={sentOn(lessonPage)}
            assign={site => decide(lessonPage, site === undefined ? "garder les priorités" : "confier le chantier", () => encodeAssignBuild(site))}
            focus={(x, y) => rendererRef.current?.frameOn(x + .5, y + .5, 1.6)}
            select={id => { actionsRef.current?.selectPawn(id); actionsRef.current?.focusPawn(id); }}
            answer={teach => decide(lessonPage, teach ? "transmettre" : "avancer seul", () => encodeTeachBuild(teach))}
            fold={() => { foldLesson(lessonKey); rest(); }} />}
          {leaf === "basket" &&
            <HarvestPage openAlbum={openAlbum} data={basket} speed={stats.speed} names={stats.names} memory={stats.storyNotes.basket?.[0]}
              focus={(x,y) => rendererRef.current?.frameOn(x + .5, y + .5, 1.6)}
              sent={sentOn(basketPage)}
              answer={share => decide(basketPage, share ? "partager le repas" : basket[0] === 8 ? "annuler le partage" : "garder les provisions", () => encodeHarvestMeal(share))}
              fold={() => { foldBasket(basketKey); rest(); }} />}
          {leaf === "meal" && <MissedMeal data={meal} close={() => { foldMeal(meal[7]); rest(); }}
              focus={(x,y) => rendererRef.current?.frameOn(x + .5, y + .5, 1.6)}
              tool={name => { foldMeal(0); rest(); setTool(name); }}
              sent={sentOn(mealPage)}
              store={(x,y) => decide(mealPage, `stocker en ${x}, ${y}`, () => encodeSetZone(ZONE.Stockpile,x,y,x,y))} />}
          {!compact && (!leaf || leaf === "frost" || leaf === "beacon") && free && meal.length > 0 && !mealOpen && !meal[7] &&
            <button className="meal-return" onClick={() => foldMeal(-1)}>Repas manqué</button>}
          {leaf === "frost" && <FrostPage data={stats.frost} names={stats.names}
              read={async () => await bridgeRef.current?.rpc("frost", true) as number[]}
              focus={(x, y) => rendererRef.current?.frameOn(x + .5, y + .5, 1.6)}
              sent={sentOn(frostPage)}
              supply={(id, job, item, count) => decide(frostPage, "ration portée par " + stats.names[id], () => encodeBringFodder(id, job, item, count))}
              order={(action, id, job) => decide(frostPage, action === 3 ? "laisser la soirée libre" : "envoyer " + stats.names[id], () => encodeFrost(action, id, job))}
              close={() => { hideNight(nightKey); rest(); }} />}
          {!compact && (!leaf || leaf === "beacon") && free && stats.frost.length > 0 && !nightOpen && !stats.frost[14] &&
            <aside className="first-steps beacon-page frost-return"><button onClick={() => hideNight("")}>La première gelée</button></aside>}
          {leaf === "beacon" &&
            <BeaconPage key={beaconKey} shut={foldedBeacon === beaconKey} fold={shut => foldBeacon(shut ? beaconKey : "")} data={stats.beacon} weather={stats.weather} names={stats.names}
              overview={() => rendererRef.current?.frameBeaconRoute()}
              close={() => { if (passage) closeCrossing(true); else closeBeacon(true); rest(); }}
              away={low ? () => ask("map") : undefined}
              route={async id => await bridgeRef.current?.rpc("beaconRoute", id) as Uint32Array}
              draw={points => rendererRef.current?.setBeaconRoute(points)}
              read={async () => await bridgeRef.current?.rpc("beacon", true) as number[]}
              focus={() => passage
                ? rendererRef.current?.frameOn(stats.beacon[7] + .5, stats.beacon[8] + .5, 3)
                : actionsRef.current?.focusTile(stats.beacon[1], stats.beacon[2])}
              sent={sentOn(beaconPage)}
              order={(id, job, stop, phase = stats.beacon[0]) => decide(beaconPage,
                stop ? phase > 0 && phase < 4 ? "rappeler" : "refuser" : (phase === 9 ? "guider avec " : "envoyer ") + stats.names[id],
                () => encodeBeacon(phase, id, job, stop))} />}
          {storyShown &&
            <StoryPage folded={storyFolded} fold={foldStoryPage} compact={compact} returning={returning} key={page[1] + page[0]} data={page} tool={setTool}
            requested={requested} paused={stats.paused} cut={!!net?.atRisk}
            sent={awaiting(storySent, stats.tick) ? Number(storySent.choice) : undefined}
            aid={ownCamp ? () => openBook(true) : undefined}
            contract={inContracts} back={backToStory} other={stats.story[1]}
            close={() => { backToStory(); if (storyRank(stats.story) !== CHOICE) rest(); }}
            focus={(x,y) => {
              // Petit écran : le carnet laisse la carte et attend dans sa languette. Le cadrage en tient compte.
              if (compact) flushSync(() => { foldStoryPage(true); ask("map"); });
              if (page[1] === "Une place à l’ombre") rendererRef.current?.frameSite(x + .5, y + .5, 1.6, page.slice(20).map(Number));
              else if (page[15]) rendererRef.current?.frameOn(x + .5, y + .5, 1.6);
              else rendererRef.current?.focusOn(x + 0.5, y + 0.5);
            }}
            choose={(serial, choice) => {
              ask("story");
              if (decide(storyPage, String(choice), () => encodeChooseStory(serial, choice)) && choice === 3) showReturn(String(serial));
            }} />}
          {(storyBeside || leaf !== "reunion") && !storyTucked && page.length === 0 && stats.traveler.length > 0 && (
            <TravelerPage key={travelerVisit} folded={storyFolded} fold={foldStoryPage} hidden={activePanel !== null || !!stats.inspect || stats.selection.length > 0}
              resume={() => actionsRef.current?.togglePause()} data={stats.traveler} witnesses={stats.witnesses} colonists={stats.colonistBadges}
              biome={BIOME_NAMES[stats.biome as keyof typeof BIOME_NAMES]} paused={stats.paused}
              focus={(x, y) => rendererRef.current?.focusOn(x + 0.5, y + 0.5)}
              routes={async (action, x, y) => await bridgeRef.current?.rpc("aidRoutes", action, x, y) as Uint32Array}
              frameRoute={(points) => rendererRef.current?.frameAidRoute(points)}
              draw={(points, split) => rendererRef.current?.setAidRoute(points, split)}
              pick={(fn) => {
                if (fn) { setTool("select"); setIgniteArmed(false); }
                pickCamp.current = fn;
              }}
              order={(action, id, site) => {
                ask("traveler"); // l'issue reste affichée jusqu'au départ
                decide(travelerPage, "envoyer " + stats.colonistBadges.find((c) => c.id === id)?.name,
                  () => site ? encodeHostTraveler(id, site.x, site.y) : encodeAidTraveler(action, id));
              }} sent={sentOn(travelerPage)} />
          )}
          <ColonistBar
            colonists={stats.colonistBadges}
            selection={stats.selection}
            onSelect={(id, additive) => actionsRef.current?.selectPawn(id, additive)}
            onFocus={(id) => actionsRef.current?.focusPawn(id)}
            onPriorities={() => setShowWork((v) => !v)}
            prioritiesOpen={showWork}
            touch={touch}
          />

          <Minimap ref={minimapRef} onFocus={(x, y) => rendererRef.current?.focusOn(x, y)} />

          {activePanel === null && stats.inspect && (
            <section className="panel inspect-panel" aria-label="Inspection" aria-busy={stats.inspecting}>
              <div className="panel-title"><span><small className="inspect-kind">{stats.inspect.subtitle}</small>{stats.inspect.title}</span>{selectionClose}</div>
              <dl className="inspect-facts">
                {stats.inspect.facts.map(([label, value]) => (
                  <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                ))}
              </dl>
              {stats.meeting && <div className="meeting-note">
                <strong>Lieu de rassemblement</strong>
                {stats.meeting.here ?
                  <p>{stats.meeting.present.length ? "Sur place · " + stats.meeting.present.join(", ") : "Personne sur place"}</p> :
                  <p>Les colons libres pourront s’y retrouver après le travail.</p>}
                <button onClick={() => {
                  const spot = stats.meeting;
                  if (spot) bridgeRef.current?.issue(encodeGathering(!spot.here, spot.x, spot.y));
                }}>{stats.meeting.here ? "Retirer le lieu" : stats.meeting.placed ? "Déplacer le lieu ici" : "Se retrouver ici"}</button>
              </div>}
              <div className="help">cliquer à nouveau sur la case : élément suivant</div>
            </section>
          )}
          {activePanel === null && multiSelection && (
            <div className="panel">
              <div className="panel-title"><span>{stats.selection.length} colons sélectionnés</span>{selectionClose}</div>
              <ul className="panel-selection-list">
                {stats.selection.map((id) => (
                  <li key={id}>{stats.names[id] || `Colon ${id}`}</li>
                ))}
              </ul>
              {selectionHelpLine("group")}
            </div>
          )}
          {activePanel === null && !multiSelection && sel && sel.animal && (
            <div className="panel">
              <div className="panel-title"><span><small className="inspect-kind">Faune sauvage</small>
                {SPECIES_LABELS[sel.species]
                  ? SPECIES_LABELS[sel.species].charAt(0).toUpperCase() + SPECIES_LABELS[sel.species].slice(1)
                  : "Bête"}{" "}
                (sauvage)
              </span>{selectionClose}</div>
              <div className="panel-section">Santé</div>
              <Bar label="PV" value={sel.hp} />
              <Bar label="Sang" value={sel.blood} />
              {sel.downed && <div className="panel-downed">à terre</div>}
              <button
                className="panel-action"
                onClick={() => bridgeRef.current?.issue(encodeHunt(sel.id, !sel.hunted))}
              >
                {sel.hunted ? "Ne plus chasser" : "Chasser"}
              </button>
              <button
                className="panel-action"
                title={TAME_HINT}
                onClick={() => bridgeRef.current?.issue(encodeTame(sel.id, !sel.tameMarked))}
              >
                {sel.tameMarked ? "Ne plus apprivoiser" : "Apprivoiser"}
              </button>
              {(sel.hunted || sel.tameMarked) && (
                <div className="panel-marked">{sel.hunted ? "marqué : chasse" : "marqué : apprivoisement"}</div>
              )}
              {selectionHelpLine("animal")}
            </div>
          )}
          {activePanel === null && !multiSelection && sel && sel.livestock && (
            <div className="panel">
              <div className="panel-title"><span><small className="inspect-kind">Bétail</small>
                {SPECIES_LABELS[sel.species]
                  ? SPECIES_LABELS[sel.species].charAt(0).toUpperCase() + SPECIES_LABELS[sel.species].slice(1)
                  : "Bête"}{" "}
                de la colonie
              </span>{selectionClose}</div>
              <div className="panel-section">Santé</div>
              <Bar label="PV" value={sel.hp} />
              <Bar label="Faim" value={sel.hunger} />
              <Bar label="Sang" value={sel.blood} />
              {sel.downed && <div className="panel-downed">à terre</div>}
              <button
                className="panel-action"
                title={SLAUGHTER_HINT}
                disabled={sel.slaughterMarked}
                onClick={() => bridgeRef.current?.issue(encodeSlaughter(sel.id))}
              >
                {sel.slaughterMarked ? "Sera abattu" : "Abattre"}
              </button>
              <div className="help">Pendant un raid, les bêtes rejoignent un abri ou se rapprochent des colons. Les sangliers continuent de défendre.</div>
            </div>
          )}
          {activePanel === null && !multiSelection && sel && !sel.animal && !sel.livestock && (
            <div className="panel">
              <div className="panel-title"><span><small className="inspect-kind">{sel.hostile ? "Pillard" : sel.trader ? "Visiteur" : "Colon"}</small>
                {sel.hostile
                  ? `Ennemi ${sel.name || "inconnu"}`
                  : sel.trader
                    ? `Marchand ${sel.name || "inconnu"}`
                    : `${sel.name || "Colon " + sel.id} · (${sel.tile.x}, ${sel.tile.y})`}
              </span>{selectionClose}</div>
              {sel.trader && (
                <button className="panel-action" onClick={() => setShowTrade(true)}>
                  Troc
                </button>
              )}
              <div className="panel-job" title={idle?.detail}>
                {sel.job}{sel.carrying ? ` · porte ${sel.carrying}` : ""}
                {idle && <span style={{ textTransform: "none" }}> · {idle.label}</span>}
              </div>
              {patient !== undefined && (!!aidState || aidLog.length > 0) && (
                <section className="portion first-aid" aria-label="Secours">
                  <strong>{["Secours", "Secours · triage automatique", "Secours sur ordre", "Soin automatique", "Transport en cours", "Secouriste blessé"][aidState ?? 0]}</strong>
                  {aidLog.map(e => <div className="portion-event" key={e.seq}>{formatEventTime(e.tick, stats.ticksPerDay, stats.clockOffsetTicks)} · {e.text.replace(/^Secours · /, "")}</div>)}
                  {helpers.length > 0 && !net?.atRisk && sentOn(aidPage(aid)) && <div role="status">Un ordre de secours attend déjà. Les autres, annulation comprise, se donnent ensuite, un à la fois.</div>}
                  {aidState === 5 && <div>{sel.name} {aidPhrase.finishing(stats.names[aid[4]])} · encore ≈ {aidTime(aid[5], stats.speed)}. Sans ordre, le triage continue.
                    {helpers.length ? ` Le renfort cesse de se défendre et peut perdre le contact après deux détours. Délai accepté au départ jusqu’à ${aidTime(60, stats.speed)} de plus, sans ennemi supplémentaire.` : " Soutien impossible · personne de disponible avec un trajet praticable."}</div>}
                  {aidState === 2 && <div>Le secouriste peut corriger son trajet deux fois. Annulez pour rendre la main au triage.</div>}
                  {aidState === 1 && <div>Sans ordre, le triage continue. Sur ordre, le secouriste cesse de se défendre.{!helpers.length && " Personne de disponible avec un trajet praticable."}</div>}
                  {aidState && bleed !== 0xffffffff && <div>Au débit actuel, hémorragie fatale dans ≈ {aidTime(bleed, stats.speed)} à ×{stats.speed}{stats.paused && " · en pause"}. Estimations si le blessé reste sur place, sans nouvelle plaie ni interruption.</div>}
                  {aidState === 3 && <div>{helpers[0]?.walk > 0 && "Le secouriste peut s’arrêter près du blessé ou changer de trajet si celui-ci tombe. "}
                    {helpers.length === 1 && helpers[0].reason === 0 && "Aucun autre secouriste disponible avec un trajet praticable."}
                    {helpers.length > 1 && "Après deux détours, le secours peut échouer."}</div>}
                  {helpers.map(h => (
                    <div className="portion-event" key={h.id}>
                      <b>{stats.names[h.id]}</b> · {(aidState === 1 || aidState === 5 || (aidState === 3 && h !== helpers[0])) && h.job !== 0 ? "interrompt son activité" : "activité"} · {JOB_LABELS[h.job]}
                      <div>Mêlée {h.melee} · manipulation {h.hands} %</div>
                      <div className={h.danger ? "aid-warning" : ""}>{h.points.length / 2 - 1} {h.points.length === 4 ? "case" : "cases"} · {h.danger} {h.danger > 1 ? "ennemis" : "ennemi"} à portée du trajet</div>
                      {(bleed !== 0xffffffff || h.first === 0xffffffff) && <b className={h.first >= bleed ? "aid-warning" : ""}>{aidComparison(h.first, bleed, stats.speed)}</b>}
                      {h.first !== 0xffffffff && <div>Marche ≈ {aidTime(h.walk, stats.speed)}{bleed !== 0xffffffff && " · compression " + aidTime(h.first, stats.speed)} · fin {aidTime(h.finish, stats.speed)}</div>}
                      {!!h.reason && <div>{aidState === 5 ? "Soutien" : "Remplacement"} impossible · {medicReasons[h.reason]}</div>}
                      {aidState === 5 && h.reason === 0 && <div>{h.cover ? "En bleu, arrivée du renfort. En orange, repli prévu après le pansement. L’abri est vérifié au départ." : "Pas de repli court hors de portée. Soutien direct uniquement."}</div>}
                      {aidState === 5 && h.reason === 0 && <div className="aid-warning">{supportRisk(h.id, h.job)}</div>}
                      {aidState === 3 && h.reason === 0 && h !== helpers[0] && <div className="aid-warning">
                        {stats.names[h.id]} cesse de se défendre. {aidPhrase.dropped(stats.names[helpers[0].id])} Gain incertain si le blessé bouge ou reçoit un coup.
                      </div>}
                      <div className="aid-buttons">
                        {aidState === 5 && h.reason === 0 && h.cover > 0 && aidButton(aidPage(aid), supportName(patient, h, true), () => sendSupport(aid, patient, h, true),
                          `Rendez-vous à couvert · après le soin, repli vers (${h.points[2*h.cover]}, ${h.points[2*h.cover+1]}) tant que la case reste hors de portée`)}
                        {aidState === 5 && h.reason === 0 && aidButton(aidPage(aid), supportName(patient, h, false), () => sendSupport(aid, patient, h), `Envoyer ${stats.names[h.id]} soigner ${sel.name}`)}
                        {aidState === 3 && h.reason === 0 && h !== helpers[0] && replaceButton(aid, patient, helpers[0].id, h,
                          `Remplacer ${stats.names[helpers[0].id]} par ${stats.names[h.id]} (−${aidTime(helpers[0].first - h.first, stats.speed)})`)}
                        <button onClick={() => { setPreview(h.id); rendererRef.current?.frameAidRoute(h.points); }}>{route === h ? "Cadrer le trajet" : "Voir le trajet"}</button>
                        {aidState !== 3 && aidState !== 5 && firstAidButton(h)}
                      </div>
                    </div>
                  ))}
                </section>
              )}
              {stats.storyNotes["p" + sel.id] && <details className="story-memories" open>
                <summary>Souvenirs · {sel.name}</summary>
                <ul className="panel-relations">
                  {stats.storyNotes["p" + sel.id].map((line) => <li key={line}>{line}</li>)}
                </ul>
              </details>}
              <div className="panel-weapon">Arme : {sel.weapon >= 0 ? WEAPON_NAMES[sel.weapon] ?? "?" : "à mains nues"}</div>
              <div className="panel-apparel">Habit : {sel.apparel >= 0 ? APPAREL_NAMES[sel.apparel] ?? "?" : "rien"}</div>
              {sel.traits.length > 0 && (
                <div className="panel-traits">
                  Traits :{" "}
                  {sel.traits.map((t, i) => (
                    <span key={t}>
                      {i > 0 ? ", " : ""}
                      <span className="panel-trait" title={TRAIT_HINTS[t] ?? ""}>
                        {TRAIT_LABELS[t] ?? "?"}
                      </span>
                    </span>
                  ))}
                </div>
              )}
              <div className={`panel-comfort${sel.comfort !== null && sel.comfort < 50 ? " cold" : ""}`}>
                Ressenti : {sel.comfort === null ? "…" : formatTemperature(sel.comfort)}
              </div>

              {!sel.hostile && (
                <>
                  <div className="panel-section">Besoins</div>
                  <Bar label="PV" value={sel.hp} />
                  <Bar label="Faim" value={sel.hunger} />
                  <Bar label="Repos" value={sel.rest} />
                  <Bar label="Humeur" value={sel.mood} />
                  <div className="panel-mood">
                    {sel.moodLabel}
                    {sel.breaking ? <b> · craque !</b> : ""}
                  </div>
                  {!!mealState && (
                    <section className="portion" aria-label="Suivi du repas">
                      <strong>{sel.name} · {mealStatus}</strong>
                      <details open={mealState === 11 || mealState === 10 || undefined}>
                        <summary>Parts disponibles · {supplies.units} sur {supplies.total} au sol · {supplies.points / 10000} % de satiété</summary>
                        <div>Valeur brute avant plafonnement · 100 % = une jauge. Hors portée {supplies.blocked} · réservées {supplies.held}.</div>
                        <div style={{maxHeight: 150, overflowY: "auto"}}>
                          {supplies.rows.map(([id, kind, x, y, count, unit, owner, free, reachable]) =>
                            <button key={id} onClick={() => actionsRef.current?.focusTile(x, y)}>
                              {count} × {ITEM_NAMES[kind]} ({x}, {y}) · {unit / 10000} % chacun
                              <br />{reachable ? "Trajet possible" : "Sans trajet"} · part libre {free}
                              {owner !== 0xffffffff && <> · réservation de {stats.names[owner] ?? "colon " + owner} ({count - free} unités)</>}
                            </button>)}
                        </div>
                      </details>
                      {mealState === 11 && !supplies.units && <button onClick={() => actionsRef.current?.focusTile(portion[1], portion[2])}>Voir la limite du trajet ({portion[1]}, {portion[2]}) vers ({portion[3]}, {portion[4]})</button>}
                      {mealState === 11 && !supplies.units && portion[5] === 0 && <div>
                        {portion[6] ? "Confinement en cours · passage à réévaluer après l’alerte." : "Un seul rocher ne suffit pas. Les passages à plusieurs percements restent à explorer."}
                      </div>}
                      {mealState === 11 && portion[5] === 1 && <>
                        <div>Un rocher à ouvrir · {portion[6] / 60} s de travail de base à ×1, hors trajet et attente.</div>
                        <div>Ensuite, trajet possible vers la pile nº {portion[10]} si elle reste disponible. Aucun repas réservé.</div>
                        {portion[7] ? <strong>{portion[8] === 0xffffffff ? "Minage demandé · en attente" :
                          (stats.names[portion[8]] ?? "Colon " + portion[8]) + " · minage " + Math.floor(portion[9] * 100 / portion[6]) + " %"}</strong> :
                        <button onClick={() => {
                        const [, x, y] = portion;
                        actionsRef.current?.focusTile(x, y);
                        bridgeRef.current?.issue(encodeDesignate(DESIGNATION.Mine, x, y, x, y));
                      }}>Désigner le rocher à miner ({portion[1]}, {portion[2]})</button>}
                      </>}
                      {mealState !== 11 && beneficiary === sel.id && <>
                        {mealState === 1 && <MealRoutes row={portion} names={stats.names} send={(id, job) => bridgeRef.current?.issue(encodeBringMeal(portion, id, job))} />}
                        {mealState >= 12 && <div>{stats.names[portion[11]]} apporte la portion.</div>}
                        <div>{mealState === 4 && "Au plus "}{amount} × {ITEM_NAMES[food]} · fraîcheur {Math.floor(fresh / 10)} %</div>
                        <button onClick={() => actionsRef.current?.focusTile(foodX, foodY)}>{mealState === 13 ? "Voir le porteur" : "Voir la pile"} ({foodX}, {foodY}) · {distance} pas</button>
                        {mealState === 1 && <button className="portion-go" onClick={() => bridgeRef.current?.issue(encodePortion(portion, false))}>
                          Aller manger maintenant
                        </button>}
                        {(mealState === 2 || mealState === 3 || mealState >= 12) && <button onClick={() => bridgeRef.current?.issue(encodePortion(portion, true))}>Annuler le retrait</button>}
                      </>}
                      {mealLog.map(e => <div className="portion-event" key={e.seq}>{formatEventTime(e.tick, stats.ticksPerDay, stats.clockOffsetTicks)} · {e.text.replace(/^Repas · /, "")}</div>)}
                    </section>
                  )}
                </>
              )}

              <div className="panel-section">Santé</div>
              <Bar label="Sang" value={sel.blood} />
              <Bar label="Conscience" value={sel.consciousness} />
              {sel.downed && <div className="panel-downed">à terre</div>}
              {sel.sickHours > 0 && <div className="panel-sick">Malade : encore {sel.sickHours} h</div>}
              {sel.injuries.length > 0 && (
                <ul className="panel-injuries">
                  {sel.injuries.map((inj, i) => (
                    <li key={i}>{formatInjury(inj.part, inj.severity, inj.bleeding, inj.tended ? 1 : 0)}</li>
                  ))}
                </ul>
              )}

              <div className="panel-section">Compétences</div>
              <div className="skill-row">
                <span className="skill-label">Mêlée</span>
                <span className="skill-level">niv. {sel.meleeLevel}</span>
                <span className="bar-track">
                  <span
                    className="bar-fill"
                    style={{ width: `${Math.min(100, (sel.meleeXp / xpToNext(sel.meleeLevel)) * 100)}%` }}
                  />
                </span>
              </div>
              <div className="skill-row">
                <span className="skill-label">Tir</span>
                <span className="skill-level">niv. {sel.rangedLevel}</span>
                <span className="bar-track">
                  <span
                    className="bar-fill"
                    style={{ width: `${Math.min(100, (sel.rangedXp / xpToNext(sel.rangedLevel)) * 100)}%` }}
                  />
                </span>
              </div>
              {!sel.hostile &&
                sel.skills.map((s) => (
                  <div className="skill-row" key={s.work}>
                    <span className="skill-label">{WORK_LABELS[s.work]}</span>
                    <span className="skill-level">niv. {s.level}</span>
                    <span className="bar-track">
                      <span
                        className="bar-fill"
                        style={{ width: `${Math.min(100, (s.xp / s.xpToNext) * 100)}%` }}
                      />
                    </span>
                  </div>
                ))}

              {!sel.hostile && !sel.trader && (
                <>
                  <div className="panel-section">Relations</div>
                  {sel.relations.length === 0 ? (
                    <div className="panel-relations-empty">Ne connaît personne encore</div>
                  ) : (
                    <ul className="panel-relations">
                      {sel.relations.map((r) => (
                        <li key={r.other}>
                          {stats.names[r.other] || `Colon ${r.other}`} · {r.value} · {opinionLabel(r.value)}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}

              {selectionHelpLine(sel.hostile || sel.trader ? "stranger" : "colonist")}
              {lostLevel < IN_ROW && lostNotice}
            </div>
          )}

          <CommandDock actions={dockActions} toolLabel={TOOLS.find((t) => t.id === tool)?.label ?? "Sélection"} toolGroup={tool in BUILD_TOOL_KIND ? "build" : "orders"} selected={tool === "select"} activePanel={activePanel} onSelect={() => setTool("select")} material={material} onMaterial={setMaterial} />
          {heatMode && (
            <div className="heat-legend">
              <span>{formatTemperature(HEAT_COLD)}</span>
              <span className="heat-legend-bar" />
              <span>{formatTemperature(HEAT_HOT)}</span>
            </div>
          )}
          {compact && toolHint}
          {showWork && (
            // Frère du canvas : ses écouteurs souris ne voient pas ces clics.
            <div className="work-panel" onContextMenu={(e) => e.preventDefault()}>
              <div className="panel-title">Travail{raidInTitle}<button className="panel-close" aria-label="Fermer le travail" onClick={closePanel}><Icon name="close" size={18} /></button></div>
              <div className="work-table-scroll" tabIndex={0} aria-label="Priorités de travail, tableau défilable" onFocus={(e) => revealCell(e.target)}><table className="work-table">
                <thead>
                  <tr>
                    <th />
                    {WORK_LABELS.map((label) => (
                      <th key={label}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {workRows.map((row) => (
                    <tr key={row.id}>
                      <th>{stats.names[row.id] ?? `Colon ${row.id}`}</th>
                      {row.prio.map((p, w) => (
                        <td key={w}>
                          <button
                            className={`work-cell p${p}`}
                            onClick={() => cyclePriority(row.id, w, p, 1)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              cyclePriority(row.id, w, p, -1);
                            }}
                            title={`${WORK_LABELS[w]} · niveau ${levels.get(row.id)?.[w] ?? "?"} · clic : priorité suivante, clic droit : précédente`}
                          >
                            {p === 0 ? "—" : p}
                            <small>niv. {levels.get(row.id)?.[w] ?? "?"}</small>
                          </button>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table></div>
              <div className="help">1 = urgent, 4 = en dernier, — = jamais. Le niveau indique la compétence.</div>
              <div className="help">À priorité égale, un colon libre essaie dans cet ordre : {WORK_ORDER.map((w) => WORK_LABELS[w]).join(" → ")}.</div>
              <div className="help">Après une coupe, il peut ranger aussitôt si Ranger est activé.</div>
            </div>
          )}
          {showCraft && (
            <CraftingPanel
              stored={stats.stored}
              targets={stats.craftTargets}
              hasCraftingSpot={stats.hasCraftingSpot}
              hasForge={stats.hasForge}
              onSetTarget={setCraftTarget}
              alert={raidInTitle}
              onClose={() => setShowCraft(false)}
            />
          )}
          {showResearch && (
            <ResearchPanel
              state={researchInfo}
              hasResearchBench={stats.hasResearchBench}
              onSelect={setResearch}
              onStop={() => setResearch(255)}
              alert={raidInTitle}
              onClose={() => setShowResearch(false)}
            />
          )}
          {showTrade && stats.traderPresent >= 0 && (
            <TradePanel
              traderName={stats.names[stats.traderPresent] || "inconnu"}
              offers={tradeOffers(stats.traderOffers)}
              stored={stats.stored}
              buyPrices={stats.buyPrices}
              onTrade={proposeTrade}
              alert={raidInTitle}
              onClose={() => setShowTrade(false)}
            />
          )}
          {showFactions && (
            <FactionsPanel
              goodwill={stats.goodwill}
              lastRaidFaction={stats.lastRaidFaction}
              stored={stats.stored}
              buyPrices={stats.buyPrices}
              onGift={giftFaction}
              alert={raidInTitle}
              onClose={() => setShowFactions(false)}
            />
          )}
          {album && session && <AlbumPage key={JSON.stringify([net?.foundedAt, worldNet?.playerKey])} source={album} close={() => setAlbum(null)}
            initial={localPins.current} warning={albumWarning} update={pins => { localPins.current = pins; }}
            room={session.mode === "multi" ? {
              server: session.server, name: session.room, tick: albumTick.current,
              player: worldSession ? (worldNet?.playerKey ? "world:" + worldNet.playerKey : "") : "room:" + session.name,
              foundedAt: net?.foundedAt,
            } : undefined} />}
          {showJournal && (
            <JournalPanel
              own={own}
              openAlbum={openAlbum}
              entries={eventLogRef.current}
              ticksPerDay={stats.ticksPerDay}
              clockOffsetTicks={stats.clockOffsetTicks}
              filter={journalFilter}
              onFilterChange={setJournalFilter}
              alert={raidInTitle}
              onClose={() => setShowJournal(false)}
              resolveTarget={(kind, arg) => actionsRef.current?.resolveEventTarget(kind, arg) ?? null}
              onActivate={(kind, arg) => actionsRef.current?.focusEvent(kind, arg)}
            />
          )}
          {showOptions && (
            <div className="options-panel" onContextMenu={(e) => e.preventDefault()}>
              <div className="panel-title">Options{raidInTitle}<button className="panel-close" aria-label="Fermer les options" onClick={closePanel}><Icon name="close" size={18} /></button></div>
              <div className="panel-section">Son · {sound.muted ? 0 : sound.volume} %</div>
              <div className="options-row">
                <input type="range" min="0" max="100" aria-label="Volume sonore"
                  style={{ accentColor: "var(--ui-accent)", width: "58%" }}
                  value={sound.muted ? 0 : sound.volume}
                  onChange={(e) => updateSound({ volume: e.currentTarget.valueAsNumber, muted: false })} />
                <button onClick={() => updateSound(sound.muted || !sound.volume
                  ? { volume: sound.volume || 35, muted: false } : { ...sound, muted: true })}>
                  {sound.muted || !sound.volume ? "Activer le son" : "Couper le son"}
                </button>
              </div>
              <div className="panel-section">Dose de menace</div>
              {!multi || (net?.isHost ?? false) ? (
                <div className="options-row">
                  {DIFFICULTY_LABELS.map((label, level) => (
                    <button
                      key={level}
                      className={stats.difficulty === level ? "active" : ""}
                      onClick={() => bridgeRef.current?.issue(encodeSetDifficulty(level))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="help">réglée par l'hôte : {DIFFICULTY_LABELS[stats.difficulty] ?? "Normal"}</div>
              )}
              {stats.difficulty === DIFFICULTY.Peaceful && (
                <div className="help">paisible : plus aucun raid, le reste de la vie de la colonie continue</div>
              )}
              {session?.mode === "solo" && worldSession === null && (
                <button className="wide" disabled={lost} onClick={reviewFirstSteps}>{lost ? "Premiers pas · aucun survivant" : "Revoir les premiers pas"}</button>
              )}
              {!multi && <>
                <div className="panel-section">Récits en solo</div>
                <label className="options-row">
                  <input type="checkbox" checked={storySpeed} onChange={event => {
                    const enabled = event.target.checked;
                    setStorySpeed(enabled);
                    saveStorySpeed(enabled);
                    bridgeRef.current?.setStorySpeed(enabled);
                  }} />
                  Revenir à ×1 pour les choix à durée limitée, y compris les secours et la dernière issue d’un chantier
                </label>
              </>}
              <div className="panel-section">Pause automatique</div>
              {multi ? (
                <div className="help">indisponible en multijoueur</div>
              ) : (
                <>
                  <div className="options-row">
                    <button
                      className={autoPause.enabled ? "active" : ""}
                      onClick={() => updateAutoPause({ ...autoPause, enabled: !autoPause.enabled })}
                    >
                      {autoPause.enabled ? "Activée" : "Désactivée"}
                    </button>
                  </div>
                  <div className="autopause-list">
                    {AUTO_PAUSE_EVENTS.map((def) => (
                      <label key={def.kind} className={autoPause.enabled ? "" : "disabled"}>
                        <input
                          type="checkbox"
                          checked={autoPause.events[def.kind] ?? def.defaultOn}
                          disabled={!autoPause.enabled}
                          onChange={(e) =>
                            updateAutoPause({
                              ...autoPause,
                              events: { ...autoPause.events, [def.kind]: e.target.checked },
                            })
                          }
                        />
                        {def.label}
                      </label>
                    ))}
                  </div>
                  <div className="help">met la partie en pause comme `Espace` quand l'un des événements cochés survient</div>
                </>
              )}
              <div className="panel-section">Graphismes</div>
              <div className="help">Rapport de pixels</div>
              <div className="options-row">
                {PIXEL_RATIO_OPTIONS.map((value) => (
                  <button
                    key={String(value)}
                    className={graphics.pixelRatio === value ? "active" : ""}
                    onClick={() => updateGraphics({ pixelRatio: value })}
                  >
                    {value === "auto" ? "Auto" : `×${value}`}
                  </button>
                ))}
              </div>
              <div className="help">Densité des props</div>
              <div className="options-row">
                {PROP_DENSITY_OPTIONS.map((value) => (
                  <button
                    key={value}
                    className={graphics.propDensity === value ? "active" : ""}
                    onClick={() => updateGraphics({ propDensity: value })}
                  >
                    {value}
                  </button>
                ))}
              </div>
              <div className="help">Ombres</div>
              <div className="options-row">
                <button className={graphics.shadows ? "active" : ""} onClick={() => updateGraphics({ shadows: true })}>
                  Activées
                </button>
                <button className={!graphics.shadows ? "active" : ""} onClick={() => updateGraphics({ shadows: false })}>
                  Désactivées
                </button>
              </div>
              <div className="help">ombres : appliqué au prochain chargement</div>
              <details className="diagnostics"><summary>Informations techniques</summary><div>{stats.fps} fps · {stats.tps} tps · {stats.drawCalls} appels de rendu</div><div>Tick {stats.tick} · hash {stats.hash}</div>{multi && <div>Retard : {stats.lag} ticks · {net?.players.length ?? 0} joueurs</div>}<div>Richesse : {formatWealth(stats.wealth)} · {DIFFICULTY_LABELS[stats.difficulty]}</div></details>
              <button className="wide" onClick={() => updateGraphics(DEFAULT_GRAPHICS)}>
                Réinitialiser les graphismes
              </button>
              <button className="wide" onClick={() => setShowOptions(false)}>
                Fermer
              </button>
            </div>
          )}
          {caravanOpen && roomTile !== null && !caravanPicking && (
            <CaravanPanel
              fromTile={roomTile}
              colonists={stats.colonistList}
              stored={stats.stored}
              destination={caravanDestination}
              isHost={net?.isHost ?? false}
              waiting={caravanWaiting}
              onPickDestination={() => setCaravanPicking(true)}
              onSend={(pawnIds, items) => {
                if (caravanTo === null) return;
                if (formCaravan(pawnIds, items, caravanTo)) setCaravanOpen(false);
              }}
              onSendWaiting={() => {
                // Les manifestes en attente repartent dès qu'ils ont une
                // destination : `pump` les reprendra au prochain `frame`.
                const dispatcher = dispatcherRef.current;
                if (dispatcher === null || caravanTo === null) return;
                for (let i = 0; i < caravanWaiting; i += 1) {
                  dispatcher.planDestination(caravanTo, (departure) =>
                    worldToast(`Caravane en route vers la case ${departure.toTile}`),
                  );
                }
              }}
              alert={raidInTitle}
              onClose={() => setCaravanOpen(false)}
            />
          )}
        </>
      )}
      {net?.roomDesynced &&
        (net.hostId !== null && net.outliers.includes(net.hostId) ? (
          // §7 : l'hôte ne se resynchronise jamais sur lui-même, la salle
          // reste désynchronisée indéfiniment dans ce cas ; pas de bouton qui
          // ne mènerait à rien (`host_cannot_resync`).
          <div className="banner">
            L'hôte est en désaccord avec la majorité : la partie ne peut pas être réparée automatiquement
          </div>
        ) : (
          <div className="banner">
            Désynchronisation détectée · {outlierNames(net)} · réparation en cours…
            {resyncPending ? (
              " · resynchronisation…"
            ) : (
              <button
                onClick={() => {
                  bridgeRef.current?.rpc("lockstep.requestResync");
                  setResyncPending(true);
                }}
              >
                Resynchroniser
              </button>
            )}
          </div>
        ))}
      {toasts.length > 0 && (
        <div className="toasts" aria-live="polite">
          {toastView.shown.map((t) => {
            const activate = () => {
              if (!t.target) return;
              actionsRef.current?.activateTarget(t.target);
              setToasts((prev) => prev.filter((p) => p.id !== t.id));
            };
            return (
              <div
                key={t.id}
                className={t.target ? "toast clickable" : "toast"}
                role={t.target ? "button" : undefined}
                tabIndex={t.target ? 0 : undefined}
                onClick={t.target ? activate : undefined}
                onKeyDown={
                  t.target
                    ? (e) => {
                        if (e.key !== "Enter" && e.key !== " ") return;
                        e.preventDefault();
                        activate();
                      }
                    : undefined
                }
              >
                {toastLabel(t)}
              </div>
            );
          })}
          {toastView.folded > 0 && <div className="toast toast-folded">+{toastView.folded} plus anciennes · Journal</div>}
        </div>
      )}
      {notice && <div className="notice">{notice}</div>}
    </div>
  );
}

/**
 * Écran d'accueil : solo tout de suite, une salle nommée sur un serveur relais,
 * ou le monde partagé — où c'est le globe qui décide de la salle.
 */
function HomeScreen({
  form,
  onChange,
  difficulty,
  onDifficultyChange,
  biome,
  onBiomeChange,
  dayScale,
  onDayScaleChange,
  seed, onSeed,
  rescue, onResume,
  onSolo,
  onJoin,
  onWorld,
  rooms,
  roomsTruncated,
  roomsDayScale,
  roomsError,
  roomFilter,
  onRoomFilterChange,
  roomsLobbyOnly,
  onRoomsLobbyOnlyChange,
  onJoinRoom,
}: {
  form: JoinForm;
  onChange: (f: JoinForm) => void;
  /** Dose de menace de la prochaine partie solo (`render/terrain.ts::DIFFICULTY`), défaut Normal. */
  difficulty: number;
  onDifficultyChange: (v: number) => void;
  biome: SoloBiome;
  onBiomeChange: (v: SoloBiome) => void;
  /** Échelle du jour de la prochaine partie solo (`soloDayScale.ts`), défaut : celle du monde. */
  dayScale: SoloDayScale;
  onDayScaleChange: (v: SoloDayScale) => void;
  seed: number;
  onSeed: (n: number) => void;
  /** Copie de secours d'une partie solo quittée sans sauvegarde. */
  rescue: Rescue | null;
  onResume: () => void;
  onSolo: () => void;
  onJoin: () => void;
  onWorld: () => void;
  /** Dernière liste reçue de `GET /rooms` (`docs/protocol.md` §2), non filtrée. */
  rooms: readonly RoomInfo[];
  roomsTruncated: boolean;
  /** Échelle du jour du serveur listé (`RoomsResponse.dayScale`), pour dater les salles. */
  roomsDayScale: number;
  /** Message bref si le sondage échoue ; `null` tant que tout va bien. */
  roomsError: string | null;
  roomFilter: string;
  onRoomFilterChange: (v: string) => void;
  roomsLobbyOnly: boolean;
  onRoomsLobbyOnlyChange: (v: boolean) => void;
  onJoinRoom: (room: RoomInfo) => void;
}) {
  const connectable = form.server.trim() !== "" && form.name.trim() !== "";
  const ready = connectable && form.room.trim() !== "";
  const needle = roomFilter.trim().toLowerCase();
  const visibleRooms = rooms.filter(
    (room) =>
      (!roomsLobbyOnly || room.state === "lobby") &&
      (needle === "" || roomDisplayName(room).toLowerCase().includes(needle)),
  );
  return (
    <div className="overlay">
      <div className="card">
        <div className="card-title">rimlike</div>
        <div className="solo-settings">
          <label>
            Difficulté
            <select value={difficulty} onChange={(e) => onDifficultyChange(Number(e.target.value))}>
              {DIFFICULTY_LABELS.map((label, level) => (
                <option key={level} value={level}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Biome
            <select
              value={biome}
              onChange={(e) => {
                const value = Number(e.target.value);
                if (isSoloBiome(value)) onBiomeChange(value);
              }}
            >
              {SOLO_BIOMES.map((value) => (
                <option key={value} value={value}>{BIOME_NAMES[value]}</option>
              ))}
            </select>
          </label>
          <label>
            Rythme
            <select
              value={dayScale}
              onChange={(e) => {
                const value = Number(e.target.value);
                if (isSoloDayScale(value)) onDayScaleChange(value);
              }}
            >
              {SOLO_DAY_SCALES.map((value) => (
                <option key={value} value={value}>{SOLO_DAY_SCALE_LABELS[value]}</option>
              ))}
            </select>
          </label>
          <label>Graine
            <input type="number" min={0} max={4294967295} value={seed}
              onChange={(e) => onSeed(Math.min(4294967295, Math.max(0, Math.trunc(Number(e.target.value)))))} />
          </label>
        </div>
        {rescue && <>
          <button className="wide primary" onClick={onResume}>Reprendre la partie interrompue · jour {rescue.day}</button>
          <div className="help">Copie de secours automatique. Une nouvelle partie solo la remplacera. Votre sauvegarde reste à part.</div>
        </>}
        <button className={rescue ? "wide" : "wide primary"} onClick={onSolo}>
          Partie solo
        </button>
        <div className="card-sep">ou</div>
        <div className="card-subtitle">Multijoueur</div>
        <label>
          Serveur
          <input value={form.server} onChange={(e) => onChange({ ...form, server: e.target.value })} />
        </label>
        <label>
          Nom
          <input value={form.name} onChange={(e) => onChange({ ...form, name: e.target.value })} />
        </label>
        <button
          className="wide"
          disabled={!connectable}
          onClick={() => {
            if (connectable) onWorld();
          }}
        >
          Monde partagé
        </button>
        <div className="help">Choisissez votre case sur le globe : le serveur donne la salle et la graine.</div>
        <div className="card-sep">ou</div>
        <label>
          Salle
          <input value={form.room} onChange={(e) => onChange({ ...form, room: e.target.value })} />
        </label>
        <button
          className="wide"
          disabled={!ready}
          onClick={() => {
            if (ready) onJoin();
          }}
        >
          Rejoindre
        </button>
        <div className="help">
          Paramètres d'URL acceptés : ?server=…&amp;room=…&amp;name=… ou ?server=…&amp;name=…&amp;world=1
        </div>

        <div className="card-sep">ou</div>
        <div className="card-subtitle">Salles ouvertes</div>
        <div className="rooms-filters">
          <input
            className="rooms-filter-text"
            placeholder="filtrer par nom…"
            value={roomFilter}
            onChange={(e) => onRoomFilterChange(e.target.value)}
          />
          <label className="rooms-lobby-only">
            <input
              type="checkbox"
              checked={roomsLobbyOnly}
              onChange={(e) => onRoomsLobbyOnlyChange(e.target.checked)}
            />
            en attente seulement
          </label>
        </div>
        {roomsError !== null ? (
          <div className="help">serveur injoignable</div>
        ) : (
          <>
            <ul className="lobby rooms-list">
              {visibleRooms.map((room) => {
                const full = room.players >= room.maxPlayers;
                return (
                  <li key={room.name}>
                    <div className="rooms-room-info">
                      <b>{roomDisplayName(room)}</b>
                      <div className="help">
                        {roomStateLabel(room.state)} · {room.players}/{room.maxPlayers} joueurs · jour{" "}
                        {roomDay(room.tick, roomsDayScale)}
                      </div>
                    </div>
                    <button className="small" disabled={full} onClick={() => onJoinRoom(room)}>
                      {full ? "Complète" : "Rejoindre"}
                    </button>
                  </li>
                );
              })}
              {visibleRooms.length === 0 && <li className="empty">aucune salle ouverte</li>}
            </ul>
            {roomsTruncated && <div className="help">et d'autres…</div>}
          </>
        )}
      </div>
    </div>
  );
}

/** Chargement du globe : sobre, mais on dit ce qui se passe et où. */
function GlobeLoading({
  load,
  server,
  onCancel,
}: {
  load: GlobeLoad;
  server: string;
  onCancel: () => void;
}) {
  if (load.kind === "failed") {
    return (
      <div className="overlay">
        <div className="card">
          <div className="card-title">Globe indisponible</div>
          <div className="help">{load.message}</div>
          <div className="help">Vérifiez que le serveur monde tourne bien sur {server}.</div>
          <button className="wide" onClick={onCancel}>
            Retour à l'accueil
          </button>
        </div>
      </div>
    );
  }
  const progress = load.kind === "loading" ? load.progress : null;
  const kilobytes = progress === null ? 0 : Math.round(progress.received / 1024);
  return (
    <div className="overlay">
      <div className="card">
        <div className="card-title">Chargement du globe…</div>
        <div className="help">
          {progress === null
            ? `Contact de ${server}`
            : progress.phase === "download"
              ? `Téléchargement : ${kilobytes} Ko`
              : "Désérialisation des cases…"}
        </div>
        <div className="help">Le globe ne se télécharge qu'une fois : il ne change pas.</div>
      </div>
    </div>
  );
}

/** Salle d'attente : composition, puis démarrage par l'hôte. */
function Lobby({
  room,
  net,
  kept,
  seed,
  onSeed,
  imposedSeed,
  difficulty,
  onDifficulty,
  onBackToWorld,
  onRetry,
  onGoHome,
  onStart,
}: {
  room: string;
  net: LockstepState | null;
  /** Ordres en suspens des connexions précédentes à cette salle : « Réessayer » part d'un client qui les ignore. */
  kept: OrderDoubt | undefined;
  seed: number;
  onSeed: (v: number) => void;
  /** Graine dictée par la case du globe, `null` en salle simple. */
  imposedSeed: number | null;
  /** Dose de menace choisie par l'hôte (`render/terrain.ts::DIFFICULTY`). */
  difficulty: number;
  onDifficulty: (v: number) => void;
  /** Présent en mode monde : de quoi ressortir sans recharger la page. */
  onBackToWorld: (() => void) | null;
  /** Relance une connexion neuve après l'abandon de la reconnexion automatique. */
  onRetry: () => void;
  /** Retour complet à l'accueil (bandeau « Serveur injoignable »). */
  onGoHome: () => void;
  onStart: () => void;
}) {
  const leave = <>
    {onBackToWorld && (
      <button className="wide" onClick={onBackToWorld}>
        Retour au monde
      </button>
    )}
    <button className="wide" onClick={onGoHome}>
      Retour à l'accueil
    </button>
  </>;
  // Le compte de la connexion en cours n'entre dans `kept` qu'en quittant `atRisk` : jamais deux fois.
  const doubt = describeDoubt(addDoubt(kept, net?.atRisk ?? NO_DOUBT));
  const doubtLine = doubt && <div className="help"><strong>{doubt.title}</strong> {doubt.text}</div>;
  if (net === null || net.phase === "connecting") {
    return (
      <div className="overlay">
        <div className="card">
          <div className="card-title">
            {net?.reconnecting ? `Reconnexion à la salle ${room}…` : `Connexion à la salle ${room}…`}
          </div>
          {net?.reconnecting && net.attempts > 0 && (
            <div className="help" role="status">
              {net.lastError?.code === "room_full"
                ? "La salle est pleine. Votre place d’avant la coupure peut encore se libérer, nouveaux essais pendant 45 secondes environ."
                : `Tentative ${net.attempts}…`}
            </div>
          )}
          {doubtLine}
          {leave}
        </div>
      </div>
    );
  }
  if (net.phase === "closed") {
    // Une coupure ordinaire (fermeture volontaire du serveur, salle détruite)
    // ne passe jamais par `reconnect()` : `reconnecting` reste faux. Une
    // reconnexion qui a fini par abandonner (`ReconnectingTransport`, après
    // `MAX_RECONNECT_ATTEMPTS`) le laisse à vrai — c'est le seul cas où on
    // propose de relancer plutôt que de renvoyer vers le monde ou l'accueil.
    const abandoned = net.reconnecting;
    // Refusé à l'entrée ou après la coupure : la place peut se libérer plus tard.
    const full = !abandoned && net.lastError?.code === "room_full";
    return (
      <div className="overlay">
        <div className="card">
          <div className="card-title">{abandoned ? "Serveur injoignable" : full ? "Salle pleine" : net.playerId === null ? "Salle inaccessible" : "Connexion perdue"}</div>
          <div className="help">
            {full ? `Toutes les places de la salle ${room} sont prises. Réessayez quand quelqu’un en sera sorti.`
              : net.lastError && net.lastError.code !== "room_full" ? net.lastError.message : "Le serveur a fermé la connexion."}
            {abandoned ? ` Après ${net.attempts} tentative${net.attempts > 1 ? "s" : ""} de reconnexion.` : ""}
          </div>
          {doubtLine}
          {(abandoned || full) && (
            <button className="wide primary" onClick={onRetry}>
              Réessayer
            </button>
          )}
          {leave}
        </div>
      </div>
    );
  }
  return (
    <div className="overlay">
      <div className="card">
        <div className="card-title">Salle {net.room}</div>
        <ul className="lobby">
          {net.players.map((p) => (
            <li key={p.id}>
              {p.name}
              {p.id === net.hostId ? " · hôte" : ""}
              {p.id === net.playerId ? " · vous" : ""}
            </li>
          ))}
        </ul>
        {net.phase === "running" ? (
          <div className="help">Partie en cours : réception de l'état du host…</div>
        ) : net.isHost ? (
          <>
            <label>
              Graine
              <input
                type="number"
                value={imposedSeed ?? seed}
                disabled={imposedSeed !== null}
                onChange={(e) => onSeed(Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0)}
              />
            </label>
            {imposedSeed !== null && (
              <div className="help">Graine imposée par la case : {imposedSeed}</div>
            )}
            <label>
              Difficulté
              <select value={difficulty} onChange={(e) => onDifficulty(Number(e.target.value))}>
                {DIFFICULTY_LABELS.map((label, level) => (
                  <option key={level} value={level}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button className="wide primary" onClick={onStart}>
              Démarrer
            </button>
            <div className="help">Carte 128×128 · pas de pause en multijoueur</div>
          </>
        ) : (
          <div className="help">En attente du démarrage par l'hôte…</div>
        )}
        {net.lastError && <div className="help">Erreur : {net.lastError.message}</div>}
        {onBackToWorld && (
          <button className="wide" onClick={onBackToWorld}>
            Retour au monde
          </button>
        )}
      </div>
    </div>
  );
}

function Bar({ label, value }: { label: string; value: number }) {
  const v = Math.max(0, Math.min(100, value));
  const tone = v < 10 ? "crit" : v < 30 ? "low" : "";
  return (
    <div className="bar">
      <span className="bar-label">{label}</span>
      <span className="bar-track">
        <span className={`bar-fill ${tone}`} style={{ width: `${v}%` }} />
      </span>
      <span className="bar-value">{Math.round(v)}%</span>
    </div>
  );
}
