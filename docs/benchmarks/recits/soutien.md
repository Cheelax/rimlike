# Soigner le secouriste pendant le pansement

[Forêt 4 à +60](triage.md), K1, carte 64 × 64. Raid au premier pas,
Victor blessé à 1125, transfert à Thomas après 1185. Zoe reprend à d337.
Au tick 1965 (d780), elle a arrêté le sang de Victor, mais saigne elle-même.
Il reste 180 ticks de pansement. Le joueur peut alors envoyer Thomas
soigner Zoe ou le laisser combattre. Le pansement de Victor finit à d960
dans les trois branches, sans remise à zéro ni transfert.

[Choix à ×1](soutien-choix.jpg) · [Résultat à ×10](soutien-resultat.jpg)

## Mesures appariées

Rejouer avec `cargo test -p sim --lib support_comparison -- --ignored --nocapture`.
Délai d compté depuis 1185, ordre après la fin du pas indiqué. Aucun autre
ordre après le transfert initial dans le témoin. Les trois branches ont
le même état à d780. Le fichier compression-v42.bin a été produit sur
5821b9a avant modification des règles, hash 56e42ac921ceb328.

| Ordre | Marche + compression estimées | Arrêt observé | Nouveau saignement | Arrêt suivant |
|---|---:|---:|---:|---:|
| Aucun | — | d2681 | — | — |
| d780 | 250 + 60 | d1090 | d1213 | d2629 |
| d943 | 334 + 60 | d1459 | d1483 | d2866 |

À d943, le témoin prend un deuxième coup, 899 PV, sang 961, débit 26.
Avec l'ordre précoce, Zoe a encore 953 PV, sang 961, débit 13.
Le déplacement de Thomas change le déroulement du combat. Il ne garantit
aucune interception. Après d960 Zoe peut bouger. La compression tardive
arrive 122 ticks après la projection et ne tient que 24 ticks.

### Zoe après la décision

PV / sang / débit / nombre de plaies. La dernière colonne donne les
fins de pas à portée depuis d781 inclus, toutes activités confondues,
dans l'ordre sans soutien / d780 / d943. Même rayon que dans triage,
sans tester la ligne de vue. Ce compteur ne mesure pas les impacts.

| Horizon | Sans soutien | Ordre d780 | Ordre d943 | Exposition |
|---|---|---|---|---|
| d1800 | 812 / 627 / 58 / 4 | 910 / 855 / 16 / 2 | 671 / 732 / 41 / 7 | 971 / 973 / 1006 |
| d3000 | 900 / 113 / 0 / 4 | 950 / 720 / 0 / 2 | 811 / 284 / 0 / 7 | 971 / 973 / 1064 |
| d5000 | 1000 / 163 / 0 / 0 | 1000 / 770 / 0 / 0 | 1000 / 334 / 0 / 0 | 971 / 973 / 1064 |

Tous les trois survivent à d5000. À d3000 et d5000, seule la Zoe
secourue tôt est debout. Victor reste à terre dans les trois branches,
sans saignement, à 735 / 171 / 8 plaies à d1800, 983 / 201 / 1 à d3000
puis 1000 / 251 / 0 à d5000. Son exposition cumulée est de 1020 dans
les trois branches à d1800 puis 1235 / 1135 / 1335 à d3000 et d5000.

### Coût pour Thomas

Fins de pas depuis d781. Les soins incluent les marches et les reprises
automatiques vers Zoe. Combat compte Attack et Defend. Thomas conserve
1000 PV et 1000 de sang aux trois horizons, aucune plaie observée à ces dates.

| Horizon | Tend vers Zoe | Combat | Exposition |
|---|---|---|---|
| d1800 | 258 / 445 / 517 | 761 / 574 / 502 | 526 / 848 / 601 |
| d3000 | 1001 / 1421 / 1200 | 1077 / 790 / 1018 | 741 / 963 / 916 |
| d5000 | 1001 / 2150 / 1245 | 1077 / 790 / 1018 | 741 / 963 / 916 |

Le soutien précoce coûte 287 pas de combat et 222 pas supplémentaires
à portée à d5000. L'ordre tardif laisse moins de PV à Zoe à d1800
malgré un meilleur volume sanguin. Aucun gain de survie démontré.
Une graine choisie pour cet incident, aucune extrapolation à K30.

## Vérification

Chromium 159 sous Windows, partie solo en pause, chargement de la v42
à d780. Sélectionner Zoe, cliquer sur « Envoyer Thomas soigner Zoe » dans
l'alerte puis reprendre à ×1 et [×10](soutien-rapide.jpg). Les deux
lectures donnent « saignement arrêté » après 310 ticks. [À ×10](soutien-direct.jpg),
Zoe repart. Deux corrections à +366 et +390 puis interruption à +445.
Le clic en pause fixe le même point de comparaison. À ×10 les 180 ticks
ne laissent que 0,3 s pour agir sans pause. Le retour facultatif à ×1
en solo est testé à l'apparition de l'offre, pas au chargement.

Autre passage en pause aux deux vitesses, avancer de 100 ticks, sauvegarder
dans le navigateur, avancer de 210 ticks puis charger et refaire ces 210
ticks. Même hash a23dbf82a274ab60 à 2275. Le test native-process-parity
compare les moteurs jusqu'à d1800 avec snapshots dans les deux sens.
Le test relief utilise deux clients WebSocket locaux, chacun envoie le
même ordre, puis le second se reconnecte en marche. Comparaison des hashes
à tick commun après reconnexion puis après 400 pas. Pas de test réseau
distant. Si le soutien devient caduc entre lecture et application, la
fiche indique l'absence de confirmation après la fenêtre de validité.
Le serveur ne fournit pas de diagnostic individuel pour un ordre ignoré.
