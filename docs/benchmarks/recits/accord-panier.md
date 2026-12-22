# Dire oui au premier panier · 22 décembre 2026

## Pourquoi un seul tick ?

Sur les 7 199 états observables de chaque première invitation, le témoin
sans réponse de [v32](panier-reporte.md) donne les résultats suivants.
Chaque tick compte une seule fois, selon le premier motif du moteur.
Les blocages simultanés peuvent donc être plus nombreux.

| Désert K1 | Faim | Rassasié | Travail ou charge | Surplus insuffisant | Prêt |
|:--|--:|--:|--:|--:|--:|
| D1 | 1 030 | 1 | 4 144 | 2 023 | 1 |
| D4 | 717 | 0 | 6 386 | 95 | 1 |

Sur D1, l’offre apparaît au tick 22 166. Au tick 22 876, le premier
convive est libre et le second coupe du bois. Sur D4, l’offre apparaît
au tick 24 679. Au tick 24 872, le premier convive est libre et le second
sème. Dans les deux cas, huit légumes sont disponibles et trois doivent
rester libres. Au tick suivant, le premier convive cuisine et il ne reste
que deux légumes libres. Aucun autre tick ne réunit les conditions.

Un accord donné trois secondes après apparition à ×1 laisse respectivement
530 et 13 ticks avant ces départs. Le repas aboutit aux ticks 23 202 et
25 080. À ×10, les fenêtres passent en 1,18 et 0,32 seconde. Un accord
après trois secondes arrive trop tard. Le jeu ne suspend ni l’horloge ni
la cuisine pour garantir un repas.

Sur D3 rapide, la faim couvre les 7 199 ticks. Le premier accord ne
prélève rien et expire avec report. Le test vérifie l’égalité des
snapshots avec le témoin au retour, tick 100 603. Le nouvel accord
au tick 100 783 permet un départ à 103 427 et un repas à 104 156.

## Méthode

Même campagne que v32, en paisible sur 48 × 48 pendant huit jours.
F désigne la forêt tempérée, D le désert. Le témoin sans réponse émet
les ordres toutes les 600 unités de simulation, recopiés tels quels
dans chaque branche jouée. Le délai de réaction part de l’apparition
de chaque invitation. Après ce délai, le joueur v32 cherche le bouton
disponible tous les 60 ticks et accepte aussi à l’avance au retour.
Le joueur v33 accepte dès la fin du délai. Ce modèle de réaction fixe
ne mesure pas le comportement de joueurs humains.

Depuis la racine, en PowerShell, sans EARLY pour la stratégie v32,
puis avec EARLY pour v33. La comparaison initiale utilise c7c28570
instrumenté pour compter les motifs et décaler les décisions.
Les états témoins, fenêtres et bilans sans choix sont contrôlés entre
les deux versions. Les mesures de métiers autour du départ viennent
du témoin v33.

```powershell
$env:CARGO_BUILD_JOBS='1'
$env:RUST_TEST_THREADS='1'
$env:REACTION='180'
cargo test --release -p sim-cli --bin rimlike-sim basket_extended -- --ignored --nocapture
$env:EARLY='1'
cargo test --release -p sim-cli --bin rimlike-sim basket_extended -- --ignored --nocapture
```

Durée en ticks entre réponse et issue de la dernière offre. Le tiret
indique l’absence d’accord, « exp. » une expiration sans départ et × une
interruption. Bilans à huit jours en fondateurs vivants / colons vivants /
légumes / repas cuisinés. Les piles au sol comprennent les réservations,
hors charges transportées. Le seuil au départ protège une unité libre
par colon, sans garantir les stocks futurs ni un repas complet.


## Réaction de 180 ticks (trois secondes à ×1)

11 puis 13 repas effectifs, aucune interruption après départ. En v33,
trois accords expirent sans départ, en plus du report suivi d’un repas.
47 fondateurs sur 48 survivent dans les deux cas. Total des colons
66 puis 67. Les légumes passent de 1 836 à 1 734 et les repas cuisinés
de 93 à 77. Sur D4 rapide, un colon de plus et zéro provision de ces
deux types contre trois légumes et sept repas. Les trajectoires divergent
après le partage, y compris les travaux et les arrivées. Ces différences
ne se réduisent donc pas aux deux portions consommées.

