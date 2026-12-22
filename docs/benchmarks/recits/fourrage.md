# Du fourrage sous abri — 22 décembre 2026

## Depuis la fondation

Reproduire avec `cargo test --release -p sim-cli --bin rimlike-sim frost_campaign -- --ignored --nocapture`.
Deux graines (1 et 2), cartes 48 × 48, douze jours consécutifs, du jour
34 au 45 du calendrier. La fondation est en automne, en difficulté paisible.
Le joueur de campagne replanifie tous les 600 ticks. Il construit,
cultive et tente d’apprivoiser à partir des ressources de chaque carte.
Aucun placement manuel, ni changement de date après la fondation.
Même climat par biome que pour [le relevé conditionnel](gelee.md).
Chaque ligne représente 24 observations à 18 h, sauf la dernière colonne
qui compte les colonies ayant reçu au moins une fiche, sur deux possibles.

| K | Biome | Pièce | Bétail | Les deux | Bétail et stock libre | Bête sous le seuil | Fiches |
|---|---|---:|---:|---:|---:|---:|---:|
| 1 | Toundra | 0 | 6 | 0 | 4 | 1 | 0 |
| 1 | Forêt tempérée | 21 | 16 | 16 | 16 | 0 | 1 |
| 1 | Désert | 20 | 0 | 0 | 0 | 0 | 0 |
| 30 | Toundra | 22 | 21 | 19 | 17 | 2 | 1 |
| 30 | Forêt tempérée | 22 | 12 | 11 | 12 | 0 | 0 |
| 30 | Désert | 22 | 0 | 0 | 0 | 0 | 0 |

« Pièce » signifie au moins une case intérieure. La présence d’une pièce
ne prouve pas qu’un berger et une bête peuvent l’atteindre. Le stock libre
est constitué de légumes et baies non réservés en zone de stockage, même
en l’absence de chemin, conformément au repas automatique. Le transport
exige les deux trajets jusqu’à une pile puis jusqu’à l’abri. Il permet
aussi de récupérer du fourrage encore au sol hors stock.

Sous c0b7660, avec la même boucle de fondation et de relevé, une seule
fiche sur douze colonies (toundra, graine 2, K30, jour 41). Lors d’un
essai incluant tout le bétail à couvert, cinq fiches mais quatre nuits
sans consommation. La version retenue inclut une bête déjà sous toit
si son besoin doit passer sous le seuil au plus tard au dernier contrôle
alimentaire avant 6 h. Les bêtes dehors restent concernées comme avant.

## Branches depuis le même crépuscule

Le joueur scripté poursuit sa campagne en continu sans intervenir. À la
première fiche, trois copies indépendantes jouent jusqu’à 6 h sans nouvel
ordre économique. La première laisse faire, la deuxième prend la première
garde disponible. La troisième ajoute le premier apport possible, essayé
après l’ordre de garde puis tous les 300 ticks. Elle est omise si aucun
porteur ne part. La marche et le temps de garde sont en ticks de simulation.

Deux fiches sur douze colonies et 144 soirées. Une seule bête suivie par
fiche. Dans toutes les branches, une bête à couvert au matin, aucune perte
et aucune faim à 6 h. Aucun repas au pâturage. Le relevé de faim intermédiaire
compte les sondages sous le seuil juste avant une occasion de repas.

| K, biome, graine, jour | Décision | Sondages avec faim | Stock mangé automatiquement | Ration mangée | Garde | Portage |
|---|---|---:|---:|---:|---:|---:|
| 1, forêt, 2, 40 | Silence | 1 | 5 | 0 | 0 | 0 |
| 1, forêt, 2, 40 | Garde | 1 | 5 | 0 | 7 091 | 0 |
| 1, forêt, 2, 40 | Garde et apport | 1 | 0 | 5 | 7 091 | 174 |
| 30, toundra, 2, 41 | Silence | 0 | 0 | 0 | 0 | 0 |
| 30, toundra, 2, 41 | Garde | 0 | 0 | 0 | 215 999 | 0 |

La forêt a 331 unités libres en réserve à 18 h. Le portage mobilise
2,9 secondes de plus à ×1 pour la même consommation. La toundra a zéro
unité libre en réserve, aucun apport proposé pendant la garde et aucun
repas nécessaire cette nuit. La garde dure presque une heure à ×1.
Les trois observations de faim à 18 h dans les campagnes ont lieu en
toundra. Cette occasion unique ne couvre donc pas tous les besoins.
L’échantillon ne permet pas de conclure à un gain de survie.

## Vérifications ciblées

- Dans une scène contrôlée de trois cerfs, sans stock, trois baies libres
  au sol suffisent à réduire d’une unité le nombre de bêtes sous le seuil
  à l’aube. Le jeu accepte déjà une ration partielle. Avec cinq baies
  rangées, le test concurrent vérifie cinq unités mangées au dépôt et
  zéro en automatique. Les réservations sont exclues des deux circuits.
- Les 24 cases intérieures les plus proches sont murées dans
  `twenty_four_sealed_tiles_do_not_hide_a_door`. La région inaccessible
  est écartée avant la limite des 24 essais. Une destination peut toujours
  être ignorée au-delà de 24 candidates de la même composante, par exemple
  si les premières demandent un détour trop long.
- Les instantanés v27 et v28 proviennent respectivement de la scène de
  gelée précédente et de la campagne initiale en toundra. Pour recréer
  `feed-v29.bin`, définir FEED_FIXTURE avec un chemin absolu et lancer
  `cargo test -p sim --lib feed_once_and_restore`.

## Partie dans Chromium

Chargement de la garde de test en solo, à ×1, sans pause. Avance de
300 ticks, choix de Camille et validation par les boutons de la fiche,
puis avance de 500 et 7 300 ticks via le Worker. Les trois cerfs à
couvert à 6 h comptent encore deux bêtes ayant faim et zéro perte.

[Trajet et coût](gelee/trajet.png) · [Dépôt](gelee/depot.png) · [Matin](gelee/ration.png)

Prochaine expérience proposée : signaler une pénurie au moment où une
bête échoue à manger malgré un toit, avec une offre de récupération hors
stock si une pile est accessible. Mesurer les occasions sur davantage
d’hivers avant de modifier les règles alimentaires.
