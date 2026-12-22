# Désert 12 — pourquoi le camp s’est-il éteint ?

Le premier écart de repas mesuré dans la version initiale est de **10 ticks de
trajet**. Les deux colons comparés réservent au même tick. Le camp s’éteint
encore en supprimant la cadence de cinq ticks. En revanche, changer les
ordres ultérieurs ou recaler les tirages suffit à changer l’issue. Le rejeu a
aussi révélé des urgences mal traitées, corrigées séparément.

## Deux séries d’ordres figées

Carte 64 × 64, K = 1, 120 000 ticks. La [fixture](../../../crates/sim/tests/fixtures/desert-12.bin)
contient les 200 lots de 600 ticks de chaque partie initiale de d3254a2
(campagne normale). A est la planification sans lieu, B celle avec lieu.
Hors pose au tick 3 000 en (26,32), le premier écart est au tick 51 600,
quand B ajoute la chasse de l’animal 7. Le [test](../../../crates/sim/src/gathering/replay.rs)
rejoue chaque série en ne changeant que la pose pour les branches 0 et 1.

| Colons vivants à la fin | 0 sans | 1 avec | 2 avec, chaque tick | 3 avec, tirages de 0 | 4 sans, tirages de 1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| A initial | 4 | 4 | 4 | 3 | 4 |
| B initial | 3 | 0 | 0 | 3 | 4 |
| A corrigé | 3 | 3 | 2 | 3 | 2 |
| B corrigé | 4 | 3 | 2 | 4 | 2 |

Le témoin 2 réévalue métiers et conversation à chaque tick libre. Les témoins
3 et 4 recopient le générateur en début de pas. Les tirages **dans** le pas
peuvent encore différer. Cela montre une forte sensibilité aux tirages, sans
isoler un tirage fatal ni exclure des effets indirects des déplacements.
La cadence change aussi des trajectoires. Dans B initial, elle ne change
l’état des colons qu’à 69 329, et dans A à 62 181.

## Chronologie initiale

[Extraits par colon](desert-initial.csv) et [événements et empreintes](desert-initial.txt).
Les dates indiquent le pas achevé, soit le tick interne de l’événement plus un.

- Un ennemi est présent à 33 600. Nathan (2), à terre à 37 101, meurt à 37 501
  dans les quatre branches principales. Dernier repas à 30 917, satiété
  40 936, aucun vivre au sol, 745 PV et 25 de sang juste avant sa mort.
- Le générateur diverge à 50 945. À 50 951 Adam (1) flâne depuis (31,32)
  sans lieu. Avec lieu il part à 51 000 vers le feu. À 51 106, satiété
  299 982 et repos 631 812 des deux côtés, il réserve la dernière unité
  en (31,31). Depuis (31,28) il lui reste trois pas, depuis (27,31) quatre.
  Repas à 51 152 et 51 162. Dès 51 392 Adam (3) quitte la chasse côté
  lieu et part s’équiper au pas suivant. Le journal diverge à 51 589.
  Tout cela précède la divergence des ordres.
- B1 lance trois échanges à 69 329, 71 618 et 73 886. Adam (1) est déjà
  affamé au premier et au dernier (141 513 et 115 914). Aucun aliment au sol
  à ces deux instants. Les derniers repas des colons 1, 3 et 116 sont à
  73 392, 69 204 et 71 617. La satiété atteint zéro à 75 566, 80 074 et
  80 338 respectivement.
- À 81 350, deux ennemis. B1 a trois colons en crise, sans vivres ni trajet
  vers le lieu. B0 est aussi à zéro de satiété et de stock, Adam (3) se
  dirige vers le lit. Dans A0, les deux Adam dorment avec 291 931 et 617 840
  de satiété, Louis se déplace et trois unités sont accessibles.
