# Quand partager les vivres · 23 décembre 2026

**Le rationnement ciblé permet à trois colons de plus de manger au moins une fois en désert.**
Dans le désert 10 rapide, il reste pourtant un seul survivant contre deux
au régime normal. Ces fondations ne démontrent aucun avantage général de survie.

## Forêt 2 à K1 · une hémorragie

Même gestion que dans [Un jour de rations](rations.md). Les ticks ci-dessous
sont les états après le pas. La politique elle-même diffère dès le départ.

| Tick | Régime normal | Rations dès la fondation |
|---:|---|---|
| 5 957 | Le colon 1 mange les trois baies de la pile 17. Satiété 887 698 | Deux baies, satiété 687 698. Première différence des piles et des colons |
| 10 509 | Le 1 reste inactif à 496 226 | Il part manger sur la pile 18 à 296 226. Première différence de tâche |
| 10 598 | Deux appels équivalents à next_u32 depuis l’état précédent | Un seul. Première différence du générateur |
| 28 910–28 911 | Le 3 est inactif en (24,25) à 28 911. Le 55 est un lapin | En (46,38), le 3 et le pillard 55 se ciblent mutuellement. Première blessure au bras droit |
| 30 200–30 201 | Le 3 a encore tout son sang | À terre, 726 PV, 708 546 de satiété et 10 de sang juste avant le pas fatal |

Les coups à 28 911, 28 971, 29 031 et 29 091 touchent les deux bras,
le torse puis la jambe droite. Les quatre plaies ouvertes enlèvent
21 + 23 + 20 + 22 = 86 de sang tous les 100 ticks. Au pas commençant
à 30 200, [tick_blood](../../../crates/sim/src/combat.rs) épuise les
10 restants et [recompute_hp](../../../crates/sim/src/health.rs) tue le colon.
Aucun des trois ne passe à zéro de satiété. Les 150 ticks sous 10 % et
le repas urgent du groupe ne prouvent pas une mort de faim.

Le banc avance une copie du générateur commun jusqu’à retrouver chacun
des deux états. Il ne modifie aucun tirage. Les trajectoires, l’ordre des
actions et les tirages peuvent ensuite diverger ensemble. Même graine
ne signifie plus même adversaire. Cette trace n’isole ni l’effet propre
du hasard ni un lien direct entre la baie laissée et le raid.

## Décider dans les réserves

- **Activer** si un colon vivant, mobile et sous 30 % n’est pas déjà en
  train d’aller manger et si la recherche ordinaire de repas ne lui trouve
  aucune pile libre accessible parmi ses six premiers candidats. Il faut aussi une prise crue réservée à
  un autre mangeur qui épuiserait la pile à sa satiété actuelle. Les deux
  doivent pouvoir la rejoindre. Au-delà des deux unités consommées, il
  resterait alors une à trois unités. On affiche le plus grand reste,
  sans additionner les candidats.
- **Écarter** les portions confiées, les plats, les réservations pour
  d’autres travaux et les prises sous 10 %. Une urgence peut bénéficier
  d’un reste. Son propre repas n’est jamais plafonné. Un trajet possible
  ne garantit ni l’arrivée à temps ni la priorité sur la cuisine.
- **Lever** dès qu’il y a au moins une portion libre par colon mobile,
  chaque pile retenue étant accessible à tous. Par pile, compter un plat
  ou cinq unités crues pour une portion, sans assembler les fonds de piles.
  Ce seuil prudent ignore les petits repas possibles et les charges en
  transit. Une pile peut servir plusieurs fois de suite, jamais simultanément.

Le panneau ouvert se rafraîchit toutes les 400 ms. Aucun message récurrent
ni ordre automatique. Le bouton existant reste disponible même sans conseil.
La fenêtre peut être courte et la situation changer avant le prochain pas.

## Rejeu à ordres identiques

[288 relevés](rations-choix.csv) · [Banc et trace](../../../crates/sim/src/stars/managed/meals.rs)

