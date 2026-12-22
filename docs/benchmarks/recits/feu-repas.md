# Un feu sur une case libre · 22 décembre 2026

**Les 24 ordres de feu ont été émis.** En désert, à chaque K, seuls les
camps 2, 3 et 12 ont de l’herbe libre en (21,24). Un rocher bloque 1, 4,
5, 6, 7, 8, 9 et 11, l’eau peu profonde bloque 10. Les refus ne laissent
aucun plan. Les six plans acceptés sont livrés et terminés avant la
demande du poste. Aucun conflit de bois ou de trajet n’explique les
18 absences. En revanche le **poste** n’est jamais demandé en désert 10
K30, faute de dépouille dans le témoin.

[Détail des urgences par colon et contrôle sur le moteur de départ](feu-urgences.md).
Le seul colon 2 du désert 6 explique le surcroît de 190 981 ticks à
zéro à K30. Sur les deux échelles, quatre colons perdent leur première
prise et deux autres en gagnent une.

## Pourquoi 51 premières prises de viande crue ?

Sur 72 colons, 7 ne mangent pas, 14 prennent d’abord un plat et 51 de
la viande. **47 de ces 51 vivent sans feu.** Les quatre autres sont
dans les camps 2 et 3 aux deux échelles. Voici l’état en fin du pas où
le colon part manger, après attribution des réservations du pas.

| K | Camp | Départ | Satiété sur un million | Plats au sol / libres | Plus grosse pile crue libre |
|---|---|---:|---:|---:|---:|
| 1 | 2 | 5 858 | 296 212 | 2 / 0 | 2 |
| 1 | 3 | 7 279 | 297 749 | 2 / 0 | 2 |
| 30 | 2 | 217 381 | 299 957 | 0 / 0 | 2 |
| 30 | 3 | 217 529 | 299 681 | 2 / 0 | 2 |

Le travail Cuisine a déjà produit des plats dans les quatre cas. Le
moteur cherche d’abord un plat libre accessible, puis des baies, des
légumes et enfin de la viande. Il réserve la pile entière. À moins de
300 000, manger passe avant le travail quand le colon cherche une tâche.
Le seuil de famine qui peut interrompre une tâche est de 100 000.
Aucun des quatre n’est à ce seuil. La pile visée est déjà exclue des
piles libres du tableau. Deux unités libres ne permettent pas une
nouvelle cuisson, qui en exige cinq dans une même pile. Ces instantanés
ne reconstruisent pas l’ordre interne des réservations au sein du pas.

## Comparaison à commandes identiques

[96 lignes et états de départ](feu-repas.csv). Windows GNU 1.88, un job.
La reprise de [repas-poste](repas-poste.md) sur 5668fbf2 donne les 126
lignes du CSV d’origine. Les 48 témoins avec poste, site zéro, concordent
aussi sur toutes les colonnes communes après instrumentation.

```sh
cargo test -p sim --release --lib managed::meals::meals -- --ignored --nocapture
cargo test -p sim --release --lib managed::meals::kitchens -- --ignored --nocapture
```

Conserver les lignes commençant par `hearth,` du second test sans ce préfixe.
Mode 1, ordre fixe. Mode 2, même fondation, même liste d’ordres
(commandes Rust clonées, mêmes ticks, mêmes identifiants de chasse et
même poste), sauf les quatre coordonnées du rectangle du feu au tick 0.
Aucune ressource ajoutée. Le choix reste centré sur (21,24) pour isoler
les refus. En désert la case de remplacement est (20,23). La recherche
teste les cases libres par distance de Chebyshev puis x, y, avec trajet
d’un bâtisseur vers une voisine. En forêt 10, même le contrôle exhaustif
ne trouve aucune case libre accessible sans occupant au départ. On garde
le refus dans les deux bras. Les ordres rejoués peuvent devenir caducs,
notamment si une cible disparaît. Aucune correction en cours de partie.

Totaux sur douze camps de 48 × 48, graines 1 à 12, aux ticks 22 081 et
538 801 respectivement. Cru inclut les baies en forêt. Une prise est une
hausse de satiété après Eat, la quantité mangée peut varier.

