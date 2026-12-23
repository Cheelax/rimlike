# Combien de temps pour comprimer une plaie ?

## Forêt 2, K1, rations dès la fondation

Reprise de [la liste d’ordres de gestion](rations-choix.md) avec le feu
en (21,24). L’origine est le premier état blessé, tick 28 911. Tom (3)
affronte le pillard 55 en (46,38). Sans intervention, sa mort survient
1 290 ticks plus tard, soit 21,5 s à ×1 ou 2,15 s à ×10 en cadence nominale.
**Les occasions de choisir un secouriste durent chacune un seul tick**,
soit 17 ms ou 1,7 ms. Un clic humain après lecture de l’alerte ne suffit
donc pas à reproduire le sauvetage immédiat sur cette graine.

| Depuis le coup | Sang | Perte / 100 ticks | Délai fatal projeté | Secours observé ou proposé |
| ---: | ---: | ---: | ---: | --- |
| 0 | 1 000 | 21 | 4 790 | Hugo ou Louis, un ennemi à portée de chaque trajet |
| 1 | 1 000 | 21 | 4 789 | Louis réservé par le triage |
| 60 | 1 000 | 44 | 2 230 | Louis, marche 592 puis compression en 60 |
| 90 | 956 | 44 | 2 200 | Premier débit, au pas commençant à 29 000 |
| 120 | 956 | 64 | 1 470 | Louis, premier soin dans 592 |
| 180 | 956 | 86 | 1 110 | Quatrième plaie, premier soin dans 532 |
| 300 | 784 | 86 | 990 | Marche 352, compression dans 412, aucun ennemi à portée |
| 600 | 526 | 86 | 690 | Tom en (44,43), les 52 ticks de marche restants ne le rejoignent plus |
| 653 | 526 | 86 | 637 | Louis disponible, Tom en (42,42) |
| 654 | 526 | 86 | 636 | Plus de candidat |
| 890 | 268 | 86 | 400 | Tom à terre en (40,38) |
| 959 | 268 | 86 | 331 | Hugo disponible, 18 cases, aucun ennemi, 400 + 60 ticks |
| 960 | 268 | 86 | 330 | Hugo réservé par le triage, compression dans 460 |
| 1 200 | 10 | 86 | 90 | Marche 160, compression dans 220, neuf points de trajet |
| 1 290 | 0 | 86 | — | Mort à 30 201, aucune compression |

Le prochain débit a lieu au premier pas dont le tick de départ est
multiple de 100. On compte ce pas inclus puis autant d’intervalles
que nécessaire, avec le nombre de débits arrondi au supérieur.
À 30 200, il reste donc un pas. À égalité entre compression et perte,
l’ordre de passage des personnages dans le pas compte. La projection
suppose un débit constant. Une plaie peut se fermer seule, un nouveau
coup peut ouvrir une autre plaie ou tuer directement.

### Branches issues des mêmes snapshots

Sans autre commande, à +60, +120, +180, +300 et +600, Louis a déjà
la réservation. À +900 personne n’est disponible. À +1 200 Hugo est
déjà en route. Ces délais couvrent notamment une et deux secondes à
×1 et une et deux secondes à ×10. Aucun ordre supplémentaire possible
à ces instants. Le banc examine aussi les trois instants libres, comme
limites expérimentales en pause.

- À +0, Hugo (2) a 23 cases à parcourir, 404 ticks de marche puis
  60 de compression. Reprises à +404 et +467, interruption à +522.
  Hugo reprend en automatique et comprime à +711. Tom vit toujours à +1 800.
- À +0, Louis (1) a 33 cases, 651 + 60 ticks. Reprises à +651 et
  +756, rupture à +791. Tom meurt au même instant que sans ordre.
- À +653, Louis repart sur quatre cases sans ennemi à portée (104 + 60 ticks). Deux
  reprises puis interruption après 157 ticks. Tom meurt.
- À +959, Hugo ne peut plus rejoindre Tom avant la perte fatale au
  rythme actuel. L’ordre est interrompu à la mort du patient.

## Reproduire

```sh
cargo test --locked -p sim --lib aid_window -- --ignored --nocapture
```

Définir AID_DIR sur un dossier existant pour exporter les snapshots
avant intervention. Les lignes candidat donnent id, activité, mêlée,
manipulation, ennemis à portée, marche, compression, fin et nombre
de points incluant le départ. MAX indique un rendez-vous périmé.
Le danger compte les ennemis debout à portée géométrique du trajet
au moment de la lecture. Il ne prédit ni leurs déplacements ni les tirs.
Chaque branche repart du même snapshot, envoie au plus un ordre
si le patient est libre et observe les 1 800 pas suivants au maximum.
Le premier arrêt est le premier état vivant sans saignement.

