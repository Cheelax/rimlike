# Les mots de trop

## Rejouer la dispute

Dans Chromium, charger en solo un snapshot WASM de forêt tempérée,
64 × 64, graine 7, échelle 30, après 47 204 ticks sans ordre. La scène
vient d’un bavardage terminé par une dispute, sans événement injecté.
Les deux essais repartent du même snapshot, en pause. Le clic émet
la commande normale du carnet. L’avance par le Worker sert à observer la suite.

![Les deux coûts avant de répondre](dispute-choix.png)

| Un mot d’excuse | La priorité au travail |
| --- | --- |
| ![Leo écrit](dispute-ecriture.png) | ![Leo garde le silence](dispute-silence.png) |
| ![Nathan reçoit le billet](dispute-billet.png) | ![Nathan et Leo se reparlent](dispute-reconciliation.png) |
| ![Journal du billet](dispute-journal0.png) | ![Journal de la conversation](dispute-journal1.png) |

À 09 h 49, Leo et Nathan se disputent. Le billet rend dix points d’avis
à chacun à 09 h 51. Dans l’autre branche, la conversation a lieu à 14 h 02.
Le silence dure vingt minutes réelles à vitesse normale sur cette carte.
Il faut ensuite que les deux se croisent, soient libres et finissent de parler.
La graine 6 au tick 67 193 vérifie séparément le coût sur une coupe accessible.
Avec le même ordre de coupe, le travail démarre tout de suite ou après
600 ticks consacrés au billet. Un soin ou une tâche déjà engagée peut
repousser la rédaction.

## Fréquence et limites

Après la compilation WASM, lancer `node docs/benchmarks/recits/disputes.mjs`.
Douze graines par échelle, même forêt et même taille, aucune gestion,
observation tous les 60 ticks jusqu’à 120 000 ticks. À la première page
sociale, chaque réponse est jouée depuis la même sauvegarde et observée
pendant au plus 120 000 ticks supplémentaires.

| Échelle | Pages | Billets achevés | Réconciliations après silence |
| --- | ---: | ---: | ---: |
| 1 | 0/12 | — | — |
| 30 | 7/12 | 7/7 | 4/7 |

À 30, les graines 5, 6, 7, 9, 10, 11 et 12 ont ouvert la page.
Les sept billets sont terminés au relevé de 600 ticks. Les conversations
des graines 6, 7, 10 et 12 sont observées après 85 320, 75 840, 76 620
et 117 000 ticks. Une absence de conversation dans cette fenêtre ne
prouve pas une brouille définitive. En partie rapide sans gestion, le
scénario reste difficile à voir. La [comparaison avec gestion sur trois biomes](rapide.md)
explique la rareté des pages et documente le réglage suivant.

## Comparaison avec e68cca2

Windows GNU 1.88.0, release, un seul job. Avec
`rimlike-sim campaign --seeds 8 --days 6 --size 64 --json`, les huit
colonies pilotées sans réponse au carnet gardent chacune les mêmes
effectifs finaux (27 survivants au total), richesse, humeur et réserves
alimentaires. Ce contrôle ne mesure pas un avantage de survie du billet.

Médianes de trois passages par version de
`rimlike-sim bench --size 128 --ticks 100000`, en ticks par seconde.

| Scénario | Avant | Après | Écart |
| --- | ---: | ---: | ---: |
| Vide | 3 361 864 | 3 407 410 | +1,4 % |
| Démo | 1 486 695 | 1 464 556 | −1,5 % |
| Démo + 12 | 568 979 | 568 109 | −0,2 % |

Ces essais courts mesurent le coût courant du simulateur. Ils ne
permettent pas d’isoler le coût du tick de rédaction ni celui du rendu.
