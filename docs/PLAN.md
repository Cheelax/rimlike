# Plan — RimWorld-like multijoueur (nom de code : rimlike)

> Nom de dossier provisoire. À renommer quand on aura un vrai nom.

## 1. Vision

Un jeu de gestion de colonie à la RimWorld, en vue du dessus pseudo-3D (Three.js),
jouable seul puis en multijoueur persistant sur un **globe partagé** : chaque case du
monde est une carte où un joueur peut s'installer ou simplement passer. Des caravanes
traversent automatiquement les cases pour rejoindre des destinations lointaines.

Différenciateurs visés :
- Rendu plus beau que RimWorld : low-poly / voxel, éclairage temps réel, ombres,
  cycle jour-nuit, caméra orthographique inclinée.
- Un monde commun à tous les joueurs, pas des parties isolées.

## 2. Contraintes structurantes (à respecter dès le jour 1)

### 2.1 Simulation déterministe
Le multi sur une carte se fera en **lockstep** : chaque client exécute la même
simulation et on n'échange que les commandes des joueurs. Cela impose :

- Boucle à ticks fixes (ex. 60 ticks/s de jeu), indépendante du rendu.
- RNG seedé (xoshiro128**), un flux par sous-système si besoin. Jamais d'horloge
  système ni d'entropie dans le sim.
- Logique en **entiers** (positions en 1/256 de case, durées en ticks, stats en
  millièmes). **Aucun `f32`/`f64` dans le crate sim** : interdit par
  `#![deny(clippy::float_arithmetic)]`. Trig et racines via tables ou fixed-point.
- Ordre d'itération stable : pas de `HashMap`/`HashSet` std (ordre aléatoire par
  design), interdits via `clippy.toml` `disallowed-types`. `BTreeMap`, `Vec` triés,
  ou hasher fixe.
- Le sim n'importe rien du rendu ni du réseau. Il compile en natif pour les tests et
  en WASM pour le navigateur, à partir du même code.
- **Test de non-régression permanent** : deux sims, même seed, mêmes commandes,
  hash d'état identique après N ticks. Lancé en CI.

### 2.2 État sérialisable
Sauvegarde/chargement = snapshot du sim. Indispensable pour :
le solo, la reprise d'une carte gelée, la resynchronisation d'un joueur qui rejoint.
Format binaire compact (structs typés), pas de JSON en prod.

### 2.3 Trois couches indépendantes

```
┌──────────────────────────────────────────────────────────┐
│ Client (Three.js + React)                                │
│  lit l'état du sim, interpole entre ticks, envoie des    │
│  commandes                                               │
└───────────────┬──────────────────────────────────────────┘
                │ commandes / snapshots
┌───────────────▼──────────────────────────────────────────┐
│ Sim de carte (packages/sim) — déterministe, lockstep     │
│  une instance par carte active, exécutée par les clients │
│  présents sur la case                                    │
└───────────────┬──────────────────────────────────────────┘
                │ événements monde (départ caravane, etc.)
┌───────────────▼──────────────────────────────────────────┐
│ Serveur monde (apps/server) — autoritaire, persistant    │
│  globe, cases, propriétaires, caravanes, horloge globale,│
│  relais ordonné des commandes par carte, stockage des    │
│  snapshots                                               │
└──────────────────────────────────────────────────────────┘
```

Le serveur **ne simule pas les cartes**. Il gère le monde et relaie. C'est ce qui
rend le multi hébergeable à moindre coût.

> **Décision du 2026-09-10 (phase 6)** : ce principe est celui des phases 3 à 5, et il
> reste vrai tant que la phase 6 n'est pas livrée. En phase 6 le serveur **simule aussi** :
> il charge le sim natif et devient un participant permanent de chaque carte, pour que le
> monde vive en continu sans carte gelée. Les trois couches ne bougent pas : c'est le même
> `crates/sim`, exécuté à un endroit de plus.

## 3. Modèle multijoueur monde

- **Globe** : icosaèdre subdivisé → cases hexagonales (12 pentagones). Chaque case a
  un biome, un relief, une température. ~2 500 à 10 000 cases selon subdivision.
- **Horloge globale** continue. En multi, pas de pause ni de vitesse variable
  (impossible avec un monde partagé). En solo, pause et x1/x2/x3 restent possibles.
- **Carte active** : quand au moins un joueur est présent sur une case, la carte est
  simulée en lockstep par ces joueurs. Un d'eux est « hôte de snapshot » et pousse
  périodiquement l'état au serveur.
- **Carte gelée** : personne présent → pas de simulation. Au retour, **avance rapide
  abstraite** (croissance des cultures, décomposition, faim des animaux via formules
  sur le temps écoulé), comme RimWorld le fait pour les cartes déchargées.
  **Remplacé en phase 6** (décision du 2026-09-10) : plus de carte gelée, le monde est
  simulé en continu par le serveur ; l'avance rapide ne sert plus qu'au redémarrage du
  serveur. Voir la phase 6.
- **Colonies hors ligne** : abstraites côté serveur. Pillables ou non → décision de
  design à prendre en phase 5, pas avant. **En phase 6 elles ne sont plus abstraites :
  elles vivent**, et la règle qui les protège (ou pas) quand le propriétaire est absent
  est la première décision ouverte de la phase 6.
- **Caravanes** : entités du serveur monde. Déplacement le long d'un chemin sur le
  globe à vitesse dépendant du terrain et de la charge. À l'arrivée sur une case, la
  caravane est injectée dans le sim de carte comme groupe de pawns.
- **Rejoindre une carte en cours** : le serveur envoie le dernier snapshot + les
  commandes depuis, le client rattrape, puis entre en lockstep.
- **Désync** : hash d'état échangé toutes les N ticks. En cas d'écart, resync depuis
  le snapshot de l'hôte.

## 4. Rendu : Three.js, vue du dessus pseudo-3D

Pourquoi oui :
- Caméra orthographique inclinée (~40°), rotation par pas de 90°. Lisibilité d'un
  jeu 2D, profondeur d'un jeu 3D.
- Éclairage dynamique + ombres = cycle jour-nuit, torches, incendies qui « rendent »
  sans effort artistique.
- Style **low-poly / voxel** (MagicaVoxel, packs Kenney/Quaternius CC0 pour
  démarrer). Un asset voxel coûte moins cher qu'un sprite animé multi-directions.
- Thomas a déjà touché à three (zkorp-landing).

Points techniques :
- `InstancedMesh` pour sols, murs, végétation : une draw call par type.
- Chunks de 16x16 cases, rebuild du chunk seulement quand il change.
- Sélection de case par raycast sur un plan, pas sur les meshes.
- Interpolation des positions des pawns entre deux ticks du sim.
- React pour toute l'UI (HUD, menus, panneaux). Three en vanilla, pas R3F, pour
  garder la main sur la boucle.
- Repli : si la perf ou l'art coince, la couche sim est intacte, on peut basculer sur
  du 2D sans toucher au jeu.

## 5. Stack

| Couche | Choix |
|---|---|
| Langage | TypeScript partout, strict |
| Monorepo | pnpm workspaces + turborepo |
| Sim | **Rust**, crate pur sans dépendance au rendu ni au réseau. Compilé en WASM (navigateur) et en natif (tests, serveur). ECS léger maison en SoA |
| Pont sim ↔ client | wasm-bindgen ; interface volontairement minuscule : `step(commands)`, `snapshot()`, `hash()`, vues mémoire pour le rendu |
| Client | Vite, Three.js, React, Zustand pour l'état UI |
| Serveur | Node, Fastify + ws, Drizzle + SQLite (Postgres plus tard). Peut charger le sim Rust en natif via napi-rs si un jour il doit simuler des cartes |
| Tests | Vitest ; test de déterminisme en CI |
| Assets | GLTF voxel/low-poly, données de jeu en JSON/YAML (moddable) |

Structure :
```
rimlike/
  crates/
    sim/        # Rust : simulation déterministe, zéro dépendance, testé en natif
    sim-wasm/   # Rust : wrapper wasm-bindgen autour de sim, seule frontière avec le JS
  packages/
    protocol/   # TS : types des commandes, codecs, messages réseau
    world/      # TS : géométrie du globe, biomes, pathfinding monde
  content/      # définitions : objets, recettes, plantes, traits (data, lu par le sim)
  apps/
    client/     # Vite + Three + React
    server/     # serveur monde + relais
  docs/
```

## 6. Phases

### Phase 0 — Squelette (1-2 jours)
Cargo workspace + pnpm workspace, crate `sim` avec tick fixe, RNG et hash d'état,
test de déterminisme natif, wrapper `sim-wasm`, client Vite qui charge le WASM et
affiche une scène three vide avec le compteur de ticks. Lints anti-float et
anti-HashMap. CI GitHub Actions (cargo test + build client).

### Phase 1 — Fondations déterministes + rendu (2-3 semaines) — livrée le 2026-09-04
- Boucle ticks fixes, RNG, fixed-point, ECS.
- Grille 128x128, génération de terrain (bruit déterministe), eau/roche/sol/arbres.
- Rendu chunks instanciés, caméra ortho inclinée, pan/zoom/rotation, jour-nuit.
- Un pawn, pathfinding A* sur grille (avec coût terrain), ordre « aller ici ».
- Sérialisation snapshot + test de déterminisme (10 000 ticks, hash identique).
**Jalon** : on regarde un bonhomme marcher dans un joli décor, et le test passe.
Fait : A* 8 directions sans coupe de coin, coûts par terrain, 3 colons qui flânent,
ordre « aller ici » (clic gauche sélection, clic droit destination), jour de 4 min avec
soleil et ombres qui tournent, rotation caméra Q/E, pause et vitesses x1-x3 (solo),
8 terrains, interpolation des positions entre ticks. Reporté en phase 2 : ECS (un
`Vec<Pawn>` suffit tant qu'il n'y a qu'un composant), chunks de rendu (inutile tant
que le terrain ne change pas), replanification si le terrain change sous un chemin.

### Phase 2 — Cœur du gameplay solo (1-2 mois) — en cours

Découpée en tranches livrables, chacune jouable :

**2a. Boucle de ressources — livrée le 2026-09-04.** Besoins (faim, repos, humeur
dérivée) ; carte en deux couches, sol + élément (arbre, rocher, buisson) ; désignations
couper / miner / récolter par rectangle ; objets au sol en piles fusionnées ; zones de
stockage ; transport ; repas de baies ; sommeil sur place ; repousse des buissons ;
outils et raccourcis, panneau du colon avec jauges, compteur de stock ; sauvegarde et
chargement (localStorage). Ordre de travail fixe : dormir > manger > travail désigné >
transport > flâner.

**2b. Construction — livrée le 2026-09-04.** Plans de murs, portes, sols et lits en bois
ou pierre (lit en bois), posés par rectangle ; jobs de livraison (depuis les piles au sol
ou le stockage) et de construction, avec réservation du chantier ; murs infranchissables
et replanification des chemins qui les traversaient, piles poussées hors du mur ; un mur
ne se ferme jamais sur un colon ; portes et lits franchissables mais lents ; sommeil au lit
plus rapide avec bonus d'humeur, malus au sol ; annulation qui rend les matériaux livrés ;
fantômes de chantier bleus puis jaunes quand les matériaux sont là. Priorité d'un colon
libre : dormir > manger > construire > livrer > travail désigné > ranger > flâner.
À faire plus tard : une livraison par chantier fait un aller-retour par mur, à grouper
par chantiers voisins ; chunks de rendu si le rebuild complet devient visible.

**2c. Nourriture — livrée le 2026-09-04.** Zones de culture où les colons sèment seuls,
plants qui mûrissent en un jour et demi puis sont récoltés en légumes, resemés ensuite ;
feu de camp (8 bois) et job de cuisine : cinq unités de cru donnent un repas, tant que la
colonie a moins de dix repas ; préférence alimentaire repas > baies > légumes crus ;
humeur : repas cuisiné +, légumes crus - ; péremption (baies 3 jours, légumes 4, repas 2),
une pile fusionnée prend la date la plus proche ; le feu éclaire la nuit.
Priorité d'un colon libre : dormir > manger > construire > livrer > cuisiner > travail
désigné > cultiver > ranger > flâner. À faire plus tard : réfrigération, bill de cuisine
réglable, croissance dépendant de la lumière et de la saison.

**2d. Menaces — livrée le 2026-09-04.** Points de vie (1000), dégâts de famine quand la
faim est à zéro (mort en deux jours), guérison lente quand on mange, deux fois plus vite
au lit ; blessé on ralentit et l'humeur baisse ; mort = cadavre au sol (se décompose en
trois jours, non transportable) et deuil de deux jours pour la colonie. Pillards : bande de
1 + colons/2 (max 6) qui entre par un bord relié à la colonie, fonce sur le colon
atteignable le plus proche, frappe en mêlée toutes les secondes, fuit sous 30 % de PV ou
quand personne n'est atteignable (les murs comptent). Colons : défense automatique dans un
rayon de 8 cases, ordre d'attaque au clic droit sur un ennemi. Storyteller minimal : trois
jours de grâce puis un raid tous les 2 à 4 jours. Journal d'événements (raid, morts,
fuites) et notifications à l'écran ; bouton « Raid » en dev. Pas d'enterrement ni de
soins actifs : viendront avec la santé détaillée. Livré par un sous-agent Opus sur
consigne cadrée, vérifié par l'orchestrateur (42 tests, raid joué dans le navigateur :
deux pillards tués, un colon perdu).

**2e. Confort et pilotage — livrée le 2026-09-05.** Tableau de priorités de travail par
colon (six types, 1 à 4 ou désactivé, panneau « Travail » cliquable, touche J) ; humeur avec
effets : sous 20 % un colon craque (quart de journée à errer, puis soulagement d'un jour),
vitesse de travail ×1,2 au-dessus de 70 % et ×0,8 sous 40 % (avancements en centièmes) ;
météo clair / pluie / orage tirée au sort par périodes d'un quart à une journée, pluie qui
double la croissance des cultures, orage qui pèse sur l'humeur (tout le monde est dehors
tant qu'il n'y a pas de toits) ; particules de pluie et éclairs au rendu ; un voyageur
rejoint la colonie à partir du jour 4 puis tous les 3 à 5 jours. Livré par un sous-agent
Opus, vérifié par l'orchestrateur (48 tests, orage et panneau vus dans le navigateur).

**Jalon** : une colonie de 3 pawns survit quelques jours, on a envie d'y rejouer.
**Atteint le 2026-09-05** : les cinq tranches sont livrées. Le jeu solo est complet dans
ses grandes lignes ; la profondeur (santé détaillée, compétences, recherche, commerce)
reste pour la phase 5.

### Phase 3 — Multi sur une carte (2-3 semaines) — fondations livrées le 2026-09-04

Fait : `packages/protocol` (types de messages, codec JSON + base64, ordonnanceur
lockstep pur : `Scheduler`, `HashLedger`, `BundleHistory`) et `apps/server` (relais
WebSocket : salles, hôte, horloge par bundles de 3 ticks, ordre des commandes garanti par
arrivée puis id de joueur, hashes toutes les 300 ticks et signal de désync, rejoint en cours
par snapshot de l'hôte et rejeu d'un historique borné à 2000 bundles, heartbeat). 57 tests
dont dix sur de vrais WebSockets. Doc : `docs/protocol.md`. Le serveur ne décode jamais les
commandes : ce sont des octets postcard opaques. Intégration livrée le 2026-09-05 : encodeurs
postcard et `apply_encoded` dans `sim-wasm` ; client lockstep pur (`LockstepClient`) testé
contre le vrai serveur et le vrai WASM ; écran d'accueil, lobby, mode multi (exécution par
bundle, hashes, snapshot de l'hôte pour les rejoignants, bandeau de désync), un seul chemin
`issue(bytes)` pour le solo et le multi. Essai réel à deux onglets : même tick, même hash,
commandes de l'un appliquées chez l'autre. Resynchronisation livrée côté serveur le 2026-09-05 (Sonnet) :
majorité des hashes dès trois joueurs, déviants identifiés dans `desync`, réparation
automatique par snapshot de l'hôte avec cooldown, `resync` manuel, `resynced` quand le déviant
revient dans le rang ; limites : hôte déviant jamais réparé, pas de majorité à deux joueurs.
Client à brancher (bandeau avec bouton, restauration en cours de partie). Worker livré le
2026-09-05 : sim et client lockstep dans un Web Worker (`SimRunner` pur testé, `SimBridge` côté principal, protocole
typé, tampons transférés, carte et overlays envoyés seulement quand leur version change) ;
onglet masqué : 60 ticks/s maintenus. Livré par trois sous-agents Opus. Reconnexion automatique
livrée le 2026-09-05 (Sonnet) : `ReconnectingTransport` (délai 1 s → 15 s, gigue, huit essais),
`LockstepClient.reconnect()` rejoue `join` et reprend par le snapshot du rejoignant, commandes
émises pendant la coupure comptées et signalées, bandeau « Serveur injoignable » avec « Réessayer ».
Vérifié en navigateur : relais coupé puis relancé, les deux onglets retrouvent la salle.
Resynchronisation côté client complétée le 2026-09-05 (Sonnet) : la restauration en cours de
partie et le bouton existaient déjà ; ajoutés le cas de l'hôte déviant (message sans bouton), les
noms des déviants dans le bandeau, la pastille verte/rouge sur le hash, et un test contre le vrai
serveur à trois clients dont un qui ment sur son hash (option de test `testHashOverride`,
jamais exposée au Worker) : désync détectée, snapshot de l'hôte, reconvergence. Essai d'une heure
réussi le 2026-09-05 (voir le jalon ci-dessous).
- Serveur relais : lobby, ordonnancement des commandes par tick, redistribution.
- Lockstep 2-4 joueurs sur la même carte, hash de désync, resync par snapshot.
- Rejoindre en cours de partie.
**Jalon** : deux navigateurs gèrent la même colonie sans désync pendant 1 h.
**Atteint le 2026-09-05** : deux onglets (l'un masqué, rendu à 0 fps) sur le build de production
servi statiquement, serveur rapide, 61 minutes, tick 211 539 (quinze jours de jeu) identique des
deux côtés, retard 0, 58-59 ticks/s, aucune salle « desynced » côté serveur (contrôle des hashes
tous les 300 ticks, soit ~700 contrôles concordants).

### Phase 4 — Couche monde (1-2 mois) — fondations livrées le 2026-09-05

Fait : `packages/world` (sphère géodésique et son dual en cases hexagonales avec 12
pentagones, 10 242 cases à la subdivision 5 ; élévation, température et humidité par bruit
3D seedé, niveau de la mer fixé par quantile pour tenir 56 à 64 % d'océan quel que soit le
seed ; dix biomes ; coûts de déplacement par biome, banquise franchissable ; A* avec
heuristique orthodromique admissible vérifiée contre Dijkstra ; sérialisation compacte,
2,8 Mo JSON et 650 Ko gzippés à la subdivision 5). 83 tests. Doc : `docs/world.md`. Serveur monde livré le
2026-09-05 : globe généré au démarrage (`WORLD_SEED`, `WORLD_SUBDIVISIONS`) et servi en gzip
avec ETag sur `GET /world` ; connexion monde (`world_join`), colonies par case (`settle`,
`visit`, `abandon`, une salle `tile-N` par case avec seed dérivé du monde), diffusion des
colonies et des joueurs ; snapshot de conservation demandé à l'hôte toutes les 30 s et
réutilisé pour rouvrir la salle quand quelqu'un revient (le temps ne s'écoule pas
entre-temps : avance rapide à faire). 30 tests serveur de plus. Persistance disque livrée le
2026-09-05 (Sonnet) : état du monde et snapshots dans un JSON écrit atomiquement et
débouncé, rechargé au démarrage, mis en quarantaine si le globe a changé. Écran Monde côté client livré le
2026-09-05 (Opus) : globe Three.js construit depuis les polygones du `WorldWire` (triangulation
en éventail, couleur par biome, léger relief), survol et sélection par raycast, panneau
joueurs / colonies / case, connexion monde pure (`WorldClient`) gardée ouverte pendant la
partie, installation ou visite puis entrée dans la salle `tile-N` à graine imposée, retour au
globe sans rechargement, reprise d'une colonie depuis le snapshot vérifiée contre le serveur.
57 tests client. `GET /world` sert désormais les en-têtes CORS. Caravanes livrées le 2026-09-05 côté sim
(Opus) et côté serveur (Opus), interface client en cours : le sim sort un groupe de colons et
des marchandises sous forme de manifeste postcard (`FormCaravan`, file des départs vidée par
`ClearDepartures` pour rester en lockstep) et fait entrer un manifeste (`ArriveCaravan`,
nouveaux ids, marchandises au sol) ; le serveur monde tient une horloge de jeu
(`WORLD_HOUR_MS`), calcule l'itinéraire, fait voyager la caravane, la livre à l'hôte de la
salle d'arrivée ou la met en attente si la salle est fermée, et fonde une colonie au nom du
propriétaire sur une case vide ; annulation avant la moitié du trajet ; tout est persisté.
Avance rapide livrée le 2026-09-05 (Opus) : `FastForward { ticks }` en O(entités) (plants
mûrissent, vivres pourrissent, plaies se referment et guérissent, pillards quittent la
carte, besoins remis à un niveau raisonnable, raids et voyageurs décalés, météo retirée) ;
le serveur date chaque snapshot de conservation en heures monde et envoie `frozenTicks` à la
réouverture, l'hôte émet l'avance rapide comme première commande. Équilibrage du combat
(Sonnet) : les pillards décrochent à 60 % de PV (mesuré sur 200 graines, plus aucun raid à
deux morts quand les colons sont dispersés) et un test statistique sur douze graines garde
le premier raid dangereux mais survivable. Interface des caravanes livrée le 2026-09-05
(Opus) : panneau Caravane (touche V) avec colons cochables et marchandises bornées au stock,
choix de la destination sur le globe avec itinéraire et durée prévisualisés, convois dessinés
sur le globe avec progression et annulation, expédition des départs par l'hôte
(`CaravanDispatcher`, FIFO des destinations, vidage par préfixe), réinjection à l'arrivée et
confirmation ; 22 tests dont deux voyages complets contre le vrai serveur. Découverte : le
serveur n'accepte `caravan_depart` / `caravan_delivered` et n'envoie `caravan_arrive` que sur
la connexion de salle ; le client relaie donc par le Worker et fait un `world_join` paresseux
sur cette connexion (le joueur apparaît deux fois dans la liste, dédoublonné par nom).
**À corriger côté serveur** : accepter ces messages depuis la connexion monde d'un joueur
présent dans la salle, ou documenter §12.3 comme réservé aux clients mono-connexion.
Identité par jeton livrée côté serveur le 2026-09-05 (Sonnet) : `world_join` sans jeton
crée un joueur (clé publique + jeton secret rendu une fois), avec jeton le reconnaît ;
colonies et caravanes appartiennent à une clé, le nom n'est qu'un libellé résolu à la
diffusion (`ownerName`) ; comparaison en temps constant ; migration du fichier de
persistance v1 → v2 ; protocole version 2 ; 106 tests serveur. Client livré le 2026-09-05 (Sonnet ×2) :
avance rapide émise une seule fois par l'hôte à la réouverture (`frozenTicks`), identité
stockée par serveur **et par nom** (le nom saisi sert de profil local : deux onglets d'un même
navigateur avec deux noms sont deux joueurs), appartenance comparée par clé, liste des joueurs
avec présence, `bad_token` géré. Serveur : les messages de caravane sont acceptés depuis la
connexion monde d'un joueur présent dans la salle et l'arrivée est envoyée sur ses deux
connexions (Sonnet, 109 tests). Essai réel à deux onglets : alice et bob installés sur deux
cases, un colon d'alice parti en caravane est arrivé chez bob en huit heures de jeu. Climat par case livré côté serveur le 2026-09-05 (Sonnet) : `start.climate` dérivé de la
température et de la latitude de la case (désert plus contrasté), l'hôte l'émet en `SetClimate`
en première commande ; côté client livré le 2026-09-05 (Sonnet, coupé par la limite puis
terminé par l'orchestrateur : tests) avec l'affichage du climat de la case sur l'écran Monde.
Contexte WebGL unique livré le 2026-09-05 (Opus) : `apps/client/src/render/gl.ts` possède
le seul `WebGLRenderer` et le seul canevas de l'onglet (mémoïsés, compteur d'utilisateurs,
réglages globaux posés une fois, `ResizeObserver` unique, perte et restauration de contexte
gérées), le canevas passe d'un conteneur d'écran à l'autre — ce qui route aussi la souris —
et `Renderer` comme `GlobeRenderer` rendent toutes leurs géométries et matériaux à la
fermeture sans jamais toucher au renderer partagé ; alterner globe et colonie ne crée plus
de contexte.
- Globe hexagonal, rendu du globe, biomes, choix de case de départ.
- Serveur autoritaire persistant : cases, propriétaires, horloge globale.
- Cartes gelées + avance rapide abstraite.
- Caravanes : formation, chemin sur le globe, arrivée sur une case, retour.
- Visite d'une case occupée par un autre joueur.
**Jalon** : deux joueurs s'installent sur des cases distinctes, l'un envoie une
caravane chez l'autre. **Atteint le 2026-09-05**, en tests d'intégration contre le vrai
serveur et en essai réel à deux onglets (alice sur la case 5, bob sur la 199, un colon
d'alice arrivé chez bob).

### Phase 5 — Profondeur (ouvert)

État : entamée le 2026-09-05, l'essentiel livré les 2026-09-05 et 06.

**Livré**

- **Noms et compétences** (2026-09-05, sim/sim-wasm + interface client) : noms tirés au
  sort par faction (déterministe), six compétences niveau 0-20 avec XP par tick de
  travail et montée de niveau ; la vitesse de travail combine humeur et compétence, les
  transports ne rapportent pas d'XP. Interface : noms partout (panneau, tableau Travail,
  notifications, étiquettes au-dessus des pawns), onglet Compétences dans le panneau.
