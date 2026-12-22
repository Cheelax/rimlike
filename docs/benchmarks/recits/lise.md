# Le miroir de Lise

Lise a vu la lumière de [la lanterne du col](balise.md). Elle n’arrive
que si le duo a fini le travail et qu’un sentier praticable relie une
lisière au col. La recherche teste au plus quatre entrées libres parmi
les projections du col sur les bords et leurs voisines à quatre cases
près, triées par distance de Chebyshev, x et y. Aucun tirage supplémentaire.

Lise raconte le temps qu’il faisait à l’allumage. Son anneau turquoise
suit le sentier doré. Un gardien peut faire jouer le volet (8 points de
repos au moment du signal, puis Lise se dirige seule) ou aller la chercher
et revenir avec elle. Le guide peut être détourné par une urgence. Un mur
ou un feu peut couper la route. Le premier ordre valide engage le choix.
Refuser et attendre la fin du délai laissent deux souvenirs différents.
Aucun gain de réputation, d’opinion ou de matériel pour le passage.

## Mesure

Reproduire avec `cargo run -j 1 --release -p sim-cli --example crossing`.
[Résultats bruts](lise.csv). Graines 1 à 48, 64² tempérées, K = 1, sans
gestion du camp. Six jours au plus pour observer la visite. À chaque
étape de la montée, une tentative avec le gardien le plus rapide qui
peut arriver à temps, comme dans la série sans gestion de la lanterne.

Depuis chaque visite, trois reprises du même instantané, ordre tournant
selon la graine. Silence, volet, guide. Recherche du trajet le plus court
parmi les gardiens disponibles toutes les 60 boucles jusqu’au départ.
Les durées mesurent 6 000 pas en release, choix et lectures compris,
hors restauration, navigateur et rendu. Une mesure par branche. Elles
ne permettent pas de conclure à un écart de performances entre versions.

Les ticks offer, lit, visit sont absolus. Zéro indique un jalon absent.
Sky vaut 1 sous la pluie et 2 sous l’orage à l’allumage. Branch vaut 0
pour le silence, 8 pour le volet, 9 pour le guide. Start et end sont
relatifs à la visite. Stage suit [le protocole](../../protocol.md).
Alive compte les colons encore en vie, rest additionne leurs réserves
de repos en millionièmes, duty compte les fins de pas avec un gardien
mobilisé, us donne le temps en microsecondes. Sans visite, les colonnes
de branche et de mesure restent à zéro.

Sur 48 graines, 31 offres, 13 allumages (11 pluie, 2 orage) et 13 visites.
Chaque fois les deux réponses étaient disponibles dès la première seconde.
Cette fréquence suppose un joueur qui tente d’allumer la lampe. Le silence
à la première offre ne mène jamais à Lise.

| Réponse | Passages | Interruptions | Mobilisation médiane en ticks | Temps médian pour 6 000 pas |
|---|---:|---:|---:|---:|
| Silence | 0 | 0 | 0 | 1,922 ms |
| Volet | 12 | 1 | 164 | 2,037 ms |
| Guide | 9 | 4 | 1 159 | 1,995 ms |

Le volet échoue sur la graine 38, le guide sur 3, 10, 34 et 38. Les
39 colons sont encore vivants dans chaque série au terme des 6 000 pas.
Le repos final cumulé ne mesure pas directement l’effort du volet, car
un colon peut se recoucher. Le guide préserve les 8 points du signal
mais l’expose plus longtemps aux interruptions. L’échantillon ne mesure
ni la survie à long terme ni les parties au rythme du monde.

## Deux parcours dans Chromium

Graine 753, 128² tempérée, rapide, deux départs depuis l’accueil. Les
boutons donnent les ordres, le crochet de développement avance les ticks
en pause. Laura part au tick 9 200, Victor à 9 278, la lampe est allumée
à 9 631. À 10 231 [le miroir et le sentier](lise-choix.jpg) sont visibles.
La pluie continue, aucune commande météo.

- [Signal au volet](lise-signaler.jpg) au tick 10 581, puis
  [arrivée seule](lise-signaler-fin.jpg). Laura reprend ses occupations
  dès le signal.
- [Retour avec Laura](lise-guider.jpg) au tick 11 681, puis
  [arrivée ensemble](lise-guider-fin.jpg). Les deux souvenirs mentionnent
  le temps de l’allumage et les pas du guide.

[Suite de la mesure en camps aménagés et relais au volet](relais.md).
