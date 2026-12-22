# La lanterne du col

La roche jouxte parfois l’eau, parfois une piste intérieure. La carte ne
décrit ni mer navigable ni altitude. La lanterne est donc une balise de
passage au pied d’un affleurement. Le moteur cherche à 8–26 cases du
centre et essaie les quatre premiers sites par distance, x puis y. Une
bande limitée au nord ne donnait aucune offre sur les 48 premiers essais
sans ordres.

Un orage tiré normalement ouvre la fenêtre après le premier quart de jour.
On a la première moitié de cet orage pour agir avant le gros du front.
Il peut déjà pleuvoir et tonner. Aucun changement de météo, de foudre
ou de difficulté. Un seul épisode par carte. Les durées de marche sont
des estimations à l’état actuel du colon et du terrain.

## Essais appariés

Windows GNU 1.88, release, un job. Graines 1 à 48, carte tempérée 64²,
K = 1, jusqu’à six jours. La seconde série reprend les ordres du scénario
de référence avant le tick 6 000, donc sans le raid de test. Chaque offre
est relue deux fois depuis les mêmes octets. Mode 0 sans réponse, mode 1
avec un seul essai du trajet le plus court à chaque choix, sans attendre
qu’un colon se libère. Ordre des modes alterné selon la graine.

| Départ | Offres | Allumées | Interrompues | Délai passé | Choix encore ouvert | Vivants silence / essai |
|---|---:|---:|---:|---:|---:|---:|
| [Sans ordres](balise.csv) | 14/48 | 2 | 12 | 0 | 0 | 37 / 37 |
| [Camp aménagé](balise-camp.csv) | 16/48 | 12 | 2 | 1 | 1 | 44 / 45 |

Après 5 000 ticks, le seul écart de survie concerne la graine 48 avec
camp (2 contre 3). Les autres activités divergent dès que les colons
partent. Ces essais ne permettent pas d’attribuer une vie sauvée à la
lampe. La récompense directe est sociale, +8 d’avis dans chaque sens
dans les limites ordinaires. Les besoins et urgences peuvent interrompre
la mission. Le refus et le silence ne retirent ni bien ni relation.

Durée médiane pour les 5 000 ticks, hors restauration, recherche des
candidats comprise côté essai. Sans ordres, 1,40 ms contre 1,67 ms.
Avec camp, 3,22 ms contre 3,69 ms. Un seul passage chronométré par
branche. Les différences incluent les changements de travail et les
trajets. Le coût de détection antérieur à la sauvegarde, le rendu et
les lectures répétées du panneau ne sont pas inclus.

```sh
cargo run -j 1 --release -p sim-cli --example beacon
cargo run -j 1 --release -p sim-cli --example beacon -- --demo
```

## Partie Chromium

Graine 38 sans ordres, tick 24 401, 64². Le premier départ est rappelé.
Reprise du même état puis Louis tient le volet et Sophie apporte la mèche.
Les actions passent par les boutons du jeu en pause et l’horloge avance
par pas depuis le crochet de développement.

[Choix et chemin](balise-choix.jpg) · [Rappel](balise-rappel.jpg) ·
[Relève](balise-releve.jpg) · [Lumière](balise-feu.jpg)

Le test réseau envoie deux départs concurrents sur deux WebSockets puis
coupe la seconde connexion pendant la marche. Le test de parité suit les
deux trajets et la note du carnet avec le processus natif et le WASM.
