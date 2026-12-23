# Protocole réseau — phase 3 (une carte, lockstep) et phase 4 (le monde)

Ce document décrit le protocole entre un client et le serveur (`apps/server`),
tel qu'implémenté par `packages/protocol`. Il est la référence pour
l'intégration côté client.

Les sections 1 à 10 décrivent le **lockstep sur une carte** : c'est la couche
de base, inchangée. La section 11 décrit la **couche monde** : le globe
partagé, les colonies et les salles adossées à une case, qui se posent
au-dessus sans rien modifier de ce qui précède. La section 12 décrit les
**caravanes**, qui font voyager colons et marchandises d'une case à l'autre —
et donc d'une salle à l'autre. La section 13 décrit les **marchands
itinérants**, des caravanes PNJ que le serveur monde fait circuler de colonie
en colonie. La section 14 décrit la **réputation partagée** : ce que les
factions PNJ pensent d'un joueur cesse d'être l'affaire d'une colonie pour
devenir celle du joueur, sur tout le globe.

## 1. Principes

- Le sim est **déterministe** et tourne à 60 ticks/s **chez chaque client**.
- Le serveur **ne simule pas**. Il est autorité sur deux choses seulement :
  la **numérotation des ticks** et l'**ordre des commandes**. Il relaie.
- Le relais vérifie chaque commande postcard avant de la planifier. Le décodeur
  de `packages/protocol/src/command.ts` vérifie la taille (65 536 octets au plus),
  les entiers canoniques, les domaines des champs, les coordonnées de la salle,
  les vecteurs et les manifestes d’arrivée. Aucun octet résiduel n’est admis.
  Le sim reste responsable des conditions de jeu (stock, cible, terrain).
- Le serveur **n'attend personne** : son horloge est continue, il n'y a pas de
  pause en multi (décision du plan, `docs/PLAN.md` §3). Un client en retard
  rattrape plusieurs ticks d'un coup.

Constantes partagées (`packages/protocol/src/messages.ts`) :

| Constante | Valeur | Rôle |
|---|---|---|
| `PROTOCOL_VERSION` | 49 | Incrémentée à chaque changement incompatible (10 : dispute dans le carnet, commande 28 inchangée, fin 0x5249, 9 : coût de réparation sur ChooseStory, mêmes octets mais simulation incompatible, 8 : apprentissages et fin 0x5248, 7 : `ChooseStory`, commande 28, numéro de récit u32 et choix u8 entre 0 et 1, fin de snapshot 0x5247, 6 : commande 27 `HostTraveler`, id du colon, x et y en u32 avec contrôle des bornes de la carte, sans modification de snapshot, 5 : secours du voyageur, job et extension des snapshots, commande 26 `AidTraveler` avec action 0 à 2 puis id du colon u32, 4 : défense autonome et pillage, nouveaux jobs des snapshots ; 3 : échelle du jour, §3.2 ; 2 : identité par jeton, §11.2) |
| `TICK_RATE` | 60 | Ticks de sim par seconde |
| `BUNDLE_TICKS` | 3 | Ticks par bundle, donc 20 bundles/s |
| `BUNDLE_INTERVAL_MS` | 50 | Période d'émission d'un bundle |
| `HASH_EVERY_TICKS` | 300 | Période d'envoi du hash d'état (5 s **réelles**) |
| `TICKS_PER_DAY` | 14400 | Ticks d'une journée de jeu sur une carte **à l'échelle 1** (contrat avec le sim) |
| `TICKS_PER_HOUR` | 600 | Ticks d'une heure de jeu **à l'échelle 1** |
| `DAY_SCALE_MIN` / `DAY_SCALE_MAX` | 1 / 120 | Bornes de l'échelle du jour (`sim::DayScale`) |
| `DEFAULT_DAY_SCALE` | 1 | Échelle d'une partie dont personne n'impose l'échelle (`start` sans `dayScale`) |
| `WORLD_DAY_SCALE` | 30 | Échelle du monde partagé : un jour de jeu en 2 h réelles (`docs/PLAN.md` §6) |
| `ticksPerDay(K)` / `ticksPerHour(K)` | 14400 × K / 600 × K | La journée et l'heure d'une partie d'échelle K |
| `worldHourMsFor(K)` | 10 000 × K | Durée réelle d'une heure de jeu : `ticksPerHour(K) / TICK_RATE` (§12.1) |
| `MAX_FROZEN_TICKS` | 864000 | Avance rapide maximale d'une colonie gelée : 60 jours **à l'échelle 1** (`maxFrozenTicks(K)` sinon) |
| `SNAPSHOT_EVERY_TICKS` | 1800 | Période du snapshot de conservation d'une case (30 s) |
| `MAX_HISTORY_BUNDLES` | 2000 | Historique conservé par salle (100 s) |
| `HEARTBEAT_MS` | 5000 | Période du `ping` serveur |
| `HEARTBEAT_TIMEOUT_MS` | 15000 | Silence toléré avant fermeture |
| `MAX_PLAYERS` | 4 | Joueurs par salle |
| `WORLD_HOUR_MS` | 300000 | Durée réelle d'une **heure de jeu** du monde, **dérivée** : `worldHourMsFor(WORLD_DAY_SCALE)` (§12.1) |
| `CARAVAN_TICK_MS` | 5000 | Période du tick du monde et du `world_caravans` |
| `CARAVAN_HISTORY_HOURS` | 24 | Heures de jeu pendant lesquelles une caravane livrée reste listée |
| `MERCHANT_COUNT` | 2 | Marchands itinérants entretenus sur le globe (§13) |
| `MERCHANT_STAY_HOURS` | 24 | Heures de jeu qu'un marchand passe sur une colonie |
| `MAX_PENDING_TRADERS` | 3 | Arrivées de marchands mises en attente pour une colonie fermée |
| `FACTION_COUNT` | 3 | Factions PNJ du sim (§14), l'ordre du triplet de réputation |
| `GOODWILL_MIN` / `GOODWILL_MAX` | −100 / 100 | Bornes d'une réputation (§14) |
| `DEFAULT_GOODWILL` | `[-20, -20, 10]` | Réputation d'un joueur que le monde n'a jamais vu agir (§14) |

Le moteur natif et sa boucle de colonies autonomes sont décrits dans
[docs/native-sim.md](native-sim.md). Ils restent séparés de ce relais : aucune salle
WebSocket ne passe encore automatiquement à l'autorité native.

## 2. Transport et format

- WebSocket, une connexion = un joueur = une salle, plus éventuellement le
  monde (§11). `http.createServer` sert aussi `GET /health` →
  `{"ok":true,"rooms":2,"world":{"seed":1,"subdivisions":4,"tiles":2562,"settlements":3}}`
  et `GET /world` sur le même port (`PORT`, défaut 8787).
