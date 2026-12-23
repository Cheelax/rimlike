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

## Témoins du triage

[100 branches et hashes](soutien-cohorte.csv) · [36 observations des neuf paires](soutien-paires.csv).

Reprendre les 100 lignes v42 de [triage.csv](triage.csv), avec leur hash
initial et leur commande hexadécimale, vide ou de remplacement. « Sans
soutien » conserve donc le premier remplacement quand il existe.
Sur **100/100 branches**, en l'absence de soutien, hashes identiques à
5821b9a aux deux horizons d1800 et d5000. Ces points de contrôle ne
prouvent pas l'identité de chaque pas intermédiaire.

Pendant les 1800 premiers pas, compter les fins de pas avec titulaire
blessé en état 5 puis avec au moins un renfort autorisé. Une branche
peut compter une seule fois par pas. Au premier choix, cloner l'état,
envoyer le premier candidat autorisé sur une copie et continuer l'autre
sans ordre. Le secouriste était aussi l'urgence affichée dans les neuf
cas. Aucun ajout de blessure ni de colon pour créer une occasion.

| Groupe | Branches éligibles / rejouées | Première décision |
|---|---:|---|
| Forêt sans remplacement | 6 / 43 | F6 à +30, +60, +300 et F17 aux mêmes décalages |
| Forêt avec remplacement | 2 / 8 | F4 à +60 et F6 à +300 |
| Désert sans remplacement | 1 / 33 | D12 à +30 |
| Désert avec remplacement | 0 / 8 | aucune |
| Camp C2 préparé, avec et sans remplacement | 0 / 8 | aucune |

Les neuf fenêtres durent 180 pas, dont 176 autorisés sur F17 et 180
ailleurs. Les décalages d'une même graine se recouvrent. On observe
**quatre cartes**, pas neuf raids indépendants. Les occasions sur F4 et
sur une branche de F6 font suite à une intervention antérieure.
Pas de recherche de nouvelles occasions après d1800.

Le test compare le titulaire et le premier patient avant et juste après
l'ordre, y compris le travail acquis et les plaies. Il vérifie qu'un
doublon ne change aucun octet et qu'il reste au plus une réservation
par patient à chaque fin de pas. Dans les 18 trajectoires, le premier
patient est vivant et n'a plus besoin de soin 180 ticks après le choix.
Ses PV, son sang, son débit et ses plaies sont identiques dans chaque paire
aux deux horizons. Aucun décès du premier patient.

### Coût et blessures sur les cartes témoins

Chaque flèche va de sans soutien à avec soutien. Exposition du renfort
depuis le pas suivant la décision jusqu'à d5000 inclus ou jusqu'au décès.
Pour le secouriste et le renfort, les blessures à d1800 sont décrites par
PV / sang / plaies. Les lignes +30 représentent les décalages répétés.
Le CSV détaille chaque décalage, le débit et les temps de soin.

| Branche | Secouriste à d1800 | Renfort à d1800 | Exposition du renfort |
|---|---|---|---:|
| F4 +60 après remplacement | 812 / 627 / 4 → 910 / 855 / 2 | intact | 741 → 963 |
| F6 +30 automatique | 647 / 369 / 6 → 572 / 562 / 8 | intact | 343 → 552 |
| F6 +300 après remplacement | 858 / 721 / 3 → 737 / 787 / 7 | intact | 132 → 413 |
| F17 +30 automatique | mort dans les deux cas | 550 / 279 / 4 → 878 / 769 / 1 | 287 → 514 |
| D12 +30 automatique | 733 / 380 / 4 → 637 / 869 / 7 | intact | 362 → 492 |

À d5000, aucun changement de survie du secouriste. Sur F17, il meurt
avant d1800 dans les trois décalages. Le renfort meurt après d1800 sans
soutien et survit à terre avec soutien. À +30 il lui reste 246 de sang,
une plaie et aucun saignement. Les autres renforts survivent sans plaie
aux deux horizons. **Toutes les interventions augmentent le temps à portée
du renfort**, de 130 à 281 pas à d5000. Une survie prolongée peut accroître
ce compteur. Plus de sang chez le secouriste vivant ne signifie pas moins
de blessures, notamment sur F6 et D12. Pas de bénéfice général établi.

### Reproduction

Geler les 320 entrées F/D sur 034d016d comme dans [triage](triage.md).
Retirer AID_FREEZE et garder AID_DIR. Copier le fichier de test
`crates/sim/src/rescue/paired.rs` de cette branche sur 5821b9a puis
exécuter sur cette référence et sur la branche, successivement.

    cargo test --release -p sim --lib support_cohort -- --ignored --nocapture

Comparer les deux hashes des lignes cohort par scène et remplacement.
Les lignes duo de la branche donnent les paires dans l'ordre du CSV.
Les valeurs de santé restent vides après décès. Le banc écrit aussi
avant.bin à d700 sur F4 +60 avec remplacement, pour la lecture suivante.

## Réagir en temps réel dans Chromium 159

Charger avant.bin, sélectionner Zoe, régler la vitesse et reprendre à
d700. À la première image où le bouton de soutien est présent dans le DOM,
programmer un clic après 500 ms s'il existe encore. Aucune pause pendant
la réaction. Relever le dernier tick rendu puis le tick du journal, qui
peut être plus avancé. Un essai par configuration sur Windows, clic DOM
automatisé, captures et rendu logiciel compris. Il ne s'agit pas de temps
de réaction humains.

| Départ | Retour facultatif | Bouton observé | Délai réel | Action côté écran | Ordre au journal |
|---|---|---:|---:|---:|---:|
| ×1 | non | d794 | 566 ms | d826 | d829 |
| ×1 | oui | d787 | 570 ms | d819 | d822 |
| ×10 | non | d920 | 558 ms | d1237, disparu | aucun |
| ×10 | oui, passage à ×1 | d795 | 582 ms | d827 | d831 |

[À ×1](avant-1-0-500.jpg) et [après ralentissement](avant-10-1-500.jpg),
l'alerte et la fiche préviennent avant envoi que Thomas quitte le combat
et risque de rester à portée sans se défendre. [Ordre reçu](reaction-10-1-500.jpg).
Les trois ordres reçus recalculent à d1146 et d1170 puis échouent à
d1225, sans compression par Thomas. La réussite du clic immédiat à d780
ne se retrouve donc pas avec ce délai.

À ×10 sans aide, [la capture demandée à l'apparition](avant-10-0-500.jpg)
montre déjà le retour au secours ordinaire. [Au moment de la réaction](reaction-10-0-500.jpg),
la fenêtre de 300 ms est passée. Un essai distinct à 25 ms programmées
(87 ms mesurées) a pu cliquer sans pause à d902, bouton observé à d863,
ordre reçu à d930. Ce clic très rapide teste le câblage, pas la lisibilité.
