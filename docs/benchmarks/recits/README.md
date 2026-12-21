# Récits du carnet

La [comparaison à l’échelle 30](campagnes.md) décrit le réglage actuel et
les apprentissages des témoins. Les mesures courtes et captures ci-dessous
documentent la version initiale de la PR, au commit `5d2c60e`.

Les 20 pages du catalogue comprennent 13 rencontres tirées au sort, le retour
de Milo et six suites. Les trois embranchements sont les suivants.

| Départ | Premier choix | Second choix |
| --- | --- | --- |
| Le nœud rouge | Les passeurs | La dernière balise |
| Le verger enfoui | Un four dans le mur | La greffe |
| La cloche fendue | L’atelier ambulant | La veine bleue |

Un choix livre la ressource annoncée sur la case du témoin au début du récit,
ou à proximité si elle a été bloquée. La pile suit les règles normales de
transport et de péremption. Au retour de Milo, la Guilde gagne en plus 6 points
de réputation après hébergement, 3 après pansement, aucun après un départ
sans soins. Les suites ont priorité sur les nouveaux tirages. Le délai expire
sans pénalité. Il s’agit surtout de trouvailles et de rencontres favorables.
Le risque des raids et des intempéries reste celui du storyteller existant.

## Vérification en jeu

En solo, choisir la graine 1, le rythme rapide et le biome souhaité.
Les captures proviennent de Chromium, avec avance par la console de développement
et choix par les boutons du carnet.

- [Forêt tempérée](foret.png), première décision au tick 13 200.
- [Désert](desert.png), retour de Milo après son départ sans soins.
- [Suite du récit](suite.png), après avoir rejoint les passeurs. Sauvegarder
  pendant le délai, avancer après le dépôt et recharger. Vérifier dans le journal
  qu’une seule livraison de deux cuirs subsiste.
- [Premier client](alice.png) et [second client](bob.png), même salle de test
  en 64 × 64, graine 1, échelle 1, relais accéléré à 600 ticks/s par lots de 12.
  Les deux joueurs envoient des réponses opposées au récit « Les trois bols ».
  Les deux journaux donnent l’ouverture au tick 13 200, le choix « S’attabler »
  au tick 13 632 et la livraison de deux repas au tick 14 832. Les deux clients
  indiquent zéro tick de retard au tick 14 872. Le test réseau automatisé couvre
  aussi une coupure pendant la décision.

## Mesure sans intervention

Même programme de mesure compilé en release sur Windows GNU 1.88, avec le
moteur de `66a03bb` puis avec les récits. Pour reproduire la référence, copier
uniquement l’exemple dans l’ancienne révision. Lancer
`cargo run -p sim-cli --release --example recits`. Le programme affiche
l’échelle, le biome, la graine, les millisecondes, les survivants et les
couples (tick, indice de page). Cartes 64 × 64, graines 1 à 6, lecture du
journal tous les 100 ticks. Les temps sont les médianes de sept sommes sur
les six graines, hors génération, en alternant l’ordre avant/après.
La première version ne proposait aucun
de ces récits. Milo et les événements historiques sont exclus du comptage.

| Biome | Échelle | Ticks par carte | Temps avant / après (ms) | Ouvertures | Pages distinctes | Survivants avant / après |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Forêt | 1 | 30 000 | 44 / 44 | 11 | 7 | 18 / 18 |
| Désert | 1 | 30 000 | 43 / 44 | 12 | 7 | 18 / 18 |
| Forêt | 4 | 120 000 | 180 / 184 | 66 | 13 | 18 / 18 |
| Désert | 4 | 120 000 | 179 / 184 | 67 | 13 | 18 / 18 |

[Relevés bruts](mesures.txt) pour les sept passages de chaque version.
Le surcoût médian le plus élevé est de 5 ms sur 179 ms (+2,8 %).

Aucune répétition parmi les cinq dernières pages de la même partie.
À l’échelle 4, l’intervalle médian entre deux ouvertures atteint 8 965 ticks
en forêt et 8 791 dans le désert. Ces parties sans réponse couvrent un peu
plus de deux jours. Elles ne mesurent ni l’équilibrage à long terme avec
livraisons ni le coût du rendu. Les mesures courtes sont sensibles à la charge
de la machine et à l’arrondi à la milliseconde.
