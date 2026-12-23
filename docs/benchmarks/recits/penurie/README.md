# La cache sous la dalle

Une fissure laisse voir un sachet de baies. Briser la dalle donne deux
baies au sol après deux secondes de travail. La tailler prend dix secondes
et donne les quinze pierres du minage ordinaire. Le trajet s’ajoute à ces
durées à ×1. Le bloc disparaît dans les deux cas. Aucun gain avant la fin,
aucun repas imposé, aucun prélèvement sur les piles.

[Offre](offre.jpg) · [Baies](baies.jpg) · [Journal](baies-journal.jpg) ·
[Pierre](pierre.jpg) · [Journal](pierre-journal.jpg)

Moins de six unités comestibles libres au sol, sur toute la carte,
permettent de chercher le rocher ordinaire le plus proche à seize cases
du témoin. Une pile réservée, portée ou encore sur pied ne compte pas.
Le seuil compte les unités indépendamment de leur valeur nutritive et
de leur accessibilité. Le chemin du **travailleur** est vérifié. Au plus
trois candidats à vingt cases, chemin de vingt-quatre pas au plus.
Un travail ordinaire interrompu peut perdre sa progression. Pas de
détournement d’un secours, déplacement manuel, repas ou sommeil.
Le choix reste ouvert 70 secondes. Sans réponse ou après refus, la dalle
reste disponible pour le jeu normal.

Le directeur conserve les priorités, suites, cinq exclusions et bonus ×5.
Le poids de base est celui d’une page de nourriture en pénurie (4).
Un second tirage sur la copie du générateur décide si la cache remplace
le tirage ordinaire. Sans remplacement, la page reste identique.
Le premier choix valable engage un seul colon. Le travail échoue après
20 secondes, en cas d’urgence, de fatigue, de perte du trajet ou du bloc,
de désignation concurrente ou de retour à six vivres libres. Un échec
n’annule pas le temps passé. Le repos ordinaire part de la conclusion.

## Campagnes appariées

Carte 48 × 48, joueur et calendrier de [Variété](../variete/README.md).
Graines 1 à 32 pendant huit jours à K1, 1 à 4 pendant trois jours à K30
par biome. Même choix alterné selon graine et numéro de page, toutes les
600 itérations. [Avant](avant.csv) et [après](apres.csv).

| Lot | Pages | Doublons | Cache | Faim % | Libres | Rangés | Satiété | Vivants / décès | ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Désert K1 avant | 519 | 13 | 0 | 19,38 | 9,75 | 29,83 | 737,14 | 130 / 7 | 3315 |
| Désert K1 après | 516 | 12 | 5 | 18,75 | 10,05 | 30,82 | 741,03 | 130 / 7 | 3279 |
| Forêt K1 | 510 | 13 | 0 | 2,03 | 246,84 | 389,38 | 825,07 | 135 / 3 | 2810 → 2827 |
| Désert K30 | 45 | 0 | 0 | 0 | 6,58 | 29,32 | 33,04 | 12 / 0 | 6017 → 5940 |
| Forêt K30 | 49 | 0 | 0 | 0 | 191,55 | 345,38 | 36,98 | 12 / 0 | 7041 → 6978 |

Doublons de tirage hors Milo, suites, dispute et Basile. Faim si au moins
un colon vivant sous 100 000 au relevé. Libres en unités, rangés en
dixièmes de jour pour une personne, moyennes des relevés toutes les
600 itérations. Satiété en millions de points réellement rendus par
nourish, plafonnement inclus, toutes sources réunies. Les ms cumulent
les temps muraux locaux avec instrumentation. Une passe par version
ne suffit pas à conclure sur de petits écarts de coût.

Aucune colonie perdue. En désert rapide la cadence passe de 2,03 à
2,02 pages/jour et la variété de 13,91 à 13,84. Stock final moyen de
47,72 à 52,28 dixièmes, pierre de 19,78 à 20,88. Cinq offres en
516 ouvertures, deux dépôts de baies, un de pierre, deux sans dépôt,
1 596 ticks mobilisés (26,6 s). Les 67 autres paires ont des hashes
identiques. En particulier, déserts 10, 19, 31 avec respectivement
117, 3, 38 relevés de faim sur 192 et 3, 1, 1 décès. Aucune règle
par graine. Les différences incluent toutes les conséquences de la
page remplacée. Le faible effectif ne démontre aucun effet protecteur.

## Rejeux

[Quatre choix](choix.csv) sur les cinq ouvertures gérées, réponse dès
l’ouverture puis 4 800 ticks sans autre ordre. Le code 2 refuse et
3 garde le silence. Le champ outcome vaut 1 pour les baies, 2 pour
la pierre, 0 sans dépôt.

| Décision | Dépôts | Ticks mobilisés | Ticks de faim | Satiété rendue | Vivants |
| --- | ---: | ---: | ---: | ---: | ---: |
| Baies | 5 | 2425 | 2129 | 6 777 790 | 20 |
| Pierre | 3 | 3962 | 3404 | 7 540 564 | 20 |
| Refus | 0 | 0 | 3218 | 7 366 781 | 20 |
| Silence | 0 | 0 | 3218 | 7 366 781 | 20 |

Seule la première graine a connu la faim dans ces rejeux. La satiété
globale ne permet pas d’attribuer chaque bouchée à une pile précise.

## Forêts sans aménagement

Le scénario géré laisse beaucoup de nourriture en forêt. Un second
lot K1, graines 1 à 32 dans chaque biome, ne donne qu’un ordre de
cueillette sur le carré (17,17) à (31,31), puis répond aux récits
toutes les 600 itérations. On s’arrête à la première cache ou à huit
jours. Une offre en désert et cinq en forêt. Dans les cinq forêts,
les rejeux immédiats donnent cinq dépôts de baies (1 248 ticks
mobilisés), quatre de pierre (3 591 ticks). Sur ces 24 000 ticks
cumulés, 8 184 avec faim pour le choix rapide contre 11 248 pour les
trois autres stratégies. Quatorze vivants dans chaque branche. La
seule offre désert donne les baies, la taille dépasse le délai.
Le lot sans aucun ordre préalable n’avait produit aucune ouverture
de cache en 64 essais. Ces scénarios complémentaires ne servent
pas de référence de performance.

## Reproduction sous Windows GNU 1.88

Depuis la racine, une commande à la fois, avec un dossier de sortie neuf.
La référence est 0fffda7 avec les compteurs isolés au commit 7f1d31f.
Exécuter le carnet à ce commit puis sur la branche, en conservant
chaque CSV séparément. Le temps et les temps intermédiaires varient.

```powershell
$env:CARGO_BUILD_JOBS = '1'
$env:PENURIE = '1'
$env:CARNET_DIR = 'target/caches'
New-Item -ItemType Directory -Force target/caches
cargo build --release -p sim-cli
target/release/rimlike-sim.exe carnet | Set-Content -Encoding ascii target/parties.csv
# Sur la branche uniquement
cargo build --release -p sim-cli --example penurie
$files = (Get-ChildItem target/caches/cache-*.bin).FullName
target/release/examples/penurie.exe @files | Set-Content -Encoding ascii target/choix.csv
node docs/benchmarks/recits/penurie/mesures.mjs
```

[Calcul](mesures.mjs) relit les CSV publiés. [Chromium](jeu.mjs) utilise
la sauvegarde cache-v48.bin, désert 5 au tick 59 822, exportée sous
cache-Desert-1-5-59821.bin. Avec Playwright 1.57 et Chromium installés,
compiler le WASM, démarrer Vite, puis lancer le script depuis la racine.
