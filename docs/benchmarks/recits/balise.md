# La lanterne du col

La carte décrit des affleurements sans distinguer le littoral de la mer
navigable. La lanterne marque donc un passage au pied de la roche. Le
moteur examine les quatre premiers sites par distance, x puis y entre
8 et 26 cases du centre, avec deux colons capables de les rejoindre.

La météo est décidée au dernier moment. Après le premier quart de jour,
la pluie peut ouvrir la veille jusqu’au prochain tirage. Le carnet dit
que l’orage est incertain. S’il survient, il reste la première moitié de
sa durée pour finir. Une éclaircie ou une autre pluie clôt la veille.
Un orage sans avertissement permet aussi un départ. Un épisode par carte,
aucun tirage supplémentaire. La réussite vaut +8 d’avis mutuel dans les
limites ordinaires. Refus et silence n’enlèvent ni biens ni réputation.

## Partie naturelle dans Chromium

Graine 753, forêt tempérée 128², difficulté normale, partie rapide K = 1.
Trois départs depuis l’accueil, sans chargement de sauvegarde. Les boutons
du jeu émettent les ordres. En pause, le crochet de développement avance
l’horloge par pas, sans commande météo. Graine choisie pour illustrer un
orage confirmé dans les deux branches, hors de l’échantillon statistique.

| Tick observé | Ciel et action |
|---:|---|
| 9 158 | Clair, aucune offre |
| 9 159 | Pluie, offre en (64, 89), 7 584 ticks avant le prochain tirage |
| 9 200 | [Choix de Laura](balise-choix.jpg), satiété 16 %, 78 ticks de marche, risque de crise si elle attend jusqu’au terme |
| 9 278 | [Laura tient le volet](balise-releve.jpg). Victor est choisi pour 353 ticks, Jules reste au camp |
| 9 631 | [Victor rallume la lampe](balise-feu.jpg) sous la pluie, souvenir nominatif |
| 16 743 | Toujours de la pluie |
| 16 744 | [Premier orage](balise-tonnerre.jpg), 7 113 ticks après l’allumage, soit 118,55 s à ×1 |

[Sans réponse](balise-silence.jpg), le même orage arrive au tick 16 744
et laisse 3 507 ticks de plus. Dans la troisième branche, [le rappel](balise-rappel.jpg)
interrompt la marche au tick 9 251. Le test Rust suit chaque tick des deux
premières branches. Le test natif/WASM couvre aussi la graine 4, où
l’orage suit le relais au tick 11 255 mais où le témoin sans départ obtient
du temps clair. Les actions modifient les tâches et donc la consommation
du générateur commun. Lire les risques et recevoir la proposition sans
agir ne modifie pas les tirages, vérification à chaque tick contre une
copie sans proposition.

## 48 graines dans chaque condition

Windows GNU 1.88, release, un job, graines 1 à 48, forêt tempérée 64²,
K = 1, jusqu’à six jours. Avec gestion, ordres du scénario de référence
avant le tick 6 000, sans le raid de test. Chaque offre est relue deux
fois depuis les mêmes octets. Mode 0 sans réponse, mode 1 avec un seul
essai du trajet admissible le plus court à chaque choix, sans attendre
qu’un colon se libère. Ordre des modes alterné selon la graine.

| Série, branche avec tentative | Offres | Premiers départs | Seconds départs | Allumages |
|---|---:|---:|---:|---:|
| [Sans gestion](balise.csv), pluie | 21 | 21 | 15 | 11 |
| Sans gestion, orage en cours | 10 | 10 | 6 | 2 |
| [Camp aménagé](balise-camp.csv), pluie | 10 | 9 | 8 | 6 |
| Camp aménagé, orage en cours | 13 | 11 | 10 | 10 |

**Avant le premier orage effectivement observé** dans la branche jouée,
on compte sans gestion 14 offres, 14 premiers départs, 10 seconds départs
et 7 allumages. Avec gestion, respectivement 4, 3, 3 et 3. Les 4 et 3
autres allumages sous la pluie n’ont pas été suivis d’un orage dans
l’horizon observé. Un seul allumage précède un orage dès le tirage suivant
(graine 39 sans gestion, allumage 14 830, orage 20 559 dans les deux
branches). Il ne faut donc pas interpréter chaque pluie comme une
prévision confirmée.

Au terme des fenêtres, 13 réussites et 18 interruptions sans gestion.
Avec gestion, 16 réussites, 2 interruptions et 5 délais dépassés. Tous
les témoins silencieux expirent. À 5 000 ticks, 85 colons vivants cumulés
sans gestion contre 84 avec tentative (graine 46, 2 contre 1), 67 contre
67 avec camp aménagé. Ces écarts ne permettent pas d’attribuer un décès
à la lampe.

Durée médiane des mêmes 5 000 ticks après l’offre, hors restauration,
lectures d’état dans les deux branches et choix des candidats côté essai.
Sans gestion, silence 1,647 ms et tentative 1,761 ms. Avec gestion,
2,107 ms et 2,122 ms. Une mesure par branche. Ces coûts incluent les
changements de travail et excluent détection initiale, rendu et lectures
périodiques du panneau. Les offres étant différentes, ces durées ne
mesurent pas une régression entre versions.

Les CSV donnent les ticks observés après le pas. Zéro signifie absence
pour les jalons. Les colonnes sky valent 1 sous la pluie, 2 sous l’orage.
La colonne until contient l’échéance initiale exclusive. L’observation
continue après la mesure pour connaître la fin et le premier orage.

```sh
cargo run -j 1 --release -p sim-cli --example beacon
cargo run -j 1 --release -p sim-cli --example beacon -- --demo
```

## Limites des avertissements

Les trajets utilisent la mobilité actuelle. La projection de satiété et
repos compte les pas de besoin à l’échelle de la partie, gourmandise
comprise. Le seuil de crise est évalué à contexte constant, sans prédire
une crise aléatoire. La faim critique peut détourner un colon si un repas
devient accessible. Un feu déjà sur le chemin est signalé. Les nouveaux
obstacles, combats, changements de vitesse et urgences peuvent modifier
l’arrivée. Les tests à deux WebSockets vérifient le départ concurrent,
la coupure et la reprise avec le même hash sous la pluie et sous l’orage.
