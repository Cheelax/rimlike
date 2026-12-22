# La relève à la chasse

**Lucas peut aider Gabriel, mais le gibier bouge et le camp a d’autres urgences.**
Les mesures ci-dessous distinguent la décision de chasser, la contribution à
une prise, le dépeçage et le repas.

| Examiner la relève | 120 ticks après le départ |
| --- | --- |
| ![Le cerf et les deux trajets](releve-choix.png) | ![Lucas sort du camp avec son arc](releve-depart.png) |
| **Garder les tâches à 43 200** | **Confier à Lucas à 43 200** |
| ![Lucas en crise, satiété nulle](releve-maintien.png) | ![Lucas et Emma au camp](releve-aide.png) |

## Depuis la même sauvegarde

[Désert 25](penurie.md), graine 25, 64 × 64, K = 1, lieu de rassemblement.
Les ordres de gestion cessent à 31 200. La [sauvegarde v11](../../../crates/sim/tests/fixtures/relief-25.bin)
provient de 54b2fba. Le rejeu Rust la reproduit à l’octet près.
Dans Chromium, charger ce fichier [en pause](rapide.md), cliquer sur
« Examiner la relève », choisir puis avancer de 120, 11 880 et 28 800 ticks.
Double-cliquer sur Lucas pour le retrouver. Les deux branches partent de
509485697f78fa9c. Les empreintes suivantes concordent en natif et en WASM.

| Décision | 43 200 | 72 000 |
| --- | --- | --- |
| Garder | 86eaeca20eed1f97 | 379fcced54d00767 |
| Confier | 0b3ce663e388a4e2 | 7600a53dd4b3867f |

Lucas est libre, avec un arc. Il reste 16 pas pour approcher le cerf 90,
puis 21 depuis sa position actuelle jusqu’à un poste libre. Il peut tirer
avant le contact. Le poste n’est pas réservé. Gabriel, en crise, ne doit
abandonner aucun travail. Aucun avis préalable ne lie les trois colons.

**Gabriel meurt dans les deux branches.** La relève est interrompue.
Elle ne rapporte aucun point de relation. Le marquage ordinaire de chasse
subsiste. À 43 200, Emma et Lucas ont respectivement 0 et 0 ‰ de satiété
avec maintien, 634 et 690 ‰ avec relève. À 57 600, les deux sont à zéro
avec relève. À 72 000, les deux camps comptent trois colons dont un
nouvel arrivant. L’ordre manuel « Chasser » seul conserve son résultat
distinct avec Gabriel vivant à 43 200. Le silence garde le hash historique
37c622ea5ce8a5e5 à ce tick.

## Quand un chasseur fatigue

Le test tired_hunter_is_replaced_once transfère la poursuite en cours.
Le titulaire dort, le camarade touche la cible, la dépouille apparaît et
l’avis du titulaire gagne 5 points. Aucun aliment ne naît du choix.
L’annulation, les postes occupés, les murs, les changements de travail et
la concurrence de deux décisions sont testés séparément. Le test client
relief.test.ts lance deux sims WASM depuis le désert 25, coupe la seconde
socket après l’ordre et vérifie le retour au même hash par snapshot.

Les affinités positives priment sur la proximité. Une relation négative
exclut le duo. Seuls les colons libres, en recherche ou en route vers une
pile non encore portée peuvent proposer leur aide. La recherche est limitée
à six candidats et six postes. Elle examine une seule proie, le gibier
le plus proche du bénéficiaire ou la cible du chasseur fatigué.
Un échec ne prouve donc pas l’absence d’autre solution. L’aperçu vérifie
les accès et l’existence d’un métier de cuisine actif, sans prédire
la disponibilité future du dépeceur. Les urgences peuvent interrompre
le travail et le moteur revalide l’ordre à réception.

## Témoins et temps de simulation

Graines 1 à 12, 64 × 64, 120 000 ticks, deux stratégies de gestion,
avec et sans lieu, soit 48 parties par biome. Windows GNU 1.88, release,
un job de compilation. Temps du sim seul en ms, somme des médianes de
trois rejeux à ordres enregistrés par partie. Le rendu et les lectures du
panneau sont exclus. Des tests locaux tournaient aussi sur le poste.
Les 144 empreintes sans décision sont identiques à la base.

| Biome | Camps vivants | Colons | Avant | Après |
| --- | --- | --- | --- | --- |
| Prairie | 38 | 158 | 4 258 | 4 251 |
| Forêt | 44 | 192 | 5 618 | 5 781 |
| Désert | 40 | 166 | 5 052 | 5 142 |

[Avant](releve-base.csv) · [Après sans ordre](releve-temoin.csv)

## Accepter chaque proposition faisable

Même banc, avec un examen au début de chaque lot de 600 ticks. Une relève
faisable est acceptée avant les autres ordres du lot. Les ordres suivants
s’adaptent à l’état du camp. [Résultats complets](releve-ordres.csv).

| Biome | Relèves | Parties touchées | Camps vivants | Colons | Temps (ms) |
| --- | --- | --- | --- | --- | --- |
| Prairie | 9 | 7 | 38 | 157 | 5 357 |
| Forêt | 7 | 7 | 44 | 194 | 6 397 |
| Désert | 32 | 22 | 38 | 168 | 5 327 |

**120 camps vivants contre 122, 519 colons contre 516.** Les deux stratégies
du désert peuvent produire le même état. Ces observations appariées ne
sont donc pas des essais indépendants. Accepter systématiquement ne protège
pas toutes les colonies. Les 17,08 s avec décisions incluent des trajectoires
différentes et une charge locale variable. Pour isoler le coût sans ordre,
comparer plutôt les 14,93 et 15,17 s des témoins à empreintes égales (+1,6 %).

## Reproduction sous PowerShell

    cargo test -j1 -p sim --lib relief
    cargo test -j1 -p sim --lib desert_intervention -- --nocapture
    cargo build --release -j1 -p sim-cli
    target/release/rimlike-sim disputes --lieu
    target/release/rimlike-sim disputes --releve
