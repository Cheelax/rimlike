# Finir du côté libre

Sur le désert 28, le poste (16,20) préserve l’accès aux repas des deux
colons et livre le même établi 40 ticks plus tard. Il n’optimise pas la
recherche. Leo isolé peut travailler longtemps sans marcher, mais sa
satiété tombe à zéro.

## Quatre suites du même état

[Scène d’origine](../README.md), 48 × 48, K1. À 94 020 les quatre
snapshots sont égaux octet par octet à bench-v48.bin. La gestion continue
à recalculer les ordres tous les 600 ticks jusqu’à 115 200. Les dates
sont des ticks avant les ordres du tour. Les repas sont les premières
hausses de satiété après le départ de la comparaison.

| Intervention | Pose | Repas n°2 | Repas Leo | Premier progrès de recherche | Cumul à 115 199 |
|---|---:|---:|---:|---:|---:|
| [Témoin](temoin.txt) | 94 401 | 101 930 | aucun | 94 829 | 311 594 |
| [Annuler à 94 020](annulation.txt) | 95 706 | aucun | 104 311 | 96 030 | 187 276 |
| [Miner à 94 200](minage.txt) | 94 401 | 101 012 | 104 143 | 94 829 | 217 402 |
| [Changer à 94 141](poste.txt) | 94 441 | 100 967 | 104 143 | 95 441 | 241 018 |

La recherche est mesurée en centièmes, par somme des progressions des
technologies. Le premier gain sur l’établi (16,21) est effectué par Leo
depuis la poche pour le témoin et le minage, par le n°2 enfermé sur la
reconstruction 246 après annulation, et par le n°171 depuis (16,22) après changement.
En activité recherche, déplacements inclus, les colons 2 et 3 passent
respectivement 0 et 13 281 ticks, 10 108 et 302, 4 005 et 5 939,
puis 552 et 3 477. Les traces donnent aussi les autres tâches.

Sur le plan 240, les 12 705 centièmes de travail, les 15 bois et la
réservation de Leo restent inchangés de 94 141 à 94 181. Le trajet
(15,21) → (16,21) → (16,20) utilise la marche ordinaire. Le montage
occupe 421 ticks au lieu de 381. Le n°2 n’a pas à reconstruire.
Au dernier relevé, satiété du n°2 à 98 912 sur un million malgré
l’accès aux vivres. L’absence de poche ne garantit pas un repas immédiat.

Les lignes accès suivent les changements de disponibilité d’au moins
une part partageable et accessible au sol, sondée tous les 100 ticks,
au départ et à 115 199. Une coupure plus courte peut échapper au sondage.
Après minage, la coupure de Leo dure 649 ticks. La vérification
indépendante à chaque fermeture ne constate aucun enfermement dans
la branche du poste. Les lignes travail donnent id, ticks en marche
puis durées par code de tâche, les codes ≥ 31 regroupés au dernier indice.
Suivi donne tick, empreinte, recherche et, si présent, le travail,
la livraison et la réservation du plan initial.

## Contrôles et limites

[Forêt 16](foret.txt) contre [poste](foret-poste.txt), mêmes empreintes
à 10 420 et 10 541. Le n°1 rejoint (18,19) en 33 ticks via (18,18).
Le plan 43 conserve ses cinq bois et ses 10 450 centièmes de travail.
Le témoin isole ce colon à 10 754, le détour évite la fermeture sur lui.
[88 témoins sans ordre](cartes.txt), même grille que l’audit précédent.

Le diagnostic du bandeau garde sa limite de 64 cases. Pour le choix,
l’examen va jusqu’à 256 par départ. Le moteur cherche un voisin cardinal
du côté principal, par distance puis x et y. Une égalité, deux grandes
zones non départagées, un autre colon dans une poche ou un trajet
introuvable dans le budget de recherche peuvent empêcher la proposition.
Le trajet évite le feu, les pièges et respecte le confinement. La case
et le prochain pas sont vérifiés en marche, les zones et la présence
des autres colons au dernier coup. Si la situation change, le travail
ordonné peut être abandonné. Le montage ordinaire reste possible.
Aucune garantie sur les fermetures simultanées ou futures.

## Jeu sans pause

![Trajet vert et plan orange](x1-1800-alerte.jpg)

[Chronologie Chromium](jeu.json), en solo depuis la même sauvegarde,
sans les commandes suivantes du script. Le délai démarre quand Playwright
voit le bouton. Les états viennent des trames visibles avant et après le
clic souris, sans pas forcés. Les mesures incluent les appels de contrôle.
Il s’agit de réactions simulées, avec un seul essai par délai.

| Vitesse | Délai mesuré | Dernière trame avant tentative | Résultat |
|---|---:|---:|---|
| ×1 | 1 924 ms | 94 151 | [Leo est dehors à 94 470](x1-1800-fin.jpg) |
| ×10 | 1 521 ms | 95 124 | [Alerte](x10-1500-alerte.jpg) disparue avant le clic, [Leo enfermé](x10-1500-fin.jpg) |
| ×10 | 364 ms | 94 394 | Clic sur bouton encore visible, [trop tard](x10-350-fin.jpg) |

À ×10 les 381 ticks de marge au chargement correspondent à 635 ms,
affichage compris. L’interface ne ralentit pas la partie. Le clic seul
ne prouve pas la réception avant fermeture. La proposition est recalculée
après chaque réponse du Worker avec 250 ms d’intervalle. La commande
elle-même la revalide à réception.

[Coût WASM](limite.json) hors rendu et transport, sous Node, dix séries
de mille lectures après chauffe. 50,74 µs par proposition à 94 020,
52,46 µs à 94 400, 0,09 µs après pose. Un ordre appliqué à 94 400
réussit encore, à 94 401 il est sans effet. L’audit des 88 témoins
compare tous les bilans à la référence hors durée. Les deux seuls
enfermements observés restent le désert 28 et la forêt 16.

## Reproduction sous Windows GNU 1.88

Depuis la racine, dépendances du projet installées, exécuter dans l’ordre.

~~~powershell
$env:CARGO_BUILD_JOBS='1'
$d='docs/benchmarks/recits/penurie/acces/sortie/passage/poste'
cargo test -p sim --lib passage::
cargo build --release -p sim-cli -p sim-host
node "$d/mesure.mjs"
corepack pnpm build:wasm
node "$d/limite.mjs"
corepack pnpm --filter client exec vitest run test/native-process-parity.test.ts test/relief.test.ts test/command-wire.test.ts
npm.cmd install --prefix target/browser playwright@1.57.0
target/browser/node_modules/.bin/playwright.cmd install chromium
corepack pnpm --filter client dev --port 5278 --strictPort
~~~

Dans un second terminal à la racine, lancer
`node docs/benchmarks/recits/penurie/acces/sortie/passage/poste/jeu.mjs`
puis arrêter Vite. Les délais et résultats des clics dépendent de la machine.