- B1 perd Adam (1) à 82 871 en crise puis Adam (3) à 83 559 en combat.
  Au pas précédent ils ont 69 et 76 PV, 972 et 940 de sang. B0 perd
  Léa (118) à 84 216 en combat. Julia (116) tombe à 84 501 dans B1 et
  meurt à 84 701 avec 316 PV et 75 de sang au pas précédent. La famine
  fragilise le camp, mais les pertes brutales de PV et les hémorragies
  en plein raid interdisent de lui imputer seule ces morts.

## Corrections et contrôles

Avec lieu, les deux interlocuteurs doivent être disponibles. Le test
`help_and_food_preempt_an_active_chat_in_every_phase` injecte un repas
avec faim, un incendie ou une blessure à soigner dans chacune des cinq
phases. Le pas suivant commence le repas ou les soins, ou interrompt
l’échange en cas de feu. D’autres tests couvrent le sommeil, le travail
ordonné à un seul interlocuteur, le trajet et un ordre neutre. Cela vérifie
les priorités, sans garantir l’arrivée immédiate à destination.

Deux défauts reproduits indépendamment du lieu ont ensuite été corrigés
([états intermédiaires](desert-intermediaire.csv)).

- Après la seule correction sociale (mid, 29ed221), B1 perd Adam (3) à
  90 161 puis Julia à 115 361. Au pas précédent chacun a 1 PV, tout son
  sang et zéro de satiété. Adam dort avec 812 038 de repos et deux unités
  accessibles. Julia a encore onze pas vers son lit et 22 unités accessibles.
  À satiété nulle, un repas possible passe désormais avant le lit. Le dormeur
  réessaie tous les 30 ticks, y compris sur le trajet.
- Après cette correction (sleep), A1 montre Adam (3) bloqué en (34,22)
  de 114 630 à 115 800, toujours 32 pas à faire malgré 46 unités accessibles.
  Deux ennemis imposent le retour à l’abri, que la famine annule à chaque pas.
  Ce retour peut désormais se terminer. Les tests de régression vérifient
  le repas après le retour et le réveil si des vivres apparaissent.

[Rejeu corrigé](desert-corrige.csv) et [empreintes](desert-corrige.txt).
Seul Nathan meurt à 37 501 dans A0, A1, B0 et B1. Un effectif final différent
peut aussi venir des arrivées. À 51 216, Adam (3) flâne sans lieu et le
générateur diverge. Avec lieu il entre en crise au pas suivant. Les objets
divergent à 51 901. Dans A, Adam (1) termine sa chasse puis réserve à
51 903 contre 52 203, dans les deux cas à 39 pas. Il mange à 52 831
contre 53 131. Ces 300 ticks viennent du décalage de fin de chasse.
La première différence avec le témoin 2 arrive à 60 025.
En [campagne recalculée](rassemblement.csv), le désert 12 termine à trois
colons des deux côtés, 0,6 contre 2,4 jours de vivres et 154 555 contre
175 859 ticks de travail.

## Lecture et reproduction

    cargo test --release -j1 -p sim --lib desert_replay -- --ignored --nocapture --test-threads=1

Les extraits gardent les changements utiles et les instants proches des décès.
Les codes de tâche suivent `Job::code` (0 libre, 1 déplacement, 6 repas,
7 sommeil, 12 attaque, 14 crise, 15 à terre, 19 équipement, 20 chasse,
25 conversation). Chemin et lieu comptent les pas restants, repas le dernier
gain de satiété. Faim et repos sont des réserves sur un million.
Les vivres comptent les unités au sol, puis celles sans réservation, puis
celles joignables par ce colon avec les restrictions de pièce en alerte.
Le repas déjà réservé est donc exclu des deux derniers chiffres. Ce relevé
ne mesure ni calories, ni récoltes futures, ni charges portées et explore
toutes les piles, au-delà du nombre essayé par le choix réel.
Dans les journaux, les divergences 0 à 5 comparent respectivement générateur,
colons, objets, événements, colons des branches 1 et 2, puis satiété.
