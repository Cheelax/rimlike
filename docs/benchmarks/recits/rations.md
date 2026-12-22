# Un jour de rations · 23 décembre 2026

**Dans le désert 6 à K30, les huit viandes profitent aux trois colons.
Deux restent en vie au troisième jour, comme au régime normal.** Le
rationnement offre une chance de partager le reste. Il ne distribue
rien et ne garantit ni égalité ni survie.

## Une prise de moins pour l’un, une première pour l’autre

Rejeu de [l’urgence](feu-urgences.md) sur 8cc79713 puis comparaison
avec le même feu en (20,23). Poste à 32 724. Cinq viandes prélevées
à 57 569 donnent un seul plat à 67 249. Trois viandes restent.
La cuisson prend 9 681 ticks-colons dans les deux bras.

| Colon | Régime normal | Rations | Zéro à 538 801 | Zéro à 1 296 000 |
|---|---|---|---:|---:|
| 1 | Plat à 217 882 | Même plat | 0 → 0 | 592 110 → 592 110 |
| 2 | Aucune prise | Une viande à 218 119 | 190 981 → 112 741 | 839 940 → 839 820 |
| 3 | Trois viandes à 217 868 | Deux au même tick | 0 → 0 | 662 160 → 740 460 |

Bilan de cette pile en millionièmes de satiété. Le plat vaut 900 000,
les trois viandes 540 000. Le premier colon reçoit 701 147 après
écrêtage, les deux autres se répartissent 180 000 et 360 000 au lieu
de 0 et 540 000. Gain total de 1 241 147 dans les deux bras. Le reste
au sol est nul. Le temps consacré à manger passe de 988 à 1 148.
Au premier bilan, le colon 3 a 180 035 points de moins que dans le
témoin et le 2 a épuisé sa part. Au troisième jour,
le temps cumulé à zéro augmente de 78 180 ticks-colons. Les décès
arrêtent le comptage individuel.

## Comparaisons appariées

[192 relevés](rations.csv) · [banc Rust](../../../crates/sim/src/stars/managed/meals.rs)

```sh
cargo test --locked -p sim --release --lib ration_pairs -- --ignored --nocapture
```

Pour reproduire ce CSV, utiliser la révision 3e248f09 et conserver les
lignes commençant par `pair,` sans ce préfixe. La [suite du banc](rations-choix.md)
ajoute la pénurie ciblée et retrace le décès de forêt 2. Windows
GNU Rust 1.88, un job. Pour chaque graine 1 à 12 sur 48 × 48, le banc
enregistre les ordres du placement fixe, reprend les coordonnées du
[feu déplacé](feu-repas.csv), puis rejoue deux fois la même liste,
cibles et ticks compris. Seule différence, l’activation au tick zéro
dans le second bras. Elle expire après 14 400 ou 432 000 pas.
Le témoin vérifie les 144 premières prises et durées à zéro publiées.
Après le premier bilan, plus aucun ordre dans les deux bras jusqu’à
trois jours. Les tâches automatiques continuent.

Chaque ligne agrège douze colonies. De gauche à droite dans chaque
case, régime normal puis rationnement. Sous 10 % inclut zéro. Une
prise urgente commence le pas de consommation sous le seuil.

| Premier bilan | Sans prise | À zéro | Sous 10 % | Prises urgentes | Prises crues / plats | Sol / stock |
|---|---:|---:|---:|---:|---|---|
| Désert K1 | 3 → 2 | 43 660 → 40 303 | 55 534 → 54 945 | 3 → 3 | 25/30 → 28/31 | 6/6 → 11/11 |
| Désert K30 | 6 → 4 | 1 214 646 → 1 144 987 | 1 506 967 → 1 512 099 | 0 → 0 | 15/22 → 20/22 | 20/20 → 20/20 |
| Forêt K1 | 6 → 6 | 88 347 → 88 347 | 103 257 → 103 407 | 4 → 5 | 14/43 → 14/46 | 862/761 → 903/801 |
| Forêt K30 | 6 → 6 | 1 702 968 → 1 702 968 | 2 094 468 → 2 094 468 | 3 → 3 | 11/31 → 11/31 | 517/502 → 520/505 |

Tous vivants aux ticks 22 081 et 538 801. En désert K30, la satiété
finale totale tombe de 10 896 170 à 10 668 563 malgré deux prises
initiales de plus. En forêt K1, la graine 2 ajoute 150 ticks sous
10 % et une prise urgente.

| Trois jours | Survivants | Sans prise | À zéro | Prises urgentes | Stock | Nutrition au sol |
|---|---:|---:|---:|---:|---:|---:|
| Désert K1 | 23 → 24 | 2 → 1 | 362 581 → 370 424 | 18 → 16 | 16 → 16 | 7 140 000 → 7 140 000 |
| Désert K30 | 30 → 31 | 5 → 3 | 15 136 338 → 15 524 288 | 23 → 24 | 0 → 0 | 0 → 0 |
| Forêt K1 | 33 → 32 | 3 → 3 | 145 344 → 152 368 | 8 → 9 | 1 730 → 1 679 | 405 080 000 → 392 520 000 |
| Forêt K30 | 33 → 33 | 3 → 3 | 3 961 497 → 3 961 497 | 6 → 6 | 1 555 → 1 503 | 370 150 000 → 362 450 000 |

