# Pourquoi les prairies restent silencieuses

**Neuf prairies gérées sur douze survivent sans un seul dialogue en 120 000 ticks.**
Quand les réserves couvrent trois jours, réduire la prochaine cueillette à
onze cases de côté autour du feu suffit à libérer du temps dans huit de ces
neuf camps. Le joueur peut déjà tracer ce rectangle avec l’outil Récolter.
Il laisse finir les ordres en cours. Si les réserves baissent, il élargit
de nouveau la zone.

Il y a un coût. Les neuf camps survivent toujours, avec **37 colons au lieu
de 39** (deux arrivées de moins, aucun décès supplémentaire) et une réserve médiane de **9,9 jours au lieu de 24,8**. La variante
reste une expérience du joueur scripté. Elle ne modifie ni les priorités
ni les déplacements du jeu.

## Où passe le temps

Même [protocole rapide](rapide.md) que sur e95e9c7. Graines 1 à 12,
K = 1, 64 × 64, climat tempéré commun, difficulté normale, 8⅓ jours,
33 min 20 s à ×1. Les colonnes historiques des 72 lignes sont identiques
au [relevé de départ](rapide-apres.csv). Les trois prairies qui parlent
(6, 7 et 10) s’éteignent toutes. Les deux dialogues au tick 91 expliquent
la médiane trompeuse de 1,52 s.

Sur les neuf autres prairies, 681 557 des 4 633 713 observations d’une
paire vivante la placent à deux cases ou moins. Sur 102 252 observations
avec deux activités `Idle`, 96 258 sont à portée et **96 193** de celles-ci
coïncident avec la défense de l’enceinte. Pendant cette garde, `take_post`
peut conserver `Idle` et terminer la recherche de travail. Les 65 autres
observations de fin de tick peuvent aussi correspondre à un travail qui
vient de finir.

Le compteur placé juste avant `try_start_chat` tranche. **Aucun passage**
sur les graines 2, 3, 4, 5, 8, 9 et 11. Les graines 1 et 12 en totalisent
respectivement 1 980 et 439. Aucun début mutuel sur les neuf cartes,
donc aucune interruption observée. Avant un premier échange sans page
sociale ni délai de reprise, un voisin libre à portée aurait suffi.

| Activité des neuf camps | Ticks de colon | Part |
| --- | ---: | ---: |
| Buissons désignés, trajet compris | 1 275 616 | 35,1 % |
| Transport vers le stock | 909 298 | 25,0 % |
| Sommeil, trajet compris | 474 982 | 13,1 % |
| Repas, trajet compris | 30 174 | 0,8 % |
| Ensemble des activités | 3 639 051 | 100 % |

La faim ou la fatigue est présente pendant 358 432 ticks de colon,
toutes activités confondues. Le transport inclut toutes les marchandises.
La cueillette est isolée du code 4, partagé avec les cultures.

## Une seule consigne change

Le joueur revient tous les 600 ticks. Toutes les dix visites il désigne
les buissons dans un carré de 51 × 51. Deux variantes modifient uniquement
ce nouvel ordre si un feu est construit et si le stock couvre trois jours
au sens de `food_days_tenths`. **Foyer** limite le rectangle au carré 11 × 11
centré sur le premier feu dans l’ordre des lignes. **Pause** saute cette
cueillette. Ni l’une ni l’autre n’annule les désignations précédentes.
Les 36 témoins sans ordre restent identiques.

| Gestion, 12 graines | Camps avec dialogue | Premier dialogue médian, ticks | Échanges achevés | Disputes | Pages | Camps vivants | Colons |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Prairie habituelle | 3 | 91 | 92 | 9 | 0 | 9 | 39 |
| Prairie foyer | 11 | 81 692 | 169 | 17 | 3 | 9 | 37 |
| Prairie pause | 11 | 80 234 | 168 | 18 | 4 | 9 | 36 |
| Forêt habituelle | 11 | 58 603 | 164 | 27 | 9 | 11 | 45 |
| Forêt foyer | 12 | 47 836 | 252 | 41 | 10 | 11 | 51 |
| Désert habituel et foyer | 10 | 27 735,5 | 129 | 17 | 5 | 10 | 40 |

