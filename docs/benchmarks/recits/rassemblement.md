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
qui la suit reviennent tous les cinq ticks ou dès un ordre. Le premier essai
sans cette cadence relançait inutilement les métiers, notamment dans le désert.
Sans désignation, les anciens déplacements et la cadence restent identiques.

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
| Prairie | 9 → 10 | 39 → 41 | 24,8 → 25,6 | 3 → 4 | 92 → 177 | 91 → 22 362,5 | 3 142 776 → 3 205 087 | 1 021 → 829 |
| Prairie foyer | 9 → 10 | 37 → 40 | 9,9 → 11,1 | 11 → 11 | 169 → 654 | 81 692 → 77 968 | 2 679 998 → 2 750 786 | 1 329 → 1 002 |
| Forêt | 11 → 11 | 45 → 47 | 17,3 → 15,8 | 11 → 11 | 164 → 782 | 58 603 → 46 433 | 3 049 844 → 3 029 714 | 1 368 → 1 076 |
| Forêt foyer | 11 → 11 | 51 → 46 | 8,6 → 9,0 | 12 → 12 | 252 → 1 281 | 47 836 → 45 312 | 2 526 222 → 2 506 392 | 1 908 → 1 254 |
| Désert | 10 → 9 | 40 → 39 | 0,5 → 1,5 | 10 → 11 | 129 → 1 620 | 27 735,5 → 26 459 | 1 786 135 → 1 556 949 | 1 551 → 1 111 |
| Désert foyer | 10 → 9 | 40 → 39 | 0,5 → 1,5 | 10 → 11 | 129 → 1 620 | 27 735,5 → 26 459 | 1 786 135 → 1 556 949 | 1 592 → 1 107 |

Dans la prairie habituelle, les graines 7 et 10 parlent avant la pose
puis s’éteignent. Parmi les survivants, on passe de zéro échange à 67,
dont 14 sur la graine 1 et 53 sur la 6, qui ne survivait pas sans lieu.
**Huit survivants sur dix restent silencieux.** Le lieu ne dégage pas
de temps libre. En variante foyer, huit survivants parlaient déjà
(77 échanges), neuf parlent avec lieu (544 échanges).

Le désert 12 perd ses quatre colons avec le lieu. Le travail y tombe
de 147 173 à 93 097 ticks. Une fin anticipée réduit aussi le temps de
rejeu. Les deux stratégies du désert produisent les mêmes états par graine.
Le changement de flânerie change aussi la suite des tirages du monde.
Ces douze paires ne permettent donc pas d’attribuer ce décès collectif
aux conversations ni de conclure à un gain général de survie. Prochain
contrôle utile, suivre les réserves et les causes de décès de cette graine
puis vérifier la fréquence des bavardages en période de pénurie.

## Reproduire

    cargo build --release -j1 -p sim-cli
    target/release/rimlike-sim disputes --lieu
    target/release/rimlike-sim disputes --exemple target/foyer.bin

Dans Chromium, charger la scène en mémoire suivant [le parcours rapide](rapide.md).
La scène commence au tick 54 625. Inspecter le feu (15, 42), désigner le lieu puis
avancer de 1 201 ticks. Louis, Sarah et Marie sont présents au tick 55 826.
Déplacer le lieu en (12, 42) et avancer d’un tick. Le retrait suivant rend
la liste vide. La pause manuelle sert uniquement à reproduire les captures.
