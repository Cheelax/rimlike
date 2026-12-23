# Où le duo prend-il chaud ?

**L’attente et la sortie de l’abri expliquent le surcoût.** Dans les deux
cas étudiés, les deux colons passent six secondes sous le seuil de chaleur.
En désert 13, leur excès cumulé dépasse pourtant celui de la poursuite des
activités de 28 452 unités. En désert 16, la différence de 720 unités cache
deux effets de sens opposé.

## Même état initial, mêmes 900 ticks

Après chaque ouverture naturelle dans la série chaude à moyenne de 38 °C,
on restaure la simulation avant la réponse. On compare le choix 0, invitation
immédiate, au choix 1, poursuite des activités. Chaque ligne donne les ticks
du colon invité. Dans chaque colonne d’excès, le premier nombre correspond
à l’invitation, le second au témoin **pendant exactement les mêmes ticks**.
Le témoin est libre de ses activités. Une unité vaut un dixième de degré
au-dessus de 32 °C pendant un tick. Les colonnes de durée se lisent de
gauche à droite dans l’ordre marche, attente sur place, pause et suite.

| Désert, colon | Durées | Marche | Attente | Pause | Suite | Total |
|---|---|---:|---:|---:|---:|---:|
| 13 K1, Camille | 327 / 0 / 360 / 213 | 4 116 / 3 516 | 0 / 0 | 0 / 3 984 | 10 875 / 3 195 | 14 991 / 10 695 |
| 13 K1, Lea | 91 / 236 / 360 / 213 | 2 720 / 920 | 16 756 / 2 596 | 0 / 3 984 | 15 375 / 3 195 | 34 851 / 10 695 |
| 16 K30, Maxime | 301 / 86 / 360 / 153 | 11 135 / 10 535 | 8 170 / 3 010 | 0 / 12 600 | 14 535 / 5 355 | 33 840 / 31 500 |
| 16 K30, Arthur | 387 / 0 / 360 / 153 | 15 345 / 13 545 | 0 / 0 | 0 / 12 600 | 14 535 / 5 355 | 29 880 / 31 500 |

La marche comprend le tick d’arrivée. La suite commence au tick du
versement, quand le ressenti redevient celui de la case. Le jeu évalue le
ressenti avant le déplacement du tick. La pièce sans foyer ajoute 6 °C,
y compris quand les colons restent dedans après la pause. Pour Maxime et
Arthur, ces 153 ticks à 41,5 °C au lieu de 35,5 °C coûtent ensemble
18 360 unités supplémentaires. Chez Lea, l’attente seule ajoute 14 160.

## Effet dans le jeu

- Dans chaque cas, **540 ticks chauds par colon contre 900**. Pendant la
  pause, le malus de chaleur de 60 000 sur l’humeur disparaît. Il revient
  après. La somme des excès est un indicateur d’analyse, sans compteur
  de dégâts proportionnels dans la simulation.
- À 900 ticks, chaque colon a gagné 60 000 de repos et 6 d’avis par rapport
  au témoin. En 13, les avis passent de 8 à 14, en 16 de 16 à 22. La faim,
  l’humeur finale et les points de vie sont identiques au témoin pour chaque
  personne. Aucun habit, aucune blessure, 1 000 points de vie chacun.
- Les duos restent engagés 687 et 747 ticks chacun, sans interruption.
  Aucun des quatre colons n’occupait un emploi de production dans la fenêtre
  mesurée, même dans le témoin. On ne peut donc pas extrapoler une perte
  de production à partir de ces deux cas.

## Décaler la marche, essai hors jeu

La branche expérimentale garde le premier colon en attente après un tick
de marche, durant l’écart estimé entre les deux trajets. Le moteur conserve
les besoins, les urgences et les déplacements ordinaires. Le test met le
chemin de côté et le rend au colon uniquement si son emploi est toujours
actif. La position reste celle obtenue en marchant. Cette manipulation de
test ne constitue pas un ordre disponible en partie.

