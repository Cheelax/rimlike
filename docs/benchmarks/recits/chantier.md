# Premier chantier à deux · 22 décembre 2026

Marie tient le fil et Sarah pose la fin du mur. À réponse immédiate, la
finition du mur (19, 20) en forêt 1 prend 651 ticks contre 329 en solo.
Sarah reçoit 442 XP de construction et délaisse une livraison. Au même
instant, le témoin a aussi fini le mur suivant.

[Proposition](chantier-offre.jpg) · [Duo](chantier-duo.jpg) ·
[Carnet](chantier-carnet.jpg) · [Fiche de Sarah](chantier-fiche.jpg) · [Fiche de Marie](chantier-guide.jpg)

## Ce que décide le joueur

Pendant les deux premiers jours, la première réservation d’un chantier
approvisionné par un colon de niveau 3 ou plus peut ouvrir une proposition.
Le second doit avoir un niveau inférieur, une activité interruptible et
une case voisine accessible, distincte de celle du guide. Le moteur trie
par distance au chantier, coordonnées, niveau puis id. Le refus et le
silence ne suspendent pas la construction. Le choix reste possible tant
que le chantier et le duo sont disponibles. Il n’y a pas de seconde offre.

L’accord est un ordre ponctuel, y compris si le joueur avait désactivé
la construction automatique de l’apprenti. Celui-ci abandonne son
activité (le transport repose sa charge, la tâche peut être reprise par
un autre). Le bâtisseur garde seul le plan et ses matériaux. Il attend
l’arrivée, puis montre le geste pendant 180 × K ticks sans XP. Seul
l’apprenti réalise le travail restant, avec son niveau et son humeur.
L’XP suit les gestes ordinaires et ne se rajoute pas à l’achèvement.
Un ordre manuel, une annulation ou une urgence peut couper la leçon.
Les gestes déjà réalisés restent acquis, les souvenirs exigent la fin
du bâtiment par le duo. Annuler un plan restitue les apports selon
la règle commune.

## Mesure appariée

Windows GNU 1.88, cartes 48 × 48, graines 1 à 8 par ligne.
L’[exemple Rust](../../../crates/sim/examples/lesson.rs) part de
Sim::new_scaled. Dès le premier tick, coupe en forêt ou extraction au
désert dans le carré (4,4)–(43,43), plans de murs en bois ou pierre de
(19,20) à (29,20) sur cases admissibles. Seul le meilleur bâtisseur
construit automatiquement (dernier à égalité). Aucun stock ni niveau
ajouté. Recherche de l’offre pendant 3 000 × K ticks. Trois branches
du même état au tick de l’offre, sans autre ordre ensuite.

| Fondation | Offres | Fenêtre | Solo | Duo | Surcoût | XP |
|:--|--:|--:|--:|--:|--:|--:|
| Forêt K1 | 4/8 | 365 | 365 | 606 | 241 | 396 |
| Forêt K30 | 6/8 | 10445 | 10445 | 17298 | 6854 | 11834 |
| Désert K1 | 6/8 | 363 | 365 | 617 | 252 | 400 |
| Désert K30 | 8/8 | 10321 | 10321 | 16623 | 6302 | 11161 |

Moyennes conditionnelles en ticks, arrondies à l’unité. La fenêtre mesure
les ticks de silence avant clôture, le coût la différence de durée entre
accord et refus jusqu’à disparition du plan. L’XP mesure les gestes du
novice pendant la leçon. Détails par graine dans le [CSV](chantier.csv).
Les deux dernières colonnes comptent les plans encore ouverts à la fin
de la plus lente des deux branches. Une ligne vide après la graine
signifie qu’aucune offre n’a été observée dans l’horizon.

Les 24 offres sur 32 aboutissent après accord immédiat. Dans quatre
comparaisons (graine 1 à chaque fois), le duo a un mur de retard à
l’instant de sa finition. Les vingt autres ont autant de plans ouverts.
Cela ne mesure pas le bois ou la pierre que l’autre travail aurait
produit ensuite. À K1, la fenêtre minimale vaut 329 ticks, soit 5,48 s
à ×1 et 0,55 s à ×10. Un premier essai qui interdisait de laisser une
livraison fermait le choix en 69 ticks dans le désert 1. La dépose
ordinaire de la charge permet de conserver cette occasion.

Avec les [priorités par défaut](chantier-libre.csv), les mêmes 24 fondations
ouvrent une proposition et les 24 apprentissages aboutissent, avec des
duos ou des dates parfois différents. Le désert 4 à K30 termine avec
12 185 XP de pratique.
Un premier passage en désert 4 à K30 a montré deux équipes attendant
chacune la libération de son mur. L’apprenti restait en (19,20) et le
bâtisseur voisin en (20,20). La place d’apprentissage exclut désormais
les plans à construire depuis la case voisine. Le test Rust
`pupil_leaves_other_wall_plans_free` reproduit cette fondation.

## Vérifications dans Chromium

Chromium 143.0.7499.4 sous Windows, SwiftShader, 1 440 × 940.
Chargement en pause des snapshots de l’exemple avec LESSON_FIXTURES=1,
clics dans le client Vite puis pas pilotés par le Worker. La
[fixture forêt 1](../../../crates/sim/tests/fixtures/lesson-v34.bin)
correspond au tick 500. Accord puis refus sur chargements distincts
dans les quatre configurations, graine 1. Les captures montrent la
[forêt K1](chantier-duo.jpg), le [désert K1](chantier-desert.jpg),
la [forêt K30](chantier-foret30.jpg), le [désert K30](chantier-desert30.jpg),
le [refus](chantier-refus.jpg), le [silence](chantier-silence.jpg)
et [l’annulation du plan pendant la pratique](chantier-annulation.jpg).

[Essai en temps réel](chantier-vitesse.jpg) avec retour facultatif à ×1
activé. En forêt 1, même fondation rechargée au tick 450, départ à ×10,
première observation de la proposition à ×1 au tick 505. Accord observé
au tick 639 puis reprise à ×10. Sarah termine avec 292 XP au lieu de
442 en réponse immédiate. Marie avait déjà fait une partie du travail.
Les ticks observés dans le navigateur sont ceux des trames reçues.

## Reproduction et portée

- `cargo run --release -p sim --example lesson` imprime les mesures.
- Après construction WASM, `node docs/benchmarks/recits/chantier-libre.mjs`
  rejoue les priorités par défaut.
- Les tests Rust couvrent la reprise pendant les trois étapes, les
  réponses opposées au même tick, le bilan du bois, les deux XP,
  les ordres et les urgences. Le témoin désert v11 se relit à l’identique.
  Son rejeu silencieux ajoute la trace de l’occasion passée.
- Le test de parité compare les octets du vrai processus natif et du
  WASM après 1, 101, 301 et 701 ticks, avec restauration entre lots.
  Le test réseau utilise deux clients et un relais WebSocket local.
  Les deux acceptent, un client coupe pendant la démonstration puis
  retrouve le même hash et les mêmes souvenirs.
- Ces essais sur huit graines, un alignement de murs et une réponse
  immédiate ne mesurent ni la fréquence sur une partie longue, ni le
  temps de réaction humain, ni la survie à long terme. À K30 la durée
  de construction et l’XP cumulée augmentent ensemble. Le gain plus
  élevé reflète les règles existantes du métier.