```sh
cargo test --locked -p sim --release --lib ration_pairs -- --ignored --nocapture
```

Conserver les lignes commençant par `pair,` sans ce préfixe. Les lignes
`trace` donnent les divergences des piles (0), des colons et autres personnages
(1), du générateur (2) et des tâches (3). Pour les scènes de test, définir
`RATIONS_DIR` sur un répertoire existant avant le lancement. Le banc y
écrit les snapshots avant chaque changement de politique.

Sur 48 × 48, graines 1 à 12, deux biomes et deux échelles, rejouer trois
fois la même liste de commandes de gestion, jusqu’au premier bilan
(22 081 ou 538 801), puis laisser les activités se poursuivre jusqu’à
43 200 ou 1 296 000. Seuls les ordres de rations varient. N reste au
régime normal, F active une fois à zéro, P suit les deux conseils toutes
les 60 étapes, soit une seconde à vitesse normale. Le joueur simulé
ne lit ni la graine ni les résultats futurs. En l’absence de prise en
cours et de rations actives, aucune décision n’est possible et la lecture
est sautée. La durée maximale existante est d’un jour par activation.

Les 192 relevés N et F correspondent aux 27 colonnes historiques
après conversion du nom de la stratégie en booléen. Chaque ligne du
tableau totalise douze colonies à trois jours.

| Série | Vivants | Sans prise | À zéro | Prises urgentes | Gains nets | Nutrition au sol | Manger | Cuire | Autre travail |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Désert K1 · N | 23 | 2 | 362 581 | 18 | 51 007 806 | 7 140 000 | 28 957 | 13 566 | 788 671 |
| Désert K1 · F | 24 | 1 | 370 424 | 16 | 50 042 581 | 7 140 000 | 27 754 | 13 485 | 809 427 |
| Désert K1 · P | 23 | 1 | 359 095 | 18 | 51 007 599 | 7 140 000 | 29 368 | 13 566 | 789 867 |
| Forêt K1 · N | 33 | 3 | 145 344 | 8 | 87 037 404 | 405 080 000 | 25 896 | 68 717 | 781 186 |
| Forêt K1 · F | 32 | 3 | 152 368 | 9 | 84 863 997 | 392 520 000 | 25 908 | 65 610 | 781 646 |
| Forêt K1 · P | 33 | 3 | 145 344 | 8 | 87 037 404 | 405 080 000 | 25 896 | 68 717 | 781 186 |
| Désert K30 · N | 30 | 5 | 15 136 338 | 23 | 42 208 808 | 0 | 32 125 | 215 856 | 25 234 466 |
| Désert K30 · F | 31 | 3 | 15 524 288 | 24 | 42 290 065 | 0 | 33 364 | 216 291 | 25 136 649 |
| Désert K30 · P | 31 | 3 | 15 358 724 | 23 | 42 227 858 | 0 | 32 542 | 215 856 | 25 306 359 |
| Forêt K30 · N | 33 | 3 | 3 961 497 | 6 | 90 246 725 | 370 150 000 | 38 265 | 1 176 059 | 20 290 020 |
| Forêt K30 · F | 33 | 3 | 3 961 497 | 6 | 89 134 119 | 362 450 000 | 40 038 | 1 158 867 | 20 267 588 |
| Forêt K30 · P | 33 | 3 | 3 961 497 | 6 | 90 246 725 | 370 150 000 | 38 265 | 1 176 059 | 20 290 020 |

Les durées sont des ticks-colons et cessent au décès. Ne pas additionner
les échelles. Le travail inclut les déplacements, hors sommeil et inactivité.
Il ne mesure pas la production. Aucun coût direct en ressources. Le bois
stocké ne varie pas entre stratégies à trois jours. La nutrition au sol
inclut le stock et exclut le portage. Les gains nets (net1 à net3) cumulent
les hausses de satiété observées au pas de repas, après écrêtage et
dépense du pas, même pour les morts, en millionièmes. Ils diffèrent du
champ gain du [bilan historique](rations.md), limité au jour rationné
des présents. orders liste les ticks avant commande (+ activation,
- levée), active_ticks le temps sous plafond, même sans consommation.

