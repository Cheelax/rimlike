# Une portion pour Gabriel

Sélectionner un colon affamé et ouvrir **Besoins**. « Voir la pile » centre
la caméra. « Aller manger maintenant » lui fait quitter son activité
pour retirer sa part sur place. Aucune pause imposée. L’annulation libère
la réservation. Un repas autonome peut démarrer aussitôt.

| Choix | En route |
| --- | --- |
| ![Gabriel peut quitter son lit](portion-choix.png) | ![Légumes réservés au sol](portion-trajet.png) |
| **Repas confirmé** | **Retrait annulé** |
| ![La satiété remonte à 75 %](portion-repas.png) | ![Reprise autonome après annulation](portion-interruption.png) |

### Rejouer dans Chromium

Charger la sauvegarde du désert 25 selon le [parcours rapide](rapide.md).
La pause manuelle sert aux captures. Exécuter dans la console de développement
avec `d = window.__rimlike` après le chargement à 31 200.

```js
await d.rpc("hunt", 90, true)
await d.rpc("step", 4996)
d.selected = 1
d.actions.focusPawn(1)
```

Dans la fiche, cliquer sur « Voir la pile » puis « Aller manger maintenant ».
Avancer de 100 ticks avec `await d.rpc("step", 100)`. Empreinte
`83e6f52318c17a5a`. Avancer encore de 217 ticks pour le repas ou
annuler et avancer d’un tick. Après annulation, `ca971e1ca304bd91`,
Gabriel a encore faim. Il a repris un repas autonome. La confirmation
de consommation manque à juste titre.

## Un même point de départ, un seul ordre de différence

Rejouer avec `cargo test -j1 -p sim --test portion -- --nocapture`.
Chaque paire part des mêmes octets. On laisse tourner sans autre ordre.
Ticks achevés, K = 1. Le journal date le geste au début du tick, soit une
unité de moins. Le repas est repéré par la hausse de satiété.

| Scène | Décision | Sans ordre, réservation → arrivée → repas | Avec retrait, réservation → arrivée → repas | Gain |
| --- | ---: | --- | --- | ---: |
| Prairie 2, Louis | 107 357 | 107 402 → 107 542 → 107 543 | 107 358 → 107 460 → 107 462 | 81 |
| Désert 3, Tom | 21 600 | 22 056 → 22 267 → 22 268 | 21 601 → 21 601 → 21 602 | 666 |
| Désert 25, Gabriel | 36 196 | 36 960 → 37 327 → 37 328 | 36 197 → 36 511 → 36 513 | 815 |

- [Prairie](../../../crates/sim/tests/fixtures/butcher-2.bin). Confier la
  prise à Hugo, puis attendre la première offre après le [dépeçage](depecage.md).
  Louis quitte la recherche pour quatre baies à cinq pas. La viande
  produite n’est pas nécessairement celle qui nourrit le camp.
- [Désert 3](../../../crates/sim/tests/fixtures/portion-3.bin). Première
  offre du banc avec foyer et lieu, avant la chasse étudiée précédemment.
  Tom interrompt le chantier. Il est sur la case du légume.
  Une seule unité disponible ne garantit pas la satiété.
- [Désert 25](../../../crates/sim/tests/fixtures/relief-25.bin). Marquer le
  cerf 90 à 31 200 comme dans le témoin. Gabriel dort. Il peut se lever
  pour cinq légumes dès 36 196, empreinte `f6a5816dcb8ebe0a`. Il va en
  (30, 28), à quatre pas. Sans ordre il prendrait la pile suivante en
  (31, 28). Empreinte après repas avec retrait `2c4ccf2813f770fa`.

À 72 000, Gabriel a disparu dans les deux branches. Restent Emma,
Lucas et Tom sans ordre (`fe06540c56180672`), Emma, Lucas et Chloe
avec retrait (`585d20515e774403`). Le premier repas avancé ne l’a
donc pas sauvé à cet horizon.

Le retrait examine huit piles au plus, par proximité à vol d’oiseau,
puis qualité. Il ne garantit pas le chemin le plus rapide. Une réservation
automatique sur six légumes pouvait rendre les six indisponibles pour
un second colon alors que le premier en mange au plus cinq. Le retrait
autorise la séparation du surplus et conserve la fraîcheur. Une pile
réservée à une cuisine ou à un transport reste indisponible. Le commerce
et les caravanes peuvent encore débiter le stock. La disparition du lot
interrompt le retrait sans crédit. Aucun porteur, aucun secours à distance
pour un blessé à terre. Un seul retrait prioritaire par camp.

## Témoins et coût

Windows GNU 1.88 en release, un job, graines 1 à 12, 64 × 64, deux
stratégies avec et sans lieu, 120 000 ticks. Lancer `rimlike-sim disputes --lieu`
sur f973ba1 puis sur cette branche. Relancer avec `--portion` pour donner
à chaque lot de 600 ticks au plus un ordre de retrait, en commençant par
le plus affamé éligible. La suite des ordres dépend de chaque partie.
Définir RIMLIKE_EXPORT sur un dossier existant pour exporter les offres.
La scène de Tom correspond à 6-3-true-true-21600-1.bin.

| Biome | Témoin, camps / colons | Temps avant → après (ms) | Avec retrait, camps / colons | Temps (ms) | Ordres |
| --- | --- | ---: | --- | ---: | ---: |
| Prairie | 38 / 158 | 4 259 → 4 316 | 40 / 179 | 4 461 | 529 |
| Forêt | 44 / 192 | 5 776 → 5 990 | 44 / 191 | 5 783 | 493 |
| Désert | 40 / 166 | 5 089 → 5 431 | 40 / 160 | 5 494 | 376 |

Les 144 empreintes témoins sont inchangées. Somme des médianes de
trois rejeux du sim seul, 15,12 s puis 15,74 s (+4,0 %), 15,74 s avec
retraits. Les autres activités locales et l’ordre des passes limitent
la comparaison. Le choix du joueur et le rendu sont hors chronométrage.
124 camps et 530 colons contre 122 et 516. Le gain vient de la prairie.
Six colons de moins en désert. Les stratégies se recouvrent, les parties
ne sont pas indépendantes et la survie à long terme reste inconnue.

[Avant](portion-base.csv) · [Après](portion-temoin.csv) · [Retraits](portion-retraits.csv)

## Reprise

Le test relief.test.ts interrompt la seconde connexion pendant le retrait
de Gabriel après deux ordres concurrents. Deux clients WASM et le serveur
réel confirment un seul repas. native-process-parity.test.ts recharge la
mission en cours dans le processus Rust et compare aussi l’annulation.

Essai séparé avec deux onglets Chromium sur une salle locale, graine 25,
K = 1. Après rupture de la liaison invitée, deux joueurs de chaque côté.
Les snapshots reçus aux ticks 96 et 99 donnent tous deux
`f2c8f5f04fa61dc1` au tick 99 après trois pas sans commande du premier
snapshot dans le WASM. Cette seconde vérification porte sur une salle neuve.