## Trois raids déclenchés au premier pas

Cartes 64 × 64 à K1, sans ordre de gestion. Origine au premier saignement
d’un colon, comme dans [le suivi](suivi.md) mais sans exiger deux candidats.
Délais en ticks **après** la décision. Chaque cellule donne prévision
puis premier arrêt observé. La colonne automatique conserve la même
branche sans ordre. Les ordres partent sur la base de l’état courant.

| Biome, graine, tick initial | Réaction | Triage seul | Premier candidat | Second candidat |
| --- | ---: | --- | --- | --- |
| Forêt 2, 528 | 60 | mort à 713 | 2 · 98 → 98 | 3 · 103 → mort à 713 |
| Forêt 2, 528 | 120 | mort à 653 | 2 · 60 → 62 | 3 · 103 → mort à 553 |
| Forêt 2, 528 | 600 | mort à 173 | 2 · 98 → 98 | 3 · 98 → 98 |
| Forêt 3, 630 | 60 | arrêt à 496 | 1 · 86 → 517 | 2 · 102 → 529 |
| Forêt 3, 630 | 120 | arrêt à 436 | 1 · 71 → 513 | 2 · 82 → 507 par le 1 |
| Désert 30, 900 | 60 | arrêt à 1 147 | 3 · 112 → 112 | 2 · 429 → 491 |
| Désert 30, 900 | 300 | arrêt à 907 | 3 · 95 → 95 | 2 · 486 → 1 363 par le 3 |

Le temps annoncé mesure la marche et le geste si le patient reste
en place. Il ne prédit pas la durée réelle du combat. Dans la forêt 2
à +600, les deux secours tiennent encore dans les 173 ticks restants.
Dans la forêt 3, le triage fait parfois mieux que les deux ordres.
Un premier arrêt du sang n’exclut pas d’autres blessures. Ces raids
ne permettent pas d’estimer une probabilité de survie.

## Vérifications dans Chromium 159.0.8154.6

Windows GNU 1.88, rendu logiciel en 1 440 × 940. Pause automatique
désactivée dans le profil de test. Chargement en pause par le crochet
de développement, choix par les boutons de l’alerte et de la fiche.

- [À ×1, choisir Hugo](compression-choix.jpg) sur camp-0. Avancer de
  100 ticks, sauvegarder en local, avancer encore de 670 et reprendre.
  Même hash fb2cf2d260d7494b à 29 011. Reprendre le temps à ×1 et
  [observer les deux reprises et la rupture](compression-rupture.jpg).
- [À ×10, trop tard](compression-retard.jpg) sur camp-960. Il reste
  330 ticks contre 460, soit environ 0,2 s de retard. Relancer à ×10,
  constater la disparition de l’alerte et la lecture vide après le décès.
- À ×10 sur 2-60, envoyer Hugo en pause à 588 et reprendre. Première
  compression à +98, nouvelle compression à +121 et interruption à
  +123 pour danger. Le journal date les pas à leur début (685, 708,
  711). Le choix des candidats revient. En laissant tourner pendant le
  clic, le résultat varie. Un essai a donné une compression à +85
  après l’ordre et un autre n’a pas permis de confirmer l’ordre.
- [Coopération à deux](compression-duo.jpg). Salle locale K1, graine 2,
  carte 64 × 64, raid commandé après le démarrage. Les deux joueurs
  voient Tom saigner. Le premier envoie Louis au tick 714. Couper la
  connexion TCP du second, puis laisser le transport se reconnecter.
  Les deux journaux donnent la compression à +83. Lectures à 825 et
  828, retard nul et une reconnexion côté second joueur. Le test
  WebSocket relief compare les lectures au même tick après reconnexion
  sur un autre raid avec deux ordres concurrents.

L’alerte suit uniquement le délai fatal le plus court, puis l’id en
cas d’égalité. Les autres blessés restent accessibles par leur fiche.
Lecture toutes les 250 ms, puis toutes les 100 ms pendant les soins,
avec actualisation aux événements de secours et au chargement.
Les secondes sont calculées à vitesse nominale, y compris en pause.
Le rendu et le réseau peuvent retarder une lecture. Les 120 ticks
de validité de l’ordre représentent 0,2 s à ×10. Un changement
d’activité ou une réservation peut aussi invalider le choix.

576 tests Rust, Clippy, formatage, fuzz court de 36 000 commandes,
builds natif et WASM, contrôle TypeScript et tests ciblés de parité,
reconnexion et affichage. Aucun changement de commande, de snapshot
ou de règle de triage.
