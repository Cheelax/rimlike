# Où prendre les trois pierres du seuil ?

Sur les neuf ouvertures naturelles de [la PR 100](../seuil/README.md),
le dallage réussit deux fois sans préparation, quatre avec un ordre
de minage, cinq en ajoutant au besoin une place voisine, neuf en
autorisant le stockage sur la pile. Ce dernier parcours remplace une
case de culture en forêt 29. Le joueur peut conserver sa parcelle et
choisir les planches. Aucun gain de vitesse supplémentaire sur le bois.
La pierre évite d’alimenter un incendie.

## Comment jouer

Dans « Les pieds au sec », le cercle jaune indique le seuil. Le repère
turquoise indique la source. « Viser » centre la carte et sélectionne
l’outil. Cliquer sur la case confirme l’ordre ordinaire. Le minage reste
soumis aux priorités, au trajet et au travail du colon. Attendre le dépôt
ou tracer un stockage sur une pile libre, puis choisir « Daller en pierre ».
La case de stockage reste en place. Une commande de zone reste applicable
si la pile a disparu entre-temps. Elle ne crée aucune pierre. Les ordres
de préparation restent indépendants du récit même après refus ou expiration.

Le conseil lit les transports, les réservations et jusqu’à quatre piles
libres hors stockage par distance au seuil, avec chemin depuis celui-ci.
À défaut, recherche dans un rayon de 22 cases, les deux derniers rochers
utiles étant à 20 et 21. Les ordres existants passent en tête. Au plus
quatre rochers ordinaires et trois colons habilités sont essayés. Un chemin
possible ne garantit ni disponibilité immédiate ni fin dans les temps.
Le conseil cesse en cas d’urgence. L’offre, le constructeur, la marche,
le débit atomique et les interruptions restent ceux de la version 50.

[Viser le rocher](Miner.jpg) · [Stocker](Stockage.jpg) · [Pose](travail.jpg)
· [Carnet de Lou](journal-0.jpg) · [Carnet de Camille](journal-1.jpg)

## Rejeux appariés

[Trace des 40 branches](trace.csv). Même sauvegarde par ligne du tableau.
Le joueur de mesure réexamine le choix à partir du tick relatif zéro, tous
les 60 ticks. Il commande le dallage dès qu’il est proposé. Les quatre
branches sont cumulatives sauf la dernière, qui remplace l’extension par
une zone sur la pile. Une seule désignation de minage au maximum.
L’extension vise la première case voisine vide, libre de zone et passable
par ordre x puis y. Les colonnes de travail donnent les identifiants des
colons, zéro en l’absence de tâche. Les quantités sont exclusives entre
libre en réserve, réservé, libre au sol et porté. « vides » compte les
cases de stockage passables sans objet. Chaque variation est consignée.

| Biome et graine K1 | Source (x,y) | Début mine → pile | Libre en réserve | Choix → pose | Reste |
|---|---|---:|---:|---:|---:|
| Désert 29 | 64 en réserve | — | 0 | 0 → 691 | 61 |
| Forêt 13 | 56 en réserve | — | 0 | 0 → 728 | 53 |
| Forêt 1 | 30,1 | 1 → 1213 | 1938 | 1980 → 2716 | 12 |
| Forêt 3 | 25 au sol (34,30) | — | 1 | 60 → 866 | 22 |
| Forêt 16 | 20,26 | 668 → 1165 | 1201 | 1260 → 1927 | 12 |
| Forêt 24 | 21,27 | 1 → 600 | 601 | 660 → 1388 | 12 |
| Forêt 27 | 17,9 | 339 → 1319 | 1957 | 1980 → 2636 | 12 |
| Forêt 29 | 21 au sol (25,13) | — | 1 | 60 → 680 | 18 |
| Forêt 31 | 21,26 | 85 → 527 | 541 | 600 → 1216 | 12 |

