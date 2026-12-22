# Qui reste sans repas ? · 23 décembre 2026

**Les 190 981 ticks-colons supplémentaires à zéro à K30 viennent tous
du colon 2 du désert 6.** Il mange au tick 217 836 en case fixe. Avec
le feu déplacé, il ne mange jamais et reste à zéro du tick 347 821 au
tick 538 801 inclus. Les 35 autres écarts à zéro sont nuls à cette
échelle. Le dernier aliment a disparu 86 439 ticks avant son passage
sous 10 %. Aucune cuisson en cours ne retient alors sa nourriture.

[Rejeu apparié](feu-repas.md) · [144 trajectoires individuelles](feu-urgences.csv)
· [test reproductible](../../../crates/sim/tests/urgent_meals.rs)

## Deux sans prise de plus, quatre pertes et deux gains

Même graine et même identifiant de colon dans chaque paire. Les temps
de prise ci-dessous sont les premières hausses de satiété, une absence
est signalée par un tiret. Les écarts sont calculés du fixe au déplacé.

| K | Désert | Colon | Première prise fixe → déplacé | Ticks à zéro fixe → déplacé | Écart |
|---|---|---|---|---|---:|
| 30 | 6 | 2 | 217 836 → — | 0 → 190 981 | +190 981 |
| 1 | 4 | 1 | 7 641 → 7 477 | 0 → 3 563 | +3 563 |
| 1 | 4 | 2 | 7 702 → — | 0 → 10 487 | +10 487 |
| 1 | 4 | 3 | 8 145 → — | 0 → 10 487 | +10 487 |
| 1 | 6 | 1 | 7 815 → 7 491 | 3 554 → 3 559 | +5 |
| 1 | 6 | 2 | 11 263 → — | 3 562 → 10 487 | +6 925 |
| 1 | 6 | 3 | — → 7 742 | 10 487 → 0 | −10 487 |
| 1 | 9 | 1 | 6 198 → 6 358 | 8 593 → 0 | −8 593 |
| 1 | 9 | 2 | 6 649 → 8 209 | 8 593 → 0 | −8 593 |
| 1 | 9 | 3 | — → 8 266 | 10 487 → 0 | −10 487 |
| 1 | 10 | 3 | 8 369 → 7 686 | 954 → 0 | −954 |

À K1, 2 → 3 sans prise et **−7 647** ticks-colons à zéro.
À K30, 5 → 6. Les cinq absences communes à K30 concernent les
colons 1 et 3 du désert 1 et toute la colonie 10. Cumul des deux
échelles, 7 → 9 sur 72. Les 72 sont encore vivants au bilan.

## Désert 6, K30 · huit viandes dans les deux cas

- Le colon 2 livre le bois du feu dès 10 590 et termine la construction
  à 18 094 dans le bras déplacé. En fixe, le colon 1 chasse la cible 7
  à 32 324 et le premier lapin tombe à 32 604. Avec le feu, la chasse
  commence à 37 330 par le colon 3 sur la cible 5, premier lapin à
  37 782. Le même ordre de poste à 32 724 précède donc la première
  dépouille dans le second bras. Quatre lapins tombent dans chaque bras,
  le dernier à 37 656 puis 41 249.
- En fixe, le colon 1 commence à dépecer à 44 239. Première viande
  à 50 827. À 69 108 les piles sont de 2 et 6. Le colon 3 réserve les
  6 à 217 384, le 2 réserve les 2 à 217 414. Le 2 mange ses deux unités
  à 217 836, le 3 en mange quatre à 217 961. Le 1 réserve le reste à
  217 999 et mange à 218 090.
- Avec le feu, le colon 2 commence à dépecer à 43 639, première viande
  à 48 280. À 57 567 une pile atteint six. À 57 568 le colon 1 la
  réserve pour cuisiner, à 57 569 il en prend cinq. Tous sont à
  667 589 sur un million. La quatrième dépouille fournit deux unités
  à 61 237. Le plat est prêt à 67 249. Il reste trois viandes.
- À 217 381, tous ont 299 957. Les colons 1 et 3 engagent leur repas
  sur le plat et la pile de trois. Le 2 se déplace. Le 3 mange les
  trois à 217 868 et le 1 mange le plat à 217 882. Le 2 descend à
  99 995 au tick 304 321. Pendant ses 234 481 ticks sous 10 %, il
  n’existe plus de pile comestible au sol.

