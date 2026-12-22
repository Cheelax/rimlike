# La pierre du matin · 22 décembre 2026

À 10 h le lendemain de [la nuit des étoiles](etoiles.md), un des deux
observateurs croit avoir vu tomber une pierre. Sélectionner la terre
remuée pour cadrer le chemin, puis confirmer ou préserver le repos et le
travail. La colonie continue de tourner pendant les 30 secondes à ×1
(3 secondes à ×10). En solo, l’option de retour à ×1 donne le temps de
lire sans mettre la simulation en pause.

## Ce que coûte la piste

Le premier observateur disponible, éventuellement endormi, doit avoir
au moins 24 % de satiété et 44 % de repos. Pas de départ en cas de feu,
de pillard, de colon à terre ou en train de saigner. Un travail en cours
reste prioritaire. La proposition a deux chances sur trois de se présenter
si les conditions sont réunies et qu’un trajet convient. Un seul essai.
Sans accord, aucun ordre, aucun réveil, aucun gain.

Le point se situe entre 7 et 12 cases du lieu de veille, au moins 6 cases
du chercheur. Recherche bornée à 24 candidats. Les pointillés indiquent
l’aller. Le moteur estime les deux trajets puis vérifie à nouveau au départ.
Le retour vise la case quittée, même si le colon dormait dehors. Le trajet
réel peut changer avec le terrain. Un obstacle, un ordre manuel ou une
urgence peuvent couper la sortie. Le colon reprend ses priorités sur place.

- Camp · 420 ticks de fouille, 2,8 points de repos supplémentaires,
  25 % de chances de trouver un fragment.
- Horizon · 240 ticks, 1,6 point, 75 %. La meilleure vue paye la veille
  plus fatigante. C’est une convention narrative, sans balistique.

Le tirage est fixé à l’offre et révélé à la fin de la fouille. Le moteur
débite 0,4 point par seconde passée à chercher, en plus des besoins usuels.
Le panneau estime les pertes directes, sans compter la récupération
manquée en dormant. Seul un retour réussi dépose un minerai brut, à
ranger puis à fondre suivant les règles normales. Ce fragment est un
état du récit jusqu’au retour. Il se perd en cas d’interruption,
sans pile provisoire ni second versement.

## Comparaison sur les mêmes fondations

Windows GNU 1.88.0, CARGO_BUILD_JOBS=1.
`cargo test -p sim --release --test stone foundations -- --ignored --nocapture`.
[CSV](pierre.csv) · cartes 48 × 48, graines 1 à 12, première nuit,
mêmes 30 invitations sur 48 fondations que dans le bilan des étoiles.
Les deux sites sont joués immédiatement sur chaque invitation.
Sans gestion, les 60 veilles réussissent mais aucune piste ne s’ouvre
au matin, faute de vivres. Série complémentaire fed=1 sur les mêmes
états après la veille, avec un repas au pied de chaque colon, uniquement
dans le banc d’essai. À chaque offre, comparaison entre départ immédiat
et silence à partir du même snapshot, jusqu’au même tick de retour.

| Biome | K | Site | Offres / nuits réussies | Minerais | Ticks aller, fouille et retour | Δ satiété | Δ repos |
|---|---:|---|---:|---:|---:|---:|---:|
| Forêt | 1 | Camp | 4/5 | 1 | 750–1378 | −32445 à −26250 | −263458 à −218500 |
| Forêt | 1 | Horizon | 5/5 | 5 | 447–1067 | −6230 à −3920 | −61212 à −44448 |
| Désert | 1 | Camp | 5/9 | 1 | 756–1469 | −32305 à −26460 | −262442 à −220024 |
| Désert | 1 | Horizon | 7/9 | 5 | 520–1291 | −8085 à −3920 | −74674 à −44448 |
| Forêt | 30 | Camp | 1/7 | 0 | 685 | −770 | −33588 |
| Forêt | 30 | Horizon | 6/7 | 5 | 447–1205 | −1400 à −490 | −26160 à −19556 |
| Désert | 30 | Camp | 5/9 | 2 | 1080–1477 | −1715 à −1260 | −40446 à −37144 |
| Désert | 30 | Horizon | 4/9 | 4 | 859–1319 | −1505 à −980 | −26922 à −23112 |

Écarts en millionièmes sur le chercheur. Les 37 sorties aboutissent
en 7,45 à 24,62 s à ×1. Le témoin dort parfois encore, d’où un écart
de repos pouvant atteindre 26,35 points. Les 23 découvertes ajoutent
chacune une unité au sol, les 14 échecs zéro. Aucun écart de repas
ni de minerai déjà rangé à cet instant. Dans le CSV, site 1 = camp,
2 = horizon, résultat 4 = livraison, 5 = retour à vide. Petits effectifs
et colonies sans tâches productives. Le temps indisponible est mesuré,
la production manquée n’est pas estimée.


## Parcours Chromium

Chromium 159.0.8154.6, SwiftShader, 1440 × 940. Chargement en solo
par loadSnapshot au tick 16 080 depuis des sauvegardes v36 créées sur
bfeaee4a, forêt K1 avec repas comme ci-dessus. La pause de chargement
est levée avant l’offre. Les délais mesurent le temps réel entre la
détection de la proposition et la fin du clic de confirmation.

- Graine 3, horizon, [sauvegarde](../../../crates/sim/tests/fixtures/stone-v36.bin).
  Départ à ×10, option de ralentissement active, vitesse ×1 vérifiée sans
  pause. Confirmation après 3,93 s, [fouille](pierre-fouille.jpg),
  [retour](pierre-retour.jpg), [livraison](pierre-auto.jpg).
- Même scène à ×10 sans ralentissement, [confirmation à 2,07 s puis
  livraison](pierre-fast.jpg). Le colon s’est déplacé entre-temps,
  le point de retour change. [Silence](pierre-silent.jpg) à ×10.
- À ×1, [refus](pierre-no.jpg) après plus de 3 secondes et
  [interruption en fouille](pierre-stop.jpg) après départ à 3,92 s.
- Graine 4, [près du camp](pierre-empty-choix.jpg), ×1, accord à 3,89 s,
  [retour sans découverte](pierre-empty.jpg).
- [Épingle](pierre-album.jpg) et [PNG téléchargé](pierre-carnet.png).
  L’image reprend le prénom du catalogue, le lieu générique et l’issue.
  Ni coordonnées, ni identifiant de colon, de salle ou de joueur.

![Le trajet avant confirmation](pierre-auto-choix.jpg)
![La fouille à mi-parcours](pierre-fouille.jpg)

## Reprise et réseau

68 snapshots v36 restaurés puis resérialisés en WASM à l’octet près
(60 après repas au tick 16 080 × K et huit sans repas avant l’offre).
La fixture incluse est également relue par Rust. Le test stone reprend
l’aller, la fouille et le retour, oppose les ordres dans les deux sens
et contrôle feu, raid, mur, déplacement et abandon avec découverte.
Le témoin sans réponse et le refus ont les mêmes colons et piles.

Sous Vitest, native-process-parity compare les snapshots du processus
Rust et du WASM après des ordres contradictoires. aid-lockstep fait
partir deux clients WASM sur un vrai serveur WebSocket, double ordre
de départ, coupure en marche, reconnexion puis comparaison des trames
stars, des hashes et des notes. Les captures restent des parties solo.
Fuzz natif de 3 × 12 000 ticks avec six commandes par tick, dont 4 345
SeekStone. Les scénarios dédiés vérifient les effets en situation.