Les médianes excluent les absences. Les huit prairies qui retrouvent la
parole avec le foyer le font après **85 158,5 ticks** en médiane (23 min 39 s
à ×1). Elles achèvent 77 échanges, avec un autre encore en cours à la fin.
La prairie 4 reste sans temps libre. La pause obtient la même couverture.
Ces résultats soutiennent l’effet de la charge de travail et ne permettent
pas d’attribuer un pouvoir d’attraction au feu. Les tirages et les trajectoires
divergent ensuite. Douze cartes ne suffisent pas à établir un bénéfice de survie.

## Suites et contreparties

Sur les 36 camps gérés, le foyer fait passer les échanges de 385 à 550,
les disputes de 53 à 75 et les pages de 14 à 18. Sur 555 débuts observés,
quatre restent sans fin observée et un est en cours, contre quatre sans fin
sur 389 auparavant. La première page arrive après 76 326,5 ticks en médiane
contre 79 272. Toujours 30 camps vivants, 30 intérieurs et 26 réserves
alimentaires positives. Les effectifs finaux passent de 124 à 128, avec
des pertes en prairie compensées en forêt.

Depuis chaque page, les deux choix sont rejoués sur cinq jours, avec
la même stratégie. Tous les billets sont remis (14/14 puis 18/18).
Après billet, 12/14 puis 16/18 duos se reparlent, en médiane à 21 515,5
puis 20 402,5 ticks. Après silence, 13/14 puis 16/18 se réconcilient à
37 477 puis 23 551 ticks. Les trois duos de prairie se reparlent dans
les deux branches. En forêt 11, un membre disparaît au tick relatif
42 297 après silence. Les trois autres absences se résolvent dans les
cinq jours supplémentaires.

## Reprendre la cueillette selon les besoins

Le témoin [souple](rencontres-souple.csv) conserve les mêmes visites et le
même foyer. À chaque nouvelle cueillette, il revient au grand carré sous
trois jours de réserve ou en l’absence de feu. À partir de trois jours,
un incendie, un hostile vivant, un colon malade ou à terre maintient le
petit carré. Hors crise, moins de six jours de réserve ou un colon qui
a faim suffit à reprendre la grande cueillette. Six jours est une hypothèse
d’essai, le double du seuil de commerce. Les besoins et les secours
restent prioritaires dans le moteur. Ces choix ne changent aucun ordre déjà posé.

| Prairie | Camps avec dialogue sur les 9 survivants | Échanges chez ces 9 | Colons finaux | Réserve médiane (j) | Arrivées / décès sur les 12 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Campagne | 0 | 0 | 39 | 24,8 | 15 / 12 |
| Foyer | 8 | 77 | 37 | 9,9 | 13 / 12 |
| Pause | 8 | 76 | 36 | 7,9 | 12 / 12 |
| Souple | 5 | 37 | 39 | 23,6 | 15 / 12 |

En prairie, la variante souple donne 8/12 dialogues achevés au moins
une fois, 129 échanges et 21 disputes. Les cinq survivants qui parlent
le font à 107 492 ticks en médiane (29 min 52 s). Les deux pages donnent
une reprise dans les deux branches à cinq jours. Les réserves restent
très variables, de 7,4 à 29,4 jours chez les survivants. En forêt, 12/12
camps parlent, 11 survivent avec 48 colons, 195 échanges et 8 pages.
Le désert garde ses résultats. La stratégie souple récupère une partie
du temps libre et conserve davantage de vivres en médiane. Elle ne
justifie pas de changer la gestion habituelle.

