# La nuit des étoiles filantes · 22 décembre 2026

À 21 h, Tom et Laura peuvent garder leurs forces, observer deux passages
près du camp ou marcher jusqu’à un horizon plus ouvert. Le choix du lieu
centre la carte. Un second clic confirme le départ. On peut replier la
page et jouer normalement. Les noms et les deux places proviennent du moteur.

![Les deux sites et leurs coûts](etoiles-choix.jpg)
![Les deux observateurs à l’horizon](etoiles-far.jpg)

## Fondations et témoins

Windows GNU 1.88.0, `CARGO_BUILD_JOBS=1`. Reproduction avec
`cargo test -p sim --test stars star_foundations -- --ignored --nocapture`.
[Mesures brutes](etoiles.csv) sur 48 cartes 48 × 48, graines 1 à 12,
sans commande jusqu’à la première nuit. Sim::new_scaled, climat par
défaut. Une ligne « - » indique une absence d’offre ce soir-là.
Chaque offre est restaurée quatre fois avec un témoin silencieux au même
tick pour chaque branche. Le CSV code 0 repos, 1 proche, 2 horizon,
3 silence (aucun ordre émis). La commande 3 du protocole sert à écourter.

| Biome | K | Offres | Proche, marche / total (ticks) | Horizon, marche / total (ticks) |
|---|---:|---:|---:|---:|
| Forêt tempérée | 1 | 5/12 | 22–387 / 202–567 | 213–487 / 663–937 |
| Désert | 1 | 9/12 | 122–401 / 302–581 | 244–455 / 694–905 |
| Forêt tempérée | 30 | 7/12 | 63–285 / 243–465 | 183–349 / 543–799 |
| Désert | 30 | 9/12 | 28–380 / 208–560 | 204–500 / 584–913 |

Le premier état de choix est au tick 8 281 ou 248 401, soit environ
2 min 18 ou 69 min à ×1. Les **60 départs immédiats** aboutissent.
La marche mesure les ticks en phase 1. Le tick d’arrivée compte déjà
pour la veille, d’où une unité de moins que le trajet annoncé.
À 60 ticks/s, la sortie complète dure ici 3,37 à 15,62 secondes.
La fenêtre de réponse dure au plus 15 secondes à ×1, 1,5 à ×10.

- Près du camp, 30 sorties à deux étoiles. Par rapport au témoin,
  le premier colon perd 24 000 unités de repos (2,4 points) et gagne
  deux points d’avis sur l’autre.
- À l’horizon, six sorties à quatre étoiles et 24 à cinq. Les écarts
  sont de −4,8 ou −6 points de repos et +4 ou +5 d’avis. Les deux
  participants paient le même effort. L’avis reste borné par le moteur.
  Le panneau inclut aussi l’usure ordinaire pendant le trajet et la veille.
- Les 30 refus sont immédiats. Sans réponse, 27 expirations à 900 ticks.
  Trois propositions perdent un trajet admissible au bout de 420, 540
  ou 780 ticks (désert 10, forêt 8, désert 5 à K1). Aucune réservation.
  L’égalité des colons entre refus et silence est testée à chaque tick
  sur la forêt 3.

Ces proportions décrivent la première nuit sans aménagement. Elles ne
prédisent ni la fréquence sur plusieurs jours ni celle des colonies
déjà occupées. En l’absence d’offre le moteur réessaie à 21 h. Après une
offre, le récit est unique. Un colon peut avoir faim, comme sur les
captures. Au départ naturel les réserves sont filtrées, la veille cesse
avant la famine. Le jeu ne nourrit pas le duo et ne garantit aucun repas
au retour. Les colons reprennent leurs priorités à l’endroit où ils sont.

## Règles observables et limites

Deux cases voisines, extérieures et sans plan. Le point proche est dans
un rayon de quatre cases autour du milieu du duo. La lueur du camp est
une convention narrative, sans dépendance à un feu construit. Entre 8
et 12 cases, trois ou quatre des quatre cases au nord doivent être libres
pour voir quatre ou cinq traînées. Ce modèle local ne calcule pas de
ligne de vue astronomique. La recherche teste au plus 24 candidats par
site. À l’ouverture l’horizon coûte plus de 30 ticks de marche en plus.
Les colons restent libres pendant le choix, donc les estimations peuvent
changer. Le trajet est recalculé au départ. Le moteur ne crédite aucun
passage avant l’arrivée des deux colons. Chaque période de 90 ticks
passée ensemble débite 12 000 unités de repos par personne. Seule la
veille terminée donne le souvenir et l’avis réciproque.

## Parcours Chromium et reprise

Chromium 159.0.8154.6, SwiftShader, 1 440 × 940. Une forêt 3 créée en
WASM, avancée sans ordre et chargée au tick 8 150 par le crochet de
développement. Option de ralentissement activée, départ à ×10, retour à
×1 lu dans la trame de jeu sans pause imposée. Clics sur les repères
de carte puis confirmation et suivi du duo.

- [Marche](etoiles-trajet.jpg), [près du camp](etoiles-near.jpg),
  [deux étoiles](etoiles-near-suite.jpg), [cinq étoiles](etoiles-far-suite.jpg).
- [Repos](etoiles-rest.jpg), [silence accéléré](etoiles-silent.jpg),
  [sortie écourtée](etoiles-stop.jpg).
- [Épingle locale](etoiles-album.jpg) et [PNG téléchargé](etoiles-carnet.png).
  L’illustration est dessinée sur canvas. Seuls les prénoms du catalogue,
  le lieu générique et le compte sont repris. Aucun identifiant de salle,
  de colon ou de joueur dans le PNG. Les épingles solo suivent la sauvegarde.

Quatre snapshots de 0def0790 (graine 1, mêmes biomes et échelles, tick
10 080 × K) ont été restaurés et resérialisés en WASM à l’octet près.
Les tests Rust couvrent pluie, mur, raid, feu, ordre manuel, arrêt après
une étoile et reprise en marche. Le test native-process-parity compare
les snapshots du processus natif et du WASM après des ordres opposés.
Le test aid-lockstep utilise deux clients WASM et le vrai serveur WebSocket,
avec coupure en marche, reconnexion, comparaison du hash et des notes.
Ces essais réseau tournent sous Vitest, séparément des captures solo.
Le fuzz court a joué 3 × 12 000 ticks à six ordres par tick, dont
4 346 WatchStars. Les branches jouées sont vérifiées par les scénarios
dédiés, car les ordres aléatoires peuvent arriver sans invitation.
