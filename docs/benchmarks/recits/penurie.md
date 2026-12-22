# Déserts 18, 23 et 25 — agir avant la famine

**Gabriel survit au premier raid dans cette scène si le joueur marque le cerf.**
La carte reste en pénurie. Ce résultat à court terme ne garantit pas la survie
de la colonie, et la même décision à un autre moment peut échouer.

## Jouer la scène

| Au tick 31 200 | Cliquer sur « Repérer du gibier » |
| --- | --- |
| ![Gabriel en crise](penurie-avant.png) | ![Le cerf et le bouton Chasser](penurie-cible.png) |
| **Sans ordre à 43 200** | **Avec « Chasser » à 43 200** |
| ![Deux survivants](penurie-temoin.png) | ![Gabriel vivant](penurie-apres.png) |

Désert 25 avec lieu. Jusqu’à 31 200, les ordres sont ceux du banc ci-dessous.
Ensuite la gestion scriptée cesse des deux côtés. Gabriel a 421 PV et sa
satiété est à zéro. L’indication vise le cerf 90. Depuis la même sauvegarde,
avancer de 12 000 ticks sans intervention ou après un seul clic sur « Chasser ».
Dans Chromium, le témoin perd Gabriel et les deux survivants ont la satiété
à zéro. Avec chasse, Gabriel mange à 37 328 et finit à 396 PV, satiété 245 ‰.
Emma et Lucas ont 247 et 13 ‰. Le HUD signale alors Lucas.

La pénurie se lit sur les piles comestibles au sol, même hors stock.
Le sim distingue absence et réservation intégrale. Parmi les colons qui
ont faim sans repas en cours, il choisit la satiété minimale puis l’identifiant.
Un seul bouton, aucun événement, son ou arrêt supplémentaire. Les premiers
pas gardent les actions agricoles et masquent l’avertissement générique.
Avec un poste de fabrication, le clic montre le cerf ou lapin sauvage le plus
proche de ce colon, hors chasse ou apprivoisement déjà demandés. Sinon il
montre le colon. Le joueur décide. Ni trajet, ni disponibilité d’un chasseur,
ni dépeçage ne sont garantis. Les charges portées et cultures futures ne
comptent pas. Une pile libre inaccessible ne déclenche pas ce message.

## Les trois paires à ordres fixes

[Protocole](rassemblement.md) de l’extension de b04a562, désert 64 × 64,
K = 1. Les fichiers postcard `crates/sim/tests/fixtures/desert-{18,23,25}.bin`
contiennent chacun 200 lots de 600 ticks, colonne fixe avec lieu. Pour le
témoin, seule la commande de pose est retirée. Le tableau donne les premiers
écarts après la pose puis les survivants à 120 000 et les ticks de travail
cumulés sans / avec. Les heures de décès correspondent au pas achevé.

| Graine | Pose | Tirages | Colons | Objets | Journal | Survie | Travail |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 18 | 6 000 (32,32) | 30 432 | 30 434 | 32 173 | 31 716 | 4 / 0 | 112 744 / 73 700 |
| 23 | 2 400 (26,32) | 26 193 | 26 103 | 27 204 | 27 484 | 0 / 4 | 75 996 / 98 852 |
| 25 | 2 400 (26,32) | 30 478 | 30 511 | 32 201 | 32 201 | 3 / 0 | 166 452 / 76 356 |

- **18.** Thomas flâne sans lieu et reste libre avec lieu (92 ticks
  d’attente). Un lapin tombe à 32 173 sans lieu.
  À 32 475, charge sans lieu, siège avec. Avec lieu les trois réserves de
  satiété s’épuisent entre 32 604 et 34 032. Anna, en crise à 34 800,
  tombe à 34 901 loin du camp. À 35 100, 27 PV et 83 de sang, un ennemi,
  aucun pansement achevé. Mort au pas de saignement 35 101. Maxime panse
  Thomas à 36 162. Le raid finit à 36 302. Thomas meurt en allant dormir
  à 41 833 (20 pas restants), Maxime endormi à 58 773 (repos 537 774).
  Sans lieu Thomas meurt aussi, en crise à 98 393.
- **23.** Sarah et Leo commencent à bavarder au même endroit à 26 103.
  Leo a encore 89 ticks de conversation sans lieu contre 90 avec lieu.
  Le compteur d’attente de Sarah vaut respectivement 46 et 47.
  Sarah mange à 27 260 avec lieu contre 28 245 sans. Cerf abattu à 29 201
  avec lieu, dépeçage commencé à 29 203, douze unités toutes réservées
  à 30 913, sept libres et accessibles à Sarah à 31 064. Jules mange à
  31 066. Sans lieu le cerf tombe à 30 801. Sarah commence un transport
  de 50 pas. Raid d’archers à 32 692 dans les deux cas. Sans lieu, Jules
  tombe à 35 001, est pansé à 35 239 et ramené au lit à 35 439. Il meurt
  à terre à 42 225. Sarah et Leo meurent en crise à 56 449 et 64 989.
  Avec lieu, Sarah est pansée à 34 788, le raid finit à 35 002.
