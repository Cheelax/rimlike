# Une dépouille ne se mange pas · 22 décembre 2026

**Il manquait l’ordre de construire le poste de fabrication.** Le feu cuit
les aliments. Il ne dépèce pas le gibier. Le métier Cuisine fait les deux
travaux, et les colons peuvent manger la viande crue. Aucun changement de
besoin, de règle, de priorité ou d’inventaire initial.

## Les onze offres

Reprise du [banc food](relais-piste.md) de 418955fb dès le tick zéro.
K1, camp 4 et horizons 4, 10, 11. K30, camps 5, 8, 10, 12 et horizons
6, 11, 12. Dans ces onze branches, **aucun des trois colons ne mange**,
ni entre 16 080 × K + 1 et le bilan, ni avant. Le constat vaut donc pour
les 22 observations de témoins et le troisième colon de chaque branche.
Plusieurs branches partagent une fondation. Dans les 24 déserts sans
choix narratif, neuf colons mangent pourtant des légumes crus, hors stock,
sur les cartes 1, 2, 5, 7 et 8 à K1, du tick 19 652 au tick 21 647.

## Comparaison indépendante des récits

[Mesures par carte et par colon](repas-poste.csv). Windows GNU 1.88,
un job. Lancer `cargo test -p sim --release --lib managed::meals -- --ignored --nocapture`
et garder les lignes commençant par `food,`, sans ce préfixe.

Chaque milieu et chaque K reprend les graines 1 à 12 en 48 × 48.
Les lignes site 0 ignorent toute invitation. Comparer mode 0 et mode 1
à graine identique. Les 30 lignes supplémentaires de site 1 et 2
rejouent seulement les choix historiques du désert en mode 0, dont les
onze offres ci-dessus. Elles sont exclues des totaux suivants.

- Dans les deux modes, couper le carré 17–30, demander un feu en (21,24),
  stocker de (22,22) à (26,26), cultiver de (27,22) à (29,24).
  Dès zéro puis tous les 1 800 × K ticks, marquer les animaux sauvages
  et récolter le carré 14–33 puis la carte entière dès le deuxième jour.
- En mode 1 seul, 120 ticks après la première dépouille au sol (décalage
  d’un pas si le renouvellement des ordres tombe au même tick), demander
  un poste sur la case libre hors zones la plus proche de (20,24), puis
  par x et y. Ce choix du banc représente un geste volontaire du joueur.
  L’interface ne choisit ni la case ni le moment.
- Bilan aux ticks 22 081 et 538 801 respectivement. Chaque ligne du tableau
  cumule 12 colonies. Première prise médiane en ticks parmi ceux qui ont
  mangé. Zéro cumule les ticks à satiété nulle des 36 colons. Vivres
  indique les unités au sol puis celles en zone de stockage, charges exclues.

| Milieu | Ont mangé | Première prise | Zéro | Satiété cumulée | Vivres sol / stock | Vivants |
|---|---:|---:|---:|---:|---:|---:|
| Désert K1 | 9 → 34 | 20 287 → 7 526,5 | 378 616 → 51 307 | 3 276 906 → 14 286 643 | 1 / 0 → 31 / 31 | 36 → 36 |
| Désert K30 | 0 → 31 | — → 217 836 | 7 356 636 → 1 023 665 | 0 → 11 248 968 | 0 / 0 → 87 / 87 | 36 → 36 |
| Forêt K1 | 29 → 30 | 7 516 → 7 443,5 | 145 089 → 88 347 | 21 086 583 → 22 820 677 | 887 / 816 → 1 161 / 1 093 | 36 → 36 |
| Forêt K30 | 27 → 30 | 217 717 → 217 728,5 | 3 011 535 → 1 702 968 | 18 322 195 → 16 452 754 | 456 / 445 → 688 / 677 | 36 → 36 |

