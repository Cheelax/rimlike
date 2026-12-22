# Un lieu de rassemblement

Cliquer sur un feu de camp ou sur un sol dégagé, puis choisir **Se retrouver ici**.
Si une pile ou un colon occupe la case, cliquer de nouveau pour feuilleter
les fiches. Le cercle ocre situe le lieu. Sa fiche nomme les colons vivants
sur cette case ou ses huit voisines, y compris ceux qui ne font que passer.
Choisir une autre case pour le déplacer, ou le retirer sur sa fiche.

| Au feu | Après déplacement |
| --- | --- |
| ![Présences au feu](lieu-feu.png) | ![Nouveau lieu](lieu-deplace.png) |

## Comportement

Le dernier ordre valide du tick décide. Un lieu unique remplace la flânerie
aléatoire. Le dialogue de proximité, le délai de silence et la réconciliation
restent ceux du jeu. Aucune pause ou conversation n’est déclenchée par le bouton.
Le lieu disparaît si son support change ou prend feu.

Après 90 ticks libres, chaque colon a un créneau de départ tous les 120 ticks,
décalé selon son identifiant. Le trajet vers une voisine accessible est conservé
jusqu’à interruption. Aucun nouveau chemin sur place. L’index de régions permet
d’écarter les voisines isolées. Les colons malades ou affamés, les alertes et
les incendies empêchent un départ ou une poursuite du trajet.

Les besoins, urgences et ordres sont examinés à chaque pas. Après 90 ticks
d’attente avec un lieu, la boucle des métiers et l’essai de conversation
qui la suit reviennent tous les cinq ticks ou dès un ordre de travail. Le premier essai
sans cette cadence relançait inutilement les métiers, notamment dans le désert.
Avec lieu, les deux interlocuteurs doivent être disponibles et l’échange
peut être interrompu dès le pas suivant. Sans lieu, flânerie et cadence
restent inchangées. Les deux corrections générales de famine (lit et retour
à l’abri) modifient aussi des parties sans lieu. Par rapport à d3254a2,
11 des 72 empreintes sans lieu changent (forêt 10 en gestion habituelle,
déserts 4, 5, 7, 8 et 12 dans les deux séries), aucune en prairie.

## Comparaison

Même [protocole rapide](rencontres.md), 64 × 64 à K = 1, 120 000 ticks,
graines 1 à 12. Campagne habituelle et variante foyer (cueillette réduite
au-delà de trois jours de réserve). Dans chaque paire, le joueur avec lieu
désigne le premier feu au prochain lot de 600 ticks. Sans feu au tick 6 000,
il désigne alors le sol libre le plus central. Aucun remplacement après perte.

[Relevés par graine](rassemblement.csv). Biomes 5 prairie, 4 forêt tempérée,
6 désert. La pose et le premier dialogue achevé sont exprimés en ticks depuis
le début, zéro en cas d’absence. Un échange est compté une fois par paire via
la mise à jour de la dernière conversation. Les vivres sont en dixièmes de jour.
Le travail cumule les ticks de colon, trajet inclus, pour les codes de tâche
2 à 5, 8 à 11, 16 à 18, 20, 21, 23, 24 et 26 à 30. Il exclut combat,
repas, sommeil, déplacements libres, conversation et attente.

Pour le coût de simulation, trois rejeux des mêmes lots hors collecte,
avec égalité binaire des snapshots finaux. Windows GNU 1.88, release,
un seul fil. Durées murales en microsecondes, sensibles à la charge de la
machine. La somme des médianes par graine estime le coût CPU du moteur.
Elle inclut les conséquences du changement de comportement des colons.

## Résultats sur douze graines par ligne

Chaque paire se lit sans puis avec lieu. Le délai est la médiane en ticks
des camps qui ont parlé, même éteints ensuite. Les réserves sont les médianes
des seuls survivants. Les autres totaux portent sur les douze cartes.

