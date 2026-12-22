# Conserver la piste · 22 décembre 2026

Sur 48 fondations gérées, 35 invitations et 68 veilles achevées.
À trois secondes de réflexion à ×1, **10 → 18 retours et 4 → 9 minerais**.
La faim masque bien des pistes récupérables, mais la disponibilité
au réveil compte aussi. Le désert ne rapporte rien dans cette série.

## Mesure appariée

[Avant](indice-avant.csv) · [Après](indice-apres.csv) ·
[Scénario](../../../crates/sim/src/stars/managed.rs).
Même matrice que [les étoiles](etoiles.md) et [la pierre](pierre.md),
48 × 48, graines 1 à 12, forêt tempérée et désert, K1 et K30. Windows
GNU 1.88.0, un job. Commande de reproduction de la série courante
`cargo test -p sim --release --lib stars::managed::managed -- --ignored --nocapture`
(lignes préfixées csv). Pour la référence a430721d, même module de mesure
sans les deux tests d’attente, même observation du booléen roll après
l’unique appel chance(2, 3). Le compteur de test ne tire aucun nombre.

Au tick zéro, stockage 22–26 sur les deux axes et cultures 27–29 × 22–24.
Ordre de récolte tous les 1 800 × K ticks, carré 14–33 puis carte entière
à partir du tick 14 400 × K. Chaque invitation est jouée immédiatement
sur les deux sites depuis le même état. À 10 h (état 16 080 × K + 1),
copie silencieuse avec les mêmes ordres de gestion. Envoi de 43/1 sur
l’autre branche 180 ticks plus tard, même sans offre (sans effet).
Bilan à 10 h + max(3 600, 1 800 × K) + 2 400 ticks. Aucune injection,
ni modification de besoin. Ces ordres simples ne garantissent pas
l’autosuffisance. Ils ne couvrent ni chasse ni cuisine.

| Étape | Avant | Après |
|---|---:|---:|
| Fondations sans invitation le premier soir | 13 | 13 |
| Veilles perdues sous les nuages (désert 7 K1) | 2 | 2 |
| Veilles achevées | 68 | 68 |
| Deux témoins sous 24 % de satiété à 10 h | 44 | 44 |
| Tirages non effectués parmi les 68 | 44 | 0 |
| Tirages négatifs | 6 | 22 |
| Tirages positifs sans trajet initial | 1 | 13 |
| Offres visibles | 17 | 33 |
| Interruption de disponibilité avant réponse | 7 | 0 |
| Trajet devenu impossible après offre | 0 | 13 |
| Expiration faute de repas après accord | 0 | 2 |
| Retours à vide / avec minerai | 6 / 4 | 9 / 9 |

À 10 h, aucune urgence. Les deux témoins dorment dans 62 cas,
un seul dans les six autres. Le sommeil permettait auparavant un
départ forcé. Relecture WASM jusqu’à la première perte de disponibilité
des sept offres interrompues à K1 en forêt, avec les mêmes ordres.
Pour l’horizon, activité au réveil au tick relatif 113 (graines 1,
3, 8, 9 et 12) ou 142 (5). Pour le camp 2, satiété à 239 998 au
tick relatif 123. Les témoins silencieux perdent 6 offres par délai
et 11 par interruption avant, 26 par délai et 7 par trajet après.

Sur les 44 cas de faim double, 16 offres désormais, 11 pertes de trajet,
deux expirations et **trois retours après consommation**. Camp, forêt
4 K1, 2 et 9 K30. Attente de 1 224, 36 153 et 27 144 ticks. Seul le
deuxième rapporte du minerai. Le test forêt 4 contrôle les piles et
les colons contre le silence jusqu’au départ. La satiété part de zéro.
Seule la consommation ordinaire peut la remonter. Les autres gains
viennent des pistes déjà proposées, notamment après la reprise du travail.

| Forêt | Offres avant → après | Retours | Minerais |
|---|---:|---:|---:|
| Camp K1 | 5 → 7 | 4 → 5 | 1 → 2 |
| Horizon K1 | 6 → 6 | 0 → 5 | 0 → 3 |
| Camp K30 | 1 → 6 | 1 → 3 | 0 → 1 |
| Horizon K30 | 5 → 5 | 5 → 5 | 3 → 3 |