| K et site | Durée v32 | Durée v33 | Bilan v32 | Bilan v33 |
|:--|--:|--:|:--|:--|
|1 F1|269|269|3/4/217/7|3/4/217/7|
|1 D1|–|856|3/4/0/1|3/4/0/0|
|1 F2|236|236|3/5/189/5|3/5/189/5|
|1 D2|–|exp.|3/4/0/0|3/4/0/0|
|1 F3|324|523|3/5/67/10|3/5/32/9|
|1 D3|3373|3373|2/3/0/2|2/3/0/2|
|1 F4|283|1382|3/4/406/11|3/4/390/9|
|1 D4|–|221|3/4/3/7|3/5/0/0|
|30 F1|407|515|3/4/247/11|3/4/206/10|
|30 D1|738|7862|3/4/7/5|3/4/2/4|
|30 F2|255|255|3/4/258/10|3/4/258/10|
|30 D2|–|exp.|3/5/0/0|3/5/0/0|
|30 F3|243|243|3/4/62/10|3/4/62/10|
|30 D3|–|exp.|3/4/4/0|3/4/4/0|
|30 F4|501|1041|3/4/371/11|3/4/371/11|
|30 D4|247|6445|3/4/5/3|3/4/3/0|

En release Windows GNU, le test complet prend 112,71 puis 124,85 s,
compilation exclue. Les branches jouées commencent plus tôt et cinq
fondations supplémentaires sont simulées en double jusqu’au jour huit.
En comptant les pas du témoin et ceux de la branche jouée (y compris
74 834 pas avant la seconde invitation D3), cela représente 45 974 439
puis 52 281 507 pas, soit environ 408 000 puis 419 000 pas/s. Une passe
par version, ordres, mesures à chaque tick, sorties et clonages inclus.
Ce débit global ne permet pas de conclure à un gain du moteur.

## Réaction de 1 800 ticks (trois secondes à ×10)

Même protocole avec REACTION=1800. Dix repas et une interruption
deviennent onze repas sans interruption. Cinq accords expirent sans
départ. La différence vient de F2 rapide, où le choix plus précoce
aboutit. Les deux déserts à un tick restent hors de portée à ce délai.
Survie des fondateurs 45 puis 47 sur 48, colons 64 puis 65, légumes
2 122 puis 1 873, repas cuisinés 100 puis 96. Les deux fondateurs
supplémentaires viennent de F3 rapide. L’échantillon ne permet pas de
généraliser cet effet. Durées du test 113,01 puis 124,89 s, environ
407 000 puis 418 000 pas/s.

| K et site | Durée v32 | Durée v33 | Bilan v32 | Bilan v33 |
|:--|--:|--:|:--|:--|
|1 F1|772|772|3/4/180/10|3/4/180/10|
|1 D1|–|exp.|3/4/0/1|3/4/0/1|
|1 F2|186×|583|3/5/260/11|3/5/273/10|
|1 D2|–|exp.|3/4/0/0|3/4/0/0|
|1 F3|565|446|1/3/136/8|3/4/59/10|
|1 D3|1753|1753|2/3/0/2|2/3/0/2|
|1 F4|283|544|3/4/406/11|3/4/228/10|
|1 D4|–|exp.|3/4/3/7|3/4/3/7|
|30 F1|858|858|3/4/179/11|3/4/179/11|
|30 D1|738|6242|3/4/7/5|3/4/2/4|
|30 F2|217|217|3/4/332/10|3/4/332/10|
|30 D2|–|exp.|3/5/0/0|3/5/0/0|
|30 F3|216|216|3/4/52/11|3/4/52/11|
|30 D3|–|exp.|3/4/4/0|3/4/4/0|
|30 F4|586|586|3/4/558/10|3/4/558/10|
|30 D4|247|4825|3/4/5/3|3/4/3/0|

## Vérification dans Chromium 159

En solo, chargement en pause des snapshots de première invitation du
témoin (BASKET_DIR, first-1-1-Desert.bin et first-1-4-Desert.bin).
Le premier est conservé dans les fixtures sous first-v32.bin.
Centrage par « Voir le lieu », reprise par le bouton de vitesse et
clic après trois secondes réelles, sans avancer le moteur par script.
Les captures et le rendu ajoutent un délai. Ces essais ne rejouent
pas les ordres du planificateur.

| D1 à ×1 | D4 et D1 à ×10 |
|:--|:--|
| ![Invitation au tick 22355](accord-offre.jpg) | ![D4 en attente au tick 26925](accord-attente-4-10.jpg) |
| ![Accord au tick 22423](accord-attente-1-1.jpg) | ![D4 annulé au tick 27490](accord-annulation.jpg) |
| ![Souvenir au tick 23251](accord-souvenir.jpg) | ![D1 en attente au tick 24489](accord-attente-1-10.jpg) |
| | ![D1 expiré au tick 29692](accord-expiration.jpg) |

Les tests Rust relisent les snapshots v31 et v32, comparent les octets
après restauration en attente et couvrent refus, annulation, commandes
concurrentes, urgence, manque de surplus et consommation unique.
Deux clients WASM envoient le même accord au relais. Le second se
déconnecte en attente puis reprend par snapshot, avec le même hash après
le repas. Un test distinct recharge le processus natif et compare les
snapshots aux octets WASM après chaque lot de pas.