| Milieu | Feux | Premières crues / cuites | Toutes crues / cuites | Sans prise | Ticks-colons à zéro | Satiété finale | Sol / stock |
|---|---|---|---|---|---|---|---|
| Désert K1 | 3 → 12 | 27/7 → 13/20 | 48/8 → 25/30 | 2 → 3 | 51 307 → 43 660 | 14 286 643 → 13 137 188 | 31/31 → 6/6 |
| Désert K30 | 3 → 12 | 24/7 → 12/18 | 29/7 → 15/22 | 5 → 6 | 1 023 665 → 1 214 646 | 11 248 968 → 10 896 170 | 87/87 → 20/20 |
| Forêt K1 | 4 → 9 | 20/10 → 11/19 | 36/21 → 14/43 | 6 → 6 | 88 347 → 88 347 | 22 820 677 → 21 160 601 | 1 161/1 093 → 862/761 |
| Forêt K30 | 4 → 9 | 21/9 → 9/21 | 27/13 → 11/31 | 6 → 6 | 1 702 968 → 1 702 968 | 16 452 754 → 16 968 583 | 688/677 → 517/502 |

36 vivants par ligne et par bras. Le stock est inclus dans le sol,
hors charges. Un plat compte une unité pour cinq ingrédients. Ces unités
ne mesurent donc pas à elles seules la nutrition restante. La viande
nourrit de 180 000 par unité, un plat de 900 000. Le placement change
aussi la répartition des travaux, les trajets et la chasse. Le gain de
plats ne garantit ni un repas pour tous ni un recul de la faim. Aucun
effet de survie à long terme ni taux de découverte mesuré. Le lecteur
du moteur ne modifie aucune décision de la simulation.

| Milieu | Feu médian | Premier plat médian | Première prise médiane | Livraison + construction | Dépeçage | Cuisson |
|---|---|---|---|---|---|---|
| Désert K1 | 725 → 734 | 5 803 → 4 741,5 | 7 526,5 → 7 491 | 11 026 → 14 714 | 16 858 → 13 162 | 2 775 → 10 227 |
| Désert K30 | 16 418 → 16 440 | 69 274 → 58 900,5 | 217 836 → 217 790,5 | 117 381 → 181 960 | 184 479 → 168 536 | 67 632 → 195 478 |
| Forêt K1 | 633 → 696 | 1 421,5 → 1 514 | 7 443,5 → 7 391 | 7 764 → 9 855 | 11 889 → 15 413 | 19 564 → 46 365 |
| Forêt K30 | 15 632 → 16 389 | 28 733,5 → 28 229 | 217 728,5 → 217 688,5 | 104 394 → 147 642 | 127 776 → 130 603 | 241 277 → 485 417 |

Délais en ticks depuis la fondation parmi les occurrences observées,
par carte pour les bâtiments et plats, par colon pour la prise. Travail
en ticks-colons cumulés, trajets inclus. Huit bois par feu, dix par
poste. En désert, 72 bois supplémentaires par K, toujours 12 puis 11
postes et aucun chevauchement de chantiers. En forêt, cinq feux de
plus à chaque K. Les cartes 6 et 7 n’ont aucun bois au sol, la 10 non
plus. La 6 garde les deux plans en attente. Sur la 7, le feu occupe
la case du futur poste. Le texte précédent citait 6 et 10 pour
l’absence de bois. Son CSV montre aussi 7, sans ordre de poste sur 10.

Sur la 9 K30, une pile bloque désormais le poste au tick 41 402.
Il ne reste que huit postes achevés dans ce bras, contre neuf dans le
témoin. Les plats peuvent aussi venir des baies ou des légumes.

En désert, les quatre feux sans plat en mode 2 n’ont jamais de pile crue
libre de cinq en fin de pas. Les maxima sont 2 et 4 sur 4 et 6 K1,
4 et 0 sur 1 et 10 K30. Aucun tick de cuisson dans ces quatre camps.
L’occupation compte aussi. Sur 1 K1, avant le premier plat, 265 des 267
pas avec une pile suffisante se terminent sans cuisinier libre, reposé
et rassasié. Sur 2 K1, seulement 73 sur 182. Il ne faut pas attribuer
ces écarts de disponibilité à un défaut d’accès. Les vingt autres camps
avec feu produisent effectivement au moins un plat. Parmi les 25
premières viandes crues restantes, deux départs ont lieu pendant une
cuisson ou son transport (9 et 10 K1), les 23 autres avec une pile libre
insuffisante. Aucun plat libre à ces départs.

### Lire les colonnes

- `feature,terrain` décrivent la case fixe au départ, `fx,fy` celle
  demandée. `accepted` est la présence du plan après le premier pas,
  `delivered` la première livraison complète, `fire` le feu terminé,
  `overlap` le nombre de pas avec les deux plans. `wood` est la première
  pile de bois, `wood_left` le bois stocké au bilan. `action,x,y` donnent
  le tick et la case du poste, `spot_result` son acceptation (vide sans
  ordre, ok, plan, pile ou terrain), `spot` son achèvement.
