# Lise et le second gardien

Une urgence peut interrompre le guide à l’aller comme au retour. Au retour,
Lise reste à la dernière case atteinte ensemble. Si la suite du chemin
est libre et qu’il reste du temps, le second gardien peut la guider
depuis le volet. Il faut prendre la décision, marcher, puis payer les
8 points de repos. Le camp peut laisser passer le délai ou renoncer.
Une urgence reste prioritaire, même pour le second gardien.

## Les camps aménagés

[Avant, bf4a86d](relais-avant.csv) et [reprises après changement](relais-apres.csv).
Graines 1 à 48, cartes tempérées 64 × 64, six jours au plus.
Le scénario de référence donne les ordres des 6 000 premiers ticks
(stockage, récoltes, murs, sols, lits, déplacements et autres ordres
de démonstration). Ensuite le camp travaille seul. Même calendrier
d’ordres en ticks physiques aux deux échelles. Les chantiers ne sont
donc pas nécessairement terminés, surtout à K30. Pas de météo imposée.

Une tentative par étape de la montée avec le gardien le plus rapide
pouvant arriver à temps. À la visite, deux copies du même état. Dans
l’une on choisit le volet, dans l’autre le guide. On recherche le
trajet disponible le plus court toutes les 60 boucles, y compris pour
une éventuelle reprise au volet. Les graines sont appariées, mais la
progression et le ciel peuvent différer.

| Échelle | Offres | Allumages et visites | Volet réussi | Guide arrivé | Guide interrompu |
|---|---:|---:|---:|---:|---:|
| Monde K30 | 6/48 | 6/48 | 6/6 | 6/6 | 0/6 |
| Rapide K1 | 23/48 | 16/48 | 16/16 | 15/16 | 1/16 |

| Échelle et choix | Trajet prévu (ticks) | Mobilisation (ticks) | Repos au départ | Repos à l’issue avant |
|---|---:|---:|---:|---:|
| K30 volet | 53 | 52 | 53 % | 45,27 % |
| K30 guide | 557 | 556 | 53 % | 53,24 % |
| K1 volet | 73,5 | 72,5 | 49 % | 38,73 % |
| K1 guide | 769 | 749,5 | 49 % | 45,49 % |

Médianes. La mobilisation compte les fins de tick à la tâche. Le trajet
du volet s’arrête au signal. Celui du guide comprend le retour. Le repos
initial est affiché en points entiers, le repos final inclut le temps
où Lise marche seule. Ces deux mesures ne donnent pas le coût direct
du signal. Le test Rust isole le débit de 80 000 millionièmes sur le
tick du volet en plus de la dépense ordinaire.

Dans chaque branche à K30, quatre extractions de pierre et deux coupes
de bois sont suspendues. À K1, sept extractions, quatre coupes, trois
constructions, un semis et un sommeil. Le compteur indique la tâche
quittée au départ, pas une perte définitive de production.

Sur les 44 reprises, 43 lignes de mesures restent identiques après
le changement. La seule interruption de cette série survient à K1, graine 37.
Sur 1 113 ticks prévus, le guide quitte la mine et reste mobilisé
437 ticks avant une crise à l’aller. L’autre gardien est aussi en crise.
Avant, Lise repart au tick relatif 438 et le guide a 423 578 de repos.
Après, le relais expire au tick relatif 3 600 et le guide a 278 126 de
repos. Ce décalage de lecture inclut l’attente, sans débit du volet. Les six visites à K30
ne suffisent pas à exclure le risque. Aucun ajustement des besoins,
des priorités, de la météo ou des durées.

## Un départ différé, hors statistiques

Dans Chromium, boutons du jeu et pas en pause via le crochet de développement.
Graine 15 à K1, [sauvegarde v26](../../../crates/sim/tests/fixtures/lise-v26.bin).
Cette variante a été choisie en recherchant des départs différés par
pas de 120 ticks. Lise arrive au tick 8 438. Attendre 1 800 ticks puis
choisir Jules au lieu de Julia. Sur la version initiale ce choix
aboutit à une interruption après 561 ticks.

1. [Au départ](relais-risque.jpg), Jules laisse ses semis avec 9 % de
   satiété. La projection signale le risque de crise sur 1 558 ticks.
2. [Au tick 10 799](relais-choix.jpg), Jules craque. Il reste 1 238
   ticks sur la fenêtre initiale. Julia peut laisser son chantier.
3. [Au signal](relais-signal.jpg), après 299 ticks de trajet, le repos
   de Julia tombe à 309 492 millionièmes. Elle reprend ses occupations.
4. [Au col](relais-fin.jpg), Lise termine seule 342 ticks après le
   signal. Le carnet distingue le départ de Jules et les éclats de Julia.

## Reproduire

Depuis la racine, exécuter `cargo run -j 1 --release -p sim-cli --example relief`.
Pour comparer, copier cet exemple sur bf4a86d et définir EXPORT_LISE=1.
Conserver uniquement les fichiers target/lise-K-graine.bin issus de
cette série puis lancer la même commande sur la nouvelle version avec
`-- --replay`. La reprise mesure uniquement les visites. Les colonnes
offer, lit et sky y restent à zéro car elles précèdent l’instantané.

Offer, lit et visit sont des ticks absolus, sky le temps à l’allumage
(1 pluie, 2 orage), 0 un jalon absent. Branch 8 indique le volet, 9 le
guide. Start et end sont relatifs à la visite. Eta est la durée prévue,
job la tâche interrompue, rest et fed les pourcentages au départ, duty
la mobilisation, break_stage l’étape interrompue, next_job la nouvelle
tâche du gardien (14 crise), stage l’issue (6 seule, 7 accompagnée,
9 expiration, 10 interruption), rest_end la réserve finale du premier
gardien sollicité, en millionièmes.
