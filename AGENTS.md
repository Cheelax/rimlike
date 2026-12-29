# Guide pour les agents et contributeurs

Ce fichier est le point d'entrée pour toute session de travail sur ce dépôt, quel que
soit le modèle ou l'outil. Lis-le en entier, puis lis `docs/PLAN.md` (architecture,
phases, journal des décisions) avant de proposer quoi que ce soit. Les décisions du
journal ne se rouvrent pas sans nouvel argument.

## Ce qu'est le projet

Un jeu de gestion de colonie à la RimWorld, en vue du dessus pseudo-3D, destiné à un
multijoueur sur un globe partagé. Trois couches indépendantes :

- `crates/sim` : la simulation, en Rust. Déterministe, sans rendu, sans réseau, sans
  horloge. Compile en natif (tests, futur serveur) et en WASM (navigateur).
- `crates/sim-wasm` : frontière wasm-bindgen, seule porte entre Rust et JavaScript.
  Zéro logique dedans : elle expose des méthodes et des tampons plats.
- `crates/sim-host` : processus natif multi-cartes, protocole local encadré JSON/postcard.
  Node le pilote via `native-sim.ts` ; `native-colonies.ts` tient l'horloge et les
  checkpoints. Brique de phase 6 encore séparée de `Room` : voir `docs/native-sim.md`.
- `apps/client` : Vite + React + Three.js. Lit l'état du sim, envoie des commandes.
  Aucune règle de jeu côté TypeScript.

- `packages/protocol` : types de messages, codec et logique lockstep pure (sans I/O),
  partagés entre serveur et client. Zéro dépendance runtime.
- `apps/server` : relais WebSocket (salles, horloge par bundles, ordre des commandes,
  hashes, snapshots pour les rejoignants). Il valide les commandes postcard
  sans les exécuter. Voir `docs/protocol.md`.
- `packages/world` : géométrie du globe (géodésique → cases hexagonales), biomes,
  itinéraires de caravanes, sérialisation. Pur, sans I/O ; les flottants y sont permis
  (autorité serveur, pas de lockstep). Voir `docs/world.md`.

Le futur serveur monde (phase 4) s'appuiera sur ce relais pour gérer le globe.

## Commandes

```bash
pnpm install          # dépendances JS (Rust : rustup lit rust-toolchain.toml)
pnpm dev              # compile le WASM puis lance Vite sur :5173
pnpm test             # cargo test --workspace (dont le test de déterminisme)
pnpm lint             # cargo clippy -D warnings + tsc --noEmit
pnpm build:wasm       # à relancer après TOUTE modification Rust avant de tester le client
pnpm build            # WASM + typecheck + build de production
pnpm test:protocol    # tests du paquet protocole (vitest)
pnpm test:server      # tests du serveur relais, vrais WebSockets sur port éphémère
pnpm test:client      # tests du client lockstep contre le vrai serveur en mémoire (vitest)
pnpm test:world       # tests du globe (géométrie, biomes, itinéraires)
pnpm test:campaign    # validation des comparaisons de campagnes et des critères
pnpm build:native     # moteur Rust rimlike-native (test:client et test:server le construisent)
pnpm test:native      # vrai processus + boucle autonome + checkpoints
pnpm bench:native --maps 64 --size 128 --ticks 36000 --batch 3
# Démonstrateur isolé : ne remplace pas encore les salles du monde.
pnpm dev:native -- --map demo --directory /tmp/rimlike-native-demo --seconds 2
pnpm dev:server       # relais + serveur monde sur :8787 (GET /health, GET /world)
                      # env : PORT, WORLD_SEED (1), WORLD_SUBDIVISIONS (4),
                      # WORLD_STATE_FILE (apps/server/data/world-state.json ; vide = mémoire),
                      # WORLD_PERSIST=0 pour désactiver la persistance,
                      # WORLD_DAY_SCALE (30 : échelle du jour imposée à toutes les salles ;
                      #   un jour de jeu = 432 000 ticks = 2 h réelles, une heure de jeu = 5 min.
                      #   C'est la seule horloge du monde : l'heure de jeu en dérive),
                      # WORLD_HOUR_MS (dérivé = 10 000 × K ; le définir force l'heure de jeu,
                      #   réservé aux tests d'intégration), CARAVAN_TICK_MS (5000),
                      # WORLD_MERCHANTS (2 caravanes marchandes PNJ ; 0 désactive), MERCHANT_STAY_HOURS (24),
                      # limites : MAX_MESSAGE_BYTES, MAX_SNAPSHOT_BYTES, MAX_MESSAGES_PER_SECOND,
                      # MAX_CONNECTIONS_PER_IP, MAX_ROOMS, MAX_PLAYERS_PER_ROOM, TRUST_PROXY
cargo fmt --all       # la CI vérifie le formatage
cargo run -p sim-cli --release -- bench --size 128 --ticks 20000   # référence de perf du sim
cargo run -p sim-cli --release -- verify --seed 1 --size 64 --ticks 10000 --scenario demo
cargo run -p sim-cli --release -- fuzz --seed 1 --size 24 --ticks 40000 --runs 10 --commands-per-tick 6
```

`crates/sim-cli` (binaire `rimlike-sim`) exécute le sim en natif : `run` (stats et hash),
`verify` (deux sims comparées), `snapshot` (aller-retour), `bench`, `fuzz` (commandes
aléatoires et aberrantes, deux sims comparées, paniques attrapées ; bilan dans
`crates/sim-cli/FUZZ-FINDINGS.md`), `campaign` (N graines × D jours avec un joueur scripté,
causes de mort, raids, vivres, technologies, bétail, feux ; constats dans
`crates/sim-cli/CAMPAIGN-FINDINGS.md` : tout réglage d'équilibrage part de là). Après tout changement du sim, relancer une campagne
de fuzz courte. Depuis le 2026-09-10, le scénario `demo` de `run`, `verify` et `bench` est
**le scénario de référence du sim** (`sim::scenario::demo_commands`, celui du test de
déterminisme) et non plus une copie figée au climat : ses ticks/s et son hash ne se
comparent pas à ceux d'avant cette date. Référence mesurée le
2026-09-05 sur carte 128×128 en release : ~2,2 M ticks/s à vide, ~0,6 M en pleine
activité, ~0,2 M avec 15 colons. Toute régression nette sur ces chiffres se justifie.

## Tableau des tâches

`docs/tasks/` : une fiche par tâche ouverte, réservable par n'importe quel agent (Claude,
Codex, humain) par un commit qui passe `status: open` à `claimed`, travail sur une branche
`task/<slug>`, livraison par PR, fusion et journal par l'orchestrateur. Règles et format dans
`docs/tasks/README.md`. Un écrivain par fichier : deux fiches ouvertes ont des périmètres
disjoints.

## Ordre de travail attendu

1. Modifier le Rust → `cargo test --workspace` → `cargo clippy --workspace --all-targets -- -D warnings`.
2. Si la frontière ou les tampons changent, mettre à jour `crates/sim-wasm`, puis
   `apps/client/src/sim/SimHandle.ts` et `apps/client/src/render/terrain.ts`.
3. `pnpm build:wasm` puis `pnpm --filter client typecheck`.
4. Vérifier dans le navigateur (voir « Vérifier dans le navigateur »).
5. `cargo fmt --all`, puis commit. Mettre `docs/PLAN.md` à jour dans le même commit si une
   phase avance ou si une décision est prise (section « Journal des décisions », datée).

Ne jamais commiter `target/`, `node_modules/`, `apps/client/src/wasm/` ni `dist/` : ils
sont dans `.gitignore`, vérifier avec `git status` avant `git add -A`.

## Invariants du sim (non négociables)

Ils sont imposés par les lints là où c'est possible, et par le test de déterminisme
`crates/sim/tests/determinism.rs` pour le reste.

- **Aucun flottant** dans `crates/sim` : `#![deny(clippy::float_arithmetic)]`. Positions en
  virgule fixe 24.8 (`fixed::Fx`, 256 = une case). Besoins en entiers `0..=1_000_000`.
  Racines et distances via `fixed::isqrt` et `map::chebyshev`.
- **Aucune structure à ordre aléatoire** : pas de `HashMap`, `HashSet`, `RandomState`,
  `Instant`, `SystemTime` (interdits dans `clippy.toml`). `Vec` parcourus par indice,
  `BTreeMap` si besoin d'une clé.
- **Aucune entropie hors `Rng`** : tout aléa passe par `self.rng`, dans un ordre fixe.
- **Recherches déterministes** : trier les candidats par `(distance, x, y)` puis tester les
  chemins dans cet ordre. Jamais « le premier trouvé » d'un ordre non maîtrisé.
- **Pas de balayage de carte sans court-circuit** : toute recherche qui parcourt les 16 384
  cases doit d'abord tester un compteur maintenu par `Map` (`designation_count`,
  `stockpile_count`, `growing_count`, `bed_count`, `campfire_count`). Un colon inactif
  relance sa recherche à chaque tick.
- **Tout l'état est dans `Sim`** et sérialisé par serde/postcard. Pas de cache non
  sérialisé qui influence le futur. Un nouveau champ = pensé pour le snapshot. Seule
  exception admise : un cache **dérivé** qui ne décide rien (`map::regions`, `indoor`) : sa
  réponse est une fonction pure de l'état sérialisé, périmé il répond « je ne sais pas » et le
  calcul complet tranche comme avant ; les compteurs d'observation (`haul_scans`, `job_paths`…)
  sont hors snapshot et hors hash et ne servent qu'aux tests de travail borné.
- **Les ordres du joueur sont des `Command`** appliquées au début d'un tick. Aucune
  mutation directe de l'état depuis l'extérieur en dehors des tests.
- Un test nouveau par comportement nouveau. Les cartes ASCII de `sim::testmap` servent à
  écrire des scénarios reproductibles. **On mesure avant de régler** : un équilibrage se
  fait avec un test statistique sur plusieurs graines (voir
  `first_raid_is_dangerous_but_survivable`), jamais à l'intuition.
