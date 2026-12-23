# Variété du carnet

En huit jours rapides, les doublons du tirage passent de **83 à 26** sur
64 colonies. À nombre de pages égal, le gain moyen atteint une page
distincte en désert et 0,96 en forêt. En K30 le signal est plus faible,
avec seulement cinq à six tirages par partie en moyenne.

Le [contrôle ×1, ×3 et ×5](poids/README.md) détaille les décès et
les vivres en K1, avec 128 graines désert supplémentaires. Les trois
réglages y donnent 23 décès et les deux mêmes colonies perdues. La
variété reste la plus élevée avec ×5.

## Tirage retenu

Une page inédite admissible reçoit cinq fois son poids local. Ce facteur
est du même ordre que les poids de contexte (1 à 6). Une page familière
reste possible, surtout si elle répond à un besoin. Le facteur est fixé
pour les deux biomes et les deux échelles, sans recherche d’optimum.
Quand tous les candidats sont connus, on retrouve les poids initiaux.
Quand tous sont inédits, multiplier uniformément les poids conserve le
même résultat avec le tirage entier proportionnel de `Rng::below`.

Le directeur traite toujours les crises, les suites, Milo et Basile avant
le tirage. Les cinq dernières entrées du directeur restent exclues.
Le masque conserve les pages du catalogue à leur sortie de cette fenêtre,
même sans réponse. Les sauvegardes antérieures conservent leurs exclusions,
sans reconstruction des pages déjà oubliées. Voir le [protocole](../../../protocol.md#mémoire-du-tirage-v47).

## Comparaison appariée

[Référence](avant.csv) → [variante](apres.csv). Chaque paire partage
graine, biome et échelle. K1 couvre les graines 1 à 32 sur huit jours,
K30 les graines 1 à 12 sur trois jours. Forêt tempérée et désert sur
48 × 48, joueur de campagne toutes les 600 étapes. Le côté choisi suit
la parité graine + numéro de récit, avec repli si bloqué. Les contrats
détachés restent sans réponse. Prologue compris dans les deux séries.

- **Durée** couvre chaque partie entière. **Pages** coupe les deux parties
  au tick de la Nᵉ ouverture, N étant le minimum des deux longueurs.
  Cette seconde comparaison inclut toutes les graines, les dates varient.
- La variété est la moyenne des identifiants distincts de StoryOpened
  par partie, dispute comprise. +/=/− compte les parties gagnant, gardant
  ou perdant en variété. Les autres comptes sont cumulés.
- Basile porte le numéro 21 pour ses offres et ses retours (contrat actif
  à l’ouverture). Les suites 1, 2, 4, 5, 7, 8 dépendent du choix précédent.
  Leurs répétitions sont comptées séparément. Les tirages sont les pages
  3, 6, 9 à 19 et 28 à 30. Chaque réapparition d’un même numéro tiré
  dans une partie compte comme doublon. Aucun dans les cinq ouvertures
  précédentes. Les événements extérieurs au carnet sont exclus.

| Biome | K | Paires | Pages | Variété | +/=/− | Variété tirée | Doublons/tirages | Offres/retours | Suites/répétées |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Désert | 1 | durée | 517 → 519 | 12.84 → 13.91 | 21/11/0 | 8.06 → 9.19 | 42/300 → 13/307 | 67/27 → 65/28 | 71/2 → 66/0 |
| Désert | 1 | pages | 513 → 513 | 12.78 → 13.78 | 22/9/1 | 8.03 → 9.06 | 41/298 → 12/302 | 66/27 → 64/28 | 71/2 → 66/0 |
| Forêt | 1 | durée | 511 → 510 | 12.78 → 13.72 | 20/8/4 | 8.06 → 8.91 | 41/299 → 13/298 | 64/25 → 65/24 | 72/3 → 73/0 |
| Forêt | 1 | pages | 504 → 504 | 12.63 → 13.59 | 20/10/2 | 7.97 → 8.81 | 39/294 → 12/294 | 64/25 → 64/24 | 70/3 → 73/0 |
| Désert | 30 | durée | 141 → 137 | 10.50 → 10.67 | 3/8/1 | 5.58 → 5.92 | 4/71 → 0/71 | 17/6 → 15/6 | 23/0 → 21/0 |
| Désert | 30 | pages | 137 → 137 | 10.25 → 10.67 | 4/8/0 | 5.42 → 5.92 | 4/69 → 0/71 | 16/6 → 15/6 | 22/0 → 21/0 |
| Forêt | 30 | durée | 139 → 141 | 10.42 → 10.67 | 3/9/0 | 5.75 → 5.92 | 2/71 → 0/71 | 16/6 → 18/6 | 22/1 → 22/0 |
| Forêt | 30 | pages | 137 → 137 | 10.33 → 10.42 | 2/9/1 | 5.67 → 5.75 | 2/70 → 0/69 | 16/6 → 17/6 | 21/0 → 21/0 |

## Rythme, risques et ressources

R/F/C/T totalise raids, départs de feu, maladies ou vagues de froid ou
de chaleur, et mises à terre de colons. V/D/P totalise vivants (arrivées
incluses), décès et colonies sans survivant. Pages/j est le rapport des
totaux. Jours, vivres (dixièmes de jour pour une personne), bois, pierre,
valeur des stocks rangés (réservations incluses) et millisecondes sont des moyennes par partie.

| Biome | K | Paires | Jours | Pages/j | R/F/C/T | V/D/P | Vivres | Bois | Pierre | Valeur | ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Désert | 1 | durée | 8.00 → 8.00 | 2.02 → 2.03 | 78/4/12/1 → 79/5/12/4 | 134/4/0 → 130/7/0 | 58.06 → 47.72 | 48.19 → 55.81 | 17.56 → 19.78 | 363.81 → 349.22 | 103.34 → 101.78 |
| Désert | 1 | pages | 7.69 → 7.66 | 2.08 → 2.09 | 70/3/7/1 → 70/5/7/4 | 131/4/0 → 127/7/0 | 56.63 → 50.69 | 48.41 → 53.84 | 17.19 → 17.56 | 355.84 → 336.84 | 98.34 → 96.84 |
| Forêt | 1 | durée | 8.00 → 8.00 | 2.00 → 1.99 | 75/22/13/3 → 75/24/13/4 | 132/5/0 → 135/3/0 | 639.78 → 646.75 | 158.41 → 159.50 | 14.03 → 12.72 | 1020.22 → 1030.72 | 88.03 → 86.91 |
| Forêt | 1 | pages | 7.71 → 7.72 | 2.04 → 2.04 | 70/21/11/3 → 71/22/11/4 | 127/5/0 → 127/3/0 | 623.06 → 619.72 | 163.72 → 163.13 | 12.31 → 11.47 | 1002.72 → 1000.59 | 83.84 → 82.84 |
| Désert | 30 | durée | 3.00 → 3.00 | 3.92 → 3.81 | 0/1/0/0 → 0/1/0/0 | 36/0/0 → 36/0/0 | 31.17 → 28.25 | 65.75 → 68.00 | 5.17 → 4.50 | 202.08 → 196.58 | 1478.00 → 1488.17 |
| Désert | 30 | pages | 2.55 → 2.59 | 4.47 → 4.40 | 0/1/0/0 → 0/1/0/0 | 36/0/0 → 36/0/0 | 44.50 → 42.33 | 65.33 → 66.50 | 4.00 → 2.75 | 203.67 → 200.50 | 1179.17 → 1205.00 |
| Forêt | 30 | durée | 3.00 → 3.00 | 3.86 → 3.92 | 0/1/0/0 → 0/1/0/0 | 35/1/0 → 35/1/0 | 723.33 → 702.83 | 127.42 → 129.58 | 3.08 → 3.58 | 997.33 → 972.50 | 1666.17 → 1659.75 |
| Forêt | 30 | pages | 2.55 → 2.59 | 4.47 → 4.40 | 0/1/0/0 → 0/1/0/0 | 36/0/0 → 36/0/0 | 661.08 → 653.00 | 126.17 → 127.25 | 3.08 → 3.08 | 933.00 → 924.58 | 1329.08 → 1343.83 |

En désert rapide, un décès supplémentaire sur chacune des graines 10,
19 et 31 et moins de vivres en moyenne. En forêt rapide, deux décès
de moins. Les trajectoires divergent avec les dépôts et les choix.
Ces effectifs ne permettent pas de conclure sur la mortalité ou
l’équilibrage. Aucun réglage compensatoire. Un passage chronométré par
version sous Windows GNU sans export, boucle complète incluant les relevés,
sans isolation du coût du tirage. La faible variation ne prouve pas une
accélération. Les campagnes K30 restent courtes et dominées par le prologue.

## Deux divergences jouées dans Chromium

Même historique de pages jusqu’à l’ouverture indiquée, mêmes ticks
d’ouverture. Captures avant et après le choix de gauche. L’événement de
règlement est vérifié après 1 200 ticks.

| Partie | Référence | Variante |
| --- | --- | --- |
| Désert 2, page 14, tick 92 974 | [Tente déjà vue](avant-Desert-2-14-offre.jpg) · [tunique](avant-Desert-2-14-0.jpg) | [Théâtre inédit](apres-Desert-2-14-offre.jpg) · [cuir](apres-Desert-2-14-0.jpg) |
| Forêt 3, page 8, tick 66 239 | [Ruches déjà vues](avant-TemperateForest-3-8-offre.jpg) · [baies](avant-TemperateForest-3-8-0.jpg) | [Théâtre inédit](apres-TemperateForest-3-8-offre.jpg) · [cuir](apres-TemperateForest-3-8-0.jpg) |

## Reproduire

1. Sur 0adf61b, reprendre uniquement `crates/sim-cli/src/campaign/recits.rs`
   de cette branche. Puis sur la branche complète, répéter la même mesure.
   Avec `CARGO_BUILD_JOBS=1`, lancer en série `cargo run --release -p sim-cli -- carnet`.
   Conserver la sortie standard en ASCII dans avant.csv puis apres.csv.
   Les 70 hashes déjà publiés dans [camp](../camp/README.md) sont reproduits.
2. Ici, `node mesures.mjs` produit les deux tableaux. Dans checkpoints,
   chaque ouverture est séparée par un tiret, les champs par deux-points.
   Ordre des champs — tick, retour de Basile (0/1), raids, feux, mises à
   terre, décès, crises, vivants, vivres, bois, pierre, valeur et millisecondes cumulées.
3. Relancer avec CARNET_DIR pointant vers un sous-dossier absolu avant,
   puis apres, créés dans un répertoire temporaire. Cette passe d’export
   reproduit les 176 hashes. Copier [jeu.mjs](jeu.mjs) à côté des deux dossiers.
   Y installer Playwright 1.57.0 et Chromium. Sur la branche complète,
   `pnpm build:wasm` puis `pnpm --filter client dev`. Depuis le répertoire
   temporaire, lancer `node jeu.mjs` (URL_CAMP si port différent de 5173).
   Le même client relit les deux versions dès l’ouverture en solo.
   Le tirage lui-même a eu lieu dans chaque binaire natif. Arrêter Vite.

## Reprise et coopération

La fixture carnet-v47.bin est l’export apres/Desert-1-7.bin.
Après le choix de gauche de la rigole, sans nouvel ordre du joueur
de campagne, la tente s’ouvre au tick 71 253. Le test native-process-parity
transfère l’état juste avant le tirage et compare les octets après ce pas.
Le test aid-lockstep coupe le second client avant le tirage, vérifie la
reprise par snapshot et lui fait choisir les peaux. Les deux joueurs
doivent obtenir le même hash. Lancer les tests du dépôt avec le moteur
natif et le WASM reconstruits en série.
