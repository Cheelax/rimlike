# Premier panier · 22 décembre 2026

Le premier plant récolté donne ses six légumes habituels. Son récoltant
invite un autre colon vivant. Le choix reste ouvert une demi-journée de
jeu, sans pause ni réservation. Le compteur concerne les légumes libres
sur la carte, y compris au sol. Le partage exige deux unités dans une
même pile et deux colons disponibles. Le bouton de refus et le silence
laissent les urgences, la cuisine et les repas individuels suivre leur cours.

| Avant le choix | Rendez-vous |
| --- | --- |
| ![Coût et réserve](panier-choix.jpg) | ![Autour du panier](panier-ensemble.jpg) |
| ![Carnet après consommation](panier-partage.jpg) | ![Refus](panier-garder.jpg) |

[Sans réponse après le délai](panier-silence.jpg)

## Comparaison depuis la fondation

`cargo test --release -p sim-cli --bin rimlike-sim basket_campaign -- --ignored --nocapture`

Carte 48 × 48, climat du biome, paisible, graines 1 à 4, joueur de
campagne qui replanifie tous les 600 ticks pendant six jours au plus.
Aucune provision ni récolte injectée. Première tentative de partage
possible sur la grille de 60 ticks du script. À cet instant, trois
branches partent du même état et avancent sans nouveaux ordres de travail
jusqu’au résultat du partage. Dates et durées en ticks, 60 par seconde à ×1.
Journée de 14 400 ticks à K1 et de 432 000 à K30.

| K | Biome | Graine | Récolte | Choix | Libres | Délai après choix | Légumes au sol après partage / refus / silence |
|--:|:--|--:|--:|--:|--:|--:|:--|
|1|Forêt|1|19772|19921|6|296|4 / 12 / 12|
|1|Forêt|2|22608|22621|6|288|4 / 12 / 12|
|1|Forêt|3|23371|23401|6|614|4 / 19 / 19|
|1|Forêt|4|19190|19201|6|85, interrompu|6 / 6 / 6|
|1|Désert|1|22166|—|—|—|—|
|1|Désert|2|21962|—|—|—|—|
|1|Désert|3|25589|—|—|—|—|
|1|Désert|4|24679|—|—|—|—|
|30|Forêt|1|655224|655561|6|384|4 / 6 / 6|
|30|Forêt|2|545375|545401|6|221|4 / 6 / 6|
|30|Forêt|3|596211|596221|6|195|4 / 6 / 6|
|30|Forêt|4|656777|657481|6|517|4 / 6 / 6|
|30|Désert|1|657483|677521|2|736|0 / 2 / 2|
|30|Désert|2|497066|525841|2|806|0 / 2 / 2|
|30|Désert|3|500893|—|—|—|—|
|30|Désert|4|566267|584881|3|398|1 / 3 / 3|

Les 16 colonies atteignent la récolte. Dans 11 cas le script peut accepter,
10 aboutissent. Les quatre récoltants du désert à K1 ont la satiété à
zéro à la récolte. Aucun créneau observé avant expiration sur ces quatre
graines. Dans le désert à K30, deux partages épuisent la pile restante.
Le coût direct reste deux légumes, un par personne. Le temps de travail
déplacé compte aussi. En forêt K1 graine 3, il reste quinze légumes de
moins au sol que dans le témoin. Les piles au sol incluent les réservations,
excluent les charges en cours de transport et ne mesurent pas la nutrition
totale. À la décision, leur total coïncide ici avec les quantités libres.
Quatre graines par configuration ne suffisent pas à estimer la fréquence
chez les joueurs ni la survie à long terme. Une fenêtre plus courte
qu’une seconde peut échapper au script.

## Reproduction et limites

Le test de campagne accepte `BASKET_DIR` pour écrire les états au
moment du choix. La forêt K30 graine 1 au tick 655561 est conservée dans
`crates/sim/tests/fixtures/basket-v31.bin`. Les captures Chromium 159
partent de ce fichier chargé par `window.__rimlike.loadSnapshot` dans
une partie solo de développement. Pause manuelle pour comparer les mêmes
instants, clic sur « Voir le lieu », puis clic sur le choix et avance du
Worker par `rpc("step", n)`. À +280 ticks, Louis et Marie sont au
rendez-vous près de la parcelle. À +430, le carnet et les deux fiches
gardent le souvenir du partage et quatre légumes sont libres. Le refus
en laisse six au même instant. Sans réponse, à +216000 ticks, l’offre
a disparu. [Essai en direct](panier-direct.jpg) à ×1, sans avance manuelle après le choix. Le Worker tourne toujours au tick 656029. Le cercle temporaire reprend le
repère du rassemblement sans déplacer le lieu permanent.

- `feast::tests` couvre le rassemblement choisi, les trajets, le feu,
  le sommeil, la faim, l’abandon, les piles réservées, le refus, le
  silence, les doublons, le reçu monde et la reprise en marche.
- `desert_intervention` relit la sauvegarde v11 à l’octet près et
  compare le rejeu intégral avec l’invitation expirée et la balise.
  Les anciennes sauvegardes sans historique agricole prennent comme
  premier panier la première récolte achevée après reprise.
- `native-process-parity.test.ts` compare les snapshots complets après
  1, 201 et 401 ticks, avec réémission et restauration du processus.
  `aid-lockstep.test.ts` envoie deux acceptations au vrai relais, coupe
  le second client pendant la marche et vérifie le hash commun après
  reprise. Le test utilise deux clients WASM sous Node et une horloge
  réseau accélérée. Les captures sont solo.
- Le bénéfice est limité à la nutrition ordinaire d’un légume cru par
  personne, qualité comprise, et à +5 d’opinion réciproque dans les
  bornes existantes. Aucune prime si le repas est interrompu. Le choix
  peut perdre sa validité entre affichage et réception. Les chemins
  essaient les six piles admissibles les plus proches du récoltant.

Validation locale Windows GNU 1.88.0 avec un seul travail de compilation.
`cargo test --workspace`, Clippy toutes cibles avec avertissements refusés,
fuzz court (3 × 10 000 ticks, 6 commandes par tick, 3 915 ordres de panier),
compilations native et WASM, contrôle de types, 669 tests client,
74 du protocole et 280 du serveur réussis.