- `meat,meal` donnent les premières apparitions au sol. Zéro pour
  les événements absents. `delivery,build,butcher,cook,work` comptent
  les ticks-colons par tâche et toutes occupations hors Idle, sommeil
  compris. `raw,cooked` sont toutes les prises, `alive,hunger,food,stock`
  les survivants, la satiété, les vivres au sol et en stock au bilan.
- Par colon, `first,kind,zero` donnent première prise, aliment (2 baies,
  3 légumes, 4 plat, 12 viande), ticks à satiété nulle. `start` sépare
  par deux-points le tick de début de Eat qui a réussi, la satiété,
  la [phase de cuisine](../../protocol.md#réserves-et-feu-de-camp--lecture-locale),
  la plus grosse pile crue libre, les plats au sol, les plats libres,
  et les trois activités dans l’ordre des colons (6 manger, 11 cuisine,
  21 dépeçage). Le relevé se fait en fin de tick.
- Après construction et avant le premier plat, `peak` est la taille
  maximale d’une pile crue libre. `eligible` compte les pas avec au
  moins une telle pile de cinq ou plus. `busy` compte parmi eux les pas
  sans colon vivant debout, Cuisine activée, inactif, sans faim ni
  fatigue. Ce filtre décrit les occupations, sans garantir un trajet
  ni une attribution au prochain pas.

## Parcours Chromium

Chromium 159.0.8154.6 sous Windows, SwiftShader, 1 440 × 940. Partie
solo en pause, chargement de la sauvegarde WASM de
[desertMeal.ts](../../../apps/client/test/desertMeal.ts), désert 4 K1.
Les clics passent par le panneau. Le crochet de développement avance
le Worker et demande le poste. Sans renouveler la chasse ni la récolte.
Ce parcours tardif est distinct du rejeu comparatif au tick zéro.

1. [Tick 2 148](feu-choix.jpg). Ouvrir Dépouille, Feu et cuisson,
   Voir la case. Le moteur suggère (24,21) près du stock de 240 bois.
   Le bouton Choisir sur la carte arme l’outil ordinaire si l’on préfère
   une autre case. Ici, cliquer sur Placer le feu ici.
2. [Tick 2 168](feu-plan.jpg). Annuler le feu, avancer d’un pas,
   replacer et avancer d’un pas. Demander le poste en (20,24) au tick
   2 170. Le suivi reste accessible par Toutes les réserves.
3. [Tick 4 170](feu-cuisson.jpg). Thomas a réalisé 17 % de la cuisson.
   [Tick 4 370](feu-plat.jpg). Un plat au sol, aucune prise confirmée.
4. [Tick 8 670](feu-prise.jpg). Dernière prise crue pour Victor,
   cuite pour Thomas et Zoe. Deux unités libres dans la plus grosse
   pile, deux plats en stock. L’activité Mange désigne une tâche en
   cours, distincte de la dernière prise achevée.

La fiche utilise la qualité du dernier aliment effectivement consommé,
déjà sérialisée. Elle ne distingue ni viande et légumes crus, ni baies
et absence de prise. Elle ne relie pas un plat à une dépouille, ne
conserve pas un historique et ne suit qu’un feu à la fois. Le diagnostic
de trajet est borné et la proposition peut devenir caduque. Le moteur
applique les règles normales au retour des commandes, sans attente ni
réservation supplémentaire. L’annulation vise le plan à ces coordonnées.

## Vérifications

- Test Rust de consultation sans mutation, double placement, sauvegarde
  du plan puis annulation, reconstruction et annulation au même tick.
  Sans bois libre puis sans bâtisseur, les diagnostics diffèrent.
  Le désert 2 vérifie aussi le passage de la réservation à la prise
  crue puis au plat consommé par un autre colon.
- `native-process-parity.test.ts` repart du désert 4 à 3 600, après
  l’ordre du poste. Placement, annulation et deux placements au même
  pas. Un seul plan après vingt ticks. Restauration native, puis neuf
  lots de 600 ticks. Comparaison des octets et relecture WASM.
- `aid-lockstep.test.ts` fait demander le même poste puis le même feu
  à deux clients WebSocket. Coupure du second à chaque chantier,
  contrôle après reprise des octets, de la fiche et d’une prise effective.
- Windows GNU 1.88, un job. Suite Rust du workspace puis tests unitaires
  sim en release après enrichissement des diagnostics, Clippy, fuzz de
  trois graines et 72 000 commandes, builds natif et WASM, typecheck,
  714 tests client et build de production.