| Carte | Attente dans la pièce | Excès du duo initial | Départ décalé | Témoin |
|---|---:|---:|---:|---:|
| 13 K1 | Lea, 236 → 0 ticks | 49 842 | 35 682 | 21 390 |
| 16 K30 | Maxime, 86 → 0 ticks | 63 720 | 58 560 | 63 000 |

Les gains de repos et d’avis, le temps engagé et les ticks chauds sont
inchangés. L’essai réduit la dose en déplaçant l’attente dehors. Il ne
résout pas le séjour dans la pièce après le repos. Ces deux trajets sans
incident ne suffisent pas à justifier un nouveau mode de déplacement.
Les autres pièces sans foyer auraient le même bonus thermique.

## Les quatre pauses manquées à K1

| Graine | Décision et cause | Temps engagé par colon | Pause commune |
|---|---|---:|---:|
| 23 | Jules a faim. Sa jauge vaut 299 884 au pas de sortie, sous le seuil de 300 000. Il passe à l’emploi 6, manger. | 40 | 0 |
| 25 | Emma et Lucas se refusent l’invitation, avis réciproque −6. | 0 | 0 |
| 30 | Paul et Antoine se refusent l’invitation, avis réciproque −2. | 0 | 0 |
| 31 | Julie a faim, jauge à 299 874 au pas de sortie. Louis et Julie sont libérés. | 356 | 9 |

Les deux refus surviennent avant le départ. Aucun de ces quatre épisodes
ne donne de bonus de repos, de relation ni de souvenir. Les neuf ticks
déjà passés à deux en 31 ne sont pas annulés. L’excès du duo en 31 atteint
243 002 contre 224 912 sur 900 ticks. Les trois autres écarts sont nuls.

Au tick 900 les deux refus ont les mêmes besoins, avis et humeur que
leurs témoins. En 23 et 31 le repos est identique au témoin. Les jauges
de faim de Jules et Julie sont respectivement 1 242 et 860 unités plus
basses. En 31, les avis valent encore 16 au pas de sortie, puis 20 contre
16 chez le témoin. Le duo passe à l’emploi 25 (conversation) dès la sortie.
Le +4 correspond à [la conversation ordinaire](../../../../crates/sim/src/social.rs),
sans le +6 du repos. Les branches divergent ensuite jusque dans la météo
(39,3 °C contre 42,8 °C au tick 900). Les écarts à 900 ticks comprennent
donc les effets indirects de la reprise d’activité.

## Climat des cartes jouées

Le script [shade-climates.ts](../../../../apps/server/scripts/shade-climates.ts)
génère le globe par défaut (subdivision 4, graine 1), puis prend 32 cases
de chaque biome dans l’ordre des identifiants, au milieu de 32 tranches
de même taille. Aucun tri par chaleur. Il emploie les fonctions du serveur
et du monde, `mixTileSeed` et `climateForTile`. La [liste des cases](../../../../crates/sim/tests/fixtures/shade-climates.csv)
donne les graines et paramètres en dixièmes de degré. Les moyennes
annuelles des déserts s’étendent de 13,7 à 29,5 °C.

Chaque case est jouée à K1 et K30. La deuxième série utilise directement
le climat Rust par défaut (12 °C, amplitude 15 °C) avec les graines 1 à 32
de la série chaude pour isoler l’effet du climat à terrain identique.
Même gestion et mêmes horizons que la [campagne chaude](README.md).
La colonne « chaude » compte les cartes dépassant 32 °C dehors au moins
une fois. « Duo » contrôle la possibilité physique juste après ouverture
d’une page comme dans la série chaude. Il ne garantit pas une acceptation.

| Série | K | Biome | Chaudes sur 32 | Abris | Pages | Duo | Propositions |
|---|---:|---|---:|---:|---:|---:|---:|
| Globe | 1 | Désert | 12 | 32 | 282 | 5 | 1 |
| Globe | 1 | Forêt | 0 | 29 | 250 | 0 | 0 |
| Globe | 30 | Désert | 6 | 32 | 288 | 1 | 0 |
| Globe | 30 | Forêt | 0 | 29 | 286 | 0 | 0 |
| Défaut | 1 | Désert | 0 | 32 | 263 | 0 | 0 |
| Défaut | 1 | Forêt | 0 | 29 | 247 | 0 | 0 |
| Défaut | 30 | Désert | 0 | 32 | 287 | 0 | 0 |
| Défaut | 30 | Forêt | 0 | 29 | 286 | 0 | 0 |