La cuisson regroupe cinq viandes en une portion indivisible. Le même
potentiel de nutrition (8 × 180 000) est réparti entre deux colons au
lieu de trois, avec écrêtage de la satiété à un million. Le changement
de placement modifie aussi les travaux et l’ordre des arrivées. Cette
paire ne mesure pas l’effet isolé de la recette à trajets constants.

## K1 · écarts de chasse puis partage des piles

**Désert 4 (+24 537).** En fixe, le 3 part à 1 520 sur la cible 6,
lapin au sol à 2 028. Deux cerfs suivent à 2 976 et 4 208. Les trois
dépeçages donnent 2 + 12 + 12. Avec le feu, le 3 assure la livraison
et le chantier entre 387 et 792. Le 1 part à 2 250 sur la cible 6,
lapin à 2 568. Les poursuites des cibles 5 et 4 se terminent sans
dépouille à 2 732 et 3 392. Les deux seules viandes apparaissent
à 3 649. Le 1 réserve la pile à 7 247 et la finit à 7 477. Les deux
autres passent sous 10 % à 10 145 puis à zéro à 11 595. Aucun plat,
aucune pile de cinq. La perte intervient dès la chasse.

**Désert 6 (−3 557).** Le 2 chasse la cible 7 à 1 737 puis à 2 002
selon le bras. En fixe, deux lapins, deux viandes à 4 391 puis deux
à 11 164. À ce second instant les colons 2 et 3 sont à 29 684. Le
2 réserve immédiatement la pile et la mange à 11 263. Le 3 attend
99 ticks pendant ce trajet, puis il ne reste rien. Avec le feu, trois
lapins donnent six unités, réparties en piles de 2 et 4 à 6 469.
À 7 247 les colons 1 et 3 les réservent, puis les épuisent à 7 491
et 7 742. Le 2 perd son repas, le 3 en gagne un. Aucune cuisson.

**Désert 9 (−27 673).** Première chasse du 1 sur la cible 4 à 1 491
puis 2 026. En fixe, deux lapins et plus rien après 6 649. Avec le
feu, deux lapins puis un cerf à 7 473. Ses douze viandes apparaissent
à 8 096. Le 2 a réservé une pile de deux à 7 981. Il est déjà en
route lorsqu’il passe sous 10 % à 8 140. Les douze rejoignent sa pile
à 8 159. Il mange à 8 209, engage la cuisson à 8 210 et prélève cinq
unités à 8 211. Le 3 réserve les quatre restantes à 8 250 et mange
à 8 266, avant le plat de 8 557. Plus tard, le 3 réserve six légumes
à 20 203, le 2 passe sous 10 % à 20 345. Après 185 ticks, le 3 en
laisse un à 20 530. Le 2 le réserve au pas suivant et mange à 20 689.
Le partage manuel du surplus existant n’a pas été commandé.

**Désert 10 (−954).** Première chasse de la cible 5 par le 3 à 2 188
puis le 1 à 2 634. Un cerf au sol à 4 433 contre deux à 3 538 et
3 924. Le 3 termine son premier repas à 762 539 en fixe, à un million
avec le feu. En fixe il descend à zéro à 21 128, jusqu’au bilan à
22 081 inclus.

## Sous 10 % de satiété

Ticks-colons en fin de pas sous 100 000 sur un million. La colonne
« propre » indique la pile déjà réservée pour ce repas. À défaut,
on distingue une pile libre, des piles toutes réservées ou aucun
aliment au sol. Les charges et dépouilles ne comptent pas au sol.

| K | Case | Sous 10 % | Sol vide | Propre | Libre | Tout réservé | Prises urgentes |
|---|---|---:|---:|---:|---:|---:|---:|
| 1 | fixe | 65 294 | 65 096 | 99 | 0 | 99 | 1 |
| 1 | déplacée | 55 534 | 54 492 | 855 | 2 | 185 | 3 |
| 30 | fixe | 1 312 567 | 1 312 567 | 0 | 0 | 0 | 0 |
| 30 | déplacée | 1 506 967 | 1 506 967 | 0 | 0 | 0 | 0 |

