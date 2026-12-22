# Le premier repas manqué sous le toit — 22 décembre 2026

En toundra K30, graine 1, le premier rangement possible avance le repas
de **149 700 ticks**, soit 41 min 35 s à ×1. Le lapin finit aussi par manger
sans cette intervention. Dans les deux forêts de graine 1, c’est le retour
du pâturage qui met fin à l’alerte, sans rangement.

## Depuis la fondation

`cargo test --release -p sim-cli --bin rimlike-sim missed_campaign -- --ignored --nocapture`

Même fondation que [le relevé de fourrage](fourrage.md), en paisible
sur 48 × 48, départ au jour 34, graines 1 et 2. Températures de base
et amplitudes en dixièmes de degré, 120 et 150 en forêt tempérée,
−50 et 180 en toundra. Le joueur de campagne replanifie tous les
600 ticks. Il construit, cultive et apprivoise avec les moyens de la
carte. Aucun ajout de bête, de pièce ni de nourriture. Les 86 jours
de chaque colonie se suivent sans saut ni remise à zéro, jusqu’à
la fin du deuxième hiver. Le jour dure 14 400 ticks à K1 et 432 000 à K30.

Pour chaque hiver (jours 45 à 59 inclus), on relève à 18 h la présence
d’au moins une bête vivante, puis celle d’au moins une bête vivante
à couvert. Chaque paire donne les deux comptes sur 15 soirs. La détection
fonctionne jour et nuit, même en automne, à chaque essai alimentaire.
La colonne de droite donne le premier échec sous toit, une fois par
colonie. Les essais suivants de la même bête ou du reste du troupeau
ne créent aucune fiche supplémentaire.

| K | Biome | Graine | Hiver 1, bétail / couvert | Hiver 2, bétail / couvert | Première fiche |
|---|---|---:|---:|---:|---|
| 1 | Forêt | 1 | 15 / 15 | 15 / 15 | Hiver 2, jour 48 |
| 1 | Forêt | 2 | 15 / 15 | 15 / 15 | Aucune |
| 1 | Toundra | 1 | 0 / 0 | 0 / 0 | Aucune |
| 1 | Toundra | 2 | 0 / 0 | 0 / 0 | Aucune |
| 30 | Forêt | 1 | 15 / 15 | 15 / 15 | Hiver 2, jour 48 |
| 30 | Forêt | 2 | 14 / 14 | 15 / 15 | Aucune |
| 30 | Toundra | 1 | 4 / 1 | 0 / 0 | Hiver 1, jour 45 |
| 30 | Toundra | 2 | 0 / 0 | 0 / 0 | Automne 1, jour 42 |

Quatre colonies sur huit ont rencontré un premier échec en 688 jours.
Trois des seize hivers ont vu apparaître une fiche, la quatrième a paru
en automne. Sur 240 soirs d’hiver, 123 avec bétail dont 120 à couvert.
Ces sondages éclairent l’exposition, sans dénombrer les tentatives.
Après une première fiche, la colonie ne peut plus en ouvrir une autre.
La campagne a duré 545 secondes en release sur Windows GNU.

## Comparaison à partir du même échec naturel

La trajectoire principale continue sans ordre supplémentaire. Deux copies
jouent au plus un jour après le premier échec, avec le même planificateur.
La seconde essaie en plus de ranger une seule pile au premier moment
possible, dès le tick suivant puis tous les 300 ticks, si aucun stock
libre n’est disponible. Elle utilise la même case que la fiche. Une
branche sans pile éligible ne mesure aucun effet d’intervention.
Les délais vont de la tentative ratée au repas de la bête suivie.

| K, biome, graine | Tick de l’échec | Sans rangement | Avec recherche de pile | Ordre ajouté |
|---|---:|---|---|---|
| 1, forêt, 1 | 1 066 800 | Pâturage à +600 | Pâturage à +600 | Aucun |
| 30, forêt, 1 | 32 204 100 | Pâturage à +282 300 | Pâturage à +282 300 | Aucun |
| 30, toundra, 1 | 4 810 200 | Stock à +405 300 | Stock à +255 600 | Stockage d’une case |
| 30, toundra, 2 | 3 510 600 | Toujours à jeun | Toujours à jeun | Aucun |

Dans ces quatre cas, le gel bloque le pâturage, aucune ration n’est
utilisable et aucune baie ni légume libre n’est disponible à terre
au premier échec. La forêt K1 compte une unité réservée. La pile utile
en toundra apparaît plus tard. En toundra de graine 2, le lapin disparaît
avant la fin du premier hiver sans repas enregistré. La cause de la perte
reste inconnue.

Le rangement ne mobilise aucun porteur. Il laisse une case permanente
qui peut attirer des transports et débloque la pile pour tous les
consommateurs. Le repas automatique peut coûter de une à cinq unités.
La fiche n’attribue jamais le repas au clic, une autre pile peut avoir
été consommée. Les trajets ultérieurs, les pertes de récolte et le coût
d’opportunité pour les colons ne sont pas chiffrés. L’échantillon ne
permet pas d’estimer un effet sur la survie. L’absence de troupeau aux
relevés de toundra K1 limite particulièrement la comparaison.

## Essais préparés

`cargo test -p sim --lib missed`

- Dans chacun des quatre couples biome et échelle, un cerf affamé
  sous toit dans la scène froide préparée dispose de trois baies libres
  hors stock. Après 300 ticks, quatre repas sur quatre avec rangement,
  zéro sur quatre sans rangement. Les trois baies sont consommées dans
  chaque branche traitée et intactes dans le témoin. Une seule baie
  réservée ne déclenche aucune offre de stockage. Sa libération permet
  un repas au contrôle suivant. La même tentative dehors ne crée rien.
- Depuis `feed-v29.bin`, sauvegarde relue à l’octet près, retirer la zone
  de la pile (24, 30) au tick 6 482. Le cerf 8 rate son repas au tick
  8 100. Deux ordres de stockage simultanés donnent le même instantané
  qu’un seul. Cinq baies consommées au tick 8 400. Le témoin sans ordre
  attend encore à +600. Les tests de parité échangent la sauvegarde
  entre le processus natif et le WASM. Deux clients WebSocket rangent
  la même pile et le second se reconnecte avec le même hash.

## Partie dans Chromium

En solo, chargement de la même garde v29 et retrait de la zone via le
Worker. En pause, avance de 1 620 ticks. Clic sur le cerf, puis sur la
pile et sur « Stocker sur place ». Un tick plus tard, la fiche montre
le stock disponible. Après repli et avance de 300 ticks, elle se rouvre
avec le repas pris et son délai. Le délai de 300 ticks entre deux essais
vaut cinq secondes à ×1 aux deux échelles. Au second passage, réouverture
manuelle après repli, puis fermeture du bilan et avance de 900 ticks
sans nouvelle fiche.

[Échec et localisation](gelee/manque.png) · [Stock disponible](gelee/reserve.png) · [Repas du cerf](gelee/mange.png)
