# Que peut atteindre ce colon ?

[Rejeu des 19 relevés et nouveau repère](sortie/README.md). Le fonctionnement décrit ci-dessous est celui de la PR 93.

Dans Besoins, ouvrir les parts disponibles. Chaque ligne centre la carte sur
la pile. La limite du trajet pointe vers un obstacle voisin de la zone
accessible, proche de la première pile examinée. Si c’est un rocher, le
joueur peut en demander le minage. Ce repère ne garantit ni le passage
après un seul percement ni la disponibilité d’un mineur. Le retrait essaie
toujours huit piles au plus. Un autre trajet possible est signalé séparément.

## Campagnes sans intervention supplémentaire

[Joueur et calendrier](../README.md), carte 48 × 48, graines 1 à 32 sur
huit jours à K1 et 1 à 12 sur trois jours à K30 dans chaque biome.
[Avant](avant.csv) et [après](apres.csv) utilisent le même exécutable
instrumenté sans puis avec consultation toutes les 600 itérations pour
chaque colon vivant sous 30 %. Les 88 hashes finaux concordent aussi
avec le binaire d’origine 20190c85. Aucun ordre supplémentaire.

| Lot | Blocages / consultations | Faim | Prises | Urgentes | Délai moyen / max (ticks) | ms avant → après |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Désert K1 | 19 / 4476 | 18,75 % | 1119 | 208 | 6375 / 22952 | 3353 → 3420 |
| Forêt K1 | 0 / 1417 | 2,03 % | 1120 | 12 | 6631 / 20713 | 2868 → 2869 |
| Désert K30 | 0 / 3557 | 2,74 % | 152 | 6 | 108457 / 166212 | 18631 → 18749 |
| Forêt K30 | 0 / 4792 | 5,68 % | 142 | 3 | 344453 / 592333 | 20833 → 20983 |

Faim si au moins un colon vivant sous 10 % au relevé. Une prise est une
hausse nette de satiété par colon et par tick, toutes sources, dès la
deuxième observation. Délai entre passage sous 10 % et première hausse,
hors urgences sans prise avant décès ou fin. Faim, prises, gains et délais
identiques par paire. Les consultations sont désactivées avant, leurs
colonnes à zéro n’indiquent donc pas une absence de blocage.

Blocage si au moins six unités libres au sol mais aucune part partageable
accessible. Les 19 observations concernent toutes la graine 28 du désert K1,
pas nécessairement des incidents distincts. Aucun relevé avec six unités
libres et une valeur accessible strictement entre zéro et un repas (900 000).
Six légumes atteignent tout juste ce seuil, six repas valent six fois plus.
La colonne reserved compte les relevés sans part disponible avec une
retenue quelconque, même pour le colon lui-même. Elle peut recouper les
blocages. Pas de conclusion sur les incidents entre relevés.

79,55 ms dans les relevés d’accès, filtrage inclus, pour 14 242 consultations.
Une passe locale, autres processus actifs, hors rendu et RPC. Cette mesure
ne garantit pas la latence du navigateur. Aucun changement de priorité,
de consommation, de cache narrative ou de calendrier.

## Scène préparée dans Chromium

Anna commence à 20 % avec six légumes derrière une paroi. Le seul ordre
est un clic de minage. [Obstacle](rocher.jpg), [chantier](minage.jpg),
[passage au tick 560](passage.jpg), [réservation au tick 561](reservation.jpg),
[repas au tick 637](repas.jpg). Il reste un légume et la jauge atteint
90,6 %. [Données](jeu.json). Les quinze pierres proviennent du minage
ordinaire. La scène ne mesure pas la fréquence naturelle.

## Reproduire sous Windows GNU 1.88

Depuis la racine, sans PENURIE, une commande à la fois. Les CSV publiés
ne conservent que les colonnes utilisées pour la comparaison.

```powershell
$env:CARGO_BUILD_JOBS='1'
cargo build --release -p sim-cli
Remove-Item Env:ACCES -ErrorAction SilentlyContinue
target/release/rimlike-sim.exe carnet | Set-Content -Encoding ascii target/avant.csv
$env:ACCES='1'
target/release/rimlike-sim.exe carnet | Set-Content -Encoding ascii target/apres.csv
node docs/benchmarks/recits/penurie/acces/mesures.mjs
corepack pnpm build:wasm
corepack pnpm --filter client dev --port 5278
```

[Calcul](mesures.mjs) sur les CSV publiés. Dans un second terminal,
avec Playwright 1.57 et Chromium installés, lancer
`node docs/benchmarks/recits/penurie/acces/jeu.mjs` depuis la racine.
Le test Rust access_after_mining recrée la scène access-v48.bin avec
FOOD_FIXTURE défini sur le chemin d’export voulu.
