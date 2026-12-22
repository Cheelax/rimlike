# Passer la piste · 22 décembre 2026

**Les sept trajets existent.** Tous dépassent 1 080 ticks aller-retour
pendant une promenade ou une crise, sans excéder 32 cases par sens.
Aucun premier chercheur ne mange dans les neuf cas. Deux seconds
témoins seulement mangent à temps, à K1. Avec le relais, deux retours
à vide, aucun minerai désertique. Le goulot reste alimentaire.

## Relecture des neuf offres de 39fac5e2

[Scénario de référence](indice.md) et [six séries](relais-piste.csv).
Le tick relatif 0 correspond à 16 080 × K + 1. Les durées de marche
sont recalculées depuis la position du témoin à l’état affichant la
fin, après le pas du sim. Elles excluent la fouille. C = camp, H = horizon.
Les personnes sont désignées par leur numéro dans le jeu.

| K, graine, site | Fin à + | Chercheur, marche initiale → finale | Autre témoin |
|---|---:|---|---|
| 1, 3 C | 1 680 | 1 se promène de (40,15) vers (43,22), 1 069 → 1 094 | 2 se promène puis entre en crise à +1 323 |
| 1, 5 C | 3 600 | 1 récolte en (27,23) puis flâne, 624 → 384, faim | 2 sort de crise pour manger à +3 429 |
| 1, 6 C | 3 600 | 1 en crise dès +911, 1 062 → 404, faim | 2 en crise dès +1 070, aucun repas |
| 1, 6 H | 510 | 2 flâne puis entre en crise à +495, 1 062 → 1 100 | 1 sort de crise puis dort à +483 |
| 1, 8 H | 2 820 | 2 flâne vers (20,15), 460 → 1 103 | 3 finit sa promenade à +2 818 en (37,40) |
| 1, 10 C | 1 350 | 2 flâne vers (23,10), 1 040 → 1 097 | 1 sort de crise puis dort à +1 166 |
| 1, 11 H | 630 | 1 flâne vers (13,40), 1 048 → 1 168 | 2 flâne, tente la récolte, crise puis mange à +2 408 |
| 30, 4 H | 3 870 | 1 flâne puis entre en crise à +3 630, 1 048 → 1 150 | 2 flâne vers (29,21), 1 994 ticks |
| 30, 5 H | 3 840 | 2 flâne vers (36,25), 988 → 1 132 | 1 déjà en crise, dérive vers (43,38) |

Les promenades sont des Move non manuels de idle_wander. Break déplace
aussi le colon. Les traces distinguent ces deux activités d’Eat et de
Farm. Dans les deux cas de consommation, la pile de légumes en (27,23)
perd cinq unités et le témoin 2 passe de 0 à 750 000. Test WASM dans
storySpeed.test.ts. Les 171 ticks disponibles après le repas du camp 5
ne laissent que 2,85 s à ×1, 0,285 s à ×10. À l’horizon 11, 1 192 ticks
avant échéance, avec une reprise du semis à +3 039 sans relais.

## Mesure appariée

Windows GNU 1.88.0, un job, sans apport. Rejouer
`cargo test -p sim --release --lib stars::managed::managed -- --ignored --nocapture`.
Les lignes csv donnent les bilans, trace les changements de tâche, phase
et satiété des deux témoins. BEFORE est 39fac5e2 instrumenté, AFTER le
même script avec la correction. Les 70 branches de base reproduisent
les colonnes de [la série publiée](indice-apres.csv). Site 0 indique
l’absence d’invitation. Les colonnes meals comptent les remontées de
satiété des deux témoins, dans l’ordre de la veille, pour les offres de
10 h au bilan, y compris après clôture. fires compte les feux de camp
construits au bilan.

Le suffixe food correspond à SUPPLY=1. En plus des cultures et récoltes,
à la fondation, couper le bois du carré 17–30, construire un feu en
(21,24) pour la cuisine automatique. Tous les 1 800 × K ticks dès zéro,
marquer tous les animaux sauvages vivants à chasser. Ordres identiques
entre versions. La présence d’un ordre ne garantit ni prise ni cuisson.
Les ordres changent l’activité et les tirages entre régimes. On compare
les versions au sein du même régime et on garde les fondations sans veille.

RELAY ajoute RELAY=1. Après accord à +180 comme dans AFTER, tester la
disponibilité toutes les six unités de simulation, tenter une seule
fois 120 ticks après la première disponibilité. attempt indique ce
tick relatif et final_id le chercheur final. Deux relais effectifs,
camp 5 à +3 551 (631 ticks de sortie, −28 000 de repos collectif) et
horizon 11 à +2 531 (914 ticks, −16 000). Les trois tentatives en forêt
ne changent aucun bilan. Le délai continue pendant les détours et une
piste indisponible ne réserve personne.

