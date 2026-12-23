# Le temps de changer de poste

Avec le retour facultatif à ×1, les deux constructeurs finissent du côté libre dans **16 essais sur 16**. Sans aide, ils finissent du côté libre dans **4 essais sur 16**. À 1,5 s sans aide, le bouton a déjà disparu dans les huit essais. Les deux séries utilisent les mêmes cartes. Ces décomptes décrivent les essais, sans valeur statistique.

![Changement de poste proposé dans le désert](desert-charge-aide-1500-0-alerte.jpg)

## Clics souris dans Chromium

Le temps zéro est le premier `requestAnimationFrame` qui trouve le bouton « Finir depuis ». La colonne « visible » donne le tick du HUD à cet instant. La colonne « essai » comprend l’attente et le contrôle de la cible. Le clic est l’événement DOM effectivement reçu. La réception est horodatée à l’entrée du Worker avec la même origine temporelle après conversion. Le tick de réception est celui du moteur juste avant la mise en file. Les délais sont en ms. Un tiret signifie qu’aucun événement correspondant n’a été observé.

| Carte | Départ | Aide | Délai visé | Visible | Essai | Clic | Réception | Tick reçu | Case à la pose |
|---|---|---|---:|---:|---:|---:|---:|---:|---|
| Forêt | chargé | non | 350 | 10583 | 363 | — | — | — | 17,18 |
| Forêt | chargé | non | 1500 | 10583 | 1556 | — | — | — | 17,18 |
| Forêt | chargé | oui | 350 | 10435 | 364 | 380 | 381 | 10458 | 18,19 |
| Forêt | chargé | oui | 1500 | 10435 | 1546 | 1588 | 1589 | 10531 | 18,19 |
| Forêt | avant | non | 350 | 10482 | 363 | 365 | 366 | 10703 | 18,19 |
| Forêt | avant | non | 1500 | 10434 | 1548 | — | — | — | 17,18 |
| Forêt | avant | oui | 350 | 10418 | 354 | 356 | 357 | 10441 | 18,19 |
| Forêt | avant | oui | 1500 | 10419 | 1546 | 1588 | 1589 | 10514 | 18,19 |
| Désert | chargé | non | 350 | 94192 | 380 | — | — | — | 15,21 |
| Désert | chargé | non | 1500 | 94202 | 1514 | — | — | — | 15,21 |
| Désert | chargé | oui | 350 | 94036 | 373 | 390 | 391 | 94060 | 16,20 |
| Désert | chargé | oui | 1500 | 94035 | 1521 | 1569 | 1570 | 94130 | 16,20 |
| Désert | avant | non | 350 | 94092 | 375 | 394 | 395 | 94332 | 16,20 |
| Désert | avant | non | 1500 | 94101 | 1503 | — | — | — | 15,21 |
| Désert | avant | oui | 350 | 94009 | 373 | 391 | 393 | 94033 | 16,20 |
| Désert | avant | oui | 1500 | 94009 | 1528 | 1576 | 1578 | 94104 | 16,20 |

[Trames et chronologie souris](jeu.json) · [Contre-épreuve avec clic DOM programmé](dom.json). Une seule répétition par combinaison et par méthode. Les délais incluent le coût du rendu et varient avec la machine. Le centrage de la caméra est utilisé pour les captures à 1,5 s et pour les essais DOM. L’instant d’affichage est une approximation logicielle, avant présentation physique.

La première trame sans le plan donne la case à la pose. Sans ordre du joueur, Leo reste en (15,21) dans le désert et le n°1 en (17,18) dans la forêt. En forêt, le colon peut sortir plus tard. Le dernier relevé seul aurait masqué la fermeture. Avec détour, les postes sont (16,20) et (18,19). La partie tourne à ×10, revient à ×1 si l’aide est active, puis le script clique sur « Reprendre ×10 » après la réponse. Aucune pause ni avance forcée durant la mesure.

- Désert 28 · [sans aide](desert-charge-libre-1500-0-fin.jpg) · [avec aide](desert-charge-aide-1500-0-fin.jpg)
- Forêt 16 · [alerte](foret-charge-aide-1500-0-alerte.jpg) · [sans aide](foret-charge-libre-1500-0-fin.jpg) · [avec aide](foret-charge-aide-1500-0-fin.jpg)

## Ce que le clic prouve

En solo, le plan présent à réception permet seulement d’annoncer un ordre reçu. Le moteur le traite au prochain pas et peut le refuser. Si le plan a déjà disparu, l’ordre ne peut plus agir. En coopération, le relais garde la main et le message reste « Ordre non confirmé ». Aucun ralentissement partagé.

Dans la série DOM, sans délai artificiel, le clic demandé à 350 ms après chargement du désert survient à 435 ms. Le bouton existe encore alors que la dernière trame visible indique 94 423. À 437 ms le Worker constate au tick 94 461 que le plan a disparu. Le retour « Trop tard » arrive à 494 ms.

Essai supplémentaire hors décompte, avec 750 ms de délai artificiel avant envoi au Worker. Clic souris à 125 ms sur la trame 94 260, réception à 900 ms au tick 94 740. Le plan avait disparu dès la trame 94 404. [Échec affiché](desert-charge-libre-80-750-retard.jpg). La frontière sans latence est vérifiée dans `siteOrder.test.ts` à 94 400 puis 94 401, pour le déplacement et l’annulation.

## Reproduire sur Windows

Les fichiers [désert](desert.bin) et [forêt](foret.bin) proviennent du [banc précédent](../README.md), cartes 48 × 48, K1. Ils correspondent à `s.snapshot()` dans `campaign::passage::trace` aux ticks 93 900 de Desert-1-28 et 10 300 de TemperateForest-1-16. Les parties chargées en cours de signal sont préparées hors navigateur 120 ticks plus tard. Le désert est identique octet par octet à bench-v48.bin et la forêt retrouve l’empreinte 1792469917724575379. Le script de gestion ne reprend pas après le chargement. Les premiers signaux aidés surviennent à 94 000 et 10 413, ou dès la première trame chargée à 94 020 et 10 420.

Depuis la racine, avec Rust GNU 1.88 et la cible WASM installée, exécuter chaque commande après la précédente.

~~~powershell
$env:CARGO_BUILD_JOBS='1'
corepack pnpm install --frozen-lockfile
corepack pnpm build:wasm
npm.cmd install --prefix target/browser playwright@1.57.0
target/browser/node_modules/.bin/playwright.cmd install chromium
$d='docs/benchmarks/recits/penurie/acces/sortie/passage/poste/rythme'
node "$d/jeu.mjs"
node "$d/jeu.mjs" --dom
corepack pnpm build:native
corepack pnpm --filter client test
corepack pnpm --filter client build
~~~

Le script lance et ferme Vite sur 127.0.0.1:5289. La série souris vérifie aussi la reprise à ×10 en pause après passage du désert à la forêt, la sélection de ×2 puis ×3 et le chargement d’une nouvelle alerte. Les tests de cadence couvrent le changement de colon et de plan à case identique. Le test Worker contrôle les clics périmés entre deux restaurations. Le test « établi » de `relief.test.ts` fait jouer deux clients WASM via WebSocket, coupe la seconde connexion et compare les empreintes après reconnexion.
