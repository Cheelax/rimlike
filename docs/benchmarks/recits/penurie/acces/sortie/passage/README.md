# Qui ferme la dernière issue du désert 28 ?

**Leo (colon 3) termine lui-même l’établi en (16,21) à 94 401.**
Il commence à rechercher à 94 828, déjà isolé. Le premier seuil de faim
arrive 9 379 ticks après la fermeture. [Conséquences](../README.md).

![Leo construit depuis la poche, le plan est cerclé](alerte.jpg)

## De la fondation à la pose

[Trace du témoin](temoin.txt), 48 × 48, K1. Chaque tick désigne l’état
avant les commandes du tour. Une commande à 4 800 donne un plan à 4 801.
Les cinq couples élément/franchissable décrivent le centre (15,21), puis
ouest, est, nord, sud. Après # viennent numéro et type du plan, matériaux
livrés, réservation, travail commencé. Enfin id@x,y:activité dans le carré
13–17 × 19–23. On échantillonne chaque tick et on conserve les transitions.
Les lignes repas donnent tick, id, case et satiété après une hausse.

| Tick | Observation |
| --- | --- |
| 0 | Rochers au nord et au sud. Centre, est et ouest libres. |
| 4 801 → 13 694 | Plan de mur 46 à l’ouest. Leo livre 5 bois à 13 213, construit depuis (13,20). Seul l’ouest ferme. |
| 59 951 → 60 158 | Leo entre par (16,21), atteint (15,21) à 59 971 et ressort par l’est. |
| 93 601 → 93 999 | Plan d’établi 240 à l’est. Leo arrive de (17,21), occupe le plan à 93 988 et dépose 15 bois. Le plan se traverse. |
| 94 000 | Montage attribué. Depuis la case du plan, les voisins sont à distance de Chebyshev 1. Le tri distance, x, y de `path_adjacent_for` retient (15,21), premier poste accessible. L’alerte utilise cette destination effective. |
| 94 010 → 94 021 | Entrée côté ouest, puis premier progrès. |
| 94 401 | L’établi remplace le plan, quatre côtés bloqués. Aucune diagonale ne permet de couper un coin. |

## Trois branches, mêmes huit jours

Le script recalcule ses ordres tous les 600 ticks. Les trois branches
reproduisent octet pour octet le snapshot à 94 020.

| Intervention | Sortie du colon 3 | Première prise après 94 020 |
| --- | --- | --- |
| [Aucune](temoin.txt) | Aucune | Aucune à 115 200 |
| [Annuler à 94 020](annulation.txt) | (16,21) à 94 032 | 104 311 en (23,29), 100 % |
| [Miner (15,22) à 94 200](ouverture.txt) | Percement à 95 050, passage à 99 611 | 104 143 en (23,29), 100 % |

Une annulation sauve Leo mais le script repose l’établi à 94 801.
Le nouveau plan 246 déclenche une alerte pour le colon 2 à 95 173 et
l’enferme à 95 706. Mieux vaut déplacer l’établi ou ouvrir un second
accès avant de reconstruire. Le minage seul laisse 649 ticks d’isolement.

[Chromium](jeu.json), en solo depuis la même sauvegarde, sans les ordres
ultérieurs du script. [Fermeture](ferme.jpg) et [isolement](isole.jpg)
contre [sortie](libre.jpg) et [repas](repas.jpg). Le clic annule le plan.
À 103 780 Leo vise la pile 205, à 103 781 il passe de 299 à 1 000 ‰.
Sans clic il est encore sur place à 106 401, à 170 ‰. Le jeu est en pause
entre les pas du Worker. Les images montrent les états, pas un temps humain.

## Portée et contrôle

À chaque image du Worker, le sim teste séparément les montages actifs
qui occupent le passage (y compris les pointes évitées). Il retire
virtuellement la case et explore les voisins cardinaux. Les portes restent
franchissables pour le colon. Une diagonale valide a ses deux côtés libres,
donc ne relie jamais deux composantes cardinales distinctes. On mesure
la circulation physique hors confinement temporaire. Une poche signalée
est une zone séparée d’une autre au moins aussi grande, avec un colon vivant
ou le poste du constructeur. Les autres colons peuvent encore bouger.

Au-delà de 64 cases par départ, deux parcours tronqués pourraient se
rejoindre. L’examen reste incomplet, en conservant les petites poches
prouvées. Le bandeau suit le couple plan/colon, sans historique ni
notification répétée. Les fermetures simultanées, une grande zone, un
changement de poste ou une pose entre deux images peuvent échapper au
signal. Le clic utilise l’ordre existant par coordonnées. Un autre joueur
peut remplacer le plan avant réception. La simulation ne bloque rien.

[Audit](audit.txt) de 88 campagnes désert et forêt tempérée, graines 1–32
à K1 (8 jours), 1–12 à K30 (3 jours). À chaque fermeture observée, le banc
réétiquette sans limite toutes les composantes voisines et relève les colons
effectivement présents. Une alerte compte une fois par plan et colon. Sur
4 221 fermetures, deux vrais positifs, zéro faux positif et zéro omission.
Les deux incidents sont le désert 28 et la forêt 16 à K1, avec 401 et 341
ticks d’avance (6,68 et 5,68 s à ×1, avant latence, dix fois moins à ×10).
Deux cas ne suffisent pas à généraliser. L’annulation volontaire de la
branche séparée figure parmi les alertes sans fermeture.

Chaque bilan donne carte, appels, nanosecondes cumulées du diagnostic,
appels incomplets, fermetures, vrais positifs, omissions, alertes sans
correspondance et leurs premiers ticks. Les lignes vrai donnent plan,
colon, première alerte, pose et marge. Sur 38 476 800 appels, 757 844
incomplets et 0,253 µs par appel natif en moyenne, chronométrage inclus,
hors contrôle et rendu. [WASM sous Node](limite.json), dix séries de
1 000 appels après chauffe, 5,76 µs en moyenne à 94 020 et 0,071 µs à
94 401. L’annulation à 94 400 fonctionne encore, à 94 401 elle arrive
trop tard. Position relevée 500 ticks après chaque essai.

Le test Rust exhaustif compare les 256 entourages roche/sol d’une case
centrale aux chemins A* réels avant et après pose. Sur 2 048 positions
candidates, 264 positives, aucune divergence. Tests séparés pour portes
bois et pierre, pointes et couloir de 150 cases (indéterminé).

## Reproduire sous Windows GNU 1.88

Depuis la racine, dépendances installées, exécuter dans l’ordre.

```powershell
$env:CARGO_BUILD_JOBS='1'
cargo test -p sim --lib passage:: -- --nocapture
cargo build --release -p sim-cli
$d='docs/benchmarks/recits/penurie/acces/sortie/passage'
node "$d/mesure.mjs"
corepack pnpm build:wasm
node "$d/limite.mjs"
cargo build --release -p sim-host
corepack pnpm --filter client exec vitest run test/native-process-parity.test.ts test/relief.test.ts
npm.cmd install --prefix target/browser playwright@1.57.0
target/browser/node_modules/.bin/playwright.cmd install chromium
corepack pnpm --filter client dev --port 5278 --strictPort
```

Dans un autre terminal depuis la racine, lancer
`node docs/benchmarks/recits/penurie/acces/sortie/passage/jeu.mjs`,
puis arrêter Vite. Les temps dépendent de la machine.