La seule offre ordinaire concerne la case 2147 (graine 3065882319, moyenne
25,9 °C, amplitude 11,4 °C), au tick 62 873 à K1. Arthur et Sophie ont un
avis réciproque de −4 et refusent, sans temps engagé. Aucune pause accomplie
dans cette série. À horizon identique de trois jours (43 200 ticks à K1,
1 296 000 à K30), aucune offre ordinaire à l’une ou l’autre échelle. Il s’agit d’ouvertures du directeur au printemps de
départ, sur 32 × 32, sans calendrier de serveur déjà avancé. Le globe
emploie les vraies graines de case, donc le terrain diffère de la série
chaude. On peut comparer une case entre échelles, mais les six jours à K1
et trois jours à K30 n’offrent pas le même recul. Le climat par défaut
sert de contrôle, il ne représente pas les déserts du globe. Aucune
fréquence universelle ne se déduit de cet échantillon.

## Reproduction des comparaisons

```powershell
$env:CARGO_BUILD_JOBS='1'
pnpm --filter server exec tsx scripts/shade-climates.ts
$env:SHADE_DIR="$PWD\target"
cargo test --release -p sim --lib shade_campaign -- --ignored --nocapture --test-threads=1
cargo test --release -p sim --lib shade_diagnostics -- --ignored --nocapture --test-threads=1
```

La première commande régénère le CSV depuis le monde, le test long joue
les trois séries (384 parties). Le test court rejoue les sept graines
documentées depuis le début et exporte les scènes chaudes sous
`target/desert13.bin`, `target/desert16.bin` et leurs équivalents.
Dans les traces de [mesure](../../../../crates/sim/src/stories/shade_audit.rs),
b0 désigne l’invitation, b1 le témoin et b2 le départ décalé.

## Contrôle dans Chromium

En solo à 1440 × 900, mettre la partie en pause, importer avec
`window.__rimlike.loadSnapshot(bytes)` comme dans le [rejeu préparé](README.md).
Fermer les feuillets prioritaires encore affichés, puis cliquer sur « Voir
l’abri ». Le cadre de la carte peut couper le départ d’un trajet lointain.
Le carnet reste lisible et donne les deux durées, arrondies au dixième
supérieur, ainsi que le ressenti estimé à météo et vêtements constants.
La pause ne refroidit pas la pièce. L’attente s’y passe au chaud.

| Graine | Avant de choisir | Premier arrivé | Après 900 ticks | Même état, poursuite des activités |
|---|---|---|---|---|
| 13 | [33 °C dehors, 39 °C dedans](avant13.jpg) | [Lea, +175 ticks](attente13.jpg) | [Journal](bilan13.jpg) | [Témoin](temoin13.jpg) |
| 16 | [35,5 °C dehors, 41,5 °C dedans](avant16.jpg) | [Maxime, +340 ticks](attente16.jpg) | [Journal](bilan16.jpg) | [Témoin](temoin16.jpg) |

Cliquer sur « Se retrouver », avancer par `await window.__rimlike.rpc("step", n)`,
ouvrir le journal avec N. Recharger le fichier pour « Continuer les
activités ». Les deux choix ont été joués. Les quatre autres invitations
ont été jouées jusqu’à +450 ticks. Le carnet annonce la faim de
[Jules](avant23.jpg) et de [Julie](avant31.jpg) ainsi que les avis négatifs
d’[Emma et Lucas](avant25.jpg) et de [Paul et Antoine](avant30.jpg).
À 44,6 °C dehors, il précise que même 38,6 °C de ressenti en pause
restent trop chauds. Les prévisions n’anticipent ni une nouvelle alerte
ni un changement de météo. Les petits écrans n’ont pas été vérifiés.