- Messages de contrôle en **JSON**, un objet par trame, discriminé par `type`.
- Les charges binaires (`command.payload`, `snapshot.data`, les `payload` des
  commandes d'un bundle) voyagent en **base64 standard** dans le JSON.
- Toute trame illisible ou hors schéma est refusée par `error`. La validation
  est écrite à la main dans `codec.ts` (`validateClientMessage`,
  `validateServerMessage`) : pas de dépendance de schéma.

```ts
import { decodeClientMessage, encodeMessage } from "@rimlike/protocol";

socket.send(encodeMessage({ type: "command", payload: bytes })); // Uint8Array → base64
const message = decodeClientMessage(text); // null si invalide
```

### Limites

Avant tout hébergement public, le relais (`apps/server`) applique des
garde-fous de ressources — indépendants du lockstep lui-même, aucun nouveau
message : ils se signalent avec `error`/`world_error` et des codes en plus de
ceux déjà listés (§3.2), la liste étant ouverte. Tous configurables par
variable d'environnement (`apps/server/README.md`), avec des défauts
raisonnables :

| Garde-fou | Défaut | Comportement au dépassement |
|---|---|---|
| Taille d'un message texte | 262 144 octets (`MAX_MESSAGE_BYTES`), 8 388 608 pour un `snapshot` (`MAX_SNAPSHOT_BYTES`) | `error { code: "message_too_large" }` puis fermeture (code WebSocket 1009) |
| Débit par connexion | 120 messages/s (`MAX_MESSAGES_PER_SECOND`), fenêtre glissante d'une seconde ; le `pong` ne compte pas | `error { code: "rate_limited" }` ; fermeture si le dépassement persiste sans interruption pendant 3 s |
| Connexions par adresse IP | 16 (`MAX_CONNECTIONS_PER_IP`) | Refus à l'upgrade WebSocket (HTTP 429) |
| Salles simultanées sur le serveur | 500 (`MAX_ROOMS`) | `error`/`world_error { code: "server_full" }` sur un `join`/`settle` qui en créerait une de plus |
| Joueurs par salle | 4 (`MAX_PLAYERS_PER_ROOM`) | `error { code: "room_full" }`, comme avant (§4) |
| Nom affiché (`join.name`, `world_join.name`) | 32 caractères, sans caractère de contrôle | `error`/`world_error { code: "bad_name" }` |

`GET /health` expose les valeurs effectives de ces garde-fous (`limits`) ainsi
que le nombre de connexions ouvertes (`connections`), en plus des champs déjà
documentés ci-dessus.

### Découverte des salles

Avant même de rejoindre quoi que ce soit, un client peut lister les salles
déjà ouvertes sur ce serveur — utile pour un écran d'accueil « parties en
cours », en salle simple comme en salle « case » du monde (§11). Ce n'est
qu'une liste de lecture : aucune commande, aucun état de jeu, rien qui passe
par le lockstep ou par le monde (`world_join` n'est pas nécessaire).

```
GET /rooms
GET /rooms?state=lobby
GET /rooms?q=alice
→ 200
{
  "rooms": [
    {
      "name": "demo",
      "state": "lobby",
      "players": 1,
      "maxPlayers": 4,
      "tick": 0,
      "isTile": false,
      "createdAt": 1757000000000
    },
    {
      "name": "tile-1732",
      "state": "running",
      "players": 2,
      "maxPlayers": 4,
      "tick": 1806,
      "isTile": true,
      "tile": 1732,
      "ownerName": "alice",
      "seed": 2007225770,
      "createdAt": 1757000000000
    }
  ],
  "truncated": false
}
Content-Type: application/json; charset=utf-8
Access-Control-Allow-Origin: *
Cache-Control: no-store
```

- **Triées lobbies d'abord, puis par nom** : une salle qui attend encore des
  joueurs se distingue d'un coup d'œil d'une partie déjà en cours.
- `isTile`/`tile`/`ownerName` distinguent une salle « case » du monde (§11) —
  `ownerName` est le nom d'affichage résolu de la colonie à cet instant
  (`WorldState.nameOf`), **jamais** la clé du propriétaire : comme partout
  ailleurs, aucun secret ne transite ici (pas de jeton, pas de clé de joueur,
  pas de `owner`). `ownerName` est absent si la colonie a été abandonnée
  pendant qu'une salle encore peuplée continuait de tourner (§11.3) — la
  salle existe encore, la colonie non. `seed` n'apparaît que si elle est déjà
  connue : pour une salle « case » elle l'est toujours (imposée par le
  serveur dès la création de la salle, §11.2) ; pour une salle simple,
  seulement une fois `start` passé.
- `?state=lobby|running|desynced` ne renvoie que les salles dans cet état ;
  une valeur qui n'en fait pas partie est ignorée (ce n'est qu'un filtre
  d'affichage, pas une validation de protocole). `?q=` filtre par nom,
  insensible à la casse, sous-chaîne ; tronqué à 32 caractères comme un nom
  de joueur plutôt que refusé.
- Au plus `MAX_LISTED_ROOMS` (200 par défaut, `maxListedRooms` de
  `ServerOptions`, pas de variable d'environnement dédiée) salles, **les plus
  récemment créées** : une liste illimitée serait elle-même un vecteur de
  déni de service sur un serveur qui en héberge beaucoup. `truncated` dans la
  réponse signale le dépassement ; les filtres (`state`, `q`) s'appliquent
  **après** cette troncature, jamais avant — un serveur qui héberge plus de
  200 salles ne laisse jamais deviner qu'il y en a davantage par ce chemin,
  filtre bien choisi ou non.
- Pas de cache (`Cache-Control: no-store`), contrairement à `GET /world` : le
  globe ne change pas, cette liste change à chaque `join`/`leave`/`start`.
- `GET /health` porte un résumé du même calcul, sans le détail par salle :
  `roomsByState: { lobby, running, desynced }`.

### Ce dont le client aura besoin

- Un écran « Salles ouvertes » sur l'accueil, avant même `world_join` ou un
  premier `join` : `GET /rooms` en sondage (par exemple toutes les 5 s, pas
  de flux poussé — ce n'est pas un message du protocole lockstep) suffit à
  l'alimenter (nom, joueurs/`maxPlayers`, état, et pour une case son
  propriétaire).
- Un bouton « Rejoindre » par salle simple envoie `join { room: name, name }`
  comme aujourd'hui ; pour une salle « case », `visit { tile }` puis
  `join { room, name }` (§11.4) — `GET /rooms` ne remplace aucun message
  existant, il aide seulement à choisir où aller.
- Griser ou masquer une salle déjà pleine (`players === maxPlayers`) avant
  même d'essayer de la rejoindre, plutôt que d'attendre `error room_full`.

## 3. Messages

### 3.1 Client → serveur

**`join`** — premier message de la connexion. Crée la salle si elle n'existe
pas. `protocol` est obligatoire (comme dans `world_join`) : absent ou différent
de `PROTOCOL_VERSION`, le serveur répond `error version_mismatch` et ferme.

```json
{ "type": "join", "room": "demo", "name": "alice", "protocol": 1 }
```

**`start`** — réservé au host, en salle `lobby`. Fixe la graine et la taille de
la carte pour tout le monde.

```json
{ "type": "start", "seed": 12345, "width": 128, "height": 128 }
```

**`command`** — une commande du joueur, en postcard (base64).

```json
{ "type": "command", "payload": "AQAFBw==" }
```

**`hash`** — hash d'état, tous les `HASH_EVERY_TICKS` ticks. `tick` est le
nombre de ticks déjà appliqués, `hash` la sortie de `WasmSim.hash()`.

```json
{ "type": "hash", "tick": 300, "hash": "3f0a1c77b2e94d10" }
```

**`snapshot`** — réponse du host à `request_snapshot`. `tick` = prochain tick à
exécuter au moment du snapshot. `forPlayer` est facultatif : sans lui, le
serveur sert **tous** les joueurs en attente (utile si deux joueurs arrivent
ensemble).

```json
{ "type": "snapshot", "tick": 1806, "data": "8QIAAAcAAAA=", "forPlayer": 3 }
```

**`ping`** / **`pong`** — heartbeat. Le serveur envoie `ping` toutes les 5 s, le
client répond `pong` (n'importe quelle trame reçue rafraîchit le compteur). Un
client peut aussi envoyer `ping`, le serveur répond `pong`.

```json
{ "type": "pong" }
```

**`resync`** — demande explicite d'une resynchronisation sur l'état de l'hôte
(§7) : le serveur y répond comme pour un rejoignant (`request_snapshot` à
l'hôte puis `snapshot` et rejeu). Refusé pour l'hôte (`host_cannot_resync`),
hors salle démarrée (`not_running`) ou trop tôt après la précédente
resynchronisation de ce joueur (`resync_cooldown`).

```json
{ "type": "resync" }
```

### 3.2 Serveur → client

**`welcome`** — réponse à `join`. `tick` est le prochain tick que le serveur
planifiera (0 en lobby). `seed`, `width`, `height` sont présents dès que la
salle a démarré. Le champ facultatif `foundedAt` reprend la date publique de
création de la salle ou de fondation de la colonie en millisecondes Unix.
Sans cette valeur le client désactive l’épinglage multi. Aucun fait de
l’album personnel ne transite sur le réseau.

```json
{
  "type": "welcome",
  "protocol": 1,
  "playerId": 3,
  "isHost": false,
  "players": [{ "id": 1, "name": "alice" }, { "id": 3, "name": "carol" }],
  "state": "running",
  "tick": 1806,
  "seed": 12345,
  "width": 128,
  "height": 128
}
```

**`players`** — diffusé à chaque changement de composition ou de host.

```json
{ "type": "players", "players": [{ "id": 1, "name": "alice" }], "hostId": 1 }
```

**`start`** — diffusé quand le host démarre. `tick` vaut 0 : tous les clients
créent leur sim avec `seed`/`width`/`height` et partent du tick 0.

`climate` et `dayOfYear` sont facultatifs et n'apparaissent que dans une salle
« case » du monde (§11) : la colonie hérite du climat **et** du jour de
l'année de sa case du globe. `climate` porte `baseTemperature` et `amplitude`,
en dixièmes de degré Celsius (la forme de `Command::SetClimate`,
`crates/sim/src/climate.rs`) ; `dayOfYear` est un entier de `0` à `YEAR_DAYS -
1` (60, la forme de `Command::SetCalendar`), déduit de l'horloge du monde
(`worldDayOfYear`, §12.1). Absents en salle simple, où le sim garde son climat
et son calendrier par défaut (tempéré, printemps) tant que personne n'émet
`SetClimate`/`SetCalendar`. Ces champs ne sont qu'une information : c'est à
l'hôte, et lui seul, d'émettre les commandes correspondantes après ce `start`
(§11.6).

`biome` est facultatif et n'apparaît, lui aussi, que dans une salle « case » :
c'est le **biome de la case** du globe (`Biome` de `packages/world`, un entier
de `0` à `BIOME_COUNT - 1`, soit 0 à 9), dont la carte de la colonie hérite —
sols, arbres, buissons, rochers, veines et eau. À la différence de `climate` et
de `dayOfYear`, ce n'est **pas** une information à imposer par une commande : le
biome se fixe à la **construction** du sim (`WasmSim.new_in_biome`), il n'existe
pas de `Command::SetBiome` — après le premier tick, ce serait une autre carte.
Chaque client le lit donc dans ce `start` et construit son sim avec, hôte comme
invité. Absent en salle simple : le sim y prend le biome de son constructeur
ordinaire, la forêt tempérée (`DEFAULT_BIOME`, 4).

`dayScale` est l'**échelle du jour** de la partie (`sim::DayScale`, un entier de
`DAY_SCALE_MIN` à `DAY_SCALE_MAX`, soit 1 à 120) : elle multiplie la longueur du
jour et les durées de travail, jamais la marche ni le combat (`docs/time.md`).
Elle suit exactement la règle du `biome` — pas de commande, elle se fixe à la
**construction** du sim (`WasmSim.new_scaled`) — avec deux différences :

- elle n'est **pas** propre à une case du globe mais au serveur entier : elle
  apparaît dans le `start` de **toute** salle, « case » comme nommée. Le
  serveur la lit dans `WORLD_DAY_SCALE` (§13.7) et l'impose ;
- elle est **omise quand elle vaut 1** : le `start` d'une partie au rythme
  d'origine est mot pour mot celui d'avant l'échelle. Absente veut donc dire
  `DEFAULT_DAY_SCALE` (1), jamais « je ne sais pas ».

Tous les clients d'une salle construisent avec la même valeur, hôte comme
invité ; un seul qui l'ignorerait divergerait au premier tick. C'est pour cette
raison que `PROTOCOL_VERSION` est passée à 3 : un client d'avant annonce `2`
dans son `join` et **se fait refuser proprement** (`error version_mismatch`,
§3.1) plutôt que d'entrer et de désyncher en silence. Le choix est
délibéré — l'autre option, « un vieux client reçoit l'échelle 1 », donnerait
deux clients d'une même salle sur deux longueurs de jour, ce que le hash
détecterait trop tard.

> **Limite connue.** Un serveur redémarré avec une **autre** `WORLD_DAY_SCALE`
> rouvre ses colonies conservées telles quelles : le sim restauré garde
> l'échelle avec laquelle il a été créé (elle est dans son snapshot), tandis que
> le temps gelé et l'horloge du monde suivent la nouvelle valeur. Changer
> l'échelle d'un monde déjà peuplé n'est donc pas une opération neutre ; elle se
> décide avant la première colonie.

`pendingTraders` est facultatif lui aussi et compte les **marchands itinérants**
passés sur la case pendant que la colonie était fermée (§13), au plus
`MAX_PENDING_TRADERS`. Même règle que ci-dessus : l'hôte, et lui seul, émet
autant de `Command::TriggerTraderVisit`. Omis quand il vaut 0, donc absent du
cas courant et de toute salle simple.

`goodwill` est la **réputation du propriétaire de la case** envers les trois
factions PNJ (§14), dans l'ordre de leurs identifiants et bornée à
`GOODWILL_MIN..=GOODWILL_MAX`. Comme `climate` et `dayOfYear`, il n'apparaît
que dans une salle « case » — et, à la différence de `pendingTraders`, il est
**toujours** présent dans une telle salle : il n'a pas de valeur « rien à
faire », le défaut (`DEFAULT_GOODWILL`) est une consigne comme une autre.
Même règle que les autres : l'hôte, et lui seul, émet `Command::SetGoodwill`.

```json
{ "type": "start", "seed": 12345, "width": 128, "height": 128, "tick": 0 }
{
  "type": "start",
  "seed": 2007225770,
  "width": 64,
  "height": 64,
  "tick": 0,
  "climate": { "baseTemperature": -340, "amplitude": 200 },
  "dayOfYear": 1,
  "biome": 2,
  "dayScale": 30,
  "goodwill": [-20, -20, 10]
}
```

**`bundle`** — le message central. Couvre les ticks `from`..`to` **inclus**.
Les ticks sans commande sont **omis** de `ticks` : `"ticks": []` signifie
« avance de `from` à `to` sans rien appliquer », et c'est le cas courant.

```json
{
  "type": "bundle",
  "from": 30,
  "to": 32,
  "ticks": [
    {
      "tick": 30,
      "commands": [
        { "player": 1, "payload": "AQAAAAAFAAAABwAAAA==" },
        { "player": 2, "payload": "Bw==" }
      ]
    }
  ]
}
```

**`request_snapshot`** — envoyé au host seul, pour un joueur qui rejoint.
`forPlayer` vaut `NO_PLAYER` (0), qui n'est jamais un identifiant de joueur,
pour un **snapshot de conservation** dans une salle « case » (§11) : la réponse
doit alors omettre `forPlayer`.

```json
{ "type": "request_snapshot", "forPlayer": 3 }
{ "type": "request_snapshot", "forPlayer": 0 }
```

**`snapshot`** — relayé au joueur qui rejoint, avant le rejeu des bundles.
`frozenTicks` est facultatif et n'apparaît qu'à la **réouverture d'une colonie
gelée** (§11.6) : c'est le temps passé sans personne sur la case, en ticks, que
le premier arrivant rattrape avec une commande d'avance rapide.
`pendingTraders` l'accompagne, facultatif et dans le même cas : les marchands
itinérants passés pendant le sommeil de la colonie (§13). Une réouverture ne
diffuse aucun `start`, c'est donc ce message-là qui porte le compte.

`goodwill` l'accompagne aussi, pour la même raison de plomberie — et pour une
raison de fond, elle, propre à la réputation : c'est la valeur **du joueur**
(§14), pas celle que le sim restauré porte dans `data`. Contrairement au climat
et au calendrier, qu'on se garde bien de réémettre puisque le snapshot les a
déjà, la réputation a continué de vivre dans les **autres** colonies du joueur
pendant que celle-ci dormait.

`biome` accompagne les réouvertures de colonie pour une raison plus modeste :
**l'affichage seul**. Le sim que `data` restaure porte déjà sa carte, donc
aucun client n'a rien à en faire — mais le HUD peut nommer le biome sans
attendre la première frame. `dayScale` l'accompagne pour la même raison, avec
la même règle d'omission à 1 : le sim restauré porte déjà son échelle (elle est
dans le snapshot, `docs/time.md`). Ce sont les deux seuls champs de `snapshot`
qui ne déclenchent aucune commande. `dayScale` a tout de même un effet à la
lecture : il borne `frozenTicks` à `maxFrozenTicks(dayScale)`, soit 864 000
sans lui et 25 920 000 à l'échelle 30. Au-delà, la trame est refusée.

Un `snapshot` **relayé par l'hôte** à un rejoignant en cours de partie (§8) ne
porte ni l'un ni l'autre : le client lit alors l'échelle dans la carte restaurée,
comme le biome dans la première frame.

```json
{ "type": "snapshot", "tick": 1806, "data": "8QIAAAcAAAA=" }
{ "type": "snapshot", "tick": 1806, "data": "8QIAAAcAAAA=", "frozenTicks": 3000 }
{ "type": "snapshot", "tick": 1806, "data": "8QIAAAcAAAA=", "frozenTicks": 3000, "pendingTraders": 1 }
{ "type": "snapshot", "tick": 1806, "data": "8QIAAAcAAAA=", "frozenTicks": 3000, "goodwill": [-45, 12, 55] }
{ "type": "snapshot", "tick": 1806, "data": "8QIAAAcAAAA=", "frozenTicks": 3000, "biome": 2 }
{ "type": "snapshot", "tick": 1806, "data": "8QIAAAcAAAA=", "frozenTicks": 90000, "biome": 2, "dayScale": 30 }
```

**`desync`** — premier écart de hash constaté. Les clés de `hashes` sont des
identifiants de joueur (chaînes, JSON oblige). `outliers` (§7) liste les
joueurs en écart avec la référence, si elle est connue.

```json
{ "type": "desync", "tick": 600, "hashes": { "1": "3f0a1c77b2e94d10", "2": "aa19f0b3c4d55e21" } }
{ "type": "desync", "tick": 600, "hashes": { "1": "aaaa", "2": "zzzz", "3": "aaaa" }, "outliers": [2] }
```

**`resynced`** — une resynchronisation a réussi (§7) : `player` a de nouveau
annoncé, au point de contrôle `tick`, un hash égal à la majorité. Diffusé à
tous ; la salle quitte `desynced` pour `running` si plus personne ne dévie.

```json
{ "type": "resynced", "player": 2, "tick": 900 }
```

**`error`** — message invalide ou action refusée. `code` est stable, `message`
est un texte de diagnostic (français, non destiné à l'affichage brut).

```json
{ "type": "error", "code": "not_host", "message": "seul le host peut démarrer" }
```

Codes émis en v1 (`ERROR_CODES`, liste ouverte : un client ne doit pas exiger
d'appartenir à cette liste) : `bad_message`, `version_mismatch`, `not_joined`,
`already_joined`, `room_full`, `not_host`, `already_running`, `not_running`,
`history_gap`, `no_host`, `host_cannot_resync` (§7 : l'hôte ne peut pas se
resynchroniser sur lui-même), `resync_cooldown` (§7 : resynchronisation déjà
déclenchée récemment pour ce joueur), `bad_command` (commande postcard
illisible ou hors bornes : non relayée, le client
ignore de même, en le signalant, une commande que son sim ne sait pas relire).

## 4. Cycle de vie d'une salle

```
                 join (1er joueur)                 start (host)
   [ pas de salle ] ─────────────▶ [ lobby ] ──────────────────▶ [ running ]
          ▲                            │                              │  ▲
          │ dernier départ             │ join / leave                 │  │ plus aucun déviant
          │ (salle détruite)           ▼                              ▼  │ (resynced, §7)
          └────────────────────── [ lobby ]                     [ desynced ]
                                                                      │
                                          horloge et bundles continuent ;
                                          les déviants non-hôtes sont réparés
                                          automatiquement (§7)
```

En `running`, chaque battement de 50 ms :

```
   scheduler.emitBundle()   →   history.push(bundle)   →   diffusion aux joueurs synchronisés
```

Côté client, la boucle est :

```
   tant que j'ai le bundle du tick courant :
       appliquer les commandes de ce tick (dans l'ordre du bundle)
       step(1)
```

Détails de la vie d'une salle :

- Le **host** est le premier joueur connecté. S'il part, le joueur restant le
  plus ancien le devient et un `players` le diffuse. Les demandes de snapshot
  en cours sont réémises vers le nouveau host.
- **Persistance des salles nommées** : avec `WORLD_STATE_FILE` actif, le relais
  conserve le dernier snapshot reçu de l'hôte (périodique ou pour un rejoignant),
  son tick, la graine, les dimensions et les dates de présence/gel dans le tableau
  `rooms` du fichier commun, désormais en version 5 (versions 1 à 4 relues).
  Les écritures automatiques du fichier commun sont espacées d'au moins
  `ROOM_PERSIST_MS` (30 s) dès qu'il conserve des salles nommées ;
  `SIGINT`/`SIGTERM` forcent la dernière sauvegarde. Au redémarrage ou au dernier
  départ, une salle sauvée est gelée sans horloge (`running`, zéro joueur dans
  `GET /rooms`) ; le premier `join` devient hôte et reçoit `welcome` puis
  `snapshot`, sans nouveau `start`, avec `frozenTicks` calculé jusqu'à sa visite
  depuis l'arrêt ou le dernier départ (dernier checkpoint en cas de crash), selon
  l'heure de jeu du monde (dérivée de `WORLD_DAY_SCALE`, §12.1) et la borne de
  60 jours **de jeu**, elle aussi mise à l'échelle (§11.6). Aucun message ni changement
  client : l'hôte émet déjà l'avance rapide en lockstep. Une salle sans présence
  depuis `ROOM_TTL_HOURS` (72 heures réelles) est oubliée ; une salle occupée
  n'expire pas, une sauvegarde sans visite ne renouvelle pas le TTL. Les salles
  gelées comptent dans `MAX_ROOMS`. Un lobby ou une partie sans snapshot reçu
  disparaît ; les commandes postérieures au snapshot sauvé ne sont pas reprises.
  `WORLD_PERSIST=0` désactive aussi cette conservation. Les salles « case »
  gardent leur cycle et leur horloge monde (§11), sans ce TTL.
  La conservation ignore silencieusement les snapshots aux métadonnées invalides
  (tick et graine entiers sûrs ≥ 0, dimensions entières de 1 à 4096, octets conservés
  plafonnés à 8 388 608, en plus de la limite réseau `MAX_SNAPSHOT_BYTES`) et, à la
  lecture, chaque entrée de salle incohérente est ignorée et journalisée sans
  mettre le fichier commun en quarantaine.
- `start` par un non-host → `not_host`. `start` sur une salle démarrée →
  `already_running`. `command`, `hash`, `snapshot` ou `resync` avant `start` →
  `not_running`.

## 5. La garantie d'ordre

C'est le cœur du lockstep : **tous les clients appliquent la même liste de
commandes, sur le même tick, dans le même ordre**, donc obtiennent le même
état.

1. Une commande reçue pendant que le bundle N est « en cours » est planifiée au
   **premier tick du bundle N+1**, jamais dans un bundle déjà émis. Compté
   depuis le clic : 0 à 50 ms d'attente avant l'émission du bundle N+1, plus le
   temps que la lecture du client atteigne ce bundle, soit un **délai d'entrée
   de 50 à 100 ms** en pratique, aller-retour réseau en plus.
2. À l'intérieur d'un tick, l'ordre est
   `(instant d'arrivée au serveur, playerId croissant, rang d'arrivée)`.
   Le playerId départage deux arrivées à la même milliseconde ; le rang
   d'arrivée garde l'ordre de deux commandes d'un même joueur.
3. Le bundle sérialise cet ordre. Le client applique les commandes **dans
   l'ordre du tableau**, sans les retrier.

Cette logique est dans `Scheduler` (`packages/protocol/src/lockstep.ts`), pure
et sans I/O, et testée directement (`packages/protocol/test/lockstep.test.ts`),
puis de bout en bout avec deux vrais clients WebSocket
(`apps/server/test/server.test.ts`).

Conséquence pour le client : **ne jamais appliquer une commande localement au
moment du clic**. Le clic envoie `command` ; l'effet arrive avec le bundle,
un ou deux bundles plus tard. Ce qui peut être local et immédiat, c'est le
retour visuel non simulé (surbrillance, curseur, aperçu de rectangle).

## 6. Retard et rattrapage

- Le client n'avance le sim que s'il **possède le bundle du tick**. Sans bundle,
  il ne fait qu'afficher : pas d'extrapolation du sim.
- Un client en retard (onglet en arrière-plan, hoquet réseau) reçoit plusieurs
  bundles d'un coup et exécute plusieurs ticks dans la même frame. Le
  rattrapage doit être **borné par frame** (comme la boucle solo de `App.tsx`)
  pour ne pas geler l'affichage, mais **non borné dans le temps** : la file de
  bundles se vide sur plusieurs frames s'il le faut.
- Rappel du plan : un onglet en arrière-plan ne reçoit presque plus de frames.
  En multi, le sim doit tourner dans un Worker cadencé par timer, pas dans
  `requestAnimationFrame`.
- Le serveur n'attend jamais : aucun message ne demande un ralentissement. Un
  client qui n'arrive jamais à suivre finit par accumuler du retard, puis
  par manquer d'historique s'il se reconnecte (voir §8).

## 7. Détection de désync et resynchronisation

- Chaque client envoie `hash { tick, hash }` quand `tick % HASH_EVERY_TICKS === 0`,
  avec la valeur de `WasmSim.hash()` **avant** d'exécuter ce tick.
- Le serveur compare **par tick**, entre les seuls joueurs qui ont annoncé ce
  tick : un joueur en retard n'invente pas un écart, il arrive plus tard.
- Au **premier** écart de chaque épisode, le serveur diffuse
  `desync { tick, hashes }` à tous et passe la salle en `desynced`. Les écarts
  suivants ne redéclenchent pas cette diffusion : `desync` est un signal
  d'alarme, pas un journal (`HashLedger.report`, `packages/protocol/src/lockstep.ts`).

Ce que la v1 signalait sans jamais réparer se répare maintenant, à partir
d'une notion de **majorité** :

```
   3 joueurs annoncent le hash du tick 300 :   alice=AAAA  bob=ZZZZ  carol=AAAA
                                                      │
                                    HashLedger.majorityHash(300) = AAAA
                                    HashLedger.outliers(300)     = [bob]
                                                      │
              desync { tick:300, hashes:{...}, outliers:[bob] } ── diffusé à tous
                                                      │
   bob ≠ hôte ⇒ réparation automatique (sauf cooldown actif)
                                                      │
   serveur ──▶ hôte : request_snapshot { forPlayer: bob }   (comme un rejoignant, §8)
   hôte    ──▶ serveur : snapshot { tick, data, forPlayer: bob }
   serveur ──▶ bob    : snapshot { tick, data }  puis  bundle(tick..) rejoués
                                                      │
   au point de contrôle suivant, bob annonce un hash = majorité
                                                      │
              resynced { player: bob, tick } ── diffusé à tous
   salle : desynced → running (si plus personne ne dévie)
```

- **Majorité** (`HashLedger.majorityHash(tick)` / `outliers(tick)`, purs, sans
  I/O) : dès que **trois hashes ou plus** sont connus pour un tick, la valeur
  qui réunit une **majorité stricte** (plus de la moitié) fait référence ; les
  autres joueurs sont les « déviants » de ce tick. Sans majorité (moins de
  trois hashes connus, ou aucune valeur majoritaire — le cas systématique à
  deux joueurs, faute de pouvoir départager qui a raison), `outliers` est vide.
  À partir de trois joueurs, le champ `desync.outliers` reprend ce calcul ;
  absent du fil quand il est vide (pas de `[]` explicite).
- **Auto-réparation** : à chaque hash reçu (pas seulement le premier écart
  jamais vu), le serveur recalcule la majorité du tick annoncé. Un joueur qui y
  apparaît comme déviant, **s'il n'est pas l'hôte**, déclenche automatiquement
  le même mécanisme que pour un rejoignant (§8) : `request_snapshot { forPlayer }`
  à l'hôte, puis relais du `snapshot` et rejeu des bundles depuis ce tick vers
  le déviant. Bornée à une tentative par déviant et par `RESYNC_COOLDOWN_TICKS`
  (1800 ticks, 30 s) : pas de tempête de `request_snapshot` si la réparation
  précédente n'a pas encore abouti ou si le déviant continue de diverger.
- **Retour à la normale** : un déviant dont le hash concorde de nouveau avec la
  majorité, à un point de contrôle suivant, fait émettre `resynced { player, tick }`
  à tous. La salle quitte `desynced` pour `running` dès que plus personne ne
  dévie.
- **Resynchronisation manuelle** : un client peut envoyer `resync {}` à tout
  moment (salle `running` ou `desynced`, jamais en `lobby` → `error not_running`)
  pour demander explicitement un snapshot frais, sans attendre un point de
  contrôle. Le serveur applique le même mécanisme (`request_snapshot` à l'hôte,
  puis `snapshot` et rejeu). Refusé pour l'hôte lui-même (`error
  host_cannot_resync`) et soumis au même cooldown que l'auto-réparation
  (`error resync_cooldown` si une resynchronisation, automatique ou manuelle,
  vient déjà d'être déclenchée pour ce joueur).
- **Limites, à connaître avant de compter dessus** :
  - **L'hôte fait référence en v1.** Si c'est l'hôte qui a dérivé, il apparaît
    comme déviant dans le calcul de majorité mais n'est **jamais** la cible
    d'une réparation automatique ou manuelle (`host_cannot_resync`) : personne
    ne peut le corriger, puisque tout rattrapage — le sien compris — part de
    son propre état. La salle reste `desynced` indéfiniment dans ce cas ; une
    v2 pourrait faire voter la majorité (n'importe quel joueur majoritaire
    devient la source d'un snapshot), mais cela suppose que les clients
    sachent produire un snapshot sur demande, pas seulement l'hôte.
  - **À deux joueurs**, la salle compare les deux hashes du même tick et
    prend l’hôte comme référence. En cas d’écart, elle signale l’invité
    dans `outliers` et demande automatiquement un snapshot à l’hôte.
    Un contrôle ultérieur concordant réarme l’alerte pour le prochain écart.
    Les contrôles déjà traités sont ignorés. Cette convention suppose
    un hôte fiable, sans moyen de déterminer lequel des deux a raison.
  - Un joueur en cours de resynchronisation ne reçoit plus de bundles
    (`synced = false`, exactement comme un rejoignant) jusqu'à ce que le
    snapshot et le rejeu soient reçus : un déviant qui reste longtemps sans
    réponse de l'hôte reste visible dans `deviating` jusqu'à expiration du
    cooldown, qui retente alors.

### Ce dont le client aura besoin

- Afficher `desync` dans le HUD dès réception (la partie n'est plus fiable,
  mieux vaut le dire que laisser deux colonies diverger en silence), avec le
  détail de `outliers` s'il est présent.
- Si son propre `playerId` figure dans `outliers` d'un `desync` (ou d'un appel
  ultérieur à `resync` par clic sur un bouton « Resynchroniser » du bandeau) :
  attendre le `snapshot` de resynchronisation exactement comme un rejoignant —
  `WasmSim.restore(data)` puis rejeu des bundles reçus ensuite. Comme le sim
  est restauré à un tick **supérieur ou égal** au tick courant du client (le
  snapshot vient de l'état actuel de l'hôte, pas d'un point dans le passé), le
  `LockstepClient` doit accepter un `snapshot` **en cours de partie**, pas
  seulement à la connexion initiale d'un rejoignant : vérifier que
  `resetTo(tick)` (déjà utilisé pour un rejoignant) vide bien la file de
  bundles déjà appliqués avant de repartir de ce tick, sans quoi d'anciens
  bundles seraient rejoués sur le nouvel état.
- Retirer le bandeau de désynchronisation dès réception d'un `resynced` dont
  `player` est son propre `playerId`. Si la salle reste `desynced` (hôte
  déviant, ou égalité à quatre), garder le bandeau et proposer le
  bouton manuel plutôt que de le retirer sur la seule foi du temps qui passe.
- Traiter `host_cannot_resync` et `resync_cooldown` comme des refus muets ou
  quasi muets (griser le bouton un instant), pas des erreurs bloquantes.

## 8. Rejoindre en cours

Ce mécanisme est **réutilisé tel quel** par la resynchronisation d'un déviant
(§7, automatique ou manuelle) : côté serveur, un déviant est traité exactement
comme un joueur qui rejoint (`synced = false`, `request_snapshot` à l'hôte,
puis `snapshot` et rejeu depuis ce tick), et non un fondu qui repart de zéro —
lui seul récupère un `snapshot` et se resynchronise, sans que la salle ni les
autres joueurs ne soient affectés.

```
   carol                    serveur                     alice (host)
     │  join                   │                            │
     ├────────────────────────▶│                            │
     │  welcome (running, seed) │                            │
     │◀────────────────────────┤  request_snapshot(carol)   │
     │                         ├───────────────────────────▶│
     │        (aucun bundle)   │  snapshot(tick, data)      │
     │                         │◀───────────────────────────┤
     │  snapshot(tick, data)   │                            │
     │◀────────────────────────┤                            │
     │  bundle(tick..) rejoués │                            │
     │◀────────────────────────┤                            │
     │  flux courant           │                            │
     │◀────────────────────────┤                            │
```

- Le joueur qui rejoint ne reçoit **aucun bundle** avant son snapshot : le
  serveur ne l'inclut dans la diffusion qu'une fois synchronisé. Il n'y a donc
  rien à mettre en file d'attente côté client.
- `snapshot.tick` est le **prochain tick à exécuter** (donc le nombre de ticks
  déjà appliqués). Après `WasmSim.restore(data)`, le client est exactement à ce
  tick.
- Le serveur rejoue ensuite tous les bundles dont `to >= snapshot.tick`, dans
  l'ordre d'émission, puis branche le joueur sur le flux courant. Le premier
  bundle rejoué peut commencer avant `snapshot.tick` : le client **ignore les
  ticks déjà appliqués** de ce bundle (comparer `ticks[].tick` à son propre
  tick courant).
- Les commandes que le joueur envoie avant d'être synchronisé ne sont pas
  perdues : elles sont planifiées normalement et lui reviennent avec le rejeu.

**Limites**, à connaître avant de compter dessus :

- L'historique est borné à `MAX_HISTORY_BUNDLES` bundles, soit 2000 × 50 ms =
  **100 secondes**. Si le host fournit un snapshot dont le tick est plus vieux
  que le plus ancien bundle conservé, le rattrapage serait incomplet : le
  serveur répond `error history_gap` au joueur concerné, qui reste
  désynchronisé et doit **redemander un snapshot** (le plus simple en v1 : se
  reconnecter). En pratique le host snapshotte à son tick courant, le cas
  n'arrive que si le host est lui-même très en retard.
- Le snapshot vient du **host**, pas du serveur : si le host est désynchronisé,
  le joueur qui rejoint hérite de l'état du host. C'est assumé en v1 (le
  serveur ne simule pas et ne peut pas arbitrer).
- Le snapshot d'une carte 128² fait plusieurs centaines de kilo-octets, gonflés
  d'un tiers par le base64. C'est le premier candidat au passage en binaire.
- Il n'y a pas de reprise de salle **hors monde** : si tout le monde part, la
  salle disparaît. Une salle « case », elle, rouvre depuis son dernier
  snapshot conservé (§11).
- Ces mêmes limites s'appliquent à une resynchronisation (§7) : un déviant peut
  lui aussi recevoir `error history_gap` si l'hôte snapshotte un tick trop
  vieux (en pratique il snapshotte son tick courant, comme pour un rejoignant),
  et hérite pareillement de l'état de l'hôte si celui-ci est lui-même déviant —
  d'où la règle « l'hôte ne se resynchronise jamais sur lui-même » du §7.

## 9. Migration binaire prévue

Le JSON de la v1 est un choix de lisibilité (on peut lire une session dans
l'inspecteur réseau), pas de performance. Le coût réel : un bundle vide fait
~44 octets, soit ~0,9 ko/s par client ; un snapshot est gonflé de 33 %.

Le passage aux trames binaires est déjà cadré par le protocole :

1. `PROTOCOL_VERSION` passe à 2, `join.protocol` fait le tri : un serveur peut
   accepter les deux versions le temps d'une transition.
2. Les trames binaires WebSocket (`ArrayBuffer`) sont réservées aux messages à
   charge : `bundle`, `command`, `snapshot`. Le contrôle (`join`, `welcome`,
   `players`, `start`, `desync`, `error`, heartbeat) peut rester en JSON texte
   sans coût mesurable — le type de la trame (texte ou binaire) suffit à
   distinguer les deux chemins.
3. Cadrage proposé : `u8` type de message, puis pour un bundle `u32 from`,
   `u8 tickCount`, et par tick `u8 delta` depuis `from`, `u8 commandCount`,
   puis par commande `u8 player`, `u16 length`, les octets bruts. Les charges
   sont déjà des octets : rien à convertir, le base64 disparaît.
4. Seuls `encodeMessage` / `decodeMessage` changent. Les types de `messages.ts`
   et toute la logique de `lockstep.ts` sont indépendants du cadrage — c'est
   pour cela qu'ils ne manipulent que des `Uint8Array`.

## 10. Intégration côté sim-wasm (livrée le 2026-09-05)

> Réalisée : encodeurs `WasmSim.encode_*`, `apply_encoded`, `pending_len` dans
> `crates/sim-wasm` ; côté client `apps/client/src/net/LockstepClient.ts` (logique pure,
> testée contre le vrai serveur dans `apps/client/test/lockstep.test.ts`),
> `apps/client/src/sim/commands.ts`, lobby et mode multi dans `App.tsx`. Le texte ci-dessous
> est la spécification d'origine, conservée comme référence.


Le client ne peut pas se brancher sur ce protocole avec l'API actuelle de
`WasmSim` : les méthodes typées (`move_to`, `designate`, …) poussent directement
dans la file `pending` du sim local. En multi, il faut **encoder sans appliquer**,
envoyer, puis **appliquer ce que le serveur renvoie**.

Ce qui existe déjà et suffit tel quel :

- `step(n)` — avancer le sim. En multi, appeler **`step(1)` par tick**, après
  avoir appliqué les commandes de ce tick. Ne pas utiliser `step(n)` avec `n > 1`
  pour rattraper un bundle qui contient des commandes : `step` n'applique la
  file qu'au premier de ses `n` ticks.
- `snapshot() -> Vec<u8>` et `restore(bytes) -> WasmSim` — exactement ce que
  demandent `snapshot` et le rejoint en cours. `SimHandle.restore` existe déjà
  côté client.
- `hash() -> String` — la valeur à envoyer dans `hash`.
- `tick() -> f64` — pour savoir quel tick on est en train d'exécuter.

Ce qui manque, à ajouter dans `crates/sim-wasm/src/lib.rs` (le sim lui-même
n'a rien à changer : `Command` dérive déjà `Serialize`/`Deserialize` et
`postcard` est déjà une dépendance) :

1. **Un encodeur par commande**, qui renvoie les octets sans toucher à l'état.
   Des fonctions **associées** (statiques, sans `&self`) : le client doit pouvoir
   encoder avant même d'avoir un sim, et l'encodage ne dépend d'aucun état.
   Une par variante de `sim::Command`, avec les mêmes paramètres que la méthode
   typée correspondante :

   | Commande | Signature attendue |
   |---|---|
   | `Command::MoveTo` | `encode_move_to(pawn: u32, x: u32, y: u32) -> Vec<u8>` |
   | `Command::Designate` | `encode_designate(kind: u8, x0: i32, y0: i32, x1: i32, y1: i32) -> Vec<u8>` |
   | `Command::SetZone` | `encode_set_zone(zone: u8, x0: i32, y0: i32, x1: i32, y1: i32) -> Vec<u8>` |
   | `Command::Build` | `encode_build(kind: u8, material: u8, x0: i32, y0: i32, x1: i32, y1: i32) -> Vec<u8>` |
   | `Command::CancelBuild` | `encode_cancel_build(x0: i32, y0: i32, x1: i32, y1: i32) -> Vec<u8>` |
   | `Command::Attack` | `encode_attack(pawn: u32, target: u32) -> Vec<u8>` |
   | `Command::TriggerRaid` | `encode_trigger_raid() -> Vec<u8>` |
   | `Command::Nop` | `encode_nop() -> Vec<u8>` (utile pour tester le lockstep sans gameplay) |

   Corps type : `postcard::to_allocvec(&sim::Command::MoveTo { pawn, x, y }).expect(…)`.
   Toute commande ajoutée plus tard (priorités de travail, bills de cuisine…)
   doit venir avec son `encode_*` dans le même commit, sinon elle est
   injouable en multi.

2. **`apply_encoded(&mut self, bytes: &[u8]) -> Result<(), JsError>`** — décode
   une `Command` postcard et la pousse dans `pending`, exactement comme le font
   les méthodes typées. Erreur explicite si les octets sont invalides : c'est
   la seule frontière où des octets venus du réseau entrent dans le sim.
   Le déterminisme impose que des octets identiques donnent la même `Command`
   chez tous les clients — c'est le cas, postcard est un format canonique
   pour un même schéma, à condition que tous les clients tournent **le même
   binaire WASM** (à vérifier au `join`, par exemple en comparant le hash d'un
   sim neuf de mêmes paramètres).

3. Facultatif mais utile : **`pending_len() -> usize`** pour vérifier en test
   que la file a bien été vidée par `step(1)`, et **`encode_command_count()`**
   ou une constante de version de schéma des commandes si l'on veut détecter un
   client qui n'a pas le même jeu de commandes.

Enchaînement attendu côté client, une fois ces ajouts faits :

```ts
// À la réception d'un bundle : on ne saute jamais un tick.
for (let tick = bundle.from; tick <= bundle.to; tick += 1) {
  if (tick < sim.tick) continue;                 // déjà appliqué (rejeu)
  for (const c of commandsOf(bundle, tick)) {    // ordre du bundle, tel quel
    sim.applyEncoded(c.payload);
  }
  sim.step(1);
  if (sim.tick % HASH_EVERY_TICKS === 0) {
    socket.send(encodeMessage({ type: "hash", tick: sim.tick, hash: sim.hash() }));
  }
}
```

Ce que le client doit encore construire par-dessus (hors périmètre de ce
document) : le Worker qui porte le sim, la file de bundles, l'écran de lobby,
et le basculement solo/multi dans `App.tsx`.

## 11. Monde (phase 4, première tranche)

Le serveur devient autorité sur un **globe partagé** : une case du globe est
une colonie possible, et chaque case occupée a **sa** salle lockstep, avec les
règles des sections 1 à 10. Tout ce qui suit s'ajoute au protocole existant
sans le modifier : le mode « salle simple » (`join { room: "demo" }`) continue
de fonctionner à l'identique.

Le globe lui-même — géométrie, biomes, itinéraires — est `packages/world`, voir
`docs/world.md`.

### 11.1 Le globe : `GET /world`

Le serveur génère le globe **une fois** au démarrage, à partir de deux
variables d'environnement, et sert son `WorldWire` sérialisé :

| variable | défaut | rôle |
|---|---|---|
| `WORLD_SEED` | 1 | graine du globe |
| `WORLD_SUBDIVISIONS` | 4 | 4 = 2 562 cases (5 = 10 242, la cible de production) |

```
GET /world
→ 200 { "seed": 1, "subdivisions": 4, "generatedAt": 1757000000000, "wire": { … } }
   Content-Encoding: gzip          (si le client l'accepte)
   ETag: "world-1-1-4"             (version du format, graine, subdivision)
   Cache-Control: public, max-age=3600
   Vary: Accept-Encoding
```

- Le client **ne régénère jamais** le globe : `Math.sin` et consorts ne sont pas
  normalisés au bit près en JavaScript, deux moteurs ne verraient pas la même
  carte (`docs/world.md` §6). Il télécharge, il désérialise avec
  `deserializeWorld`, il affiche.
- L'ETag ne dépend que de ce qui détermine le globe. Un `If-None-Match` qui
  correspond donne un `304` : le globe ne change pas, un client n'a à le
  télécharger qu'une fois. Le corps gzippé et le corps brut partagent le même
  ETag, d'où le `Vary`.
- Le corps est calculé à la première demande puis gardé en mémoire (2,8 Mo de
  JSON, 650 Ko gzippés à la subdivision 5).
- `GET /health` annonce le même globe :
  `world: { seed, subdivisions, tiles, settlements }`. C'est le contrôle de
  cohérence le moins cher entre un client et un serveur.

### 11.2 Identité, cases et salles

- **L'identité d'un joueur est un jeton**, pas son nom. Il n'y a toujours pas
  de compte ni de mot de passe, mais on ne se fait plus reconnaître en tapant
  simplement le bon nom :
  - `world_join` sans `token` : le serveur crée un nouveau joueur — une clé
    publique et stable (`playerKey`, un uuid) et un jeton secret (32 octets
    aléatoires, encodés en base64url) — et renvoie les deux dans
    `world_welcome`, **une seule fois** : c'est au client de les conserver
    (`localStorage`, par serveur) et de renvoyer le jeton dans son prochain
    `world_join`.
  - `world_join` avec un `token` connu : le joueur est reconnu, quel que soit
    le `name` envoyé — qui n'est plus qu'un **libellé**, mis à jour librement à
    chaque connexion (deux appareils du même joueur peuvent afficher des noms
    différents sans se marcher dessus).
  - `world_join` avec un `token` inconnu (perdu, effacé, ou d'un autre
    serveur) : `world_error { code: "bad_token" }` puis fermeture de la
    connexion. Il n'y a pas de compte de secours — un jeton perdu est une
    identité perdue, et donc les colonies qui allaient avec.
  - Le jeton n'est **jamais** journalisé, jamais renvoyé à un autre joueur, et
    comparé côté serveur en **temps constant** (`crypto.timingSafeEqual`) :
    une tentative de deviner un jeton ne doit rien apprendre de la durée de la
    comparaison.
  - Les colonies (`Settlement.owner`) et les caravanes (`Caravan.owner`)
    réfèrent désormais la **clé** du joueur, jamais son nom. `ownerName` porte
    le nom d'affichage courant, résolu par le serveur à chaque diffusion — il
    peut changer d'un message à l'autre (le joueur s'est reconnecté sous un
    autre nom), `owner` jamais. La table complète des joueurs déjà vus par le
    monde, avec qui est en ligne, est diffusée par `world_welcome` et
    `world_players` (`WorldPlayerInfo`, §11.5).
  - Cette identité ne couvre que le **monde** : la salle (`join { room, name }`,
    §3) n'en sait rien et n'a pas changé — voir la fin de cette section.
- **Une colonie par case**, au plus. Un joueur peut en fonder plusieurs.
- Une colonie ne se pose que sur une case **terrestre**, au sens de
  `movementCost(biome) !== null` : tout sauf l'océan, la banquise comprise.
- La salle d'une case s'appelle **`tile-<id>`**, avec l'identifiant écrit sans
  zéro devant (`tile-0`, `tile-2561`). Ce préfixe est **réservé** : un `join`
  sur `tile-<id>` d'une case non colonisée est refusé par
  `error not_settled`, on ne squatte pas le nom d'une future colonie. Le client
  tient toute `error` reçue avant `welcome` pour un refus : il ferme la connexion
  et affiche la raison, sauf `room_full` au retour d'une coupure : notre ancienne
  place peut l'occuper jusqu'à 20 s, il réessaie donc trente fois au plus.
- La **graine de carte d'une case est imposée par le serveur** :
  `mix(WORLD_SEED, tileId)` sur 32 bits, déterministe. Deux visites de la même
  case donnent la même carte, et le serveur n'a rien à stocker pour la
  retrouver. Dans une salle « case », le `seed` du `start` de l'hôte est
  **ignoré** et c'est la graine de la case qui est diffusée ; `width` et
  `height` restent au choix de l'hôte.
- Le relais de salle (`join { room, name }`, §3) **ne change pas** : `name` y
  reste un simple libellé, sans jeton ni vérification — deux joueurs de la
  même salle peuvent toujours porter le même nom, ça n'a jamais eu
  d'importance à ce niveau. L'**autorité d'appartenance** (qui possède quelle
  colonie ou quelle caravane) est entièrement côté monde, avant même d'entrer
  dans une salle ; la salle elle-même n'a jamais eu la notion de propriétaire.

### 11.3 Cycle de vie

```
   world_join ──▶ [ dans le monde ]  ── settle ──▶ settled { room, seed }
                        │  ▲                │                  │
                        │  │ world_settlements (diffusé)       │
                   visit│  │                                   │
                        ▼  │                                   ▼
                  settled { room, seed } ────────────▶ join { room }   (§3)
                                                              │
   world_leave ◀── [ dans le monde ] ◀── (la salle vit sa vie lockstep)
                                                              │
        ┌── salle vide : détruite, snapshot conservé ◀─────────┘
        │
        └──▶ retour (visit ou propriétaire) : la salle rouvre en `running`,
             au tick du snapshot conservé
```

Une connexion peut être dans le monde, dans une salle, ou les deux : le
`world_join` ne remplace pas le `join`, il le précède. Les identifiants de
joueur du monde (`world_welcome.playerId`) et de salle (`welcome.playerId`)
sont **indépendants**.

### 11.4 Messages, client → serveur

**`world_join`** — entrer dans le monde, sans salle. `protocol` se comporte
comme celui de `join`. `token`, absent au premier contact, est ce qui
identifie un joueur reconnu (§11.2) ; `name` est toujours envoyé, mais n'est
qu'un libellé une fois un jeton en jeu.

```json
{ "type": "world_join", "name": "alice", "protocol": 2 }
```

Reconnexion, jeton en poche — le nom peut différer, ça n'a pas d'importance :

```json
{ "type": "world_join", "name": "alice (mobile)", "protocol": 2, "token": "8f2e…c1" }
```

Un second `world_join` sur la même connexion répond `error already_joined`, et
une version incompatible `error version_mismatch` suivi d'une fermeture —
comme pour `join`. Un `token` qui ne correspond à aucun joueur connu répond
`world_error { code: "bad_token" }` puis ferme la connexion — pas de compte de
secours (§11.2). Toutes les autres actions de monde refusées répondent
`world_error`.

**`settle`** — fonder une colonie sur une case libre et terrestre.

```json
{ "type": "settle", "tile": 1732 }
```

**`visit`** — demander la salle et la graine d'une case déjà colonisée, en
invité. Ne change rien à l'état du monde.

```json
{ "type": "visit", "tile": 1732 }
```

**`abandon`** — rendre une de ses cases. Son snapshot conservé est oublié ; une
salle encore peuplée n'est pas fermée pour autant.

```json
{ "type": "abandon", "tile": 1732 }
```

**`world_leave`** — quitter le monde sans fermer la connexion (ni la salle).

```json
{ "type": "world_leave" }
```

### 11.5 Messages, serveur → client

**`world_welcome`** — réponse à `world_join`. Le globe n'est **pas** dedans :
il se télécharge par `GET /world`. `world` sert à vérifier qu'on parle du même.

`playerKey` est l'identité **publique** et stable du joueur : c'est elle qui
apparaît dans `settlements[].owner` et `caravans[].owner`, à conserver pour se
retrouver dans ses propres colonies. `token` n'apparaît **qu'à la création**
d'un nouveau joueur (`world_join.token` absent, ou inconnu — dans ce dernier
cas c'est `world_error { code: "bad_token" }` qui répond, pas ce message) : à
conserver côté client (`localStorage`, par serveur), jamais rejoué à une
reconnexion reconnue. `playerId`, lui, n'a rien d'une identité : un simple
compteur de connexion remis à zéro à chaque redémarrage, qui ne sert qu'à
`request_snapshot.forPlayer` (§8) — à ne pas confondre avec `playerKey`.

```json
{
  "type": "world_welcome",
  "playerId": 2,
  "playerKey": "3f9c1a2e-...-b2",
  "name": "bob",
  "settlements": [
    {
      "tile": 1732,
      "owner": "8a1b2c3d-...-e4",
      "ownerName": "alice",
      "room": "tile-1732",
      "seed": 2007225770,
      "createdAt": 1757000000000
    }
  ],
  "players": [
    { "key": "8a1b2c3d-...-e4", "name": "alice", "online": true },
    { "key": "3f9c1a2e-...-b2", "name": "bob", "online": true }
  ],
  "world": { "seed": 1, "subdivisions": 4, "tiles": 2562 }
}
```

Réponse à un **nouveau** joueur (pas de `token` connu) — le seul cas où
`token` est présent :

```json
{
  "type": "world_welcome",
  "playerId": 3,
  "playerKey": "9d4e5f60-...-a1",
  "name": "carol",
  "token": "6UZ0y9F1qk…3aXw",
  "settlements": [],
  "players": [ … ],
  "world": { "seed": 1, "subdivisions": 4, "tiles": 2562 }
}
```

**`world_settlements`** — diffusé à tous les joueurs du monde à chaque
fondation et à chaque abandon. Liste complète, triée par case : le client
remplace la sienne, il n'y a pas de delta. `owner` est la clé du joueur,
`ownerName` son nom d'affichage résolu à l'instant de la diffusion — il peut
changer d'un message à l'autre, `owner` jamais.

```json
{ "type": "world_settlements", "settlements": [ … ] }
```

**`world_players`** — diffusé à chaque arrivée, à chaque départ et à chaque
renommage. Contrairement à `world_settlements`, ce n'est **pas** limité aux
joueurs présentement connectés : tout joueur déjà vu par le monde y figure,
`online` distingue qui est là.

```json
{
  "type": "world_players",
  "players": [
    { "key": "8a1b2c3d-...-e4", "name": "alice", "online": true },
    { "key": "3f9c1a2e-...-b2", "name": "bob", "online": false }
  ]
}
```

**`settled`** — où aller pour jouer une case. Envoyé à l'auteur d'un `settle`
réussi **et** d'un `visit` réussi. Le client enchaîne avec
`join { room, name }` sur la même connexion.

```json
{ "type": "settled", "tile": 1732, "room": "tile-1732", "seed": 2007225770 }
```

**`world_error`** — refus d'une action de monde. Distinct de `error` pour que
le client puisse router les deux séparément : `error` parle de la salle et du
transport, `world_error` de la carte du globe.

```json
{ "type": "world_error", "code": "occupied", "message": "la case 1732 est déjà colonisée" }
```

Codes (`WORLD_ERROR_CODES`, liste ouverte comme `ERROR_CODES`) :

| code | quand |
|---|---|
| `bad_tile` | case hors du globe |
| `not_land` | case sous l'eau |
| `occupied` | case déjà colonisée (`settle`) |
| `not_settled` | case libre alors qu'il fallait une colonie (`visit`, `abandon`) |
| `not_owner` | colonie fondée par quelqu'un d'autre (`abandon`) |
| `not_in_world` | action de monde avant `world_join` |
| `bad_token` | `world_join.token` ne correspond à aucun joueur connu (§11.2) |

### 11.6 Snapshots de conservation

Une colonie doit survivre au départ de ses joueurs. Le serveur ne simule pas :
le seul état existant est celui des clients, donc il le leur demande.

```
   hôte                         serveur
     │   (salle « case » en jeu)   │
     │◀── request_snapshot ────────┤  tous les SNAPSHOT_EVERY_TICKS (1800) ticks
     │      { forPlayer: 0 }       │
     ├─── snapshot { tick, data } ▶│  sans forPlayer
     │                             │  → WorldState.snapshots["tile-1732"]
```

- `forPlayer: 0` (`NO_PLAYER`) veut dire « personne » : ce snapshot n'est pas
  un rattrapage. Les identifiants de joueur commencent à 1.
- La réponse doit **omettre** `forPlayer`. Un snapshot de conservation n'est
  diffusé à personne ; il sert quand même les rejoignants encore en attente,
  exactement comme en salle simple (§8) — c'est le même état.
- Un snapshot plus ancien que celui déjà conservé est ignoré, et un snapshot
  pour une case **sans colonie** aussi : si le propriétaire abandonne pendant
  qu'on y joue, la partie en cours se termine mais n'écrit plus rien, et le
  prochain occupant de la case repart d'une carte neuve.
- **Réouverture** : quand la salle se vide elle est détruite comme les autres,
  mais le snapshot reste. Au retour du propriétaire ou d'un visiteur, la salle
  est recréée directement en `running`, à partir du snapshot : le premier
  arrivant reçoit son `welcome` (`state: "running"`, `tick`, `seed` de la case,
  `width`/`height` du snapshot) puis `snapshot { tick, data, frozenTicks? }`,
  et les bundles reprennent à ce tick. **Aucun hôte n'est sollicité et il n'y a
  rien à rejouer** : l'historique repart de zéro à ce tick.
- Sans snapshot connu (colonie toute neuve), la salle s'ouvre en `lobby` et
  l'hôte fait `start` normalement — avec la graine de la case.

**Le temps gelé et son rattrapage.** Le monde, lui, a continué de tourner
pendant l'absence (§12.1). À la réouverture, la colonie rattrape ce temps de
façon **abstraite** : pas en rejouant les ticks, mais en appliquant des
formules à l'état (croissance des plants, repousse, péremption, cicatrisation,
échéances du storyteller décalées), comme RimWorld le fait de ses cartes
déchargées. Le sim s'en charge dans `Command::FastForward { ticks }`
(`crates/sim/src/fastforward.rs`) ; le serveur, lui, ne fait que compter le
temps.

```
   (la salle se vide)                                   (quelqu'un revient)
        │                                                       │
   savedAtHours = worldHours()          frozenTicks = round(
        │                                 (worldHours() − savedAtHours) × 600 × K)
        ▼                                                       ▼
   snapshot conservé  ────────── heures de jeu du monde ────▶ snapshot { tick, data, frozenTicks }
                                                                │
                                          restore(data) puis, en PREMIÈRE
                                          commande : FastForward { frozenTicks }
```

- Chaque snapshot de conservation est daté **en heures de jeu du monde**
  (`savedAtHours`, l'horloge de §12.1), en plus de sa date réelle `savedAt`.
- `frozenTicks` = `round((worldHours() − savedAtHours) × ticksPerHour(K))`, K
  étant l'échelle du jour du monde et `ticksPerHour(1) = 600` (`TICKS_PER_DAY =
  14 400` ticks pour un jour de carte, divisés par 24 heures de monde). Le champ
  est **borné à 60 jours à cette échelle** (`maxFrozenTicks(K)`, la même borne
  que `sim::MAX_FAST_FORWARD` mise à l'échelle) et **omis quand il vaut 0**. Le
  client valide avec la même borne, lue dans `snapshot.dayScale` : à l'échelle
  30, cinq heures réelles d'absence font déjà 1 080 000 ticks.
- Un snapshot **sans `savedAtHours`** — relu d'un fichier écrit avant cette
  tranche — ne donne aucune avance rapide : mieux vaut une colonie qui reprend
  où elle en était qu'un rattrapage inventé.
- **Le serveur ne fait rien de plus.** Il ne simule pas, donc il ne peut pas
  appliquer l'avance rapide : c'est le premier arrivant — qui est l'hôte de la
  salle rouverte — qui, après `WasmSim.restore(data)`, émet
  `encode_fast_forward(frozenTicks)` **une seule fois**, en première commande.
  Elle revient dans un bundle et tous les clients l'appliquent au même tick,
  comme n'importe quel ordre : le rattrapage est dans le lockstep, pas à côté.
- L'horloge du monde s'arrête quand le serveur s'éteint (§12.1) : un
  redémarrage ne vieillit donc pas les colonies gelées, il reprend le compte.
- **Le tick du lockstep n'est pas celui du sim.** L'avance rapide fait sauter le
  compteur interne du sim de `frozenTicks` d'un coup, alors que la salle, elle,
  continue de numéroter ses ticks un par un. Tout ce qui part sur le fil —
  `snapshot.tick`, `hash.tick` — reste donc le **tick de la salle** (le
  `nextTick` du `LockstepClient`), jamais `WasmSim.tick()`. L'écart entre les
  deux est identique chez tous les clients, puisqu'ils appliquent la même
  commande au même tick : le hash reste comparable.

**Le climat, hérité une fois.** Une colonie neuve (pas de snapshot connu, donc
un `start` en bonne et due forme, §3.2) hérite du climat de sa case du globe :
`climateForTile` (`@rimlike/world`, `docs/world.md` §7) le calcule depuis la
température et la latitude de la case, et le `start` diffusé porte ce climat
(`climate`). Ce n'est qu'une **information** : imposer le climat au sim passe
par une commande, exactement comme l'avance rapide.

**Le biome, hérité à la construction.** La même colonie neuve hérite du biome
de sa case (`biome` dans le `start`, §3.2) — et celui-là ne passe **pas** par
une commande, contrairement aux deux autres. Le sim fixe la composition de sa
carte à la construction (`WasmSim.new_in_biome(seed, w, h, biome)`), et il n'y a
pas de `Command::SetBiome` : appliquée après le premier tick, elle rendrait une
autre carte, donc un autre état, donc une désynchronisation. Chaque client lit
donc le champ et construit son sim avec, hôte comme invité — c'est le seul
champ de `start` que tout le monde utilise, et pour cette raison il n'y a rien
à sérialiser en ordre : le déterminisme vient de ce que tous partent de la même
graine **et** du même biome. Sur une réouverture, le sim restauré porte déjà sa
carte ; `snapshot.biome` n'existe alors que pour l'affichage (§3.2).

**Le calendrier, hérité une fois.** La même colonie neuve hérite aussi du jour
de l'année du **monde** : `worldDayOfYear(worldState.clock.hours())`
(`@rimlike/protocol`, §12.1) le déduit de l'horloge de jeu au moment de la
fondation, et le même `start` diffusé porte ce jour (`dayOfYear`). Sans lui,
toutes les colonies d'un globe partiraient au printemps, jour 0 — deux
colonies fondées à des mois d'écart sur le globe se retrouveraient
calendairement identiques, alors que le monde, lui, a tourné. Comme `climate`,
ce n'est qu'une **information** : imposer le jour au sim passe par
`Command::SetCalendar` (`crates/sim/src/climate.rs`), une commande comme une
autre.

```
   hôte                                              serveur
     │◀── start { seed, …, biome, climate, dayOfYear }┤  colonie neuve, salle « case »
     │    (construit son sim **avec le biome**,       │
     │     climat et calendrier par défaut du sim)    │
     ├─── encode_set_climate(climate) ────────────────▶│  1ʳᵉ commande, une seule fois
     ├─── encode_set_calendar(dayOfYear) ─────────────▶│  2ᵉ commande, une seule fois
     │        (repartent dans des bundles,             │
     │         appliquées par tous aux mêmes ticks)     │
```

- **L'hôte, et lui seul**, encode et émet `Command::SetClimate`
  (`encode_set_climate`) puis `Command::SetCalendar` (`encode_set_calendar`,
  `docs/PLAN.md`/`AGENTS.md`, table des contrats) en **première et deuxième
  commandes** après ce `start`, chacune une seule fois. Deux clients qui les
  émettraient chacun feraient dériver le climat ou le calendrier de la colonie
  vers celui qui gagne la course, silencieusement — ce sont des commandes à
  faire une fois, jamais des opérations locales, la même règle que
  `FastForward` ci-dessous.
- **Ordre si les trois s'appliquent** : `SetClimate` **puis** `SetCalendar`
  **puis** `FastForward` **puis** `SetGoodwill` (§14) — le climat et le
  calendrier d'abord, l'avance rapide ensuite, parce qu'elle fait tourner des
  formules de rattrapage (croissance, péremption…) qui dépendent de la
  température et donc de la saison, pas l'inverse ; la réputation **après**
  l'avance rapide, parce que celle-ci adoucit les rancunes d'un point par jour
  (`sim::factions::FADE_PER_DAY`) et que la valeur imposée est déjà à jour à
  l'instant présent — la laisser revieillir la compterait deux fois ; entre les
  deux premières, l'ordre ne change rien au résultat
  (deux champs indépendants de `Sim`) mais en fixe un pour ne rien laisser
  d'implicite. Avec l'implémentation actuelle, ce cas ne se produit pas :
  `start` (colonie neuve) et `restore` (réouverture, `frozenTicks`) sont
  mutuellement exclusifs, une salle ne prenant jamais les deux chemins à la
  fois. L'ordre est documenté ici pour ne rien laisser d'implicite si ça
  change un jour.
- **Sur une réouverture, `start` n'est pas envoyé** (voir plus haut) : donc ni
  `SetClimate` ni `SetCalendar` ne sont émis, seulement `FastForward` s'il y a
  du temps gelé, puis `SetGoodwill` (§14 — la seule des trois consignes qui,
  elle, se réémet à la réouverture, parce qu'elle vient du **joueur** et non de
  la case). Ni le climat ni le calendrier n'ont besoin d'être réémis — et
  **`snapshot` ne gagne aucun champ symétrique à `start`** pour eux : `Command::SetClimate`
  et `Command::SetCalendar` modifient des champs persistants de `Sim`
  (`climate::Climate` et `calendar_offset_days`, sérialisés par serde comme le
  reste de l'état, `crates/sim/src/climate.rs`), donc le sim restauré depuis le
  snapshot les porte déjà. Contrairement à `frozenTicks`, qui déclenche une
  commande précisément parce que le serveur ne simule pas le temps écoulé
  pendant l'absence, il n'y a ici **aucune action requise** côté client à la
  réouverture — d'ailleurs `frozenTicks` fait à lui seul tout le travail de
  rattrapage du calendrier : `Command::FastForward` avance le tick du sim
  exactement du temps gelé (`frozenTicks = round(heures écoulées × 600)`, et
  `TICKS_PER_DAY = 14 400 = 24 × 600` : une heure de jeu gelée avance le
  calendrier de la colonie d'exactement une heure de calendrier, pas plus, pas
  moins), et `day_of_year()`/`season()` en étant des fonctions du tick, le
  calendrier de la colonie rattrape très exactement les jours passés sans
  personne, sans le moindre `SetCalendar` supplémentaire — aucun autre
  décalage ne s'introduit pendant que la carte est gelée. (Le calendrier d'une
  carte **activement jouée**, lui, avance à son propre rythme — quatre minutes
  réelles par jour, indépendant de celui du monde — exactement comme il l'a
  toujours fait pour l'heure du jour et la météo ; seuls la fondation et le
  gel/dégel le recalent sur l'horloge du monde, jamais le jeu en continu.) Un
  champ purement informatif dupliquerait un état déjà présent dans `data`,
  avec le risque qu'il en diverge un jour (par exemple si le climat ou le
  calendrier devenaient un jour modifiables en cours de partie par un autre
  biais que la fondation).
- Une salle **hors monde** (`join { room: "demo" }`) n'a pas de case, donc ni
  `climate`, ni `dayOfYear`, ni `biome` : le sim y garde son climat par défaut
  (`Climate::default()`, 12 °C ± 15 °C), son calendrier par défaut
  (printemps, jour 0) tant que personne n'émet `SetClimate`/`SetCalendar`
  explicitement, et la carte de son constructeur ordinaire (forêt tempérée) —
  celle-là définitivement, faute de commande pour la changer.

### 11.7 Enchaînement complet, côté client

```ts
// 1. Le globe, une fois, mis en cache par le navigateur.
const { wire } = await (await fetch(`${http}/world`)).json();
const world = deserializeWorld(wire);

// 2. Le monde, sur la WebSocket. `token` : lu dans localStorage (par serveur),
//    absent la toute première fois.
const token = localStorage.getItem(`rimlike:token:${serverUrl}`) ?? undefined;
socket.send(encodeMessage({ type: "world_join", name, protocol: PROTOCOL_VERSION, token }));
// ← world_welcome { playerKey, token?, settlements, players, world }
//   `token` n'est présent qu'à la création : le conserver tout de suite.
//   puis world_settlements/world_players
//   ← world_error { code: "bad_token" } si le jeton stocké n'est plus reconnu :
//     l'oublier et proposer de repartir de zéro (nouveau world_join sans token).

// 3. S'installer (ou visiter) : la case cliquée sur le globe.
socket.send(encodeMessage({ type: "settle", tile: tileId }));
// ← settled { tile, room, seed }   ou   world_error { code }

// 4. Entrer dans la colonie : le protocole des sections 3 à 8, inchangé.
socket.send(encodeMessage({ type: "join", room, name }));
// ← welcome (lobby → start de l'hôte, ou running → snapshot puis bundles)
```

Ce que le client doit gérer en plus du mode salle :

- `request_snapshot { forPlayer: 0 }` → répondre `snapshot { tick, data }`
  **sans** `forPlayer` (un `forPlayer: 0` dans la réponse est refusé) ;
- `start { biome }` → construire le sim avec (`WasmSim.new_in_biome(seed, w, h,
  biome)` plutôt que `new WasmSim(seed, w, h)`), **tous les clients**, pas
  seulement l'hôte : c'est un paramètre de construction, pas une commande
  (§11.6). Absent en salle simple — le constructeur ordinaire donne la forêt
  tempérée ;
- `start { climate }` → si le champ est présent et que le client est l'hôte
  (`welcome.isHost`), émettre `encodeSetClimate(climate.baseTemperature,
  climate.amplitude)` en **première commande** après avoir construit le sim
  pour ce `start`, une seule fois (§11.6). `encodeSetClimate` n'existe pas
  encore côté client (`apps/client/src/sim/commands.ts`, à côté de
  `encodeFastForward`) : à ajouter, symétrique à `WasmSim.set_climate`
  (déjà là, `apps/client/src/sim/SimHandle.ts`). Absent en salle simple —
  rien à faire, le sim garde son climat par défaut ;
- `snapshot { frozenTicks }` → après `restore`, émettre
  `WasmSim.encode_fast_forward(frozenTicks)` **une seule fois**, comme première
  commande, et seulement si le client est l'hôte (`welcome.isHost`) et que
  `frozenTicks > 0` (§11.6). Deux clients qui l'émettraient chacun feraient
  vieillir la colonie deux fois — c'est une commande, pas une opération
  locale ;
- `world_settlements` → remplacer la liste et recolorer les cases possédées,
  en comparant `owner` (la clé) à son propre `playerKey` — jamais `ownerName`
  à son propre nom, deux joueurs peuvent le partager ;
- `world_error { code: "bad_token" }` → le jeton stocké n'est plus reconnu du
  serveur (fichier de persistance perdu ou remplacé) : l'oublier et proposer
  de repartir de zéro, pas une simple erreur à afficher ;
- `world_error` (les autres codes) → un message à l'écran, pas une
  déconnexion.

### 11.8 Persistance

Le seul état qui existerait à perdre est celui de `WorldState` (colonies et
derniers snapshots de conservation) : le reste (salles en jeu, connexions)
repart de toute façon d'un état neuf à chaque redémarrage. `apps/server/src/persistence.ts`
(`WorldStore`) écrit et relit cet état dans **un fichier JSON unique**.

**Format sur disque** — l'en-tête sert à valider le fichier avant d'y toucher,
`state` est exactement `WorldState.toJSON()` (§11.6 pour les snapshots, §12.6
pour l'horloge et les caravanes) :

```json
{
  "version": 4,
  "worldSeed": 1,
  "subdivisions": 4,
  "savedAt": 1757000000000,
  "state": {
    "seed": 1,
    "subdivisions": 4,
    "clock": { "worldStartedAt": 1756900000000, "hoursOffset": 412.5 },
    "caravans": { "nextId": 8, "caravans": [ … ] },
    "merchants": { "nextId": 3, "merchants": [ … ] },
    "settlements": [
      { "tile": 1732, "owner": "8a1b2c3d-...-e4", "room": "tile-1732", "seed": 2007225770, "createdAt": 1757000000000, "pendingTraders": 1 }
    ],
    "snapshots": [
      { "room": "tile-1732", "tick": 1800, "data": "AQIDBA==", "width": 64, "height": 64, "savedAt": 1757000000000, "savedAtHours": 412.5 }
    ],
    "players": [
      { "key": "8a1b2c3d-...-e4", "name": "alice", "token": "6UZ0y9F1qk…3aXw", "createdAt": 1757000000000 }
    ],
    "goodwill": { "8a1b2c3d-...-e4": [-45, 12, 55] }
  }
}
```

Notez l'absence d'`ownerName` dans `settlements` : c'est un nom d'affichage
**résolu à la diffusion**, pas quelque chose qui se fige sur disque — figé, il
mentirait dès qu'un joueur se reconnecte sous un autre nom. Seul `players`
porte les noms, en face de la clé qui leur correspond ; `state.ts` la résout à
la volée (`WorldState.nameOf`) chaque fois qu'une colonie ou une caravane part
sur le fil.

`clock`, `caravans`, `merchants`, `goodwill`, le `pendingTraders` d'une colonie
et le `savedAtHours` d'un snapshot sont **facultatifs à la lecture** : un
fichier écrit avant les caravanes se relit tel quel, le monde repart d'une
horloge neuve et sans convoi en vol ; un fichier écrit avant les marchands se
relit de même, ils renaissent au premier tick du monde (§13) ; un fichier écrit
avant la réputation partagée aussi, chacun repartant de `DEFAULT_GOODWILL`
(§14) ; un snapshot sans `savedAtHours` rouvre sa colonie sans avance rapide
(§11.6).

**Versions du fichier.** Quatre numéros existent, et les quatre se lisent
(`SUPPORTED_WORLD_STATE_FILE_VERSIONS`) ; la sauvegarde suivante réécrit
toujours dans la version courante (`WORLD_STATE_FILE_VERSION`, 4).

| version | ce qu'elle a introduit | relue par ce serveur |
|---|---|---|
| 1 | l'état d'origine : `owner` y est un **nom** | oui, **migrée** (voir plus bas) |
| 2 | identité par jeton : `players`, `owner` devient une **clé** | oui, telle quelle |
| 3 | marchands itinérants : `state.merchants`, `settlements[].pendingTraders` (§13) | oui, telle quelle |
| 4 | réputation partagée : `state.goodwill`, par clé de joueur (§14) | oui, c'est la version écrite |

**Migration v1 → v2 (identité par jeton).** `players` change les choses : dans
un fichier v1, `owner` (colonies et caravanes) est un **nom** ; à partir de v2
c'est une **clé**, résolue via `players`. L'absence de `players` est le signal
qu'un fichier est en v1 — `WorldState.fromJSON` migre alors chaque nom
rencontré en un joueur créé à la volée (clé et jeton **neufs**, un seul par
nom) :

- l'ancien propriétaire ne peut évidemment pas être reconnu sans jeton connu —
  ce n'est pas récupérable autrement, il n'y a pas de compte à côté ;
- mais rien n'est perdu : la colonie garde sa case, sa salle, sa graine, et son
  nom d'affichage (`ownerName`) reste celui d'avant ;
- l'exploitant du serveur peut lire le jeton fraîchement attribué dans le
  fichier une fois la migration écrite (la prochaine sauvegarde réécrit le
  fichier dans la version courante) et le communiquer hors bande à l'ancien
  joueur, s'il le souhaite — c'est un geste manuel, le protocole n'automatise
  rien de ce côté.

Un rechargement de fichier v1 comme de fichier v2 est testé
(`apps/server/test/persistence.test.ts`, `apps/server/test/world.test.ts`).

**Configuration**, lue une fois par `index.ts` (`startServer` lui-même ne lit
jamais l'environnement, il reçoit des options explicites) :

| variable | défaut | rôle |
|---|---|---|
| `WORLD_STATE_FILE` | `apps/server/data/world-state.json` | chemin du fichier ; vide désactive |
| `WORLD_PERSIST` | (non défini) | `0` désactive, quel que soit `WORLD_STATE_FILE` |

Persistance désactivée = **mode mémoire** : aucune écriture, comme avant cette
tranche. C'est le comportement par défaut de `startServer` quand
`worldStateFile` n'est pas précisé, et donc celui de tous les tests qui ne le
précisent pas.

- **Écriture atomique** : dans `<fichier>.tmp` puis renommage, pour qu'un
  lecteur ou un crash en cours d'écriture ne voie jamais un JSON à moitié
  écrit. Le dossier du fichier est créé s'il n'existe pas.
- **Débounce** : `scheduleSave()`, déclenché par une fondation, un abandon ou
  un snapshot de conservation reçu, n'écrit qu'une fois toutes les
  `SAVE_DEBOUNCE_MS` (2000, injectable) malgré des changements rapprochés.
- Une écriture qui échoue (disque plein, permissions) est journalisée sur
  stderr et n'interrompt jamais le serveur.
- **Arrêt propre** (`SIGINT`/`SIGTERM`, gérés par `index.ts`) : une dernière
  sauvegarde a lieu avant de quitter, dans `RunningServer.close()`.
- **Chargement au démarrage** : fichier absent → monde vide, rien d'anormal.
  `worldSeed`/`subdivisions` du fichier différents du globe qui vient d'être
  régénéré (biomes recalculés, potentiellement différents case par case), ou
  JSON illisible/incohérent (`WorldState.fromJSON` qui échoue) → le fichier
  est **ignoré**, renommé `<fichier>.ignored-<horodatage>.json` plutôt que
  supprimé, avec un avertissement clair sur stderr : les colonies ne peuvent
  pas survivre à un changement de globe. Un fichier `version: 1` n'est **pas**
  de ce cas-là : il est chargé et migré (voir plus haut), pas mis en
  quarantaine.
- `GET /health` expose l'état de la persistance :
  `persistence: { enabled, file, lastSavedAt }` (`lastSavedAt` : `null` tant
  qu'aucune écriture n'a encore eu lieu).

### 11.9 Ce qui n'est pas encore fait

- **Comptes** : le jeton remplace le nom comme identité (§11.2), mais il n'y a
  toujours ni compte ni mot de passe, et donc pas de recouvrement : un jeton
  perdu (`localStorage` effacé, autre navigateur, autre appareil sans y avoir
  pensé) est une identité perdue, sans recours — seul l'exploitant du serveur
  peut, à la main, lire un jeton dans le fichier de persistance et le
  communiquer hors bande.
- **Bateaux** : l'océan reste infranchissable, une caravane ne quitte pas son
  continent (`docs/world.md` §4).
- **Interception** : une caravane en vol ne peut être ni attaquée ni pillée.

## 12. Caravanes (phase 4, deuxième tranche)

Une caravane emporte des colons et des marchandises d'une case du globe à une
autre. Elle sort d'une carte, traverse le globe pendant des heures de jeu, et
entre dans une autre carte. Trois couches s'y croisent, chacune dans son rôle :

- le **sim** (Rust) sait faire un manifeste (`describe_manifest` pour
  l'affichage) et sait faire entrer un convoi sur une carte
  (`Command::ArriveCaravan { manifest }`) ;
- le **serveur monde** possède le voyage : itinéraire, horloge, arrivée. Il ne
  décode pas le manifeste pendant le voyage. Le relais le valide dans
  la commande d’arrivée (§1) ;
- les **clients** font le lien : l'hôte de la case de départ envoie le
  manifeste que son sim a produit, l'hôte de la case d'arrivée le réinjecte
  en lockstep.

### 12.1 L'horloge du monde

Les caravanes ne comptent ni en millisecondes ni en ticks de salle, mais en
**heures de jeu du monde** :

| notion | unité | qui la porte |
|---|---|---|
| tick | 1/60 s réelle, sur **une carte** | la salle (§1) |
| heure de jeu | `ticksPerDay(K) / 24` ticks, soit 10 000 × K ms réelles | le serveur monde |

**Une seule horloge** (`docs/PLAN.md` §6). Le monde n'a plus de rythme à lui :
une heure de jeu vaut exactement le vingt-quatrième d'une journée de carte,
jouée à 60 ticks par seconde. C'est l'**échelle du jour** (`WORLD_DAY_SCALE`,
§3.2) qui règle tout, et `worldHourMsFor(K)` qui en déduit la milliseconde :

| échelle | ticks par jour | heure de jeu | jour de monde | saison (15 j) | année (60 j) |
|---|---|---|---|---|---|
| 1 | 14 400 | 10 s | 4 min | 1 h | 4 h |
| **30** (défaut) | **432 000** | **5 min** | **2 h** | **30 h** | **5 jours** |

La variable d'environnement `WORLD_HOUR_MS` existe toujours, mais elle est
**réservée aux tests d'intégration** : elle force la durée d'une heure de jeu
pour ne pas attendre cinq minutes par heure, et un vrai monde ne la règle pas —
il règle `WORLD_DAY_SCALE`.

Les coûts de déplacement de `packages/world` sont déjà dans cette unité : 4 h
pour traverser une prairie, 24 h pour une montagne (`docs/world.md` §4). À
l'échelle 30, cela fait 20 minutes réelles pour la prairie et deux heures pour
la montagne.

`worldHours()` est le nombre d'heures de jeu écoulées **depuis la création du
monde**. L'horloge est continue tant que le serveur tourne — pas de pause en
multi, c'est la décision du plan (`docs/PLAN.md` §3) — et **s'arrête quand le
serveur s'éteint** : à la sauvegarde, le total courant est écrit
(`clock.hoursOffset`), au redémarrage le compte reprend de là. Le temps d'arrêt
n'a donc pas vieilli le monde, et une caravane partie la veille ne se retrouve
pas arrivée « pendant la nuit » : elle reprend sa route avec le même
`arrivesAt`. `clock.worldStartedAt` est la date réelle de création du monde,
gardée pour dater le monde à l'usage d'un humain, pas pour faire tourner
l'horloge.

**Le jour de l'année du monde.** Le globe a, lui aussi, un calendrier : un jour
de monde dure 24 heures de jeu (comme un jour de carte dure `TICKS_PER_DAY`
ticks), et une année en compte `YEAR_DAYS` (60, le même contrat que
`sim::climate::YEAR_DAYS` — quatre saisons de 15 jours). `worldDayOfYear`
(`@rimlike/protocol`) le déduit de `worldHours()` :

```ts
export function worldDayOfYear(worldHours: number): number {
  return Math.floor(worldHours / 24) % YEAR_DAYS;
}
```

C'est ce qui impose le jour de l'année d'une colonie neuve : le serveur
l'appelle à la création de la salle d'une case (`worldDayOfYear(worldState.clock.hours())`,
`apps/server/src/server.ts`) pour fabriquer le `dayOfYear` du `start` diffusé
(§3.2 et §11.6) — le même geste que `climateForTile` pour `climate`, à la
même étape. Sans lui, deux colonies fondées à des mois d'écart sur le même
globe repartiraient toutes les deux au printemps, jour 0 : un pillard qui
débarque en pleine tempête de neige sur l'une et un colon qui sème sous le
soleil sur l'autre, au même instant du monde, sonnerait faux. `worldDayOfYear`
ne fait que lire l'horloge : comme `worldHours()`, il n'a rien à persister à
côté de `clock`.

### 12.2 Cycle de vie

```
   hôte de la case A                serveur monde              hôte de la case B
        │                                 │                            │
        │  caravan_depart {manifest}      │                            │
        ├────────────────────────────────▶│  findRoute(A, B)           │
        │                                 │  arrivesAt = now + hours   │
        │  world_caravans (travelling) ◀──┼──────────────────────────▶ │
        │                                 │                            │
        │  caravan_cancel  (< 50 % du trajet seulement)                │
        ├────────────────────────────────▶│  demi-tour : `returning`   │
        │                                 │                            │
        │       … le temps passe, à l'heure de WORLD_DAY_SCALE …       │
        │                                 │                            │
        │                                 │  now >= arrivesAt          │
        │                                 │  → `arrived`               │
        │                                 │  caravan_arrive {manifest} │
        │                                 ├───────────────────────────▶│
        │                                 │                            │ commande
        │                                 │                            │ ArriveCaravan
        │                                 │  caravan_delivered         │ en lockstep
        │                                 │◀───────────────────────────┤
        │  world_caravans (delivered)  ◀──┤                            │
        │                                 │  oubliée après             │
        │                                 │  CARAVAN_HISTORY_HOURS     │
```

Les quatre statuts :

| statut | sens |
|---|---|
| `travelling` | en route vers `toTile` |
| `returning` | rappelée avant la moitié, elle rentre (`toTile` devient la case d'origine) |
| `arrived` | à destination, en attente d'un hôte qui l'injecte |
| `delivered` | injectée ; listée encore `CARAVAN_HISTORY_HOURS` heures de jeu, puis oubliée |

Une caravane qui **rentre** arrive comme une autre : elle repasse par `arrived`
sur sa case d'origine, et son hôte la réinjecte de la même façon. Il n'y a
qu'un seul chemin d'arrivée à écrire côté client.

### 12.3 Messages, client → serveur

Un client a en pratique **deux connexions** (§11.3) : la connexion **monde**
(thread principal) et la connexion de **salle** (Worker, lockstep). Ces trois
messages voyagent normalement sur la connexion monde (après `world_join`),
mais `caravan_depart` et `caravan_delivered` sont acceptés indifféremment
depuis l'une ou l'autre — un client n'a pas à choisir laquelle porte l'ordre,
ni à relayer artificiellement par l'autre. `caravan_cancel`, lui, ne voyage
que sur la connexion monde : c'est un ordre du **propriétaire** de la
caravane, identifié par sa clé, sans rapport avec une salle.

**`caravan_depart`** — expédier. Accepté depuis :

1. la connexion de **salle** `tile-<fromTile>` — l'auteur y est identifié par
   le `world_join` fait sur cette même connexion (schéma historique : une
   connexion qui porte à la fois le monde et la salle) ;
2. **ou** la connexion **monde** d'un joueur **présent dans la salle**
   `tile-<fromTile>` par n'importe laquelle de ses connexions. La présence se
   vérifie par la **clé** de joueur : une connexion de salle qui a fait
   `world_join` (avec le jeton) porte cette clé, comparée directement ; une
   connexion de salle qui ne l'a pas fait ne porte pas de clé, et le serveur
   compare alors son nom de salle (`join.name`) au nom d'affichage du joueur
   monde — un **repli v1**, moins sûr (deux joueurs peuvent partager un nom),
   mais nécessaire tant qu'une connexion de salle peut rester anonyme.

Dans les deux cas il faut être **dans la salle** : le propriétaire de la
colonie de départ n'a aucun privilège à distance, les colons partent d'une
carte ouverte (§12.5). `manifest` est l'encodage postcard du convoi produit
par le sim, opaque ; `summary` est ce que le client en sait, pour l'affichage
sur le globe.

```json
{
  "type": "caravan_depart",
  "fromTile": 1732,
  "toTile": 1810,
  "manifest": "BQAAAAMAAAA=",
  "summary": { "pawns": 3, "items": [[0, 40], [4, 12]] }
}
```

`summary.items` est une liste de `[kind, count]`, `kind` étant la valeur de
`items::ItemKind` du sim (le contrat d'enum d'`AGENTS.md`). Le serveur ne le
vérifie pas contre le manifeste : **il ne peut pas**, il ne le décode pas.
C'est un texte d'affichage, pas une autorité — rien dans le sim ne doit en
dépendre.

**`caravan_cancel`** — faire demi-tour, avant la moitié du trajet.

```json
{ "type": "caravan_cancel", "id": "c7" }
```

**`caravan_delivered`** — l'hôte de la case d'arrivée confirme avoir émis la
commande d'entrée du convoi en lockstep. Accepté depuis :

1. la connexion de **salle** de la case d'arrivée — le chemin historique, qui
   n'exige même pas `world_join` (§12.5) : n'importe quel membre de cette
   salle peut confirmer, pas seulement l'hôte, une confirmation tardive après
   un changement d'hôte restant vraie ;
2. **ou** la connexion **monde** d'un joueur qui est **l'hôte** de cette
   salle — vérifié par la même règle de présence que `caravan_depart` (clé,
   ou nom en repli). Ce chemin-là, à la différence du précédent, exige d'être
   l'hôte : une connexion monde seule ne prouve rien d'autre sur son auteur.

```json
{ "type": "caravan_delivered", "id": "c7" }
```

### 12.4 Messages, serveur → client

**`world_caravans`** — toutes les caravanes connues, diffusé aux joueurs du
monde. Liste complète comme `world_settlements` : le client remplace la sienne.
Envoyé à chaque changement et **au plus une fois par `CARAVAN_TICK_MS`** ; tant
qu'une caravane bouge, il repart à chaque tick du monde pour porter
l'avancement.

`owner` est la clé du joueur qui l'a expédiée (§11.2), `ownerName` son nom
d'affichage résolu à la diffusion. Le même message porte aussi `merchants`, les
marchands itinérants du globe (§13) : un champ facultatif de plus, pas un
second message.

```json
{
  "type": "world_caravans",
  "caravans": [
    {
      "id": "c7",
      "owner": "8a1b2c3d-...-e4",
      "ownerName": "alice",
      "fromTile": 1732,
      "toTile": 1810,
      "route": [1732, 1745, 1799, 1810],
      "departedAt": 412.5,
      "arrivesAt": 436.5,
      "progress": 0.25,
      "currentTile": 1732,
      "summary": { "pawns": 3, "items": [[0, 40], [4, 12]] },
      "status": "travelling"
    }
  ]
}
```

- `route` vient de `findRoute` : les cases traversées, départ et arrivée
  compris (`docs/world.md` §5).
- `departedAt` et `arrivesAt` sont des **heures de jeu**, flottantes.
- `progress` est linéaire sur la durée : `(now − departedAt) / (arrivesAt −
  departedAt)`, borné à `[0, 1]`.
- `currentTile` vaut `route[floor(progress × (route.length − 1))]`. La caravane
  ne s'arrête donc pas case par case : elle avance à vitesse constante sur un
  itinéraire dont le **coût**, lui, tient compte des biomes traversés.
- Les deux derniers sont **dérivés** du temps par le serveur, jamais stockés :
  un client peut les interpoler entre deux messages, le serveur a le dernier mot.

**`caravan_arrive`** — envoyé à **l'hôte** de la salle de la case d'arrivée,
sur sa connexion de salle **et**, si elle existe, sur sa connexion monde
séparée (même clé, ou même nom en repli — la règle de présence de
`caravan_depart`) : les deux connexions d'un même client reçoivent alors
chacune leur exemplaire. Ce n'est pas un second destinataire, c'est le même
hôte joignable par deux fils ; le client **ignore les doublons par `id`**
(§12.5), une seule confirmation suffisant.

```json
{
  "type": "caravan_arrive",
  "id": "c7",
  "tile": 1810,
  "manifest": "BQAAAAMAAAA=",
  "summary": { "pawns": 3, "items": [[0, 40], [4, 12]] }
}
```

**Codes de `world_error` ajoutés** :

| code | quand |
|---|---|
| `caravan_no_route` | aucun chemin terrestre entre les deux cases (`findRoute` rend `null`) |
| `caravan_same_tile` | départ et arrivée sur la même case |
| `caravan_not_in_room` | expédier ou livrer sans être dans la salle de la case concernée |
| `caravan_not_found` | caravane inconnue, ou dans un état qui ne se prête pas à l'action |
| `caravan_too_late` | annulation demandée après la moitié du trajet |

Les codes déjà en place servent aussi : `bad_tile` (case hors du globe),
`not_owner` (annuler la caravane d'un autre), `not_in_world` (ordre reçu avant
`world_join`).

### 12.5 Les règles

**Qui peut expédier.** Il faut être dans le monde **et** dans la salle de
`fromTile`. Le propriétaire de la colonie n'a toujours aucun privilège
particulier : un visiteur présent dans la salle peut expédier une caravane en
son propre nom (`owner` est la **clé** de l'expéditeur, pas celle du
propriétaire de la case). C'est un choix délibéré, indépendant de l'identité
par jeton (§11.2) — être dans la salle `tile-<id>` suffit à prouver que la
case est colonisée, le serveur n'ouvre pas la salle d'une case libre — et ce
sera à revoir le jour où des droits de colonie existeront.

**Annulation.** Seule une caravane `travelling` s'annule, et seulement tant que
`progress < 0.5` : au-delà, elle est plus près de sa destination que de chez
elle. Elle repart alors de sa **position courante** vers sa case d'origine, sur
un itinéraire **recalculé** — entrer dans une case coûte le prix de son biome,
donc reprendre le chemin à l'envers ne donne pas la même durée. `fromTile`
devient la case du demi-tour, `toTile` la case d'origine.

**Arrivée sur une colonie existante.** Si la salle est ouverte et en jeu,
`caravan_arrive` part vers son hôte. Si elle est fermée (colonie gelée) ou
encore en `lobby` — pas de carte, donc rien où injecter le convoi — l'arrivée
**attend**. Elle repart dès que la salle a un hôte en jeu : à la réouverture
(la salle rouvre depuis son snapshot conservé, §11.6, puis reçoit l'arrivée) ou
au `start` de l'hôte.

**Arrivée sur une case libre.** Le serveur **fonde la colonie** au nom du
propriétaire de la caravane : la case ne peut être que terrestre, un itinéraire
n'en traverse pas d'autres. Un `world_settlements` l'annonce à tout le monde.
La salle, elle, n'est pas créée pour autant : elle s'ouvrira en `lobby` au
premier `join`, comme toute salle de case sans snapshot. **La colonie « naît »
quand quelqu'un l'ouvre** ; jusque-là elle existe sur le globe, et le manifeste
attend au chaud.

**Attente et réémission.** Tant que le serveur n'a pas reçu
`caravan_delivered`, la caravane reste `arrived` et son `caravan_arrive` est
**réémis** — au nouvel hôte si l'hôte change, au premier hôte si la salle
rouvre. Une arrivée ne se perd donc pas parce qu'un joueur a fermé son onglet
au mauvais moment. En contrepartie, l'hôte doit accepter de **recevoir deux
fois** la même arrivée s'il a répondu au moment où il partait : le duplicata
est possible, la perte ne l'est pas. C'est le compromis choisi ; l'`id` permet
au client de reconnaître un doublon s'il tient un journal.

`caravan_delivered` est le seul message de cette section qui n'exige pas
`world_join` : il répond à un `caravan_arrive` reçu **dans une salle**, et un
client peut très bien jouer une case sans être entré dans le monde. Ce qu'il
exige, c'est d'être dans la salle de la case d'arrivée. Le serveur ne vérifie
pas que son auteur est encore l'hôte : seul l'hôte reçoit `caravan_arrive`, et
une confirmation qui arrive après un changement d'hôte reste vraie.

**Redémarrages.** Caravanes, manifestes et horloge sont persistés (§11.8) : un
redémarrage reprend les voyages en cours à l'heure de jeu où ils en étaient.
Une arrivée non confirmée avant l'arrêt est toujours en attente après.

### 12.6 Ce que le serveur garde

`WorldState.toJSON()` porte, en plus des colonies et des snapshots :

- `clock` : `{ worldStartedAt, hoursOffset }` (§12.1) ;
- `caravans` : `{ nextId, caravans: [...] }`, chaque caravane avec son
  itinéraire, ses heures, son statut et son **manifeste en base64** — la même
  convention que les snapshots, le JSON ne transporte pas de binaire.

Les arrivées en attente ne sont **pas** un second état : ce sont exactement les
caravanes de statut `arrived`. Une seule source de vérité, donc rien à
resynchroniser entre deux structures, et le manifeste est persisté avec la
caravane qui le porte.

Les identifiants (`c1`, `c2`, …) ne sont jamais réutilisés, `nextId` étant
persisté avec le reste.

### 12.7 Ce dont le client aura besoin

Les exemples ci-dessous envoient `caravan_depart` et `caravan_delivered` sur
`socket`, la connexion de **salle** (Worker) : c'est le chemin historique, et
il continue de fonctionner tel quel. Mais le serveur accepte maintenant ces
deux messages aussi bien depuis la connexion **monde** que depuis la
connexion de salle (§12.3) — un client peut donc les envoyer directement
depuis `WorldClient` (thread principal), là où vit déjà `world_join`, sans
détour par le Worker ni `world_join` paresseux sur la connexion de salle pour
se faire reconnaître : la présence dans la salle suffit, prouvée par la clé ou,
à défaut, par le nom (§12.3).

**Côté hôte de la case de départ** — vider la file de départs du sim à chaque
tour de boucle :

```ts
// Le sim a produit des manifestes (le joueur a formé une caravane).
for (const departure of sim.pendingDepartures()) {          // manifeste + destination
  socket.send(encodeMessage({
    type: "caravan_depart",
    fromTile,                                                // la case de cette salle
    toTile: departure.toTile,
    manifest: departure.manifest,                            // octets postcard, opaques
    summary: sim.describeManifest(departure.manifest),       // pawns + [kind, count][]
  }));
}
// Puis on retire ces départs de la file du sim, **en lockstep** : c'est une
// commande comme une autre, elle doit passer par le même chemin que le reste.
issue(encodeClearDepartures());
```

Le point à ne pas rater : la lecture de la file est locale, mais son **vidage**
est une commande lockstep. Sans cela, les autres clients de la salle
garderaient une file que l'hôte a vidée dans son coin — et deux sims qui
divergent, c'est une désync (§7).

**Côté hôte de la case d'arrivée** :

```ts
case "caravan_arrive": {
  // Le convoi entre sur la carte : commande lockstep, comme un clic du joueur.
  issue(WasmSim.encode_arrive_caravan(message.manifest));
  // Puis on confirme, sinon le serveur réémettra l'arrivée.
  socket.send(encodeMessage({ type: "caravan_delivered", id: message.id }));
  break;
}
```

Répondre **après** avoir émis la commande, pas avant : tant que le serveur n'a
pas la confirmation, il garde l'arrivée, ce qui est exactement le comportement
voulu si le client meurt entre les deux. Et comme toute commande de lockstep,
l'effet n'arrive pas au clic mais avec le bundle (§5) : ne pas appliquer le
manifeste localement.

Si le client a ses deux connexions ouvertes, ce `caravan_arrive` peut arriver
**deux fois** — une fois sur chacune (§12.4) : le code ci-dessus s'exécuterait
alors deux fois avec le même `id`, poussant deux fois le même
`ArriveCaravan` dans la file du sim. Un journal des `id` déjà traités, tenu
par le client, évite ça : n'injecter et ne confirmer qu'au premier exemplaire,
ignorer le second. Une confirmation envoyée deux fois n'est pas gratuite côté
serveur — la seconde répond `world_error { code: "caravan_not_found" }`,
la caravane n'étant plus `arrived` — mais rien d'autre n'en dépend : un
client qui l'ignore ne perd rien.

**Sur le globe**, à la réception de `world_caravans` :

- tracer la ligne de `route` (les centres des cases, `world.tiles[id].center`) ;
- poser la caravane sur `currentTile`, ou interpoler entre
  `route[i]` et `route[i + 1]` avec `progress` pour un déplacement continu ;
- afficher `ownerName` (« caravane de bob ») et `summary` (« 3 colons,
  40 bois ») et le temps restant : `(arrivesAt − now) × worldHourMsFor(K)`
  millisecondes réelles, `now` étant l'heure de jeu estimée depuis le dernier
  message et `K` l'échelle du jour reçue dans `start.dayScale` (§3.2) ;
- distinguer les statuts : `returning` rentre, `arrived` attend qu'on ouvre la
  colonie d'arrivée — c'est une notification à afficher, pas une erreur ;
- proposer `caravan_cancel` tant que `progress < 0.5` et que `caravan.owner`
  vaut son propre `playerKey` (jamais `ownerName` contre son propre nom : deux
  joueurs peuvent le partager), griser le bouton au-delà plutôt que
  d'encaisser un `caravan_too_late`.

Le client peut appeler `findRoute` **en prévisualisation** avant d'envoyer
l'ordre (durée estimée, tracé), en acceptant que le serveur ait le dernier mot :
c'est sa route à lui qui voyage.

## 13. Marchands itinérants (phase 4, troisième tranche)

Le sim sait déjà faire entrer un marchand sur une carte : `Command::TriggerTraderVisit`
(`crates/sim/src/lib.rs`, le marchand lui-même dans `crates/sim/src/trade.rs`,
encodée par `WasmSim.encode_trigger_trader_visit()`) fait arriver un marchand
neutre qui s'installe un jour puis repart. Jusqu'ici,
seul le storyteller local en faisait venir : chaque colonie avait ses marchands,
sans rapport avec le globe ni avec les autres.

Le **serveur monde** fait maintenant circuler des caravanes marchandes **PNJ**
sur le globe, de colonie en colonie, et prévient l'hôte de celle où elles
s'arrêtent. Trois couches, chacune dans son rôle, comme pour les caravanes de
joueurs (§12) :

- le **serveur monde** possède les marchands : naissance, itinéraire, horloge,
  visite. Ils sont 100 % serveur — aucun message client ne les crée, ne les
  déplace ni ne les fait visiter, et rien de ce qu'un client envoie ne les
  touche ;
- les **clients** les affichent sur le globe (`world_caravans.merchants`) ;
- l'**hôte** d'une colonie visitée reçoit `trader_arrival` et émet
  `Command::TriggerTraderVisit` en lockstep — le serveur ne simule toujours
  pas, il ne fait que dire « quelqu'un est arrivé ».

Messages et champs de cette tranche :

| message | sens | ce qui change |
|---|---|---|
| `trader_arrival` | serveur → **hôte** d'une salle « case » | nouveau (§13.3) |
| `world_caravans` | serveur → joueurs du monde | champ `merchants` en plus (§13.4) |
| `start` | serveur → salle | champ `pendingTraders` en plus (§3.2, §13.5) |
| `snapshot` | serveur → premier arrivant d'une colonie rouverte | champ `pendingTraders` en plus (§3.2, §13.5) |

Aucun message **client → serveur** n'est ajouté : il n'y a rien à confirmer, et
rien qu'un client puisse demander.

### 13.1 Le modèle

Un marchand est bien plus simple qu'une caravane de joueur : ni propriétaire,
ni manifeste, ni annulation, ni livraison à confirmer.

```
   naissance sur une case terrestre libre (RNG du globe)
        │
        ▼
   [ travelling ] ──── arrivesAt atteint ────▶ [ visiting ]
        ▲                                          │
        │            MERCHANT_STAY_HOURS écoulées   │
        └──────────────────────────────────────────┘
             destination = la colonie fondée la plus
             proche (findRoute), hors celle qu'il quitte
```

- **Naissance** : sur une case **terrestre et libre** du globe, tirée avec le
  RNG déterministe de `@rimlike/world` (graine du globe + numéro du marchand).
  Le nom de compagnie est tiré du même flux, dans une petite liste
  (`MERCHANT_COMPANY_NAMES`, `apps/server/src/merchants.ts`). Deux serveurs
  partis de la même graine font naître les mêmes compagnies.
- **Destination** : toujours une **colonie fondée** (un `settlement` non
  abandonné), la plus proche au sens de `findRoute` — départage par identifiant
  de case à durées égales — et **jamais celle qu'il quitte**. S'il n'y en a
  aucune de joignable (globe encore vierge, ou marchand né sur un continent
  sans colonie), il **attend sur place** et retente à chaque tick du monde.
- **Vitesse** : celle des caravanes de joueurs (§12.1), c'est-à-dire les coûts
  de biome de `packages/world` en heures de jeu. `arrivesAt = maintenant +
  route.hours`, et l'avancement se **dérive** du temps à chaque diffusion : rien
  n'est incrémenté par tick, un redémarrage reprend le voyage à l'identique.
- **Visite** : à l'arrivée, `visiting` pendant `MERCHANT_STAY_HOURS` heures de
  jeu (24 par défaut, un jour de monde), puis il repart vers la colonie suivante.
- **Population** : le serveur en entretient `MERCHANT_COUNT` (`WORLD_MERCHANTS`,
  2 par défaut ; `0` n'en fait circuler aucun). Il en fait naître au premier
  tick du monde, et en retire s'il en trouve plus que sa consigne — un
  `WORLD_MERCHANTS` revu à la baisse entre deux démarrages ne laisse pas de
  surnuméraires.
- Si la colonie visée est **abandonnée** pendant le trajet, le marchand n'y
  annonce rien : il repart aussitôt vers la suivante.

### 13.2 Rien ne vient du client

Le serveur ne fait **jamais** confiance à un client pour un marchand : il n'y a
pas de message pour en créer un, en déplacer un, en faire visiter un ou en
supprimer un, et un `trader_arrival` reçu d'un client est une trame invalide
(`bad_message`). C'est la différence avec une caravane, qui est l'ordre d'un
joueur et transporte le manifeste que son sim a produit.

Conséquence pratique : deux clients de la même salle voient exactement le même
marchand arriver, parce qu'un seul d'entre eux — l'hôte — reçoit
`trader_arrival` et que son effet passe par le lockstep comme n'importe quel
ordre.

### 13.3 `trader_arrival`

Envoyé à l'**hôte** de la salle de la case visitée, et à lui seul : un invité
n'a rien à faire entrer sur la carte, et deux clients qui émettraient chacun
`TriggerTraderVisit` feraient venir deux marchands.

```json
{ "type": "trader_arrival", "tile": 1732, "merchantId": "m1", "merchantName": "Compagnie du Levant" }
```

- `tile` : la case d'arrivée, celle de la salle qui reçoit le message.
- `merchantId` : l'identifiant du marchand (`m1`, `m2`, …), stable et jamais
  réutilisé — de quoi reconnaître un doublon si le client tient un journal.
- `merchantName` : le nom de compagnie, pour l'annoncer dans le HUD.

**Ce que l'hôte doit faire** : émettre `Command::TriggerTraderVisit`
(`WasmSim.encode_trigger_trader_visit()`) par le chemin habituel (`issue`), une
fois par message reçu. Comme toute commande de lockstep, l'effet n'arrive pas
au moment du message mais avec le bundle (§5) : ne rien appliquer localement.

**Ce qu'il n'a pas à faire** : rien à confirmer au serveur. Contrairement à
`caravan_arrive` (§12.5), il n'y a pas de `..._delivered` : un marchand ne
transporte pas de manifeste, une occasion manquée n'est qu'une occasion
manquée. Le serveur n'émet donc **jamais** deux fois le même `trader_arrival`,
et ne le réémet pas à un nouvel hôte.

### 13.4 `merchants` dans `world_caravans`

Les marchands voyagent sur le **même message** que les caravanes des joueurs,
à la même cadence (`CARAVAN_TICK_MS`, §12.4) : liste complète, le client
remplace la sienne.

```json
{
  "type": "world_caravans",
  "caravans": [ … ],
  "merchants": [
    { "id": "m1", "name": "Compagnie du Levant", "tile": 1745, "toTile": 1810, "status": "travelling", "progress": 0.25 },
    { "id": "m2", "name": "Caravane du Sel", "tile": 1732, "toTile": 1732, "status": "visiting", "progress": 1 }
  ]
}
```

- `tile` est la case **courante**, dérivée de l'avancement sur l'itinéraire,
  comme `Caravan.currentTile`. Les coordonnées s'en déduisent par la géométrie
  du globe (`world.tiles[tile].center`) : l'itinéraire complet n'est pas
  transporté, un marchand n'a pas de tracé à afficher.
- `status` vaut `travelling` ou `visiting`, et **rien d'autre**. Un marchand
  qui attend faute de colonie se reconnaît à `toTile === tile` avec
  `progress: 0`.
- Le champ est **facultatif** : un serveur qui ne connaît pas les marchands
  n'envoie rien, et un client qui l'ignore reste compatible. Un serveur à jour
  l'envoie toujours, même vide.
- `GET /world` **ne les porte pas** : ce corps-là est le globe lui-même,
  immuable, mis en cache une heure avec un ETag (§11.1). Ce qui bouge passe par
  le fil. `GET /health` en donne le compte courant (`world.merchants`), pour
  l'exploitant.

### 13.5 Colonie fermée : `pendingTraders`

Un marchand arrive quand il arrive, sans se soucier de savoir si quelqu'un joue
la colonie. Deux cas, **jamais les deux à la fois** :

```
   marchand arrive sur la case d'une colonie
        │
        ├── salle ouverte, en jeu, avec un hôte
        │        └──▶ trader_arrival à l'hôte (§13.3)
        │
        └── salle fermée, ou encore en `lobby` (pas de carte)
                 └──▶ settlement.pendingTraders += 1   (borné à MAX_PENDING_TRADERS)
                              │
                              ▼
                      à la prochaine ouverture :
                        start.pendingTraders      (colonie qui démarre)
                        snapshot.pendingTraders   (colonie qui rouvre gelée, §11.6)
                              │
                              ▼
                        remis à zéro côté serveur
```

- Une salle en `lobby` compte comme fermée : elle a un hôte mais **pas de
  carte**, il n'y a rien où faire entrer un marchand. C'est la même règle que
  pour l'arrivée d'une caravane (§12.5).
- Le compte est borné à `MAX_PENDING_TRADERS` (3) : au-delà, les arrivées
  suivantes sont **oubliées**. Une colonie laissée un mois sans personne ne doit
  pas voir débarquer une foire à sa réouverture.
- **Un seul des deux champs part**, selon le chemin d'ouverture : une colonie
  neuve (ou sans snapshot conservé) passe par `start`, une colonie gelée par
  `snapshot` — ces deux chemins sont mutuellement exclusifs (§11.6). Dans les
  deux cas, c'est l'**hôte** — le premier arrivant l'est toujours — qui émet
  autant de `Command::TriggerTraderVisit` que le champ l'indique, une seule
  fois, exactement comme `FastForward` pour `frozenTicks`.
- **Ordre avec les autres commandes d'ouverture** : `SetClimate`, puis
  `SetCalendar`, puis `FastForward`, puis `SetGoodwill` (§14), puis les
  `TriggerTraderVisit` — les marchands en dernier, une visite se jouant dans le
  présent de la colonie, pas dans le temps qu'elle vient de rattraper ; et
  après la réputation, dont dépendent les prix qu'ils proposeront.
- Le compte est rangé **dans la colonie** (`settlements[].pendingTraders`), pas
  dans une seconde structure, et il est persisté avec elle (§11.8). Il ne part
  **jamais** sur le fil dans un `Settlement` : `world_settlements` n'en sait
  rien, c'est une affaire entre le serveur et l'hôte de cette case.

### 13.6 Ce que le serveur garde

`WorldState.toJSON()` porte, en plus de ce que décrit §12.6 :

- `merchants` : `{ nextId, merchants: [...] }`, chaque marchand avec son nom,
  sa case de départ, sa destination, son itinéraire, ses heures et son statut ;
- `pendingTraders` sur chaque colonie qui en a (omis quand il vaut 0).

Les identifiants (`m1`, `m2`, …) ne sont jamais réutilisés, `nextId` étant
persisté avec le reste. Une entrée de marchand **incohérente** relue d'un
fichier (case disparue, statut inconnu) est simplement **ignorée**, pas levée :
un PNJ jetable ne met pas tout le fichier du monde en quarantaine — un autre
naîtra au premier tick. C'est la différence avec une caravane, dont chaque
entrée porte le manifeste d'un joueur.

### 13.7 Configuration

| variable | défaut | rôle |
|---|---|---|
| `WORLD_MERCHANTS` | 2 | Marchands itinérants entretenus sur le globe ; `0` n'en fait circuler aucun |
| `MERCHANT_STAY_HOURS` | 24 | Heures de jeu qu'un marchand passe sur une colonie avant de repartir |

Les marchands avancent au **tick du monde** (`CARAVAN_TICK_MS`, §12.1), le même
que les caravanes : il n'y a pas d'horloge de plus.

### 13.8 Ce dont le client aura besoin

**Dans la salle** (connexion de salle, `LockstepClient`) :

```ts
case "trader_arrival": {
  // Un marchand s'installe : commande lockstep, comme un clic du joueur.
  issue(WasmSim.encode_trigger_trader_visit());
  hud.annoncer(`${message.merchantName} s'installe à l'étal`);
  break;
}
```

À l'ouverture d'une colonie, une fois le sim construit et **seulement si le
client est l'hôte** (`welcome.isHost`) :

```ts
// `start.pendingTraders` (colonie qui démarre) ou `snapshot.pendingTraders`
// (colonie gelée qui rouvre) : jamais les deux, ils s'excluent.
for (let i = 0; i < (message.pendingTraders ?? 0); i += 1) {
  issue(WasmSim.encode_trigger_trader_visit());
}
```

**Sur le globe**, à la réception de `world_caravans` :

- poser chaque marchand sur `merchants[i].tile` (`world.tiles[tile].center`),
  d'une autre couleur que les caravanes de joueurs : ce sont des PNJ, personne
  ne les commande et il n'y a aucun bouton à leur proposer ;
- afficher `name` (« Compagnie du Levant ») et sa destination, `toTile` ;
- distinguer `visiting` (à l'étal, il ne bouge pas) de `travelling`, et le cas
  `toTile === tile` — un marchand qui attend qu'une colonie soit fondée quelque
  part à sa portée.

## 14. Réputation partagée (phase 4, quatrième tranche)

Le sim connaît trois **factions PNJ** (`crates/sim/src/factions.rs`) : le Clan
des Cendres (0) et la Fraternité du Fer (1), qui mènent des raids, et la Guilde
des Colporteurs (2), qui envoie des marchands. Chacune a une **réputation**
envers la colonie, un entier de `GOODWILL_MIN` à `GOODWILL_MAX` (−100 à 100),
qui décide de qui attaque, à quel prix on troque, et ce que coûte un tribut.
Elle part de `DEFAULT_GOODWILL` (`[-20, -20, 10]`).

Jusqu'ici cette réputation était **locale à une colonie** : un joueur pouvait
massacrer trois caravanes de la Guilde sur une case et se faire accueillir en
ami sur la case d'à côté, le même jour, sur le même globe. Le serveur monde la
porte maintenant **par joueur** et l'impose à chaque colonie qu'il ouvre —
exactement comme il impose déjà le climat (§11.6) et le jour de l'année
(§12.1).

- le **sim** sait imposer une réputation d'un coup : `Command::SetGoodwill
  { values: [i32; 3] }` remplace les trois valeurs, chacune bornée, sans rien
  annoncer ni déclencher de représailles — c'est un état de départ, pas un
  franchissement de seuil ;
- le **serveur monde** garde une réputation par **clé de joueur** (§11.2), la
  persiste, et la met dans le `start` (colonie neuve) ou le `snapshot`
  (colonie gelée qui rouvre) de chaque salle « case » ;
- l'**hôte** — et lui seul — émet `Command::SetGoodwill` en lockstep, puis
  remonte au serveur ce que son sim porte, par `goodwill_report`.

Messages et champs de cette tranche :

| message | sens | ce qui change |
|---|---|---|
| `goodwill_report` | **hôte** d'une salle « case » → serveur | nouveau (§14.2) |
| `start` | serveur → salle | champ `goodwill` en plus (§3.2, §14.1) |
| `snapshot` | serveur → premier arrivant d'une colonie rouverte | champ `goodwill` en plus (§3.2, §14.1) |

### 14.1 Ce que le serveur impose

```
   alice joue la case A          serveur monde              alice ouvre la case B
        │                             │                              │
        │  goodwill_report            │                              │
        │  { values: [-45,12,55] }    │                              │
        ├────────────────────────────▶│  goodwill[cléAlice]          │
        │                             │    = [-45, 12, 55]           │
        │                             │                              │
        │                             │  start { …, goodwill } ─────▶│
        │                             │                              │ Command::SetGoodwill
        │                             │                              │ en lockstep
```

- **Le triplet est indexé par identifiant de faction**, dans l'ordre du sim :
  `[Clan des Cendres, Fraternité du Fer, Guilde des Colporteurs]`. Sa longueur
  est `FACTION_COUNT` (3) et chaque valeur tient dans
  `GOODWILL_MIN..=GOODWILL_MAX`. Une valeur hors bornes dans un message
  **serveur → client** fait refuser la trame : elle mentirait sur ce que le sim
  appliquera, comme un `climate` aberrant (§3.2).
- **La réputation appartient au joueur, pas à la colonie.** C'est celle du
  **propriétaire** de la case qui part, jamais celle du visiteur qui ouvre la
  salle : un invité n'apporte pas son passé chez quelqu'un d'autre. Elle
  survit à l'abandon d'une colonie comme à la destruction d'une salle.
- **Un joueur inconnu vaut `DEFAULT_GOODWILL`.** Le serveur n'écrit rien tant
  que personne n'a rien remonté, et une clé absente n'est pas un cas d'erreur.
- **`goodwill` est toujours présent dans une salle « case »**, contrairement à
  `frozenTicks` ou `pendingTraders` qui s'omettent quand ils valent 0 : il n'a
  pas de valeur « rien à faire », le défaut est une consigne comme une autre.
  Il est en revanche **absent de toute salle simple** (`join { room: "demo" }`),
  qui n'a pas de case et donc pas de joueur dont la réputation suivrait — le
  sim y garde la sienne, comme il garde son climat par défaut.
- **Sur une réouverture, c'est la valeur du joueur qui fait foi, pas celle du
  snapshot.** C'est toute la différence avec le climat et le calendrier, qui
  sont des champs persistants de `Sim` et que le sim restauré porte donc déjà
  (§11.6). La réputation, elle, a continué de vivre dans les **autres**
  colonies du joueur pendant que celle-ci dormait : celle du sim conservé est
  périmée par construction.
- **Ordre d'émission par l'hôte** : `SetClimate`, `SetCalendar`,
  `SetDifficulty` (celle-là purement locale, le serveur ne la transporte pas),
  puis `FastForward` s'il y a du temps gelé, puis **`SetGoodwill`**, puis les
  `TriggerTraderVisit`. La réputation **après** l'avance rapide : celle-ci
  adoucit les rancunes d'un point par jour (`sim::factions::FADE_PER_DAY`), et
  la valeur imposée est déjà celle de l'instant présent — la laisser
  revieillir de deux mois de gel la compterait deux fois. Et **avant** les
  marchands, dont les prix dépendent de la réputation de la Guilde.

### 14.2 `goodwill_report`

```json
{ "type": "goodwill_report", "values": [-45, 12, 55] }
```

- **La salle n'est pas dans le message** : c'est celle de la connexion qui
  l'envoie. Il doit donc voyager sur la connexion **de salle** — celle du
  Worker, là où vit le sim — et non sur la connexion monde, qui ne dit pas de
  quelle colonie on parle (un joueur peut en avoir plusieurs).
- **Seul l'hôte est écouté** (`error { code: "not_host" }` sinon, y compris
  hors salle et dans une salle simple). Un invité verrait la même réputation,
  mais rien ne dit qu'il joue cette colonie de son propre compte : la créditer
  à son nom lui ferait hériter du passé d'un autre.
- Le serveur doit aussi savoir **à qui** créditer la valeur. Il prend la clé de
  joueur de la connexion si elle a fait `world_join`, sinon il retombe sur le
  repli v1 par le nom (`join.name` contre le nom d'affichage d'un joueur du
  monde, la règle de §12.3). Sans personne à qui l'attribuer :
  `world_error { code: "not_in_world" }`.
- **Les valeurs sont rognées, pas refusées** (`clampGoodwill`) : le serveur les
  ramène dans `GOODWILL_MIN..=GOODWILL_MAX` et tronque les décimales. Le sens
  est inverse de celui d'un `start` : ici c'est un client qui parle, et faire
  dépendre sa connexion des bornes que le sim se donne ne rapporterait rien.
- **Au plus un rapport toutes les dix secondes par salle**
  (`DEFAULT_GOODWILL_REPORT_MS`, option `goodwillReportMs` du serveur). Les
  suivants sont **ignorés en silence** : le client en envoie régulièrement, ce
  n'est pas une faute de sa part et le prochain passera. Le compteur est par
  salle et disparaît avec elle.
- **Rien n'est renvoyé** en cas de succès : pas d'accusé de réception. La
  valeur retenue se lira au `start` ou au `snapshot` de la prochaine colonie.

**Le dernier rapport gagne.** Le serveur ne fusionne rien : la réputation du
joueur *devient* la valeur remontée. C'est délibérément la règle la plus
simple, et elle se raconte en une phrase — « la dernière colonie jouée fait
foi ». L'alternative écartée était une **moyenne pondérée** entre les colonies
d'un même joueur, chacune apportant la réputation de sa propre partie : il
faudrait alors décider quoi pondérer (la richesse ? le temps joué ? la date du
dernier rapport ?), gérer deux colonies qui divergent sans qu'aucune n'ait
tort, et le joueur ne pourrait plus prévoir l'effet d'un tribut. « Le dernier
gagne » rend au contraire un raid repoussé ou un marchand assassiné
immédiatement visible partout ailleurs, ce qui est exactement l'effet
recherché.

### 14.3 Ce que le serveur garde

`WorldState.toJSON()` porte, en plus de ce que décrivent §12.6 et §13.6 :

- `goodwill` : un objet `{ "<clé de joueur>": [g0, g1, g2] }`, trié par clé
  pour qu'un `diff` de deux sauvegardes reste lisible. Absent de la lecture
  d'un fichier antérieur (version 3 ou moins) : tout le monde repart de
  `DEFAULT_GOODWILL`, c'est-à-dire exactement ce que chaque colonie faisait
  déjà dans son coin — rien de ce qui existait n'est perdu.

Une entrée **mal formée** relue d'un fichier (mauvaise longueur, valeur non
numérique) est simplement **ignorée**, comme une entrée de marchand incohérente
(§13.6) : ce joueur repart au défaut, personne ne perd sa colonie parce qu'un
triplet a été trafiqué. Une entrée valide mais hors bornes est rognée à la
lecture.

`GET /health` **n'expose rien** de tout cela : la réputation d'un joueur n'est
ni un compteur d'exploitation ni une donnée publique.

### 14.4 Ce dont le client aura besoin

**À l'ouverture d'une colonie**, une fois le sim construit et **seulement si le
client est l'hôte** (`welcome.isHost`), dans l'ordre de §14.1 :

```ts
// `start.goodwill` (colonie neuve) ou `snapshot.goodwill` (colonie gelée qui
// rouvre) : jamais les deux, ces deux chemins s'excluent (§11.6).
const goodwill = message.goodwill;
if (goodwill !== undefined) {
  issue(WasmSim.encode_set_goodwill(goodwill[0], goodwill[1], goodwill[2]));
}
```

Comme `SetClimate` et `FastForward`, c'est une **commande**, pas une opération
locale : deux clients qui l'émettraient chacun l'appliqueraient deux fois — sans
dommage ici (elle est idempotente), mais la règle reste la même, l'hôte et lui
seul.

**Pendant la partie**, l'hôte remonte ce que son sim porte
(`WasmSim.goodwill()`, trois valeurs) :

```ts
socket.send(encodeMessage({ type: "goodwill_report", values: [g0, g1, g2] }));
```

- à **intervalle régulier** — une fois par minute suffit largement, le serveur
  n'en accepte de toute façon qu'un toutes les dix secondes ;
- et **à la fermeture** de la colonie (quitter la salle, revenir au globe,
  fermer l'onglet), pour ne pas perdre le dernier raid repoussé ;
- **seulement si `welcome.isHost`**, et en cessant dès qu'un changement d'hôte
  le rétrograde (`players.hostId`).

Rien à attendre en retour : pas d'accusé, et un rapport ignoré pour cause de
limite ne produit aucune erreur. Un `error { code: "not_host" }` ou un
`world_error { code: "not_in_world" }` en réponse signale un bug de câblage
côté client — un rapport envoyé par un invité, ou depuis la connexion monde.
Seule exception : une salle `tile-<id>` ouverte par son adresse, sans passer
par le globe. Le rapport peut y être refusé pareillement. Le client prévient le
joueur dès l'ouverture, sans attendre ce premier rapport, et lui dit comment
entrer dans le monde (« Retour au monde »).

## Lieu de rassemblement (version 11)

La variante 29 contient un octet d’option. Zéro retire le repère.
Un est suivi de deux u32 postcard, x et y, bornés par les dimensions
de la salle. Le moteur vérifie le terrain. Le dernier ordre valide du
lot l’emporte. Une nouvelle fin de snapshot 0x524a regroupe échelle,
rencontre et récits facultatifs, mémoire, lien optionnel et lieu avec
ses trajets. Les anciennes fins sont conservées sans lieu.

## Relève à la chasse (version 12)

Commande 30 Relieve avec trois identifiants u32 (bénéficiaire, aide, gibier),
code du travail quitté u8 puis booléen (1 accepter, 0 conserver). Le premier
choix encore valide bloque les suivants pendant un quart de jour et pendant
la chasse. Le moteur revalide les chemins et les disponibilités. L’absence
de réponse ne produit aucune commande.

Lecture relief_offer vide sans alerte, sinon bénéficiaire, gibier,
transfert pour fatigue (1 ou 0), puis, si un camarade est disponible,
identifiant, code de travail, pas d’approche, pas de la proie au poste
et avis de l’aide. MAX signale un trajet non confirmé.

Après décision, 0x524b porte échelle, rencontre, récits, historique,
lien, lieu optionnel et relève (les trois identifiants, échéance u64,
active et touche confirmée). Les anciennes fins restent lisibles.
L’événement 54 reprend la note de la séquence dans le journal.

## Dépeçage confié (version 13)

Commande 31 AssignButcher. Cinq u32 pour série, pile, colon, x et y du
poste, puis métier quitté u8 et booléen d’annulation. Le moteur revalide
l’offre au tick de réception. La série augmente au départ. L’annulation
vise la mission active de même série, pile et colon. La fin 0x524c ajoute
à la fin de relève optionnelle une mission (série, colon, pile, tick de
fin optionnel). Les anciennes fins restent identiques sans mission.
L’événement 55 lit la note de sa séquence, y compris au rechargement.

hasCarcass signale une prise au sol ou en cours de dépeçage. butcherOffer
renvoie un tableau u32 à la demande. Vide sans cible, sinon le premier
élément vaut 1 pour une offre, 2 pour une mission et 3 pour le métier
automatique. Suivent série, pile, colon, x, y et code du travail.
Une offre précise les nombres de pas aller et retour puis x, y et genre de
la dépouille. En cours, les deux derniers champs sont la phase (0 aller,
1 transport, 2 travail) et les pas restants. 4 indique une réservation
(série, pile, colon). De 5 à 12 le code seul décrit le blocage, dans
l’ordre danger, poste manquant, occupé, hors de portée, cuisine désactivée,
travail incompatible, besoin urgent, prise hors de portée.

## Retrait d’une portion (version 14)

Commande 32 Portion. Série, bénéficiaire et pile en u32, métier quitté en
u8 puis booléen d’annulation. Le moteur vérifie l’offre à réception.
Une seule mission prioritaire à la fois. La série augmente au départ.
Pour annuler, reprendre la série active et l’identifiant de la portion
après séparation. Un ordre concurrent fondé sur la série précédente
échoue sans débit. Les repas automatiques restent indépendants.

Fin facultative 0x524d. Après le préfixe de la fin 0x524c, le dépeçage
devient optionnel et la mission contient série, bénéficiaire, pile,
remise (booléen) et tick de fin optionnel. Événement 56, argument colon,
texte figé dans story_notes. Le trajet utilise Job::Eat.

portionOffer(id) renvoie un tableau u32. Les états 1 à 4 (offre, en
route, remis, repas autonome) sont suivis de série, colon, pile, activité,
genre, quantité, x, y, pas restants, fraîcheur en millièmes. Pour le
repas autonome la quantité est un plafond. Autres réponses courtes,
0 colon absent, 5 pile perdue, 6 rassasié, 7 autre retrait suivi de son
bénéficiaire, 8 indisponible, 9 sans nourriture, 10 tout réservé,
11 aucune pile accessible parmi les huit essayées.

### Version 15 — secours en combat

Commande 33 FirstAid, dans l'ordre postcard série, tick observé (32 bits
bas), blessé, secouriste (quatre u32), activité u8, annulation bool.
La série commune augmente à chaque affectation acceptée. Une offre vieille
de plus de 120 ticks, une activité modifiée, une cible prise ou un chemin
devenu impossible ne lancent rien. Seul le binôme actif peut être annulé.
Le job Tend est l'unique réservation. La fin 0x524e conserve le préfixe de
0x524d jusqu'au dépeçage inclus, la portion optionnelle, puis série et liste
des missions (patient, secouriste, tick initial et libellé). Sans ordre
accepté, le snapshot conserve son ancienne forme.

firstAid(id) renvoie un tableau vide sans besoin, sinon série, tick, état
(1 disponible, 2 sur ordre, 3 automatique, 4 brancard), délai avant perte
totale du sang (MAX si aucun saignement), puis zéro ou plusieurs lignes.
Chaque ligne contient id, activité, mêlée, manipulation en %, nombre
d'ennemis à portée géométrique, marche, premier soin, fin, nombre de points
puis couples x,y depuis la case actuelle. Les durées restantes sont en
ticks. Événement 57, argument patient et texte figé dans story_notes.

Depuis le 23 décembre, le délai de perte totale compte le pas fatal inclus
à débit constant, selon la phase des pertes par tranches. Premier soin à
MAX indique un trajet qui ne rejoint plus le blessé, ignorer alors la fin.
La lecture locale aidOverview(patient?) regroupe urgent (id exposé par
urgent_patient, délai minimal puis id), alert et selected (premiers secours
du plus urgent et de la sélection, au même tick). Valeurs absentes sans
urgence ou sélection. Aucun octet supplémentaire sur le réseau.

### Version 16 — rejoindre un blessé mobile

Commande 33 et lecture firstAid inchangées. Les clients v15 divergent dès
une rupture de contact et sont donc refusés. Pendant une reprise uniquement,
le marqueur 0x524f remplace 0x524e et ajoute après ses données une liste
de couples (id du secouriste u32, reprises effectuées u8). La v15 se relit
avec une liste vide. Les checkpoints natifs v8 à v15 restent lisibles.
Le chemin courant et le travail accompli restent dans le colon et son Tend.
Les durées supposent que le blessé reste sur place, avec arrêt à portée
pendant la reprise. La portée géométrique inclut le départ et la destination.

### Version 17 — La part du marchand

La commande 28 conserve ses deux réponses. La page 21 propose le marché
(0 accepte, 1 refuse). Les pages 22 à 24 ignorent les ordres pendant la
dette et comptent zéro, une ou au moins deux cases récoltées. Les pages 25
à 27 figent ces trois états au retour avec un nouveau numéro de série.
0 paie sur les piles libres de la zone de stockage, 1 négocie sur 25 et 26
ou rompt sur 27. Le premier choix valide ferme le dialogue. Les événements
51 à 53 portent l’argument 21 et leur texte dans story_notes.
Le format de Scene reste inchangé. Les checkpoints v8 à v16 se relisent.
Un pair v16 ne sait pas jouer ces pages et doit être refusé.

### Version 18 — Contrats du carnet

La commande 28 cible toujours un numéro de série. Accepter la page 21
réserve le numéro suivant pour Basile et libère la scène. Les récits et
disputes incrémentent le même compteur avant de s’ouvrir. Le retour ne
modifie ni ce compteur ni le délai du récit. Avant le retour ou à partir
de son expiration, le contrat ignore les ordres. Au règlement, un autre
ordre portant le même numéro ne peut plus débiter le stock.

La fin 0x5250 encode le contenu de 0x524f (secours et suivis compris),
puis le numéro réservé, l’échéance absolue et la Scene du contrat.
Sans dette, les anciens formats restent utilisés. Au premier pas, avant
les commandes, les scènes v17 de 22 à 27 sont détachées sans rejouer
l’avance. Un retour déjà ouvert garde son numéro et son temps restant.
Cette migration différée conserve le hash des checkpoints au chargement.
Un pair v17 doit être refusé car il bloquerait les tirages suivants.

Le Worker expose contract comme story, vide en l’absence de dette.
Les indices 0, 5, 6, 9 à 12 et 14 donnent numéro, ticks restants,
consigne pendant la dette, effets et blocages des choix, puis délai lisible.

## Entraide pour Basile

La version 19 conserve les checkpoints antérieurs. Les snapshots sans
entraide gardent leurs octets. La fin 0x5251 transporte les données de
0x5250 avec contrat optionnel et un reçu fixe de 14 octets en dernier.

Sur la connexion monde authentifiée, `aid_order` porte action (ask, send,
decline), camp (destinataire), donor, serial du contrat et count de 1 à 6.
Le relais vérifie les deux colonies et la clé du décideur, sans repli sur
le nom. Il vérifie la route et empêche deux décisions simultanées pour le
même contrat. `aid_book` remplace le carnet des deux propriétaires à la
connexion et à chaque changement. Le délai estimé inclut la fenêtre de
réponse et la fréquence du relais. Seule la carte décide si le contrat
est encore actif au déchargement.

La commande postcard 34 est interne aux bundles. Elle porte huit octets
d’identification de l’opération, un octet d’action (0 vérifier le manque,
1 débiter, 2 livrer), la quantité sur un octet et le numéro du contrat
sur quatre octets de poids faible en premier. Le reçu reprend identifiant,
action, quantité réelle (zéro si refus) et délai en ticks sur quatre octets.
Les clients en lockstep appliquent les mêmes octets. Une seule opération
par carte peut attendre son snapshot. Le relais redemande le snapshot
tant que l’hôte n’a pas traité le bundle.

La sauvegarde du monde associe le débit au manifeste de marchandises
(version 1, origine indicative 0, aucun colon, un lot de légumes), puis
le crédit au statut livré. Les confirmations et rappels des caravanes
ordinaires sont refusés pour ces dons. Le dernier checkpoint avant reçu
ne contient aucun mouvement non confirmé. En cas de coupure, la reprise
revient à ce checkpoint ou retrouve le mouvement avec sa contrepartie.
Le déchargement attend le rattrapage du gel. La fermeture du contrat
n’annule pas la livraison. L’abandon est bloqué pendant le transfert.

Le serveur utilise le processus de [simulation native](native-sim.md).
Compiler avec `pnpm build:native` et fournir le chemin absolu de
`rimlike-native` via `RIMLIKE_NATIVE_SIM_BIN` hors de l'arborescence source.
Le binaire et le WASM doivent provenir de la même révision.

Le serveur conserve les commandes de chaque bundle de case dans leur ordre
de diffusion. Le journal facultatif `replay` du fichier monde contient la
position réseau de départ, la référence en base64 (null pour une création
depuis la graine) et les ticks non vides. Un journal explicitement null
interdit la validation (trou ou dépassement de 4 Mio de commandes encodées).
Sans ce champ, une sauvegarde locale antérieure est admise comme référence
de migration. Son histoire antérieure ne peut pas être vérifiée.

À la demande, au départ et à l'arrivée, le serveur compare deux fois les
octets complets au rejeu natif, avant émission puis après application
de la commande 34. Le tick réseau sert à découper le journal, le tick
natif à enchaîner les lots de 6 000 pas, même après avance rapide.
Seul le résultat natif peut confirmer le reçu. Les checkpoints ultérieurs
d'une carte engagée (`verifiedAid`) restent contrôlés pour éviter qu'un
ancien stock ne remplace le nouveau. Les autres cartes compactent le
journal par comparaison après 36 000 ticks. Les salles nommées restent
hors de ce mécanisme. Le serveur ne valide pas ici la provenance des
marchandises des caravanes ordinaires.

En cas d'écart ou après 15 s sans confirmation, le champ facultatif
`aid_book.notice` informe les deux propriétaires. Si la commande est déjà
partie, l'horloge de la carte s'arrête pour empêcher de jouer sur un solde
provisoire. Tous les occupants doivent sortir de la salle puis la rouvrir
depuis le dernier état confirmé. Un envoi non confirmé se redemande, une
caisse arrivée attend le prochain déchargement. Les avis sont transitoires.
La persistance du monde et un disque fonctionnel sont nécessaires pour la
reprise. L'écriture par renommage reste asynchrone, une confirmation en
mémoire ne garantit pas que le renommage a déjà eu lieu.

## Le passage de Basile

La version 20 ajoute trois actions à `aid_order`. Le donateur choisit
`send` (détour) ou `propose` (même débit, même départ, passage proposé).
Le seul propriétaire destinataire peut refuser par `safe` ou choisir par
`scout` un `pawn` de sa case avec le code `job` qu’il accepte d’interrompre.
Le champ count reste obligatoire et ne modifie plus le lot après envoi.
Une seule décision entre en validation pour un couple camp et contrat.
Le premier refus ou départ de reconnaissance ferme le choix.

À la demande, le rejeu natif fournit aux deux camps au plus douze tuples
(id, prénom, activité, disponible). Le receveur relit l’activité et la
disponibilité dans le WASM. Le serveur compare le choix au rejeu avant
l’ordre, le moteur vérifie encore le travail et le trajet à son application.
La commande interne 34 réutilise pour l’action 3 l’octet de quantité pour
l’activité attendue et les quatre octets de série pour l’id du colon.
Son reçu vaut zéro jusqu’au retour du même colon avec le même nonce.
Le job Scout suit un aller-retour de deux cases sur le terrain local.
Une urgence, un chemin barré ou un autre ordre peuvent le faire échouer.
Le reçu final est demandé après 300 ticks. Une ligne scouting relue sur
disque passe à interrupted. La sauvegarde peut contenir le colon déjà
en marche. Il termine son job ou le dégel le libère, sans second départ
ni gain pour un retour non confirmé. Le carnet affiche la reprise aux
deux propriétaires et le tick sauvegardé quand il est connu.

### Ordres et persistance pendant le transport

Le carnet `aid_book` indique `persistence` aux deux propriétaires.
En mode `disk`, le registre, les snapshots et le trajet sont écrits ensemble.
Le serveur attend le renommage avant de publier le résultat, y compris
pour un nouveau joueur et les diffusions du globe. Si une révision arrive
pendant l’écriture, sa propre sauvegarde doit se terminer avant publication.
Une erreur d’écriture donne `uncertain` sans résultat ni bouton de décision.
Le relais réessaie au tick du monde. En mode `memory`, seuls les résultats
de la session sont connus. Un ancien serveur sans ce champ ne certifie rien.
Le renommage protège contre l’arrêt du processus, sans garantie contre
une panne physique du disque.

La commande de stock circule seule pour permettre la comparaison avec le
moteur natif. Elle reste provisoire jusqu’au reçu du carnet. Avant le
reçu, la sauvegarde contient le stock antérieur et peut contenir
`pendingStock`. À la reprise, un débit interrompu laisse la demande ouverte,
un crédit interrompu laisse la caisse à décharger. Le reçu accepté remplace
simultanément le snapshot et cette intention. La livraison reste distincte
du paiement. L’inspection native signale la série de la dette active et la
dernière décision exécutée pendant le rejeu, même en cas de choix concurrents
ou de réputation plafonnée. Le registre conserve `payment` (due, paid, closed).
Une ancienne livraison sans preuve garde un paiement inconnu.

Pendant le transfert et jusqu’à la clôture du contrat côté bénéficiaire,
les cartes vérifiées rejouent les lots non vides avant diffusion. En mode
persistant ces lots attendent aussi le renommage. Les ordres ordinaires
restent en file pendant un reçu de stock. Le client de case joint à chaque
commande un identifiant aléatoire de 16 octets en hexadécimal. Ce reçu
facultatif suit le lot sans entrer dans le sim. Le carnet garde au plus
64 identifiants par côté et par entrée (campOrders, donorOrders), sans
les commandes. La salle filtre les doublons récents (256) et ceux encore
dans le carnet. Un reçu signifie que le lot a été traité, même si le sim
a refusé l’action. En reprise automatique, le client compare les envois
sans réponse à ces identifiants. Une absence reste incertaine. Aucun rejeu
automatique, y compris hors fenêtre. Un nouvel onglet ne connaît pas les
envois du précédent. Un reçu relayé dans un lot après le retour prouve aussi
le traitement (`provenReceipts`), même sous l’ancien identifiant du joueur.
Le compte des ordres sans réponse reste affiché chez leur auteur jusqu’à
cette preuve ou son accord, y compris après l’abandon et « Réessayer ». Une
salle nommée ne joint pas de reçu : seul l’accord du joueur l’efface. Ces ajouts facultatifs ne changent ni les octets du sim
ni la lecture des anciennes sauvegardes.

### Le col

La route sûre reste celle de findRoute. Après au moins une étape commune,
le moteur du monde recherche une case de montagne hors du trajet voisine
de deux cases de ce trajet. Il garde le plus grand gain strictement positif
dans l’ordre déterministe des voisins. Une traversée guidée coûte six
heures de jeu et doit être achevée avant les quinze jours d’hiver.
Les autres entrées coûtent le prix du biome. Aucun col sans gain, enneigé
ou inaccessible ne peut être proposé. Le choix du col est recalculé au
départ puis contrôlé au retour de l’éclaireur. La réponse doit laisser
cinq secondes avant la bifurcation ou l’échéance du contrat. Un reçu
arrivé après la bifurcation ne déplace jamais la caravane.

Chaque don récent conserve schedule, les heures cumulées d’entrée par
case. currentTile suit ce tableau et remainingHours donne le délai réel.
Le tronc commun garde ses heures d’entrée. Le globe compare le détour
ambre au col turquoise. Les anciennes sauvegardes sans schedule gardent
l’interpolation antérieure, y compris acceleratedAt si présent.
Le manifeste reste inchangé. La réception et le paiement sont distincts.

## Le vent des brandons

La v21 ajoute les fronts facultatifs de `aid_book`. Seuls les deux
propriétaires voient le récit. Le relais retient le dernier front par
paire tant que ses cases ne sont pas engagées ailleurs. Une prairie ou
savane active depuis au moins 600 ticks peut être en amont. Pour chaque
paire orientée de voisins de propriétaires distincts, un tirage stable
(graine, cases, jour) sur trois ouvre la fenêtre. La latitude et la
longitude fixent la composante dominante du vent vers l’aval.
Chaque camp doit être ouvert par son propriétaire au déclenchement.
À l’impact, un absent est épargné, sans rappel ultérieur.

Le propriétaire transmet `aid_order` avec camp local, donor voisin,
serial égal au jour du front, count à 1, pawn, job et action break, herd
ou beat. Le premier ordre valide réserve la sortie. Le relais contrôle
la disponibilité actuelle par rejeu natif et Rust la vérifie de nouveau
au départ. Le travail peut échouer si le colon devient indisponible
ou si le site change. Les boutons affichent une prévision réactualisée.
La commande 34 n’est jamais admise directement d’un joueur.

| Action interne | Sens | Reçu, octet 9 |
| --- | --- | --- |
| 4 | Terre nue sur 3 à 5 cases d’herbe libres, perpendiculaires au vent | Nombre de cases |
| 5 | Repli du troupeau vers une pièce ou les colons | Bêtes à couvert ou groupées à la fin |
| 6 | Sans troupeau, battue des braises | 1 si achevée |
| 7 | Impact de 1 ou 2 brandons | Nombre de foyers réellement allumés |

Le premier octet du nonce donne le vent (0 est, 1 sud, 2 ouest, 3 nord).
Le champ serial de la commande porte le colon et count le plafond à
l’impact. Les octets 10 à 13 du reçu portent x,y en u16 petit-boutiste
(poste de travail ou dernier foyer). Seul un résultat positif protège.
Un coupe-feu retire une volée locale et, en amont, une volée chez le
voisin. Les autres sorties réussies couvrent les deux volées locales.

Le serveur conserve le tick de fin avec le snapshot vérifié avant de
diffuser le départ. Après redémarrage, il attend le reçu du même travail
sans réinjecter l’ordre. Le résultat est publié après validation de
l’ensemble du snapshot et, en mode persistant, écriture du monde.
Les anciens mondes n’ont pas de front. Aucune commande automatique en
solo ou en salle nommée. La version d’IPC natif ne change pas.

### Rappel face au feu

En v22, le propriétaire envoie aid_order avec action recall, camp,
donor, serial du front, count 1, pawn et job 35 (garde) ou 27 (lutte).
Le relais vérifie la paire et le propriétaire. Le moteur revérifie le
colon vivant, debout et toujours engagé. Jamais de pause de décision.

- Pendant la garde, la commande interne 34 action 8 reprend le nonce de
  la sortie, avec count 35 et le colon dans serial. Le lot doit encore
  pouvoir être enregistré avant le bilan. L’octet 10 du reçu sans travail
  indique le rappel (1) ou le blocage (2). Le tick de bilan ne bouge pas.
  Une garde interrompue ne crée pas de bande et ne retire aucune volée.
  Les animaux qui ont déjà marché conservent leurs positions.
- Après un départ de feu, count 27 et un nouveau nonce demandent le
  retour d’un pompier. Le reçu donne en 9 le résultat (0 trop tard,
  1 retour, 2 pas de chemin). Les compteurs de travail et d’impact
  dans le registre du monde ne changent pas. FireSide.recall rend
  le dernier résultat visible dans les deux camps.
- Retreat s’ajoute à la fin de Job, avec destination, budget de reprise
  et attente. Le chemin du pawn reste sérialisé normalement. La lecture
  des anciens jobs et reçus reste inchangée. Le champ recall est facultatif.

### Relève des pompiers

En v23, après impact, le propriétaire peut conserver le pompier en
poste (aucun ordre), le rappeler ou envoyer une relève. Pour une relève,
`aid_order` porte `action: "relief"`, le camp, le voisin dans donor, le
jour dans serial, count 1, le pompier dans pawn, le renfort dans helper,
son activité dans job et la case du foyer dans target [x,y]. Le relais
verrouille la salle comme pour le rappel. Commande interne 34, action 9,
serial = pompier, count = activité du renfort. Le nonce contient x, y,
deux octets aléatoires puis l’id du renfort en u32 petit-boutiste. En
cas de collision avec le reçu précédent, le relais inverse le premier bit
du premier octet aléatoire avant l’envoi. Le rejeu natif vérifie tout le snapshot.

Le moteur exige que le pompier réserve encore ce foyer vivant et que
l’autre colon soit disponible pour la tâche annoncée. Il calcule les
deux trajets avant de déplacer la réservation et la progression. Aucun
déplacement instantané. Le travail attend l’arrivée. Les règles normales
de lutte et de repli s’appliquent à chaque pas, y compris si le chemin
se ferme ou si le foyer s’éteint. L’octet 9 du reçu vaut 0 (trop tard),
1 (relève envoyée), 2 (trajet bloqué) ou 3 (renfort indisponible).
Le champ recall publie late, relieved, blocked ou unavailable. Le bilan
de l’amont et les volées déjà reçues restent intacts.

Lecture fire_relief(id) vide hors lutte. Sinon x, y du foyer, progression
en centièmes de tick puis une ligne par trajet, dans l’ordre aller actuel,
retour proposé et douze autres colons vivants au plus. Une ligne contient
id, activité, disponibilité, durée de marche en ticks (MAX si impossible),
nombre de positions à une case ou moins du feu, intensité maximale, x et y
de la première position à ce maximum, nombre de points et couples x,y,
départ compris. La marche est estimée à état constant. Aucun effet sur
le hasard, le hash ou le snapshot.

### Apport de repas

La v24 ajoute la commande 35 BringMeal. Série de Portion, bénéficiaire,
pile, activité du bénéficiaire (u8), porteur, activité du porteur (u8).
Les autres champs sont des u32 postcard. L’indice 34 reste interne.
Le premier ordre valide prend la réservation. La commande 32 avec
annulation reste valable pendant les deux marches (activité 37).
Les jobs AwaitMeal (37) et Bring (38) sont ajoutés en fin d’enum.
Le premier contient le rendez-vous et le porteur, le second une pile
optionnelle retirée du sol, avec sa fraîcheur et son id d’origine.

La lecture meal_plan(id) reprend portion_offer. En état 1, après les
11 entiers, trajet direct puis disponibilité (0 disponible, 1 urgence,
2 retour impossible, 3 aucun volontaire, 4 pile inaccessible au porteur).
Si disponible, suivent id du porteur, activité, trajet à la pile et
trajet retour. Un trajet commence par le nombre de points puis les
couples x,y, départ inclus. État 11, après le code viennent x,y de la
frontière puis x,y de la pile. États 12 et 13, approche puis transport,
les 11 entiers sont suivis de l’id du porteur. En transport la position
est celle du porteur. Les notes utilisent l’événement 56 de chaque colon.

### Protocole 25 — La lanterne du col
Commande 36 Beacon (phase u8, colon u32, activité u8, arrêt booléen).
La phase observée arbitre deux ordres du même bundle. Seul un départ
valide change la phase, l’arrêt vaut refus avant tout départ. Job 39,
événement 58 avec note du carnet indexée par séquence.
Le marqueur 0x5252 ajoute la balise après les données de secours, leur
suivi et le contrat optionnel. Le reçu éventuel reste dans les 14 derniers
octets pour le serveur monde. Sans balise les octets sont
inchangés. Le lecteur accepte encore les anciennes fins.

La trame beacon est vide ou contient phase, x, y, ticks restants,
premier et second id (MAX en leur absence). Phases 0 choix, 1 montée,
2 volet tenu, 3 mèche en route, 4 allumée, 5 interruption, 6 délai,
7 refus. La lecture beacon(true) ajoute six valeurs par candidat, id, tâche,
durée de marche (MAX si aucun chemin), satiété en %, risques du trajet
et risques de l’attente. Au premier choix, l’attente indique les risques
supplémentaires si le colon tient jusqu’à l’échéance. Au second, elle
concerne la personne au volet pendant la marche du porteur. Bits 1 faim
critique, 2 humeur sous le seuil de crise, 4 fatigue, 8 feu sur le trajet.
beaconRoute(id) donne les couples x,y depuis la case du colon.

### Protocole 26 — Le miroir de Lise

La commande 36 conserve ses quatre champs. Dans la fenêtre de Lise,
8 envoie un gardien au volet et 9 à la lisière. L’arrêt vaut refus.
Seul le premier ordre valide passe. Le numéro de tâche évite d’interrompre
une nouvelle activité sur une lecture périmée. L’activité reste 39.
Les notes du carnet utilisent 58 et les souvenirs les clés p + id.
La fin 0x5253 insère la traversée entre la balise et le reçu éventuel.
Les fins antérieures restent lisibles. Une lampe déjà allumée dans une
ancienne partie n’a ni ciel mémorisé ni traversée.

La phase de la balise reste 4. Dès la visite, beacon ajoute six entiers
après les six habituels. Étape, x et y de Lise, ticks avant la prochaine
échéance, orage à l’allumage (0 pluie, 1 orage), id du gardien ou MAX.
Étapes 1 attente, 2 montée au volet, 3 vers la lisière, 4 marche seule,
5 marche ensemble, 6 arrivée seule, 7 arrivée avec guide, 8 refus,
9 silence, 10 interruption. Pendant l’attente, beacon(true) ajoute pour
chaque gardien disponible id, tâche, repos en %, durée jusqu’au volet,
durée du trajet par la lisière, satiété en %. MAX marque une option
indisponible. beaconRoute(0) rend le trajet de Lise depuis la lisière,
case de départ comprise.

### Protocole 27 — Le relais au volet

Commande 36, phase 10 seulement à l’étape 11 (guide interrompu).
Arrêt vrai pour renoncer. Sinon le second gardien doit être disponible,
encore à la tâche indiquée et pouvoir atteindre le volet avant la limite.
Une commande tardive de phase 8 ou 9 reste sans effet. Les étapes 2, 4
puis 6 servent aussi au relais. Un échec du second gardien termine le
passage à l’étape 10. Les étapes 8 et 9 distinguent refus et expiration.

Après incident, trois valeurs suivent les douze habituelles dans beacon.
Motif initial, id du guide (MAX sans guide), motif du second échec (0 si
aucun). Les motifs 1 à 10 désignent crise, repas, alerte, incendie,
route coupée, nouvel ordre, manque de repos, gardien hors de combat,
retard et changement de tâche. En étapes 1 et 11, beacon(true) ajoute
des groupes de huit valeurs, les six de la v26 puis les risques du
guide et du volet (masque 1 faim, 2 crise, 4 fatigue, 8 trajet compromis,
16 effort du volet incertain). Aucune prédiction des tirages.

La fin 0x5254 ajoute l’incident après la traversée et avant le reçu
éventuel. Sans incident, la fin 0x5253 reste lisible et conserve
désormais l’échéance pendant le guidage. Si le guide était déjà parti
en v26, cette date avait été effacée. Il continue, sans délai inventé
en cas d’interruption. Checkpoints natifs 8 à 26 toujours relus.

### Protocole 28 — La première gelée

Commande 37 Frost (action u8, colon u32, job attendu u8). Actions 1 coupe,
2 garde, 3 refus. Le premier ordre valide clôt le choix. Job 40, événement
59 avec note du journal. La fin 0x5255 conserve les options de balise et
traversée, l’incident éventuel puis la nuit avant le reçu. Les checkpoints
des protocoles 8 à 27 restent acceptés.

Trame frost vide ou seize u32 : choix (0 attente, 1–3 comme la commande,
4 silence), colon (MAX si aucun), x, y, ticks avant minuit et avant 6 h,
prévision en dixièmes signés, plants et bêtes exposés au soir, légumes
coupés, plants gelés, bêtes à couvert, ticks consacrés, en mission,
bilan disponible, nombre de bêtes appelées. frost(true) ajoute pour chaque
possibilité action, colon, job, ticks jusqu’à la première coupe ou à la
prise de garde, x et y. Le moteur revalide ces possibilités à réception.

### Protocole 29 — Fourrage sous abri

Commande 38 BringFodder (colon u32, activité attendue u8, pile u32, quantité
u32 de 1 à 5). Job 41 ajouté après Bring. La première commande valide
pendant la garde réserve exactement la part annoncée. Le moteur recalcule les
deux marches et le coût avant acceptation. Une interruption après ramassage
repose la pile avec sa fraîcheur sur la case du porteur. À la livraison le
gardien la réserve dans sa pièce. Le repas ordinaire de la première bête
concernée dans la pièce peut la prendre après le test de pâturage et avant
le stock automatique. Le reliquat éventuel de la pile d’origine reste libre.
La fin 0x5256 remplace la nuit par le couple nuit et suivi alimentaire.
Le lecteur accepte les checkpoints 8 à 28 et préserve 0x5255 tant que le
suivi est vide, notamment au contrôle du hash après restauration.

La trame frost(false) garde les seize entiers initiaux. La cohorte inclut
désormais les bêtes déjà sous toit qui devraient chercher à manger avant
l’aube. Suivent, à partir de 16, les bêtes sous le seuil de repas (MAX pour
un ancien bilan sans suivi), pertes, unités prises automatiquement, unités
mangées du dépôt, repas au pâturage, travail du porteur en ticks, id du
porteur, quantité engagée, phase, stock libre et fourrage libre hors stock.
En position 27 vient le nombre de bêtes susceptibles de chercher un repas
d’ici à 6 h. Les phases 0 à 7 signifient libre, collecte, transport, dépôt,
consommation, interruption, dépôt disparu et libération sans consommation.

frost(true) conserve le format v28 tant que le choix est ouvert. Une fois
le choix fait, les 27 premières valeurs sont celles de la trame. À partir de
27 chaque offre donne colon, activité, pile, quantité, genre, x, y, durée en
ticks, indicateur de prélèvement en stock, nombre de points puis les couples
x,y du trajet, départ compris. Les piles complètes passent avant les
partielles, puis distance, x, y et id. Une offre par personne.

### Protocole 30 — Repas manqué sous le toit

Aucune commande supplémentaire. Dès le premier échec sous toit, la fin
0x5257 contient les données de la 0x5256 avec un couple nuit et suivi
facultatif, puis le repas manqué. Tant que la fiche est absente, l’écriture
ancienne est conservée. Le serveur accepte les checkpoints v8 à v29.
Le protocole réseau change car l’état et le hash peuvent diverger après
cette tentative.

`missed_meal()` donne `frame.missedMeal`, vide avant l’échec. Ensuite
les indices 0 à 8 donnent l’id de la bête, l’espèce, x et y courants
(à défaut ceux de l’échec), le gel, les unités réservées et libres hors
stock à l’échec, l’issue et le délai en ticks avant consommation.
Les issues 0 à 4 signifient attente, pâturage, ration apportée, stock et
disparition sans repas. En attente suivent les quantités actuelles
réservées, libres hors stock et libres en stock. Une paire x, y facultative
indique la pile libre sur une case franchissable sans zone. En son absence
une pile réservée est signalée par x, y et l’id du réservataire. L’ordre
de préférence dans chaque groupe est distance de Chebyshev, x, y puis id.

Le joueur peut tracer une case de stockage par SetZone. Deux ordres
identiques ont le même effet qu’un seul. Cet ordre concerne le terrain,
sans réservation de la pile. Si la situation change en transit, les
mêmes règles que pour un tracé manuel s’appliquent, y compris si un
autre joueur a changé la zone ou si la pile a disparu.

### Premier panier · protocole 31

Commande 39 `HarvestMeal` puis booléen postcard (0 garder, 1 partager).
Premier choix valide du bundle uniquement. Aucun effet sans offre active.
Job 42 `Feast`. Événement 56 au partage effectif avec entrée du journal.
Le marqueur final 0x5258 ajoute le panier et le repas animal facultatif
avant les données communes, reçu monde toujours en dernier. Les formats
antérieurs restent inchangés sans récolte.

`frame.harvestMeal` est vide avant la récolte. Ensuite, dix entiers
donnent phase (0 proposition, 1 retrait, 2 trajet et présence, 3 partage
achevé, 4 refus, 5 expiration, 6 interruption), identifiants du récoltant
et du convive, x, y, légumes libres, coût, solde théorique borné à zéro,
partage possible et ticks restants. La clé `basket` de `storyNotes`
conserve la page achevée avec les noms du jeu, même après sortie du journal.

### Panier reporté · protocole 32

Même commande et même marqueur. Les variantes internes 7 à 12 ajoutées
à la suite des phases v31 représentent le suivi de faim, le report et
les quatre étapes du retour (offre, retrait, trajet, partage achevé).
La variante interne 13 (phase publique 8) mémorise un accord au retour
quand le départ immédiat est impossible. Le premier choix valide gagne,
y compris devant un refus ou un doublon dans le même tick. Le moteur
revérifie les conditions après la mise à jour des métiers. Sans départ
avant l’échéance, le repas est interrompu. Aucune réservation en attente.
Une offre v31 sans historique reste jouable mais ne pourra pas être
reportée. Les sauvegardes sans panier gardent leur format.

La trame conserve les dix premiers entiers, avec la phase publique 7
pour l’attente d’une récolte ultérieure. Elle ajoute trois entiers
pour le retour (1 pendant les quatre étapes et l’accord en attente), le minimum de légumes
libres à garder et le suivi de faim continue (1 tant qu’au moins un
des deux convives a eu faim à chaque tick observable de la première
offre). Les refus, interruptions et expirations sont définitifs.
Une commande pendant le report est sans effet. L’ordre ne contient
pas de numéro d’offre et porte sur celle active au tick d’application.

### Accord au premier panier · protocole 33

Commande 39 inchangée. Seule la première réponse du tick est traitée.
Sur une offre, faux refuse et vrai autorise le départ immédiat ou différé.
En attente (phase 8), faux annule définitivement (phase 9), vrai est sans
effet. Une fois la pile réservée, aucune réponse ne change le trajet.
Comme en v32 la commande vise la proposition active à réception.

Sous 0x5258, les variantes internes 14 et 15 représentent le premier accord
sans puis avec suivi de faim continue. La variante 16 marque l’annulation.
Aucun champ ajouté au snapshot. Une attente sans départ expire en phase 5,
sauf disparition d’un convive (6) ou faim continue à la première échéance
(7, nouvelle décision au retour). Le moteur vérifie les conditions après
les métiers à chaque tick d’attente. Seul un départ réserve deux légumes.

La trame ajoute en indice 13 le premier motif applicable, ou zéro.
1 convive absent, 2 faim, 3 fatigue, 4 maladie, 5 urgence, 6 satiété,
7 travail incompatible ou charge, 8 faim ailleurs dans la colonie au
retour, 9 réserve insuffisante, 10 piles trop petites, 11 trajet introuvable
parmi les candidats testés. Les indices 3 et 4 suivent le lieu courant
pendant l’attente. Le délai (9) couvre aussi le trajet et le repas.

### Premier chantier à deux (v34)

La commande postcard 40 TeachBuild contient un booléen (1 transmettre,
0 poursuivre sans leçon). Une seule offre par colonie, donc aucun numéro
de renouvellement. Le premier choix reçu pendant la phase 0 ferme le
choix, y compris face à des réponses opposées dans le même bundle.
Le serveur valide l’octet. Le sim vérifie les deux colons, la disponibilité
et l’accès avant de libérer l’activité de l’apprenti. Le refus et le silence
ne réservent rien de plus. Le métier 43 Apprentice est ajouté en fin d’enum.

La lecture lesson donne un tableau vide ou quinze u32. Dans l’ordre :
phase, id du guide, id de l’apprenti, x, y, BuildKind, niveaux de
construction à l’offre (guide puis apprenti), activité de l’apprenti
(actualisée jusqu’au départ), démonstration effectuée et prévue en ticks,
XP réellement acquise pendant la pratique, travail effectué et requis en
centièmes de tick (zéro si le plan a disparu), id du plan. Phases 0 offre,
1 marche, 2 démonstration, 3 pratique, 4 terminé, 5 refus, 6 occasion
passée, 7 interruption. En solo le réglage de ralentissement réagit à
l’entrée en phase 0. Le multijoueur conserve la cadence commune.

La fin 0x5259 enregistre la leçon, les options panier et repas manqué,
puis le même bloc commun que 0x5258. Sans proposition, l’écriture des
versions précédentes est conservée. Le carnet (clé lesson) et les deux
fiches (clés p + id) dérivent du même état terminé, avec les noms figés
et la position d’origine, même si le bâtiment disparaît ensuite.

### Premier ouvrage autonome (v35)

AssignBuild (41) encode Option<u32> (0 pour les priorités habituelles,
1 puis id pour le plan proposé). Seul le premier choix valide s’applique.
Le moteur propose un plan sans travail effectué, prêt et libre en priorité,
puis par distance de Chebyshev au novice, x, y et id. Il vérifie encore
l’id à réception. Un plan en livraison garde son livreur. La construction
automatique l’ignore jusqu’à l’arrivée des matériaux ou la fin de l’ordre.
La commande n’écrit aucune priorité et ne confère aucune XP.

En phase publique 4, lesson ajoute en indice 15 un état (0 choix libre,
1 priorités, 2 livraison, 3 construction, 4 annulé, 5 urgence, 6 ordre
interrompu, 7 travail partagé, 8 ouvrage terminé, 9 disparu). Si un plan
est proposé, confié ou achevé, suivent id, x, y, BuildKind, livré, coût,
travail effectué et requis en centièmes, Material et XP à l’achèvement.
La clé soloBuild et la fiche du novice portent le résultat.

Sous 0x5259, la variante interne Follow est ajoutée après Interrupted.
Les anciennes variantes restent lisibles. Le suivi conserve la contribution
par id de plan tant qu’il existe. La somme des gestes doit couvrir tout
le travail au moment de la finition, quelle que soit la provenance de
l’ordre. La disparition du bâtiment est définitive pour ce souvenir.
### La nuit des étoiles filantes (v36)

WatchStars (42) prend un octet. 0 préserve le repos, 1 choisit le point
proche, 2 l’horizon, 3 écourte une sortie déjà commencée. Le premier
octet valide du tick tranche, les suivants sont ignorés. Une invitation
n’autorise que 0 à 2. Les clients plus anciens ne connaissent pas le
job Stargaze (44). La fin 0x525a ajoute la nuit au groupe du chantier,
la leçon y est optionnelle et le reçu monde reste en dernière position.
Les sauvegardes sans nuit gardent leur format.

La trame stars est vide avant l’offre. Ensuite viennent la phase
(0 invitation, 1 marche, 2 veille, 3 réussite, 4 repos, 5 expiration,
6 nuages, 7 interruption, 8 passage ou vue perdus, 9 sortie écourtée),
les deux ids, le délai restant, le site (0 proche, 1 horizon), les ticks
observés ensemble, le compte et la période. Puis pour chaque site x, y,
durée du trajet le plus long, nombre de passages visibles et perte estimée
en points de repos arrondie au supérieur. Les places sont (x,y) et (x+1,y).
L’événement 60 conserve le compte. Les notes stars et starsResult portent
le duo et le dénouement, p + id les souvenirs individuels, e + séquence
la ligne du journal. L’album local ne retient que le type 3, deux indices
du catalogue de prénoms, le nombre observé et le site.

### Version 37 · La pierre du matin

Commande 43 SeekStone, un octet (0 refuser, 1 partir, 2 interrompre).
La première décision applicable ferme l’offre. Une interruption n’est
possible qu’à partir du tick suivant. Les commandes de déplacement et les
urgences gardent la priorité. Job 45, événement 61 (argument = issue).
La fin 0x525b insère la piste avant les étoiles dans le premier tuple
de 0x525a. Sans piste, le format précédent reste exact.

Après les 18 entiers de stars, si la piste existe, viennent la phase
(0 choix, 1 aller, 2 fouille, 3 retour, 4 minerai livré, 5 rien,
6 refus, 7 silence, 8 interruption, 9 obstacle), l’id du chercheur,
x et y de la piste, x et y de départ, délai, durées aller, fouille et
retour, fouille écoulée et indice de découverte visible au retour.
En phases 0 à 3 suivent la satiété, le repos, les pertes estimées des
deux besoins en millionièmes, le sommeil, la probabilité en pourcentage
et les couples x,y du trajet aller hors départ. Durées en ticks.
Le fait 4 de l’album garde uniquement un index du catalogue des prénoms,
la phase terminale et le site de la veille.

### Version 38 · Piste conservée

Commande 43 inchangée. 1 autorise le départ immédiat si disponible
ou le passage en attente. 2 annule aussi cette attente dès le tick
suivant. 0 refuse uniquement une offre. Le premier choix applicable
l’emporte. Le délai de réponse reste de 1 800 ticks. La confirmation
remplace l’échéance par celle de conservation comptée depuis l’offre.
Dans la phase 10, started date l’accord. Au départ il date la marche.
Aucun champ ajouté au snapshot. Les variantes sont ajoutées à la fin
de Leg sous 0x525b, les anciens checkpoints restent lisibles.

stars[18] ajoute 10 attente, 11 faim à échéance, 12 sommeil à échéance,
13 activité à échéance, 14 annulation avant départ et 15 danger.
En phases 0 à 3 et 10, stars[34] indique 0 libre, 1 sommeil, 2 faim
(prioritaire), 3 activité. [35] garde la probabilité, [36] indique
pendant le choix les ticks restant avant la perte de la piste en cas
d’accord (0 sinon). Le trajet commence en [37]. [24] décompte le délai
de réponse puis celui de conservation. Aucune entrée d’album en attente.

### Version 39 · Relais de la piste

43/3 demande un départ immédiat du second témoin en phase 10 seulement,
à partir du tick suivant l’accord et avant l’échéance. Le sim vérifie à
nouveau l’état, l’activité, la sécurité et le trajet au tick de l’ordre.
Un relais impossible laisse l’attente intacte, sans mise en file. Le
premier ordre applicable l’emporte. Le lieu, la durée de fouille et le
résultat restent les mêmes. Aucun ajout au snapshot 0x525b.

Pendant l’offre ou l’attente, un détour temporaire vide le trajet et
met les durées de marche à zéro au prochain contrôle (30 ticks).
Un obstacle sur la cible reste éliminatoire. Au départ, trajet obligatoire.
Hors attente, le trajet commence toujours en [37]. En phase 10 seulement,
[37] vaut 1 si le trajet initial est indisponible. [38] indique le motif
du second témoin (0 à 3 comme [34], 4 sécurité ou repos, 5 trajet).
Si libre, [39..48[ donne id, x, y, aller, retour, satiété, repos et
leurs deux coûts estimés. Les couples x,y commencent en [48].
La note stoneOther contient son prénom. Après le relais, seeker et
le souvenir final désignent la personne effectivement partie.

### Réserves et feu de camp · lecture locale

Protocole 39 inchangé. Le Worker interroge `kitchen()` à la demande
quand les réserves sont ouvertes. Aucune commande nouvelle. Confirmer
utilise Build, annuler utilise CancelBuild sur une case. La proposition
ne réserve rien et peut devenir caduque avant le retour du bundle.

Douze u32, puis couples (id, qualité + 1) des colons vivants. Phase,
x, y, bois livré, coût, intervenant (0 absent), pourcentage, plats au
sol, bois libre au sol, plus grande pile crue libre, bois restant pour
les postes, taille de la recette. Qualité 0 viande ou légumes crus,
1 indéterminé (baies ou aucune prise), 2 repas cuit, selon le dernier
appel à nourish. Aucun historique déduit des variations du stock.

Phases 0 sans proposition, 1 case proposée, 2 plan, 3 plan sans
bâtisseur accessible, 4 collecte, 5 transport ou cuisson, 6 objectif
atteint, 7 feu réservé, 8 pile insuffisante, 9 sans cuisinier valide,
10 faim ou fatigue, 11 occupé, 12 trajet non confirmé, 13 en attente.
Chantier 14 case occupée, 15 livraison en cours, 16 aucun bois libre,
17 aucun livreur valide, 18 trajet du bois non confirmé.
Le diagnostic privilégie une cuisson active, puis un feu libre par x,y,
sinon un chantier. Pour la proposition, tester au plus douze cases par
centre dans un rayon de six autour de la première pile stockée ou du
centre, puis de trois colons au plus. Une case libre sans zone, pile,
chantier, occupant, réservation ni incendie doit avoir une voisine
accessible à un bâtisseur. L’accès futur aux ingrédients n’est pas garanti.

## Rationnement des réserves · v40

Commande joueur 44 Ration, booléen postcard strict. Seul le premier
changement de régime du lot s’applique. Les demandes identiques au
régime en vigueur sont sans effet. Un jour de jeu, arrêt possible dès
le pas suivant. Retour normal au terme, sans nouvel ordre. Un nouveau
jour remplace le bilan du précédent.

La fin 0x525c conserve l’échéance absolue, l’annulation et les prises,
puis piste et nuit facultatives et les couches précédentes. Avant la
première activation, aucun octet supplémentaire. Les checkpoints natifs
8 à 39 restent lisibles. Un pair v39 ne peut pas rejoindre une salle v40.

Lecture rations() à la demande dans les réserves. État (0 jamais,
1 actif, 2 terminé, 3 annulé), ticks restants, puis groupes de cinq
entiers dès la première activation. Identifiant, unités crues mangées,
plats mangés, gain de satiété après écrêtage cumulé en millionièmes,
unités laissées par le plafond par rapport à la prise prévue. Unités
laissées et stock final ne sont pas interchangeables. Les repas
individuels incluent les apports et les urgences. Le panier partagé
à deux reste hors de ce relevé. Les prises déjà faites par les colons
sortis restent au bilan.

Lecture locale rationAdvice() dans les réserves, sans commande ni
état supplémentaire. Cinq u32 donnent le conseil (0 indéterminé,
1 partage possible, 2 réserves suffisantes), le nombre de colons
mobiles affamés sans prise ni trajet de repas, le plus grand reste
possible sur une prise ordinaire, le nombre de colons mobiles et
celui des urgences mobiles. Voir [le banc](benchmarks/recits/rations-choix.md).

## Remplacer le secouriste en marche · v41

Commande 45 ReplaceMedic, dans l’ordre série, tick observé, patient,
titulaire, remplaçant (cinq u32), activité du remplaçant (u8), délai
de compression et nombre d’ennemis annoncés pour lui (deux u32).
La commande 33 reste réservée au patient libre et à l’annulation de son
ordre. Une v40 est refusée en salle. Aucun changement de snapshot ni
d’IPC. Les checkpoints natifs v8 à v40 restent lisibles.

Pour firstAid en état 3 uniquement, la première ligne reste le titulaire.
Chaque ligne insère après le nombre de points et avant les coordonnées
un motif u32. 0 autorise la comparaison ou le remplacement, 1 indique
l’arrivée ou le soin commencé, 2 l’absence de saignement, 3 une destination
périmée, 4 le danger (départ en feu ou plusieurs ennemis), 5 un délai
égal ou supérieur. Les autres lignes, triées par délai puis id, sont
les candidats disponibles avec chemin praticable hors feu.

Au plus 120 ticks après observation, recalcul des deux délais au tick de
commande. Le même titulaire doit encore marcher sans progrès pour ce
patient qui saigne. Le remplaçant doit rester disponible dans la même
activité, comprimer strictement plus tôt que le titulaire et respecter
les deux plafonds observés. Un seul ennemi à portée est toléré, comme
pour une reprise de trajet. Aucun abandon avant validation. Un succès
avance la série et crée le même Tend sur ordre que la commande 33.

## Trajet du triage automatique · v42

La v41 ne simule pas les corrections et ne peut plus rejoindre la salle.
Les checkpoints v8 à v41 restent lisibles. Aucun changement de commande,
d'IPC, de sauvegarde ou de format de firstAid. En état 3, le trajet et
les délais tiennent compte du contact sur la route périmée. Le motif 3
reste possible avant une bifurcation ou en cas de refus. Le nouveau
trajet est celui de Tend, visible dès la lecture suivant la décision.
La commande 45 reprend le même calcul pour comparer le titulaire.

## Secouriste blessé · v43

La v42 ne sait pas jouer le soutien. Même format de sauvegarde et
d'IPC, checkpoints v8 à v42 lisibles. Dans firstAid du secouriste,
état 5 si aucune réservation sur lui, saignement en cours et pansement
au contact après hémostase d'un premier blessé stabilisé. Après le
délai fatal viennent l'id de ce premier blessé et les ticks restants
de pansement, puis les candidats au format de l'état 3 sans titulaire.
Le motif 4 interdit les trajets trop exposés.

Commande 45, bit 31 de danger à 1 pour demander un second soin.
patient désigne le secouriste, owner le premier blessé, helper le
renfort. Les bits bas plafonnent les ennemis à portée. Le client
tolère 60 ticks de plus que l'estimation de compression au moment
de recalculer la marche. Ce plafond ne garantit pas l'arrivée.
Mêmes contrôles de série, âge (120 ticks), activité et trajet.
Le premier soin doit toujours satisfaire les conditions de l'état 5.
Un refus ne produit aucun événement et ne modifie aucun travail.
Une acceptation lance la mission ordinaire sur le secouriste. Seul
le renfort quitte son activité, avec les mêmes limites de poursuite.

## Rendez-vous à couvert · v44

Commande 45. Le bit 30 de danger demande le repli uniquement avec
le bit 31 de soutien. Les autres bits plafonnent le nombre d’ennemis.
La commande 33 annule toujours la mission du renfort. Le premier soin
reste indépendant. Une demande périmée ou sans case hors de portée
ne change rien. Série et seuils identiques au soutien simple.

En état 5 de firstAid, les huit bits faibles du motif gardent le motif
v43. Les suivants donnent l’indice du point de jonction prévu dans
le trajet, départ numéroté zéro. Zéro signifie repli indisponible.
L’estimation temporelle décrit le soutien direct. À la fin du premier
pansement, le moteur recalcule une fois le point sur le trajet restant.
Une impossibilité laisse le soutien direct suivre son cours.

La valeur 128 dans le suivi du renfort signale le choix en attente.
Le départ consomme ce marqueur. Job::MeetMedic ajouté en fin d’enum
contient le renfort, la case et la limite en ticks, activité 46. La
marche utilise le chemin sérialisé du colon. Le renfort garde Tend,
seule réservation du patient. Les reprises de suivi gardent leurs
valeurs 1 et 2. Les checkpoints v8 à v43 restent lisibles.

## Après le combat (v45)

La commande 46 Reunion transporte patient et secouriste (deux u32), puis
un octet de choix (0 laisser souffler, 1 se retrouver). Seule la première
réponse valide à la page unique est retenue. La fin facultative 0x525d
mémorise les compressions puis la page, y compris pendant le trajet.
Un ancien snapshot sans preuve de compression ne crée aucun duo rétroactif.

La lecture reunion est vide ou contient la phase, les deux identifiants
dans cet ordre, le délai et la durée passée ensemble en ticks, puis les
deux couples x,y si les deux colons sont encore présents. Phases 0 offre,
1 marche, 2 conversation, 3 merci, 4 repos, 5 silence, 6 interruption,
7 refus, 8 trajet impossible. Activité 47, événement 62 (phase finale),
prénoms figés dans patient et medic et conclusion dans reunion parmi les
notes du carnet. Les épingles ne circulent pas dans le protocole.

## Trouvailles du camp (v46)

Le protocole 45 tire une autre page avec le même état. La v46 conserve
ChooseStory (28), ses deux choix et les événements 51 à 53. Pages 28
(coffre), 29 (rigole) et 30 (doublure). Le lieu du dépôt est fixé à
l’ouverture et le premier ordre valide attribue au témoin la leçon
28 + 2 × (page − 28) + choix, une fois par personne et par geste.
Les notes du règlement indiquent la case finale après 1 200 ticks.
Aucun champ supplémentaire dans le snapshot ou dans la lecture story.

## Mémoire du tirage (v47)

Les clients v46 et v47 peuvent choisir deux pages différentes à état
initial identique. Commande 28, lectures et événements inchangés.
La fin 0x525e préfixe le contenu de la fin 0x525d par un u32 postcard.
Chaque bit i mémorise une page du catalogue d’indice i sortie des cinq
dernières pages. Tant que ce masque est nul, le format précédent reste
utilisé. Au chargement d’une ancienne partie, les cinq dernières pages
restent exclues et alimenteront le masque à leur sortie. Le passé plus
ancien est inconnu.

### Version 48 · La cache sous la dalle

La page 31 accepte la commande 28 avec 0 pour les baies, 1 pour la pierre
ou 2 pour refuser. Les autres pages ignorent 2. Le premier ordre valide
sur le numéro en attente l’emporte. Le délai et le lieu restent dans Scene
et Stories. L’activité 48 ajoute Salvage en fin de Job, avec le travail
restant au contact. La version 48 relit les anciennes fins, dont 0x525e.
Les événements 51 à 53 portent le lieu dans les notes du journal. À la
clôture, l’octet de branche est nul sans dépôt. Le libellé de refus en
story[15] indique aussi au client de marquer la case story[7..8].

## Montage depuis le côté libre

Version 49. La commande 47 SecureBuild porte deux u32 (plan et colon
signalé), puis une option de couple x,y u32. Sans poste elle annule
uniquement si le même plan menace encore le même colon. Avec poste, le
constructeur doit aussi avoir la réservation et la proposition doit
être encore valable. L’ordre réussi fait disparaître ce risque, donc
une annulation concurrente issue de cette alerte ne peut plus le suivre.
Le premier ordre valable du bundle gagne. L’outil rectangle reste inchangé.

Lecture buildPost(plan, colon) dans le Worker. Zéro puis poste x,y,
durée de marche en ticks et couples x,y depuis la case actuelle. En cas
de refus un seul entier indique un montage absent ou un autre titulaire
(1), une alerte périmée (2), une séparation indéterminée (3), un autre
colon menacé (4) ou aucun trajet sûr trouvé (5).

Outside conserve le code de travail 9, le numéro du plan et le poste.
Le trajet ordinaire du colon est sérialisé. Aucun champ supplémentaire
hors de cette variante en fin d’enum. Les snapshots 48 restent lisibles.

### Retour de dernière issue en coopération

Le client associe un reçu à SecureBuild en salle nommée comme en salle
de case. À l’exécution du bundle, il vérifie joueur, reçu et octets.
Le rang dans la file WASM juste avant insertion désigne la commande à
observer. Le pas commun produit localement le résultat pour ce plan,
sans état durable ni message réseau supplémentaire. Le refus vient
du moteur. Une affectation réussie ne préjuge pas de la pose finale.

#### Reprise du dernier ordre

Extensions facultatives du protocole 49. Le Worker garde une seule
demande pendant dix secondes, sans renvoi. Il tire deux valeurs aléatoires
indépendantes de 128 bits. Le reçu circule comme avant dans les bundles.
La clé privée `command.siteKey` voyage uniquement vers le relais, puis
dans `join.siteResume` (key, from) à la reconnexion. Utiliser WSS hors
développement. Ni nom ni reçu public ne permettent de réclamer la preuve.

La salle lie cette clé au numéro de connexion initial et au reçu accepté.
La table en mémoire contient au plus 64 entrées, utilisables dix secondes
et consommées à la demande du snapshot. Elle disparaît si la salle s’arrête
ou se désynchronise. Le serveur ne copie ni clé ni résultat dans le monde,
les sauvegardes ou les journaux. Les reçus publics existants du monde
gardent leur propre cycle de vie.

Le relais seul peut joindre au snapshot ciblé un `siteHistory` au format
Bundle, du prochain tick de l’ancienne simulation jusqu’au tick précédent
la reprise. Historique continu, rangs préservés, autres reçus retirés,
480 ticks maximum, budget de 16 384 unités (96 + taille brute par commande),
sans FastForward. Le décodeur des snapshots fournis par les clients ignore
ce champ. Le serveur ne calcule aucun effet.

Une occurrence unique du joueur initial, du reçu et des octets établit
la réception. Une copie WASM isolée rejoue cet intervalle avec observation
du rang exact. Seule l’égalité octet par octet du snapshot final avec celui
de reprise autorise un effet ou refus. En cas de divergence, le joueur lit
« Ordre reçu · effet incertain ». Sans correspondance unique, après
expiration, redémarrage, ancien relais ou historique incomplet, il lit
« Ordre non confirmé ». Le chargement ordinaire reste indépendant.

## Version 50 — Les pieds au sec

Page 32, commande 28 avec numéro du carnet et choix 0 planches, 1 pierre,
2 refus. Le premier ordre valide gagne. Le job Pave en fin d’enum porte
le travail restant (activité 49). Les événements 51 à 53 et story[0..15]
gardent le format de la cache. Les matériaux libres en stockage sont
recomptés avant le débit final. Sans pose, aucun débit.

En lecture seule, si la pierre manque, la page 32 peut ajouter un conseil
en story[16], puis éventuellement x, y et outil en [17..19] (mine, stockpile
ou chaîne vide pour suivre). La visée locale n’envoie rien. Le clic sur la
carte utilise Designate ou SetZone, indépendamment du choix du récit.
Aucune extension des commandes ni des sauvegardes.

Fin 0x525f si le seuil mémorisé existe ou si un bit au-delà du 31e indice
est nécessaire. Avant la réunion figurent une option (tick u64, x et y u32)
puis les anciennes pages en u64. Le reste suit 0x525e. Lecture des fins
précédentes sans exposition, extension des bits par zéro. En l’absence
d’extension les anciens octets sont conservés.

## Version 51 — Reprendre le seuil

ChooseStory (28) garde son numéro de page ouverte (serial). Sur la page
32, le choix 3 enregistre le seuil et clôt la page avec le repos habituel.
À partir du tick suivant, le choix 4 lance la pose et le 5 abandonne le
report. Ils ciblent uniquement le numéro mémorisé, même si une autre page
est ouverte. Tant que le report existe, le directeur écarte la page 32.
Un ordre périmé, répété ou concurrent après acceptation est sans effet.

La lecture deferred_paving alimente frame.deferredPaving. Tableau vide
hors report, sinon mêmes indices que story, seule la pierre est proposée
(libellé 4, coût 10, obstacle 12, abandon 15). Les outils restent manuels.
Sur une culture, le repère de pile ne sélectionne aucun outil.

La fin 0x5260 ajoute devant les données de 0x525f le numéro u32, les ticks
de création et de limite u64, le terrain initial et la scène (choix absent
puis 1 pendant la pose). Sans report, les octets restent ceux de la v50.

### Une place à l’ombre (v52)

La page 33 reprend ChooseStory (28) et son numéro de scène. 0 invite, 1
continue. Seul le premier choix valide dans le bundle compte. La marche
emploie Shade, ajouté en fin de Job, code 50. Événements 51 à 53 et notes
e + séquence. La trame story conserve les libellés, délais et coordonnées
usuels. Pour cette page seulement, 18 donne la légende de carte, 19 le
nombre de points du premier chemin puis 20 et suivants les couples x,y des
deux trajets, départ compris. La couleur change au second départ.

La fin 0x5261 précède le report facultatif du seuil et les champs de
0x525f. Elle contient la pause facultative puis le dernier succès éventuel
avec température finale en dixièmes. Chaque pause fige les deux identités,
prénoms, cases, tick de départ optionnel et durée commune. Sans ces données,
les formats précédents restent inchangés. La note shade porte les prénoms,
x, y, température et deux ids pour les portraits. L’épingle locale ne garde
que les indices des prénoms, la case, la température et les portraits.

### Départ décalé vers l’abri (v53)

La page 33 ajoute le choix 2 à la commande 28. Le libellé en story[15]
est vide si le moteur ne propose pas cette option. Le couple et les sièges
sont ceux de la page. Les deux marches sont recalculées à réception.
Si le plus rapide peut partir d’une case moins chaude, il attend la
différence des durées au départ. En cas d’égalité, de trajet nul pour
celui qui attendrait ou d’absence de gain thermique, l’ordre est ignoré.
Les refus, pertes d’accès et urgences conservent leurs effets habituels.
Une invitation acceptée reste le choix 0 dans la scène et l’événement 52.
La note du journal indique qui attend et pour combien de temps.

ShadeWait, ajouté en fin de Job, garde le chemin et le tick absolu de
départ, puis devient Shade. Tous deux exposent le code 50. La fin 0x5261
ne change pas. Le client v52 ne connaît pas ce nouvel emploi.
Chaque fiche donne le siège de son colon. L’album situe l’abri au premier
siège et garde la température extérieure mesurée à la fin de la pause.
