# Quel poids donner aux pages inédites ?

**Je garde ×5.** À nombre de pages égal sur 128 nouvelles graines
désert, la variété passe de 12,81 à 13,41 avec ×3, puis 13,55 avec ×5.
Les doublons passent de 140 à 64 puis 46. La cadence sur huit jours
reste voisine de deux pages par jour. Chaque réglage donne 23 décès et
deux colonies perdues, les mêmes (33 et 99). Les variations individuelles
de décès par rapport à ×1 sont identiques avec ×3 et ×5 (un décès de
plus sur 50 et 128, un de moins sur 77 et 93).

Le bénéfice supplémentaire de ×5 sur ×3 est modeste mais présent dans
les trois lots. ×3 préserve mieux le stock final des 32 premières colonies
désert. Cet avantage se réduit à 0,08 jour pour une personne
sur le lot indépendant. Le temps échantillonné avec au moins un colon
affamé augmente légèrement en désert avec **les deux** bonus. Le risque
mérite un suivi sur des campagnes plus longues. Aucune compensation
alimentaire et aucune exception propre à une graine.

## Les trois décès supplémentaires du premier lot

Les trois premières divergences concernent un tirage ordinaire, sans
hostile, feu ni colon à terre à cet instant. Les trois camps n’ont alors
aucune pile comestible au sol. Le rang compte toutes les ouvertures.
Les dégâts et les états proviennent des [traces](traces.csv). Les chiffres
de vivres sont en dixièmes de jour pour une personne.

| Graine | Premier écart entre ×1 et ×3 ou ×5 | Dernier raid concerné | Décès supplémentaires par rapport à ×1 |
| --- | --- | --- | --- |
| 10 | Page 7, tick 68 751. Verger puis greffe (4 puis 7 baies) contre cloche puis veine (2 puis 5 minerais). Un colon affamé. | Tick 77 993. Un pillard. En ×1, 4 dixièmes libres et aucun affamé. En ×3 et ×5, aucun aliment au sol et deux affamés. | ×3 et ×5, tick 78 927. Le colon 1 en crise, faim à zéro, a 94 PV. Le pillard 102 lui inflige 144 dégâts au contact. Mort par coup sur un colon déjà très affaibli. |
| 19 | Page 9, tick 77 862. Sentinelles (arc) contre source (7 pierres). Aucun affamé. ×3 et ×5 divergent ensuite à la page 13, tick 101 314, cloche contre ruches. | Tick 103 845. Deux pillards. 75 dixièmes libres en ×1, 24 en ×3 et ×5. Charge en ×1 et ×5, archers en ×3. | ×5 seulement. Huit coups du pillard 205 sur le colon 1, à terre au tick 105 700. Au tick 105 900, 48 de sang pour un débit de 244, hémorragie mortelle. 24 dixièmes rangés, 33 libres, aucun affamé. |
| 31 | Page 13, tick 91 800. Ruches (5 baies) contre théâtre (4 cuirs). Aucun affamé. | Tick 96 769. Deux pillards. Raid de type archers en ×1, charge en ×3 et ×5. Aucun aliment au sol dans les trois cas. Un affamé en ×1, deux avec bonus. | ×3 et ×5. Sept coups des pillards 184 et 185 sur le colon 137, à terre au tick 98 400. Hémorragie au tick 98 700, 10 de sang pour un débit de 109, faim à zéro, trois affamés et aucune pile comestible. |

Sur la graine 10, deux morts précèdent l’écart dans **toutes** les versions.
Au tick 36 310, le pillard 78 inflige 106 dégâts au colon 2 (37 PV,
faim à zéro, 4 dixièmes libres). Au tick 39 592 le colon 3, à 1 PV et
affecté à un repas, meurt de famine. Il reste 4 dixièmes au sol, tous
réservés. Le raid est repoussé depuis le tick 36 637.
Un arrivant rejoint le camp au tick 62 429. Les stocks de fin de partie
reflètent aussi le nombre de bouches restantes.

### Effet du premier tirage

Pour chaque graine, deux [rejeux croisés](croisements.csv) changent le
coefficient à ce seul tirage. Le joueur continue ensuite à réagir selon
les règles de campagne. Chaque colonne donne les décès sur huit jours.

| Graine | ×1 | ×1 sauf premier écart ×5 | ×5 sauf premier écart ×1 | ×5 | ×3 |
| --- | --- | --- | --- | --- | --- |
| 10 | 2 | 3 | 2 | 3 | 3 |
| 19 | 0 | 0 | 0 | 1 | 0 |
| 31 | 0 | 1 | 0 | 1 | 1 |