| Régime et milieu | Branches | Offres | Retours avant → après → relais | Minerais avant → après | Vivres avant → après | Attente cumulée avant → après → relais |
|---|---:|---:|---|---|---|---|
| Désert K1 | 16 | 7 | 0 → 0 → 2 | 0 → 0 | 7 → 7 | 12 923 → 23 933 → 22 817 |
| Désert K30 | 18 | 2 | 0 → 0 → 0 | 0 → 0 | 0 → 0 | 7 348 → 107 638 → 107 638 |
| Forêt K1 | 18 | 13 | 10 → 13 → 13 | 5 → 6 | 2 566 → 2 544 | 8 928 → 10 636 → 10 636 |
| Forêt K30 | 18 | 11 | 8 → 9 → 9 | 4 → 4 | 1 886 → 1 886 | 203 358 → 256 032 → 256 032 |
| food désert K1 | 14 | 4 | 0 → 0 → 0 | 0 → 0 | 0 → 0 | 5 126 → 13 676 → 13 676 |
| food désert K30 | 16 | 7 | 0 → 0 → 0 | 0 → 0 | 0 → 0 | 134 153 → 376 733 → 376 733 |
| food forêt K1 | 20 | 14 | 12 → 13 → 13 | 8 → 8 | 2 098 → 2 090 | 9 399 → 14 134 → 14 134 |
| food forêt K30 | 18 | 12 | 9 → 9 → 9 | 5 → 5 | 1 706 → 1 706 | 189 011 → 285 131 → 285 131 |

Tous les colons sont vivants au bilan (210 et 204 par régime).
Stocks en piles hors charges, tous aliments confondus. Aucun écart
de stock supplémentaire avec relais. Sans ordre supplémentaire,
la forêt gagne quatre sorties pour 4 124 ticks de travail potentiellement
différé. Avec chasse et cuisine, une de plus pour 539 ticks. Dans le
désert food, quatre feux de camp au bilan K30, aucun à K1 et aucun
repas des témoins des onze offres dans la fenêtre. La survie ultérieure
et l’autosuffisance ne sont pas mesurées.

## Parcours Chromium et contrôles

Chromium 159.0.8154.6 sous Windows, SwiftShader, 1 440 × 940.
Chargement solo de snapshots produits par les mêmes ordres WASM.
Les récoltes ne sont plus renouvelées une fois le snapshot chargé.
Le retour facultatif à ×1 est désactivé pour ces captures, testé
séparément avec et sans ralentissement dans storySpeed.test.ts.

- Désert 11, horizon, [restauration en attente au tick 18 400 et trajet à ×1](relais-pending1-trajet.jpg).
  Cadrage puis lecture 2,4 s, relais et [retour à vide](relais-pending1.jpg).
- Même scène dès 16 080 à ×10, lecture 1,35 s après cadrage de
  l’offre. Un premier essai à deux clics de relais [manque le créneau
  pendant le semis](relais-go10-trajet.jpg). Le cadrage du relais est
  désormais facultatif. Sur une partie neuve, disponibilité constatée
  à 18 528, lecture de 610 ms puis clic à 19 027, délai de rendu inclus.
  [Pause automatique de Milo pendant le retour](relais-go10-pause.jpg),
  reprise manuelle et [retour à vide](relais-go10.jpg).
- Sur des parties distinctes, lecture de 3,1 s à ×1, [refus](relais-non1.jpg)
  et [annulation après accord](relais-stop1.jpg). À ×10, [silence](relais-silence10.jpg),
  désert 6 [attente](relais-sec-attente.jpg) et [faim à échéance](relais-sec10.jpg),
  [ancienne sauvegarde v36 avec minerai](relais-old10.jpg).

Le test Rust oppose annulation puis relais et deux relais puis annulation
au même tick. Le test native-process-parity compare les snapshots
octet par octet lors du relais et du retour. Dans aid-lockstep, deux
clients WASM sur un vrai serveur WebSocket local reprennent la partie
en attente après coupure du second et demandent tous deux le relais.
Même chercheur, hash, notes et trame finale. Ces tests sont distincts
des parties solo. Les anciens checkpoints restent lisibles, la connexion
v38 est refusée. 569 tests Rust, Clippy, format, fuzz 3 × 12 000 ticks,
710 tests client, 76 protocole, 288 serveur et build client passent.
