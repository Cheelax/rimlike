# Les pieds au sec

Le sol nu devant une porte reste exposé lors des précipitations. Au retour
du temps clair après pluie, neige ou orage, le moteur relève la case
extérieure libre la plus proche du premier colon vivant, à seize cases au
plus. Il faut un stockage et une porte sur un côté. Les cultures, les
chantiers, les réservations et les sols déjà aménagés sont exclus.
Il s’agit d’exposition réelle, sans simulation supplémentaire de boue,
de destruction ou de perte de récolte.

Pendant un jour, par temps clair, le directeur peut tirer cette case
avec poids 4, bonus de nouveauté ×5 et exclusion des cinq dernières
pages. Le tirage supplémentaire sur la copie du générateur laisse
intacts les autres tirages en cas d’échec. La crise récente, les suites,
Milo et le marchand conservent leur priorité. L’ouverture consomme
l’occasion. Il faut au moins une solution finançable et un constructeur
disponible parmi les trois candidats proches, à vingt cases et vingt-quatre
pas au plus. Une tâche ordinaire interrompue peut perdre son avancement.

Le premier choix valide des deux joueurs engage un seul colon. Le trajet
précède 3 s de planches ou 10 s de pierre à ×1. Limite de 20 s après
accord. Les piles libres en stockage sont comptées sans réservation ni
transport, comme pour le marchand. Retrait de 2 bois ou 3 pierres et pose
au même tick, après vérification sur place. Un chantier concurrent, une
urgence, la fatigue ou le manque de matériau interrompent sans débit.
Refus et silence (70 s) laissent la case intacte.

Le chemin coûte désormais 90. Le bois peut brûler. Le dallage ne
fournit aucun combustible, les objets déposés dessus peuvent toujours
prendre feu. L’inspection du sol le rappelle après fermeture du carnet.

## Campagne naturelle

Joueur de la commande carnet, 48 × 48, sans météo forcée ni injection de
scène. Choix alterné toutes les 600 itérations selon graine et numéro de
page, avec repli si le bouton est indisponible. Le premier essai ciblait
une réserve extérieure, sans ouverture en 72 parties. Le joueur tend à
enfermer sa réserve. Le seuil donne les résultats suivants.

| Biome | K | Graines | Jours | Pages | Seuils |
| --- | ---: | --- | ---: | ---: | ---: |
| Désert | 1 | 1–32 | 8 | 516 | 1 |
| Forêt tempérée | 1 | 1–32 | 8 | 514 | 8 |
| Désert | 30 | 1–4 | 3 | 45 | 0 |
| Forêt tempérée | 30 | 1–4 | 3 | 49 | 0 |

[Campagnes](parties.csv). Neuf ouvertures sur 1 124 pages. Le petit
échantillon à K30 ne permet pas d’estimer une fréquence en monde partagé.

## Rejeux préparés

[Les 36 embranchements](choix.csv) partent des neuf ouvertures naturelles
et répondent aussitôt. Pas d’autre ordre pendant le rejeu. Choix 0 bois,
1 pierre, 2 refus, 3 silence. Les stocks initiaux incluent les réservations.
Les deux colonnes de débit mesurent la différence de stockage au tick de
résolution. La tentative d’allumage est ajoutée après mesure, sans modifier
la campagne. Les neuf planchers ont pris feu. Seuls le désert 29 et la
forêt 13 avaient assez de pierre. Leurs dallages ont résisté. Le trajet
inclus, 195 à 486 ticks pour les planches et 691 à 728 pour la pierre.
Les sept tentatives sans pierre et les dix-huit refus ou silences n’ont
rien dépensé. Une urgence peut clore le choix avant les 4 200 ticks.

## Reproduction sous Windows GNU 1.88

À la racine, attendre le succès de chaque commande. Utiliser un dossier
d’export neuf. Les durées de calcul varient.

```powershell
$env:CARGO_BUILD_JOBS='1'
$env:PENURIE='1'
$env:CARNET_DIR='target/reserve'
New-Item -ItemType Directory -Force target/reserve
cargo build --release -p sim-cli
target/release/rimlike-sim.exe carnet | Set-Content -Encoding ascii target/reserve.csv
cargo build --release -p sim-cli --example seuil
$files=(Get-ChildItem target/reserve/reserve-*.bin).FullName
target/release/examples/seuil.exe @files | Set-Content -Encoding ascii target/choix.csv
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
target/release/rimlike-sim.exe fuzz --seed 1 --size 24 --ticks 40000 --runs 10 --commands-per-tick 6
cargo build --release -p sim-host
corepack.cmd pnpm build:wasm
npm.cmd install --prefix target/ui playwright@1.57.0
apps/server/node_modules/.bin/tsx.cmd docs/benchmarks/recits/seuil/jeu.mjs
```

Le [script Chromium](jeu.mjs) suppose Chromium Playwright installé.
La sauvegarde seuil-v50.bin vient de reserve-Desert-1-29-102146.bin
(tick 102 147 après le pas). Deux contextes indépendants rejoignent
la même salle locale. Le premier choisit le bois, le second choisit la
pierre dans une nouvelle salle. La coupure réseau pendant les travaux
est testée séparément dans aid-lockstep.test.ts. La parité du processus
natif et de WASM est vérifiée dans native-process-parity.test.ts.

[Offre](offre.jpg) · [Planches](bois-travail.jpg) · [Journal 1](bois-0.jpg)
· [Journal 2](bois-1.jpg) · [Dallage](pierre-travail.jpg)
· [Journal 1](pierre-0.jpg) · [Journal 2](pierre-1.jpg)
