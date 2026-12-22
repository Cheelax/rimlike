# Le panier reporté · 22 décembre 2026

Sur les quatre déserts rapides du [premier panier](premier-panier.md),
seule la graine 3 a au moins un convive affamé à chaque tick de choix.
Les graines 1 et 4 avaient respectivement **1 et 6 ticks** de partage
possible en v31. La graine 2 n’en avait aucun mais la faim ne couvrait
que 1 966 ticks. Il serait donc faux d’attribuer tous les blocages à la faim.
La mesure ne distingue pas les autres causes simultanées.

## Comparaison à huit jours

`cargo test --release -p sim-cli --bin rimlike-sim basket_extended -- --ignored --nocapture`

Même test sur 6d788f52 avec uniquement l’ajout de la fonction de mesure,
puis en v32. Carte 48 × 48, paisible, climat du biome. Le témoin sans
réponse planifie tous les 600 ticks et fournit les mêmes
ordres de travail à la branche jouée, même après divergence. Le joueur
accepte à la première possibilité sur la grille 1, 61, 121… Au retour
seulement, il peut aussi donner son accord à l’avance. Aucun changement
de faim, de terrain ou de provisions. Une journée vaut 14 400 ticks à K1
et 432 000 à K30. Horizon prolongé après observation du retour au jour 7.

F = forêt tempérée, D = désert, chiffre = graine. Faim et ouverture
immédiate comptées à chaque tick de la première offre (7 199 ou 215 999
états observables, échéance exclue). La colonne de durée donne les ticks
entre accord et issue, × pour une interruption, tiret sans accord.
Les bilans à huit jours donnent **fondateurs vivants / colons vivants /
légumes / repas cuisinés**. Les deux derniers stocks incluent les piles
réservées au sol et excluent les charges en cours de transport.

|K|Site|Faim|Ouverture v31 → v32|Durée v31 → v32|Bilan v31|Bilan v32|
|--:|:--|--:|--:|--:|:--|:--|
|1|F1|307|3029 → 3029|296 → 296|3/4/201/10|3/4/201/10|
|1|F2|122|2854 → 2854|288 → 288|3/5/218/10|3/5/218/10|
|1|F3|34|2306 → 2306|614 → 614|3/4/53/10|3/4/53/10|
|1|F4|916|2668 → 2668|85× → 85×|3/4/339/10|3/4/339/10|
|1|D1|1030|1 → 1|– → –|3/4/0/1|3/4/0/1|
|1|D2|1966|0 → 0|– → –|3/4/0/0|3/4/0/0|
|1|D3|7199|0 → 0|– → 3535|2/3/2/2|2/3/0/2|
|1|D4|717|6 → 1|– → –|3/4/3/7|3/4/3/7|
|30|F1|1127|190614 → 190614|384 → 384|3/4/215/10|3/4/215/10|
|30|F2|2563|200414 → 200414|221 → 221|3/4/198/11|3/4/198/11|
|30|F3|0|214164 → 214164|195 → 195|3/5/56/10|3/5/56/10|
|30|F4|350|204657 → 204657|517 → 517|3/4/371/11|3/4/371/11|
|30|D1|6825|194848 → 27717|736 → 736|3/4/4/2|3/4/4/2|
|30|D2|1036|49380 → 0|806 → –|2/3/0/0|3/5/0/0|
|30|D3|156491|0 → 0|– → –|3/4/4/0|3/4/4/0|
|30|D4|815|180871 → 180695|398 → 250|3/4/3/5|3/4/0/0|

Les deux versions donnent 11 accords, 10 repas partagés, une interruption
et 20 légumes consommés directement. Les fondateurs encore présents passent
de 46 à 47 sur 48. Les huit forêts ont les mêmes résultats. Dans le désert
K30 graine 4, le choix passe du tick 584881 au tick 585061 et les stocks
finaux diminuent. Le temps de travail et les récoltes suivantes peuvent
amplifier le coût direct. Quatre graines ne permettent pas de conclure à un
gain général de survie. Les arrivées expliquent les effectifs supérieurs à trois.

## Un seul retour

Désert K1 graine 3, première récolte au tick 25589, report au tick 32788.
Nouvelle invitation au tick 100603, six légumes libres. La cuisine en
réserve la pile dès le tick suivant. L’accord donné à 100621 avec un seul
légume libre attend sans bloquer de pile. Départ observé à 103427 avec
cinq légumes encore libres après réservation des deux portions. Repas
achevé à 104156. Sans réponse, 2921 ticks permettent un départ immédiat
pendant cette seconde fenêtre. Le témoin finit avec deux légumes et deux
repas, les mêmes trois colons dont deux fondateurs. La perte d’un
fondateur précède le retour.

À chaque partage, le moteur laisse au minimum un légume ou un repas
cuisiné libre par colon vivant. À K30 D1 les deux derniers légumes
peuvent donc être partagés si assez de repas cuisinés restent libres.
Ce seuil ne garantit ni un repas complet par personne ni l’accès à
chaque pile de réserve. Le chemin vers la pile partagée reste obligatoire.
Le retour exige en plus que personne n’ait faim. L’offre est unique,
sans pause ni priorité sur les réservations déjà prises. Un accord
au retour reste valable jusqu’au départ ou à l’échéance. Une interruption
ne relance rien.

## Reproduction et contrôles

Avec `BASKET_DIR` pointant sur un répertoire existant, le test écrit
`pending-1-3-Desert.bin` et `return-1-3-Desert.bin`. Ces deux fichiers
sont conservés à l’identique dans `crates/sim/tests/fixtures` sous les
noms `waiting-v32.bin` et `return-v32.bin`.

Chromium 159, solo en pause manuelle, chargement des deux scènes par
`window.__rimlike.loadSnapshot`. Sur le retour, clic sur « Voir le lieu »,
avance de 18 ticks dans le Worker, puis clic sur « Partager dès que
possible ». Avances de 1, 3050 et 600 ticks. Autre essai depuis le même
retour avec refus. Ces captures ne rejouent pas les ordres du planificateur.

| Report | Retour après réservation par la cuisine |
|---|---|
| ![Faim continue](retour-report.jpg) | ![Choix](retour-choix.jpg) |
| ![Accord en attente](retour-accord.jpg) | ![Trajet](retour-trajet.jpg) |
| ![Souvenir du repas](retour-repas.jpg) | ![Refus](retour-refus.jpg) |

- Rust, relecture exacte v11 et v31, restauration du report et de
  l’accord, comparaison des snapshots, refus, silence, ordres concurrents,
  réservations, interruption et absence de troisième offre.
- Deux clients WASM sous Node connectés au vrai relais, deux accords,
  coupure pendant l’attente, retour par snapshot et hash commun après le
  repas. Le test de parité compare les octets du vrai processus natif et
  du WASM en rechargeant le processus entre les étapes.
- Windows GNU 1.88.0, une compilation à la fois. Tests du workspace,
  Clippy, format, fuzz 3 × 10 000 ticks avec 3 915 commandes de panier,
  builds natif, WASM et client, contrôles de types, 672 tests client,
  74 du protocole et 281 du serveur réussis.
