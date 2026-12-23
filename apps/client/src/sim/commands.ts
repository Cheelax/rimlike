/**
 * Encodage des commandes du joueur, sans les appliquer.
 *
 * Ce sont les octets postcard que le serveur relaie tels quels et que
 * `SimHandle.applyEncoded` relit chez chaque client. Solo comme multi passent
 * par ici : un seul chemin, donc pas de divergence entre les deux modes.
 *
 * Ces fonctions appellent des fonctions associées du WASM : elles supposent
 * l'init wasm-bindgen faite, c'est-à-dire un `SimHandle.create`/`restore`
 * déjà résolu. C'est toujours le cas dans l'application (on encode en
 * réaction à une action du joueur, donc bien après le chargement).
 */
import { WasmSim } from "../wasm/sim.js";

/** Commande vide, pour éprouver le lockstep sans gameplay. */
export function encodeNop(): Uint8Array {
  return WasmSim.encode_nop();
}

export function encodeMoveTo(pawn: number, x: number, y: number): Uint8Array {
  return WasmSim.encode_move_to(pawn, x, y);
}

/** `kind` suit `DESIGNATION` de `render/terrain.ts`. */
export function encodeDesignate(kind: number, x0: number, y0: number, x1: number, y1: number): Uint8Array {
  return WasmSim.encode_designate(kind, x0, y0, x1, y1);
}

/** `zone` suit `ZONE` de `render/terrain.ts`. */
export function encodeSetZone(zone: number, x0: number, y0: number, x1: number, y1: number): Uint8Array {
  return WasmSim.encode_set_zone(zone, x0, y0, x1, y1);
}