**Effectifs vérifiés par événement.** Les douze prairies démarrent avec
36 colons. La graine 4 en perd deux, la 6 quatre, les 7 et 10 trois chacune.
Les mêmes identifiants meurent aux mêmes ticks dans les quatre variantes.
Dans le groupe foyer, les graines 3, 9 et 11 accueillent chacune un
voyageur de moins et la 8 un de plus. Le solde est de −2. Les événements
`WandererJoined` et `ColonistDied` expliquent chaque effectif final sans
écart. Le [bilan](rencontres-bilan.csv) indique pas écoulé et identifiant
pour chaque mouvement. Il ne permet pas de déduire pourquoi un voyageur
ne se présente pas avant la fin de la fenêtre.

## Reproduire

```sh
cargo build -j1 --release -p sim-cli
target/release/rimlike-sim disputes --perf
target/release/rimlike-sim disputes --exemple target/foyer.bin
target/release/rimlike-sim disputes --garde target/garde.bin
cargo build -j1 --release -p sim-cli --features job-metrics
target/release/rimlike-sim disputes
target/release/rimlike-sim disputes --foyer
target/release/rimlike-sim disputes --pause
target/release/rimlike-sim disputes --souple
target/release/rimlike-sim disputes --bilan
```

[Campagne](rencontres-campagne.csv), [foyer](rencontres-foyer.csv) et
[pause](rencontres-pause.csv). Après les colonnes de [rapide](rapide.md),
`pairs close idle both guard` comptent les paires vivantes, proches,
inactives, proches et inactives, puis ce dernier groupe en défense.
`needs harvest jobs` comptent les ticks de colon avec faim ou fatigue,
en cueillette et par code de tâche de 0 à 32. `attempts` compte les passages
au choix social. Ces mesures s’arrêtent au premier dialogue achevé inclus.
`starts completed ongoing` couvrent toute la partie, sur les paires mutuelles
en fin de tick et la mise à jour de `last_chat`. Un incident entièrement
interne à un tick pourrait échapper à cet échantillonnage.

## Isoler le coût du code de celui des ordres

[Chronos bruts](rencontres-chronos.csv) en microsecondes, Windows GNU
1.88.0, release, un seul fil. Même banc dans les deux versions. Pour
le témoin, extraire e95e9c7 dans un répertoire séparé, y reprendre
`crates/sim-cli` de la PR et déclarer la fonctionnalité vide
`job-metrics = []` sous `[features]` dans le manifeste du sim témoin.
Compiler les deux sans l’activer. Les nouveaux compteurs sont alors
absents du binaire. Les compteurs historiques du moteur sont communs.

Pour chaque graine, le joueur prépare 200 lots de commandes hors chrono.
Seul le rejeu de 120 000 pas avec ces lots sur une simulation neuve
est mesuré, sans collecte par paire, bifurcation, hash ni écriture.
Le snapshot du rejeu doit égaler celui de la préparation. Les empreintes
FNV-1a des lots (représentation Debug) et des états finaux concordent
sur les 48 couples carte-stratégie et les six passages. L’audit avec
compteurs retrouve aussi les 48 états finaux.

| Ordres | e95e9c7, ms | PR, ms | Écart médian apparié | Surcoût de stratégie dans la PR |
| --- | ---: | ---: | ---: | ---: |
| Campagne | 1 011,0 | 1 007,6 | −0,34 % | référence |
| Foyer | 1 347,9 | 1 333,3 | −1,19 % | +32,3 % |
| Pause | 1 380,4 | 1 369,6 | −0,39 % | +35,9 % |
| Souple | 1 129,7 | 1 137,8 | +0,72 % | +12,9 % |

Chaque durée est la médiane des trois sommes sur les douze prairies.
Les écarts appariés sont la médiane des trois variations relatives,
dans l’ordre avant/après, après/avant, avant/après. Le signe varie pour
foyer et souple. Trois répétitions et un ordre fixe des stratégies ne
permettent pas de conclure à un gain du code. L’ancienne mesure de +29,7 %
incluait la génération et le joueur. Le surcoût du foyer apparaît déjà
avec le moteur de départ.