| Carte et gestion | Camps vivants | Colons finaux | Vivres (jours) | Camps bavards | Dialogues | Délai | Travail (ticks) | Rejeu (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Prairie | 9 → 10 | 39 → 41 | 24,8 → 25,6 | 3 → 4 | 92 → 98 | 91 → 22 362,5 | 3 142 776 → 3 205 997 | 1 004 → 821 |
| Prairie foyer | 9 → 10 | 37 → 41 | 9,9 → 11,0 | 11 → 11 | 169 → 554 | 81 692 → 77 968 | 2 679 998 → 2 729 354 | 1 317 → 1 006 |
| Forêt | 11 → 11 | 45 → 48 | 17,3 → 18,9 | 11 → 11 | 168 → 729 | 58 603 → 46 434 | 3 049 484 → 3 028 888 | 1 359 → 1 044 |
| Forêt foyer | 11 → 11 | 51 → 48 | 8,6 → 10,0 | 12 → 12 | 252 → 1 124 | 47 836 → 45 312,5 | 2 526 222 → 2 484 331 | 1 903 → 1 239 |
| Désert | 10 → 10 | 41 → 42 | 1,25 → 1,4 | 10 → 10 | 135 → 1 320 | 28 821 → 27 934 | 1 793 678 → 1 664 974 | 1 446 → 1 044 |
| Désert foyer | 10 → 10 | 41 → 42 | 1,25 → 1,4 | 10 → 10 | 135 → 1 320 | 28 821 → 27 934 | 1 793 678 → 1 664 974 | 1 449 → 1 044 |

Les deux stratégies du désert produisent les mêmes états par graine.
Le [diagnostic du désert 12](desert-12.md) distingue les ordres du joueur,
le changement de trajet, la cadence et l’effet des tirages.

## Qui parle dans la prairie ?

[Duos, intervalles, tâches et empreintes](rassemblement-prairies.csv).
Les 48 empreintes correspondent au relevé principal. Conversations achevées
sur chaque carte, extinctions comprises.

| Graines | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Habituelle sans | 0 | 0 | 0 | 0 | 0 | 1 | 43 | 0 | 0 | 48 | 0 | 0 |
| Habituelle avec | 14 | 0 | 0 | 0 | 0 | 47 | 19 | 0 | 0 | 18 | 0 | 0 |
| Foyer sans | 36 | 5 | 5 | 0 | 12 | 1 | 43 | 5 | 5 | 48 | 5 | 4 |
| Foyer avec | 209 | 48 | 27 | 0 | 113 | 47 | 19 | 32 | 10 | 18 | 20 | 11 |

Les cartes 7 et 10 parlent dès le tick 91 avant la pose puis s’éteignent.
Chez les survivants, la gestion habituelle passe de zéro à 61 échanges
(14 sur la 1 et 47 sur la 6 qui ne survivait pas sans lieu). En foyer,
huit survivants parlaient déjà (77 échanges), neuf parlent avec lieu (517).

**Huit survivants sur dix restent silencieux** en gestion habituelle avec lieu.
Sur ces cartes, aucune recherche de métier n’aboutit à une liste vide.
La récolte et le transport prennent 1 901 695 des 2 642 238 ticks de travail.
Sur 72 381 observations de deux colons proches en tâche 0, 72 264 relèvent
d’une posture de garde. La graine 4 n’a même aucune paire proche inactive.
La colonne `disponibles` estime les paires proches en fin de pas avec attente
positive, sans faim, fatigue, maladie, ennemi ni feu. Elle ignore le délai
social et ne garantit pas une occasion au moment du choix.

Avec lieu, le duo le plus fréquent termine 13 échanges en gestion habituelle,
48 en foyer (2 et 3 sur la carte 1, parmi dix duos). L’intervalle minimal
entre deux fins du même duo est 690 ticks, délai social et durée du dialogue
compris. Aucune reprise immédiate observée. Le travail total augmente dans
les deux séries mais les effectifs changent. Sur la carte 1 en foyer,
le bavardage passe de 6 508 à 38 907 ticks de colon et le travail baisse de
183 847 à 168 863 (−8,2 %). La répétition est donc visible et un coût local
reste possible, même si les ordres de travail peuvent interrompre le duo.

## Durée commune et survie sur 72 cartes supplémentaires

[Graines 13 à 36](rassemblement-extension.csv), gestion habituelle. Le joueur
sans lieu donne les mêmes lots aux deux camps, hors pose. Une troisième
partie avec lieu recalcule les ordres selon son état (colonne `adaptatif`).
La survie est toujours relevée à 120 000 ticks. Pour le temps, trois rejeux
en alternant le premier côté, arrêt du chronomètre à la première extinction
de la paire ou au terme. Chaque rejeu continue ensuite jusqu’à vérification
binaire du snapshot. La dernière colonne est la médiane des variations
relatives par paire, distincte du rapport des sommes.

| Biome | Camps vivants sans / avec fixe / avec adaptatif | Colons | Ticks chronométrés par côté | Somme des médianes (ms) | Variation médiane |
| --- | --- | --- | --- | --- | --- |
| Prairie | 24 / 24 / 24 | 97 / 96 / 95 | 2 880 000 | 2 182 → 1 724 | −0,2 % |
| Forêt | 24 / 24 / 24 | 95 / 101 / 102 | 2 880 000 | 2 163 → 1 924 | −4,5 % |
| Désert | 23 / 22 / 22 | 99 / 95 / 95 | 2 704 691 | 3 368 → 2 488 | −24,6 % |

**71 camps sur 72 survivent sans lieu, 70 avec.** Le désert 23 survit
avec lieu et disparaît sans à 64 989. Les déserts 18 et 25 disparaissent
avec lieu à 58 773 et 60 929. Replanifier ne les sauve pas. Les tirages et
les populations restent différents, même à durée égale. Ces observations
ne suffisent ni à conclure à un effet général sur la survie, ni à garantir
une accélération sur chaque carte. Prochain contrôle utile, retracer ces
trois déserts avant de modifier la fréquence des rencontres.

## Reproduire

    cargo build --release -j1 -p sim-cli
    target/release/rimlike-sim disputes --lieu
    target/release/rimlike-sim disputes --extension
    target/release/rimlike-sim disputes --exemple target/foyer.bin
    cargo build --release -j1 -p sim-cli --features job-metrics
    target/release/rimlike-sim disputes --prairies

Dans Chromium, charger la scène en mémoire suivant [le parcours rapide](rapide.md).
La scène commence au tick 54 625. Inspecter le feu (15, 42), désigner le lieu puis
avancer de 1 201 ticks. Louis, Sarah et Marie sont présents au tick 55 826.
Déplacer le lieu en (12, 42) et avancer d’un tick. Le retrait suivant rend
la liste vide. La pause manuelle sert uniquement à reproduire les captures.
