# Huit jours de récits à l’échelle 30

**Suite de la mesure.** [Même priorité de réponse sur douze cartes, avant et après les réparations](arbitrages.md).

Sur les six cartes, répondre à tout fournissait assez de nourriture pour
**793 journées de colon**, pour 165,8 journées de présence cumulée. Le stock
final atteignait 40 562 points de valeur contre 4 721 sans réponse. Un joueur
pouvait multiplier les gains en répondant immédiatement, car son choix
raccourcissait aussi le délai avant la page suivante.

Le nouveau délai ajoute une demi-journée par unité de K au-delà de 1, après
le prologue et quand aucune suite n’attend. À K = 30, les 58 minutes ajoutées
ramènent le total alimentaire offert à **32,6 journées pour 166,7**, soit 19,6 %.
La réponse reste importante, surtout dans le désert. La quantité affichée,
le temps de réponse et le délai de livraison ne changent pas.

## Reproduire

Exécuter `cargo run -p sim-cli --release -- recits` sur `1597ca6`
([avant](v1.csv)), puis sur la version réglée ([après](v2.csv)).
Windows GNU 1.88, un job, sans rendu. Chaque version simule 18 parties de
3 456 000 ticks avec le même joueur de campagne, une carte 48 × 48, les graines
1, 2 et 3 en forêt tempérée et dans le désert. Même difficulté initiale,
même plan de gestion réévalué tous les 600 ticks. Aucun secours à Milo dans ces
comparaisons. Les tests de simulation couvrent aussi l’hébergement et le bandage.

- `none` laisse passer toutes les pages.
- `all` répond à chaque page au premier passage du joueur, branche déterminée
  par la parité du numéro de récit additionné à la graine.
- `select` choisit la première offre de nourriture sous un jour de réserve,
  de bois sous 20 unités ou de pierre sous 10. Sans besoin, la page expire.

## Résultats

Chaque ligne cumule six parties. L’intervalle est la moyenne des intervalles
moyens par carte, en minutes à ×1. Les survivants incluent les arrivants.

| Version | Réponse | Pages | Intervalle | Choix | Dépôts | Suites ouvertes | Vivants | Morts | Temps total (s) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Avant | Aucune | 2 271 | 2,53 | 0 | 0 | 0 | 23 | 2 | 29,53 |
| Avant | Toutes | 3 233 | 1,78 | 3 233 | 3 232 | 450 | 27 | 0 | 70,64 |
| Avant | Sélective | 2 315 | 2,48 | 138 | 138 | 18 | 24 | 1 | 32,35 |
| Après | Aucune | 102 | 57,09 | 0 | 0 | 0 | 23 | 2 | 29,28 |
| Après | Toutes | 127 | 45,04 | 127 | 127 | 25 | 27 | 0 | 33,57 |
| Après | Sélective | 107 | 54,22 | 31 | 31 | 5 | 26 | 0 | 31,59 |

Aucune répétition parmi les cinq dernières pages dans les 36 parties.
Un choix attendait encore sa livraison à la fin de la première campagne
systématique en forêt. Une suite compte à l’ouverture effective de sa page.

| Après réglage | Passeurs | Balise | Four | Greffe | Atelier | Veine |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Toutes | 2 | 4 | 3 | 4 | 6 | 6 |
| Sélective | 0 | 0 | 4 | 1 | 0 | 0 |

Les quatre premières colonnes chiffrées ci-dessous mesurent les dépôts bruts.
La valeur finale porte uniquement sur les piles stockées, toutes origines
confondues, selon `ItemKind::wealth_value`. Les jours alimentaires sont des
équivalents pour **un** colon selon `nutrition / NEED_MAX`.

| Version et réponse | Jours offerts | Bois | Pierre | Armes et habits | Jours stockés | Valeur finale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Avant, aucune | 0 | 0 | 0 | 0 | 252,3 | 4 721 |
| Avant, toutes | 793 | 4 085 | 2 189 | 548 | 417 | 40 562 |
| Avant, sélective | 110,1 | 165 | 257 | 0 | 300,7 | 5 320 |
| Après, aucune | 0 | 0 | 0 | 0 | 252,3 | 4 721 |
| Après, toutes | 32,6 | 166 | 76 | 22 | 282,6 | 7 436 |
| Après, sélective | 25,7 | 14 | 76 | 0 | 244,5 | 4 923 |

## Ce qui reste au témoin

Chaque geste reste dans les souvenirs du colon et lui apporte jusqu’à
250 XP, une fois par branche et par identité sur la carte. Le choix et le
rappel nomment le témoin dans le journal. Le second narrateur peut être
différent. La caravane emporte les compétences du voyageur. Son ancienne
colonie garde le récit et rappelle le départ ou le décès sans donner
l’expérience à un homonyme. Si le témoin a disparu avant la décision,
la colonie garde ses deux options matérielles sans bonus personnel.
Une ancienne sauvegarde sans identifiant de témoin suit la même règle.

| Rencontre | Premier geste | Second geste |
| --- | --- | --- |
| Milo | Nœud des passeurs, livraison | Balises, rangement |
| Verger | Mur à sec, construction | Greffons, culture |
| Cloche | Cuisson sur braises, cuisine | Scories, recherche |

### Captures Chromium

Cartes solo 128 × 128 en partie rapide, avance par le crochet de développement,
choix par les boutons du jeu. Après le choix, sauvegarde pendant le délai,
avance au-delà du dépôt, puis rechargement et inspection du témoin.

- Forêt, graine 12. [Deux gestes proposés](choice12.jpg),
  [fiche du premier Adam](sheet12.jpg) et [rappel par Nathan](echo12.jpg).
  Les deux Adam ont des identifiants distincts.
- Forêt, graine 59. [Souvenir de Noah](sheet59.jpg) et [journal de la veine
  bleue](journal59.jpg). La recherche vient du second choix de la cloche.
- Désert, graine 1. [Retour de Milo](choice1.jpg), [apprentissage de Sarah](sheet1.jpg),
  [rappel par Marie](echo1.jpg) et [journal des passeurs](journal1.jpg).
  La décision du tick 29 000 est relue au tick 29 100. Le dépôt arrive une
  fois au tick 30 200 et le rappel apparaît au tick 33 988.

## Limites

Les chiffres de nutrition mesurent un potentiel brut, avant transport,
cuisson et péremption. Les journées de présence sont échantillonnées tous
les 600 ticks et tronquées au dixième par carte. Les stratégies entraînent
des travaux et des évolutions différentes. Les temps incluent le coût de
ces changements et celui du joueur scripté, avec une charge machine variable.
Six cartes ne suffisent pas à attribuer un effet causal sur la survie. Les
deux décès sans réponse surviennent dans le désert. La valeur des stocks
après réponses systématiques reste 58 % plus élevée que sans réponse. Une
stratégie qui privilégie toujours les meilleurs équipements reste à éprouver.
