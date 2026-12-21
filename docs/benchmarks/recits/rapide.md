# Les mots de trop en partie rapide

À K = 1, **14 des 36 camps gérés ouvrent la page**, contre 11 avant
le changement. Un récit déjà ouvert pouvait masquer une dispute.
La seule page vue en prairie avant le changement concernait une colonie
en train de mourir de faim.

## Même carte, deux façons de jouer

`cargo run -p sim-cli --release -- disputes` joue les graines 1 à 12,
en 64 × 64, à difficulté normale et climat tempéré identique pour isoler
le terrain. Les biomes diffèrent par la génération et leurs ressources.
Le témoin ne donne aucun ordre. Le joueur de `campaign` revient tous les
600 ticks, organise stockage, cultures, cueillette, couchages, foyer,
enceinte et défense. Ni l’un ni l’autre ne répond aux récits ordinaires.
Chaque trajectoire de référence dure 120 000 ticks, soit **8⅓ jours
simulés ou 33 min 20 s à ×1**. Le temps de calcul sur le PC est exclu.

Sur les 36 cartes gérées, 33 ont une zone de stock, 26 des vivres stockés
et 30 un intérieur à la fin. Il reste 124 colons dans 30 camps.
Sans ordres, aucun camp ne survit à la fenêtre complète. Les totaux ne
changent pas avec le réglage. L’absence de gestion donne du temps pour
parler immédiatement, mais laisse peu de temps pour survivre au prologue.

| Terrain, 12 graines par ligne | Dialogue achevé | Première conversation médiane à ×1 (jours simulés) | Cartes avec dispute | Disputes | Pages avant → après |
| --- | ---: | --- | ---: | ---: | ---: |
| Forêt sans ordres | 12 | 1,52 s (0,006 j) | 9 | 15 | 0 → 0 |
| Prairie sans ordres | 12 | 1,52 s (0,006 j) | 8 | 21 | 1 → 0 |
| Désert sans ordres | 12 | 1,52 s (0,006 j) | 7 | 12 | 0 → 0 |
| Forêt gérée | 11 | 16 min 17 s (4,07 j) | 10 | 27 | 7 → 9 |
| Prairie gérée | 3 | 1,52 s (0,006 j) | 2 | 9 | 1 → 0 |
| Désert géré | 10 | 7 min 42 s (1,93 j) | 8 | 17 | 3 → 5 |

Le premier dialogue est le premier échange **terminé**, relevé par
`last_chat`. Les médianes excluent les non-occurrences. En prairie gérée,
la valeur basse porte sur seulement trois cartes. Il manque un dialogue
sur neuf autres. Les effectifs ne suffisent pas à attribuer ce manque à
un métier ou à un trait précis.

## Ce qui empêchait la scène

Sur 53 disputes des camps gérés avant le changement (95107dc instrumenté), 12 arrivent avant
le tick 33 000 (9 min 10 s à ×1, 2,29 jours), 14 après une page sociale,
13 pendant un récit ou une suite et 3 trop près du récit suivant. Les
11 autres ouvrent la page. Sans ordres, 47 des 48 disputes arrivent trop tôt.
La seule exception, prairie 10, perd un membre du duo après 3 156 ticks
dans chaque branche, même avec le joueur scripté.

Le carnet conserve maintenant le duo au plus une minute à ×1 si la page
courante se termine dans ce délai. Une conversation reprise, une crise,
un départ ou une suite promise annulent cette attente. Une trouvaille
ordinaire peut attendre au plus les dix secondes de réponse en rapide.
Un colon qui meurt de faim suffit désormais à suspendre la proposition.
Aucune modification du hasard, du rayon, de la fréquence des bavardages
ou de la priorité des secours.

Après réglage, les 53 disputes se répartissent entre prologue (12), page
déjà réservée ou passée (21), crise en cours (4), crise récente (2) et
ouvertures (14). Une seule cause est comptée par dispute, dans l’ordre
du code. Les épisodes peuvent concerner d’autres duos selon la version.
La première page arrive en médiane à 20 min 46 s (5,19 j) avant et
22 min 01 s (5,51 j) après. L’augmentation de couverture ne garantit
donc pas une page plus précoce.

## Une décision, deux suites

À chaque ouverture, deux copies du snapshot reçoivent chacune un choix
au tick suivant, puis le même mode de gestion pendant 72 000 ticks
(5 jours, 20 min à ×1). Les chiffres ci-dessous portent sur les camps gérés.