Les sept pénuries commencent sans pierre réservée ou portée. En forêt
1 et 27, les 15 pierres extraites sont réservées immédiatement et prises
à 1240 et 1356. Ailleurs, le transport seul ne suffit pas.

- Forêt 16 perd sa dernière place à 790. Aucune voisine libre admissible
  au moment de l’extension. Le témoin sans ordre ferme à 3990.
- Forêt 24 démarre à capacité pleine. Avec extension, réservation à 601,
  prise à 628, pose à 1401. Sans place, les 15 restent au sol.
- Forêts 29 et 31, la nouvelle place est occupée à 851 et 1229 sans
  transport de pierre. En forêt 3, réservation à 534, place occupée à
  552 et pile relâchée à 751. Ces trois offres expirent à 4200.

Les [36 témoins d’origine](../seuil/choix.csv) sont reproduits à l’identique.
Les neuf planchers coûtent deux bois, de 195 à 486 ticks avec trajet.
Chaque dalle coûte trois pierres, 600 ticks de travail plus marche. Le
banc vérifie le débit au tick de pose. Une lecture complète de l’offre
initiale prend 1 à 15 µs en moyenne sur 1 000 lectures natives en release
par cas, mesure locale arrondie vers le bas, hors rendu et transfert.

## Fréquence

[88 parties](parties.csv), cartes 48 × 48, mêmes politiques et graines
que le banc initial, élargies à douze graines par biome à K30.

| Biome | K | Graines | Jours | Pages | Seuils |
|---|---:|---:|---:|---:|---:|
| Désert | 1 | 1–32 | 8 | 516 | 1 |
| Forêt tempérée | 1 | 1–32 | 8 | 514 | 8 |
| Désert | 30 | 1–12 | 3 | 137 | 0 |
| Forêt tempérée | 30 | 1–12 | 3 | 141 | 1 |

Soit 9/1030 à K1 et 1/278 à K30. En forêt 6 à K30 le mineur commence
dès le premier tick sur (11,16). À 4200 il travaille encore, sans pile,
pose ni paiement. Le travail de base vaut 10 800 ticks avant modulation.
Le carnet signale le délai. Un seul cas ne permet pas de généraliser.

## Reproduire sous Windows GNU 1.88

Exécuter à la racine dans un dossier d’export neuf. Attendre le code
zéro à chaque étape. Ne pas définir PENURIE ni TRACE_ACCESS.

```powershell
$env:CARGO_BUILD_JOBS='1'
$env:CARNET_DIR='target/reserve'
New-Item -ItemType Directory target/reserve
cargo build --release -p sim-cli --bin rimlike-sim --example pierre --example seuil
target/release/rimlike-sim.exe carnet | Set-Content -Encoding ascii target/parties.csv
$nine=(Get-ChildItem target/reserve/reserve-*-1-*).FullName
target/release/examples/seuil.exe @nine | Set-Content -Encoding ascii target/choix.csv
$files=(Get-ChildItem target/reserve/reserve-*.bin).FullName
target/release/examples/pierre.exe @files | Set-Content -Encoding ascii target/trace.csv
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
target/release/rimlike-sim.exe fuzz --seed 1 --size 24 --ticks 40000 --runs 10 --commands-per-tick 6
cargo build --release -p sim-host
corepack.cmd pnpm build:wasm
corepack.cmd pnpm --filter client build
corepack.cmd pnpm --filter @rimlike/protocol test
corepack.cmd pnpm --filter server test
corepack.cmd pnpm --filter client test
npm.cmd install --prefix target/ui playwright@1.57.0
apps/server/node_modules/.bin/tsx.cmd docs/benchmarks/recits/pierre-seuil/jeu.mjs
```

Le [script Chromium](jeu.mjs) utilise deux contextes et le fichier
pierre-v50.bin issu de reserve-TemperateForest-1-24-46200.bin.
Les coupures en cours de minage et de pose sont couvertes dans
aid-lockstep.test.ts. Le test native-process-parity.test.ts compare
l’état WASM à celui du processus natif après chaque étape.
