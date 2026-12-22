# La première gelée — 22 décembre 2026

Reproduire avec `cargo test --release -p sim --lib compare_nights -- --ignored --nocapture`.
Les tests de `frost.rs` posent à 18 h huit plants aux deux tiers de leur pousse,
trois cerfs domestiques dehors et une pièce avec porte. Le centre est aménagé
à l’identique sur des cartes de 64 cases de côté. Chaque essai part de la même
sauvegarde pour le silence, le refus, la coupe et la garde.

## Fréquence conditionnelle

Pour chaque graine 1 à 3 et chaque échelle, on présente séparément les
60 dates de l’année au même camp. Avec les climats d’essai (moyenne et
amplitude), la forêt tempérée (12 ± 15 °C) ouvre 19 soirs sur 60,
la toundra (−5 ± 18 °C) 39 et le désert (28 ± 8 °C) aucun. Mêmes résultats
aux deux échelles et sur les trois graines. Il s’agit d’occasions possibles
avec les stocks vivants déjà en place, pas d’une fréquence en campagne
continue. Une colonie ne reçoit cette proposition qu’une fois.

## Comparaison à froid

On impose cette fois le même climat de −3,5 °C sans amplitude aux trois
biomes pour pouvoir jouer les deux choix, même en désert. Le cycle diurne,
la météo, les chemins, les urgences et les pertes restent ceux du jeu.
Chaque ligne cumule neuf nuits. Travail en ticks de simulation du colon
mobilisé, marche incluse. Seules les récoltes de la mission sont comptées.

| K | Décision | Légumes | Plants gelés / 72 | Bêtes à couvert / 27 | Travail |
|---|---|---:|---:|---:|---:|
| 1 | Silence | 0 | 71 | 10 | 0 |
| 1 | Refus | 0 | 71 | 10 | 0 |
| 1 | Coupe | 288 | 0 | 14 | 10 372 |
| 1 | Garde | 0 | 72 | 27 | 64 791 |
| 30 | Silence | 0 | 64 | 23 | 0 |
| 30 | Refus | 0 | 64 | 23 | 0 |
| 30 | Coupe | 288 | 0 | 21 | 260 932 |
| 30 | Garde | 0 | 72 | 27 | 1 943 991 |

À ×1, la coupe prend en moyenne 19,2 s à K1 et 8 min 03 s à K30.
La garde occupe presque toute la nuit, environ 2 min ou 1 h.
Une récolte mûre aurait donné 48 légumes par camp, contre 32 ici.
Le troupeau peut entrer seul, surtout à K30. Le toit n’annule pas la faim.
La comparaison porte sur la présence à couvert à 6 h, pas sur des vies
sauvées. Les actions changent l’activité et les tirages ultérieurs du
simulateur. Le front suivant n’est donc pas garanti identique entre branches.

## Rejeu

La scène `crates/sim/tests/fixtures/frost-v27.bin` précède la proposition,
sans extension de nuit. Pour la régénérer, donner à `FROST_FIXTURE` un chemin
absolu et exécuter `cargo test -p sim --lib frost::tests::first_order_and_resume`.
La recherche teste au plus les 24 destinations les plus proches par option
et par colon. Une destination accessible plus lointaine peut rester ignorée.

## Partie solo dans Chromium

Chargement de la scène en mémoire, sélection du colon et envoi par les boutons,
puis avance de 7 300 ticks via le Worker. Les compteurs de l’aube restent fixés
à 6 h même si les animaux sont ressortis au moment de la capture.

| Choix | Crépuscule | Matin |
|---|---|---|
| Coupe | [Champ](gelee/soir1.png) | [32 légumes](gelee/matin1.png) |
| Garde | [Abri](gelee/soir2.png) | [Trois cerfs à couvert à 6 h](gelee/matin2.png) |