- **Santé détaillée** (2026-09-05, sim + interface client) : six parties du corps,
  blessures à sévérité et saignement qui se referme seul, sang, conscience, mobilité et
  manipulation réduites, colons à terre secourus vers un lit puis soignés par leurs
  camarades (pillards qui les ignorent), mort par hémorragie ou coup fatal. Mesure :
  rapport morts de leurs plaies / tués au combat 0,35 → 0,17 sur 30 graines × 30 jours
  (réglé le 2026-09-05 : hémostase à 60 ticks, triage par temps de saignement avant le
  brancard).
- **Armes et combat à distance** (2026-09-05, sim + interface client) : poste de
  fabrication (10 bois), recettes gourdin / épieu / arc, ordres « jusqu'à N »,
  équipement automatique de la meilleure arme, compétences mêlée et tir, tir à l'arc à
  8 cases en ligne de vue directe (murs, portes, rochers bloquent), pillards armés selon
  la taille du raid. Mesure : seuil de fuite des pillards fixé à 650 (60 graines, pour
  garder « jamais deux morts d'un coup »).
- **Saisons et température** (2026-09-05, sim) : année de 60 jours en quatre saisons,
  météo et climat réglable par carte (`SetClimate`), pièces détectées par remplissage
  paresseux (isolation, chaleur des feux par pièce), gel qui arrête les cultures et peut
  tuer les plants, neige, chaleur excessive, hypothermie par blessures « froid ». Pas de
  toits explicites à ce stade. Interface livrée le 2026-09-05 : saison, jour, température et
  météo au HUD, neige et pluie rendues, calque de température (touche I), ressenti dans le
  panneau du colon.
- **Faune, chasse et dépeçage** (2026-09-05, sim + interface client) : cerfs, lapins,
  sangliers qui paissent et fuient, hardes tous les 2 à 4 jours (12 bêtes au plus),
  sanglier qui riposte ; chasse par bête marquée (`Hunt`, colons armés seulement, XP de
  tir ou de mêlée), dépeçage automatique au poste (viande selon l'espèce, cuir). Interface :
  bêtes dessinées par espèce, marquage au clic ou à la touche H, panneau animal. À
  surveiller : le coût par tick suit le nombre de pawns, bêtes comprises.
- **Vêtements** (2026-09-05, sim + interface client) : tunique (6 cuir) et manteau
  (12 cuir) au poste, isolation ajoutée au confort (+6 et +15 °C), habillage automatique
  sous 6 °C (seuil mesuré sur dix graines : 12 °C habillait la colonie la moitié du
  temps en climat doux), manteau préféré, habit perdu à la mort ; depuis le 2026-09-06, au-delà
  de 26 °C de ressenti pendant 600 ticks le colon pose son habit le plus chaud et le reprend
  sous 6 °C (chaleur excessive divisée par plus de deux, mesuré). Interface : habit dans le panneau et sur
  le corps du colon ; au passage, barre des colons (santé, humeur, à terre, endormi) et
  journal des événements filtrable (touche N).
- **Storyteller adaptatif** (2026-09-05, sim + interface client, réglé le 2026-09-06) :
  points de menace selon colons, richesse, jours et difficulté (`SetDifficulty`), taille
  de bande puis équipement acheté avec le reliquat, trois types de raid (charge, archers,
  siège), répit d'un jour après une mort, largages, maladie, coups de froid, canicules ;
  `MAX_RAIDERS` 6 → 12. Interface : sélecteur de difficulté (accueil, lobby, Options),
  richesse au HUD, événements 21-25 libellés. Mesure (réglé le 2026-09-06, plafond plutôt
  que sursis) : premier raid plafonné à deux têtes, difficile à 120 % de menace (cadence
  1,75 à 2 jours), richesse comptée deux fois au-delà de 2 000 ; sur 30 graines × 30
  jours, difficile 0/30 → 8/30 colonies vivantes au jour 30 (11/30 → 24/30 au jour 10),
  normale stable (20 → 22).
- **Traits** (2026-09-05, sim + interface client) : douze traits en six paires opposées,
  deux par colon tirés sans contradiction, effets sur vitesse de travail, humeur, dégâts
  donnés et reçus, défense automatique. Interface : traits et infobulles dans le panneau
  et sur les pastilles.
- **Calendrier partagé** (2026-09-05, sim + serveur + client) : `SetCalendar` décale le
  jour de l'année sans toucher au tick, le serveur impose le jour du monde à la
  fondation (`start.dayOfYear`), l'avance rapide garde l'alignement au gel ; vérifié :
  une colonie fondée sur un monde de douze jours démarre au jour 12. HUD : ligne de
  stock unifiée (cinq genres de base affichés en permanence, le reste si présent).
- **Marchands et troc** (2026-09-05, sim + interface client) : marchand neutre tous les
  4 à 7 jours (trois profils : vivrier, artisan, armurier), installé 4-6 cases des
  colons pendant un jour, vend à 120 % et achète à 70 % de la valeur, troc en valeur par
  `Trade` (stockage → étal) ; attaqué, il devient hostile et la rancune espace ses
  visites. Interface : marchand ocre au ballot, ligne HUD « repart dans N h », panneau
  Troc (balance pré-validée, motif de refus) ; vérifié : 72 bois contre un arc.
- **Conservation par le froid et tombes** (2026-09-05, sim + interface client) :
  fraîcheur en millionièmes par pile périssable, décroissance selon la température de la
  case (normale au-dessus de 15 °C, moitié entre 5 et 15, quart entre 0 et 5, gelée sous
  zéro), évaluée toutes les 60 ticks ; tombe (5 pierre) et job d'inhumation, un cadavre
  au sol pèse −40 000 d'humeur par cadavre (plafond −120 000) sur toute la colonie,
  l'enterrer divise le deuil en cours par deux. Interface : outil Tombe, job « enterre »,
  pastille de fraîcheur par genre dans la ligne de stock.
- **Recherche** (2026-09-05, sim + interface client) : septième type de travail (strides
  `priorities`/`skills` → 8/15), établi de recherche (15 bois), cinq technologies à
  bonus passifs — agriculture (+25 % de pousse), médecine (soins et cicatrisation +50 %),
  conservation (péremption ÷ 2), archerie (portée 10, dégâts +25 %), maçonnerie (pierre
  −25 % de temps) — rien n'est verrouillé derrière la recherche. Interface : outil
  Établi, panneau Recherche (touche R), ligne HUD. Mesure (réglée le 2026-09-05, cadence
  mesurée et non devinée) : deux dixièmes de point par tick (la consigne initiale
  donnait une technologie en trois secondes) — environ 14 000 ticks pour un chercheur
  seul (un peu plus d'une journée), test borné entre une demi-journée et trois jours.
- **Pièges à pointes** (2026-09-05, sim + interface client) : piège (5 bois, 150 ticks,
  une case, franchissable) qui blesse une jambe du premier pillard, marchand hostile ou
  animal qui s'y engage ; les colons le connaissent et le contournent, réarmement par un
  colon (100 ticks). Interface : outil Piège, props armé/déclenché, job « réarme ».
  Mesure : sévérité 250 sur 120 graines — un pillard piégé sur deux à terre ou tué,
  pertes de la colonie 741 contre 1 210 sans pièges (non monotone : à 300 le pillard fuit
  avant d'avoir saigné).
- **Incendies** (2026-09-05, sim + interface client, budget de lutte réglé le
  2026-09-06) : couche `fire` (intensité 0-3, liste de foyers), combustible (arbres,
  buissons, plants, bois bâti, lits, postes, établis, pièges, piles sauf la pierre,
  herbe par temps chaud et sec), consommation en 900 ticks, lutte prioritaire des colons
  (`Firefight`), foudre pendant les orages, feu de camp par temps chaud et sec. Interface :
  flammes à l'écran, ligne HUD rouge, job « combat le feu ». Mesure : le feu suit
  désormais le vent (1/40 sous le vent, ÷ 3 de côté, ÷ 16 à contre-vent) — pire incendie
  de la campagne normale 57 % → 13 % de la carte ; budget de lutte réglé le 2026-09-06
  (10 688 → 461 recherches de chemin sur 600 ticks, 49 → 1 153 ticks/s, indépendant du
  nombre de foyers).
- **Apprivoisement et élevage** (2026-09-05, sim + interface client) : marquage `Tame`
  exclusif de la chasse, job d'apprivoisement (5 baies ou légumes, 300 ticks, réussite
  de base 25 % modulée par l'espèce et la compétence Culture), bêtes de la colonie qui
  restent près du foyer, paissent ou puisent au stockage sous le gel, se reproduisent
  par paire (douze au plus par espèce), sangliers qui défendent ; abattage `Slaughter`.
  Interface : boutons Apprivoiser/Abattre, panneau « <Espèce> de la colonie », ligne HUD
  « Bétail : N ». Mesure sur 20 graines : lapin sûr, cerf patient, sanglier un pari sur
  deux.
- **Factions PNJ et réputation** (2026-09-05, sim + interface client) : trois factions
  fixes (Clan des Cendres et Fraternité du Fer, pillards ; Guilde des Colporteurs,
  marchands), réputation −100..100 par faction (départ −20 / −20 / +10), raids
  attribués selon l'hostilité (alliée à ≥ 50 n'attaque plus, deux alliées : plus aucune
  bande), effets des actions (raid mené −10, repoussé +5/+3, troc +2, marchand frappé
  −30 ou tué −40, rancune qui s'estompe de +1/jour), tribut `Gift` (valeur / 20), Guilde
  alliée qui vend à 110 %. Réputation encore locale à la colonie (pas de globe, voir
  Reste). Interface : panneau Factions (jauges par palier, tribut avec aperçu du gain) ;
  vérifié : 60 bois offerts au Clan des Cendres, réputation −20 → −17.
- **Marchands itinérants côté serveur** (2026-09-05, serveur + client) : `WORLD_MERCHANTS`
  caravanes PNJ (deux par défaut) qui visent la colonie fondée la plus proche, avancent
  au tick monde, séjournent `MERCHANT_STAY_HOURS` puis repartent ; `trader_arrival` à
  l'hôte (qui émet `TriggerTraderVisit`) ou `pendingTraders` (borné à 3) remis à la
  réouverture d'une colonie gelée. Client : `startTraders.ts` rejoue les passages
  manqués après `FastForward`, chariots ocres sur le globe ; vérifié : deux caravanes
  PNJ arrivées, marchand entré, événement 26.
- **Relations entre colons** (2026-09-05, sim + interface client) : avis de −100 à +100
  (seize au plus par colon), bavardage de 90 ticks entre voisins désœuvrés (+4 d'avis
  mutuel, +8 000 d'humeur un jour, délai de 1 200 ticks par paire), dispute une fois sur
  huit (un sur quatre avec un bagarreur), rixe non mortelle sous −60, amis (≥ 50) et
  rivaux (≤ −50) qui pèsent sur l'humeur, deuil doublé à la mort d'un ami. Interface :
  section Relations du panneau (avis triés, qualificatifs). Mesure sur 20 graines : douze
  bavardages par paire et par jour, 12 % de disputes, avis final toujours positif.
- **Campagne d'équilibrage et ses cinq réglages** (2026-09-05, `crates/sim-cli`,
  réglages appliqués les 2026-09-05 et 06) : `rimlike-sim campaign` rejoue un joueur
  scripté déterministe sur N graines × D jours, rapport chiffré dans
  `crates/sim-cli/CAMPAIGN-FINDINGS.md`. Cinq constats mesurés puis traités : (1)
  rangement — recherche de case de stockage sans balayage de carte, 2 000 → 1 000 000
  ticks/s à 60 piles au sol ; (2) difficulté — premier raid plafonné (voir Storyteller) ;
  (3) menace — richesse comptée deux fois au-delà de 2 000 (voir Storyteller) ; (4) feu —
  propagation orientée par le vent (voir Incendies) ; (5) soins — triage par temps de
  saignement (voir Santé détaillée).
- **Mini-carte** (2026-09-05, client) : canvas 2D en bas à droite (fond repeint au
  changement de version, pawns, feu et rectangle de vue à la cadence du HUD), clic pour
  recentrer, repli mémorisé ; `Renderer.viewBounds()` projette les coins de l'écran sur
  le sol sans allocation.
- **Notifications et journal cliquables** (2026-09-05, client) : table pure
  `eventTarget` qui associe à chaque `EventKind` un pawn, une case en feu ou rien ; le
  clic recentre la caméra et sélectionne le pawn.
- **Sélection multiple** (2026-09-05, client) : Maj + clic, Maj + rectangle, Ctrl/Cmd + A,
  clic droit qui répartit les colons sur des cases voisines distinctes (spirale
  déterministe) ou les fait tous attaquer la même cible ; module `selection.ts` pur.
- **Réglages graphiques** (2026-09-05, client) : rapport de pixels et densité des props
  appliqués à chaud, ombres lues au démarrage (jamais basculées à chaud), compteur fps
  et draw calls, mémorisés en `localStorage` ; densité « moyenne » sans rochers ni
  buissons ni joints de sol, « basse » sans cultures en plus.
- **Écran d'aide** (2026-09-05, client) : touche `?` ou `F1`, table des raccourcis
  construite à partir des mêmes constantes que la barre d'outils et le clavier
  (`tools.ts`, `shortcuts.ts`, test d'unicité des touches), rappel à la première partie.

- **Réputation partagée sur le monde** (2026-09-06, sim + serveur + client) : `SetGoodwill`
  imposée par l'hôte après `FastForward` et avant les marchands en attente, réputation par
  joueur côté serveur (`start.goodwill`, `snapshot.goodwill`, `goodwill_report` de l'hôte toutes
  les 60 s et à la fermeture, dernier rapport gagnant, persistance v4). Vérifié : tribut dans
  une colonie, la suivante démarre avec la réputation obtenue.

- **Métal** (2026-09-06, sim) : rochers veinés (un sur huit) qui donnent du minerai, technologie
  Métallurgie (3 500 points, premier verrou) qui débloque la forge (20 pierre), fonte d'un
  minerai en un lingot (3 → 2 → 1, réglé le 2026-09-07 par comparaison contrôlée), épée (3 lingots depuis le 2026-09-06, 200 % de dégâts de mêlée, mesurée en duel sur 30
  graines), épées chez l'armurier et chez les pillards à forte menace ; objectif intenable
  sauté au lieu de bloquer la file. Interface livrée le 2026-09-06 : contrat des tailles porté à
  19 genres et 6 technologies, outil Forge grisé sans métallurgie, props du rocher veiné et de la
  forge, lingots et épées dans la fabrication ; vérifié : forge refusée puis acceptée après la
  technologie, 19 entrées dans le stock et la recherche.

- **Pause automatique** (2026-09-07, client, solo seulement) : raid annoncé, raid, colon à terre et
  incendie mettent la partie en pause (marchand désactivé par défaut), une seule pause par salve,
  toast « · pause » cliquable, réglable dans Options et mémorisé ; module `autoPause.ts` pur.

- **Premiers pas** (2026-09-07, client, solo seulement, Codex) : panneau discret qui suit sept
  étapes lues dans le frame (stockage, coupe, feu, un lit par colon, culture, poste et arcs,
  enceinte avec porte), touches et boutons tirés des mêmes constantes que la barre, masquable
  et mémorisé, « Revoir les premiers pas » dans Options ; module `firstSteps.ts` pur, 26 tests.

- **Cartes selon le biome** (2026-09-07, sim) : dix biomes alignés sur le globe, table entière par
  biome (arbres, buissons, rochers, veines, eau, sable, herbe, neige), génération tempérée
  bit-identique à l'ancienne composition, plancher de jouabilité (20 arbres, 10 rochers, 8 cases
  d'eau atteignables, oasis au désert), `Terrain::Snow`, `Sim::new_in_biome`, `campaign --biome`,
  fuzz par biome. Câblage livré le 2026-09-07 (serveur, protocole, client) : `start.biome` depuis la
  case, `snapshot.biome` informatif, tous les clients construisent par `new_in_biome`, biome au
  HUD ; vérifié : colonie fondée sur un désert du globe, 90 % de sable, 20 arbres du plancher.
  Sélecteur de biome en solo livré le 2026-09-07 (Codex) : neuf biomes fondables à l'accueil,
  mémorisé, sauvegarde qui garde son biome. Désert rendu survivable le 2026-09-07 (potager
  garanti de 49 cases, 0/30 → 14/30 colonies à 30 jours). Plancher corrigé le 2026-09-07
  (fiche `plancher-de-ressources`). Toundra remesurée **jouable** le 2026-09-09 (19/20 au banc,
  22/30 en campagne : ses buissons nourrissent ; test `tundra_colonies_survive_often_enough`).
  Reste : banquise injouable (0/30, 100 % famine, ni sol ni buisson — fiche
  `banquise-survivable`, levier = gibier par biome), une graine de désert sur vingt.

**Reste**

- Mods de contenu : pas commencés.
- Toits : absents. Métal comme matériau de construction : absent (le métal ne sert qu'aux
  armes).
- Faune : coût par tick qui suit le nombre de pawns, bêtes comprises — à surveiller,
  pas encore mesuré ni optimisé.

**Mesure** : chaque chiffre ci-dessus vient d'un test statistique sur plusieurs graines,
jamais de l'intuition (règle « on mesure avant de régler », `AGENTS.md`) ; méthode et
détails dans `crates/sim-cli/CAMPAIGN-FINDINGS.md`.

### Phase 6 — Monde continu (ouvert, décidé le 2026-09-10)

**La décision.** Plus de carte gelée : le monde entier est simulé en permanence, présence
ou pas. C'est ce que le multijoueur doit apporter par rapport à RimWorld — un monde qui vit,
pas des parties isolées qui se réveillent quand on y revient. Décision de Thomas, prise en
connaissance des coûts ci-dessous.

**Pourquoi c'est tenable.** Le bench de référence (128×128, natif, 2026-09-05) donne
~2,2 M ticks/s à vide, ~0,6 M en pleine activité, ~0,2 M avec 15 colons. À 60 ticks/s en
continu, ça fait **par cœur** ~36 000 cartes sauvages ou ~3 300 cartes de colonie active. Le
globe à subdivision 5 compte 10 242 cases dont 57 % d'océan. Le calcul n'est pas le mur ; la
mémoire (quelques centaines de Ko par carte, donc quelques Go pour tout le globe) et la
persistance continue le sont davantage, et se mesurent avant de trancher la subdivision.

**Ce qui change d'architecture, et ce qui ne change pas.** Le sim reste `crates/sim`,
déterministe, exécuté en WASM chez les clients ; il s'exécute **en plus** en natif sur le
serveur (option napi-rs prévue dès le §5, ou un processus Rust à côté du relais Node). Le
serveur devient **un participant permanent de chaque salle** : il simule, il relaie, son hash
est l'autorité en cas de désync, il détient toujours le snapshot pour un rejoignant. L'hôte de
snapshot, la conservation par snapshot de l'hôte et l'avance rapide à la réouverture
disparaissent ; `FastForward` ne sert plus qu'au redémarrage du serveur (le monde ne vieillit
pas serveur éteint, décision du 2026-09-05 conservée). Le protocole change peu : le serveur
est un joueur de plus, présent partout.

**Étapes, dans l'ordre où elles rapportent — chacune se livre seule :**

1. **Le serveur simule les colonies.** Sim natif chargé par le serveur, participant permanent
   des salles `tile-N` ; test **natif contre WASM** en CI (même graine, mêmes commandes, même
   hash après N ticks). La parité des scénarios est acquise depuis le 2026-09-10 ;
   le chantier du 2026-09-19 (PR #20) ajoute la comparaison avec un vrai processus Rust,
   une boucle sans joueur et des checkpoints atomiques (voir [le moteur natif](native-sim.md)).
   Restent le branchement dans les salles, la reprise réseau et les mesures sur le VPS.
   Jalon : une colonie continue de vivre quand tous ses joueurs sont partis, et on la
   retrouve telle qu'elle a vécu.
2. **La faune devient une entité du monde.** Les cases sauvages ne sont pas simulées carte par
   carte tant que personne n'y est (leur seul contenu vivant est la faune, la météo et le
   feu) : les hardes circulent de case en case sur le globe comme les caravanes marchandes le
   font déjà (`WORLD_MERCHANTS`), et entrent dans une carte de colonie par le bord qui fait
   face à la case d'où elles viennent. C'est là que se règle la banquise (fiche
   `banquise-survivable`, troisième passe) : une calotte voisine d'une toundra reçoit du gibier
   parce qu'il vient de là, et la composition des hardes (`game_mix`) devient la faune de la
   case de départ. `MAX_ANIMALS` et l'entrée par le bord au hasard n'ont plus à porter la
   survie d'un biome.
3. **Des cartes contiguës.** Passer le bord d'une carte fait entrer dans la carte de la case
   voisine (colons, bêtes, pillards), plutôt que de voyager sur le globe. Ne se fait qu'une
   fois 1 et 2 tenus ; change la nature des raids (ils viennent de quelque part) et du globe
   (les caravanes deviennent un raccourci, pas le seul chemin).

**Décisions ouvertes, à trancher par écrit avant l'étape concernée :**

- ~~**La colonie du joueur absent** (avant l'étape 1)~~ **Tranchée le 2026-09-10 : l'absence ne
  tue pas, elle coûte.** Les menaces ne s'arrêtent jamais (suspendre les raids quand le
  propriétaire est absent ferait une carte gelée déguisée, rejeté). Le bouclier est
  **diégétique**, fait de pièces qui existent déjà : (a) **l'enceinte est le bouclier** — un
  pillard devant une enceinte fermée n'entre pas, il pille dehors et repart (fiche
  `repli-sur-le-betail`) ; (b) **la veille** — propriétaire absent et raid annoncé : les colons
  rentrent, les portes se ferment, personne ne sort combattre ni travailler dehors tant que le
  raid dure ; le raid assiège, prend les tas laissés à l'extérieur, tue les bêtes restées dehors,
  et s'en va ; (c) **la prévenance** — le raid est annoncé assez tôt pour que les colons rentrent
  et qu'un joueur présent puisse choisir de se battre plutôt que de se replier ; (d) **les
  factions** — une faction alliée n'attaque déjà plus : payer sa paix est le bouclier
  diplomatique. Conséquences assumées : une colonie sans enceinte reste vulnérable, absence ou
  pas (les premiers pas disent depuis le début qu'il faut se murer) ; une colonie murée perd son
  extérieur ; une colonie alliée ne perd rien. À mesurer avant d'écrire dans le sim : le coût de
  la veille en campagne avec un joueur scripté absent la moitié du temps sur trente graines, et
  les cas limites du repli (un colon à terre dehors quand les portes se ferment). Un bouclier
  explicite à construire (objet avec un coût) n'est pas retenu à ce stade : l'enceinte suffit.
- ~~**Le taux de temps du monde** (avant l'étape 1)~~ **Tranché le 2026-09-10 : l'échelle du
  jour, pas la vitesse du monde.** Le tick reste à 60 par seconde partout (la marche à 4 cases
  par seconde, un coup par seconde, la fuite, les flammes : ce qui se voit à l'écran garde son
  rythme). C'est **la longueur du jour** qui s'étire : un facteur `K` (échelle du jour), fixé à la
  création de la partie comme le biome, sérialisé et dans le hash, multiplie les ticks par jour
  (14 400 × K) **et** les durées de travail écrites en ticks (bâtir, couper, miner, fabriquer,
  fondre, soigner, dépecer, chercher) ; tout ce qui est déjà en jours (faim, pousse, raids,
  saisons, périssabilité, gestation, cadence des hardes) suit tout seul. Conséquence assumée :
  le déplacement devient relativement gratuit et un raid se règle en secondes réelles, d'où
  l'IA tactique de la colonie (fiche à venir). **Cible de mesure : K = 30** — un jour de jeu en
  2 h réelles, une saison en 30 h, une année en 5 jours, un mur en 75 s, une récolte en 3 h ;
  K = 60 donnerait la demi-semaine par saison. **C'est un levier d'équilibrage fort** (Thomas,
  2026-09-10) : la valeur se mesure en campagne, à K = 1 (bit-identique à aujourd'hui, prouvé
  par les empreintes) puis à K = 30, et se règle si les résultats en jours de jeu divergent.
  Le solo reçoit le même K, avec des vitesses x5 et x10 en plus. Le monde perd son horloge à
  part (`WORLD_HOUR_MS`) : une heure de jeu vaut `ticks_par_jour / 24` ticks, les caravanes
  suivent. Le coût serveur de la phase 6 ne change pas (il est par seconde réelle). Fiche
  `echelle-du-jour`.
- **La subdivision du globe** (avant l'étape 2) : 4 (2 562 cases) ou 5 (10 242), selon la
  mémoire mesurée à l'étape 1 et le nombre de joueurs visé.
- **Hébergement** : le VPS devient un serveur de calcul avec état ; sauvegarde et restauration
  de `deploy/README.md` à revoir pour des snapshots par carte.

## 7. Risques identifiés

| Risque | Mitigation |
|---|---|
| Désyncs sournois (float, ordre d'itération) | Fixed-point strict, lint custom interdisant Math.*/Date dans `sim`, test de déterminisme en CI dès la phase 1 |
| Perf JS pour des centaines de pawns | ECS en arrays typés, pathfinding avec cache de régions (flow fields / HPA*) en phase 2 si besoin, sim dans un Worker |
| Pipeline d'assets 3D coûteux | Style voxel, packs CC0 au départ, contenu générique (couleurs par matériau) |
| Le multi monde est un gouffre | Phases 1-2 donnent un jeu solo complet et autonome. Le multi se greffe dessus, pas l'inverse |
| Recherche de travail : chaque colon inactif balaie toute la carte à chaque tick | Compteurs dans `Map` (désignations, zones, lits, feux) qui court-circuitent les balayages ; l'oubli des lits et des feux coûtait un facteur 30 à vide, mesuré par `sim-cli bench` le 2026-09-05. À indexer (listes de cases) si la carte grossit |
| Onglet en arrière-plan : le navigateur bride `requestAnimationFrame` à ~2/s, le client décroche du lockstep | Réglé le 2026-09-05 : sim et lockstep dans un Web Worker cadencé par timer, le thread principal ne fait que rendre. Mesuré : 60 ticks/s onglet masqué |
| Horloge globale sans pause frustrante | Vitesse de jeu monde lente (1 jour de jeu ≈ 20-30 min réel) ; automatisation forte (priorités, zones) pour ne pas exiger du micro-management |
| Phase 6 : natif et WASM divergent (un même sim, deux cibles, un `usize` ou un `wrapping` qui diffère) | Test natif contre WASM en CI dès l'étape 1, avant qu'un serveur simule quoi que ce soit ; le serveur est l'autorité de désync, donc un client qui diverge se resynchronise depuis lui |
| Phase 6 : le serveur devient un gouffre (mémoire, disque, coût d'hébergement) | Mesurer par carte sur le VPS avant de fixer la subdivision ; les cases sauvages restent abstraites (étape 2), seules les colonies sont simulées ; snapshots par carte débouncés comme la persistance actuelle |
| Phase 6 : la colonie meurt pendant que son joueur dort | Règle tranchée le 2026-09-10 : l'absence coûte, elle ne tue pas — enceinte comme bouclier, veille (repli automatique derrière les murs quand un raid est annoncé sans le propriétaire), prévenance longue, factions alliées ; à mesurer en campagne avec un joueur absent avant l'étape 1 |

## 8. Journal des décisions

- 2026-12-29 — **Une étiquette de rencontre ne disparaît plus tant qu'elle a une place.**
  Téléphone couché, page des retrouvailles ouverte, onze cibles sur 138 restaient sans
  étiquette sur la carte libre. Trois causes : au repos, seules les places avec 8 px de
  marge étaient cherchées ; la première étiquette laissait à l'autre un passage droit, alors
  que contre la page son trait part de côté ; et deux étiquettes qui tenaient tout juste se
  chassaient à l'image suivante, l'une se rapprochant de son colon. La recherche suit
  maintenant le vrai trait, essaie toutes les places quand il en manque une, et garde
  ensemble celles qui conviennent encore. Rejouées hors navigateur depuis dix états de
  départ chacune, les 99 vues relevées ne perdent plus aucune étiquette qui tient, et la
  marche garde quatre sauts. Compromis : pendant un glissement, une étiquette peut encore
  manquer jusqu'à une demi-seconde, et un nom de la carte cède plus souvent sa place.

- 2026-12-29 — **Une étiquette de rencontre est entière ou absente, et ne saute plus en
  marche.** À deux joueurs, à 390 px, Zoe était 30 px sous l'écran et son étiquette sous
  la barre des commandes. À 844 px, pendant que Victor la rejoignait, les étiquettes
  sautaient treize fois. Une même cause : une étiquette sans place, ou dont le colon
  sortait de l'écran, reprenait sa place habituelle sans regarder l'interface, et la
  disposition était choisie par ordre de préférence, sans compter le déplacement. Toutes
  les dispositions sont maintenant comparées par leur distance, l'absence coûtant le plus,
  et celle de l'image d'avant glisse tant qu'elle tient. Un saut va vers une place qui a de
  la marge. Rejouée hors navigateur sur les positions relevées, la même marche donne quatre
  sauts au lieu de dix, sans étiquette coupée ni visage couvert. Compromis : sans place
  entière à moins de 80 px de son point, l'étiquette disparaît, et peut attendre 0,6 s
  avant de revenir. Le téléphone couché avec une page ouverte est le cas le plus serré.

- 2026-12-29 — **Aux retrouvailles, chaque étiquette mène à son colon et ne couvre
  plus un nom.** Les étiquettes « ✦ Victor » et « ✦ Zoe » ignoraient les noms de la
  carte, et en cachaient un ou son trait à 390 px comme au bureau. Les noms les
  évitent maintenant, calculées dans la même image, et s'effacent sans place :
  l'étiquette dit déjà le prénom. Empilées, la pointe de l'une tombait sur
  l'autre. Elles se placent côte à côte ou en laissant ce passage libre, et un
  trait relie à son colon celle qui s'est écartée. Elles suivent le colon dessiné,
  et non sa case, qui avait jusqu'à une case d'écart en marche. Écarté : déplacer
  la caméra, ou retirer les noms de la carte pendant toute la rencontre.
- 2026-12-29 — **Les repères des rencontres évitent l'interface.** Au bout de
  « Après le combat », Zoe et Victor sont côte à côte juste au-dessus de la barre
  du bas : le nom de Zoe, posé sous son point pour ne pas toucher celui de
  Victor, passait derrière cette barre, à 390 px comme à 1440 px. Un repère
  évite maintenant ce que les noms de la carte évitent déjà, et les bords de
  l'écran. Dessous reste la première place de la plus basse de deux étiquettes
  qui se touchent ; si elle est prise, les deux s'empilent au-dessus, dans
  l'ordre de leurs points et sans couvrir un personnage. Une étiquette seule
  glisse, s'éloigne ou change de côté de la même façon, dans la limite de 80 px.
  Écarté : déplacer la vue, qui appartient au joueur ; ou toujours empiler, un
  des deux noms serait alors loin de son point même en pleine carte.
- 2026-12-29 — **Portraits, messages et repères ne se couvrent plus.** Trois
  défauts anciens. Au bureau, dès une dizaine de colons, les portraits défilent :
  leur barre de défilement coupait des noms sur la carte, car seules les cartes
  étaient évitées. Elle compte maintenant en entier. Les messages couvraient les
  derniers portraits : ils commencent 120 px plus bas, sous cette barre, quelle
  que soit la colonie. Écarté : ne les descendre que si les portraits les
  atteignent, leur place changerait avec un colon de plus ; ou réserver leur
  largeur, les portraits défileraient plus tôt. Téléphone couché, « Horizon
  dégagé » couvrait « Près du camp » : si deux étiquettes se touchent, la plus
  basse passe sous son point, pointe vers le haut. Cela vaut aussi pour les
  retrouvailles, dont le duo finit côte à côte. Écarté : les écarter de côté, il
  faut 28 px entre les deux points pour que chaque pointe reste sous la sienne.
- 2026-12-28 — **Le repère des étoiles n'élargit plus la page.** À l'ouverture
  de « La nuit des étoiles filantes », sur un écran de 390 px en affichage
  mobile, la page passait à 421 px puis à 617 px : vitesses, menu, « Replier »
  et barre du bas étaient coupés ou hors de l'écran jusqu'au choix d'un lieu. Le
  repère, en `position: absolute`, suit un point de la carte souvent hors de la
  vue. Il agrandissait la page, le navigateur élargissait la fenêtre, la carte
  aussi, et le repère partait plus loin. Il est maintenant `fixed`, comme la
  carte : même place, même appui, sans effet sur la largeur. La piste de la
  pierre et les retrouvailles, qui ont le même repère, en profitent. Écarté :
  retenir le repère au bord de l'écran, il montrerait un lieu qui n'y est pas ;
  le cacher, alors qu'il revient dès qu'on glisse la carte.
- 2026-12-28 — **Chaque nom se lit sur son porteur.** Après « Charger », les
  traits de Louis et de Lisa se croisaient et leurs noms se lisaient inversés.
  Pendant une leçon à 390 px, le nom de Marie couvrait deux têtes. Deux causes :
  le placement ne regardait que les cartouches, jamais les traits, et les
  colons d'une rencontre avaient le droit de couvrir un visage. Les mesures
  précédentes comptaient les têtes sous un cartouche, sans les traits, et leur
  essai de la leçon attendait seulement que le nom soit là. Le croisement est
  ancien : il suffisait d'un colon au milieu exact de l'écran, ou d'une place
  héritée d'une autre partie. Désormais un trait ne coupe ni un autre trait, ni
  un cartouche, ni la tête d'un colon, même à une place déjà tenue. Une
  rencontre garde la priorité, plus le droit de couvrir ; seul le pillard
  observé le garde, faute de portrait. Un nom resté sans place essaie chacune
  avant les autres, au plus toutes les 0,6 s, et ne l'obtient que si plus de
  noms tiennent. Mesuré sur douze graines, à 390 et 1440 px, de trois à trente
  colons : plus aucun croisement (environ un nom sur deux à 390 px avec trois
  colons), aucune tête cachée, 37 allers-retours contre 55, et 5 % de noms en
  moins, surtout dans les foules serrées.
- 2026-12-28 — **Un nom ne cache plus la tête d'un colon.** À 390 px, le nom
  d'un colon en couvrait un ou deux autres dès l'ouverture, tant que personne
  ne bougeait. La décision du 26 décembre écartait d'éviter tous les corps, de
  peur de perdre des noms dans une foule. Mesuré : douze colons espacés à 390 px
  gardent 71 % de leurs noms au lieu de 94, et 99 % au bureau ; douze serrés, 41 %
  au lieu de 72, mais quatre têtes sur cinq y étaient cachées. Le portrait donne
  le nom, rien ne remplace le visage. Écarté : choisir la place à neuf à chaque
  image, les noms sautaient en marche ; deux places de plus sur la tête et sous
  les pieds, pour 3 à 6 % de noms.
- 2026-12-26 — **« Charger » montre la colonie.** La vue restait aux
  coordonnées de la partie d'avant : sur une autre carte, le joueur ne voyait
  que de l'eau en plein raid. Une partie chargée se cadre comme une partie
  reprise sans vue. Sur la même carte, une vue qui montre déjà des colons ne
  bouge pas. Écarté : enregistrer la vue dans la sauvegarde, qui changerait de
  format sans aider les parties déjà sauvegardées.
- 2026-12-26 — **Une partie chargée ne montre plus les personnages de la
  précédente.** Le rendu gardait une vue par numéro, et deux parties donnent
  les mêmes numéros à des êtres différents : un pillard était dessiné en cerf,
  sans nom. La vue est refaite quand son illustration ne convient plus. Écarté :
  tout vider au chargement, une nouvelle partie reçue du serveur après une
  coupure ne passe pas par là.
- 2026-12-26 — **Le nom d'un voisin ne cache plus le pillard observé, et une
  fiche ne conseille au doigt que ce qui s'y fait.** Les noms évitaient
  l'interface et les autres noms, pas les personnages : à 390 px, celui d'un
  pillard resté sous « Premiers pas » recouvrait le pillard cadré. Écarté :
  effacer tout nom dont le porteur est sous l'interface, un voisin visible
  aurait encore pu gêner ; éviter tous les corps, trop de noms perdus dans une
  foule. Au doigt, les fiches citaient la touche H et le clic droit. Déplacer
  et attaquer sur ordre demandent toujours une souris.
- 2026-12-26 — **Une place prêtée par un message n'est pas libre au départ non
  plus.** À 540 × 501, une dispute annoncée pendant l'ouverture cachait les
  ressources à côté de la fiche : la vue y portait les colons, puis les
  ressources revenaient dessus. Le cadrage de départ compte maintenant
  l'interface d'après le message, comme « Observer » le raid. Écarté : ignorer
  toute lecture pendant un message, un cadrage utile aurait attendu sa fin.
- 2026-12-26 — **La vue ne se place qu'une fois sous une fiche.** À l'ouverture
  d'une partie, un appui faisait partir la vue puis la ramenait. Deux causes : la
  fiche s'affichait d'abord sans « Lieu de rassemblement », dont la réponse
  attendait la passe suivante du HUD, et la place retenue pouvait frôler un
  message que la lecture suivante jugeait gênant. La fiche dit maintenant si des
  lectures lui manquent, se complète dès qu'elles ont répondu, et un message ne
  compte qu'au premier cadrage. Écarté : attendre deux mesures identiques ou un
  délai, que la hauteur provisoire peut dépasser ; cacher la fiche jusqu'aux
  réponses, elle aurait clignoté à chaque nouvelle case.
- 2026-12-26 — **Un appui n'est pas un déplacement, et une partie reprise rend
  sa vue.** Le cadrage de départ s'arrêtait au premier doigt posé : un appui
  entre la première image et le cadrage laissait les colons sous « Premiers
  pas », ou sous la fiche qu'il ouvrait. Il ne s'arrête plus que si la vue est
  déplacée. Écarté : ne protéger que cet intervalle, la fiche aurait encore
  couvert les colons. La copie de secours garde la vue du joueur, dans
  l'enveloppe locale et non dans le snapshot. Sans elle, la caméra visait le
  milieu de colons dispersés, donc souvent personne. Écarté : la vue dans les
  sauvegardes du joueur, que rien ne réclame.
- 2026-12-26 — **Un appui fini n'est plus un geste en cours, et un délai ne
  couvre plus une alerte.** Tout appui pendant le chargement supprimait le
  cadrage de départ : un joueur pressé retrouvait ses colons sous « Premiers
  pas ». Seul un doigt encore posé à la première image le retient. Avec un raid,
  la faim et un choix pressé, l'étiquette tenue au bord couvrait la faim. Sur un
  écran debout d'au moins 600 px de haut, les alertes en trop ont maintenant
  leur ligne. Plus bas, elles suivent le choix. Cela remplace le refus d'une
  ligne à part noté ci-dessous : elle ne sert qu'à partir de deux alertes.
- 2026-12-26 — **Un délai qui court reste lisible, et un doigt déjà posé garde
  sa vue.** Sur petit écran, l'alerte de faim suffisait à couper l'étiquette
  d'un choix rangé avant son délai. La plus pressée reste maintenant au bord de
  la rangée, à largeur fixe, et les alertes devant elle passent à la ligne.
  Écarté : une ligne à part, qui prendrait 50 px de carte, et la placer avant la
  faim. Un geste commencé pendant le chargement empêche aussi le cadrage de
  départ.
- 2026-12-26 — **Une partie neuve montre ses colons, un choix rangé garde son
  délai.** Sur téléphone debout, la caméra visait le centre de l'écran, sous
  « Premiers pas ». Elle place maintenant le groupe dans la carte libre, une
  fois l'interface en place, et s'arrête au premier geste. Écarté : raccourcir
  « Premiers pas », qui couperait ses boutons. Une rencontre passée derrière une
  autre affiche son délai dans son étiquette. Écarté : ouvrir d'office la plus
  pressée, qui fermerait une page en cours de lecture.
- 2026-12-26 — **Une page ouverte ne passe plus sur l'urgence, à aucune
  hauteur.** Dès 501 px de haut, elle gardait 160 px à sa place habituelle et
  couvrait l'urgence dès qu'un chantier à risque s'y ajoutait. Le HUD calcule
  maintenant si la page tient au-dessus de la pile du bas. Sinon l'urgence,
  l'annonce et les chantiers passent au-dessus d'elle, comme sous 501 px.
  Écarté : un seuil de hauteur de plus, que trois lignes d'urgence ou un choix
  annoncé auraient encore dépassé ; mesurer la page, que son déplacement change.
  Déplier un chantier relance ce calcul avant l'image. Écarté : le remettre à
  l'image suivante, qui aurait montré l'urgence couverte un instant.
  Repas manqué, gelée et balise s'effacent aussi sous la fiche d'un colon, comme
  les autres rencontres, sur petit écran seulement. Écarté : remonter l'urgence
  au-dessus d'elles, la page aurait encore couvert les boutons de secours.
- 2026-12-25 — **La place du raid ne dépend plus d'une mesure.** Le rappel du
  raid dans un titre raccourcissait le panneau de 4 px : il ne touchait plus la
  rangée, qui revenait, ôtait le rappel, et tout recommençait dix fois par
  seconde. La fenêtre et le panneau ouvert décident désormais seuls, et le raid
  n'est écrit qu'à un endroit. Écarté : une marge ou un délai, qui déplacent la
  boucle au lieu de la supprimer. Une fiche fermée quitte aussitôt l'écran :
  le pillard observé était cadré comme si elle y était encore. Observer depuis
  un panneau ferme aussi la fiche dessous, que la croix, elle, rend. À 540 × 320, un
  panneau ouvert prend la place de l'en-tête quand une urgence est au-dessus.
  Sans panneau, l'en-tête y tient alors sur une ligne : il couvrait l'urgence.
  Une page de rencontre s'y arrête au-dessus des commandes, et repliée, elle
  attend dans la rangée : sa languette n'avait plus de place à elle.
  À 390 × 380, les messages d'un raid montaient sur la pause : ils cèdent
  devant l'en-tête sur tout petit écran, l'étiquette du raid et le Journal restent.
  Une page ouverte cachait cette étiquette, et la pause avec une urgence et un
  chantier : l'en-tête reste au-dessus d'elle et porte le raid, le jour attend.
- 2026-12-25 — **Le raid reste écrit sous toute fiche et tout panneau, et un
  appui n'agit que là où il a été posé.** Debout, une fiche cachait la rangée
  et rien ne disait plus le raid, à plusieurs sans pause automatique : son
  rappel suit la croix de chaque titre. Un doigt posé sur la carte ne déplie
  plus le chantier venu dessous. Un second doigt ne choisit ni ne trace, même
  si le premier est sur l'interface : le navigateur le sait, notre compte des
  doigts ne le voyait pas, il disparaît. Tout bouton pressé à la souris ou au
  doigt rend Espace à la pause, sauf dans l'album, qui retient les raccourcis.
  Un message est entier ou absent, le Journal garde tout. Écarté : raccourcir
  les messages par des points de suspension, qui cachent la fin du texte.
  Observer le raid suit le même cadrage sur grand écran.
- 2026-12-25 — **Petit écran, le pillard observé n'est plus cadré sous
  l'interface.** Depuis le titre d'un panneau, la place libre était mesurée
  avant le retour de la page. Sans page, ou téléphone couché, rien n'était
  mesuré et le centre de l'écran pouvait être sous « Premiers pas » ou sous
  l'urgence. Elle l'est maintenant deux images après l'appui, sur toute
  l'interface. Écarté : changer `clearBand`, qui cadre aussi les rencontres.
  Panneau ouvert, la place des portraits masqués par un message n'est plus
  prise pour libre. Écarté : recadrer à la fin du message, un saut tardif.
  Téléphone couché et bas, aucune place ne va pendant et après le message : le
  point le plus dégagé était une lisière de 8 px, au bord de l'écran. Le
  pillard va alors là où il sera entier une fois le message parti et, parmi
  ces points, là où il se voit le plus pendant. La place se juge sur le
  personnage dessiné, pas sur une marge fixe qui en refusait de suffisantes.
  Au doigt, un appui sur ce pillard partait à l'alerte 9 px dessous :
  Chromium donne l'appui au bouton le plus proche. L'événement garde son
  point réel : s'il est sur un personnage, l'appui lui revient. Écarté :
  éloigner le pillard des alertes, qui le recachait pendant le message.
- 2026-12-25 — **« Travail » au clavier montre chaque case entière, et le raid
  reste annoncé debout.** La marge fixe de la colonne des noms laissait
  jusqu'à 7 px visibles sur 50 à 375 px : le navigateur ne défile pas pour une
  case en partie visible. La case est amenée entière, la colonne des noms
  mesurée, au clavier seulement. Le raid passe dans le titre de Travail, Troc
  et Réserves dès que la rangée est cachée. Un second appui sur un portrait
  replié ne vide plus la sélection pendant 1,2 s. Écarté : retarder le repli,
  qui aurait fait monter la fiche sous l'appui.
- 2026-12-24 — **Le retour d'un ordre ne fait plus monter une fiche, et le
  raid reste lisible sous Travail couché.** La place du retour est comptée
  dès l'ouverture : entre 667 et 708 px de haut environ, avec un chantier et
  une urgence, les portraits se replient alors, et non à l'ordre. Écarté :
  garder les portraits et réduire la fiche, qui tombait sous 100 px.
  Téléphone couché, le raid passe dans le titre de Travail et de Troc, sans
  hauteur prise aux commandes ; une ligne de plus en aurait ôté le tiers à
  568 × 320. Un chantier ouvert au-dessus d'une fiche montre un bouton
  entier : agrandir la zone avait été écarté, mais elle ne grandit que vers
  le bas, à l'ouverture, sous la ligne touchée. La boussole sous une fiche
  couchée reste : c'est un dessin, sans action ni focus.
- 2026-12-24 — **Un chantier à risque ne prend que sa hauteur, et passe avant
  la minicarte.** Écran debout, sa ligne s'étirait jusqu'à son plafond au-dessus
  d'une fiche et l'écrasait. À côté d'une page, il pouvait passer sous la
  minicarte, qui s'efface alors. Écarté : le raccourcir jusqu'à elle, car sur une
  carte de 128 cases il ne resterait que 76 px à 761 × 501. Téléphone couché,
  Travail et Troc cachent portraits et ressources au lieu de les couper, et le
  bouton quitté au clavier reprend le focus à la fermeture.
- 2026-12-24 — **Une étiquette du bas est entière ou absente.** Sur petit
  écran, un panneau couvrait la rangée du bas, encore atteinte au clavier.
  Il la cache maintenant dès qu'il la touche ; le fermer la rend, et le
  carnet d'entraide revient avec sa saisie. Entre 761 et 839 px, « Feu de
  prairie » passe sous les chantiers au lieu de les suivre derrière le
  carnet. La carte d'un chantier est resserrée de 6 px pour montrer ensemble
  le nom, « Voir la dernière issue » et la raison de l'attente. Écarté :
  une rangée arrêtée au bord du carnet, deux lignes de plus prises aux chantiers.
- 2026-12-24 — **Un panneau large passe avant la hauteur des chantiers.** Sur
  une fenêtre basse, la place gardée pour le retour d'un ordre était prise à
  « Travail », où il ne restait qu'une commande sur 22. La zone des chantiers
  occupe maintenant cette place et la rend quand le retour arrive. Le nom du
  colon et la raison de l'attente restent visibles quand elle défile. Le
  retour ne fait plus monter une page. Carnet d'entraide, feu de prairie et
  pages de gauche s'effacent l'un pour l'autre au lieu de se couvrir. Écarté :
  faire défiler la carte jusqu'au nom après l'ordre, ce qui cachait la raison.
- 2026-12-24 — **Les chantiers à risque ont leur zone sur grand écran.** Une
  page ouverte sur une fenêtre basse couvrait leur titre, et un second
  chantier poussait le premier sous l'en-tête. Page ouverte, la zone passe
  à sa droite et les deux gardent la même hauteur. Sinon elle défile dans la
  rangée, bornée par ce qui est au-dessus. La place du retour d'un ordre est
  comptée d'avance. Écarté : borner seulement la zone sous la page, où il
  ne restait que 72 px à 761 × 501.
- 2026-12-24 — **Un chantier à risque garde sa place, portraits compris.** Sur
  une fenêtre de 501 à 580 px de haut, portraits et ressources couvraient le
  titre et « Voir la dernière issue ». Ils se cachent quand la rangée les
  atteint et reviennent dès qu'elle redescend. La raison d'une attente se
  pose maintenant sur les boutons cachés : la carte ne rétrécit plus et
  l'urgence ne bouge plus. Au clavier, le focus passe à la raison puis
  revient au bouton. Écarté : faire défiler la rangée, dont le bas porte
  l'urgence.
- 2026-12-24 — **La raison d'une attente se lit à la place du bouton.** Dans
  la zone de 52 px d'un chantier, « Déjà demandé » était hors de vue et le
  reçu couvrait les commandes sans fiche ouverte. La raison remplace
  maintenant les deux boutons là où le joueur vient d'appuyer, tant que
  l'ordre attend, et le reçu passe dans la rangée du bas. À deux, un autre
  chantier retenu par une réponse attendue le dit aussi. Écarté : agrandir
  la zone, qui pousserait l'urgence ou la fiche sous le doigt.
- 2026-12-24 — **Un chantier n'attend qu'un ordre à la fois.** En pause,
  « Finir depuis » restait actif après son envoi et partait deux fois. Le
  moteur ne garde que le premier ordre d'un plan, même suivi d'une
  annulation : le client bloque donc les deux boutons de ce chantier et
  dit « Déjà demandé ». Le verrou tombe quand un pas de jeu montre que le
  risque reste, jamais avec le reçu. Écarté : un délai, que la pause rend
  faux. Le reçu quitte aussi la zone basse du chantier, dont il couvrait
  les boutons, pour la place des portraits.
- 2026-12-24 — **« Premiers pas » et la fiche cèdent à ce qui répond au
  joueur.** À 761 × 501, l'avis déplié faisait monter la rangée sous le
  guide, qui couvrait l'urgence et le dernier ordre refusé. Le guide se
  réduit maintenant à une ligne selon la hauteur libre, au besoin à la
  place des ressources, et revient avec la place. Écran debout, la fiche
  cachait le retour d'un ordre de chantier et le chantier lui-même. Ils
  passent au-dessus d'elle, sous l'urgence, et défilent chez eux. Écarté :
  garder le guide entier en le faisant passer sous la rangée, il
  deviendrait illisible sans le dire.
- 2026-12-24 — **Plusieurs refus partagent la place d'un seul avis.** Trois
  ordres refusés en dix secondes couvraient tous les boutons de la fiche à
  568 × 320. Dans une fiche basse, seul le dernier reste écrit, avec le
  nombre des autres, à lire sous « Détails ». Déplié, l'avis défile et
  laisse un bouton de secours. Chacun garde ses dix secondes. Écarté :
  effacer le plus ancien, qui redeviendrait muet. L'horloge des avis note
  aussi l'instant de chaque pause : elle ignorait jusqu'à une seconde de
  jeu par pause.
- 2026-12-24 — **Un avis se compte en temps réel.** « Ordre non confirmé »
  calculait ses dix secondes en ticks à la vitesse du moment. Ralentir
  l'effaçait aussitôt, accélérer rappelait un vieux refus. Chaque avis a
  maintenant son compteur de temps réel hors pause, lancé à sa première
  apparition et jamais relancé. Un ordre donné ensuite depuis la même page
  ne l'efface plus, sauf s'il vise les mêmes colons. Écarté : retenir la
  vitesse de l'envoi, car l'avis d'un refus à ×10 suivi d'un retour à ×1
  durerait plus d'une minute. Le délai du moteur ne change pas.
- 2026-12-24 — **Un avis se mesure à la place qu'il prend.** À 568 × 320
  « Ordre non confirmé » couvrait toute la fiche, à 761 × 501 sa première
  ligne passait sous le titre. Il mesure maintenant la place libre et se
  resserre par paliers pour laisser un bouton, sans jamais cacher quel
  ordre est refusé. Sur grand écran, il rejoint la rangée si la fiche est
  trop basse. Écarté : un seuil de hauteur de fenêtre, car l'urgence et la
  rangée changent aussi la fiche. Le retour d'un ordre de chantier reste en
  haut de sa ligne défilée, en pause comme en marche.
- 2026-12-24 — **Un refus se voit sans défiler, une dernière issue nomme son
  colon.** « Ordre non confirmé » était bien écrit, mais en haut d'une
  fiche déjà défilée jusqu'au bouton : le joueur refusé ne lisait que le
  secours obtenu par l'autre. L'avis se colle au bas de la fiche et ne
  décale rien. Il sépare l'ordre du joueur du secours que le moteur donne
  au blessé, par identité. Sur petit écran, la carte « risque de rester
  enfermé » quitte la rangée qui défile pour une ligne à elle, repliée sur
  son titre. Écarté : faire défiler la fiche vers l'avis, qui ferait
  perdre sa position. Moteur, protocole et sauvegardes inchangés.
- 2026-12-24 — **La preuve d'un ordre de secours suit le colon, plus son
  prénom.** À deux joueurs et avec deux « Marie », l'ordre refusé restait
  muet : la ligne « Marie → Maxime · ordre reçu » venait de l'autre joueur.
  Aucun texte ne prouve plus rien. Le client joue le pas sur deux copies,
  sans puis avec l'ordre, à son rang exact : un ordre refusé laisse la même
  empreinte. C'est le moteur qui juge, sans le modifier ni étendre le
  protocole. Coût : deux copies de la partie par ordre de secours du joueur.
  Si l'autre joueur obtient le même secours, la fiche dit qu'il est en cours
  sans l'attribuer. Les homonymes portent leur numéro partout où leur nom
  s'affiche, un prénom unique ne change pas. Remplace la preuve par le
  Journal de l'entrée suivante. Moteur, protocole et sauvegardes inchangés.
- 2026-12-24 — **Une annulation refusée ne se tait plus, et l'urgence passe
  devant les repères.** Dans une même pause, envoyer un secouriste à un
  blessé puis annuler l'ordre d'un autre promettait « s'applique à la
  reprise », alors que le premier ordre périmait l'annulation. Elle attend
  maintenant qu'il soit appliqué ; annuler puis envoyer passe toujours. Le
  refus se lit à l'absence de la ligne que le moteur écrit au Journal, et non
  plus au numéro de secours, qu'un autre joueur peut changer. Rien n'est
  renvoyé. Le repère « ✦ » d'une rencontre couvrait les étiquettes et prenait
  leur appui : il passe sous l'interface plutôt que de disparaître à son
  approche, et reste entier ailleurs. Moteur, protocole et sauvegardes
  inchangés.
- 2026-12-24 — **Les fiches de secours se lisent sans faute ni contradiction.**
  « L'ordre de Antoine » : les phrases de secours ne placent plus de prénom
  après « de », plutôt que d'ajouter une règle d'élision au client. En pause,
  un soutien retenu n'annonce plus en même temps une confirmation en attente,
  et une coupure l'oublie comme les autres choix. Le titre d'un panneau couvre
  la marge au-dessus de lui, où le texte défilait, et le panneau descend
  jusqu'au bas de la rangée à toutes les tailles (il manquait 6 px à
  360 × 568, 4 px entre 561 et 760 px de large). En solo, sans survivant,
  « Premiers pas » s'efface et la rangée dit « Aucun survivant » ; le Journal
  et le carnet restent accessibles. Un chargement n'est pas une fin : le compte
  n'est cru qu'après la première image lue. Moteur, protocole et sauvegardes
  inchangés.
- 2026-12-24 — **Un ordre de secours se donne une fois, et se voit.** En
  pause, « Remplacer » ne montrait rien : trois appuis envoyaient trois
  ordres, dont le moteur refusait les deux derniers. Remplacement, soutien et
  premier secours passent par la garde des pages du carnet, un seul à la fois,
  tous blessés confondus : chaque ordre appliqué change le numéro de secours
  et périme les autres. L'ordre appliqué ouvre la suite, un refus redonne la
  main après 120 ticks et le dit. Une reconnexion redonne la main partout, car un choix peut n'être
  jamais parti ; son compte reste dans l'avertissement. Celui-ci s'affiche
  aussi sur les cartes de connexion après « Réessayer », lu dans le compte
  gardé par l'onglet. L'attente devant une salle pleine est annoncée à
  45 secondes environ (40 à 48 mesurées), sans changer les trente essais.
  Moteur, protocole et sauvegardes inchangés.
- 2026-12-24 — **Une salle pleine au retour d'une coupure se quitte, et un
  choix parti se voit.** Le serveur répond `room_full` puis ferme : chaque
  réponse remettait à zéro le compte des essais, qui ne finissaient jamais,
  sans bouton pour sortir. Le client cesse au trentième refus, plus que les
  20 s au bout desquelles le serveur libère l'ancienne place, et la carte de
  connexion propose toujours de partir. Un ordre donné entre la fermeture et
  le premier essai compte comme non envoyé, et rien n'affirme plus qu'un ordre
  sans réponse était parti. En pause, le moteur garde le premier choix reçu
  alors que le survol du doigt surlignait le dernier touché : chaque page
  n'envoie plus qu'un choix, le montre et le dit en attente. Les durées et les
  pour mille des dénouements restent figés dans la partie et sont convertis à
  l'affichage : les corriger dans le moteur changerait son état haché.
- 2026-12-23 — **Un ordre sans réponse ne s'annonce plus par un message.** Au
  retour d'une coupure, « 1 ordre sans réponse » passait dans la file des
  messages : caché par un autre pendant un raid, il expirait sans trace. Il
  devient une étiquette, détaillée en tête du Journal, qui dure jusqu'à la
  preuve du traitement ou « C'est noté ». Le compte se cumule d'une coupure à
  l'autre et survit à l'abandon suivi de « Réessayer ». Il est attaché au
  serveur, à la salle et au nom, dans l'onglet : rien n'en part vers la salle
  ni vers les souvenirs. Il ne conclut pas à un échec et ne renvoie rien. Une
  salle nommée ne joint pas de reçu à ses commandes, seul l'accord du joueur
  l'y efface. Le stockage refusé suit la même règle : son message couvrait
  l'hémorragie pendant douze secondes. Sur grand écran, la consigne de
  l'outil entre dans la rangée du bas et remplace l'étiquette « Lit ».
  Protocole et sauvegardes inchangés.

- 2026-12-23 — **Un mort ne parle plus dans le carnet.** Une page ouverte
  avant le dernier décès restait affichée jusqu'à son délai, citation et
  choix compris. `story()` et `contract()` sont désormais vides sans colon
  vivant : la page expire seule et la dette de Basile court toujours. S'il
  reste du monde, un colon présent « reprend la page de » l'absent. Lecture
  seule : le journal, les souvenirs, le hash, les sauvegardes et le
  protocole ne changent pas. Un choix déjà parti au moment du dernier décès
  reste accepté par le moteur, le refuser demanderait un nouveau protocole.

- 2026-12-23 — **Un refus d'entrée se voit.** Une erreur reçue avant
  `welcome` ferme la connexion et montre la raison du serveur, avec « Retour
  au monde » pour une case : l'écran « Connexion à la salle… » n'attend plus
  sans fin. Seule une salle pleine au retour d'une coupure est réessayée, trente fois au plus depuis le 2026-12-24. Une
  case libre ne s'ouvre toujours pas par son adresse. Le rejoignant lit
  l'échelle du jour dans la carte reçue, plus dans le seul message.

- 2026-12-23 — **Le temps gelé se valide à l'échelle de la salle.** Le serveur
  le calcule à l'échelle 30, le codec le bornait encore aux 60 jours de
  l'échelle 1 (864 000 ticks) : au bout de quatre heures réelles d'absence, le
  client refusait le snapshot et la colonie ne rouvrait plus. La borne est
  désormais `maxFrozenTicks(snapshot.dayScale)`. Au-delà, la trame reste
  refusée. Aucune donnée n'était abîmée : l'état conservé ne change qu'au
  prochain snapshot de l'hôte, et le temps gelé est recalculé à chaque
  réouverture. Protocole et format de sauvegarde inchangés.

- 2026-12-23 — **Un seul feuillet ouvert sur petit écran.** À 390 px, une page
  terminée réduisait le carnet à 60 px et cachait un choix dont le délai
  courait. Une page terminée attend désormais la fin des choix ouverts, sur
  tous les écrans. Sous 760 px, un seul feuillet se déplie, les autres
  restent dans la languette du carnet ou les étiquettes du bas. « Voir »
  replie le carnet et cadre la cible avec son trajet dans la carte libre.
  Aucune règle, commande ni sauvegarde ne change.
  Sous 760 px, une rencontre en cours passe aussi devant une page terminée,
  et l’hémorragie fatale a sa ligne au-dessus des étiquettes qui défilent,
  les autres alertes en tête de rangée. Un récit sans choix attend dans une
  étiquette du bas : sa languette ne couvre plus les ressources.
  Replier rend la carte, sauf si un autre choix ouvert attend. Sous 560 px,
  les réserves tiennent sur une ligne de 44 px, nom compris, et la barre des
  colons s’efface sous un feuillet ouvert.
  Les noms des colons évitent l’étiquette verte sur tous les écrans. Les deux
  évitent aussi les feuillets, les messages et les commandes, et sous 760 px
  tout le HUD. L’étiquette n’y double plus le carnet ouvert. Les messages passent à côté de la minicarte et sous les
  feuillets. Faute de place, ils attendent cachés et restent au Journal.
  « Le foulard rouge » terminé ne se rouvre que sur demande. Un nouveau choix
  passe devant lui, son étiquette du bas reste disponible.
  Sur grand écran, le carnet affiché à côté des retrouvailles ou des étoiles
  monte sous la boussole et laisse la minicarte en place. Entre 561 et
  760 px, les feuillets commencent sous la barre des colons.
  Un téléphone couché (500 px de haut au plus) suit les mêmes règles, avec
  les feuillets et panneaux dans la colonne de droite et la carte à gauche.
  Le retour de Basile s’ouvre seul et passe devant les autres choix, qui
  gardent leur étiquette. Au doigt, un outil trace avec un doigt, deux
  doigts zooment et déplacent. Le panneau du globe se replie en bas sur la
  case choisie et son bouton.
  Une seconde touche n’active plus ce qu’un bouton refermé découvre, ni un
  second doigt le bouton touché pendant un tracé. Téléphone couché, la
  minicarte s’arrête sous la barre des colons et le globe se cadre entier à
  gauche de son panneau.
  Un nouveau feuillet attend que le doigt posé sur la carte se lève, et
  absorbe les appuis pendant 350 ms, sans les rendre à la carte. Tant qu'un
  outil de pose est actif, un nouveau choix ne s'ouvre pas : une ligne sous
  l'urgence l'annonce avec son délai et l'ouvre à la demande, Basile en tête.
  Quitter l'outil l'ouvre. Poser des lits à la suite ne répond plus à la
  place du joueur, quel que soit le rythme.
  Téléphone couché, l'urgence et l'annonce empilées à gauche remontaient sous
  les portraits. Elles passent en haut à droite et « Premiers pas » descend
  d'autant. Un feuillet ouvert garde la droite : elles restent alors à gauche.
  La rangée, la consigne de l'outil et les messages s'arrêtent sous les
  portraits.
  À 320 px de haut, des hauteurs fixes poussaient encore le délai de Basile
  sous la barre et coupaient l'ordre de remplacement du secouriste. La place
  est maintenant mesurée. L'urgence, l'annonce et la rangée passent d'abord,
  puis les portraits, la consigne et les ressources se replient dans cet
  ordre. « Premiers pas » se réduit à son titre et s'ouvre à la demande.
  Sur petit écran, l'ordre de secours se donne depuis la fiche du blessé,
  après sa conséquence, plus depuis une étiquette qui défile. Un panneau
  ouvert ne couvre plus l'urgence.
  Téléphone debout, « Premiers pas » suit les mêmes replis : son titre prend
  la place des portraits au lieu d'être écrasé à 360 × 568. Les tiroirs de
  commandes s'arrêtent sous l'en-tête, où l'urgence s'affiche tant qu'ils
  sont ouverts : le temps continue, surtout en coopération, et rien ne se
  déplace sous le doigt quand elle arrive. Aucune pause ni aucun ordre ne
  sont ajoutés.
  Sur grand écran, la rangée du bas passait sur deux lignes avec l'urgence et
  la page de gauche en couvrait le délai. Les feuillets s'arrêtent maintenant
  au-dessus de sa hauteur mesurée. Sur une fenêtre basse, les portraits puis
  les ressources cèdent leur place à la page, dont les choix restent
  atteignables. La hauteur réservée ne redescend pas pendant l'urgence, dont
  le texte change chaque seconde.
  Les panneaux suivent la même règle, urgence ou non. Le carnet de droite
  descend sous les portraits quand il couperait « Priorités » ou la boussole.
  Fenêtre de moins de 1200 px de large, les messages quittent le haut de
  l'écran pour une place libre entre les feuillets ou à droite des étiquettes.
  Un message qui déborderait sur un feuillet attend caché : l'étiquette de raid
  reste visible et le Journal garde tout.

- 2026-12-23 — **Case ouverte par son adresse.** Une salle `tile-N` reste
  accessible sans passer par le globe, mais sans identité de monde la
  réputation n’y est pas enregistrée. Le message le dit en clair et « Retour
  au monde » y est proposé : il ouvre le globe sous le même nom, puis la case
  se rouvre par les règles ordinaires.

- 2026-12-23 — **Copie de secours du solo.** Recharger ou revenir en
  arrière perdait la partie sans avertissement. Le navigateur demande
  confirmation, et le client écrit toutes les 30 s et au passage en
  arrière-plan une copie sous une clé séparée, proposée à l’accueil. La
  sauvegarde du joueur n’est jamais remplacée, l’historique du navigateur
  jamais détourné. Safari iOS et d’autres mobiles n’affichent pas toujours
  la demande : la copie couvre ce cas. Une seule copie par navigateur.
  Stockage plein : la copie cède sa place à une sauvegarde demandée, et la
  retrouve si cela ne suffit pas. Le message dit alors quoi faire, sans
  promettre que la sauvegarde passera.

- 2026-12-23 — **Décaler le départ vers l’ombre.** En désert, le premier
  arrivé peut patienter dans une pièce plus chaude que dehors. Sur la case
  de départ plus fraîche, attendre l’écart estimé réduit cette exposition
  sans rendre de temps de travail. Choix facultatif, mêmes urgences,
  besoins et refus. Protocole 53, activité 50, marche inchangée.
  [Calendrier et mesures par colon](benchmarks/recits/ombre/calendrier.md).

- 2026-12-23 — **Une place à l’ombre.** Au-dessus de 32 °C dans le désert,
  une pièce sans foyer offre deux places voisines. Le repos commun change
  seulement le ressenti du duo. La marche et l’attente dans la pièce chaude
  peuvent coûter davantage que le répit. Le tirage suit les priorités du
  carnet et utilise une copie du flux. Protocole 52.
  [Comparaisons et captures](benchmarks/recits/ombre/README.md).
  Sur 32 déserts du globe, une seule proposition à K1 et aucune à K30 dans
  les fenêtres étudiées. Le carnet annonce l’attente au chaud, le ressenti
  et les refus ou besoins prévisibles. Le départ décalé reste un essai
  de mesure. [Trajectoires et témoins](benchmarks/recits/ombre/trajectoires.md).

- 2026-12-23 — **Reprendre le seuil.** En forêt 6 à K30, 10 800 ticks
  de minage dépassent les 4 200 ticks de réponse. Report volontaire
  de cinq minutes à ×1, indépendant du carnet et sans réservation.
  Le joueur confirme la pose. Le constructeur et les piles libres sont
  vérifiés à nouveau. Protocole 51. [Rejeux](benchmarks/recits/reprise-seuil/README.md).

- 2026-12-23 — **Préparer le dallage.** Sept seuils sans pierre en
  réserve, dont deux avec une pile au sol. Le carnet repère une source
  accessible et propose un outil. Le clic sur la carte reste indispensable.
  Le stockage sur place occupe une case, le minage prend le temps normal
  et ces ordres survivent à la fermeture de la page. Aucun changement de
  la pose ni de son paiement. [Traces](benchmarks/recits/pierre-seuil/README.md).

- 2026-12-23 — **Les pieds au sec.** À l’éclaircie, conserver un seuil
  extérieur nu pendant un jour. L’essai sur la réserve elle-même donnait
  zéro ouverture en 72 parties. Le directeur tire cette page après ses
  priorités, avec les mêmes exclusions et le même bonus de découverte.
  Un constructeur rejoint la case. Au terme du travail, le débit et la
  pose forment une seule opération. Le dallage résiste au feu, le plancher
  coûte moins de temps. [Campagnes et rejeux](benchmarks/recits/seuil/README.md).

- 2026-12-23 — **Retour perdu après application.** Les essais à deux
  montrent que la seule reconnexion perd aussi les refus. La salle
  fournit sur clé privée une tranche bornée de son historique existant.
  Le Worker confronte une simulation isolée à la sauvegarde reçue, sans
  réémission ni journal durable. Au-delà de dix secondes ou après
  redémarrage sans preuve, l’incertitude demeure.
  [Mesures](benchmarks/recits/penurie/acces/sortie/passage/poste/rythme/duo/reprise/README.md).

- 2026-12-23 — **Dernière issue en coopération.** Une seule demande
  de chantier à la fois par interface. Le reçu existant, le joueur et les
  octets identifient la commande. Rust observe son résultat au rang exact
  dans le pas commun, sans rien écrire dans la sauvegarde. Une coupure,
  une restauration ou dix secondes sans preuve rendent le résultat incertain,
  sans rejeu. L’affectation du poste ne garantit pas la fin du chantier.
  [Essais à deux](benchmarks/recits/penurie/acces/sortie/passage/poste/rythme/duo/README.md).

- 2026-12-23 — **Du temps pour la dernière issue.** En solo, l’option
  de retour à ×1 couvre aussi le premier risque de chaque plan encore
  actif, y compris au chargement, avant le premier pas. Une reprise ou
  un changement de colon ne réarme pas le même plan. La pause reste
  manuelle. Le Worker distingue le plan déjà retiré à réception d’un
  ordre en file, sans garantir la pose. En coopération, aucune action
  sur l’horloge et aucune confirmation locale d’exécution.
  [Essais Chromium](benchmarks/recits/penurie/acces/sortie/passage/poste/rythme/README.md).

- 2026-12-23 — **Finir du côté libre.** L’alerte propose un poste cardinal
  sur la plus grande zone prouvée. Le joueur seul déclenche le détour.
  Le plan conserve son travail et son titulaire. Le moteur revalide le
  trajet, le poste et la séparation avant la pose. L’annulation de cette
  alerte vérifie elle aussi l’identité. [Mesures](benchmarks/recits/penurie/acces/sortie/passage/poste/README.md).

- 2026-12-23 — **Dernière issue.** Dans le désert 28, le constructeur
  ferme sa propre sortie avec l’établi. Au montage, le sim examine les
  zones qui seraient séparées à la pose, avec le poste prévu du constructeur
  et la position actuelle des autres colons. Le joueur peut centrer la carte
  ou annuler le chantier. Aucun changement de circulation, de snapshot ou
  de protocole. [Mesures et limites](benchmarks/recits/penurie/acces/sortie/passage/README.md).

- 2026-12-23 — **Sortie vers les vivres.** Les 19 observations concernent
  un seul colon isolé. Le repère pouvait viser l’établi. Une exploration
  depuis les parts partageables vérifie désormais qu’un seul percement
  relie les deux zones. Le confinement suspend la projection. Le joueur
  garde la décision et suit le minage existant. Aucun changement de priorité,
  de sauvegarde ou de protocole. [Rejeu](benchmarks/recits/penurie/acces/sortie/README.md).

- 2026-12-23 — **Accès aux vivres.** Le diagnostic par colon calcule à la
  demande la composante accessible avec le marcheur du travail. Le test
  borné du retrait reste distinct. La réservation ne laisse disponible que
  le surplus déjà partageable. La limite du trajet peut être désignée par
  le joueur pour minage ordinaire. Aucun nouvel ordre ni changement du
  directeur. [Campagnes et rejeu](benchmarks/recits/penurie/acces/README.md).

- 2026-12-23 — **La cache sous la dalle.** Un seul rocher accessible,
  moins de six vivres libres. Le choix mobilise un colon et consomme le
  bloc uniquement au bout du travail. Le premier essai sur arbre n’est
  jamais sorti en 72 parties. Le tirage supplémentaire sur une copie
  du générateur laisse les pages ordinaires inchangées hors rencontre.
  Protocole 48, refus explicite sur cette page, activité 48.
  [Campagnes et rejeux](benchmarks/recits/penurie/README.md).

- 2026-12-23 — **Variété du carnet.** Poids locaux multipliés par cinq
  pour les pages encore inédites, après exclusions et priorités.
  Les doublons tirés passent de 83 à 26 en 64 parties rapides.
  Le gain persiste à nombre de pages égal. Trois décès de plus en désert,
  deux de moins en forêt. [Mesures et limites](benchmarks/recits/variete/README.md).
  Le [contrôle sur 128 autres déserts](benchmarks/recits/variete/poids/README.md)
  confirme le gain à pages égales, avec 23 décès sous chacun des trois
  réglages. La faim demeure à surveiller. Maintien du facteur cinq.
  Protocole 47, fin 0x525e à la première sortie de la fenêtre récente.

- 2026-12-23 — **Les trouvailles du camp.** Environ deux ouvertures du
  directeur par jour rapide sur les camps gérés. Les trois pages locales
  partagent donc le tirage et le repos existants. Leur conclusion arrive
  avec le dépôt, sans nouvelle sollicitation. Le témoin garde une leçon
  par geste, même si le lieu change. [Mesures](benchmarks/recits/camp/README.md).

- 2026-12-23 — **Après le combat.** Le geste qui ferme les plaies encore
  ouvertes fixe le duo, même en cas de relève. Une page par camp après
  rétablissement, sans immobiliser les colons en attente de réponse.
  Seul le temps partagé au contact rapproche le duo et donne une épingle.
  [Banc et limites](benchmarks/recits/retrouvailles.md).

- 2026-12-23 — **Rendez-vous à couvert.** Après le premier pansement,
  le titulaire blessé peut remonter le trajet du renfort sur huit cases
  au plus. Choix explicite car le renfort perd du temps de combat et
  peut rester exposé. La portée est vérifiée pendant le repli, le retour
  du danger libère le blessé et conserve le soin. Protocole 44.
  [Délais, exposition et survie](benchmarks/recits/rendez-vous.md).

- 2026-12-23 — **Soutien après compression.** Le secouriste qui saigne
  peut devenir le patient d'un second Tend. Le premier reste au chevet
  et conserve son travail. Commande 45 conditionnelle, protocole 43.
  En [forêt 4](benchmarks/recits/soutien.md), le soutien précoce garde
  Zoe debout mais expose Thomas. Aucun automatisme supplémentaire.

- 2026-12-23 — **Rendez-vous du triage.** Un trajet automatique périmé
  s'arrête au contact. À terre, après un débit, une recherche locale
  bornée peut corriger le trajet sans changer le titulaire. La poursuite
  continue d'un combattant ferait alterner les destinations. La limiter
  au contact conserve les deux reprises des ordres explicites. Une seule
  survie supplémentaire sur [100 branches](benchmarks/recits/triage.md),
  avec une exposition plus longue de Zoe après le décès évité. À distance
  égale un mur peut masquer un seul des deux chemins. Refuser de perdre
  le couvert initial face à un archer déjà à portée. Protocole 42.

- 2026-12-23 — **Temps de lecture du secours.** À ×10, les 365 ms
  du camp 2 ne permettent pas trois secondes de lecture. En solo,
  étendre le retour facultatif à ×1 au premier remplacement proposé
  pour le blessé prioritaire. Le triage continue, la coop garde son
  horloge. [Essais et analyse du décès en forêt 4](benchmarks/recits/remplacement.md).
- 2026-12-23 — **Remplacer un secouriste en marche.** Les fenêtres
  d’un tick justifient un transfert explicite sans ralentir le triage.
  Le joueur peut l’ordonner depuis l’alerte ou la fiche. Le moteur compare
  les deux délais avant tout abandon, refuse un rendez-vous périmé et
  conserve un soin commencé. Protocole 41, sauvegardes inchangées.
  [Mesures appariées et limites](benchmarks/recits/remplacement.md).
- 2026-12-23 — **Délai de compression.** Une seule alerte d’hémorragie
  ouvre la fiche existante du colon le plus urgent. Le calcul tient compte
  du prochain débit de sang et signale les trajets devenus caducs. Le
  triage conserve son classement et ses réservations. En forêt 2, les
  fenêtres libres durent un tick et un ordre interrompu peut précéder
  un soin automatique. [Mesures et limites](benchmarks/recits/compression.md).

- 2026-12-23 — **Quand partager.** Sur demande, les réserves indiquent
  si une prise crue en cours pourrait laisser un reste accessible à
  un autre colon qui a faim, ou si les portions libres suffisent à tous.
  Le joueur décide avec la commande existante. En forêt 2, le décès
  vient d’une hémorragie après combat. [Trois stratégies](benchmarks/recits/rations-choix.md).

- 2026-12-23 — **Rationnement volontaire.** Une prise individuelle ordinaire
  laisse le surplus au-delà de deux aliments crus pendant un jour si le
  joueur le demande dans les réserves. Sous 10 %, sur portion confiée ou
  sur plat, le repas reste entier. Aucun prélèvement anticipé. La troisième
  personne du désert 6 accède ainsi au repas, mais la faim peut revenir
  plus tôt et une forêt perd un survivant. [Bilan apparié](benchmarks/recits/rations.md).

- 2026-12-22 — **Le feu du premier repas.** Les ordres sur rocher ou eau
  expliquent 18 feux absents en désert. Depuis Dépouille ou Réserves,
  une lecture du moteur propose une case et suit le feu, la cuisine et
  la dernière prise. Placement et annulation ordinaires, aucune attente
  imposée. [Rejeu à commandes identiques](benchmarks/recits/feu-repas.md).

- 2026-12-22 — **Du gibier au premier repas.** Le banc de chasse oubliait
  le poste de fabrication. La fiche Dépouille propose le placement manuel
  ou le suivi du chantier, même si la prise est réservée. Sans nouveau
  signal ni ordre automatique. [48 fondations appariées et onze offres](benchmarks/recits/repas-poste.md).

- 2026-12-22 — **Passer la piste.** Les sept pertes désertiques
  viennent du plafond de marche franchi pendant une promenade ou une
  crise. Recalcul au départ, sans abandon sur un détour temporaire.
  Deux seconds témoins mangent à temps. Relais explicite et immédiat
  seulement si libres, sans nouvelle issue ni prolongation. Protocole 39.
  [Mesures et limites](benchmarks/recits/relais-piste.md).

- 2026-12-22 — **Conserver la piste.** Sur 68 veilles achevées en
  gestion continue, 44 lendemains sans témoin assez nourri et sept
  interruptions avant réponse. Le joueur peut autoriser un départ
  différé sans toucher aux priorités, au sommeil ni aux vivres.
  Le lieu et le résultat restent fixes. Protocole 38.
  [Mesure et limites](benchmarks/recits/indice.md).

- 2026-12-22 — **La pierre du matin.** À 10 h après une veille réussie,
  occasion unique pour un observateur en état de partir. Le site influe
  sur la durée et les chances de la fouille. Le choix reste facultatif
  et la découverte n’entre en jeu qu’au retour, sous forme d’un minerai
  à ranger. Protocole 37. [Mesures et parcours](benchmarks/recits/pierre.md).

- 2026-12-22 — **La nuit des étoiles filantes.** À 21 h, une occasion
  unique si le ciel, deux colons et deux sites s’y prêtent. L’invitation
  ne réserve personne. La marche et la veille sont jouées sur la carte.
  Le repos est débité par passage vu et le lien ne progresse qu’au terme
  de la veille. [Mesures et témoins](benchmarks/recits/etoiles.md).

- 2026-12-22 — **Album personnel.** Les épingles restent dans le navigateur,
  séparées du snapshot. En solo elles suivent le point de sauvegarde.
  En multi la fondation publique de la salle distingue les parties.
  [Parcours et limites](benchmarks/recits/album-local.md).

- 2026-12-22 — **Page illustrée du carnet.** Le client compose localement
  une sélection de la trame courante, sans ajouter de date aux souvenirs
  personnels. [Essais et exports](benchmarks/recits/page-illustree.md).

- 2026-12-22 — **Premier ouvrage autonome.** Après la leçon, un ordre
  ponctuel peut réserver la construction d’un plan réel sans modifier
  les priorités. Le premier ouvrage entièrement réalisé par le novice
  est mémorisé même en travail ordinaire. Le transport des matériaux
  peut être collectif. [Mesures et limites](benchmarks/recits/autonomie.md).
- 2026-12-22 — **Premier chantier à deux.** Une seule occasion sur un
  chantier approvisionné des deux premiers jours. La réservation reste
  au bâtisseur, qui poursuit sans réponse. Après accord, le trajet et la
  démonstration suspendent le travail. L’apprenti termine à son rythme
  et reçoit seul l’expérience des gestes restants. La page du carnet et
  les deux souvenirs exigent la finition effective. [Essais et témoins](benchmarks/recits/chantier.md).

- 2026-12-22 — **Ralentir pour un choix.** En solo, une option mémorisée
  et décochée par défaut ramène à ×1 au premier tick d’une nouvelle décision
  à délai. Le Worker interrompt le lot accéléré, car sur D4 sa fin peut déjà
  coûter la marge de réaction. Une seule reprise manuelle pour les choix
  simultanés. Les pages chargées sont déjà connues. Aucune commande, pause
  ou modification du temps partagé. [Essais Chromium](benchmarks/recits/rythme.md).

- 2026-12-22 — **Accord au premier panier.** Deux déserts rapides ne
  laissent qu’un tick au joueur. Les deux invitations acceptent un accord
  révocable sans réservation. La faim continue peut reporter une première
  invitation acceptée, avec un nouveau choix au retour. Un refus ou une
  annulation clôt le récit. [Mesures et captures](benchmarks/recits/accord-panier.md).

- 2026-12-22 — **Panier reporté.** Dans le désert rapide, deux fenêtres
  apparemment fermées offrent en fait un et six ticks de partage. On ne
  réinvite que si au moins un convive a faim à chaque tick de la première
  fenêtre. Une récolte ultérieure peut alors ouvrir un unique retour si
  personne n’a faim et que le partage est praticable. Les deux offres
  gardent au moins un légume ou un repas libre par colon vivant après
  le coût. Cette marge minimale ne garantit pas un repas complet.
  Au retour, l’accord peut attendre un surplus sans bloquer la cuisine.
  [Huit jours depuis la fondation](benchmarks/recits/panier-reporte.md).

- 2026-12-22 — **Premier panier.** La première récolte terminée ouvre
  une seule invitation. Deux légumes libres réservés après accord suivent
  le récoltant au rassemblement facultatif ou près du champ. Seule la
  consommation commune nourrit, rapproche et laisse deux souvenirs.
  [Campagnes, captures et limites](benchmarks/recits/premier-panier.md).

- 2026-12-22 — **Repas manqué sous le toit.** Première tentative réelle
  sans pâturage, ration utilisable ni prélèvement possible, à toute heure
  et indépendamment de la garde. Une fiche par colonie suit cette bête
  jusqu’au repas ou à la disparition. Le rangement sur place réutilise
  une zone de stockage d’une case, avec le coût durable de cette zone
  et le partage avec les autres consommateurs. Aucune priorité nouvelle.
  [Deux hivers et essais contrôlés](benchmarks/recits/repas-manque.md).

- 2026-12-22 — **Fourrage sous abri.** Sur douze colonies suivies depuis
  leur fondation, une seule fiche en v28. Des bêtes se mettent à couvert
  seules puis ont faim. On les inclut si leur besoin doit passer sous le
  seuil avant le dernier repas possible de la nuit. La garde peut recevoir
  une ration portée par un autre colon, sans pause. On conserve le pâturage
  puis le stock automatique à distance, en protégeant les réservations.
  Le bilan distingue dépôt, consommation, faim, pertes et présence sous toit.
  [Mesures et limites](benchmarks/recits/fourrage.md).

- 2026-12-22 — **La première gelée.** Une seule occasion à 18 h si la courbe
  diurne à météo constante menace des cultures déjà comestibles ou le
  pâturage de bêtes exposées et qu’un trajet est possible. Coupe précoce
  au prorata de la pousse ou appel du troupeau depuis une pièce jusqu’à
  l’aube. Aucune pénalité propre au récit. Le toit ne crée ni herbe ni
  fourrage. [Essais et limites](benchmarks/recits/gelee.md).

- 2026-12-22 — **Le relais au volet.** Sur 48 camps par échelle, six
  visites à K30 sans incident, seize à K1 dont une crise du guide. On
  conserve météo, besoins et priorités. Le deuxième gardien peut quitter
  son travail pour répondre depuis le col avant l’échéance initiale.
  Un seul essai, le même coût au signal. Protocole 27, fin 0x5254
  seulement après incident. [Comparaison](benchmarks/recits/relais.md).

- 2026-12-22 — **Le miroir de Lise.** Seul le pas où le duo réussit
  la montée peut ouvrir une traversée. La météo de cet instant et le
  chemin depuis la lisière restent dans la sauvegarde. Aucune hypothèse
  sur le ciel des anciennes parties. Le volet coûte du repos, le guide
  prend le temps de faire le détour. Le carnet garde aussi les refus,
  seuls les témoins encore là peuvent se souvenir du passage.
  [Mesures et captures](benchmarks/recits/lise.md).

- 2026-12-22 — **La lanterne du col.** Une seule occasion après
  le premier quart de jour, sous la pluie ou l’orage, si deux colons peuvent
  gagner un affleurement. La pluie annonce un risque incertain jusqu’au
  prochain tirage. Un orage naturel laisse la moitié de sa durée pour agir.
  La lecture des risques de faim et de crise ne tire aucun aléa. La toundra
  de référence conserve désormais l’offre et son expiration dans le carnet. Les deux participants gagnent chacun l’équivalent
  de deux bavardages amicaux. [Mesures et captures](benchmarks/recits/balise.md).

- 2026-12-22 — **Une part pour un proche.** Depuis Besoins, le joueur
  compare le retrait à une livraison, sans suspendre le temps. Même
  réservation, même part, une seule mission. Les jobs 37 et 38 gardent
  le rendez-vous et la pile transportée, fraîcheur comprise. L’arrivée
  déclenche le repas ordinaire et les deux souvenirs si la satiété monte.
  Le protocole 24 ajoute la commande 35. Aucun changement de fin de
  sauvegarde. Sur 765 scènes, le retrait direct reste le plus rapide en
  médiane. [Mesures et captures](benchmarks/recits/entraide.md).

- 2026-12-22 — **Relève des pompiers.** En v23 le propriétaire compare
  les marches et peut transférer un foyer réservé à un renfort disponible.
  Le progrès reste sur le foyer, sans travail pendant le trajet. Le
  pompier rentre dès la décision validée. Un changement de cible ou de
  tâche annule l’échange. Les deux marches utilisent les jobs existants.
  Les [saisons appariées](benchmarks/recits/prairie.md) justifient de
  laisser le choix au joueur, sans automatiser le rappel.

- 2026-12-22 — **Rappeler la garde.** Le décès du banc sec survient
  après le coupe-feu, sur un trajet de lutte devenu dangereux. Les
  pompiers refusent une case en feu et revérifient le pas. Le joueur
  peut rappeler la garde ou un pompier sans arrêter le monde. Le retour
  vise le point de départ praticable le plus central (trois candidats, une seule reprise), repère
  stable même si les autres colons se déplacent. L’aval connaît le
  résultat, les travaux achevés restent acquis. Voir les
  [mesures](benchmarks/recits/prairie.md).

- 2026-12-22 — **Le vent des brandons.** Deux propriétaires présents
  sur des cases voisines partagent un front et son récit. Le vent régional
  transporte les braises, puis la météo locale décide des départs de feu
  et de la propagation. Seule la bande de terre achevée en amont protège
  aussi l’aval. Le relais vérifie les sorties par rejeu natif comme pour
  Basile. Les deux salles restent indépendantes et une absence à l’impact
  épargne la carte. Voir [les mesures et les parties](benchmarks/recits/prairie.md).

- 2026-12-22 — **Reprise de Basile.** Le carnet attend le renommage du monde
  et indique une écriture en échec ou un monde en mémoire. Le règlement
  est observé pendant le rejeu Rust et conservé avec le stock. Les ordres
  récents portent un reçu borné pour retrouver les lots traités sans les
  renvoyer. Voir [les coupures et les coûts](benchmarks/recits/reprise.md).

- 2026-12-22 — **Le passage de Basile.** La caisse part dès le don. Le
  destinataire choisit seul son éclaireur si le donateur propose le passage.
  Seul le retour prouvé par le rejeu natif avant la bifurcation ouvre un
  col saisonnier plus court. Les deux itinéraires partagent leur première
  étape. En mode persistant, les ordres ordinaires pendant le trajet sont
  enregistrés avant leur diffusion. Le détour reste la route ordinaire. Voir [le protocole](protocol.md#le-passage-de-basile) et
  [les deux parties](benchmarks/recits/passage.md).

- 2026-12-22 — **Contrôle natif des dons.** Le relais rejoue les commandes
  ordonnées depuis la graine ou le dernier état de référence. Avant et après
  chaque opération de Basile, il compare les octets complets au moteur natif.
  Le reçu du client seul ne prouve plus un mouvement. Aucun changement de
  simulation solo. Voir [le protocole](protocol.md#entraide-pour-basile)
  et [les mesures locales](benchmarks/recits/dons-natifs.md).

- 2026-12-22 — **Entraide pour Basile.** Une seule demande par contrat,
  adressée à un autre propriétaire. Le donateur peut refuser ou envoyer
  une partie du manque. La caravane transporte uniquement la caisse,
  sans céder un colon au destinataire. La Guilde accorde un point au
  départ dans sa limite habituelle. Le contrat reste manuel. Le registre
  du monde et le snapshot de la carte changent ensemble sur reçu du sim.
  Voir [le protocole](protocol.md#entraide-pour-basile).

- 2026-12-22 — **Délai de Basile.** Le bouton Contrats distingue le trajet
  du temps pour répondre. Le HUD convertit les ticks restants à la vitesse
  choisie, y compris en pause. Seuls les changements de contrat ou de phase
  et les restaurations du contrat devancent sa cadence habituelle. Le titre
  seul est annoncé. Voir les [essais](benchmarks/recits/marchand.md#délai-de-basile).

- 2026-12-22 — **Contrats du carnet.** Le blocage par Basile durait quatre heures
  à K30. À l’accord, libérer la page après le repos habituel de 3 600 ticks
  et réserver le numéro du retour. Les décisions restent indépendantes même
  dans un même bundle. Le rappel ne prend ni le focus ni la pause. La v18
  sépare la dette au premier pas des sauvegardes v17, sans modifier leur hash
  au chargement. Voir les [mesures](benchmarks/recits/marchand.md#contrats-du-carnet).

- 2026-12-22 — **La part du marchand.** Après le prologue, si le camp a une zone
  de culture et que la Guilde est non hostile, Basile passe après les suites et Milo.
  Le récit attend cinq autres pages avant de revenir. Basile est un personnage
  du carnet, sans visite à l’étal ni intervention sur les caravanes du globe.
  Pour deux repas, le camp promet six légumes dans deux jours. Seules les
  récoltes terminées entre accord et retour comptent pour la négociation.
  Le paiement vérifie séparément le stock libre à l’exécution. Le carnet garde
  cette page pendant la dette, ce qui décale les autres récits. Aucun ordre
  automatique, aucune pause ajoutée. Voir [mesures et captures](benchmarks/recits/marchand.md).

- 2026-12-22 — **Rejoindre un blessé mobile.** En forêt, 58 ordres sur 62
  finissaient hors de portée. À la rupture de contact, autoriser deux
  reprises de huit pas au plus, sans traverser le feu ni exposer le
  secouriste à plusieurs ennemis. Arrêt dès le retour à portée. Le travail
  acquis reste dans Tend, unique réservation. Le triage spontané ne change
  pas. Bornes de jeu à réévaluer, voir les [essais](benchmarks/recits/suivi.md).

- 2026-12-22 — **Secours en combat.** La fiche du blessé permet de détourner un
  défenseur vers un pansement. Sur les 63 raids comparables, la défense réflexe
  empêchait toute fin de pansement sur ordre. Le secouriste choisi s'expose
  donc comme lors d'une marche manuelle. Le triage spontané garde ses règles.
  Seul le job réserve le blessé. On montre la mêlée sacrifiée et la manipulation
  disponible, sans leur attribuer un effet médical inexistant. La compression
  précoce ne garantit ni le bandage ni la survie. Voir les
  [essais appariés](benchmarks/recits/secours.md).

- 2026-12-22 — **Aller manger.** Le bénéficiaire se déplace lui-même.
  Dans le désert 25, Gabriel dort alors que des légumes sont accessibles.
  Son retrait avance le repas de 815 ticks. La fiche du colon permet de
  quitter une activité compatible et de réserver seulement sa part, même
  dans le surplus d’une pile réservée pour un autre repas. Le trajet reste
  celui du métier Eat. La pile au sol conserve sa fraîcheur et reste
  exposée aux retraits de stock. Remise sur place puis consommation
  effective sont deux gestes distincts. Aucune pause ni priorité globale
  nouvelle. [Mesures et limites](benchmarks/recits/portion.md).

- 2026-12-22 — **De la chasse à la viande.** Le joueur peut confier une
  dépouille libre à un cuisinier. Le moteur réserve les deux extrémités et
  réutilise le travail ordinaire. Le journal distingue mission confiée,
  interruption et production. Une priorité explicite à la fois par camp,
  sans empêcher le travail autonome. Le désert 25 rappelle pourquoi il
  faut séparer prise, consommation et survie. [Rejeux](benchmarks/recits/depecage.md).

- 2026-12-22 — **Relève à la chasse.** Un camarade disponible peut reprendre
  la chasse d’un colon fatigué ou chercher du gibier pendant une pénurie.
  La simulation revérifie le duo, le travail interrompu et les trajets
  au moment de la décision. Une dépouille après participation effective
  permet la gratitude. Ni le repas ni la survie ne sont acquis.
  Ignorer l’alerte laisse le sim intact. [Mesures et captures](benchmarks/recits/releve.md).

- 2026-12-22 — **Pénurie de vivres.** Le sim vérifie le trajet avant de
  lâcher une tâche pour manger. Une pile murée pouvait empêcher la cueillette.
  Le HUD nomme un seul colon et distingue les piles réservées de l’absence
  de nourriture au sol. Le clic montre le gibier ou le colon, sans ordre
  automatique. [Déserts à ordres figés et intervention](benchmarks/recits/penurie.md).
- 2026-12-22 — **Famine et mise à l’abri.** Le rejeu du désert 12 révèle
  deux problèmes indépendants du lieu. À satiété nulle, chercher un repas
  avant de partir au lit, puis réessayer au rythme des soins pendant le
  sommeil. En alerte, conserver le retour imposé vers l’abri au lieu de
  l’annuler pour manger à chaque pas. Ces deux changements concernent
  aussi les colonies sans lieu. Voir le [diagnostic](benchmarks/recits/desert-12.md).
- 2026-12-22 — **Urgences au rassemblement.** Avec un lieu, le voisin
  sollicité doit aussi avoir été libre. La conversation cède devant
  la faim, le sommeil, la maladie, le danger et le secours. Les ordres
  qui ouvrent du travail pour un membre du duo peuvent l’interrompre.
  Un Nop et la désignation du lieu ne déclenchent plus la recherche anticipée.
  Les deux bandes d’ordres du désert 12 sont figées dans les tests pour
  distinguer l’influence du joueur, de la cadence et des tirages.

- 2026-12-22 — **Lieu de rassemblement facultatif.** L’inspection permet
  de choisir un sol dégagé ou un feu de camp. Après les besoins, les urgences,
  le billet, les métiers et le bavardage spontané, un colon libre peut
  rejoindre une case voisine. Le lieu remplace la flânerie aléatoire.
  Le rayon, le délai de reprise et les règles de réconciliation demeurent.
  Les trajets sont distincts des chemins de travail et sérialisés seulement
  avec un lieu. Aucun changement de sauvegarde sans désignation.
  [Essais appariés et captures](benchmarks/recits/rassemblement.md).

- 2026-12-21 — **Temps libre en prairie.** Dans sept des neuf camps
  silencieux, aucun colon n’atteint le choix social en 120 000 ticks.
  Limiter les nouvelles cueillettes autour du foyer quand trois jours
  de vivres sont stockés rend huit de ces camps bavards, mais réduit
  les réserves. Les deux colons de moins sont deux arrivées en moins.
  La reprise selon les besoins et les crises donne cinq dialogues
  initiaux sur les neuf cartes, avec le même effectif total que la
  campagne. Garder la décision au joueur et le rayon social intact.
  La fiche distingue désormais le décompte des inactifs de la posture
  de défense. Les mesures de recherches vides exigent `job-metrics`,
  désactivé pour chronométrer le rejeu et pour jouer.
  [Mesures, témoin sans nouvelle cueillette et partie rapide](benchmarks/recits/rencontres.md).

- 2026-12-21 — **Ne pas perdre une dispute entre deux pages.** Sur 36
  cartes rapides gérées, 13 disputes coïncidaient avec un récit ou une
  suite et trois précédaient de trop peu une autre page. Garder le duo
  jusqu’à la fermeture du récit, au plus une minute, sans bloquer la
  reprise du dialogue ni les urgences. Une famine suspend aussi la page.
  [Mesures et parcours rapide](benchmarks/recits/rapide.md).

- 2026-12-21 — **Les mots de trop.** Après le prologue, une dispute sans
  rixe peut ouvrir une page entre deux récits, une seule fois par camp.
  Le trait sociable donne la priorité pour proposer un mot d’excuse.
  Le joueur peut réserver dix secondes de travail ordinaire, après les
  secours et sans abandonner une tâche. Ce coût explicite justifie la
  priorité sur le travail, le bavardage spontané reste en dernier.
  Sinon, le duo s’évite deux délais de bavardage puis sa première
  conversation complète est amicale. Laisser passer ne change aucun avis.
  Les identités locales et l’avancement suivent le snapshot 0x5249
  (protocole 10). [Mesures et scènes](benchmarks/recits/disputes.md).

- 2026-12-21 — **Réparer ou récupérer.** Les trois équipements trouvés hors
  suite demandent la moitié du matériau principal de la recette. Le premier
  choix valide prélève le stock immédiatement. Les suites, Milo et le silence
  restent inchangés. Le protocole 9 écarte les clients v8 qui exécuteraient
  autrement le même ordre. Les snapshots restent compatibles, y compris les
  livraisons en cours. [Douze cartes appariées](benchmarks/recits/arbitrages.md).

- 2026-12-21 — **Les souvenirs des colons.** Les trois embranchements
  enseignent chacun deux gestes possibles. Un apprentissage apporte au
  témoin jusqu’à 250 XP une seule fois par branche et par identité locale.
  La suite rappelle le geste, y compris si le colon est mort ou parti.
  Les compétences voyagent en caravane. Le carnet reste dans la colonie.
  La fin 0x5248 associe le témoin par identifiant et conserve les faits du
  journal. Une ancienne scène 0x5247 sans identifiant reste jouable sans
  attribuer son geste à un homonyme. Le protocole 8 isole ce changement.
  À K = 30, les réponses systématiques fournissaient plus de quatre fois
  les besoins alimentaires théoriques. On espace les rencontres ordinaires
  sur carte lente, sans retarder la suite d’un choix ni réduire les gains
  annoncés. [Comparaison](benchmarks/recits/campagnes.md).

- 2026-12-21 — **Récits du carnet.** Le storyteller consulte un catalogue de
  vingt pages dans `stories.rs`. Treize entrées sont tirables, le retour de
  Milo dépend de la première rencontre et six suites dépendent des choix.
  Les indices sont persistants. Un tirage lit une copie de `self.rng` afin
  que laisser passer une occasion ne décale ni les secours ni les raids.
  L'état et les échéances sont dans la fin de snapshot `0x5247`. Les fins
  antérieures restent lisibles. Un premier ordre valide gagne, même si deux
  clients répondent dans le même bundle. Les graines solo sont tirées à
  l'accueil et modifiables. Le monde continue à imposer celles de ses cases.
  Le protocole 7 impose la mise à jour conjointe du relais et des clients.

- 2026-12-21 — **Où accueillir Milo.** Le camp proposé reste accessible sans
  lit. Pour distinguer le retour du bandage sur le sentier, le joueur peut
  choisir un sol libre dans les dix cases autour du centre (distance de
  Chebyshev), ou un lit même au-delà. Les soins ne réservent pas le lit.
  Le moteur classe les parcours sur demande en rejouant le mouvement à
  santé constante. Le renfort rejoint directement le lieu des soins.
  Un chemin coupé interrompt le secours. Le premier ordre valide fixe le
  lieu dans le champ existant `camp`. Aucun changement de sauvegarde.
  Le protocole 6 exige de mettre à jour ensemble clients et relais car
  la v5 ne peut ni valider ni rejouer la commande 27 avec coordonnées.

- 2026-12-21 — **Le foulard rouge.** À 5 min 30, un colon repère Milo à
  proximité du camp. Sur une carte rapide, la rencontre occupe le creux
  avant le premier raid. Coût en temps de travail pour laisser le choix au
  désert même sans vivres. L’hébergement au centre du camp comprend le
  trajet de retour et donne un arc. Un bandage sur place donne trois repas
  à ramener. Les traits robuste, sociable ou travailleur accélèrent les soins
  de moitié, sans cumul. Les deux joueurs dirigent les mêmes colons. Le premier
  ordre valide dans le bundle choisit la route, un renfort peut ensuite
  partager le travail. Sans réponse, seul le journal change avec la page du
  carnet. Aucun tirage supplémentaire. La page conserve les prénoms du sim
  et se copie localement sur demande.
  Le protocole 5 exclut les anciens clients. La fin de snapshot garde
  l’ancien format sans rencontre et porte sinon un marqueur, l’échelle
  explicite et la rencontre. Les sauvegardes ayant déjà dépassé le rendez-vous
  ne le rejouent pas. Les empreintes de six jours changent avec les événements
  et le souvenir du passage, celle de la démo reste identique.

- 2026-12-20 — **Le bûcheron range ce qu'il abat.** Le rangement reste dernier de
  `WorkType::ORDER`, mais un colon qui termine un travail désigné (coupe, mine,
  récolte) tente aussitôt un rangement, sauf si sa priorité de rangement est 0.
  Avant, tant qu'il restait une désignation, rien n'était rangé : sur six graines
  128 × 128 avec 50 à 200 arbres désignés autour d'un entrepôt 5 × 5, zéro bois rangé
  avant la dernière coupe, souvent plus d'un jour. Après, le sol reste presque vide
  pendant la coupe, au prix d'une coupe plus lente. Campagne 30 graines × 20 jours :
  survie 6,5 → 6,8 colons, vivres 13,0 → 12,8 jours, techs 1,8 → 2,1, humeur 62,8 →
  56,5 %, 414 k → 335 k ticks/s (les trajets de rangement en plus coûtent des chemins).
  Les empreintes de référence ne bougent pas : le scénario `demo` pose son entrepôt sur
  une case inconstructible et la toundra n'a aucune commande.

- 2026-12-20 — Carnet naturaliste (4/4). Les étiquettes de nom et d’activité restent à taille écran constante et testent quatre positions autour du personnage.

- 2026-12-20 — Carnet naturaliste (3/4). Les portraits suivent les colons articulés et distinguent marchands, pillards et trois espèces animales.

- 2026-12-20 — Carnet naturaliste (2/4). Les 19 genres et leurs quantités utilisent une seule planche et une passe de dessin.

- 2026-12-20 — Carnet naturaliste (1/4). Le sol instancié prolonge chaque motif sur huit cases et les arbres, rochers, minerais et buissons partagent une planche de neuf vignettes.

- 2026-12-20 — Les gestes des colons restent dans le rendu. Le client lit le
  métier, les drapeaux et la faim du tampon existant. Les bras et jambes
  pivotent sans recalcul des ombres du terrain. Les trois pièces de la tête
  partagent un seul dessin. Voir [la coupe en solo](gestes/coupe.gif).

- 2026-12-19 — **Rendu fluide**. Le client conserve le sol instancié à dimensions
  constantes et met à jour les plages modifiées. La sphère englobante inclut les
  deux profondeurs d’eau. Les ombres 2048² du soleil sont réutilisées entre deux
  états fixes, avec invalidation pendant les déplacements interpolés. Sur RTX
  5070 Ti, alternance de deux cartes 128 × 128, le p95 du dessin avec lecture GPU
  passe de 12,8 à 3,1 ms (120 images par version, hors HUD et cadence écran).

- 2026-12-19 — **Dix minutes qui tiennent**. À K = 1 (y compris les salles configurées
  ainsi), la première annonce naturelle passe de 12–14 à 8–10 minutes à ×1. En facile
  et normal, un seul pillard avec 60 points au maximum. Difficile conserve son plafond
  de deux. Les autres échelles, raids forcés et bandes suivantes gardent leurs règles.
  Sur 24 graines tempérées 48×48 avec baies sans ordres (`quick_opening`), 23 premières
  bandes observées avant quatre jours dans chaque série. Un jour après, 23 repoussées
  avec survivants contre 22, dont 18 avec les trois colons contre 9. L'échéance fait
  partie du snapshot, donc les empreintes de référence changent. Les sauvegardes
  conservent leur échéance. Le client synthétise le son par Web Audio à partir des
  événements et tampons existants, sans nouvelle commande ni donnée de simulation.

- 2026-12-19 — Phase 3, multi solide. Une variante connue mais tronquée
  franchissait le relais. Il contrôle maintenant toute la trame postcard,
  y compris le manifeste d’arrivée, avant planification. Les encodeurs WASM
  éprouvent les 26 variantes dans `command-wire.test.ts`. À deux joueurs,
  attendre une majorité empêchait toute réparation automatique. L’hôte,
  déjà source des snapshots, fait référence pour ce duo. À partir de trois
  joueurs, le vote reste inchangé. Essai sur le globe à 36 000 ticks,
  puis divergence réelle de l’invité et retour au même hash par snapshot.

- 2026-11-09 (fin) : **le jeu reste un bac à sable, sans fin ni objectif imposé** (Thomas).
  Le bilan de jeu proposait de donner un objectif au solo (jalons, cap de l'hiver ou fin par
  un comptoir) ; refusé : on ne fixe pas de but à la partie. Ce qui tire le joueur en avant
  doit venir des systèmes eux-mêmes (menaces, saisons, factions, monde partagé), pas d'une
  liste de buts. Ne pas rouvrir sans argument nouveau. Restent de la feuille de route du
  bilan : `colons-lisibles`, puis `premiers-sons`, puis le branchement du moteur natif.

- 2026-11-09 (suite) : **le solo démarre en partie rapide.** Revient sur le défaut posé le
  2026-09-10 (PR #17 : « le solo n'est pas un autre jeu que le monde »). Argument nouveau,
  tiré d'une partie jouée pour le bilan : au rythme du monde, un mur prend 75 s et une
  récolte 3 h, et même à ×10 un jour dure 12 min ; une première partie s'ennuie avant le
  premier raid. Le sélecteur « Rythme » propose désormais « Partie rapide (jour de 4 min) »
  en premier et par défaut, « Monde (jour de 2 h) » reste une option ; une préférence déjà
  enregistrée est conservée. Le multi et le monde ne changent pas (le serveur impose
  toujours K = 30). Même PR : le jour du HUD et du Journal change à minuit, comme le
  calendrier du sim (`gameDay`), et non plus vers 07:12 ; le test épinglé de
  `raid-parity.test.ts` qui figeait l'ancien comptage est aligné. Décidé avec Thomas, premier
  point de la feuille de route du bilan (lisibilité, son, objectif ensuite).

- 2026-11-09 : **la colonie qui tient seule et le moteur natif sont fusionnés (PR #20)**,
  avec un écart connu, accepté par Thomas : à K = 30, le troisième critère de la fiche
  `colonie-tient-seule` (morts de colons après départ, colonies murées, ≤ le tiers d'avant)
  donne 37 pour une limite de 36,67, un mort de trop. Les deux autres critères passent
  largement (colonies vivantes en absence 13 → 24) et rien n'a été réglé pour le score.
  L'écart est repris par la fiche `veille-dernier-mort`. Le protocole passe en version 4 :
  un client d'avant est refusé. Même jour : hébergement de test sur agentbox fusionné
  (PR #19, `deploy/agentbox/`). Le dépôt n'a plus qu'un checkout de travail : les worktrees
  locaux de septembre sont rangés, tout le travail en cours est sur GitHub.

- 2026-09-19 (fusionné le 2026-11-09, PR #20) : **défense autonome rendue effective et
  pillage extérieur**. La branche `task/colonie-tient-seule` est reprise : les pillards
  ne traversent plus les portes en veille, la défense automatique est distincte d'un
  ordre d'attaque et cesse à la sortie de la cible. Les trajets de travail et de besoin
  restent dans la pièce pendant le raid ; un déplacement manuel prime toujours.
  Seuil tenir/veille retenu à **150 %**, après comparaison 80/100/120/150 sur trente
  graines. Les raiders inoffensifs pour une enceinte prennent une charge extérieure
  (20 unités maximum) et repartent ; mort du porteur = butin rendu, sortie vivante =
  événement de vol. Aucun dégât, arme ni seuil `FLEE_HP` n'est modifié.
  Le HUD montre posture, effectif, préavis et permet de cadrer les assaillants.
  Protocole réseau **4** pour les nouveaux jobs postcard. Le hash demo devient
  `524b9f04c307cf21` : pillage, déplacements et journal changent ; la référence toundra
  reste identique. Le retour à l'abri retrouve désormais une enceinte même quand
  tous les colons se sont éloignés du barycentre : sur la graine 17 à K=30, dix morts
  de raid deviennent dix survivants, sans modifier les dégâts. Traces, export de
  snapshot et comparateur automatisé rendent le diagnostic reproductible.
  Résultats et limites : `CAMPAIGN-FINDINGS.md` §17.

- 2026-09-19 (fusionné le 2026-11-09, PR #20) : **frontière native et boucle autonome
  testables** pour l'étape 1 de la phase 6. Choix de l'option déjà autorisée par le
  plan : un processus Rust `sim-host` à côté de Node, plutôt qu'un addon natif.
  IPC encadré et borné, commandes postcard opaques, validation d'un lot avant tout tick,
  erreurs de transport fatales et explicites. `NativeColonies` garde une horloge sans
  visiteurs, checkpoint par carte, reprise au tick exact et arrêt qui conserve les
  ordres admis. Le format disque refuse corruption et incompatibilités ; un verrou
  exclusif empêche deux écrivains sur les mêmes sauvegardes.
  Comparaisons directes du vrai processus avec WASM sur quatre biomes, deux échelles,
  une défense et une colonie construite de trente jours. Mesure locale sur 64 copies
  de cette dernière : p95 de 5,83 ms par lot global de trois ticks, budget de 50 ms ;
  la boucle complète avec disque monte à 19,02 ms au p95 et 402,25 ms lors du
  checkpoint simultané des 64 cartes. Échéances à répartir avant le raccordement,
  aucune extrapolation au VPS. Démonstrateur et runtime Node compilé redémarrés
  réellement au même tick et hash. **Le relais et le monde partagé ne sont pas encore raccordés** ;
  snapshots autoritaires, caravanes, déploiement et mesure VPS restent à faire.
  Contrat, commandes et limites : `docs/native-sim.md`.


- 2026-09-10 (nuit, fin) : **le contrat du feu n'était pas cassé, il était mal mesuré** (PR #18,
  sous-agent Opus, fiche `feu-contrat-du-6`). Bissection de la campagne de référence sur onze
  révisions : la « pire graine » saute de 94 à 605 sur des commits qui ne touchent pas au feu, et
  passe à 1 000 cases à la chasse à mains nues (PR #13) — mais sur 200 graines les deux
  révisions ont la même loi : la chasse rebat les tirages, elle n'allume rien. **La pire graine est
  toujours une carte abandonnée** (colonie morte au jour 3-5, incendie de 993 cases dix jours
  plus tard, plus personne pour éteindre) ; sur les colonies debout le pire feu fait 87 cases,
  2 % de la carte à K = 1, 0,8 % à K = 30. Le feu ne tue personne (5 morts sur 200 graines).
  Décision : **aucune constante du feu ne bouge** ; la campagne gagne le compteur « pire feu »
  (incendie unique, additif) et sépare colonies vivantes et éteintes ; le contrat du §6 est révisé
  par écrit — sous 13 % sur une carte habitée, « pas de demi-carte » sur une carte abandonnée
  (24 % contre 57 % avant le vent). Écartés : toucher au feu, rouvrir la chasse, arrêter la
  campagne à l'extinction, borner la météo. Sujet ouvert pour la phase 6 : ce que devient une
  case abandonnée qui brûle — c'est une question de monde continu, pas de feu. Leçon de méthode :
  un maximum sur 30 graines n'est pas un indicateur ; lire le pire feu des colonies vivantes sur
  cent graines.

- 2026-09-10 (nuit, fin) : **le monde tourne à l'échelle 30, et il n'a plus qu'une horloge**
  (PR #17, sous-agent Opus, fiche `echelle-client-serveur`). Le serveur impose `WORLD_DAY_SCALE`
  (défaut **30**, la valeur mesurée) à toutes ses salles par `start.dayScale` ; l'heure de jeu du
  monde est **dérivée** de l'échelle (10 000 × K ms, 5 min réelles à K = 30 ; `WORLD_HOUR_MS` ne
  survit que comme surcharge de tests d'intégration), caravanes, marchands itinérants et gel
  suivent. Pour un joueur : un jour de jeu = 2 h réelles, une saison 30 h, une année 5 jours,
  une case de forêt tempérée en caravane 40 min. Le solo joue à l'échelle du monde par défaut,
  avec ×5 et ×10 (touches 1 à 5) et un sélecteur « Rythme » (« Monde » / « Partie rapide » à
  l'échelle 1), mémorisé comme le biome ; le multi ne change pas de vitesse. **Protocole 2 → 3** :
  un client d'avant construirait à l'échelle 1 et divergerait au premier tick — il est refusé à
  `join` plutôt que laissé désynchroniser. Les constantes du protocole en ticks gardent leur
  valeur (elles sont en temps réel). Vérifié : quatre suites vertes (508 tests client dont la
  parité), serveur réel à K = 30, solo en navigateur, monde à deux clients et caravane livrée à
  l'heure contre le vrai serveur en mémoire. Limite écrite : changer l'échelle d'un monde déjà
  peuplé n'est pas neutre (les colonies conservées gardent la leur) — repartir d'un état vide ou
  une fiche de migration. Il reste que la survie à K = 30 est de 15/30 contre 18/30 :
  `colonie-tient-seule` est la prochaine fiche.

- 2026-09-10 (nuit, suite) : **l'hémostase est physique, le feu ne bouge pas, K = 30 est proposé
  pour le monde** (PR #16, sous-agent Opus, fiche `echelle-hemostase-pluie`). Une ligne de sim :
  la compression qui arrête le sang n'est plus mise à l'échelle — elle court contre un
  saignement qui ne ralentit pas, comme l'extinction contre les flammes ; le pansement complet
  reste du travail. Survie à K = 30 : **10/30 → 15/30** en normal (K = 1 : 18/30), **5/30 →
  11/30** en automne-hiver (K = 1 : 12/30) ; morts par blessures 33 % → 13 %. Le feu : la piste
  « la consommation suit l'échelle » a été chiffrée et **éliminée** (400 arbres sur 400 au banc,
  152 cases par feu et une pire graine à 59 % de la carte en campagne — le régime demi-carte du
  §6), rien ne change au feu ; la surface moyenne par feu reste doublée à K = 30 (36,7 contre
  17,7), effet de K accepté et écrit. Découverte au banc : à grand K le vent ne tourne plus non
  plus, ce qui borne l'incendie (pire feu à ciel libre 86 % à K = 1, 41 % à K = 30). **Troisième
  écart, sur `main` et pas sur K** : le contrat du §6 « pire graine ≤ 13 % de la carte » n'est plus
  tenu à K = 1 — 1 000 cases, 24 %, contre 534 le 2026-09-05 ; fiche `feu-contrat-du-6` à part.
  K = 1 identique au bit près (empreintes, parité, campagne graine par graine). **Proposition,
  non appliquée** : `WORLD_DAY_SCALE = 30`, survie K = 30 / K = 1 de 0,83 (normal) et 0,92
  (automne-hiver) ; réserves : le joueur scripté décide en ticks réels (borne haute), l'IA
  tactique du raid devient plus urgente. La fiche `echelle-client-serveur` porte cette valeur.

- 2026-09-10 (nuit) : **l'échelle du jour est câblée et mesurée — le mécanisme est livré, la
  valeur du monde ne l'est pas** (PR #15, sous-agent Opus, fiche `echelle-du-jour`). `Sim` porte
  `day_scale` (1..=120), dernier champ, sérialisé de façon qu'à K = 1 il n'écrive aucun octet :
  les empreintes épinglées, la campagne de référence (30 graines, colonne par colonne, graine
  par graine) et la parité WASM sont **inchangées**, un snapshot d'avant se relit à K = 1.
  Inventaire de toutes les constantes en ticks dans `docs/time.md` : travail ×K (24 lignes),
  physique (18), en jours (30, suivent par construction), pas de calcul (13), chaque cas
  ambigu tranché avec sa raison ; les besoins gardent le montant de K = 1 appliqué un tick sur
  K (aucune division qui tombe à zéro). `--day-scale` sur tous les outils, `new_scaled` à la
  frontière, `research_state()` rend un coût mis à l'échelle. **Mesure** (30 graines × 30 jours
  de jeu) : K = 1 → 18/30 vivantes ; K = 10 → 13/30 ; K = 30 → **10/30** (critère « entre 0,5×
  et 2× » tenu de justesse) ; automne-hiver 12/30 → 5/30. Le bench par tick ne bouge pas. **Deux
  déséquilibres trouvés par la mesure, non corrigés** (la fiche l'interdisait) : (1) l'hémostase
  est classée travail (60 → 1 800 ticks à K = 30) alors que le saignement est physique — le
  blessé se vide avant la compression, blessures 9 % → 33 % des morts, c'est l'essentiel de la
  perte de survie ; (2) la pluie n'éteint plus les incendies — une période de temps sec dure 30×
  plus de ticks, surface brûlée par feu doublée. Ce que la marche gratuite change : métallurgie
  au jour 9,7 au lieu de 19, vivres +47 %, survivantes plus riches, raids plus petits. Le joueur
  scripté décide 30× plus souvent par jour de jeu (`PLAN_INTERVAL` en ticks réels) : les chiffres
  à K = 30 sont une borne haute. **Suite** : fiche `echelle-hemostase-pluie` (reclasser
  l'hémostase en physique, trancher le feu sous la pluie, remesurer) **avant** de fixer la valeur
  du monde ; puis `echelle-client-serveur`.

- 2026-09-10 (suite) : **le temps du monde se règle par l'échelle du jour, pas par la vitesse.**
  Thomas veut un monde lent « mais pas trop » : les saisons assez longues pour tenir une colonie
  sans être connecté (une demi-semaine par saison évoquée), les réserves pour l'hiver comme
  cœur du jeu, la colonie jouée par son IA quand le joueur est absent, **mais pas de colons au
  ralenti**. Rejeté : baisser les ticks par seconde (un colon à 14 s la case, tout le monde au
  ralenti). Retenu : un facteur `K` d'échelle du jour, fixé à la création, qui multiplie les
  ticks par jour et les durées de travail en ticks, et laisse la marche, le combat, la fuite et
  le feu à leur rythme. Deux familles de constantes, classées une à une avec la raison écrite
  (`docs/time.md`) ; K = 1 bit-identique à aujourd'hui. Cible de mesure **K = 30** (jour 2 h,
  saison 30 h, année 5 jours), **levier d'équilibrage fort** : rien n'est réglé avant la
  campagne à K = 1 et K = 30 — la marche devenue gratuite avantage la colonie, ça se mesure.
  Fiche `echelle-du-jour` ; la fiche « la colonie tient seule » (IA tactique : tenir la porte ou
  se replier selon le rapport de force) vient après, sur le même banc.

- 2026-09-10 (nuit) : **la parité natif / WASM est prouvée, et le hash de référence était celui
  d'une copie périmée** (phase 6, étape 1, PR #14, sous-agent Opus sur la fiche
  `parite-natif-wasm`). Le scénario `demo` vit désormais en une seule source,
  `crates/sim/src/scenario.rs`, avec deux empreintes épinglées : `DEMO_HASH`
  (`e42d5ed14b0cdc69`, graine 1, 64×64, 10 000 tours) et `TUNDRA_IDLE_HASH`
  (`ae9db4a01cb998d6`, l'empreinte de `tests/biomes.rs`). Le test de déterminisme compare le
  natif à la constante ; `apps/client/test/parity.test.ts` compare le WASM à la même constante
  lue à travers la frontière : **natif = WASM sur les deux parties**, vérifié en CI à chaque
  commit. Découverte au passage : les deux copies du scénario avaient divergé depuis le commit
  des saisons — la copie de `sim-cli` ignorait difficulté, fabrication, recherche, calendrier,
  caravane, gel, chasse, élevage et troc, et `402c950b5ca15d90`, cité comme référence dans les
  fiches et le rapport de campagne depuis des jours, était **son** hash. Toutes ces mentions
  sont des relevés historiques exacts pour la partie qu'ils décrivaient ; la référence est
  maintenant `e42d5ed14b0cdc69`, et les ticks/s de `bench` sur `demo` ne se comparent plus à
  ceux d'avant (la caravane vide la carte au tour 7 000). Règle ajoutée à `AGENTS.md` : celui
  qui change le sim met la constante à jour dans le même commit et écrit pourquoi. Reste :
  sur la graine 1 le scénario laisse la carte sans colon après le tour 7 000 — une graine plus
  vivante ferait une meilleure charge de référence, à changer en connaissance de cause.

- 2026-09-10 (suite) : **la colonie du joueur absent : l'absence coûte, elle ne tue pas.**
  Thomas rejette « menaces suspendues tant que le propriétaire est absent » (une carte gelée
  déguisée : le monde n'est plus continu si les raids attendent) et demande un délai de
  prévenance ou un bouclier. Retenu : un bouclier **diégétique**, sans règle spéciale ni objet
  nouveau — l'enceinte est le bouclier (le pillard devant une enceinte fermée pille dehors et
  repart, comportement déjà livré), une **veille** automatique quand un raid est annoncé sans le
  propriétaire (colons rentrés, portes fermées, rien ne sort), une prévenance assez longue pour
  rentrer ou choisir de se battre, et les factions alliées qui n'attaquent déjà plus. La
  prévenance seule est écartée comme solution : sans compte ni notification hors du jeu, un
  préavis ne réveille personne. Le bouclier explicite à construire n'est pas retenu pour
  l'instant. À mesurer avant le sim : campagne avec un joueur scripté absent la moitié du temps,
  cas limites du repli. Rien n'est codé.

- 2026-09-10 : **plus de carte gelée — le monde est simulé en continu** (phase 6, décision de
  Thomas : « pas de carte gelée, comme ça on a une simulation de monde complète »). Rouvre la
  décision du 2026-09-04 « le serveur ne simule pas les cartes » avec un nouvel argument : c'est
  ce que le multijoueur apporte par rapport à RimWorld, et les chiffres le permettent (bench du
  2026-09-05 : par cœur ~36 000 cartes 128×128 à vide ou ~3 300 colonies actives à 60 ticks/s ;
  le mur est la mémoire et la persistance, pas le calcul). Architecture : le sim ne change pas,
  il s'exécute **aussi** en natif sur le serveur, qui devient participant permanent de chaque
  salle (autorité de désync, snapshot toujours disponible) ; hôte de snapshot, cartes gelées et
  avance rapide à la réouverture disparaissent. Trois étapes qui se livrent seules : (1) le
  serveur simule les colonies, avec un test natif/WASM en CI ; (2) la faune devient une entité
  du monde qui circule de case en case et entre dans les cartes par le bord d'où elle vient —
  c'est la troisième passe de la banquise ; (3) cartes contiguës. Décisions ouvertes, à écrire
  avant l'étape concernée : la règle de la colonie du joueur absent (le plan penche pour des
  menaces suspendues tant qu'il n'est pas là), le taux de temps unique du monde, la
  subdivision du globe, l'hébergement. Rien n'est codé : ce commit n'écrit que le plan.

- 2026-09-09 (nuit) : **on chasse à mains nues, et la harde dépend du biome** (décision de Thomas,
  PR #13, sous-agent Opus, seconde passe de la fiche `banquise-survivable`). `try_start_hunt`
  n'exige plus d'arme : un colon désarmé engage le gibier avec ses dégâts de mains nues déjà
  existants, dans un rayon mesuré de `HAND_HUNT_RANGE` = 12 cases (sans borne, la toundra tombait
  de 22 à 16/30 : le colon partait une journée après un cerf qui détale ; à 8 la glace retombe, à
  20 la toundra redécroche). « Toutes les espèces » et « le sanglier exige une arme » sont
  indiscernables une fois la borne posée → la plus libre est gardée. `BiomeTable::game_mix`
  (poids cerf/lapin/sanglier) : `[1,1,1]` partout = le `below(3)` d'avant, bit-identique
  (empreintes de la première passe inchangées) ; `ICE = [2,1,0]`, pas de sanglier (il charge et
  tue un chasseur désarmé ; rejeté `[1,2,0]` : le lièvre ne nourrit pas, 61 famines). `game_density`
  reste à 2000 (1500 sans marge : 22/40). Correction d'instrument : le joueur maigre du banc bâtit
  un poste de fabrication, sans quoi une dépouille ne devient jamais de la viande — c'était la
  moitié du 0/20. **Résultat** : banc banquise 0 → 18/20 (30/40), test d'acceptation actif et
  vert, autres biomes dans le bruit (pire perte −3/40), tempéré 18/30 identique en campagne (173
  morts contre 207 : on chasse avant d'avoir un arc, on s'enrichit moins vite, moins de bandes),
  `demo` inchangé. **Mais la campagne banquise reste à 0/30** (97 % famine), et la cause est
  isolée par trois mesures : ni l'abondance (2000 → 8000 ‰ : 0/30), ni le joueur scripté (le
  joueur du banc bridé comme lui : 18 → 16/20), mais **la taille de carte** (24² → 3/30, 32² et
  au-delà → 0/30) : `MAX_ANIMALS` plafonne douze bêtes **par carte**, et les hardes entrent par le
  bord — sur 64² le gibier est hors des douze cases d'un chasseur désarmé. Fiche laissée ouverte
  pour une troisième passe (densité de faune par surface, ou hardes qui rejoignent la colonie),
  avec le coût par tick de la faune à mesurer avant. Rapport §14.3.

- 2026-09-09 (soir) : le gibier ne suffit pas à la banquise — résultat négatif mesuré (PR #12,
  sous-agent Opus sur la fiche `banquise-survivable`). Livré : `BiomeTable::game_density` (pour
  mille, 1000 = identité sur toutes les tables, 2000 sur `ICE`), qui divise le délai entre hardes
  **après** un tirage inchangé — empreintes d'état figées avant le changement (tempéré et toundra,
  6 jours en 48×48) qui prouvent que les neuf autres biomes jouent la même partie, `demo` inchangé,
  témoin tempéré identique colonne par colonne. Mais banc **0/20** et campagne **0/30, 100 %
  famine** de 1000 à 20000 ‰ : le goulot n'est pas la quantité de gibier. (1) Un colon à mains
  nues ne chasse pas (`try_start_hunt`), et les joueurs scriptés meurent au jour 3, avant de
  s'armer. (2) Armé (joueur de relevé, jamais dans un test qui affirme), la famine tombe
  monotonement avec l'abondance (47/62 → 0/59 à 8000 ‰) mais les vivantes restent à 2-6/20 : le
  sanglier (une bête sur trois) tue. 2000 gardé comme plus petite valeur qui passe la famine sous
  la moitié des morts chez un joueur armé — un défaut mesuré, pas une victoire. Le test
  `ice_colonies_survive_often_enough` est écrit et **posé `#[ignore]`** avec ce diagnostic : il
  sortira de l'ignore quand le goulot sera levé. Fiche remise `open` avec deux leviers à trancher
  (chasse du petit gibier à mains nues ou arme de départ ; composition des hardes par biome), les
  deux hors du périmètre initial. Rapport §14.2.

- 2026-09-09 : la toundra était jouable, la banquise ne l'est pas — mesuré avant de décider.
  Le « banquise et toundra injouables (rien à verdir) » du 2026-09-07 reposait sur le banc
  d'**avant** le correctif du plancher qui murait les colonies (0/20 et 4/20, §13.6 du rapport).
  Remesuré sur `main` (`1aa8a3c`), même banc, mêmes graines : toundra **19/20** (témoin tempéré
  18/20) et **22/30** colonies vivantes en campagne 64×64 × 30 jours contre 18/30 en tempéré ;
  8/30 à `--climate -50` contre 11/30 pour la campagne froide de référence — ses 34 à 81
  buissons atteignables nourrissent, et 84 % de ses morts sont des morts de raid, comme
  ailleurs. Banquise : **0/20** au banc, **30/30 éteintes en campagne, 90 morts, 100 % famine,
  plus aucun colon au jour 10**, identique à `--climate -150`. Le mécanisme est dans la table,
  pas dans la graine : zéro case de sol, zéro buisson (`has_no_soil`, `bush_density: 0`, et
  `force_soil` ne verdit que le sable — une calotte ne dégèle pas, c'est voulu) ; il ne reste
  que la chasse, et une harde de 2 à 4 bêtes tous les 2 à 4 jours (12 viandes le cerf, 2 le
  lapin) apporte ~7 unités crues par jour quand trois colons en mangent 15 : insuffisant d'un
  facteur deux avant même de s'armer. Décisions : la toundra sort du « Reste » et gagne son test
  statistique (`tundra_colonies_survive_often_enough`, patron du désert, témoin joué seulement
  si nécessaire) ; la banquise a sa fiche (`docs/tasks/banquise-survivable.md`) avec un levier
  imposé — l'abondance du gibier par la table du biome, une seule entrée à 1000 partout sauf
  sur la glace, flux RNG inchangé ailleurs — et l'interdiction de dégeler. Rapport §14.

- 2026-09-07 : trois défauts de relecture indépendante corrigés dans le sim. Le plancher de
  ressources posait des obstacles sur des passages critiques (forêt boréale graine 77 : terre
  atteignable 1 547 → 10) : un test d'articulation locale (les voisines franchissables forment un
  seul arc) remplace « deux voisines libres », preuve de suffisance écrite ; les veines ne
  comptent plus comme pierre. L'atelier libre entre dans le choix de la recette (une recette
  dont tous les postes sont pris passe son tour ; première fonte au tick 1 915 → 89). Le
  dormeur qui tend l'oreille vers un saigneur inatteignable ne réessaie qu'un tick sur trente,
  et la recherche de soin est enfin comptée par `job_paths` (c'est son invisibilité qui l'avait
  laissée passer) ; l'index de régions avait déjà ramené le coût à zéro A*. `demo` inchangé.
  À vérifier à froid : un bench `demo+12` à 139 k ticks/s relevé pendant des travaux concurrents.

- 2026-09-07 : le désert a un potager garanti. Le goulot n'était pas « pas assez de terre »
  mais « aucune » : la bande de sol entièrement sableuse est refusée par `is_soil`, et les vingt
  cases d'herbe du bosquet forcé portaient toutes un arbre : zéro case semable au tick 0 sur 20
  graines. Réglage gardé : `MIN_SOIL` = 49 cases de sol libre atteignables, du sable verdi en
  herbe par la même spirale déterministe, déclenché par la **table du biome** (`has_no_soil`) et
  non par le sol trouvé, donc aucune carte tempérée touchée (hashes tempérés épinglés inchangés).
  25 cases ne suffisaient pas (1/20) : c'est la largeur de la tache dans le rectangle semé qui
  compte, pas la ration. Rejetés, mesurés : buissons du désert (rien de garanti), sable cultivable
  au ralenti (la première récolte arrive après la faim de départ). Désert : 0/30 → 14/30 colonies
  vivantes à 30 jours, tempéré 20/30 identique. Reste : banquise et toundra (rien à verdir),
  une graine de désert sur vingt (centre dans une cuvette de gravier).

- 2026-09-07 : la relecture indépendante paie. `codex exec review` sur le commit des salles
  persistantes a trouvé un défaut réel : un snapshot d'hôte au tick hors des entiers sûrs
  passait à la sauvegarde et faisait mettre tout le fichier commun en quarantaine au redémarrage
  (colonies, identités et salles perdues). Corrigé : métadonnées refusées à la réception si le
  lecteur ne les accepterait pas (tick entier sûr, taille bornée), et lecture tolérante : une
  salle corrompue est ignorée et journalisée, le reste chargé. La même revue sur le câblage du
  biome n'a rien trouvé. Règle retenue : une revue indépendante pour tout ce qui touche la
  persistance ou le réseau.

- 2026-09-07 : le joueur scripté referme son enceinte (Codex, fiche `enceinte-sans-trous`) : le
  carré (13, puis 11, puis 9) est glissé à ≤ 8 cases du barycentre jusqu'à un pourtour sans
  eau ni rocher, le tracé est dégagé, les brèches retentées, la porte face au stockage avec
  une sortie libre. Enceintes refermées 6/30 → 24/30 ; colonies vivantes avec bétail 14/17 →
  19/20 ; survivantes 17 → 20 ; morts 189 → 200. Aucun changement du sim : l'instrument seul.
  Les mesures « avec enceinte » des campagnes antérieures étaient en réalité des mesures
  « sans » pour cinq colonies sur six.

- 2026-09-07 : la carte suit le biome, et le biome est fixé à la naissance. Pas de
  `Command::SetBiome` : changer la composition après le premier tick serait une autre carte ; le
  monde fournit le biome à la fondation et `Sim::new` reste tempéré. La génération tempérée est
  bit-identique à l'ancienne (test contre une recopie de l'ancien code), à une exception assumée :
  un plancher de ressources atteignables (20 arbres, 10 rochers, 8 cases d'eau) parce que le
  bruit tempéré laissait zéro rocher atteignable au pire cas à toutes les tailles, soit une
  colonie qui ne peut ni forger ni enterrer. Le hash de `demo` bouge d'un octet, celui du champ
  `biome` sérialisé, prouvé par un test qui retire ce dernier octet. Constat ouvert : le désert
  n'est pas survivable (aucun buisson, sable incultivable hors oasis).

- 2026-09-07 : les pillards ne chassent plus le troupeau. Comparaison contrôlée (binaires de
  quatre révisions, 30 puis 60 graines) : les 27 bêtes perdues de la campagne de référence
  étaient toutes tuées par un pillard, dehors, à 1,7 case du point de repli ; l'enclos nourricier
  est dormant parce que le joueur scripté ne referme son enceinte que 5 fois sur 30 (eau peu
  profonde sur le tracé). Réglage gardé : un pillard cible une bête de la colonie **après** tous
  les colons atteignables (rang avant distance), sauf au contact ou quand plus aucun colon n'est
  atteignable (seconde recherche bornée sur le bétail, ajoutée le 2026-09-07 après une relecture
  indépendante : devant une enceinte fermée le pillard fuyait au lieu d'attaquer le bétail dehors) ; 9/21 → 16/21 colonies vivantes avec bétail, 54 → 18 bêtes tuées sur 60 graines, +6
  morts de colons sur 362 (le témoin sans bétail en compte 394). Rejetés, mesurés : malus de 6 ou
  12 cases, errance bornée, repli contre le colon le plus proche (la bête redevient bouclier),
  repli à l'annonce du raid (aucun préavis dans le storyteller : l'annonce suit l'arrivée).
  Le repli de la PR #1 reste en place ; `demo` inchangé. Fiche suivante : une enceinte sans
  trous pour le joueur scripté.

- 2026-09-07 : les salles nommées survivent au relais. Le dernier snapshot de l'hôte (celui des
  rejoignants) et son tick sont conservés dans le fichier de persistance (schéma v5, v1-v4
  relues), écrits au plus toutes les 30 s et à l'arrêt propre ; au redémarrage la salle revient
  gelée, le premier `join` devient hôte et reçoit `welcome` puis `snapshot` avec `frozenTicks`
  calculé depuis l'arrêt, sans nouveau `start` : aucun message ni changement client, l'hôte
  émet déjà l'avance rapide. Oubli après 72 h sans présence ; un lobby ou une partie sans
  snapshot ne se sauve pas ; les commandes postérieures au snapshot sont perdues, assumé.
  Deuxième travail livré par Codex sur une fiche ; sa sandbox ne peut ni ouvrir de port ni
  commiter : l'orchestrateur relance les tests réseau et commite.

- 2026-09-07 : un minerai par lingot. Comparaison contrôlée graine à graine (Codex, branche
  `task/epee-a-portee`) : à trois minerais par lingot, une colonie sur neuf à la métallurgie
  forgeait une épée et le banc ciblé réussissait 2 fois sur 20 ; à deux, 2/9 (sous la cible d'un
  quart) ; à un, 3/9, six épées au lieu de deux, 20/20 au banc, et 21 colonies vivantes au lieu de
  20 sans baisse d'effectif sur aucune graine. Une seule constante changée (`ORE_PER_INGOT`), les
  rendements des veines et le coût de l'épée gardés. Premier travail livré par Codex sur une
  fiche du tableau ; la sandbox lui a interdit le commit, l'orchestrateur a relu et commité.

- 2026-09-07 : intégration validée par 336 tests Rust, 409 tests client, Clippy,
  build WASM/client, fuzz et navigateur. La campagne combinée de 30 graines sur 30 jours
  laisse 20 colonies vivantes, dix avec bétail et une productrice d’épées sur neuf ayant
  acquis la métallurgie (deux épées). Les objectifs statistiques des deux fiches du
  tableau restent ouverts ; distinguer ces résultats des mesures métal seul du 6 septembre.
- 2026-09-07 : validation de l’élevage et de la chaîne du métal, depuis la copie
  isolée du travail du 6 septembre (`codex/validation-equilibrage`). Les trois correctifs
  `c1ac571`, `f73ba17` et `f00b2b3` sont déjà dans `main` et ne sont pas refaits.
  Le troupeau préfère une pièce nourricière ; sous un raid, il cherche un abri ou se serre
  contre les colons. Les sangliers défendent toujours. Les pillards privilégient les colons
  à distance comparable (pénalité de trois cases pour le bétail). La fabrication réserve
  plusieurs piles par ingrédient et les collecte en plusieurs voyages ; l’épée coûte trois
  lingots, avec le même coût affiché dans le client. Aucun indice de commande ne change.
  Revue : les tests d’enclos doivent recalculer le cache des pièces après leur construction
  et observer le repli pendant le raid, pas après son départ. Au calme, traverser une pièce
  nue reste permis : elle ne retient pas le troupeau. Pour les sauvegardes, `Fetch` et
  `Work` gardent leurs indices et champs ; `FetchPartial` est ajoutée en fin d’enum au lieu
  de modifier l’ancien format. Vérifications spécifiques : octets historiques postcard,
  reprise d’un ancien trajet chargé et déterminisme après chargement en collecte partielle.

- 2026-09-06 : repasse de l’interface de colonie depuis l’état courant (base `6e8e5d0`).
  La barre unique débordait et les panneaux indépendants se superposaient. Elle devient
  cinq rubriques (Ordres, Construire, Colonie, Monde, Menu), avec recherche transversale
  sans accents. Les 17 outils restent issus de `TOOLS`, les commandes indisponibles
  expliquent leur prérequis (forge, marchand, monde partagé, sauvegarde serveur).
  Un seul panneau de gestion s’ouvre à la fois ; Échap le ferme, la sélection d’un colon
  rouvre sa fiche. Fermetures à la souris, titres persistants au défilement et tableau de
  travail défilable avec noms fixes. Les 19 ressources sont consultables, même à zéro,
  avec fraîcheur des vivres. Pause et vitesses sont visibles ; les champs et le défilement
  au clavier ne déplacent plus la caméra. Surfaces olive sombre, accent doré et typographie
  commune aux panneaux, à l’accueil et au monde. Mini-carte repliable et portraits restent
  accessibles en petite fenêtre. Aucune règle du sim ni contrat réseau ne change.
  Validation : WASM reconstruit, typecheck, 409 tests client, build de production ; essais
  en solo à 1280×720, 740×480 et 390×844 (navigation, recherche, réserves, sélection,
  priorités, recherche technologique et accès aux lignes hors écran).

- 2026-09-06 : l'instrument avant le jeu. Le joueur scripté ne forgeait jamais (forge proposée
  sur des cases d'entrepôt occupées, refus silencieux de `Build`), ne minait pas (rayon fixe),
  désarmait sa colonie en automne (tuniques avant les arcs, objectif d'arcs abaissé à chaque
  mort) et n'apprivoisait qu'une fois. Corrigé dans `campaign.rs` seul : 36 forges, 49 lingots
  et 2 épées sur cinq campagnes contre 4 / 0 / 0, colons armés en automne. Le bruit de graine
  a été mesuré (4 blocs de 30 graines : 6 à 15 colonies éteintes pour le même code) : la
  survie ne bouge pas, la chaîne du métal et le bétail sortent du bruit. Deux vrais problèmes
  du sim révélés, à mesurer puis régler : le bétail paît hors des murs (`LIVESTOCK_RANGE` 12
  contre une enceinte de demi-côté 6) et meurt sous les raids (24/29 colonies gardent leurs
  bêtes en paisible, 10/30 en normal) ; l'épée est hors d'atteinte en 30 jours (4 lingots = 12
  minerais dans une même pile, 1 épée sur 30 colonies, 1 sur 30 encore à 60 jours).

- 2026-09-06 : l'ordre des questions compte. Les trois graines encore lentes ne devaient rien au
  minage : 98 % des A* venaient du dépeçage et de l'apprivoisement, et presque tous
  **réussissaient** — un colon payait l'aller vers la dépouille à chaque tick pour redécouvrir
  qu'aucun poste n'était derrière (117 545 fois). L'index de régions avait rendu la seconde
  question gratuite et inversé le bon ordre. Désormais on demande d'abord si un poste est
  joignable (lecture de l'index), puis seulement le chemin vers la charge ; les deux dernières
  recherches invisibles au compteur `job_paths` (apprivoisement, abattage) passent par les
  aides bornées. Cinq campagnes identiques octet pour octet hors durée, pire graine 58 584 →
  124 388 ticks/s. Le rapport mesure maintenant forges, lingots, épées et réputation : le
  joueur scripté ne forge jamais (forge proposée sur des cases d'entrepôt occupées, pas de
  rocher dans son rayon), la réputation bouge (Guilde +43), le tribut est rare.

- 2026-09-06 : rapport de campagne remis à plat après les réglages. Les cinq campagnes de
  référence tournent en moins d'une minute chacune (4 à 43 minutes la veille) ; les cinq
  constats tiennent (feu : pire incendie 121 cases soit 3 % de la carte ; soins : rapport
  plaies / combat 0,13). Constats ouverts : la campagne automne-hiver s'effondre (28/30
  éteintes, aucun colon armé : la tunique d'automne se dispute le bois et la construction avec
  l'enceinte, la forge et les arcs), trois graines retombent sous 100 000 ticks/s (piste : le
  minage des veines), l'outil ne mesure ni forges ni épées ni réputation, l'apprivoisement
  n'aboutit que dans 15 à 27 % des colonies. Prochaines tranches mesurées à partir de là.

- 2026-09-06 : la cuisine vérifie son poste et les colons se découvrent. La cuisine reçoit le
  patron des autres postes (feu de camp vérifié au démarrage, budget, cadence à vide) : fini le
  ramasse-repose devant un feu muré ; changement de comportement assumé, le hash du scénario
  `demo` passe de `2fe88821b6299966` à `5fdc5754c55cc434`, `verify` reste OK. Chaleur : au-delà
  de 26 °C de ressenti pendant 600 ticks, le colon pose son habit le plus chaud, qu'il reprend
  sous 6 °C (hystérésis de 20 °C) ; mesuré en climat forcé chaud : 100 % des ticks en chaleur
  excessive avec le manteau, 42,5 % sans. Le compteur vit dans `Pawn` (`heat_ticks`, fin de
  structure).

- 2026-09-06 : l'atteignabilité est une question O(1). `Map` porte un index de régions
  (composantes connexes des cases franchissables, remplissage 4-connexe, 0,13 ms sur 128×128
  contre 1,2 ms pour un seul A* raté) recalculé au début du tick quand la franchissabilité a
  changé, consulté avant tout A* des recherches de travail. **Deux couches** : la couche de base
  seule ne réglait presque rien (885 s de campagne contre 1 033), parce que le joueur scripté
  pose ses trois pièges devant sa seule porte : la colonie se mure pour elle-même sans rien
  fermer pour la carte ; une couche « colon » qui compte les pièges armés comme des murs
  (bâtie seulement s'il y a un piège) ramène la campagne à **31 s** et la pire graine de 742 à
  116 756 ticks/s. Le feu reste hors index : un surcoût, jamais un mur. L'index est un cache
  **non sérialisé**, exception assumée à la règle : il ne décide rien (il n'autorise qu'à ne
  pas lancer un A* qui aurait échoué), périmé il répond « je ne sais pas », et un test fait
  tourner côte à côte une sim indexée et sa relecture de snapshot : mêmes hashes. Scénario
  `demo` et tableau de campagne identiques colonne par colonne.

- 2026-09-06 : un poste hors d'atteinte ne se retente plus à chaque tick. Dépeçage, fabrication
  (donc fonte), recherche, chasse, réarmement, apprivoisement et abattage passent par trois
  pièces communes : le poste est vérifié au démarrage du job, le budget compte les candidats
  examinés (pas les A* : un poste muré a huit voisines pour six essais), et un colon **qui
  tourne à vide** ne réessaie qu'un tick sur trente. La cadence sans condition affamait les
  travaux de fin de liste (46 → 22 technologies en campagne) : elle ne s'applique qu'à
  `idle_ticks > 0`. Scénario `demo` bit-identique. Campagne : 1 100 → 921 s, 52 → 69 colons
  vivants. Cinq graines restent lentes à cause de `try_start_work` / `haul` / `farm` /
  `deliver` : la vraie correction est un index de régions sur `Map` (un A* échoue si et seulement
  si la cible est hors de la région du marcheur), prochaine tranche.

- 2026-09-06 : le métal est le premier palier verrouillé. La recherche ne donnait que des bonus ;
  la forge exige la technologie Métallurgie (3 500 points), parce qu'un palier de matériau
  justifie un verrou là où un bonus n'en justifiait pas. Le minerai vient des rochers veinés
  (un sur huit, bruit dérivé), se fond à la forge (3 pour 1 lingot, 300 ticks) et l'épée (4
  lingots) se fabrique au poste : une recette dit désormais où elle se travaille, et un objectif
  intenable est sauté au lieu de bloquer la file. Dégâts de l'épée fixés à 200 % après un duel
  mesuré sur 30 graines (à deux contre un : 21 victoires à l'épée contre 10 à l'épieu). Sous le
  seuil de menace de l'épée, la table d'armes des pillards est bit-à-bit celle d'avant. Contrat
  client : `ItemKind::COUNT` 16 → 19, `TECH_COUNT` 5 → 6, éléments 19-20, forge 9, job 30.
  Point chaud relevé au passage, antérieur au métal : `do_butcher` relance un A* raté vers un
  poste inatteignable à chaque tick.

- 2026-09-06 : la réputation suit le joueur, pas la colonie. Le serveur monde tient une
  réputation par `playerKey`, l'impose à la fondation (`start.goodwill`) et à la réouverture
  d'une colonie gelée (`snapshot.goodwill` : la valeur du joueur, pas celle du sim conservé,
  qui a vécu ailleurs pendant le gel), et reçoit `goodwill_report` de l'hôte seul (un par
  salle et par dix secondes, dernier rapport gagnant : la moyenne pondérée entre colonies est
  écartée, documentée en §14.2 du protocole). L'hôte émet `SetGoodwill` **après**
  `FastForward` (l'avance rapide adoucit déjà les rancunes : l'imposer avant compterait le gel
  deux fois) et **avant** `TriggerTraderVisit` (les prix dépendent de la Guilde).

- 2026-09-06 : la lutte contre le feu a un budget. Un colon inactif ne réévalue la lutte qu'un
  tick sur dix (même phase pour tous : le « je lâche ma besogne » et le « je prends les
  flammes » se jouent dans le même tick), six recherches de chemin au plus par appel (foyers et
  voisines confondus), une « salve » locale au tick mémorise les foyers démontrés inatteignables
  et la réponse d'un colon (déterministe : ordre fixe des colons), sans champ nouveau dans
  `Sim`. Mesuré : 10 688 → 461 A* sur 600 ticks, 49 → 1 153 ticks/s, indépendant du nombre de
  foyers et de la surface ; scénario `demo` bit-identique. Les compteurs d'observation
  (`haul_scans`, `bury_scans`, `firefight_paths`) hors snapshot et hors hash sont désormais la
  façon de tester le travail plutôt que le temps.

- 2026-09-06 : la difficulté se règle par un plafond, pas par un sursis. Allonger le délai de
  grâce en difficile faisait l'inverse de l'effet voulu (un voyageur arrivait avant le premier
  raid, la bande montait à quatre têtes) : le premier raid naturel est plafonné à deux têtes
  (`FIRST_RAID_POINTS`, `TriggerRaid` l'ignore), difficile passe de 150 à 120 % de menace avec
  une cadence de 1,75 à 2 jours, et la richesse compte une seconde fois au-delà de 2 000 pour
  que tripler sa richesse grossisse enfin les bandes (2 → 3 têtes) sans tuer les colonies
  modestes (un tarif linéaire plus fort faisait tomber la campagne normale de 20 à 14
  survivantes). Mesuré sur 30 graines × 30 jours : difficile 0/30 → 8/30 vivantes au jour 30,
  11/30 → 24/30 au jour 10, normale inchangée (20 → 22). Les cinq constats du rapport de
  campagne sont traités ; reste le point chaud `fire_to_fight`.

- 2026-09-05 : le feu suit le vent. Un feu isotrope sur un bosquet homogène est de la
  percolation : sous le seuil il meurt, au-dessus il prend tout, et aucun dénominateur
  (1/100 à 1/150, `SPREAD_MIN` 3, foyers plus courts) ne donnait plus de 11 graines sur 20
  entre 15 et 60 % du bosquet brûlé. Le vent (lu dans le bruit météo, aucun champ de plus)
  brise la symétrie : 1/40 sous le vent, ÷ 3 de côté, ÷ 16 à contre-vent → 17/20 dans la bande,
  médiane 28 %. Le gel ne fait plus qu'halver la propagation : seul ce qui tombe du ciel éteint.
  Campagne normale : maximum brûlé 57 % → 13 % de la carte. Défaut relevé au passage :
  `fire_to_fight` relance jusqu'à 48 A* par tick et par colon inactif tant qu'un feu brûle à
  portée, à corriger comme le rangement.
- 2026-09-05 : soigner d'abord ce qui saigne. Mesure tick par tick de 24 morts d'après-raid : 10
  pendant un soin trop lent, 6 pendant un sauvetage, 4 avec un camarade endormi, 4 sans personne
  debout. Réglage : hémostase au quart du geste (60 ticks) qui arrête tous les saignements avant
  la fin du pansement, soin des hémorragies avant le brancard, triage par temps avant de se
  vider, une hémorragie réveille un dormeur. Rapport morts de leurs plaies / tués au combat :
  0,35 → 0,17 sur 30 graines × 30 jours ; les tués au combat montent un peu (un colon pansé se
  relève et repart). L'inhumation reçoit le même index que le rangement (`grave_tiles`), avec
  un tri explicite `(x, y)` que le chargement par rangées ne garantissait pas.

- 2026-09-05 : le rangement saturé ne balaie plus la carte. `Map` porte la liste triée des cases
  d'entrepôt (sérialisée comme le reste : elle décide où un colon porte sa charge, donc pas un
  cache), le rangement relève en un passage ce que chaque case accepte, « saturé » est exact
  (aucune case libre, aucune pile non pleine) et la borne d'essais compte les candidats
  examinés, plus seulement les aboutis. Mesuré : de 2 000 à 1 000 000 ticks/s à 60 piles au
  sol, coût plat en surface ; la campagne de trois graines passe de 11 s à 0,25 s. Un compteur
  d'observation hors snapshot et hors hash (`haul_scans`) borne le travail dans les tests, jamais
  le temps. Le même défaut existe pour l'inhumation (`try_start_bury`), à corriger.

- 2026-09-05 : la partie longue se mesure avec un joueur scripté. `rimlike-sim campaign` joue N
  graines × D jours avec un joueur pur et déterministe (zones, coupe, culture, feu, lits, poste,
  enceinte et pièges, recherche, arcs, chasse, élevage, troc, tribut) et déduit la cause des
  morts de l'état du tick précédent ; rapport dans `crates/sim-cli/CAMPAIGN-FINDINGS.md`. Cinq
  constats chiffrés, aucun réglage appliqué dans la même tranche : (1) entrepôt plein ⇒ un
  balayage de carte par pile au sol et par tick (1 870× plus lent à 60 piles : défaut du sim,
  `find_stockpile_dest` sans court-circuit et compteur d'essais jamais incrémenté) ; (2) difficile
  éteint 30 colonies sur 30, 25 avant le jour 10 ; (3) la richesse ne pèse que 3 % sur la taille
  des bandes ; (4) le feu est surcritique en été (jusqu'à 2 339 cases sur 4 096) et éteint
  aussitôt par temps froid ; (5) un mort sur trois succombe à ses plaies après le combat, faute
  de débit de pansement. Une année de 60 jours : une campagne de 30 jours partie du jour 0 ne
  voit que printemps et été, d'où `--day-of-year`.

- 2026-09-05 : factions PNJ dans le sim, pas encore dans le monde. Trois factions fixes et une
  réputation par colonie : suffisant pour la boucle « payer sa paix » en solo ; la réputation
  partagée à l'échelle du globe attendra le serveur monde. `TriggerRaid` ignore l'alliance (outil
  de débogage, il doit marcher en pleine paix) alors que le refus de visite marchande s'applique
  aussi à la visite forcée (c'est le refus qu'on veut pouvoir observer). Le prix de vente affiché
  par `trader_offers` est désormais celui de la colonie (réputation comprise) : le client ne
  recalcule rien.

- 2026-09-05 : une bête apprivoisée est un pawn de la colonie. `Faction::Colony` ne veut plus dire
  « un colon » : `is_colonist()` (faction colonie **et** aucune espèce) et `is_livestock()`
  départagent, et les vingt-cinq sites qui lisaient la faction ont été relus un à un (menace,
  barycentre, maladies, caravanes, tableaux de travail, deuil, bavardage, hypothermie…). Aucun
  stride ne change : la troisième valeur du tampon `animals` devient un champ de drapeaux
  (chassée, à apprivoiser, à abattre), la chasse seule vaut toujours 1. La faim du bétail
  réutilise la famine des colons plutôt qu'un compteur neuf. Le fuzz n'atteint jamais l'état
  apprivoisé (les colons y meurent trop vite) : un test de déterminisme dédié avec troupeau
  imposé couvre naissance et abattage.

- 2026-09-05 : le feu est une couche de carte, pas un élément. Une case qui brûle garde son arbre
  ou son mur jusqu'à consommation : `fire` (u8 par case) s'ajoute aux quatre couches existantes
  avec sa propre version, et une liste de foyers porte l'horloge de chaque feu pour ne jamais
  balayer la carte. Toute la dynamique s'évalue une fois sur dix ticks ; sans feu, le coût est
  un test de compteur. La lutte passe avant le travail mais après les besoins critiques, et ne
  fait lâcher un job qu'un tick sur dix et seulement si un foyer est atteignable : un feu
  emmuré ne paralyse pas la colonie. Les cadences (propagation, foudre, feu de camp) sont
  mesurées sur 10 à 20 graines et notées sur les constantes.

- 2026-09-05 : pièges à pointes réglés à la mesure. Sévérité choisie sur 120 graines jouées avec
  et sans pièges ; la courbe n'est pas monotone (à 300 le pillard tombe sous le seuil de fuite au
  premier coup et repart avant d'avoir saigné, donc meurt moins), et un piège inoffensif coûte
  des points de vie à la colonie parce qu'il empêche les colons de sortir. Les colons voient
  leurs propres pièges : la traversabilité dépend du marcheur (`Walker`), la case de départ
  n'est jamais testée, et sans piège sur la carte le marcheur averti redevient ordinaire.
  L'avancement du réarmement vit dans le job du colon, comme `Work` ou `Tend`.

- 2026-09-05 : marchands itinérants 100 % serveur. Le serveur monde fait circuler des caravanes
  PNJ et ne fait jamais confiance au client pour elles ; il ne réémet jamais une arrivée (pas
  d'accusé), l'hôte émet `TriggerTraderVisit` une fois par message. Une colonie fermée cumule
  les passages (trois au plus) remis à la réouverture, par `start` pour une colonie qui démarre
  et par `snapshot` pour une colonie gelée qui rouvre. L'avancement est dérivé des dates de
  départ et d'arrivée, jamais incrémenté : un redémarrage reprend le voyage à l'identique. Une
  entrée de marchand corrompue est ignorée au chargement plutôt que de bloquer le fichier.

- 2026-09-05 : un seul contexte WebGL par onglet. `render/gl.ts` possède l'unique
  `WebGLRenderer` et son canevas ; les écrans Monde et Colonie gardent chacun leur scène et
  leur caméra et se passent le canevas en le déplaçant d'un conteneur à l'autre (ce qui route
  aussi les entrées souris). Réglages globaux posés une fois, ombres toujours actives (les
  basculer recompile tous les matériaux), perte de contexte interceptée pour permettre la
  restauration. Chaque écran libère ses géométries et matériaux à la fermeture, jamais le
  renderer ni les textures partagées. Vérifié : quatre allers-retours, compteurs mémoire
  stables (6 géométries, 0 texture sur le globe).

- 2026-09-05 : le bavardage n'est pas un travail. Pas de `WorkType` ni de priorité : un colon ne
  discute que quand il n'a rien d'autre à faire, juste avant de flâner, ce qui garde le tableau
  des priorités intact et empêche le social de concurrencer la survie. Pas d'orientation dans
  `Pawn` (le stride n'a pas bougé) : « se faire face » se traduit par un arrêt. Une rixe ne tue
  jamais (sévérité rabotée pour laisser 200 points de vie). Un colon parti ou mort est oublié
  des avis des autres : les ids d'une autre colonie ne désignent personne, et une caravane
  arrive donc sans avis.

- 2026-09-05 : cadence de la recherche mesurée, pas devinée. La consigne initiale (10 points par
  tick, coûts de 2 000 à 3 000) donnait une technologie en trois secondes. L'avancement se
  compte désormais en centièmes de point (état interne), les coûts et l'affichage en points ;
  réglage à deux dixièmes de point par tick après deux mesures (un colon seul qui ne fait que
  chercher : 7 115 ticks à quatre dixièmes, donc ~14 000 à deux dixièmes, soit un peu plus
  d'une journée), avec un test qui borne la durée entre une demi-journée et trois jours.

- 2026-09-05 : recherche à bonus, pas à verrous. Une technologie améliore ce que la colonie
  sait déjà faire ; rien d'existant n'est bloqué derrière l'établi, ce qui laisse les tests
  et les parties en cours intacts et évite un début de partie vide. Chaque technologie décrit
  ses effets en constantes et fonctions pures dans `research.rs`, les points d'application
  (`jobs`, `combat`, `build`, `fastforward`) ne font que lire le drapeau. Une commande de
  recherche invalide est ignorée, pas réinterprétée. Le septième type de travail change deux
  strides de tampons : contrat mis à jour des deux côtés dans le même élan.

- 2026-09-05 : conservation par le froid. La date de péremption fixe devient une fraîcheur
  entière par pile dont la perte dépend de la température de la case ; `spoil_at` reste
  comme simple estimation d'affichage à la vitesse courante, il ne décide plus rien. Perte
  calculée en `u64` avec la division en dernier : un quotient tronqué trop tôt laissait un
  résidu qui retardait la disparition. L'avance rapide applique la vitesse de la température
  actuelle (on ne connaît pas la température passée). Le test `unreachable_food_spoils`
  force un climat chaud : sous le climat tempéré par défaut, les baies durent maintenant
  plus longtemps, c'est l'effet voulu. Bench 100 000 ticks : aucune régression, le
  scénario chargé gagne 20 % (péremption évaluée toutes les 60 ticks au lieu de chaque tick).

- 2026-09-05 : reconnexion automatique (client). Le transport de salle et celui du monde
  sont enveloppés dans `ReconnectingTransport`, qui masque les essais intermédiaires : la couche
  au-dessus ne voit que « nouveau transport prêt » (`onReconnect`) ou « abandon » (`onClose`).
  Les commandes émises pendant la coupure ne sont jamais rejouées (le lockstep leur aurait donné
  un autre tick, voir protocole §5) : elles sont comptées et le joueur est prévenu une fois.
  Un serveur relancé perdait ses salles (lobby neuf) jusqu'au 2026-09-07 : depuis, les salles
  nommées sont persistées et reviennent gelées (vérifié : salle retrouvée en jeu au tick 5 687
  après un redémarrage, snapshot sauvé au tick 3 600).

- 2026-09-05 : props naturalistes modulaires (client). Catalogue procédural fusionné
  et instancié : tous les éléments et les seize genres d'objets, sols joints,
  silhouettes et portage harmonisés. Murs coupés à 0,56 case, plans issus des modèles
  finis, portes orientées selon murs construits/planifiés et grille locale des outils.
  Le lit et l'établi restent dans une case pour respecter le sim. Aucune règle ni
  frontière WASM changée. Revue de développement `/props-review.html`, détails dans
  `docs/props.md` ; tests d'empreinte, plans, bords et capacité d'instances.

- 2026-09-04 : multi type RimWorld (globe, une carte par case, caravanes) plutôt que
  coop sur carte unique. Impose la séparation serveur-monde / sim-carte.
- 2026-09-04 : rendu Three.js vue du dessus pseudo-3D, style low-poly/voxel.
  Repli 2D possible car sim isolé.
- 2026-09-04 : **sim en Rust** (WASM + natif), client Three.js/React en TS, serveur
  Node en TS. Motifs : déterminisme imposé par le typage, marge de perf, même binaire
  côté client et serveur. Go écarté (WASM médiocre). Unreal écarté (pas de web,
  réseau inadapté au lockstep, workflow éditeur).
- 2026-09-04 : réécriture éventuelle : le **client** est remplaçable à faible coût
  (il ne fait que lire l'état du sim). Le **sim** ne l'est pas, d'où le soin mis
  dessus dès la phase 0.
- 2026-09-04 : en multi, horloge globale continue, pas de pause.
- 2026-09-05 : identité par jeton plutôt que par compte : pas de mot de passe, un secret
  par serveur dans le navigateur, une clé publique pour l'appartenance. Le nom redevient un
  libellé. Les protocoles montent en version 2 : un client version 1 est refusé proprement.
- 2026-09-05 : marchands (sim) : le troc se fait en valeur, au barème de la richesse, sans
  monnaie : une monnaie ferait diverger deux échelles de valeur et le commerce deviendrait une
  machine à raids. L'hostilité est un champ du pawn, pas un changement de faction, pour
  pouvoir dire « le marchand est mort » et faire tomber sa réserve.
- 2026-09-05 : traits (sim) : effets appliqués dans `mood()` et `work_step()` plutôt qu'à la
  source des jobs, pour ne pas disperser les règles. Un test forçant un colon à craquer a dû
  neutraliser ses traits : le hasard lui donnait « Ascète ». Calendrier : un décalage en jours
  plutôt qu'un saut de tick, pour que hash, météo et heure restent cohérents.
- 2026-09-05 : client publié sur GitHub Pages (https://cheelax.github.io/rimlike/) à chaque
  push sur `main`. Le solo se joue sans rien installer ; c'est le canal de test le plus simple
  pour des joueurs extérieurs. Réversible d'un clic dans les réglages du dépôt.
- 2026-09-05 : écran « Salles ouvertes » (Sonnet, client) : sondage de `GET /rooms` toutes
  les 5 s sur l'accueil, Rejoindre préremplit et connecte, une salle de case ouvre le globe sur
  sa case. Vérifié à deux onglets.
- 2026-09-05 : storyteller (sim). La taille d'une bande est tranchée d'abord (60 points par
  pillard), l'équipement se paie avec le reste : une boucle « 40 points = un pillard » donnait
  trois pillards au tick 0 et cassait la mesure du premier raid. La richesse se lit sans
  recalcul (`&self`, cache rafraîchi par le tick) pour que le client puisse l'afficher sans
  risque de désync.
- 2026-09-05 : `GET /rooms` (Sonnet) pour rejoindre ses amis sans connaître le nom de la
  salle ; au passage, trois tests serveur dépendant du temps réel sont passés sur horloge et
  planificateur injectés : plus de faux échecs sous charge, suite quatre fois plus rapide.
- 2026-09-05 : vêtements (sim). Le seuil d'habillage a été fixé après mesure sur dix
  graines d'une journée de printemps tempéré, pas à l'intuition. Arme et habit partagent la
  même recherche d'équipement, seul le barème change.
- 2026-09-05 : climat par case : dérivé à la volée du globe partagé, jamais persisté ; pas
  de `snapshot.climate` car le climat est déjà dans l'état du sim restauré, contrairement au
  temps gelé qui doit être rejoué en commande.
- 2026-09-05 : faune (sim). Les bêtes sont des `Pawn` de faction Animal : même santé, même
  déplacement, IA courte. La chasse se marque par bête (une commande, pas une désignation de
  case) et reste rattachée au type de travail « désignations ». Paître et fuir marchent en
  ligne droite plutôt qu'en A*, qui allouait trois grilles pour quatre pas.
- 2026-09-05 : garde-fous serveur (Sonnet) : tailles, débit, connexions par IP (refus à
  l'upgrade en 429), salles, noms ; tout configurable, exposé dans `/health`. Préalable à
  tout hébergement public.
- 2026-09-05 : resync (serveur) : la majorité est recalculée à chaque hash reçu, pas
  seulement au premier écart, sinon ni réparation ni retour à la normale ne seraient
  détectables. Un seul cooldown par joueur, partagé entre réparation automatique et demande
  manuelle.
- 2026-09-05 : climat (sim). Le calendrier démarre au printemps pour ne pas commencer dans
  le gel ; le remplissage des pièces ignore arbres, feux et eau pour rester rarement
  invalidé ; une seule lecture de la température extérieure par tick partagée par tous les
  systèmes (10 % de perf en jeu). Champs ajoutés en fin de `Pawn`, commande en fin d'enum.
- 2026-09-05 : déploiement (Sonnet) : image Docker qui n'embarque que du JavaScript compilé
  et `ws`, compose avec volume. La CI construit et démarre l'image : elle a révélé que le
  `node_modules` du paquet n'était fait que de liens vers un dépôt `.pnpm` absent de l'image
  (`ws` introuvable) ; corrigé en installant la production en mode hoisted.
- 2026-09-05 : portée de l'identité = serveur + nom. Découvert à l'essai : deux onglets
  partageant `localStorage` devenaient un seul joueur renommé au dernier `world_join`. Le nom
  reste un libellé côté serveur, mais côté navigateur il choisit le profil.
- 2026-09-05 : armes (sim). La fabrication s'appuie sur la compétence Construire plutôt
  qu'un septième type de travail : `WORK_TYPES` et les tampons de priorités ne bougent pas.
  Les compteurs du bill incluent les armes équipées par les colons, pas celles des pillards.
  Champs ajoutés en fin de structures : un vieux snapshot échoue proprement au lieu d'être
  relu de travers.
- 2026-09-05 : avance rapide abstraite plutôt que rejouée : O(entités), déterministe, sans
  rien semer ni récolter (personne n'était là) ; la commande est ajoutée en fin d'enum pour
  ne pas décaler les indices postcard des manifestes et snapshots existants. Équilibrage :
  on a mesuré avant de régler ; le scénario groupé passait déjà, le scénario dispersé a
  révélé l'acharnement des pillards sur une cible isolée.
- 2026-09-05 : caravanes. Le manifeste voyage dans la commande `ArriveCaravan` : tous les
  clients d'une salle l'appliquent au même tick, le serveur ne le décode jamais. Les ids des
  colons ne survivent pas au voyage (réattribués à l'arrivée). Le monde ne vieillit pas
  serveur éteint. Les deux agents ont été coupés par la limite d'usage en fin de travail :
  l'état sur disque était complet et vert, vérifié et commité après reprise.
- 2026-09-05 : santé détaillée (sim). `hp` reste dans le tampon comme valeur dérivée pour ne
  rien casser côté client. La famine crée des blessures « faiblesse » déjà pansées : sans ça
  les colons affamés passaient leur temps à se soigner entre eux. Les pawns à terre sont
  ignorés par toutes les recherches d'ennemi, ce qui rend le sauvetage possible.
- 2026-09-05 : écran Monde livré. Connexion monde sur le thread principal, connexion de
  salle dans le Worker : deux sockets, ce que le protocole autorise, plutôt qu'un transfert
  impossible de socket vers le Worker. Le client ne regénère jamais le globe.
- 2026-09-05 : compétences et noms (sim). `spawn_pawn` prend la faction pour tirer nom et
  niveaux au bon moment ; les tirages supplémentaires changent les hashes mais pas le
  déterminisme (test inchangé et vert). Bench inchangé.
- 2026-09-05 : serveur monde livré. Identité joueur = le nom (pas de compte en v1).
  Une colonie fermée survit par son dernier snapshot côté serveur, en mémoire seulement.
  Le préfixe de salle `tile-` est réservé aux colonies du globe.
- 2026-09-05 : Worker livré. Le thread principal garde une instance WASM sans sim, juste
  pour encoder les commandes ; le hash n'est calculé qu'un frame sur trente (sérialisation
  complète). Le crochet de debug devient asynchrone (`rpc`), la méthode de vérification est
  dans `AGENTS.md`.
- 2026-09-05 : `crates/sim-cli` (Sonnet) : exécution native du sim pour mesurer, vérifier le
  déterminisme et les snapshots hors navigateur. Son premier bench a révélé deux balayages
  de carte sans court-circuit (lits, feux) : corrigés, ×30 à vide.
- 2026-09-05 : intégration réseau livrée. Toute action joueur passe par des octets
  postcard encodés par le sim, y compris en solo : un seul chemin, testé partout.
  Décodage strict (octets en trop refusés). Le rejeu d'un rejoignant commence par un
  bundle qui peut couvrir des ticks déjà dans le snapshot : le client les saute.
- 2026-09-05 : fondations phase 4 livrées. Le globe se génère côté serveur et se
  transmet sérialisé : les clients ne regénèrent pas (les fonctions trigonométriques
  JS ne sont pas garanties identiques entre moteurs). Niveau de la mer par quantile
  plutôt que par constante : un seuil fixe donnait de 21 à 73 % d'océan selon le seed.
- 2026-09-05 : phase 2e livrée, phase 2 complète. Les avancements de travail passent en
  centièmes de tick pour que l'humeur module la vitesse sans flottant. La météo et le
  moral sont des états du sim (sérialisés, déterministes), leurs effets visuels restent
  côté client et peuvent utiliser `Math.random` : le rendu ne rentre jamais dans le hash.
- 2026-09-04 : fondations phase 3 livrées. Lockstep « le serveur n'attend personne » :
  horloge continue, bundles de 3 ticks, retardataires qui rattrapent. Les ticks vides sont
  omis des bundles. Le serveur est en TypeScript pur et ne dépend pas du sim : il ne
  décode rien, donc un changement de `Command` ne le touche pas.
- 2026-09-04 : phase 2d livrée. Les pillards sont des `Pawn` ordinaires avec une
  `faction` : même rendu, même pathfinding, mêmes tampons ; seule la boucle de décision
  diffère (IA courte au lieu de la recherche de jobs). Les morts sont retirés en fin de
  tick, jamais pendant la boucle des pawns, pour ne pas décaler les indices. Le journal
  d'événements est borné à 32 entrées et fait partie de l'état : la sauvegarde le porte.
- 2026-09-04 : passage en mode orchestrateur : Fable rédige des consignes cadrées, des
  sous-agents (Opus pour la conception, Sonnet pour le mécanique) implémentent sur des
  périmètres disjoints, Fable vérifie et commite. Première tranche ainsi livrée : 2d.
- 2026-09-04 : phase 2c livrée. Les plants sont un élément de case (`Crop`, `CropRipe`)
  plus une liste `crops` pour l'avancement, même schéma que les buissons qui repoussent.
  La nourriture porte une date de péremption par pile ; les jobs qui visaient une pile
  disparue s'arrêtent seuls, pas de nettoyage spécial. Un seul niveau de repas pour
  l'instant : la qualité viendra avec les compétences.
- 2026-09-04 : phase 2b livrée. Constructions = éléments de la couche `Feature`
  (murs, portes, lit) ou sols de la couche `Terrain` (plancher, dallage) : rien de neuf
  côté rendu de carte, juste des valeurs en plus dans les contrats. Chantiers dans une
  liste à part avec leur propre tampon, pas une couche par case. Un colon ne porte
  jamais plus que ce que le chantier réclame.
- 2026-09-04 : phase 2a livrée. Carte en quatre couches `u8` par case (sol, élément,
  zone, désignation) avec deux compteurs de version pour que le client ne rebâtisse ses
  meshes que quand ça change. Objets : une pile par genre et par case en stockage,
  fusion automatique, 75 max. Nuit rendue par une « lune » bleutée haute plutôt que par
  le noir : lisibilité avant réalisme. La souris suit RimWorld : glisser gauche = tracer
  quand un outil est actif, glisser droit et flèches = caméra.
- 2026-09-04 : phase 1 livrée. Tampon de rendu des pawns : `Vec<i32>` plat
  (id, x, y, flags) régénéré par `sim-wasm` après chaque tick, lu en zéro-copie. Les
  commandes JS → sim passent par des méthodes typées sur `WasmSim` en attendant
  `packages/protocol` (phase 3). En dev, `window.__rimlike` expose sim et renderer
  pour les tests pilotés depuis la console.
- 2026-09-04 : phase 0 livrée. Leçon : l'init wasm-bindgen doit être mémoïsée côté JS,
  sinon deux appels concurrents (React StrictMode) instancient deux mémoires.