Les gains de survie concernent les déserts 6 K1 et 1 K30. Perte
d’un survivant en forêt 2 K1, sans passage à zéro. Le banc ne permet
pas d’attribuer cette mort à la faim. Aucun colon qui mangeait dans
le témoin ne perd toute prise. Les durées à zéro peuvent augmenter
quand des colons restent en vie plus longtemps.

| Ticks-colons à trois jours | Manger | Cuisiner | Autres activités |
|---|---:|---:|---:|
| Désert K1 | 28 957 → 27 754 | 13 566 → 13 485 | 788 671 → 809 427 |
| Désert K30 | 32 125 → 33 364 | 215 856 → 216 291 | 25 234 466 → 25 136 649 |
| Forêt K1 | 25 896 → 25 908 | 68 717 → 65 610 | 781 186 → 781 646 |
| Forêt K30 | 38 265 → 40 038 | 1 176 059 → 1 158 867 | 20 290 020 → 20 267 588 |

Aucun coût direct en ressources. Même bois stocké dans les deux bras.
Les activités comptent les trajets, hors sommeil et inactivité, sans
mesurer la production. Le stock est inclus dans le sol, hors charges.
La nutrition au sol est la somme des quantités multipliées par leur
valeur individuelle. Un plat compte une unité. La cuisson existante
transforme cinq ingrédients en un plat, avec des valeurs différentes
pour les baies et les légumes. Le plafond ne change aucune recette.

Dans le CSV, first et zero suivent les trois identifiants initiaux.
Zéro en première prise signifie aucune. raw et plates comptent les
hausses après Eat, hunger la satiété des vivants. Les trois dernières
colonnes concernent uniquement le jour de rations des colons encore
présents au bilan. limited compte les unités crues mangées, left les
unités laissées par le plafond, gain la satiété reçue après écrêtage.
Une unité laissée peut être reprise. Le panneau conserve aussi les
prises des absents. Aucune extrapolation à une campagne renouvelant
les ordres, à d’autres biomes ou au-delà de trois jours.

## Parcours Chromium et contrôles

Chromium 159.0.8154.6, SwiftShader, 1 440 × 940. Partie solo en pause,
désert 6 K30. Reprendre la fondation ci-dessus, chasse des animaux 4
à 7, poste en (20,24), récoltes au pas de 54 000 jusqu’à 216 000.
Le crochet de développement charge ce snapshot WASM et avance les
pas. Les clics passent par Toutes les réserves. Cette décision tardive
teste le partage après cuisson, contrairement au banc qui commence à zéro.

1. [Choix à 216 001](rations-choix.jpg). Avancer de 2 499 pas sans
   ordre. [Régime normal](rations-normal.jpg), satiétés 998, 297 et
   837 pour mille dans le tampon pawn.
2. Recharger le même départ, cliquer sur Rationner pendant un jour.
   [Même tick 218 500](rations-partage.jpg), satiétés 998, 477 et
   657 pour mille. Le bilan distingue les deux Adam par numéro.
3. Sauvegarder, annuler puis avancer d’un pas.
   [Régime normal à 218 501](rations-annule.jpg). Recharger la
   sauvegarde active, avancer des 429 501 pas restants, sans autres
   ordres. [Fin à 648 001](rations-fin.jpg), mêmes gains cumulés.

Le panneau interroge le moteur toutes les 400 ms. En pause, une
commande attend le prochain pas. Les étiquettes d’activité sur la carte
ne prouvent pas la prise. Les colonnes de consommation sont alimentées
au geste de repas, y compris si une portion est apportée.

- Test Rust de consommation sur pile réservée, reprise avant la prise,
  quantité, libération, écrêtage, seuil 99 999 et 100 000, portage de
  viande, annulation et échéance. Relecture de stone-v36.bin.
- Le test de parité du processus natif et du WASM rejoue le désert 4,
  compare les snapshots après treize lots de 600 ticks, restaure en
  cours et oppose les deux commandes dans les deux ordres.
- Deux clients WebSocket demandent les rations et un feu pendant la
  partie. Après coupure et reprise, mêmes octets, même bilan et prise
  effective. Le serveur refuse le pair v39 et relit les checkpoints
  natifs des versions 8 à 39. La reconnexion est testée sous Node.
- Windows GNU, un job. 574 tests Rust, Clippy, fuzz de 72 000 commandes
  dont 1 442 de rations, builds natif et WASM, contrôles TypeScript,
  76 tests protocole, 289 serveur, 715 client, build de production.