Désert K1, sept offres nouvelles dont cinq trajets perdus et deux
expirations. Désert K30, deux offres à l’horizon et deux trajets perdus.
Aucun abandon en marche sur les deux séries. L’attente ne réserve
ni témoin ni repas. Un trajet peut devenir trop long en allant manger.

## Coûts et limites

Sur 70 branches jouées, 210 colons vivants au bilan dans les deux séries.
4 617 → 4 459 unités alimentaires en piles, 4 → 9 minerais dont 3 → 8
rangés. Les piles excluent les charges en main. Unités alimentaires
de genres différents, sans équivalence nutritionnelle. Écarts cumulés
contre le silence de chaque version, en millionièmes de besoin et en unités
de pile, respectivement −79 917 → −381 413 de satiété, −1 412 276 →
−384 000 de repos et +47 → −104 vivres. Ces écarts incluent le travail
différé. Les sorties prennent 519–1 488 puis 520–1 267 ticks hors attente.
Le délai court depuis l’offre, jusqu’à 60 s à K1 ou 15 min à K30 à ×1.
Ce plafond couvre le réveil naturel et la recherche d’un repas. Il ne
garantit ni départ ni survie ultérieure.

Les cas nouvellement admissibles consomment le tirage d’occasion et,
si positif, celui de l’issue. Le flux aléatoire partagé peut donc diverger
entre versions. Aucun nouveau tirage à l’accord, à la reprise ou au repas.
Dans les CSV, site 0 indique une fondation sans invitation, roll −1
l’absence de tirage, id 4294967295 l’absence de chercheur et result −1
l’absence d’offre. Les états suivent [le protocole](../../protocol.md).
walk comprend la fouille, ate signale toute hausse de satiété du chercheur
sur la période, même après le retour. Les d_ comparent au silence.

## Parcours Chromium

Chromium 159.0.8154.6, SwiftShader, 1 440 × 940. Recréation WASM par les
mêmes ordres jusqu’au tick 16 080 puis chargement solo. Ensuite les
ordres de récolte ne sont plus renouvelés. Vitesse maintenue, deux clics
pour cadrer puis confirmer, délai de lecture de 3,1 s à ×1 et de 1,25 s
à ×10 entre les clics, plus le temps de capture et de rendu.

- Forêt 4 ×1, [choix](indice-repas1-choix.jpg), [attente](indice-repas1-attente.jpg),
  [retour à vide](indice-repas1.jpg), [refus](indice-non1.jpg),
  [annulation](indice-stop1.jpg) et [silence à ×10](indice-silence10.jpg).
- Forêt 2 ×10, [choix](indice-gain10-choix.jpg), [attente](indice-gain10-attente.jpg),
  [livraison](indice-gain10.jpg).
- Désert 6 ×10, [attente](indice-sec10-attente.jpg), [expiration](indice-sec10.jpg).
- Forêt 4, snapshot en attente, avance de 500 ticks puis
  [restauration au tick 16 341](indice-restaure.jpg) et [retour à ×10](indice-reprise1.jpg).

Les tests Rust reprennent aussi la fixture v36, l’attente et les trois
phases de sortie. Ils opposent accord, refus et annulation, contrôlent
le déplacement manuel, l’obstacle, le raid, le feu et l’unicité du dépôt.
Le fuzz joue 3 × 12 000 ticks, dont 4 345 ordres SeekStone. Les tests
réseau sont distincts des captures solo.

Le test native-process-parity repart de la fixture v36 et présente
accord, refus et annulation au même tick. Le processus Rust est restauré
à chaque lot, dès l’attente, avec égalité des snapshots WASM à l’octet
près jusqu’au minerai. Dans aid-lockstep, deux clients WASM sur un
serveur WebSocket éphémère donnent chacun leur accord. Le second coupe
en phase 10 et se reconnecte. À la livraison, trames stars, hashes et
notes concordent. Les suites locales comptent 704 tests client, 76
protocole et 287 serveur réussis. La v37 réseau est refusée.