Sur 10 et 31, le changement de ce seul tirage suffit à reproduire le
décès supplémentaire et revenir au tirage initial l’évite. Sur 19, changer ce seul
tirage sous ×1 ne suffit pas. Le rétablir sous ×5 évite le décès.
Ces interventions isolent l’effet de la page et de toutes ses conséquences
dans ces parties déterministes. Elles laissent évoluer les déplacements,
les suites, l’équipement, la nourriture et les combats. On ne peut donc
pas attribuer isolément le décès au manque de baies ou d’arc. Une
hémorragie avec des vivres disponibles sur 19 illustre cette distinction.
Les trois cas ont été sélectionnés après observation du résultat.

## La baisse des vivres est-elle systématique ?

Sur D32, ×5 termine plus bas 13 fois, à égalité 6 fois et plus haut
13 fois. Les trois plus fortes baisses concernent **22, 6 et 1**
(−224, −109 et −72), sans décès dans ces parties. À elles trois,
elles représentent −405 pour un écart total de −331. Les graines 10,
19 et 31 cumulent au contraire +56 en fin de partie. En retirant autant
d’extrêmes des deux côtés, le recul moyen passe de −10,34 à −3,58.

Sur D128, la médiane des différences reste nulle et la moyenne tronquée
vaut −0,05 avec ×5. La disponibilité libre moyenne sur les huit jours
passe de 41,64 à 41,58. La fréquence des relevés avec faim passe de
17,50 % à 18,02 % (18,03 % avec ×3). Les réserves finales varient
fortement entre graines. La baisse moyenne de D32 est concentrée, sans
preuve d’absence de risque individuel.

Écarts appariés par rapport à ×1, à huit jours. −/=/+ donne les nombres
de diminutions, égalités et hausses. Les trois pires écarts sont retirés
uniquement pour le diagnostic de sensibilité. La moyenne tronquée retire
10 % de chaque côté, arrondis à l’entier inférieur. « Rangés » compare
la moyenne des stocks observés pendant la partie.

| Lot | × | Vivres −/=/+ | Δ moyen | Médiane | Δ tronqué | 3 pires Δ | Δ sans ces 3 | Rangés −/=/+ | Décès −/=/+ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| D32 | 3 | 12/7/13 | -0.97 | 0 | -0.15 | -82/-69/-68 | 6.48 | 14/7/11 | 0/30/2 |
| D32 | 5 | 13/6/13 | -10.34 | 0 | -3.58 | -224/-109/-72 | 2.55 | 17/4/11 | 0/29/3 |
| F32 | 3 | 9/10/13 | 7.50 | 0 | 7.19 | -208/-48/-44 | 18.62 | 10/10/12 | 1/31/0 |
| F32 | 5 | 8/9/15 | 6.97 | 0 | 6.00 | -115/-90/-44 | 16.28 | 12/9/11 | 1/31/0 |
| D128 | 3 | 47/32/49 | 0.09 | 0 | 0.99 | -264/-121/-115 | 4.10 | 46/25/57 | 2/124/2 |
| D128 | 5 | 54/26/48 | -0.71 | 0 | -0.05 | -256/-120/-115 | 3.20 | 52/17/59 | 2/124/2 |

## Variété et cadence

D32 et F32 reprennent les graines 1 à 32 en désert et forêt tempérée.
D128 utilise les graines désert 33 à 160, disjointes du lot initial.
Chaque ligne « pages » s’arrête à la **plus petite longueur du triplet**
pour chaque graine. Le [premier essai](../README.md) prenait le minimum
du couple ×1/×5, d’où une ouverture de moins ici en D32. Les lignes
« 8 j » comparent les fins de partie à 115 200 ticks. Variété moyenne
toutes ouvertures confondues, −/=/+ par rapport à ×1. Les doublons
comptent les nouveaux tirages d’une page connue, hors Milo, dispute,
suites et Basile. Les deux dernières catégories sont comptées séparément.
Pages/j divise le total d’ouvertures par les jours cumulés.

