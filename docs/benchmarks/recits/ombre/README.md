# Une place à l’ombre

[Départ décalé en jeu et témoins du calendrier](calendrier.md)

[Détail par colon, refus, interruptions, départ décalé et climats ordinaires](trajectoires.md)

Le coût dépend de la marche, de l’attente et du temps passé dans la pièce
après le repos. En désert 13 à K1, la pause retire 720 ticks au-dessus
de 32 °C mais l’excès cumulé passe
de 21 390 à 49 842 dixièmes de degré × tick. La pièce ajoute 6 °C avant
l’arrivée du second colon. La pause terminée rapporte jusqu’à 60 000 unités
de repos et 6 d’avis à chacun, sans prélèvement en stock.

## Rejouer

Depuis la racine avec Rust 1.88, en série sous PowerShell.

```powershell
$env:CARGO_BUILD_JOBS='1'
cargo test -p sim --lib stories::shade
$env:SHADE_DIR="$PWD\target"
cargo test --release -p sim --lib shade_campaign -- --ignored --nocapture --test-threads=1
```

Le test [shade_campaign](../../../../crates/sim/src/stories/shade.rs)
écrit aussi les deux scènes préparées dans target si le dossier est défini.
Le test client de parité charge les copies de crates/sim/tests/fixtures
avec le moteur natif et le WASM. Le test aid-lockstep au tick 2 coupe
le second client après accord puis compare les snapshots et hashes.

## Tirages naturels sous conduite scriptée

32 graines appariées (1 à 32), cartes 32 × 32, même climat chaud imposé
(moyenne 38 °C, amplitude annuelle nulle, cycle quotidien et météo actifs).
Au départ, potager, récolte, réserve, coupe et plans de neuf murs avec porte
autour de deux cases libres. Aucun forçage de construction ni du directeur.
La partie principale laisse passer toutes les pages. Comparaisons sur copies.
L’abri est compté dès que la première place est intérieure. Les ouvertures
comptent les changements de numéro du carnet. La colonne duo contrôle les
conditions physiques juste après l’ouverture hors prologue et marchand,
sans reproduire le tirage ni la fenêtre des pages récentes.

| K | Biome | Jours par carte | Abris | Ouvertures | Duo possible | Propositions | Pauses finies si accord immédiat |
|---|---|---:|---:|---:|---:|---:|---:|
| 1 | Désert | 6 | 32 | 253 | 67 | 11 | 7 |
| 1 | Forêt tempérée | 6 | 29 | 250 | 0 | 0 | 0 |
| 30 | Désert | 3 | 32 | 287 | 9 | 1 | 1 |
| 30 | Forêt tempérée | 3 | 29 | 286 | 0 | 0 | 0 |

La forêt échoue au filtre de biome. Les horizons différents et l’unique
rencontre à K30 limitent la comparaison. Ces fréquences concernent ces
camps chauds gérés. Une première série sans cultures ni récolte, sur quatre
jours à K1 et un à K30, n’avait donné aucune pause dans les 32 déserts
malgré leurs abris. Le directeur ne garantit aucune rencontre.

## Deux branches depuis le même snapshot

Chaque paire de nombres indique **inviter / continuer**. Sommes sur les
deux participants durant 900 ticks après le choix, interruptions incluses.
Travail = ticks d’activité des codes 2–5, 8–11, 18, 20, 21, 24 et 30,
déplacements associés compris. Cette mesure ne quantifie pas le rendement.
Coût = ticks occupés par la rencontre, attente et marche incluses.
Chaud = ticks de ressenti strictement supérieur à 32 °C. Excès = somme
des écarts positifs au seuil en dixièmes de degré × tick.

| Série | Travail | Coût | Chaud | Excès | Gain net de repos cumulé |
|---|---:|---:|---:|---:|---:|
| Naturelle K1, 11 paires | 1 621 / 3 442 | 9 482 / 0 | 16 452 / 19 800 | 1 082 854 / 1 154 292 | +840 000 |
| Naturelle K30, graine 16 | 0 / 0 | 1 494 / 0 | 1 080 / 1 800 | 63 720 / 63 000 | +120 000 |
| Préparée K1 | 824 / 1 232 | 976 / 0 | 1 080 / 1 800 | 58 820 / 80 440 | +120 000 |
| Préparée K30 | 824 / 1 800 | 976 / 0 | 1 080 / 1 800 | 50 580 / 72 000 | +120 000 |

À K1 les graines 4, 8, 13, 19, 21, 22 et 29 terminent. La faim
interrompt les graines 23 et 31. Les graines 25 et 30 donnent un refus
immédiat. À K30 la proposition
arrive au tick 1 125 177. Les scènes préparées aménagent directement la
pièce et sollicitent le tirage au tick 2 pendant la coupe. Elles servent
à tester la mécanique et ne comptent jamais dans la fréquence naturelle.

Pendant les 360 ticks communs le ressenti de base vaut l’extérieur moins
6 °C, avant les vêtements. Il s’agit d’une règle de jeu. La température
de la case, celle des autres habitants et la conservation des aliments
restent inchangées. Le directeur examine les deux premiers colons
disponibles et jusqu’à six couples de places proches. Il peut donc manquer
un autre lieu accessible. L’album propose le dernier succès jusqu’à son
remplacement, les épingles restent privées et manuelles.

## Partie Chromium, scène préparée K1

Les captures de cette scène précèdent l’ajout des prévisions. Les
[captures des scènes naturelles](trajectoires.md#contrôle-dans-chromium)
montrent le carnet mis à jour.

Lancer le client de développement après le build WASM. En solo, mettre
en pause et charger les octets de shade1.bin avec
`window.__rimlike.loadSnapshot(bytes)`. Cliquer sur « Voir l’abri ».
Jouer « Continuer les activités », puis recharger le même fichier.
Choisir « Se retrouver ». Avancer de 220 ticks puis de 350 avec
`await window.__rimlike.rpc("step", n)`. Ouvrir le journal avec N,
choisir l’album local, sélectionner la scène et l’épingler.

[Trajets et temps](offre.jpg) · [Poursuite de la coupe](suite.jpg) ·
[Pause partagée](pause.jpg) · [Journal](journal.jpg) · [Épingle](album.jpg)

À la fin, Jules et Clara ont chacun passé 488 ticks sur la rencontre.
Leurs avis passent de 0 à 6. Le souvenir retient les 37 °C de la fin de
la pause, et non les 36 °C de la proposition.

Contrôles locaux Windows GNU, une compilation à la fois. 622 tests Rust,
Clippy avec avertissements interdits, fuzz de quatre graines de 4 000 ticks
à six ordres par tick, puis builds natif et WASM. Vérifications de types
protocole, serveur et client, 78 tests protocole, 304 serveur et 774 client,
puis build de production. Le fuzz court n’a pas tiré de désert. La couverture
du nouveau récit vient des tests ciblés et des campagnes.