## Cinq activations ciblées sur 48

F s’active 48 fois, P cinq fois, N jamais. Aucune levée anticipée
observée. Toutes les activations vont à échéance. P reste donc identique
à N dans les deux séries de forêt, même quand les vivres manquent mais
qu’aucun reste ne peut être partagé. Impossible de mesurer ici le bénéfice
d’une levée. Le contrôle séparé ci-dessous vérifie son fonctionnement.

| Désert | Activation P | Écart de survie P − N | Écart à zéro | Écarts de gains nets des colons 1 / 2 / 3 |
|---|---:|---:|---:|---|
| 6 K1 | 7 260 | +1 | +1 306 | 0 / +359 931 / −360 000 |
| 10 K1 | 19 560 | −1 | −4 699 | −360 000 / 0 / +359 931 |
| 11 K1 | 7 320 | 0 | −93 | 0 / −69 / 0 |
| 1 K30 | 174 420 | +1 | +144 206 | +750 000 / −940 950 / +210 000 |
| 6 K30 | 217 440 | 0 | +78 180 | 0 / +180 000 / −180 000 |

Dans le désert 6 K30, le deuxième mange enfin mais le troisième
reçoit moins. Au premier bilan, le deuxième passe de 190 981 à
112 741 ticks à zéro. À trois jours le cumul du groupe a augmenté.
Dans le désert 10 K1 la baisse du cumul accompagne une mort supplémentaire.
Une différence de durée de vie modifie mécaniquement la durée d’exposition.

Au total N conserve 119 colons sur 144, F et P 120 chacun, avec des
pertes différentes. Ce sont les mêmes graines à deux rythmes et dans
deux biomes. La faible fréquence du signal, les trajectoires divergentes
et l’arrêt des ordres de gestion après le premier bilan limitent la portée
des résultats. Un joueur peut manquer une fenêtre entre deux observations.

## Vérifications dans Chromium

Chromium 159.0.8154.6, 1 440 × 940, rendu logiciel. Le crochet de
développement charge les snapshots en pause et avance les pas. Les
ordres de rations passent par les boutons de Toutes les réserves.

1. [Désert 6 K30 à 217 440](rations-penurie.jpg). Un colon attend et
   une viande peut rester. Activer, avancer d’un pas et sauvegarder.
   Annuler, avancer d’un pas puis reprendre. Même tick 217 441, même
   conseil et même bilan actif, 431 999 ticks restants. Avancer de
   1 059 pas. [Les trois ont mangé](rations-reprise.jpg).
2. [Levée manuelle hors banc](rations-levee.jpg). Reprendre la forêt 2
   K1 à zéro avant les ordres. Activer et désigner uniquement la récolte
   sur toute la carte. À 5 500 les piles libres au sol suffisent aux
   trois colons malgré un stock rangé vide. Annuler, état annulé à
   5 501. Le conseil de levée n’a pas agi seul.
3. [Coopération à deux](rations-duo.jpg). Salle locale K1, graine 2,
   48 × 48. Le premier active, le second voit les rations puis perd
   sa connexion. Après réouverture du WebSocket, reprise depuis le
   tick 189, rations actives, retard nul et aucune désynchronisation
   signalée sur les deux clients. Le second annule, le premier voit
   l’annulation. Les lectures navigateur sont décalées de six ticks.
   Le test WebSocket sous Node compare les snapshots au même tick.

Windows GNU Rust 1.88, un job. 575 tests Rust, Clippy, fuzz de
72 000 commandes dont 1 466 de rations, builds natif et WASM,
contrôle TypeScript et 84 tests ciblés de parité et coopération.
La lecture ne change ni le snapshot ni les commandes ni le protocole.