## Recherches à vide

Une recherche commence à la boucle des priorités, après besoins, urgences,
défense, équipement et billet. Elle est vide quand tous les métiers activés
échouent et que le colon atteint le choix social. Le bilan couvre ici
les 120 000 pas, même après le premier dialogue. Le champ `attempts`
des relevés de rencontres s’arrête au premier dialogue et reste vide
sans `job-metrics`. Cette option exclut le chronométrage.

| 12 prairies | Recherches | Vides | Chemins budgétés à vide | Cases de stock examinées à vide |
| --- | ---: | ---: | ---: | ---: |
| Campagne | 127 911 | 122 653 | 0 | 1 585 393 |
| Foyer | 307 498 | 302 446 | 108 | 9 482 658 |
| Pause | 340 086 | 335 150 | 27 | 9 412 175 |
| Souple | 190 323 | 185 201 | 48 | 5 252 368 |

Les deltas de `job_paths` et `haul_scans` isolent les recherches vides.
Le premier ne compte que les A* soumis au budget des postes et cibles.
Le second additionne les emplacements examinés, y compris les passages
répétés. Sur les neuf survivants, le foyer passe de 2 419 à 182 212
recherches vides et de 85 489 à 7 982 754 examens de stock. Ces volumes
ne donnent pas de coût CPU par métier. Prochaine mesure utile, isoler le
temps de construction des listes de stockage et de tri des piles avant
d’envisager un cache. Aucune optimisation ni cadence modifiée ici.

## Louis et Marie dans Chromium

Générer `target/foyer.bin` avec la commande ci-dessus. Lancer `pnpm dev`,
ouvrir une partie solo et charger ce fichier avec le [sélecteur en mémoire
du parcours rapide](rapide.md#reproduction-dans-chromium). Une fois
la partie chargée en pause, exécuter dans la console de développement
`d.actions.focusPawn(1); d.selected = 1`. À 02 h 14 le jour 5, Louis
et Marie bavardent sur la même case du stock à proximité du feu.
Exécuter `await d.rpc("step", 90)` et faire défiler la fiche de Louis.
À 02 h 23, Marie apparaît dans les relations avec un avis de +4.

| Tick | Hash Rust et WASM via `await d.rpc("hash")` | Fiche de Louis |
| ---: | --- | --- |
| 54 625 | `a6b4494246726389` | ![Louis et Marie bavardent](rencontres-0.png) |
| 54 715 | `8aa5e3b592961ac2` | ![Marie figure dans les relations de Louis](rencontres-1.png) |

Le chargement reprend une partie naturelle de la variante foyer, sans
modification des avis ni commande sociale. Le compteur de choix social
ne participe ni au snapshot ni au hash. Le protocole réseau reste en v10.

## Lire une disponibilité en pause

La fiche d’un colon inactif affiche combien de colons sont sans tâche
sur la carte. Pendant la défense de l’enceinte, elle indique la posture
collective à la place du nombre. Le survol précise la priorité des besoins
et du travail. Une activité instantanée ne garantit ni proximité ni
conversation. Les animaux, visiteurs et ennemis sont exclus.

Pour le second cas, charger `target/garde.bin` après la scène précédente
et sélectionner Julia avec `d.actions.focusPawn(3); d.selected = 3`.
La prairie 3 de la campagne est au tick 65 396, hash `25ff6ded164ea0c6`.
Le rendu oublie au chargement la faim et le repas précédent, même si
les deux sauvegardes partagent des identifiants.

| Après l’échange de Louis | Julia pendant la défense |
| --- | --- |
| ![Deux colons sans tâche](rencontres-inactifs.png) | ![Posture de défense](rencontres-garde.png) |
