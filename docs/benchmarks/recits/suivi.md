# Quand le blessé quitte le chevet

## Deux raids à rejouer dans Chromium

Reprendre la [scène du désert](secours.md) à K = 1, graine 30, tick 900.
Sélectionner Paul (1) et envoyer Antoine (2). Sur 6593baa, Antoine atteint
(22, 27) à +365 alors que Paul est en (19, 24). Le premier état sans
saignement arrive à +718, après la fin de l’ordre.
Avec le suivi, avancer de 370 ticks puis cadrer le trajet. Antoine a repris
à +365, il reste alors 40 ticks de marche estimés si Paul s’arrête.
Avancer encore de 285 ticks. Deuxième reprise à +420, compression à +472,
fin à +652. Les deux survivent aussi sans ordre.

| Trajet corrigé et annulation | Retour à portée et soin |
| --- | --- |
| ![Premier détour](secours-suivi.png) | ![Fin du pansement](secours-rattrapage.png) |

Refaire la scène avec la graine 2, biome 4, tick 528, Louis (1) et Hugo (2).
Avancer de 250 ticks. À +243, plusieurs ennemis couvrent le détour.
Hugo a déjà comprimé la plaie. La fiche propose de choisir à nouveau.
Le danger affiché à +250 porte sur les trajets disponibles à cet instant.

![Interruption et reprise en main en forêt](secours-danger.png)

## Comparaison appariée

Copier le même exemple `crates/sim/examples/first_aid.rs` sur 6593baa
et sur la branche. Exécuter `cargo run --release -p sim --example first_aid`
dans les deux arbres. Raid au premier tick, 64 × 64, K = 1, graines 1 à 32.
Première hémorragie avec deux candidats dans les 4 000 ticks, soit 31 forêts
et 32 déserts. Chaque variante repart du même snapshot. A et B suivent
l’ordre du délai estimé puis de l’id. Aucun autre ordre.

Les valeurs identiques sont écrites une fois. La flèche va de la v15 à
la v16. Arrêts et délai moyen en ticks concernent le premier état vivant
sans saignement, toutes causes confondues, délai calculé sur les seuls arrêts.
Duo compte les cas où patient et candidat vivent encore (A/B pour le triage,
même paire de référence quel que soit le soignant effectif). Occupation
moyenne en ticks de Tend pour ce patient, marche et reprises incluses.
Ruptures compte les changements ou pertes de soignant entre deux fins de
tick si le patient vit et demande encore des soins. Une reprise par le
même colon dans le même tick est invisible. Les deux dernières colonnes
comptent uniquement les fins d’ordre du journal.

| Ticks | Biome | Choix | Arrêts | Délai | Patients vivants | Duo | Occupation | Ruptures | Ordres interrompus | Terminés |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1800 | Forêt | auto | 20 | 643 | 18 | 18/17 | 637 | 129 | 0 | 0 |
| 1800 | Forêt | A | 20 → 23 | 288 | 14 → 15 | 14 → 15 | 688 → 778 | 116 → 125 | 29 → 26 | 2 → 5 |
| 1800 | Forêt | B | 24 → 26 | 646 → 546 | 24 → 22 | 23 → 22 | 716 → 748 | 103 → 93 | 30 → 27 | 1 → 4 |
| 1800 | Désert | auto | 19 | 669 | 17 | 17/17 | 614 | 118 | 0 | 0 |
| 1800 | Désert | A | 24 → 25 | 336 → 324 | 20 → 18 | 20 → 17 | 763 → 713 | 120 → 92 | 30 → 28 | 2 → 4 |
| 1800 | Désert | B | 19 | 584 → 500 | 18 → 17 | 18 → 17 | 731 → 691 | 108 → 87 | 32 → 31 | 0 → 1 |
| 5400 | Forêt | auto | 20 | 643 | 18 | 17/17 | 1113 | 227 | 0 | 0 |
| 5400 | Forêt | A | 20 → 23 | 288 | 14 → 15 | 14 → 15 | 1005 → 1161 | 185 → 215 | 29 → 26 | 2 → 5 |
| 5400 | Forêt | B | 24 → 26 | 646 → 546 | 24 → 22 | 23 → 22 | 1128 → 1261 | 193 → 194 | 30 → 27 | 1 → 4 |
| 5400 | Désert | auto | 19 | 669 | 17 | 17/17 | 859 | 167 | 0 | 0 |
| 5400 | Désert | A | 24 → 25 | 336 → 324 | 20 → 18 | 20 → 17 | 1169 → 979 | 201 → 143 | 30 → 28 | 2 → 4 |
| 5400 | Désert | B | 19 | 584 → 500 | 18 → 17 | 18 → 17 | 1087 → 987 | 180 → 144 | 32 → 31 | 0 → 1 |

## Ce que les traces permettent de conclure

En v15, 58 ordres en forêt et 57 dans le désert finissent hors de portée.
Dans ces 115 cas, le patient a changé de case pendant un Tend du candidat.
Les six autres interruptions indiquent une indisponibilité, sans preuve
que la distance en soit la cause. Cinq ordres se terminent.

En v16, en forêt puis dans le désert, on compte 50 et 40 trajets corrigés,
34 et 36 refus pour danger, 15 et 15 limites de reprises, 4 et 5 pertes du
patient. Dans le désert s’ajoutent deux distances excessives et un détour
trop long. Les deux reprises au plus acceptent chacune huit pas au maximum.
Le contrôle géométrique compte les ennemis distincts debout à portée
du trajet, sans prédire les tirs ni la position au tick suivant.

Quatorze pansements aboutissent sur ordre, mais le duo survit dans 71 cas
sur 126 contre 75 auparavant aux deux horizons. L’exposition, les combats,
les reprises spontanées et les tirages ultérieurs peuvent tous changer.
Ces essais ne permettent pas d’isoler une cause des décès ni de conclure
à un gain de survie. Ils ne couvrent ni K = 30 ni une colonie installée.

Les 126 lignes de triage sont identiques aux deux horizons. Pour le coût
global, six paires de lancements Windows GNU release en alternant l’ordre,
processus et sortie CSV inclus, donnent en ms 525, 364, 359, 359, 359, 365
avant et 374, 363, 360, 357, 357, 359 après. Médianes 361,5 et 359,5 ms.
L’écart reste dans le bruit de mesure. Cette durée inclut les combats
divergents. Chaque ordre ajoute au plus deux recherches de chemin, dont
le coût dépend de la carte même si le détour accepté est court.