/** `kind` suit `BUILD_KIND`, `material` suit `MATERIAL`. */
export function encodeBuild(
  kind: number,
  material: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Uint8Array {
  return WasmSim.encode_build(kind, material, x0, y0, x1, y1);
}

export function encodeCancelBuild(x0: number, y0: number, x1: number, y1: number): Uint8Array {
  return WasmSim.encode_cancel_build(x0, y0, x1, y1);
}

export function encodeAttack(pawn: number, target: number): Uint8Array {
  return WasmSim.encode_attack(pawn, target);
}

/** Outil de dev : fait entrer un raid tout de suite. */
export function encodeTriggerRaid(): Uint8Array {
  return WasmSim.encode_trigger_raid();
}

/** Visite immédiate d'un marchand (débogage). */
export function encodeTriggerTraderVisit(): Uint8Array {
  return WasmSim.encode_trigger_trader_visit();
}

/** `work` suit `sim::WorkType`, `priority` : 1 haute … 4 basse, 0 désactivé. */
export function encodeSetPriority(pawn: number, work: number, priority: number): Uint8Array {
  return WasmSim.encode_set_priority(pawn, work, priority);
}

/**
 * Départ d'une caravane : les colons quittent la carte et leur manifeste entre
 * dans la file des départs du sim (`docs/protocol.md` §12.7).
 *
 * `itemKinds` suit `sim::ItemKind` (l'index de `ITEM_NAMES` de `terrain.ts`),
 * apparié avec `itemCounts` dans l'ordre. La destination, elle, n'est pas dans
 * la commande : le voyage appartient au serveur monde, le sim ne connaît que
 * les deux bouts.
 */
export function encodeFormCaravan(
  pawnIds: readonly number[],
  itemKinds: readonly number[],
  itemCounts: readonly number[],
): Uint8Array {
  return WasmSim.encode_form_caravan(
    Uint32Array.from(pawnIds),
    Uint8Array.from(itemKinds),
    Uint32Array.from(itemCounts),
  );
}

/**
 * Vidange des `count` premiers manifestes de la file des départs, à émettre
 * une fois qu'ils sont partis chez le serveur monde. **Commande lockstep** :
 * la lecture de la file est locale mais son vidage doit se faire au même tick
 * chez tout le monde, sinon les sims divergent (`docs/protocol.md` §12.7).
 */
export function encodeClearDepartures(count: number): Uint8Array {
  return WasmSim.encode_clear_departures(count);
}

/** Arrivée d'une caravane : le manifeste voyage **dans** la commande. */
export function encodeArriveCaravan(manifest: Uint8Array): Uint8Array {
  return WasmSim.encode_arrive_caravan(manifest);
}

/**
 * Avance rapide abstraite d'une colonie gelée (`docs/protocol.md` §11.6).
 * `ticks` est le `frozenTicks` du `snapshot` : à n'émettre qu'une fois, par
 * l'hôte, en première commande après la réouverture (voir `worker/sim.worker.ts`
 * et `LockstepClient.consumeFrozenTicks`).
 */
export function encodeFastForward(ticks: number): Uint8Array {
  return WasmSim.encode_fast_forward(ticks);
}

/**
 * Objectif de fabrication d'un genre. `kind` suit `sim::ItemKind` (6 gourdin,
 * 7 épieu, 8 arc, 14 tunique, 15 manteau, 17 lingot à la forge, 18 épée) ; un
 * genre sans recette est ignoré par le sim. `target` n'a pas de borne côté
 * sim, mais le panneau Fabrication le contient à 0..20
 * (`render/terrain.ts::clampCraftTarget`).
 */
export function encodeSetCraftTarget(kind: number, target: number): Uint8Array {
  return WasmSim.encode_set_craft_target(kind, target);
}

/**
 * Marque (`on`) ou démarque un animal comme gibier (`sim::Command::Hunt`). La
 * chasse se désigne par bête, pas par rectangle : `animal` est l'id lu dans
 * le tampon `animals` (voir `render/terrain.ts::ANIMAL_STRIDE`).
 */
export function encodeHunt(animal: number, on: boolean): Uint8Array {
  return WasmSim.encode_hunt(animal, on);
}

/**
 * Marque (`on`) ou démarque une bête **sauvage** pour l'apprivoisement
 * (`sim::Command::Tame`). Exclusif de la chasse : marquer l'un retire l'autre
 * côté sim. `animal` est l'id lu dans le tampon `animals`, comme `encodeHunt`.
 */
export function encodeTame(animal: number, on: boolean): Uint8Array {
  return WasmSim.encode_tame(animal, on);
}

/**
 * Marque une bête **de la colonie** pour l'abattoir (`sim::Command::Slaughter`) :
 * un colon la rejoint, l'abat, et sa dépouille se dépèce comme celle d'une
 * bête chassée. Refusée en silence par le sim sur une bête sauvage (elle se
 * chasse). Pas de paramètre `on` contrairement à `encodeHunt`/`encodeTame` :
 * le marquage ne se retire pas une fois posé.
 */
export function encodeSlaughter(animal: number): Uint8Array {
  return WasmSim.encode_slaughter(animal);
}

/**
 * Climat hérité de la case du globe à la fondation d'une colonie neuve
 * (`docs/protocol.md` §11.6 « Le climat, hérité une fois »).
 * `baseTemperature`/`amplitude` viennent de `ServerStartMessage.climate`
 * (dixièmes de °C, `@rimlike/protocol`) : à n'émettre qu'une fois, par
 * l'hôte, en première commande après le `start` (voir `worker/sim.worker.ts`,
 * `worker/startClimate.ts` et `LockstepClient.consumeStartClimate`).
 */
export function encodeSetClimate(baseTemperature: number, amplitude: number): Uint8Array {
  return WasmSim.encode_set_climate(baseTemperature, amplitude);
}

/**
 * Dose de menace du storyteller (`render/terrain.ts::DIFFICULTY` : 0 paisible,
 * 1 facile, 2 normal, 3 difficile). Choisie à l'accueil (solo) ou dans le
 * lobby (hôte, multi), et modifiable ensuite par le menu Options : dans les
 * deux cas la commande passe par `issue`, jamais appliquée directement en
 * multi (voir `worker/startDifficulty.ts`).
 */
export function encodeSetDifficulty(level: number): Uint8Array {
  return WasmSim.encode_set_difficulty(level);
}

/**
 * Jour de l'année hérité du monde à la fondation d'une colonie neuve
 * (`docs/protocol.md` §11.6 « Le calendrier, hérité une fois »).
 * `dayOfYear` vient de `ServerStartMessage.dayOfYear` (`@rimlike/protocol`,
 * dans `0..YEAR_DAYS`) : à n'émettre qu'une fois, par l'hôte, en deuxième
 * commande après le `start`, juste après `encodeSetClimate` (voir
 * `worker/sim.worker.ts`, `worker/startCalendar.ts` et
 * `LockstepClient.consumeStartDayOfYear`).
 */
export function encodeSetCalendar(dayOfYear: number): Uint8Array {
  return WasmSim.encode_set_calendar(dayOfYear);
}

/**
 * Troc avec le marchand de passage (`sim::Command::Trade`). `give`/`take`
 * suivent `sim::ItemKind` : `giveCount` unités de `give` quittent le
 * stockage, `takeCount` unités de `take` arrivent au sol près de l'étal. Un
 * troc refusé par le sim (stock insuffisant, marchand absent ou valeur
 * insuffisante) est silencieux : voir `apps/client/src/trade.ts::tradeBalance`
 * pour prévalider côté UI avant d'émettre.
 */
export function encodeTrade(give: number, giveCount: number, take: number, takeCount: number): Uint8Array {
  return WasmSim.encode_trade(give, giveCount, take, takeCount);
}

/**
 * Technologie cherchée (`sim::research::Tech` : 0 agriculture, 1 médecine,
 * 2 conservation, 3 archerie, 4 maçonnerie, 5 métallurgie — la seule qui
 * déverrouille quelque chose, la forge), ou 255 pour ne plus rien chercher.
 * Une technologie déjà acquise ou un numéro invalide sont ignorés en silence
 * par le sim.
 */
export function encodeSetResearch(tech: number): Uint8Array {
  return WasmSim.encode_set_research(tech);
}

/**
 * Met le feu à une case (`sim::Command::Ignite`, débogage et outil du
 * joueur, `EventKind::FireStarted` arg 2). Sans effet si la case ne porte
 * aucun combustible ou brûle déjà : le sim l'ignore en silence.
 */
export function encodeIgnite(x: number, y: number): Uint8Array {
  return WasmSim.encode_ignite(x, y);
}

export function encodeChooseStory(serial: number, choice: number): Uint8Array {
  return WasmSim.encode_choose_story(serial, choice);
}

export function storyLabel(kind: number, arg: number): string {
  return WasmSim.story_label(kind, arg);
}

export function encodeHostTraveler(pawn: number, x: number, y: number): Uint8Array {
  return WasmSim.encode_host_traveler(pawn, x, y);
}

export function encodeAidTraveler(action: number, pawn: number): Uint8Array {
  return WasmSim.encode_aid_traveler(action, pawn);
}

/**
 * Tribut offert à une faction PNJ (`sim::Command::Gift`, `crates/sim/src/factions.rs`) :
 * `count` unités de `kind` (`sim::ItemKind`) quittent le stockage de la
 * colonie, et sa réputation auprès de `faction` (0 Clan des Cendres,
 * 1 Fraternité du Fer, 2 Guilde des Colporteurs) monte à proportion de leur
 * valeur. Un tribut refusé par le sim (faction inconnue, quantité nulle, stock
 * insuffisant) est silencieux : voir `apps/client/src/factions.ts::giftGain`
 * pour une estimation du gain avant d'émettre.
 */
export function encodeGift(faction: number, kind: number, count: number): Uint8Array {
  return WasmSim.encode_gift(faction, kind, count);
}

/**
 * Réputation imposée par le serveur monde à l'ouverture d'une colonie
 * (`docs/protocol.md` §14 « Réputation partagée ») : remplace les trois
 * réputations du sim d'un coup, sans rien annoncer ni déclencher de
 * représailles — un état de départ, pas un franchissement de seuil. `a`/`b`/`c`
 * viennent de `start.goodwill` (colonie neuve) ou `snapshot.goodwill` (colonie
 * gelée qui rouvre) : à n'émettre qu'une fois, par l'hôte, après `FastForward`
 * et avant les marchands en attente (voir `worker/sim.worker.ts`,
 * `worker/startGoodwill.ts` et `LockstepClient.consumeGoodwill`).
 */
export function encodeSetGoodwill(a: number, b: number, c: number): Uint8Array {
  return WasmSim.encode_set_goodwill(a, b, c);
}

export function encodeGathering(on: boolean, x: number, y: number): Uint8Array {
  return WasmSim.encode_gathering(on, x, y);
}

export function encodeRelieve(pawn: number, helper: number, animal: number, job: number, accept: boolean): Uint8Array {
  return WasmSim.encode_relieve(pawn, helper, animal, job, accept);
}

export function encodeAssignButcher(offer: number[], cancel: boolean): Uint8Array {
  const [, serial, item, pawn, x, y, job] = offer;
  return WasmSim.encode_assign_butcher(serial, item, pawn, x, y, job, cancel);
}

export function encodeReplaceMedic(serial: number, seen: number, patient: number, owner: number, candidate: {id: number, job: number, first: number, danger: number}) {
  return WasmSim.encode_replace_medic(serial, seen, patient, owner, candidate.id, candidate.job, candidate.first, candidate.danger);
}
// Le trajet peut évoluer entre la lecture et le bundle. Le joueur voit le plafond accepté.
export function encodeMedicSupport(row: Uint32Array, medic: number, candidate: {id: number, job: number, first: number, danger: number}, meet = false) {
  return encodeReplaceMedic(row[0], row[1], medic, row[4], {
    ...candidate, first: candidate.first + 60, danger: candidate.danger + (meet ? 0xc0000000 : 0x80000000),
  });
}
export function encodeFirstAid(serial: number, seen: number, patient: number, helper: number, job: number, cancel: boolean): Uint8Array {
  return WasmSim.encode_first_aid(serial, seen, patient, helper, job, cancel);
}
export function encodeRation(enabled: boolean) { return WasmSim.encode_ration(enabled); }
export function encodeReunion(patient: number, medic: number, choice: number) { return WasmSim.encode_reunion(patient, medic, choice); }
export function encodeStone(choice: number) { return WasmSim.encode_seek_stone(choice); }
export function encodeStars(choice: number) { return WasmSim.encode_watch_stars(choice); }
export function encodeAssignBuild(site?: number) { return WasmSim.encode_assign_build(site); }
export function encodeTeachBuild(teach: boolean) { return WasmSim.encode_teach_build(teach); }
export function encodeHarvestMeal(share: boolean) { return WasmSim.encode_harvest_meal(share); }

export function encodeBringFodder(id: number, job: number, item: number, count: number) {
  return WasmSim.encode_bring_fodder(id, job, item, count);
}

export function encodeFrost(action: number, pawn: number, job: number) {
  return WasmSim.encode_frost(action, pawn, job);
}
export function encodeBeacon(phase: number, pawn: number, job: number, stop: boolean) {
  return WasmSim.encode_beacon(phase, pawn, job, stop);
}
export function encodeBringMeal([, serial, pawn, item, job]: number[], helper: number, activity: number): Uint8Array {
  return WasmSim.encode_bring_meal(serial, pawn, item, job, helper, activity);
}
export function encodePortion([, serial, pawn, item, job]: number[], cancel: boolean): Uint8Array {
  return WasmSim.encode_portion(serial, pawn, item, job, cancel);
}

export function encodeSecureBuild(plan: number, pawn: number, post?: Uint32Array) {
  return WasmSim.encode_secure_build(plan, pawn, post?.[1] ?? 0, post?.[2] ?? 0, !post);
}
