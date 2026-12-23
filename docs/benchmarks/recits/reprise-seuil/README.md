# Reprendre le seuil

En forêt 6 à K30, le minage demande 10 800 ticks de base pour une
réponse attendue en 4 200 ticks. Sur la base 67e68f6, le mineur travaille
encore à la fermeture. Avec « Reporter le dallage », la pile apparaît
à 10 927, le stock devient disponible à 11 036, le joueur confirme à
11 040 et la dalle est posée à **11 689**. Il reste 12 des 15 pierres.

## Parcours à deux

1. Dans « Les pieds au sec », reporter le dallage. Le carnet reprend
   son rythme. Le [repère du seuil](report.jpg) reste disponible pendant
   cinq minutes à ×1. Replier seul laisse courir le délai initial.
2. Viser le rocher et cliquer avec Miner. Attendre le dépôt ou
   [stocker la pile](Stockage.jpg) hors culture. Les ordres et les zones
   ordinaires persistent même après abandon. Ni le sol, ni une pile, ni
   un colon ne sont réservés pendant le report.
3. Cliquer sur « Seuil » puis « Daller en pierre ». Le [constructeur](travail.jpg)
   marche et travaille 600 ticks, avec 1 200 ticks au total. Le
   [journal](journal.jpg) donne le résultat et la dépense. Trois pierres
   libres et accessibles sont débitées à la pose. Le contrôle porte sur
   les huit piles libres les plus proches. Une neuvième peut rester ignorée.
   Un refus explicite, une expiration ou une interruption clôt la tentative.
   Une urgence pendant l’attente empêche le départ. En cours de pose,
   elle interrompt le travail sans frais.

## Avant et après

Les [traces initiales](../pierre-seuil/trace.csv) ont été reproduites
sur 67e68f6. Temps en ticks depuis chaque ouverture, à 60 ticks/s.
Avant, stratégie « local » avec minage et stockage sur la pile si proposé.
Après, [rejeu](pose.csv) avec report au tick zéro même si la pierre est
disponible, puis décision tous les 60 ticks. Au plus un minage et stockage
uniquement hors champ. Le joueur choisit aussi la première option disponible
à gauche dans les autres récits. Le banc vérifie le sol final, le débit
au tick de pose et les zones de culture d’origine. Un tiret indique une
absence de pose. Toutes les poses coûtent trois pierres.

| Biome, graine et échelle | Pose avant | Stock libre après | Reprise | Pose après | Pierres restantes |
|---|---:|---:|---:|---:|---:|
| Désert 29 K1 | 691 | 0 | 60 | 775 | 61 |
| Forêt 1 K1 | 2716 | 1938 | 1980 | 2716 | 12 |
| Forêt 3 K1 | 866 | 1 | 60 | 866 | 22 |
| Forêt 13 K1 | 728 | 0 | 60 | 788 | 53 |
| Forêt 16 K1 | 1927 | 1201 | 1260 | 1927 | 12 |
| Forêt 24 K1 | 1388 | 601 | 660 | 1388 | 12 |
| Forêt 27 K1 | 2636 | 1957 | 1980 | 2636 | 12 |
| Forêt 29 K1 | 680 avec perte d’une culture | 11401 | 11460 | 12256 | 3 |
| Forêt 31 K1 | 1216 | 541 | 600 | 1216 | 12 |
| Forêt 6 K30 | — | 11036 | 11040 | 11689 | 12 |

En forêt 29, la visée sur culture repasse en sélection. Sans report,
la stratégie locale expire désormais à 4 200. Avec report, les 20 cases
de culture sont conservées et un autre récit reçoit une réponse pendant
l’attente. Le stock libre inclut les apports du reste de la partie.
Le joueur peut toujours modifier les zones avec les outils ordinaires.

Les [36 témoins K1](../seuil/choix.csv) restent identiques, y compris
les neuf poses immédiates de planches à deux bois. Dans les
[88 parties naturelles](../pierre-seuil/parties.csv) sur 48 × 48,
les pages et empreintes finales sont inchangées sans report. À K1,
graines 1 à 32 sur huit jours, 8 seuils sur 514 pages en forêt tempérée,
1 sur 516 au désert. À K30, graines 1 à 12 sur trois jours, 1 sur 141
en forêt, 0 sur 137 au désert. Aucun délai ni coût observé au désert
à K30. Une seule ouverture à cette échelle limite la généralisation.
Le délai fixe peut expirer avant un dépôt tardif.

## Reproduction sous Windows GNU 1.88

Depuis la racine, sans PENURIE ni TRACE_ACCESS. Dossier target/reprise
neuf. Attendre un code zéro avant chaque ligne. Les commandes de
[mesure.ps1](mesure.ps1) peuvent aussi être collées dans PowerShell.
Pour la référence, suivre le [banc précédent](../pierre-seuil/README.md)
sur 67e68f6. Dans pose.csv, −1 indique l’absence de minage et les valeurs
de pile et stock sont les premiers ticks observés. « autres » compte
les réponses acceptées et « cultures » les cases initiales.

~~~powershell
$env:CARGO_BUILD_JOBS='1'
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo build --release -p sim-cli --bin rimlike-sim --example seuil --example pierre --example reprise
target/release/rimlike-sim.exe fuzz --seed 1 --size 24 --ticks 40000 --runs 10 --commands-per-tick 6
./docs/benchmarks/recits/reprise-seuil/mesure.ps1
cargo build --release -p sim-host
corepack.cmd pnpm build:wasm
corepack.cmd pnpm --filter client build
corepack.cmd pnpm --filter @rimlike/protocol typecheck
corepack.cmd pnpm --filter server typecheck
corepack.cmd pnpm --filter @rimlike/protocol test
corepack.cmd pnpm --filter server test
corepack.cmd pnpm --filter client test
npm.cmd install --prefix target/ui playwright@1.57.0
apps/server/node_modules/.bin/tsx.cmd docs/benchmarks/recits/reprise-seuil/jeu.mjs
~~~

Le [script Chromium](jeu.mjs) part de pierre-v50.bin (forêt 24 K1),
avec deux contextes et Chromium installé. Les coupures pendant le
minage et la pose sont testées dans aid-lockstep.test.ts. Le test
native-process-parity.test.ts compare pages, empreintes et snapshots
aux étapes du parcours avec et sans report.