| Lot | Fin | × | Variété | −/=/+ | Doublons/tirages | Suites/répétées | Offres/retours | Pages | Pages/j |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| D32 | 8 j | 1 | 12.84 | 0/32/0 | 42/300 | 71/2 | 67/27 | 517 | 2.02 |
| D32 | 8 j | 3 | 13.66 | 1/12/19 | 20/305 | 68/1 | 65/28 | 519 | 2.03 |
| D32 | 8 j | 5 | 13.91 | 0/11/21 | 13/307 | 66/0 | 65/28 | 519 | 2.03 |
| D32 | pages | 1 | 12.78 | 0/32/0 | 40/297 | 71/2 | 66/27 | 512 | 2.08 |
| D32 | pages | 3 | 13.47 | 3/10/19 | 19/299 | 67/1 | 65/28 | 512 | 2.09 |
| D32 | pages | 5 | 13.75 | 1/9/22 | 12/301 | 66/0 | 64/28 | 512 | 2.09 |
| F32 | 8 j | 1 | 12.78 | 0/32/0 | 41/299 | 72/3 | 64/25 | 511 | 2.00 |
| F32 | 8 j | 3 | 13.44 | 4/13/15 | 19/298 | 73/2 | 64/24 | 508 | 1.98 |
| F32 | 8 j | 5 | 13.72 | 4/8/20 | 13/298 | 73/0 | 65/24 | 510 | 1.99 |
| F32 | pages | 1 | 12.63 | 0/32/0 | 39/294 | 70/3 | 64/25 | 504 | 2.04 |
| F32 | pages | 3 | 13.38 | 2/14/16 | 17/294 | 73/2 | 64/24 | 504 | 2.04 |
| F32 | pages | 5 | 13.59 | 2/10/20 | 12/294 | 73/0 | 64/24 | 504 | 2.04 |
| D128 | 8 j | 1 | 12.96 | 0/128/0 | 147/1217 | 253/9 | 264/95 | 2047 | 2.00 |
| D128 | 8 j | 3 | 13.55 | 11/50/67 | 68/1208 | 256/4 | 261/100 | 2040 | 1.99 |
| D128 | 8 j | 5 | 13.68 | 11/45/72 | 49/1202 | 261/2 | 260/101 | 2036 | 1.99 |
| D128 | pages | 1 | 12.81 | 0/128/0 | 140/1196 | 251/9 | 255/93 | 2010 | 2.07 |
| D128 | pages | 3 | 13.41 | 8/53/67 | 64/1190 | 254/4 | 256/96 | 2010 | 2.07 |
| D128 | pages | 5 | 13.55 | 9/45/74 | 46/1185 | 259/2 | 257/98 | 2010 | 2.07 |

## Stocks et survie

Vivres, bois, pierre et valeur sont les stocks moyens en zone de stockage
au point de comparaison, réservations incluses. R/F/C/T totalise les
raids, départs de feu, crises climatiques ou maladies et mises à terre.
V/D/P totalise les vivants (arrivants inclus), décès et colonies sans
survivant. Les parties arrêtées à pages égales peuvent s’arrêter avant
la perte d’une colonie.

Les quatre dernières mesures prennent un relevé avant chaque décision
(tous les 600 ticks, 192 relevés sur huit jours), puis font la moyenne
des parties. Rangés compte les vivres en zone de stockage. Libres compte
les piles comestibles non réservées sur toute la carte. Vide indique
l’absence de ces piles, Faim la présence d’au moins un colon vivant
sous 100 000 de satiété. Les quantités excluent le transport et les
cultures sur pied. Une pile libre ne garantit ni chemin ni repas à temps.