Les 24 déserts ont du gibier, une chasse effective et du bois. Aucun
colon équipé d’une arme. La chasse à mains nues est permise à portée.
23 premières dépouilles, aucun dépeçage sans poste. Seulement trois feux
construits à chaque échelle, malgré l’ordre initial, conditionné à une
case libre. Le poste donne de la viande dans les 23 cas. À K1 puis K30,
27 et 24 premières prises sont de la viande crue, sept à chaque échelle
sont des repas cuits. 31 premières prises en zone de stockage à chaque K.
Coût de dix bois par poste, soit 120 et 110 bois, 16 858 et 184 479
ticks-colons de dépeçage, 2 775 et 67 632 de cuisson. En forêt, neuf postes
terminés sur onze demandés à chaque K, les cartes 6 et 10 restent sans
bois au sol. À K30 la satiété finale de la forêt baisse malgré le recul
du temps à zéro. L’heure de la dernière prise compte.

Sept colons désertiques restent sans prise. À K1 le troisième des graines
6 et 9, à K30 le premier et le troisième de la graine 1 et les trois de
la graine 10 (chasse sans dépouille). Aucune conclusion sur la survie à
long terme. L’effet mesuré est celui de l’ordre, pas son taux de découverte.

### Lecture du CSV

Les temps commencent à la fondation. Zéro pour une première occurrence
absente. game est le maximum de bêtes vivantes aux tours de marquage,
armed le premier pas commencé avec une arme. hunt, butcher, cook cumulent
les ticks-colons de tâche, work toute tâche non Idle, sommeil compris.
corpse, wood, meat, meal et stored donnent la première apparition au sol
d’une dépouille, du bois, de viande, d’un repas cuit ou de vivres en stock.
action, x, y décrivent l’ordre du poste, spot et fire les constructions
achevées. food, stock, wood_left, hunger, rest et alive sont les bilans
(vivres au sol, vivres stockés, bois stocké, satiété, repos, survivants).
w1 et w2 identifient les témoins pour les offres. Pour chaque colon de 1
à 3, first est la première hausse de satiété, kind la pile visée par Eat
au pas précédent (2 baies, 3 légumes, 4 repas, 12 viande), stock indique
si cette pile était en zone. raw est la première prise crue. meals compte
les hausses depuis la fondation, window celles après 16 080 × K + 1,
zero les ticks à zéro. Une pile réservée seule ne compte pas comme prise.

## Jouer et vérifier

Chromium 159.0.8154.6, Windows, SwiftShader, 1 440 × 940. Désert 4 K1
en solo, sauvegarde WASM construite par `apps/client/test/desertMeal.ts`.
La partie est en pause, les pas sont avancés dans le Worker entre clics.
Aucun renouvellement des désignations après chargement dans ce parcours.

1. [Tick 2 148](repas-avant.jpg). Ouvrir Dépouille. Victor réserve déjà
   la prise, 240 bois en stock. Le bouton Placer le poste arme l’outil
   habituel. Cliquer sur la case libre (20,24), puis Échap.
2. [Tick 2 168](repas-plan.jpg). Rouvrir la fiche. Voir le chantier
   recadre la carte. Le bouton de coupe apparaît uniquement si le bois
   stocké est inférieur au solde à livrer, sans déduire les charges en route.
3. [Tick 3 618](repas-viande.jpg). Ouvrir Toutes les réserves.
   Deux viandes en stock. Le compteur Repas ne compte que les plats cuits.
4. [Tick 8 218](repas-apres.jpg). La jauge de Zoe atteint 99 %.
   Satiétés du tampon 960, 592 et 994 ‰. Le banc complet enregistre les
   premières prises de viande aux ticks 7 641, 7 702 et 8 145.

Le test native-process-parity repart de la sauvegarde au tick 2 148.
Deux ordres identiques au même pas, comparaison des octets tous les
600 ticks et restauration côté natif après le premier lot. Les deux
clients WASM de aid-lockstep demandent le poste sur le même emplacement
via WebSocket, un seul plan apparaît, le second client se reconnecte
et les snapshots concordent après dépeçage. Ce contrôle réseau est
distinct du parcours solo. Aucun changement de format ni de protocole.