- **Ajouter une variante de `Command` en fin d'enum** : postcard encode l'index, les
  manifestes et snapshots existants en dépendent.
- **Le hash du scénario de référence est épinglé**, dans `crates/sim/src/scenario.rs` et
  nulle part ailleurs : `DEMO_HASH` (graine 1, 64×64, 10 000 tours de boucle, `Sim::new`,
  `demo_commands` appliqué avant chaque `step`) et `TUNDRA_IDLE_HASH` (toundra, graine 5,
  48×48, six jours, sans une seule commande).
  `crates/sim/tests/determinism.rs::demo_hash_is_pinned` les vérifie en **natif** et
  `apps/client/test/parity.test.ts` en **WASM**, contre la même constante lue à travers la
  frontière : natif = constante et WASM = constante, donc natif = WASM. Cette preuve
  est complétée par `native-process-parity.test.ts` (vrai processus Rust contre WASM,
  snapshots dans les deux sens) et les fixtures de raid. Ne pas la contourner en
  recopiant une valeur côté TypeScript. Ces hashes **changent quand le sim
  change** : celui qui change le sim met la constante à jour dans le même commit et écrit
  pourquoi (même règle que les empreintes de `tests/biomes.rs`).

## Contrats entre Rust et TypeScript

Les valeurs numériques des enums sont un contrat, à modifier des deux côtés :