Quand un colon est sous 10 % en fin de pas, personne ne cuisine
ni ne transporte les ingrédients pour la cuisson. Le test le vérifie
sur ces 48 trajectoires. Cette observation ne garantit rien sur les
autres graines ni sur les états intermédiaires dans un même tick.

Les 284 ticks où toutes les piles sont réservées par autrui correspondent aux deux
réservations de repas décrites plus haut. La seconde laisse un surplus
d’un légume. Le [retrait manuel](../../PLAN.md) le permet, mais il
n’est pas automatique. Le test ne demande aucune portion. La réservation
est levée après le repas et le légume est pris. Ces attentes préexistent
à la fiche et ne suffisent pas à établir un blocage de la cuisson.

Deux fins de pas montrent une pile libre sans repas réservé pour le
colon en urgence. Sur 9 K1, c’est le légume à 20 530. Sur 8 K1, le 1
passe sous 10 % à 18 913 et six légumes apparaissent à 19 258.
Il les réserve à 19 259, mange à 19 887. Dans les deux cas, départ
au pas suivant. Une prise est comptée urgente si la satiété juste avant
le pas de consommation était sous le seuil.

## Isoler le code du déplacement

**Les 8 984 lignes de contrôle sont identiques entre 5668fbf2 et la PR**
(en-tête inclus). Aucun décalage de repas urgent imputable à la lecture
ou à la révision du moteur sur ces trajectoires. Les écarts du tableau
viennent du déplacement de l’ordre de feu et de ses conséquences.
Aucune modification de règle.

1. Rejouer les 12 déserts × deux échelles × deux placements sous
   Windows GNU 1.88, un job. Le test lit les coordonnées et le tick
   de poste du CSV. Il enregistre les cibles de chasse du fixe, puis
   reprend chaque commande au même tick dans le second bras. Seules
   les coordonnées du feu du tick zéro peuvent changer. Le test vérifie
   les 144 premières prises (ou absences), types et durées à zéro.
2. Pour chaque trajectoire, avancer deux simulations avec les mêmes
   ordres. Une seule interroge `kitchen()` tous les 24 ticks, soit
   400 ms à vitesse normale. Égalité des colons, animaux et piles
   après **chaque pas**, et des octets de snapshot tous les 1 800
   ticks et à la fin. Les 184 hausses de satiété ont donc lieu au même
   tick, y compris les quatre urgentes. C’est une mesure en ticks
   simulés, sans mesure du délai mural d’affichage.
3. Extraire une archive Git de 5668fbf2, y copier uniquement le test
   et le CSV d’entrée aux mêmes chemins. Dans cette copie remplacer
   `let _ = sim.kitchen();` par `let _ = sim;` car la lecture n’existait
   pas. Exécuter dans chaque arbre la commande ci-dessous. Comparer
   dans l’ordre les lignes `orders,` (598 lots postcard non vides),
   `check,` (7 512 empreintes d’état), `eat,` (184 prises avec tick,
   colon, type et satiétés), `urgent,` (bilan) et `trace,` (chronologie).
   Les empreintes sont des points de comparaison. L’égalité octet par
   octet de l’étape 2 s’applique aux deux simulations de la même version.

```sh
cargo test --locked -p sim --release --test urgent_meals -- --ignored --nocapture
```

Le [CSV](feu-urgences.csv) reprend les lignes `urgent,` sans préfixe.
Modes 1 fixe, 2 déplacé. `first,kind,count,urgent_meals` donnent le
tick et le type de la première prise, le nombre total de prises et
celles sous le seuil avant consommation. `zero,urgent` comptent les
ticks à zéro et sous 10 %. `empty,own,free,blocked` décomposent
`urgent` comme dans le tableau. `cooking,hauling` indiquent parmi les
cas tout réservé ceux avec réservation pour cuisson ou transport.
`checks` est le nombre de snapshots comparés dans ce bras, commun
aux trois colons. Les [545 relevés](feu-chronologie.csv) des déserts 4, 6, 8, 9 et 10
à K1 et du désert 6 à K30 donnent K, graine, mode, tick, satiétés,
activités puis chasse H, dépeçage B, cuisson C, repas E, livraison ou
construction W, charge P et piles au format id, type, quantité et
réservataire (0 libre). La trace est émise aux changements de ces
travaux ou piles et aux franchissements observés des seuils.