- **25.** Gabriel est déjà à zéro à 26 558, Emma à 31 588. Lucas flâne
  sans lieu et reste libre avec lieu (123 ticks d’attente). Cerf abattu
  à 32 201 sans lieu. Raid d’archers à 32 348.
  Avec lieu, Emma part soigner à 34 104. À 34 200 elle a encore 18 pas,
  Gabriel 21 PV. Il tombe à 34 701 et meurt à 34 777 avant la fin du soin.
  Cerf abattu à 41 201. Emma puis Lucas commencent le dépeçage à 42 658
  et 44 488, interrompus par une crise à 42 845 et 45 634. Emma meurt
  en crise à 53 089, Lucas épuisé à 60 929, à douze pas du lit.
  Sans lieu Gabriel et Emma meurent endormis à 42 981 et 49 113.

**Dix morts sur onze** ont lieu au pas des dégâts de famine (tick interne
multiple de 28), avec 1 PV, sang positif et satiété nulle au pas précédent.
Les blessures ont aussi réduit les PV. Pour les onze, au pas précédent,
zéro aliment au sol, donc zéro libre ou accessible, aucun feu. Aucune mort
en route vers le rassemblement. Le travail total dépend aussi du nombre
de colons et du temps de survie.

À identifiant commun, la première différence de satiété apparaît à
50 157, 27 260 et 32 113 respectivement. Dans le 18, Anna est déjà morte
avec lieu. Comparer les colons par indice aurait confondu cette disparition
avec un changement de satiété à 35 101.

Rechercher les métiers à chaque tick libre avec lieu donne 0 / 4 / 0
survivants pour 18 / 23 / 25. Recopier au début de chaque pas le générateur
sans lieu sur la partie avec lieu donne 3 / 4 / 5. Dans l’autre sens,
3 / 4 / 3. Les tirages au sein du pas peuvent encore différer. Le décalage
des tirages compte beaucoup, sans démontrer un tirage fatal unique.

## Correction et coût

Une expérience séparée enferme un repas dans la roche. Deux colons
affamés dehors recommençaient la cueillette à chaque tick. Le test échouait
après 1 000 ticks. Avant d’abandonner une tâche, ils vérifient désormais
le même trajet borné que pour réserver un repas. Aucun réglage par carte.

Windows GNU 1.88, release, un job. Pour les deux stratégies, avec et sans
lieu, graines 1 à 12, somme des médianes de trois rejeux par partie en ms.
Mesure du sim seul, hors lecture du HUD et rendu. Les 144 empreintes sont
identiques avant et après correction.

| 48 parties par biome | Camps vivants | Colons | Travail | Avant | Après |
| --- | --- | --- | --- | --- | --- |
| Prairie | 38 | 158 | 11 758 125 | 4 163 | 4 199 |
| Forêt | 44 | 192 | 11 088 925 | 5 551 | 5 609 |
| Désert | 40 | 166 | 6 917 304 | 5 040 | 4 978 |

[Avant](penurie-avant.csv) · [Après](penurie-apres.csv) · [Extension](penurie-extension.csv)

Sur les graines 13 à 36, 142 empreintes sur 144 sont identiques au
[relevé précédent](rassemblement-extension.csv). La prairie 22 change
des deux côtés avec toujours quatre survivants. Les six empreintes des
déserts étudiés sont inchangées. Le coût médian des trois répétitions
sur le préfixe commun sans / avec lieu vaut 29,16 / 27,89 ms pour le 18,
31,48 / 52,15 ms pour le 23 et 20,17 / 20,46 ms pour le 25.

## Contrôles en jeu

La scène native chargée en WASM donne `509485697f78fa9c`, puis en natif et en WASM
`37c622ea5ce8a5e5` sans ordre et `c66fe21d9e8a5bf9` avec chasse.
Sur une salle locale distincte (graine 25, 64 × 64, K = 1), coupure
de la connexion invitée après le tick 90 puis reconnexion automatique.
Les deux clients Chromium ont deux joueurs et la même empreinte
`203de0b48a350afe` au tick 255. Ce contrôle porte sur la reconnexion,
la scène de famine étant jouée en solo.

## Reproduire sous PowerShell

```powershell
cargo test --release -j1 -p sim --lib extension_replay -- --ignored --nocapture --test-threads=1
$env:RIMLIKE_SCENE_25 = Join-Path (Get-Location) 'target/desert25.bin'
cargo test -j1 -p sim --lib desert_intervention -- --nocapture
cargo build -j1 --release -p sim-cli
target/release/rimlike-sim disputes --lieu
target/release/rimlike-sim disputes --extension
```

Charger la scène en solo suivant le [parcours rapide](rapide.md).
La pause manuelle facilite les captures. Après le choix ou sans ordre,
utiliser `await window.__rimlike.rpc("step", 12000)`.