| Rust | TypeScript |
|---|---|
| `map::Terrain`, `Feature`, `Zone`, `Designation` | `apps/client/src/render/terrain.ts` |
| `items::ItemKind` | `terrain.ts` (`ITEM_NAMES`, `ITEM_COLORS`) |
| `build::BuildKind`, `Material` | `terrain.ts` (`BUILD_KIND`, `MATERIAL`, `WALL_COLORS`, `DOOR_COLORS`) |
| `pawn::Faction` (0 colonie, 1 pillard), `EventKind` | `Renderer.ts`, `App.tsx` (index 10 du tampon pawn), `terrain.ts` (`eventLabel`) |
| `work::WorkType` (7 types), `weather::Weather` (0 clair, 1 pluie, 2 orage) | `terrain.ts` (`WORK_LABELS`, `WEATHER_LABELS`), `Renderer.ts` (`setWeather`) |
| `work::Skill` (niveau 0-20, xp), `EventKind::LevelUp = 7`, `pawn_name(id)` | tampon `skills`, stride 15 : id puis niveau/xp par type dans l'ordre de `WorkType::ALL` |
| `health::BodyPart` (0 tête … 5 jambe droite), `EventKind` 8 à terre / 9 secouru / 10 soigné, jobs 15 à terre / 16 secourt / 17 soigne, drapeau pawn `DOWNED = 32` | tampon `health`, stride 4 : id, sang 0-1000, conscience %, nombre de blessures ; `pawn_injuries(id)` : partie, sévérité, saignement, pansée |
| `Command::FastForward { ticks }` (borne 60 jours), `EventKind::FastForwarded = 13` (`arg` = jours écoulés) | `encode_fast_forward(ticks)` ; le serveur envoie `snapshot.frozenTicks` à la réouverture d'une colonie gelée, l'hôte l'émet une seule fois en première commande |
| `ItemKind` 6 gourdin / 7 épieu / 8 arc (`COUNT` = 9 : `stored_totals` et `craft_targets` ont 9 entrées), `Feature::CraftingSpot = 13`, `BuildKind::CraftingSpot = 5`, `EventKind::WeaponCrafted = 14`, jobs 18 fabrique / 19 s'équipe, `Command::SetCraftTarget` | `set_craft_target`, `encode_set_craft_target`, `craft_targets()`, `pawn_weapon(id)` (−1 si aucune), `pawn_combat_skills(id)` → `[mêlée niv, xp, tir niv, xp]` |
| `climate::Season` (0 printemps … 3 hiver), `Weather::Snow = 3`, `EventKind` 15 saison / 16 premier gel, `Command::SetClimate` (dixièmes de °C) | `set_climate`, `encode_set_climate`, `outdoor_temperature`, `tile_temperature(x, y)`, `pawn_comfort(id)`, `season`, `day_of_year`, `year_days`, vue `indoor` (u8 par case : 0 dehors, sinon numéro de pièce) et `indoor_version` |
| `Faction::Animal = 2`, `animals::Species` (0 cerf, 1 lapin, 2 sanglier), `ItemKind` 9-11 dépouilles / 12 viande / 13 cuir (`COUNT` = 14), `EventKind` 17 harde / 18 bête chassée / 19 sanglier attaque, jobs 20 chasse / 21 dépèce, `Command::Hunt { animal, on }` | tampon `animals` stride 3 : id, espèce, drapeaux (bit 0 chassée, bit 1 à apprivoiser, bit 2 à abattre ; la chasse seule vaut 1) ; `pawn_species(id)` ; `hunt`, `encode_hunt` |
| `ItemKind` 14 tunique / 15 manteau (`COUNT` = 16 à l'époque, 19 depuis le métal), `EventKind::ItemCrafted = 20` (`arg` = genre) | `pawn_apparel(id)` (−1 si aucun) ; fabrication par `SetCraftTarget` |
| `storyteller::Difficulty` (0 paisible … 3 difficile), `Command::SetDifficulty`, `EventKind` 21 raid annoncé (`arg` = type 0 charge / 1 archers / 2 siège) / 22 largage / 23 maladie / 24 coup de froid / 25 canicule, job 22 attend | `set_difficulty`, `encode_set_difficulty`, `difficulty()`, `wealth()`, `pawn_sick(id)` (ticks restants) |
| `traits::Trait` (0 travailleur … 11 sociable), `Command::SetCalendar { day_of_year }` | `pawn_traits(id)` (0 à 2 valeurs) ; `set_calendar`, `encode_set_calendar` ; le serveur envoie `start.dayOfYear`, l'hôte l'émet une fois après `SetClimate` |
| `Faction::Trader = 3` (job 22 à l'étal), `Command::Trade { give, give_count, take, take_count }`, `EventKind` 26 visite / 27 marchand furieux / 28 troc / 29 marchand mort | `trade`, `encode_trade`, `trader_present()` (id ou −1), `trader_leaves_in()`, `trader_offers()` → `[genre, quantité, prix] × n`, `buy_prices()` ; un troc refusé est silencieux : lire les offres avant de proposer |
| `caravan::CaravanManifest` (octets postcard opaques), `Command::FormCaravan` / `ClearDepartures` / `ArriveCaravan`, `EventKind` 11 départ / 12 arrivée | `departures_count`, `departure(i)`, `describe_manifest(bytes)` → `[colons, genres, kind, count, …]` ; le manifeste part au serveur monde (`caravan_depart`) et revient dans la commande `ArriveCaravan` de l'hôte d'arrivée (voir `docs/protocol.md` §12) |
| `BuildKind::Grave = 6` (5 pierre), `Feature::Grave = 14` / `GraveFilled = 15`, job 23 enterre, `EventKind::Buried = 30`, fraîcheur par pile selon la température de la case (`climate::spoilage_divisor`) | `item_freshness(id)` (‰ restant, −1 si non périssable) ; le tampon `items` ne change pas |
| `Command::TriggerTraderVisit` (débogage, comme `TriggerRaid`) | `trigger_trader_visit`, `encode_trigger_trader_visit` ; `rpc("triggerTraderVisit")` en dev |
| `Command::SetGoodwill { values: [i32; 3] }` (réputation de départ imposée par le monde, bornée, sans événement ; l'hôte l'émet après `SetDifficulty`, jamais en solo) | `set_goodwill(a, b, c)`, `encode_set_goodwill(a, b, c)` ; le serveur envoie `start.goodwill` / `snapshot.goodwill`, le client remonte `goodwill_report` |
| `work::WorkType::Research = 6` (`WORK_TYPES` = 7 : `PRIORITY_STRIDE` = 8, `SKILL_STRIDE` = 15), `BuildKind::ResearchBench = 7` (15 bois), `Feature::ResearchBench = 16`, job 24 recherche, `research::Tech` (0 agriculture, 1 médecine, 2 conservation, 3 archerie, 4 maçonnerie), `Command::SetResearch { tech }` (255 = aucune, invalide ignorée), `EventKind::ResearchDone = 31` (`arg` = tech) | `set_research`, `encode_set_research`, `research_state()` → `[courante, (avancement, coût, acquise) × 5]`, `tech_cost(tech)` ; `WORK_LABELS` à 7 entrées |
| `social::Opinion` (avis −100..=100, 16 par colon), job 25 bavarde, `EventKind` 32 dispute / 33 rixe (`arg` = le plus petit des deux ids) / 34 ami perdu (`arg` = id du survivant) | `pawn_opinions(id)` → `[autre, avis] × n` trié par id, vide pour un non-colon ; aucun stride ne change |
| `BuildKind::SpikeTrap = 8` (5 bois, bois imposé), `Feature::SpikeTrap = 17` (armé) / `SpikeTrapSprung = 18`, job 26 réarme, `EventKind::TrapSprung = 35` (`arg` = id de la victime) ; `path::Walker` : les colons contournent les pièges armés | `build(8, …)` / `encode_build(8, …)` existants ; `BUILD_KIND`, `FEATURE` 17/18, `JOB_LABELS[26]`, `eventLabel(35)` |
| couche `fire` (u8 par case : 0 éteint, 1-3 intensité) et `fire_version`, `Command::Ignite { x, y }`, job 27 combat le feu, `EventKind::FireStarted = 36` (`arg` 0 foudre / 1 feu de camp / 2 ordre) / `FireOut = 37` (`arg` = cases enflammées) | vue zéro-copie `fire` (comme `indoor`), `fire_version`, `fire_count`, `ignite`, `encode_ignite` ; `JOB_LABELS[27]`, `eventLabel` 36-37 |
| élevage : une bête apprivoisée a `faction` 0 **et** une espèce (`Pawn::is_colonist` / `is_livestock`), `Command::Tame { animal, on }` (exclusif de `Hunt`), `Command::Slaughter { animal }`, jobs 28 apprivoise / 29 abat, `EventKind` 38 apprivoisée / 39 née / 40 abattue (`arg` = espèce) | `tame`, `encode_tame`, `slaughter`, `encode_slaughter`, `livestock_count()` ; les tampons `priorities` et `skills` excluent le bétail |
| `factions::NpcFaction` : 0 Clan des Cendres, 1 Fraternité du Fer (pillards), 2 Guilde des Colporteurs (marchands) ; réputation −100..=100 (hostile < −50, allié ≥ 50) ; `Command::Gift { faction, kind, count }` ; `EventKind` 41 raid repoussé (`arg` = tribu) / 42 tribut / 43 relation changée (`arg` = faction) | `goodwill()` (3 valeurs), statiques `faction_name(id)` et `faction_kind(id)` (0 pillards, 1 guilde, −1), `last_raid_faction()` (−1 si aucun), `gift`, `encode_gift` ; `trader_offers()` renvoie le prix déjà remisé (110 % si Guilde alliée) |
| `ItemKind` 16 minerai / 17 lingot / 18 épée (3 lingots par épée depuis le 2026-09-06 ; `COUNT` = 19 : `stored_totals`, `craft_targets`, `buy_prices`), `Feature::OreRock = 19` / `Forge = 20`, `BuildKind::Forge = 9` (20 pierre, refusée sans `Tech::Metallurgy = 5`, `TECH_COUNT` = 6 : `research_state()` renvoie 19 entiers), job 30 fond le métal ; lingot annoncé par `ItemCrafted`, épée par `WeaponCrafted` | `ITEM_NAMES`, `ITEM_COLORS`, `WEAPON_NAMES`, `FEATURE` 19/20, `BUILD_KIND.Forge`, `TECHS` à 6, `JOB_LABELS[30]` |
| `biome::Biome` (0 océan, 1 banquise, 2 toundra, 3 forêt boréale, 4 forêt tempérée, 5 prairie, 6 désert, 7 savane, 8 jungle, 9 montagne : alignés sur `packages/world/src/biomes.ts`), fixé à la création (`Sim::new_in_biome`, pas de `Command::SetBiome` ; `new` = tempéré), `Terrain::Snow = 8` | `WasmSim.new_in_biome(seed, w, h, biome)`, `biome()` ; `TERRAIN.Snow`, `TERRAIN_COLORS[8]` ; le serveur envoie `start.biome` (salle `tile-N`, absent = 4) et `snapshot.biome` (réouverture, informatif), tous les clients construisent par `new_in_biome`, `frame.biome` et `rpc("biome")` |
| `sim::scenario` : `demo_commands` (le scénario de référence, source unique de `tests/determinism.rs` et de `rimlike-sim --scenario demo`), `DEMO_HASH` / `DEMO_SEED` / `DEMO_SIZE` / `DEMO_TICKS`, `TUNDRA_IDLE_HASH` / `TUNDRA_IDLE_SEED` / `TUNDRA_IDLE_SIZE` / `TUNDRA_IDLE_DAYS` | `WasmSim.step_demo(n)` (commandes du scénario puis un pas, comme en natif ; sim neuve seulement) et les statiques `demo_hash()`, `demo_seed()`, `demo_size()`, `demo_ticks()`, `tundra_idle_hash()`, `tundra_idle_seed()`, `tundra_idle_size()`, `tundra_idle_days()` ; `apps/client/test/parity.test.ts` **lit** ces constantes à travers la frontière, il ne les recopie jamais |
| **échelle du jour** : `Sim::day_scale` (`DayScale`, 1..=120, `DAY_SCALE_MIN`/`DAY_SCALE_MAX`), fixée à la création comme le biome — pas de commande pour la changer ; `Sim::new_scaled(seed, w, h, biome, K)` et `new_scaled_with_climate` ; `Sim::ticks_per_day()` = `TICKS_PER_DAY × K` ; `Sim::scaled(ticks)` pour un seuil de travail ; `Sim::needs_step()` pour un pas de besoin. Classement de **toutes** les durées en ticks dans `docs/time.md` : une durée nouvelle s'y range avant d'être écrite. À K = 1 le champ n'écrit **aucun octet** (postcard, `serialize_unit`) : le snapshot et le hash sont ceux d'avant l'échelle, un snapshot d'avant se relit à K = 1, une valeur hors bornes aussi | `WasmSim.new_scaled(seed, w, h, biome, dayScale)`, `day_scale()`, `ticks_per_day()` (**mis à l'échelle**), `research_state()` (coût **mis à l'échelle** ; la statique `tech_cost` reste celle de K = 1). `sim-cli` : `--day-scale K` sur `run`, `verify`, `bench`, `campaign`, `fuzz`. Côté client et serveur : le serveur impose `WORLD_DAY_SCALE` (30) dans `start.dayScale` (**toute** salle, case ou nommée ; omis à 1) et `snapshot.dayScale` (informatif), `PROTOCOL_VERSION` = 4 (3 à l'introduction de l'échelle) refuse un vieux client ; `SimHandle.create({…, dayScale})` → `new_scaled`, `SimHandle.dayScale()`, `LockstepState.dayScale`, solo mémorisé par `soloDayScale.ts` avec les vitesses `SOLO_SPEEDS` = ×1 ×2 ×3 ×5 ×10 ; **une seule horloge du monde** : `worldHourMsFor(K)` = 10 000 × K (`WORLD_HOUR_MS` en dérive, `frozenTicksForHours(h, K)`, `roomDay(tick, K)`). Le HUD lit toujours `frame.ticksPerDay`, jamais `TICKS_PER_DAY` |
| `pawn::Job::code()` | `terrain.ts` (`JOB_LABELS`) |
| `sim-wasm` : `PAWN_STRIDE` = 12, `ITEM_STRIDE` = 5, `BLUEPRINT_STRIDE` = 8, `EVENT_STRIDE` = 4, `PRIORITY_STRIDE` = 8, `SKILL_STRIDE` = 15, `HEALTH_STRIDE` = 4, drapeaux | `Renderer.ts` (`PAWN_STRIDE`, `ITEM_STRIDE`, `PAWN_FLAGS`), `terrain.ts` (`BLUEPRINT_STRIDE`, `EVENT_STRIDE`) |

Les vues mémoire (`tiles`, `features`, `zones`, `designations`, `indoor`, `fire`) sont en zéro-copie sur la
mémoire WASM : à recréer après chaque appel au sim, jamais conservées. `pawns()`,
`items()`, `blueprints()`, `events()` et `priorities()` renvoient des copies. Les avancements
de travail sont en centièmes de tick dans le sim (l'humeur module la vitesse) ; le tampon des
chantiers les émet divisés par 100. Le client rebâtit ses meshes quand `map_version` ou
`overlay_version` change, pas à chaque frame.

Contrats ajoutés le 2026-09-19 :
- `Job::Defend` et `Job::Pillage` sont ajoutés **en fin** de l'enum postcard.
  Le tampon pawn garde le code 12 pour Defend (attaque) et ajoute 31 pour Pillage.
- `EventKind::LootStolen = 44`, `arg = quantité << 8 | ItemKind` : seulement quand
  un pillard vivant emporte sa charge hors de la carte. `terrain.ts` donne le libellé.
- `Sim::raid_status()` / `WasmSim.raid_status()` / `SimHandle.raidStatus()` :
  six u32 = posture (0 libre, 1 tenir, 2 veille), hostiles vivants, préavis en ticks,
  puissance alliée, puissance ennemie, premier id hostile (u32::MAX si aucun).
  `frame.raidStatus` est transféré avec les autres tampons. La traduction en texte
  vit dans `raidStatus.ts` ; aucune décision tactique côté TypeScript.
- Protocole réseau **4** : v3 ne peut pas relire ces nouveaux jobs. IPC natif **1**,
  checkpoint natif **1** : versions distinctes, voir `docs/native-sim.md`.

Contrats ajoutés le 2026-12-20 (panneau d'inspection, `apps/client/src/inspect.ts`) :
- `WasmSim.item_reserved_by(id)` (colon qui a réservé la pile, −1 sinon) et
  `crop_growth(x, y)` (maturité du plant en ‰, −1 sans plant) : lectures seules, aucun
  tampon ni hash ne change. Exposées par `SimHandle.itemReservedBy` / `cropGrowth`.
- Le panneau ne lit que les couches et tampons déjà reçus plus ces accesseurs ; il
  n'émet aucune commande. Les constantes de rendement affichées (20 bois, 15 pierre,
  8 baies, 6 légumes) recopient `jobs.rs::yield_of` et `farm::CROP_YIELD`.

Contrats ajoutés le 2026-12-21 (Le foulard rouge) :
- Protocole réseau 5. Commande 26 `AidTraveler` (0 héberger, 1 panser,
  2 aider, puis id du colon), job 32, événements 45 à 50.
- `Sim::traveler` → `frame.traveler` (format dans `worker/protocol.ts`),
  phases 0 attente, 1 aller, 2 retour et soins, 3 soins sur place,
  4 hébergé, 5 pansé, 6 parti. `frame.witnesses` conserve les prénoms du jeu.
- La fin du snapshot sans rencontre est inchangée. Avec rencontre, le marqueur
  `0x5246` précède l’échelle explicite et l’état du voyageur.

## Conventions côté client

- `Renderer.ts` ne connaît que des tampons plats et ne décide rien. Il garde une vue par numéro de personnage, qu'une autre partie
  chargée donne à un autre : `syncPawns` la refait quand son illustration (`portraitIndex`) ne convient plus. Un aspect figé à la
  création doit donc dépendre d'elle, sinon il se recalcule à chaque image, comme le collier.
- `encounters.ts` choisit seul le feuillet de rencontre à déplier : une page terminée ne
  masque jamais un choix ouvert, un seul feuillet ouvert sous 760 px, où elle s'efface aussi
  devant une rencontre en cours. Une nouvelle page s'ajoute à sa liste et à `sheets` dans
  `App.tsx`, sans condition d'affichage à part. Le voyageur reparti ne s'y rouvre que sur
  demande, par son étiquette du bas, même pendant un récit. Le contrat dont le marchand attend
  la réponse (`contractDue`) s'ouvre seul et passe en tête, son étiquette aussi. Sur petit
  écran, aucun nouveau feuillet ne s'ouvre sous un doigt posé sur la carte ni tant qu'un outil
  de pose est actif (`heldSheet`) : son choix est annoncé sous l'urgence (`held` de
  `StatusBar`), avec son délai (`choiceLeft`), et s'ouvre à la demande ou en quittant l'outil.
  Celui qui vient de s'ouvrir absorbe les appuis 350 ms, sans les rendre à la carte
  (`sheet-lands`, `fieldbook.css`).
  Petit écran : toute page s'efface sous la fiche d'un colon et revient à sa fermeture. Grand écran, repas manqué,
  gelée et balise restent à côté (`free`). La page est démontée : un repli à garder vit dans `App.tsx` (`foldedBeacon`).
  L'étiquette d'un choix encore jouable porte son délai (`openLeft`, temps réel à la vitesse du jeu). Petit écran, ces étiquettes
  passent devant les autres rencontres (`pressing`) et ont une largeur fixe, délai sous le titre. La première reste au bord de la
  rangée (`sticky`), toujours lisible. Une seule étiquette tient à côté d'elle (`beforeChoice`), sur plusieurs lignes au besoin : une seconde
  serait couverte. Écran debout d'au moins 600 px de haut sans panneau (`TALL`), les autres alertes montent sur leur ligne (`lifted`), et celle qui
  arrive ne déplace ni la faim ni le délai. Ailleurs, elles suivent le choix et se lisent en défilant. Une alerte ou un rappel
  qui passe avant les rencontres s'ajoute à `ahead`, jamais directement à la rangée. Une nouvelle page s'ajoute à `encounterTags`.
- Partie neuve, petit écran debout : `opening.ts` garde les colons de départ visibles, hors de « Premiers pas » ou d'une fiche (`guideRects`), pendant
  1,5 s, le temps que le HUD se pose. S'ils le sont déjà, la vue ne bouge pas (`Renderer.shows`). Jamais de saut sous un doigt posé. Un appui n'y met pas fin,
  même à cheval sur la première image : la fiche qu'il ouvre arrête l'horloge, et sa fermeture donne lieu à une dernière lecture. Y mettent fin : glisser,
  pincer, la molette, les flèches, un chargement, et toute commande qui déplace la vue, reconnue à la vue elle-même (`sameView`), donc sans rien à y ajouter.
  Un doigt posé sur la salle d'attente du multijoueur ne compte pas.
  Une seule place par état de l'interface : une fiche d'inspection dont des lectures manquent porte `aria-busy`, et la vue l'attend. Ses premières lectures
  s'affichent dès qu'elles ont toutes répondu (`readInspect`), sans attendre la passe du HUD ; une lecture ajoutée à la fiche passe par `reads`. Un message ne
  compte qu'au premier cadrage, et la place qu'il prête à côté d'une fiche n'est jamais libre (`lentRects`). Sous une fiche, tous les colons ou aucun mouvement avant sa fermeture.
- Partie interrompue reprise : la copie de secours porte la vue du joueur (`Rescue.view`), réécrite au moment où il part (`saveRescueView`), donc sans le
  Worker et jamais sur la copie d'un autre onglet. Elle revient dès la première image. Absente ou hors de la carte (`validView`), `opening.ts` cadre toute
  la colonie sur tous les écrans, en reculant jusqu'au zoom 1, sinon son groupe le plus serré (`colonyGroups`). Une sauvegarde du joueur ne porte pas de vue :
  « Charger » cadre la colonie de la même façon. Même carte (`sameMap`, graine connue et identique) : la vue reste si un groupe s'y voit hors de l'interface,
  à un zoom d'au moins 1, ou sous un doigt posé (`Opening.keeps`). `loadSnapshot` ne donne pas de graine, donc cadre toujours : pour comparer deux versions sur
  une scène, imposer la même vue (`renderer.setView`) après la première image.
- « Petit écran » veut dire `ui/compact.ts::COMPACT` : 760 px de large au plus, ou 500 px de
  haut au plus (téléphone couché, feuillets et panneaux à droite, carte à gauche). Les feuilles
  de style reprennent ce texte tel quel, un test le vérifie.
- `ui/compact.ts::hudRects` liste ce que les noms des colons et l'étiquette verte de la carte
  évitent, sur tous les écrans : feuillets, panneaux, messages, commandes et tout le HUD, élément par
  élément au bureau. Un élément fixe ajouté au HUD s'y ajoute. Le message `.notice` est à part (`noticeRects`) : les étiquettes l'évitent, le cadrage non.
- Noms sur la carte (`placeNotes`, `annotations.ts::placeNote`) : placés une fois tous les personnages dessinés, à l'une de six places. D'abord sans toucher un corps, sinon
  sans toucher la tête d'un colon, sinon masqués : le portrait donne déjà le nom. Un trait ne coupe ni un autre trait, ni un cartouche, ni la tête
  d'un colon, même à une place déjà tenue : on lirait le nom du voisin. Les colons d'une leçon, des étoiles ou de la piste se placent en premier, sous ces mêmes règles. Seul le
  pillard observé, sans portrait, garde son nom dans tous les cas. Un nom garde sa place tant qu'elle convient, et ne revient pas avant 0,6 s réelle (`NOTE_RETURN`) : ne pas choisir
  la place à neuf à chaque image, il clignoterait dans une foule en marche. Un nom resté sans place essaie alors chacune avant les autres, retenue si plus de noms tiennent.
  Un nom cède toujours, même à sa place, devant une étiquette de rencontre et son trait (`Renderer.tips`), que rien ne déplace en retour.
  `resetMeals` oublie les places d'une autre partie. `hudRects` ne voit pas les noms : juger une tête cachée ou un trait trompeur sur la capture, ou par `test/scene.ts::read`.
- `ui/StatusBar.tsx` porte les étiquettes du bas. Sous 760 px la rangée défile : l'urgence
  vitale passe par `alarm`, sa propre ligne, et les autres alertes par `alerts`, en tête.
  Téléphone couché, `alarm` et `held` (`.status-alerts`) passent en haut à droite, au-dessus de
  « Premiers pas », sauf si un feuillet ou un panneau y est. `--roof` borne la pile de gauche. Un panneau masque « Premiers pas ».
  Panneau ouvert, elles passent au-dessus de lui (`--panel-alerts`), sauf couché à côté d'un
  panneau étroit. Petit écran, `risks` donne à chaque colon qu'un chantier enfermerait sa ligne au-dessus de la
  rangée : le nom entier d'emblée, les boutons à l'ouverture. Ne pas la remettre dans la rangée, qui la coupe.
  Le retour d'un ordre de chantier (`[data-result]`) est la première étiquette de la rangée, jamais dans cette zone, où il couvrait les boutons.
  Écran debout, panneau ouvert : ces lignes passent sous l'urgence et au-dessus de lui (`--risks-height`), sans changer d'élément, donc avec leur dépli.
  Un panneau qui touche la rangée la cache en entier, clavier compris (`data-row="under"`, mesuré par `fitHud`) : le retour prend alors
  la place des portraits, comme un message. Tablette, elle s'arrête avant un panneau de côté.
  Un chantier ouvert y montre son titre et un bouton entiers (`--site-least`) si la fiche garde 160 px.
  Téléphone couché, Travail et Troc cachent aussi portraits, boussole et, s'ils les touchent, ressources. Le titre d'une fiche ou d'un panneau qui prend la largeur porte le raid à la place de la rangée
  (`.panel-raid`), à côté de la croix : une fiche l'a par `selectionClose`, un panneau par sa propriété `alert`, un nouveau aussi.
  La fenêtre et le panneau seuls en décident (`useRaidTitle`), jamais `data-row` : mesuré sur la hauteur du panneau, il ne change que
  `visibility`, sinon le titre défait la mesure et l'écran clignote. Jusqu'à 560 × 500 px, un panneau va de l'en-tête aux commandes, ou couvre l'en-tête avec l'urgence ou un chantier. Sans panneau, l'en-tête y tient alors sur une ligne et la pile s'arrête dessous : seuls les chantiers cèdent, en défilant.
  Page de rencontre ou carnet ouvert, même taille (`LOW`) : posé comme un panneau sous l'urgence et les chantiers (`--leaf`), il s'arrête au-dessus des commandes. Une page repliée n'y a pas de languette, son étiquette
  dans la rangée la rouvre (`useLow`). Page ouverte, l'en-tête reste, avec la pause et les vitesses, et porte le raid (`.page-raid`) à la place du titre ou du jour :
  l'observer range la page. Avec urgence et chantier jusqu'à 400 px de haut, il se réduit à ses boutons. Il ne s'efface que si un choix annoncé s'y ajoute, sous 361 px.
  « Carte − » y reste en bas, à la place de « Carte + », et `--map` borne la carte à la hauteur libre.
  Dès 501 px de haut, `leafUnder` (`compact.ts`) décide du même rangement (`data-leaf="under"`) quand la page à son plancher couvrirait
  l'urgence, l'annonce ou un chantier. Il recopie les hauts et planchers de `fieldbook.css`, un test les compare : la page n'est jamais mesurée.
  Urgence et chantiers gardent la même largeur (`--beside-map`) aux deux places, sinon leurs lignes, donc la décision, oscilleraient.
  La languette d'un récit y cède sa place à une étiquette (`.row-tab`). Un dépli natif (`details`) relance `fitHud` par un `MutationObserver`
  (`StatusBar`), avant l'image : décidé dans `ResizeObserver`, il changeait la pile pendant sa mesure.
  L'observer ferme le panneau et la fiche dessous, sinon elle reviendrait sur le pillard ; la croix rend cette fiche. Un nom long passe à la ligne ; dès 1164 px, l'urgence s'aligne sur eux et laisse les ressources libres. Le bouton quitté au clavier
  pour un panneau reprend le focus à sa fermeture (`keyboardButton`), jamais après un clic ou un doigt : pressé ainsi, tout
  bouton rend le clavier (`dropPressedFocus`, sur la fenêtre ; `dropPointerFocus` avant l'ouverture d'un panneau), sinon Espace le rejouerait
  au lieu de mettre en pause. Exception : une boîte de dialogue, qui retient les raccourcis par son focus. Le titre d'un panneau est collant :
  `scroll-padding-top` arrête dessous un champ atteint au clavier, à garder au moins aussi haut que lui.
  Une case de Travail passe par `revealCell` : Chromium ne défile pas pour une case en partie visible. Clavier seulement, pas de marge fixe en CSS.
  `.colony-status` a un `bottom` : une de ces lignes posée en `fixed` avec un `top` prend `bottom: auto`, sinon elle s'étire et fausse sa mesure. Un test le vérifie.
- Ordre de chantier (`BuildPost`) : le verrou est dans `SimBridge.issue`, par plan, pour tous les boutons. Le moteur ne garde que le
  premier ordre d'un plan entre deux pas. Il tombe quand un pas joué après la réponse montre encore ce plan à risque, ou au chargement,
  jamais avec le reçu ni après un délai. Rien n'est renvoyé. Tant qu'il tient, la raison se pose sur les boutons
  (`.site-acts`), cachés mais en place : la carte garde sa hauteur, et aucun bouton n'est gris sans explication. Au clavier elle prend le focus
  puis le rend (`handFocus`), jamais si le joueur est ailleurs, ni après un clic ou un doigt : Espace doit rester la pause. À deux, la réponse attendue d'un chantier retient les autres, qui le disent.
- `ui/compact.ts::foldsFor` partage la hauteur d'un petit écran, `fitHud` la mesure à chaque
  rendu. Si elle manque, il replie dans l'ordre portraits, consigne de l'outil, ressources
  (`data-fold` sur `:root`), et « Premiers pas » se réduit à son titre, entier ou caché
  (`tab`). Debout, ce titre monte à la place de ce qui s'est replié. Tout revient avec la place. Ne pas ajouter de seuil de hauteur dans les feuilles de style pour cela.
- Grand écran : `--status-height` porte la hauteur de la rangée du bas, sur une ou plusieurs
  lignes. Ce qui partage sa largeur s'arrête au-dessus, et `deskFoldsFor` replie portraits puis
  ressources si un feuillet ou un panneau manque de place. Si la rangée monte jusqu'à lui, `deskGuide` réduit
  « Premiers pas » à une ligne, à sa place ou à celle des ressources (`strip`). Si elle monte jusqu'aux portraits ou aux ressources,
  ils se cachent (`bar`, `strip`) sans déplacer page ni fiche : sa première ligne est celle d'un chantier.
  Les chantiers à risque y sont dans une seule zone qui défile (`.site-risks`), bornée par `siteRoom` sous l'en-tête, « Premiers pas », une page
  ou un panneau large, à qui elle laisse `PANEL_ROOM`. Elle occupe la place du retour d'un ordre (`RECEIPT`) et la rend quand il arrive, sans changer de haut.
  Il ne replie donc jamais rien au-dessus (`last.bare`) ; pour une fiche ou un récit de côté, sa place est comptée d'avance (`ahead`). Le nom du colon et la raison d'une attente y restent visibles en défilant (`sticky`). Fenêtre de 760 px de haut au plus et page à gauche : la zone passe à sa droite
  (`data-sites="aside"`) si la colonne est libre. Si elle atteint la minicarte, dont la taille suit celle de la carte, la minicarte s'efface (`data-map="under"`). Ne pas la remettre dans le flux de la rangée sans borne. Un nouveau feuillet suit la même règle
  (bloc « Grand écran » de `fieldbook.css`). `data-story="low"` descend le carnet de droite sous
  les portraits quand il les couperait. Sous 1200 px de large, les messages ont une place à eux :
  entre les feuillets, ou à droite de la rangée. Au-delà, ils sont à droite, sous les portraits et leur barre de
  défilement (212 px), à côté du panneau ouvert ou, fenêtre basse, de la minicarte. S'ils débordent, `hudRects` les cache
  et l'alerte de raid reste dans la rangée. Portraits trop nombreux : ils défilent, et `portraits` (`compact.ts`) compte
  la barre entière au lieu de chaque carte, sinon un nom se pose sous elle.
- Carnet d'entraide et feu de prairie : un seul état, `aidLeaf` (`App.tsx`), donc un seul ouvert. Les pages de gauche se ferment
  le temps de les lire, et le récit aussi quand ils ont sa colonne (moins de 840 px, téléphone couché). Un panneau qui les toucherait
  (`useCrowded`) les masque sans perdre leur saisie. Leur étiquette les ramène là où elle se voit. Petit écran, le panneau la cache le plus
  souvent : le geste normal est de le fermer, et le carnet revient avec sa saisie. Ne pas leur rendre un état d'ouverture à eux.
  De 761 à 839 px, ils sont à droite de la rangée : les chantiers et le retour d'un ordre y ont leur ligne à eux, sans étiquette à leur suite.
- Un avertissement propre au joueur ne passe jamais par un message qui expire : ordres sans réponse
  après une coupure (`net/orderDoubt.ts`, par serveur, salle et nom, dans l'onglet seulement) et
  stockage refusé. `ownTag` (`App.tsx`) le garde en étiquette, le détail et « C'est noté » sont en tête
  du Journal (`own`), hors des événements de la partie. Il s'efface sur preuve (`provenReceipts`,
  reçus du carnet d'entraide, écriture réussie) ou accord. Il ne dit jamais qu'un ordre a échoué et ne
  renvoie rien. Petit écran : sa ligne à part, ou la rangée quand l'urgence y est avec un feuillet ouvert.
  Les cartes de connexion (`Lobby`) ajoutent le compte gardé (`kept`) à celui de la connexion en cours.
- Consigne de l'outil (`toolHint`) : ligne à part sur petit écran, étiquette de la rangée sur grand
  écran, donc comptée dans `--status-height`. Petit écran, feuillet ouvert : une ligne sous lui, sa hauteur
  (`--hint`) retirée de la sienne, ou repliée s'il est à son plancher (`SHEET_LEAST`). Elle seule nomme l'outil. `.notice` reste réservé aux
  confirmations brèves et s'affiche au-dessus des étiquettes.
- Petit écran, panneau ouvert : un message remplace portraits et boussole le temps de sa lecture, au-dessus du
  panneau, et absorbe les appuis. Les ressources aussi si la fenêtre fait 580 px de haut ou moins. Il est entier ou absent :
  `hudRects` cache celui que sa zone rognerait ou qui couvrirait un chantier. Sur tout petit écran, avec ou sans panneau, un message cède
  aussi devant l'en-tête, qui porte la pause, et au bord haut de l'écran. Couché, la zone s'arrête au-dessus de la pile (`--toast-room`).
- Observer le raid (`watchRaider`, rangée ou titre, tous les écrans) : `clearSelection` retire la fiche dans le même rendu, sans attendre la lecture du HUD (500 ms), et le pillard est cadré deux images après l'appui, quand la page revient et que
  `fitHud` a replié le HUD, au point libre le plus proche de sa place habituelle (`freeSpot`, d'après `hudRects`). Un appui, la molette ou une
  touche entre-temps annule. Panneau ouvert, la place prêtée par un message est comptée comme prise (`lentRects`) : sa zone absorbe les appuis,
  puis les portraits y reviennent. Parmi les points où le personnage dessiné (`DRAWN`, en cases) sera entier après le message, `sharedSpot` prend
  celui où il se voit le plus pendant. S'il n'y en a aucun, seule compte l'interface d'après. Le cadre de la carte compte comme un bord (`FRAME`). Les noms des autres évitent aussi son corps
  (`Renderer.observed`, jusqu'au pillard suivant ou au chargement) : ils changent de côté, ou s'effacent, sans déplacer la vue. Les rencontres gardent `clearBand` ; un cadrage lancé avec `closePanel` mesure, lui, l'écran d'avant.
- Tiroir de commandes ouvert : l'urgence (`.vital`) passe sur l'en-tête, que le tiroir n'atteint
  jamais, sur tous les écrans. `leavesDrawer` attend le clic pour le fermer quand l'appui la vise.
- Choix d'une page de rencontre : toujours par `decide` (`App.tsx`), jamais par `issue` directement. Un
  seul part par page et par phase, car le moteur garde le premier, en pause comme en marche. La page reçoit
  `sent` : le carnet laisse ce seul choix enfoncé, les autres pages remplacent leurs réponses par la ligne
  de `sentLine`, qui ne le dit jamais appliqué. Sans effet au bout de 120 ticks, la page redonne la main.
  Une reconnexion la redonne aussi : le compte de l'ordre passe à l'avertissement. Les ordres de secours
  suivent la même règle par `aidButton` (page `aidTiming.ts::aidPage` : le numéro de secours, que chaque ordre appliqué change),
  sur la fiche comme sur l'étiquette de grand écran. Annuler ne change pas ce numéro mais le porte : l'annulation
  attend l'ordre déjà parti (`after`), alors qu'un envoi peut suivre une annulation dans la même pause.
  Tout ordre de secours passe à `decide` les identités visées. Le Worker joue le pas sur deux copies, sans puis avec
  l'ordre à son rang (`SimHandle.changes`) : un ordre refusé ne change rien. `effective` ne revient que pour lui.
  `aidLapsed` signale celui qui n'a pas cette preuve, dix secondes réelles hors pause depuis sa
  première apparition (`aidClock`, jamais d'après le tick ou la vitesse ; toute pause passe par `setPause`, qui lui en donne l'instant), sans rien renvoyer : fiche ouverte, `AidUnconfirmed`
  le colle au bas de la fiche, visible sans défiler, à côté du secours en cours lu par identité (`firstAid`). Il mesure
  la place sous le titre : trop basse, le conseil, le secours en cours puis les ordres précédents passent sous « Détails », et sur grand
  écran il va dans la rangée plutôt que de couvrir le dernier bouton. Le dernier ordre refusé reste toujours écrit, avec
  le nombre des autres. Déplié, l'avis laisse encore un bouton au-dessus de lui. Sans fiche, il
  prend une ligne fixe sur petit écran, la rangée sur grand écran. Un avis n'est vu que s'il est à l'écran, pas s'il est dans la page.
  Ne jamais prouver un effet par un texte du Journal ou un prénom : deux colons peuvent porter le même.
- Homonymes : `SimRunner.namesFor` ajoute leur numéro (« Marie n°3 ») dans `frame.names`, donc partout. Ne pas ajouter
  l'identifiant à côté d'un nom. Les textes écrits par le moteur gardent le prénom seul.
- Repère d'une rencontre (`.star-marker`) : niveau 0, au-dessus de la carte et sous toute l'interface. Un élément
  du HUD a donc un `z-index` d'au moins 1, et le fond d'une alerte est opaque.
  Il est `fixed` : `absolute` et hors de la vue, il agrandit la page malgré `overflow: hidden`, et un téléphone élargit
  alors toute l'interface. Un élément posé d'après la carte est donc fixe, ou borné à la fenêtre comme la note verte (`keepInside`).
  Les repères d'une page passent par un seul `Markers`, qui les pose ensemble (`framing.ts::placeTips`) hors de ce que les noms évitent
  (`Renderer.blocked`) et des bords. Si leurs étiquettes se touchent, la plus basse se met sous son point. Sans place dessous, elles
  se mettent toutes deux au-dessus, côte à côte ou l'une plus haut, en laissant libre le passage de l'autre vers son point. Écartée de sa place, une étiquette
  y est reliée par un trait (`--stem`, `--lean`), qui ne passe ni sur l'autre étiquette ni sur son colon. Elle ne s'éloigne pas de plus de 80 px : au-delà,
  on ne sait plus à qui elle est. Elle est entière ou absente, jamais à moitié sous l'interface, y compris quand son point est caché ou sort de l'écran :
  elle l'annonce alors au bord, et s'efface d'abord si la place manque pour deux. Entre deux images, une étiquette glisse de 8 px au plus. Elle ne saute que si sa place ne tient plus,
  de préférence vers une place qui a 8 px de marge (traits compris), ou si une meilleure reste libre 0,6 s réelle (`TIP_REST`). Après un saut, elle ne revient pas avant ce délai,
  sauf si la carte ou un colon a bougé de plus de 16 px (`GLIDE`) : ne pas choisir les places à neuf à chaque image, elles alterneraient pendant une marche.
  Au repos, une étiquette ne manque que si aucune place ne lui convient : à défaut de marge, toutes sont essayées, dix fois par seconde au plus (`TIP_SEARCH`).
  Des places encore bonnes sont d'abord gardées ensemble : rapprocher l'une de son colon chasserait l'autre.
  Un repère qui désigne un colon donne son numéro (`Mark.pawn`) : il le suit là où il est dessiné, pas case par case.
  Le fond de survol des feuillets reste sous `@media (hover: hover)` : au doigt, il colle après l'appui.
- Phrases de secours : `aidTiming.ts::aidPhrase`. Un prénom n'y suit jamais « de » ni « que »
  (« l'ordre donné à Antoine »), faute d'élision dans le client. En solo sans survivant (`colonyLost`,
  jamais avant la première image lue), « Premiers pas » s'efface sans rien enregistrer et revient à la partie suivante.
- Unités d'un texte figé par le moteur (`storyNotes`) : `travelerJournal.ts::plainUnits`, à l'affichage.
- Petit écran : aucun bouton qui donne un ordre de secours dans la rangée du bas. L'urgence
  ouvre la fiche du blessé, qui écrit la conséquence juste avant le bouton.
- `App.tsx` possède la boucle à pas fixe (60 ticks/s, rattrapage borné), les entrées et
  le HUD. L'état de jeu affiché est relu depuis les tampons, pas dupliqué en React.
- Toute action du joueur devient des octets postcard via `apps/client/src/sim/commands.ts`
  (`encode*`, qui appellent `WasmSim.encode_*`) puis passe par `issue(bytes)` : en solo
  `sim.applyEncoded`, en multi `LockstepClient.issue`. Ne jamais appliquer une commande
  localement en multi : elle revient dans un bundle.
- `apps/client/src/net/` : `LockstepClient` (logique pure, sans timer ni DOM), `Transport`
  (WebSocket navigateur), `ReconnectingTransport` (enveloppe une fabrique de transport :
  délai exponentiel 1 s → 15 s avec gigue, huit essais, planificateur injectable ; appelle
  `onReconnect` quand un transport neuf existe, `onClose` seulement à l'abandon) et
  `WsTransport` (paquet `ws`, tests uniquement, jamais importé depuis `App.tsx`). Salle et
  monde ont chacun leur transport reconnectant ; `LockstepClient.reconnect()` rejoue `join`
  et reprend par le snapshot du rejoignant, les commandes émises pendant la coupure sont
  comptées (`lastReconnectLostCommands`), jamais rejouées.
- Souris : glisser gauche trace un rectangle quand un outil est actif, sinon déplace la
  caméra ; glisser droit et flèches déplacent toujours ; clic droit = ordre en sélection,
  retour à la sélection en mode outil.
- Doigt (`touch.ts`) : un seul suit la règle du glisser gauche, deux zooment et déplacent sans
  rien tracer ni choisir, même posé sur un bouton, qui ne s'active pas. La carte refuse tout doigt qui n'est pas `isPrimary` :
  elle ne voit pas celui qui est sur l'interface. Un doigt posé sur la carte lui reste (`Presses.onMap`) : ni le focus, ni le clic natif,
  ni une double touche ne vont au bouton venu dessous. La seconde touche au même
  endroit est retenue si le bouton pressé n'y est plus (`Presses`, en capture sur la fenêtre) ;
  appuis répétés, souris et clavier passent. Chromium donne un appui au doigt au bouton distant de 10 à 16 px : si le point
  réel (`elementFromPoint`) est sur un personnage de la carte, l'appui lui revient (`Presses.release`), outil Sélection
  seulement. Sur la carte vide, le bouton voisin le garde. Un portrait pressé peut se replier au battement suivant :
  la carte lui laisse l'appui gauche au même endroit pendant 1,2 s (`Presses.portrait`), sinon il viderait la sélection. Un libellé qui cite le clavier ou le clic droit a sa version `useTouch`,
  qui n'indique que ce qui se fait au doigt, ou rien. Fiches de personnage : `shortcuts.ts::selectionHelp`.
- Partie solo non sauvegardée : `pins.ts::saveRescue` écrit une copie sous sa propre clé, jamais
  sous `SAVE_KEY`, et `beforeunload` demande confirmation. Aucune entrée d'historique ajoutée.
  `savePlayer` n'efface la copie qu'après une sauvegarde réussie, ou la remet si la place manque.
  Le message d'échec vient de `storageAdvice` et ne renvoie jamais vers une écriture vouée à échouer.
- Téléphone couché, globe : `.world-side` range panneau et aide à droite, `div.globe` prend le reste.
- L'init wasm-bindgen est mémoïsée dans `SimHandle.ts` : React StrictMode monte deux fois
  et deux inits concurrentes corrompent la mémoire. Ne pas contourner.

## Essayer le multijoueur

`pnpm dev:server` (relais sur :8787) et `pnpm --filter client dev`, puis deux onglets :
`http://localhost:5173/?server=ws://localhost:8787&room=demo&name=alice` et le même avec
`name=bob`. L'hôte clique « Démarrer ». Vérifier dans le HUD : même hash dans les deux
onglets, retard proche de 0, et une action faite dans l'un visible dans l'autre, y compris
onglet masqué (le Worker tient la cadence).

## Publication du client

Le workflow `.github/workflows/pages.yml` publie `apps/client/dist` sur GitHub Pages à chaque
push sur `main` (https://cheelax.github.io/rimlike/), avec `VITE_BASE=/rimlike/`. Le solo y
est complet ; multi et monde se branchent sur l'adresse de serveur saisie dans l'accueil
(`wss://` derrière un reverse proxy en production, voir `deploy/README.md`).

## Héberger le serveur

`apps/server/Dockerfile` (contexte = racine du dépôt) compile serveur et paquets partagés en
JavaScript pur (`pnpm --filter server run build:server` → `apps/server/dist/`) et lance `node`
sans TypeScript ; `deploy/docker-compose.yml` porte le volume `/data` de persistance. Mode
d'emploi : `deploy/README.md` ; variables : `apps/server/README.md`.

## Identité des joueurs

Pas de compte : le serveur remet un jeton secret au premier `world_join` et une clé publique
(`playerKey`) qui porte l'appartenance des colonies et des caravanes. Le client range le
jeton dans `localStorage` sous une clé **serveur + nom** (`identityScope`) : le nom saisi
sert de profil local. Ne jamais journaliser un jeton ; `__rimlike.world.forget()` l'oublie
pour tester `bad_token`. Détails : `docs/protocol.md` §11.2.

## Essayer le monde partagé

Même serveur que le multi. URL : `http://localhost:5173/?server=ws://localhost:8787&name=alice&world=1`
(ou l'accueil, bouton « Monde partagé »). Le globe se charge depuis `GET /world`, jamais
regénéré côté client.

Le serveur tourne par défaut à l'**échelle du jour du monde** (`WORLD_DAY_SCALE=30`) :
un jour de jeu dure 432 000 ticks, soit deux heures réelles, et une heure de jeu —
l'unité des caravanes — cinq minutes. Aucune caravane n'arrive pendant une session
d'essai à ce rythme. L'horloge rapide de test **n'est plus une horloge à part** : c'est
la même variable qu'avant, `WORLD_HOUR_MS`, qui ne sert plus qu'à ça et qui court-circuite
la dérivation le temps de l'essai. Lancer donc :
`WORLD_HOUR_MS=1000 CARAVAN_TICK_MS=500 WORLD_PERSIST=0 pnpm dev:server` — l'échelle
reste 30 (les colonies gardent leur rythme, `frame.ticksPerDay` vaut bien 432 000), seule
l'horloge du globe est accélérée. Pour éprouver une partie au rythme d'origine, c'est
`WORLD_DAY_SCALE=1` qu'il faut passer, et le solo a son sélecteur « partie rapide ».

Séquence console sans souris (deux onglets, deux noms = deux joueurs) :

```js
const w = window.__rimlike.world;      // state, select(tile), tile(id), freeLand(n), settle(), visit(), abandon(), back()
const [tile] = w.freeLand(1); w.select(tile); w.settle();          // → salle tile-<id>, graine imposée
await window.__rimlike.rpc("lockstep.startGame", 0, 128, 128);    // l'hôte démarre
window.__rimlike.frame.tick;                                       // progresse
window.__rimlike.frame.ticksPerDay;                                // 432 000 à l échelle 30
await window.__rimlike.rpc("dayScale");                            // 30, imposé par le serveur
window.__rimlike.world.back(); window.__rimlike.world.state.settlements;
// caravane vers la colonie de l'autre onglet (case B) : un colon, sans marchandises
const p = await window.__rimlike.rpc("pawns");
await window.__rimlike.world.sendCaravan({ pawnIds: [p[0]], items: [], toTile: B });
window.__rimlike.world.caravans;           // status travelling → arrived → delivered
// chez l'autre : frame.pawns.length / 12 augmente de 1, événement kind 12
```

Le crochet `window.__rimlike` est **recréé** au passage globe → salle : relire
`window.__rimlike` après `settle()` plutôt que garder une référence.

## Vérifier dans le navigateur

`pnpm dev`, puis ouvrir http://localhost:5173 et cliquer « Partie solo ». Le sim et le
client lockstep tournent dans un **Web Worker** (`apps/client/src/worker/`) : le thread
principal ne fait que rendre et saisir. En mode dev, `window.__rimlike` expose :
`rpc(method, ...args)` (asynchrone, exécute dans le Worker une méthode de `SimHandle`, ou du
`LockstepClient` si préfixée `lockstep.`), `issue(bytes)`, `frame` (dernier état reçu :
`tick`, `hash` un frame sur 30, `lag`, `tps`, tampons), `net`, `renderer`, `setTool`, `loadSnapshot(bytes)` (solo, sans toucher à localStorage),
`setMaterial`, `actions`, `paused`, `speed`, `selected`. Exemple reproductible :

```js
const d = window.__rimlike; d.paused = true;
const p = await d.rpc("pawns"), px = Math.floor(p[1] / 256), py = Math.floor(p[2] / 256);
await d.rpc("setZone", 1, px + 2, py + 2, px + 4, py + 4);         // stockage 3x3
await d.rpc("designate", 1, px - 10, py - 10, px + 10, py + 10);   // couper les arbres autour
await d.rpc("build", 0, 0, px - 5, py - 5, px + 5, py - 5);        // plans de mur en bois
await d.rpc("step", 5000);
Array.from(await d.rpc("storedTotals"));      // [bois, pierre, baies, légumes, repas, cadavres]
(await d.rpc("blueprints")).length / 8;       // chantiers restants
await d.rpc("triggerRaid"); await d.rpc("step", 3000);
await d.rpc("events");                        // journal (seq, tick, kind, arg)
d.frame.tick; d.paused = false;
```

En multi, `rpc("step", n)` est refusé : `await d.rpc("lockstep.pump", 8)`, `d.net.lag`,
`await d.rpc("lockstep.state")`. Un onglet masqué ne rend plus (0 fps, normal) mais le
Worker continue de ticker : `d.frame.tick` progresse, le retard multi reste proche de 0.

## Style

- Commentaires, documentation, messages de commit et textes du jeu en français ;
  identifiants en anglais.
- Messages de commit : une ligne de titre préfixée par la phase (`phase 2b : ...`) ou
  `chore:`/`docs:`, puis le détail par couche (sim, sim-wasm, client).
- Pas de dépendance ajoutée au sim sans raison écrite dans le plan. Le crate reste petit.

Contrats ajoutés le 2026-12-21 (placement de Milo) :
- Protocole 6, commande 27 `HostTraveler { pawn, x, y }`, trois u32.
  La commande 26 demeure disponible pour le camp automatique, le sentier et le renfort.
- Lecture `aid_routes(action, x, y)` à la demande dans le Worker. Par candidat
  accessible, id, ticks aller, retour, soins, nombres de points aller et retour
  puis couples x,y. Le premier point est la case du colon. Zéro soin pour un
  renfort qui arriverait trop tard. Le snapshot reste identique.

Contrats ajoutés le 2026-12-21 (récits) :
- Protocole 7, commande 28 `ChooseStory { serial, choice }` (u32 et u8, 0 ou 1).
  Événements 51 ouverture, 52 décision, 53 dénouement. Dans `arg`, octet bas
  pour la page, suivant pour le choix + 1 ou zéro, puis gain de réputation.
- `frame.story` transmet les chaînes du carnet (voir `worker/protocol.ts`).
  Le marqueur 0x5247 introduit échelle, rencontre optionnelle et récits.
  Les indices du catalogue sont stables, ajouter en fin de tableau.

Contrats ajoutés le 2026-12-21 (souvenirs) :
- Protocole 8. Fin 0x5248 pour les récits avec mémoire personnelle. Les fins
  antérieures se relisent sans inférer une identité à partir d’un prénom.
- `story_notes()` émet les paires clé/texte regroupées dans `frame.storyNotes`.
  Les clés p + id désignent les souvenirs du colon et e + séquence les faits
  du journal. Les faits restent ceux du tick où le choix ou le rappel a eu lieu.

Contrats ajoutés le 2026-12-21 (réparations) :
- Protocole 9. Même commande 28, même snapshot. Le premier choix valide
  prélève immédiatement le matériau de réparation dans le stock.
- `story()` conserve ses neuf premières chaînes. Les indices 9 et 10 décrivent
  les coûts, 11 et 12 bloquent le bouton correspondant si non vides.

Contrats ajoutés le 2026-12-21 (Les mots de trop) :
- Protocole 10, fin 0x5249. Commande 28 inchangée. Les événements 51 à 53
  d’argument 20 décrivent la dispute via story_notes, sans livraison.
- story()[13] fournit le libellé de centrage sur le colon pour cette page.
  Les deux fiches réutilisent les clés p + id.
- Code d’activité 33 dans le tampon pawn pendant la rédaction du billet, via Sim::displayed_job.

Contrats ajoutés le 2026-12-22 (lieu de rassemblement) :
- Protocole 11, commande 29 SetGathering, option d’un couple de u32.
  Fin 0x524a uniquement si un lieu est désigné, trajets inclus.
- frame.gathering contient x, y puis les identifiants des colons présents
  dans le carré 3 × 3, ou rien sans lieu. canGather interroge le moteur.
  L’inspection ne commande rien tant que le joueur ne clique pas sur le bouton.

Contrats ajoutés le 2026-12-22 (relève à la chasse) :
- Protocole 12, commande 30 Relieve (colon, aide et cible u32, travail u8, décision bool).
  Fin 0x524b après décision, événement 54 avec texte figé dans story_notes.
- frame.foodShortage conserve les trois premières valeurs (MAX × 3 si fatigue seule).
  Les trois suivantes, facultatives, indiquent colon, gibier, transfert pour fatigue.
  reliefOffer interroge le moteur à la demande. Voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (dépeçage confié) :
- Protocole 13, commande 31 AssignButcher, fin facultative 0x524c,
  événement 55 et texte dans story_notes. Le travail conserve le code 21.
- frame.hasCarcass et lecture butcherOffer à la demande. Voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (portion prioritaire) :
- Protocole 14, commande 32 Portion, événement 56 (id du bénéficiaire),
  lecture portionOffer(id) à la demande. Le travail de repas garde le code 6.
  Fin facultative 0x524d. Voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (secours en combat) :
- Protocole 15, commande 33 FirstAid, lecture firstAid(id), activité 17.
  Événement 57 avec texte figé dans story_notes, fin facultative 0x524e.

Contrats ajoutés le 2026-12-22 (suivi du blessé) :
- Protocole 16, même commande 33 et même lecture firstAid. Fin 0x524f
  pendant une reprise de trajet, voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (La part du marchand) :
- Protocole 17. Commande 28 inchangée, indices de scène 21 à 27 réservés.
  Événements 51 à 53, argument 21. story()[14] décrit le délai du contrat.
  Voir docs/protocol.md et docs/benchmarks/recits/marchand.md.

Contrats ajoutés le 2026-12-22 (volet Contrats) :
- Protocole 18. Commande 28 inchangée. story() porte l’offre et les autres
  récits, contract() la dette et le retour, au même format. Un seul compteur
  réserve le numéro du retour dès l’accord. Fin facultative 0x5250.

Contrats ajoutés le 2026-12-22 (entraide pour Basile) :
- Protocole 19, commande 34 MutualAid réservée au relais, refusée dans
  les commandes joueur. Fin facultative 0x5251, reçu de 14 octets.
- aid_status() donne le stock libre de légumes et les ticks restants
  jusqu’à la fin du choix. Voir docs/protocol.md, Entraide pour Basile.

Contrats ajoutés le 2026-12-22 (le passage de Basile) :
- Protocole 20, commande interne 34, action 3. Job Scout ajouté en fin
  d’enum, activité 34. Aucun nouveau marqueur de snapshot.
- aid_status() conserve ses deux premiers entiers et ajoute pendant la
  dette les triplets id, activité et disponibilité. Voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (Le vent des brandons) :
- Protocole 21, commande interne 34, actions 4 à 7. Job Prairie ajouté
  en fin d’enum, activité 35. FireStarted de cause 3 pour le front.
- prairie_plan(id, wind) renvoie le nombre de candidats, leurs triplets
  id / activité / disponibilité, puis les couples x,y du trajet proposé.
  Voir docs/protocol.md. La fin de snapshot 0x5251 reste inchangée.

Contrats ajoutés le 2026-12-22 (rappel face au feu) :
- Protocole 22, commande interne 34, action 8. Activité 36, Job::Retreat
  en fin d’enum. Pas de nouvelle fin de snapshot.
- fire_watch() à la demande donne par colon id, activité, PV, distance
  de Chebyshev au feu (MAX sans feu), phase (mission, retour, arrivé,
  bloqué, rappel impossible pendant la garde), danger sur le chemin, nombre de points, puis couples x,y
  depuis la case actuelle. Voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (relève des pompiers) :
- Protocole 23, commande interne 34 action 9. Même fin de snapshot.
- fire_relief(id) à la demande dans le Worker. Cible, progression puis
  trajets aller, retour et renforts. Voir docs/protocol.md pour le format.

Contrats ajoutés le 2026-12-22 (apport de repas) :
- Protocole 24, commande 35 BringMeal, commande 32 pour annuler.
  Jobs 37 et 38, événements 56. Lecture mealPlan dans le Worker.
  Format des trois marches dans docs/protocol.md. Même fin de snapshot.

Contrats ajoutés le 2026-12-22 (lanterne du col) :
- Protocole 25, commande 36 Beacon, job 39 et événement 58.
- Fin 0x5252 uniquement avec balise. Trame beacon et lectures à la
  demande beacon(true), beaconRoute(id). Voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (le miroir de Lise) :
- Protocole 26, commande 36 phases 8 et 9. Fin facultative 0x5253.
  La trame beacon conserve ses six premiers entiers et la lampe en phase 4.
  Voir docs/protocol.md pour le trajet et les candidats.

Contrats ajoutés le 2026-12-22 (La première gelée) :
- Protocole 28, commande 37 Frost, job 40, événement 59.
- Fin 0x5255 seulement avec une nuit. Trame frost et lecture frost(true)
  à la demande dans le Worker. Voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (fourrage sous abri) :
- Protocole 29, commande 38 BringFodder, job 41, fin de nuit 0x5256.
- frost(false) étend les 16 valeurs par le suivi alimentaire. frost(true)
  donne les trajets après le choix de garde. Voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (repas manqué sous le toit) :
- Protocole 30, fin 0x5257 après le premier échec sous toit seulement.
- frame.missedMeal décrit la tentative et le premier repas de la même
  bête. Lecture seule, rangement par SetZone. Voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (premier panier) :
- Protocole 31, commande 39 HarvestMeal, job 42, fin 0x5258.
- frame.harvestMeal et souvenir basket, voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (panier reporté) :
- Protocole 32, même commande 39, nouvelles phases postcard en fin
  d’enum sous 0x5258. La phase publique 7 indique le report, 8 l’accord en attente.
  `frame.harvestMeal` ajoute retour, réserve minimale et faim continue.

Contrats ajoutés le 2026-12-22 (accord au premier panier) :
- Protocole 33, commande 39 inchangée. Phase 8 dès la première invitation,
  9 après annulation. Motif d’attente en indice 13 de frame.harvestMeal.
  Voir docs/protocol.md pour le traitement des ordres au même tick.

Contrats ajoutés le 2026-12-22 (premier chantier à deux) :
- Protocole 34, commande 40 TeachBuild, job 43 Apprentice, fin 0x5259.
- frame.lesson transporte la proposition et la progression. Les clés lesson
  et p + id portent les souvenirs. Détails dans docs/protocol.md.

Contrats ajoutés le 2026-12-22 (premier ouvrage autonome) :
- Protocole 35, commande 41 AssignBuild, variante Follow sous 0x5259.
- frame.lesson ajoute le suivi en phase 4, clé soloBuild et fiche du novice.
  Voir docs/protocol.md.
Contrats ajoutés le 2026-12-22 (La nuit des étoiles filantes) :
- Protocole 36, commande 42 WatchStars, job 44 Stargaze, événement 60.
- Fin facultative 0x525a et trame stars. Les fiches, le journal et
  l’album utilisent les clés de storyNotes. Voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (La pierre du matin) :
- Protocole 37, commande 43 SeekStone, job 45, événement 61.
- Piste sous 0x525b, suite facultative de frame.stars à l’indice 18.
  Notes seeker, stone et p + id. Voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (piste conservée) :
- Protocole 38, commande 43 inchangée. Phase 10 en attente, 11 à 15
  terminales sous 0x525b. frame.stars[34] donne le motif, [36] le
  délai de conservation pendant le choix. Trajet dès [37]. Voir docs/protocol.md.

Contrats ajoutés le 2026-12-22 (relais de la piste) :
- Protocole 39, commande 43/3 en phase 10. En attente uniquement,
  stars[37..] décrit la disponibilité et le trajet du second observateur,
  note stoneOther. Voir docs/protocol.md. Snapshot inchangé.

Contrats ajoutés le 2026-12-22 (feu du premier repas) :
- Lecture locale kitchen dans le Worker, douze valeurs puis couples
  colon et qualité de la dernière prise. Voir docs/protocol.md.
  Build et CancelBuild existants, protocole 39 et snapshot inchangés.

Contrats ajoutés le 2026-12-23 (rations) :
- Protocole 40, commande 44 Ration (bool), fin facultative 0x525c.
  Lecture rations dans le Worker, voir docs/protocol.md.
- Lecture locale rationAdvice à la demande dans les réserves, cinq u32
  décrits dans docs/protocol.md. Aucun changement de protocole ou de snapshot.

Contrats ajoutés le 2026-12-23 (remplacement en marche) :
- Protocole 41, commande 45 ReplaceMedic. En état 3 de firstAid, titulaire
  en premier et motif supplémentaire avant les coordonnées de chaque
  trajet. Voir docs/protocol.md. Même format de sauvegarde.

Contrats ajoutés le 2026-12-23 (trajet du triage) :
- Protocole 42. Même commande 45, même snapshot. firstAid en état 3
  décrit le trajet corrigé, avec arrêt au contact sur un rendez-vous périmé.

Contrats ajoutés le 2026-12-23 (soutien après compression) :
- Protocole 43. Commande 45, bit fort de danger pour soigner le
  secouriste. firstAid en état 5, voir docs/protocol.md. Snapshot inchangé.

Contrats ajoutés le 2026-12-23 (rendez-vous à couvert) :
- Protocole 44, commande 45 avec bits 31 et 30 de danger. Activité 46
  MeetMedic en fin de Job, suivi 128 en attente du premier pansement.
  En état 5 de firstAid, motif sur huit bits puis indice du repli prévu.

Contrats ajoutés le 2026-12-23 (après le combat) :
- Protocole 45, commande 46 Reunion, activité 47 et événement 62.
  Lecture reunion dans le Worker, fin facultative 0x525d. Voir docs/protocol.md.

Contrats ajoutés le 2026-12-23 (trouvailles du camp) :
- Protocole 46, pages 28 à 30, leçons 28 à 33. Commande ChooseStory,
  lecture story et format de snapshot inchangés. Voir docs/protocol.md.

Contrats ajoutés le 2026-12-23 (variété du carnet) :
- Protocole 47, fin facultative 0x525e pour les pages sorties de la
  fenêtre récente. Indices persistants sur 32 bits, voir docs/protocol.md.

Contrats ajoutés le 2026-12-23 (La cache sous la dalle) :
- Protocole 48, page 31, commande 28 étendue au refus 2 pour cette page.
- Job Salvage en fin de liste, activité 48. story[15] porte le refus et
  signale le repère au sol. Aucune nouvelle fin de snapshot.

Contrats ajoutés le 2026-12-23 (accès aux vivres) :
- Lecture Worker mealReview(id) regroupant meal_plan et food_access.
  État 11 du plan, sixième valeur à 1 si la limite est un rocher.
  Accès par pile au sol, neuf u32 dans l’ordre id, genre, x, y,
  quantité, nutrition unitaire, titulaire (MAX si libre), quantité
  partageable et trajet possible. Commande Designate existante,
  même protocole 48 et mêmes sauvegardes.

- Sortie vers les vivres, état 11 de meal_plan. Si la sixième valeur est
  1, le rocher relie les deux zones après minage. Suivent travail de base
  en ticks, désignation en cours, id du mineur (MAX si absent), travail
  réalisé en ticks et id de la pile visée. Sinon le septième entier vaut
  1 en confinement, si présent. Aucun ordre supplémentaire.

- Dernière issue, lecture `passage_risks` → `frame.passageRisks`.
  Un entier d’examen incomplet puis plan, x, y, colon, surface par risque.
  Annulation manuelle via CancelBuild. Sauvegardes et protocole inchangés.

- Poste de montage, protocole 49. Commande 47 SecureBuild, plan, colon
  et poste optionnel (absence pour annuler depuis l’alerte). Job Outside
  en fin d’enum, activité 9. Lecture Worker buildPost, voir docs/protocol.md.

- Retour de dernière issue en coopération. Le reçu existant de la commande
  47 sert aussi en salle nommée. Après identification du joueur et des
  octets, pending_len donne le rang avant insertion. step_with_site(rang,
  plan) avance exactement un tick et renvoie 0 inconnu, 1 refus, 2 poste
  affecté ou 3 annulation. Aucun changement de sauvegarde ni de protocole.

- Les pieds au sec, protocole 50. Page 32, commande ChooseStory avec
  refus 2, activité Pave 49, fin facultative 0x525f. Voir docs/protocol.md.

- Reprendre le seuil, protocole 51. ChooseStory 3 reporte, 4 lance le
  dallage et 5 abandonne avec le numéro initial. deferred_paving →
  frame.deferredPaving, fin facultative 0x5260. Voir docs/protocol.md.

- Une place à l’ombre, protocole 52. Page 33, ChooseStory 0 ou 1,
  activité Shade 50. Trajets dans story, souvenir shade, fin 0x5261.
  Voir docs/protocol.md.

- Départ décalé à l’ombre, protocole 53. Sur la page 33, story[15]
  propose le choix 2 de ChooseStory si le premier arrivé peut attendre
  au frais relatif. ShadeWait en fin de Job, activité 50, même fin 0x5261.
