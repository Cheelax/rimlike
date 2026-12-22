# Une part pour un proche

Dans **Besoins**, choisir entre le déplacement du colon en brun et
l’aide d’un voisin en vert. Le point noir indique la pile, le pointillé
le retour. L’attente interrompt aussi l’activité du bénéficiaire.
Le voisin disponible le plus près de la pile à vol d’oiseau est essayé
en premier, puis les suivants si le chemin manque. Le jeu ne choisit
pas à la place du joueur. Un seul retrait ou apport est réservé par camp.

| Choix | Retour avec la part |
| --- | --- |
| ![Recherche et semis à interrompre](entraide-choix.jpg) | ![Zoe transporte le repas](entraide-porteur.jpg) |
| **Consommation** | **Annulation pendant le transport** |
| ![Thomas se souvient du repas](entraide-repas.jpg) | ![Part déposée en 31,33](entraide-arret.jpg) |

Dans Chromium, en solo, charger la sauvegarde de test
[meal-4.bin](../../../crates/sim/tests/fixtures/meal-4.bin) par
window.__rimlike.loadSnapshot avec ses octets. Pause manuelle pour les
captures. Sélectionner Thomas, id 2, au tick 111 000. Zoe quitte ses semis,
fait six pas et récupère la portion au bout de 98 ticks. Après 125 ticks,
annuler puis avancer d’un tick, ou laisser faire les dix pas du retour.
Thomas mange au 294e pas de simulation. Avec retrait seul il mange au
190e, sans ordre au 191e. L’annulation peut être suivie d’un autre repas
autonome. Seule la consommation à deux laisse les deux souvenirs.
Une interruption repose la part où se trouve le porteur, sauf péremption.

## Que manquait-il ?

- Prairie, graine 28, stratégies 4, 8 et 9 de prairie_season. À 37 296
  le premier colon meurt en dormant en (38,5). À 39 592 les deux autres
  meurent en (51,12) et (19,12), pendant le sommeil et une crise.
  Satiété nulle et aucune pile comestible au sol dans les trois rejeux.
  Aucune livraison possible à ces instants, même avec un passage ouvert.
- Désert, mêmes effectifs finaux pour chacune des 48 parties de chaque
  série que dans la [PR 48](portion.md). Sur 166 survivants témoins
  contre 160 avec retraits, l’écart de six ne s’explique pas par six
  décès de faim supplémentaires. Le relevé cible les disparitions à
  1 PV et satiété nulle juste avant le pas fatal. Il en compte 18 sans
  ordre et 20 avec retraits. Respectivement 14 et 20 sans aliment au sol.
  Cette observation ne permet pas d’attribuer tous les autres écarts.
- Les quatre autres témoins sont le colon 1 de la graine 3, à 46 620.
  Six unités au sol. Avec lieu, le repas est réservé mais il reste dix
  pas à faire. Sans lieu, le colon est en crise. Ces quatre cas couvrent
  les deux stratégies de foyer. Aucun n’établit un mur comme cause.
  Un test séparé entoure la pile d’une séparation infranchissable.
  Le repère indique la case bloquée adjacente à la zone accessible
  la plus proche de la cible. Aucun ordre de chantier n’est créé.
  Comme le retrait, la recherche examine au plus huit piles libres.

## Comparaison appariée

765 sauvegardes distinctes où les deux choix sont proposés. Chaque ligne
repart des mêmes octets pendant 2 400 ticks sans nouvel ordre. Délai
médian en ticks parmi les premiers repas observés, nombre de bénéficiaires
ayant mangé, somme des colons encore présents, ticks-colons en activité
productive (trajets liés au métier inclus) et temps de simulation avec
relevés en ms. La dernière colonne compte les livraisons consommées.

| Biome | Choix | Délai | Repas | Vivants | Travail | ms | Partages |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Forêt | Libre | 593 | 282/315 | 1201 | 1595100 | 874 | — |
| Forêt | Retrait | 144 | 315/315 | 1201 | 1564995 | 948 | — |
| Forêt | Apport | 290 | 302/315 | 1201 | 1472067 | 888 | 268 |
| Prairie | Libre | 720 | 287/331 | 1239 | 2091326 | 638 | — |
| Prairie | Retrait | 165 | 331/331 | 1239 | 2082899 | 672 | — |
| Prairie | Apport | 451 | 321/331 | 1239 | 1895184 | 663 | 284 |
| Désert | Libre | 377 | 107/119 | 432 | 381813 | 390 | — |
| Désert | Retrait | 141 | 119/119 | 432 | 368769 | 421 | — |
| Désert | Apport | 280 | 117/119 | 432 | 364334 | 388 | 102 |

654 apports consommés, dont 13 plus rapides que le retrait. Exemple en
désert 4, sans foyer ni lieu, tick 94 800, colon 1. Délai libre 2 292,
retrait 39, apport 24. L’apport laisse généralement moins de travail
fait. Les repas incluent les décisions autonomes après interruption.
Aucun gain de survie observé sur cet horizon. Les scènes viennent de
parties avec retraits et peuvent se recouvrir. Chronométrage indicatif
en une passe Windows GNU 1.88 release, hors rendu et consultation de
la fiche. Aucune conclusion à long terme.

### Reproduire

- TRACE=1 avec cargo run --release -j1 -p sim-cli --example prairie_season.
- MEAL_AUDIT=1 avec rimlike-sim disputes --lieu puis disputes --portion
  séparément. Les lignes Faim sur stderr donnent graine, foyer, lieu,
  tick, id, activité, pas restants, état de l’offre, unités au sol.
  Pour le second appel, définir RIMLIKE_EXPORT sur un dossier vide existant.
- Garder RIMLIKE_EXPORT et exécuter cargo run --release -j1 -p sim-cli
  --example meal. [Données](entraide.csv), modes 0 libre, 1 retrait,
  2 apport. Un délai de zéro indique une observation sans repas.
- Les tests relief.test.ts et native-process-parity.test.ts rejouent
  la scène de Zoe, avec deux ordres, deux connexions et une coupure sur
  le retour, puis transfert du snapshot en charge entre WASM et Rust.