| Issue | Avant | Après | Délai médian après réglage |
| --- | ---: | ---: | --- |
| Billet remis et avis ajustés | 11/11 | 14/14 | 631 ticks, 10,52 s, 0,044 j |
| Nouveau dialogue achevé après billet | 9/11 | 12/14 | 21 515,5 ticks, 5 min 59 s, 1,49 j |
| Premier dialogue apaisé après silence | 8/11 | 13/14 | 37 477 ticks, 10 min 25 s, 2,60 j |

Le billet répare l’avis indépendamment de la prochaine conversation.
Il ne garantit ni amitié ni rencontre. La rédaction demande 600 ticks
disponibles, jusqu’à 3 967 ticks écoulés ici. La fin du silence à 2 400
ticks (40 s, ⅙ de jour) autorise un dialogue sans le déclencher.

**Trois observations sans nouveau dialogue à cinq jours** ont été prolongées
de cinq jours après réglage. Aucun de ces duos n’avait entamé de bavardage
mutuel pendant la première fenêtre. Après billet, Marie et Eva (forêt 1)
se reparlent à 94 909 ticks et Mathis et Louis (désert 5) à 89 581.
Après silence, Marie et Louis (désert 1) sont à portée durant 2 288 ticks
après le délai, sans un seul relevé de fin de tick où les deux sont inactifs
ensemble. Ils se reparlent à 87 955 ticks. Une disponibilité observée en
fin de tick ne garantit ni initiation, ni disponibilité au moment du choix du partenaire.
Aucune réconciliation n’est fabriquée au terme d’un compte à rebours.

[Relevé initial](rapide-avant.csv) et [relevé final](rapide-apres.csv).
`first`, `first_quarrel` et `page` indiquent le nombre de pas écoulés depuis
la création. Les délais de branche partent de la page, 0 désigne un fait
non observé, une case vide une branche non proposée. `lost` indique la
disparition d’un membre, même après réconciliation. `near` et `free`
comptent les ticks proches puis proches et inactifs, après le délai de
silence commun aux mesures. `starts` compte les débuts jusqu’au premier
échange achevé, `later` le délai prolongé, négatif en cas de disparition.
Ces trois derniers indicateurs sont propres au relevé final.

## Reproduction dans Chromium

**Graine 1, forêt tempérée, 64 × 64, K = 1, difficulté normale.**
Le fichier [before-quarrel.bin](../../../crates/sim/tests/fixtures/before-quarrel.bin)
est antérieur à la dispute. Il se régénère depuis la racine du dépôt.

```sh
cargo run --release -p sim-cli -- campaign --seed 1 --seeds 1 --size 64 --days 7 --snapshot-out target/k1.bin
pnpm dev
```

1. Ouvrir une partie solo dans Chromium. Dans la console de développement,
   exécuter le bloc suivant et choisir le fichier généré ou la fixture.
   Le chargement reste en mémoire. La simulation est en pause.

   ```js
   const d = window.__rimlike
   d.paused = true
   const input = document.createElement("input")
   input.type = "file"
   input.onchange = async () => d.loadSnapshot(new Uint8Array(await input.files[0].arrayBuffer()))
   input.click()
   ```

2. Une fois la partie chargée au tick 100 800, lancer
   `await d.rpc("step", 120)`. Le journal (N) affiche la dispute de Marie à
   07 h 21, au tick 100 891. Le carnet conserve « Les dents du peigne ».
3. Fermer le journal et lancer `await d.rpc("step", 1141)`. À 09 h 18
   « Les mots de trop » propose le choix. Aucun ordre de dispute ni
   modification des avis n’a été utilisé.
4. Cliquer sur « Laisser Marie écrire » puis `await d.rpc("step", 1001)`.
   Observer le journal et la fiche d’Eva (`d.selected = 248`).
   Recharger le fichier, répéter les deux avancées puis choisir « Garder
   le rythme » et lancer `await d.rpc("step", 5001)`. Le dialogue reprend
   après le raid. Cette démonstration cesse les ordres de gestion au jour 7,
   ce qui explique les horaires différents de la campagne continue.

| Page précédente | Choix à 09 h 18 |
| --- | --- |
| ![Le peigne reste prioritaire](rapide-avant.png) | ![Coûts pour Marie et Eva](rapide-choix.png) |

| Billet | Travail |
| --- | --- |
| ![Avis après le billet](rapide-billet.png) | ![Dialogue repris](rapide-reconciliation.png) |
| ![Billet à 10 h 25](rapide-journal0.png) | ![Conversation à 17 h 11](rapide-journal1.png) |

La prochaine mesure utile est le temps que deux colons de prairie
passent libres et voisins avant leur **premier** dialogue, par type de
travail. Une disponibilité rare et un choix de partenaire systématiquement
défavorable appelleraient des corrections différentes.
