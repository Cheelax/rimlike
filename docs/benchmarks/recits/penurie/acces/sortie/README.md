# Désert 28 · sortir de la case de recherche

Les [19 relevés](temoin.txt) décrivent **un seul incident**. Le colon 3
en (15, 21) a un mur à l’ouest, l’établi à l’est et des rochers au nord
et au sud. La diagonale ne permet pas de franchir ces coins. Il dort sur
place de 104 931 à 108 297 puis reste isolé, même sans travail. La faim
passe sous 30 % à 103 780, sous 10 % à 108 386 et à zéro à 109 836.
Aucune hausse jusqu’à 115 200, soit 11 420 ticks depuis le premier seuil.
On ne date pas la construction de la pièce avec ces relevés.

À 103 800, les 259 unités libres sont inaccessibles. Les 28 viandes de
la pile 245 réservée par le colon 1 ne sont pas partageables. Même les
dix repas libres de la pile 205 ne donnent aucun trajet. La recherche
limitée du retrait ne suffit pas à démontrer cet isolement. On vérifie
toutes les piles et la composante connexe du colon.

## Même état, un clic de plus

| Mesure sur huit jours | Sans ordre | Minage en (15, 22) à 103 800 |
| --- | ---: | ---: |
| Relevés bloqués | 19 | 2 |
| Relevés avec un colon sous 10 % sur 192 | 35 | 24 |
| Hausses de satiété du camp | 34 | 35 |
| Première prise du colon 3 après le clic | aucune | +1 528 ticks |
| Pierre en stock à la fin | 0 | 15 |

Le [chantier](minage.txt) occupe le colon 2 à partir de 103 801.
Le travail de base coûte 360 ticks à K1, soit 6 s à ×1. Le passage
s’ouvre à +922 avec trajet et vitesse de travail. Le repère annonçait
une liaison vers les légumes 144. Le colon finit sa recherche, réserve
un repas de la pile 205 à 104 919, atteint (23, 29) puis mange à 105 328.
La pile passe de 11 à 10, la jauge atteint 100 %. Le trajet proposé
ne réserve rien et ne décide pas du repas.

[Branches par départ](branches.csv) · Chaque ligne repart du même
préfixe de campagne jusqu’au tour indiqué. Les ordres du joueur du banc
sont recalculés toutes les 600 itérations dans chaque branche. La trace
du tour de départ est comparée au témoin. Les colonnes ouverture et prise
sont des ticks absolus, délai est relatif au départ. La pierre est le
stock final, pas la production brute. Les lignes ne sont pas indépendantes.

La PR 93 indique (15, 22) sauf à 109 200 où elle pointe sur l’établi
(16, 21) et n’offre aucun minage. La sortie nord (15, 20) donne alors
un repas après 1 165 ticks. À 110 400, 111 000 et 111 600, le confinement
rend la projection incertaine. L’ancien ordre permet de mettre le chantier
en attente et conduit à une prise à 113 424. Le nouveau panneau demande
de réexaminer après l’alerte et ne propose pas de clic pendant celle-ci.
Le minage manuel ordinaire reste disponible. Les lignes sans ordre
reproduisent le témoin. Les prises à 150 000 sont partielles.
Au dernier départ, la pile 279 est réservée à 115 097, hors délai pour
manger avant la fin. La [prolongation séparée de 600 ticks](suite.txt) confirme la prise à 115 606, soit +1 006 ticks et 90 % de satiété.

## Contrôles et reproduction

[Sortie](sortie.jpg) · [Chantier](chantier.jpg) · [Retrait](retrait.jpg) ·
[Repas](repas.jpg) · [Mesures Chromium](jeu.json). Le navigateur et les
tests réseau restaurent la scène à 103 800 puis jouent le minage seul,
sans les ordres suivants du banc. Le délai du navigateur est en ticks
simulés, hors rendu et attente humaine.

Les traces donnent tour, satiété, id, case, activité, faim, urgence,
zéro, accès à au moins une part, premier travailleur du chantier suivi,
travail du colon, plan et piles. Par pile, lire id, genre, x, y, quantité,
nutrition, titulaire (4294967295 si libre), part partageable, accès.
Relevés toutes les 600 itérations et aux transitions d’activité, de case,
de seuil, de travailleur, d’accès ou de prise. Les mutations intermédiaires
de stock seules ne déclenchent pas une ligne.

Depuis la racine sous Windows GNU 1.88, sans PENURIE, exécuter dans l’ordre.

```powershell
$env:CARGO_BUILD_JOBS='1'
cargo build --release -p sim-cli
node docs/benchmarks/recits/penurie/acces/sortie/branches.mjs
$env:ACCES='1'
$env:TRACE_ACCESS='Desert-1-28'
$env:ACCESS_PAWN='3'
$env:ACCESS_TICK='103800'
target/release/rimlike-sim.exe carnet
# target/access.bin est la scène desert-access-v48.bin avant les ordres.
corepack pnpm build:wasm
corepack pnpm --filter client dev --port 5278
```

Dans un autre terminal avec Playwright 1.57 et Chromium installés,
lancer `node docs/benchmarks/recits/penurie/acces/sortie/jeu.mjs`.
Les tests de parité du processus natif et de relève vérifient le double
ordre, la restauration pendant les travaux et le résultat à deux clients.