| Lot | Fin | × | Vivres | Bois | Pierre | Valeur | R/F/C/T | V/D/P | Rangés | Libres | Vide % | Faim % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| D32 | 8 j | 1 | 58.06 | 48.19 | 17.56 | 363.81 | 78/4/12/1 | 134/4/0 | 31.64 | 32.56 | 35.45 | 18.80 |
| D32 | 8 j | 3 | 57.09 | 48.47 | 19.84 | 363.84 | 80/6/12/3 | 131/6/0 | 30.97 | 32.07 | 35.50 | 19.38 |
| D32 | 8 j | 5 | 47.72 | 55.81 | 19.78 | 349.22 | 79/5/12/4 | 130/7/0 | 29.83 | 30.99 | 35.30 | 19.38 |
| D32 | pages | 1 | 55.84 | 48.41 | 17.19 | 355.34 | 70/3/7/1 | 131/4/0 | 30.53 | 31.51 | 36.25 | 19.18 |
| D32 | pages | 3 | 53.50 | 49.19 | 18.53 | 346.19 | 70/5/7/3 | 128/6/0 | 29.52 | 30.57 | 36.40 | 19.88 |
| D32 | pages | 5 | 49.97 | 53.84 | 17.56 | 335.84 | 70/5/7/4 | 127/7/0 | 28.85 | 29.98 | 36.19 | 19.87 |
| F32 | 8 j | 1 | 639.78 | 158.41 | 14.03 | 1020.22 | 75/22/13/3 | 132/5/0 | 387.40 | 489.27 | 4.36 | 2.43 |
| F32 | 8 j | 3 | 647.28 | 159.78 | 16.38 | 1029.41 | 75/25/13/3 | 135/3/0 | 389.96 | 490.25 | 3.52 | 1.97 |
| F32 | 8 j | 5 | 646.75 | 159.50 | 12.72 | 1030.72 | 75/24/13/4 | 135/3/0 | 389.38 | 489.86 | 3.74 | 2.03 |
| F32 | pages | 1 | 623.06 | 163.72 | 12.31 | 1002.72 | 70/21/11/3 | 127/5/0 | 379.41 | 479.33 | 4.40 | 2.48 |
| F32 | pages | 3 | 614.50 | 164.03 | 12.84 | 995.59 | 71/23/11/3 | 127/3/0 | 381.82 | 480.61 | 3.60 | 2.02 |
| F32 | pages | 5 | 619.72 | 163.13 | 11.47 | 1000.59 | 71/22/11/4 | 127/3/0 | 380.88 | 479.75 | 3.77 | 1.99 |
| D128 | 8 j | 1 | 76.82 | 51.90 | 20.16 | 385.55 | 308/25/61/9 | 515/23/2 | 39.82 | 41.64 | 33.86 | 17.50 |
| D128 | 8 j | 3 | 76.91 | 45.97 | 21.02 | 385.73 | 312/27/61/8 | 513/23/2 | 40.25 | 41.97 | 34.29 | 18.03 |
| D128 | 8 j | 5 | 76.11 | 46.45 | 22.74 | 388.84 | 311/28/61/8 | 514/23/2 | 39.87 | 41.58 | 34.42 | 18.02 |
| D128 | pages | 1 | 72.40 | 52.10 | 18.39 | 366.77 | 281/22/47/8 | 503/19/0 | 38.32 | 40.03 | 34.75 | 18.60 |
| D128 | pages | 3 | 73.37 | 44.57 | 18.97 | 367.42 | 285/25/49/8 | 507/18/0 | 38.58 | 40.26 | 35.08 | 18.90 |
| D128 | pages | 5 | 74.20 | 44.71 | 19.95 | 368.63 | 285/26/49/8 | 508/18/0 | 38.27 | 39.93 | 35.19 | 18.89 |

## Reproduction et contrôle

[Parties par graine](parties.csv) · [Traces](traces.csv) ·
[Croisements](croisements.csv) · [Rejeu](rejouer.mjs) · [Calcul](mesures.mjs)

Le script reprend le joueur, le calendrier, les choix et la carte 48 × 48
de la [première campagne](../README.md). K1 seulement. Les trois versions
ont la mémoire v47 pour ne faire varier que le coefficient. L’import
vérifie sur les 64 parties initiales toutes les mesures communes et les
relevés à chaque ouverture contre les deux CSV publiés, hors temps et
hash v46 (la mémoire change ses octets). Les 64 hashes ×5 sont identiques.
Le coût de cette instrumentation est exclu des mesures du premier banc.

Depuis la racine, sur Windows GNU 1.88.0 et avec un dossier target/poids
neuf, exécuter chaque commande après la réussite de la précédente.
Le script utilise une archive jetable de la tête initiale de la PR.
Les builds et les campagnes sont synchrones et utilisent un seul job.

```powershell
$env:CARGO_BUILD_JOBS = '1'
$d = 'docs/benchmarks/recits/variete/poids'
New-Item -ItemType Directory -Force target | Out-Null
git archive --format=zip -o target/poids.zip 37d4259 Cargo.toml Cargo.lock crates clippy.toml
Expand-Archive -LiteralPath target/poids.zip -DestinationPath target/poids
node $d/rejouer.mjs
node $d/rejouer.mjs --croiser
node $d/mesures.mjs --import --croiser
```

Sans option, `node $d/mesures.mjs` recalcule les trois tableaux à partir
de parties.csv. Les lignes donnent les compteurs cumulés, les sommes
des relevés de vivres et le nombre de relevés avec faim ou sans pile
libre. Les identifiants sont dans l’ordre des ouvertures.

Dans traces.csv, les codes 15 et 51 correspondent aux deux essais croisés
(chiffre des dizaines pour le réglage ordinaire, unités pour le tirage
isolé). Les lignes event associent un événement au relevé juste **avant**
son tick. Pour un choix ou règlement, l’octet bas de arg désigne la page,
le suivant vaut 1 ou 2 selon le côté, 0 sans branche. Les lignes hit
donnent victime, faction et identifiant de l’attaquant puis dégâts.
Les lignes fatal relèvent le premier passage à zéro PV dans recompute_hp,
avec le sang et la gravité cumulée après les dégâts. Le débit de saignement est déduit tous les 100 ticks, dans la limite du sang restant. Le tick est celui
de l’annonce de mort correspondante. Dans combat.rs instrumenté, la ligne
356 correspond à la famine, 442 à la perte de sang et 1279 au contact.
Les lignes swap marquent le seul tirage modifié dans chaque essai croisé.
