# Quand répondre au carnet ?

Sur douze cartes, répondre à tout rapporte **34,9 % de valeur en stock de plus**
que répondre selon les besoins avant les réparations, et **22,5 % de plus**
après. La réponse systématique gagne sur neuf cartes sur douze dans les deux
versions. Après réglage, elle laisse moins de nourriture sur six cartes et
14,1 journées de colon en moins au total. Aucun décès avec l’une ou l’autre
stratégie. Les deux décès du témoin silencieux ne suffisent pas à établir un
effet sur la survie. Ses douze hashes sont identiques avant et après.

## Ce que coûte la décision

Avant, les 61 équipements offerts à la stratégie systématique représentaient
2 480 des 4 446 points distribués (55,8 %). Hors besoin prioritaire, la valeur
brute départageait toujours les sentinelles en faveur de l’arc (60 contre 8),
la tente en faveur de la tunique (25 contre 20) et le peigne en faveur de
l’épieu (45 contre 9). Ils évitaient aussi l’atelier et ses ingrédients.

Sur ces trois pages, la pièce récupérée fournit désormais la moitié du
matériau principal et, pour l’épieu, sa pointe. L’arc demande 6 bois, la
tunique 3 cuirs, l’épieu 3 bois. Les autres choix restent gratuits. Le
prélèvement se fait à la décision comme pour le troc, y compris sur une
pile réservée. Si les matériaux manquent, le choix reste ouvert. Replier
permet d’attendre ou de laisser expirer sans rien dépenser. Les cadeaux des
suites restent gratuits, dont deux épieux. Le classement en valeur brute
favorise donc toujours les armes si le stock suffit.

**Deux décisions sur la même carte** (test `same_bow_different_priorities`).
En forêt, graine 46, K30, 64 × 64, deux options accessibles avec six bois.

1. Réserve de pierre vide. Retailler les cibles fournit huit pierres et
   conserve les six bois pour le prochain chantier.
2. Avec dix pierres déjà rangées et un colon désarmé, retendre l’arc équipe
   potentiellement ce colon mais épuise les six bois. Les deux stratégies
   prennent cette même décision. Le test modifie seulement la pierre.

## Résultats cumulés

[Avant](avant.csv) · [Après](apres.csv) · [Différences par carte](paires.csv)
(systématique moins sélective). Les stocks sont ceux du dernier tick, toutes
origines confondues. La nourriture est en journées théoriques pour une
personne, tronquées au dixième par carte. Les vivants incluent les arrivants.

| Version | Réponse | Vivants / décès | Vivres | Bois | Pierre | Valeur | Dépôts | Suites ouvertes | Souvenirs |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Les deux | Silence | 48 / 2 | 654,3 | 961 | 513 | 10 256 | 0 | 0 | 0 |
| Avant | Toutes | 51 / 0 | 666,6 | 1 189 | 752 | 13 993 | 246 | 42 | 41 |
| Avant | Besoins | 51 / 0 | 584,2 | 1 033 | 597 | 10 374 | 67 | 7 | 7 |
| Après | Toutes | 53 / 0 | 625,8 | 1 165 | 811 | 13 024 | 245 | 41 | 38 |
| Après | Besoins | 51 / 0 | 639,9 | 977 | 699 | 10 629 | 64 | 10 | 9 |

Les souvenirs comptent les gestes encore inscrits sur les fiches finales.
Les six colonnes s1 à s8 correspondent aux six suites du [catalogue](campagnes.md).
La veine bleue reste absente de cet échantillon. Le classement privilégie
les trois cuirs de la cloche aux deux minerais. Les tests de parité exercent
séparément les six branches.

**Travail sacrifié.** Aucun colon n’est arrêté directement. La stratégie
systématique engage 90 bois et 39 cuirs, la sélective 9 bois et 24 cuirs.
Au rendement nominal d’un arbre (20 bois, 240 × 30 ticks) et d’un cerf
(3 cuirs, 120 × 30 ticks de dépeçage), cela représente respectivement
22 min et 8 min 54 s de travail à ×1. C’est un équivalent de remplacement
(`material_seconds`), hors chasse et trajets. Les matériaux peuvent aussi
venir de cadeaux. Le temps réellement affecté à une sélection de travaux
(`work_ticks`, codes 4–5, 8–11, 18, 20–21, 24 et 28–30, trajets inclus,
hors coupe et extraction) est échantillonné tous les 600 ticks. Après,
30 586 800 ticks contre 25 791 600. Cet écart dépend aussi des arrivées et
des tâches disponibles. Il ne mesure pas une interruption imposée.

## Reproduire

Sur Windows GNU 1.88, un job, exécuter `cargo run -j1 --release -p sim-cli -- recits`
sur `eeb643d` puis avec les réparations. Enregistrer la sortie standard en
UTF-8 dans les deux CSV, puis exécuter `node docs/benchmarks/recits/comparer.mjs`.
La sortie standard donne les paires et la sortie d’erreur les totaux.
Les 72 parties couvrent huit jours à K30 (3 456 000 ticks), cartes 48 × 48,
graines 1 à 4 en forêt tempérée, désert et toundra. Même gestion toutes
les 600 itérations. Aucun secours à Milo. Au premier examen de la page,
classer les offres accessibles par besoin décroissant puis valeur brute,
puis ordre du carnet. Vivres sous un jour par personne, bois sous 20,
pierre sous 10, enfin arme ou vêtement manquant sur un colon vivant.
Sans besoin, seule la stratégie systématique répond. La stratégie silencieuse
ne répond jamais. Les trajectoires peuvent diverger dès la première décision.

Les temps cumulés des 36 parties passent de 178,4 à 205,8 s sous charge
variable, avec tests et compilations pendant certains passages. Contrôle
séparé sans réponse avec `cargo run -j1 --release -p sim-cli --example recits`
sur `48033b0` et après, sept paires en alternant l’ordre. Médianes des sommes
sur 24 cartes de 64 × 64 à K1 et K4, **452 et 450 ms**. Mêmes ouvertures
et survivants. [Temps bruts](perf.csv). Ce contrôle ne mesure ni les ordres
payants ni le rendu.

## Deux clients Chromium

Serveur local à horloge pilotée par lots de 15 ticks, forêt 64 × 64,
K30. Graine 33, stockage sur la carte et coupe de (20,20) à (44,44)
après le tick 60. Au tick 13 260, [40 bois, arc disponible](arc.png).
Alice choisit l’arc et Bob la pierre avant le même lot. Stock à 34.
Coupure de la socket de Bob, [reconnexion avant livraison](reprise.png).
Hashes communs au tick 13 440 (`9b2b2f96d826dc04`) puis au tick 14 550
(`33e99c7b7369b111`). Graine 46 sans travaux, [arc indisponible](penurie.png).
Alice replie, Bob récupère la pierre, même hash à 14 550 (`cae87eb1d59b20f2`).

Le protocole réseau passe à 9. Un client v8 exécuterait exactement le même
ordre sans payer et divergerait. Les anciens snapshots restent lisibles.
Une réparation déjà choisie avant la mise à jour est livrée sans débit
rétroactif. La fixture v8 provient de la graine 46 au tick 13 202 avec
six bois ajoutés et une zone de stockage en (33,19).
