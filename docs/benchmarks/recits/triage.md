# Quand le triage perd le rendez-vous

## Forêt 4, K1, carte 64 × 64

Raid au premier pas, Victor blessé à 1125. Les quatre branches partent
des mêmes sauvegardes que [le remplacement](remplacement.md). Délais
comptés après la décision, de 034d016d à la v42. La dernière colonne
compte les fins de pas à portée d'un ennemi pendant la prise en charge.

| Décision | Premier geste de compression de Zoe | Ruptures | Exposition |
|---|---:|---:|---:|
| +30, conserver Zoe | 857 → 838 | 5 | 635 → 616 |
| +30, envoyer Thomas | 836 | 2 | 471 |
| +60, conserver Zoe | 827 → 808 | 5 | 635 → 616 |
| +60, envoyer Thomas | décès à 816 → geste à 780 | 2 → 1 | 423 → 568 |

À +30, deux ennemis empêchent toujours le détour de Thomas à d257.
À +60, ses deux reprises à d282 et d304 puis sa rupture à d336 restent
identiques. Zoe reprend à d337 en (20,13) vers (22,32). À d616 Victor
tombe en (14,26), sang 292, débit 146. Zoe est en (21,28). Au lieu de
passer par (22,32) à d711, elle bifurque dès d617 vers (15,27).
À d716 il reste 146 de sang. À d780, le débit devient nul, 36 pas avant
la perte fatale de la référence. Tous trois vivent à d1800.

## D’où viennent les 29 et les 145 pas supplémentaires ?

En forêt 4 à +60 avec ordre, **Zoe est à portée pendant exactement les
mêmes 233 pas jusqu’à d816**. Les 29 pas supplémentaires arrivent après.
Un statut de soin plus long augmente aussi le nombre de pas classés
« exposés en soin » sans nécessairement changer l’exposition individuelle.

[Intervalles inclusifs](triage-intervalles.csv) et [coups réellement portés
ou tentés](triage-coups.csv). Les colonnes vont de v41 à v42. Le rayon
se mesure à chaque fin de pas sans tester la vue. Les tirs sont comptés
dans shoot, ratés compris. Les contacts viennent de melee_strike.
Les dégâts sont ceux de la blessure après protections. La cicatrisation
fait que leur somme ne donne pas la perte nette de PV.

| Pas | Zoe à portée | Secouriste exposé pendant le soin de Victor | Victor à portée | Tirs sur Zoe (touches) | Contacts sur Zoe | Dégâts reçus par Zoe |
|---|---:|---:|---:|---:|---:|---:|
| 1–616 | 33 | 225 | 447 | 0 | 0 | 0 |
| 617–780 | 164 | 163 → 164 | 151 | 1 (1) → 2 (1) | 1 → 0 | 102 → 52 |
| 781–816 | 36 | 35 → 36 | 35 → 36 | 1 (0) → 0 | 0 | 0 |
| 817–1800 | 906 → 935 | 0 → 143 | mort → 984 | 9 (2) → 9 (3) | 1 → 0 | 211 → 182 |

- Thomas compte pour 192 pas exposés en soin, d145 à d336, dans les deux
  versions. Zoe prend le reste. Le trou à d711 disparaît quand elle évite
  l’ancien rendez-vous. À d816 elle soigne encore le survivant. Puis
  d817 à d959 inclus donnent 143 pas supplémentaires avant la fin à d960.
  Total **+1 + 1 + 143 = +145**, de 423 à 568. Cette colonne du CSV est
  commune aux deux personnages, à compter une seule fois.
- Toutes activités confondues, Zoe passe de d584–1722 à d584–1187 puis
  d1202–1765. Elle gagne 14 pas hors portée à d1188–1201 mais en perd
  43 à d1723–1765, soit **+29**. À d1723 elle est en (18,35) au lieu de
  (27,39). Aucun tir dans ces 43 pas. Les positions et combats ont divergé.
- L’archer 7 touchait Zoe à d631 puis la frappait de près à d721.
  Il la touche désormais à d673 et rate à d763. Il la touche encore à
  d943 pendant le pansement. À d959 ses PV sont alors **899 contre 907**.
  Un coût réel est donc visible à cet instant. À d1800 elle vit dans
  les deux versions avec 812 contre 753 PV. Elle saigne encore dans les
  deux cas. Un avantage durable n’est pas établi.

| Fin de pas | Zoe, PV / sang / plaies | Victor, PV / sang / plaies |
|---|---|---|
| 616 | 1000 / 1000 / 0 | 471 / 292 / 8 |
| 780 | 901 / 987 / 2 → 950 / 987 / 1 | 487 / 146 / 8, débit 146 → 0 |
| 816 | 903 / 962 / 2 → 951 / 974 / 1 | mort → 495 / 147 / 8 |
| 1800 | 753 / 444 / 5 → 812 / 627 / 4 | mort → 735 / 171 / 8, encore à terre |

Victor subit cinq tirs dont trois touches et quatre contacts, soit 527
dégâts avant d617 dans les deux versions. Aucun coup sur lui ensuite.
Les pas supplémentaires à portée de Victor découlent de sa survie.
Après décès, les zéros du CSV codent son absence.

### Ce qui était visible à d616

Départ (21,28), archer prêt en (23,34), massue en (9,19). Rejouer la
marche seule à santé constante avec les ennemis fixes. L’ancien trajet
passe par (21,29) jusqu’à (21,32) puis (22,32). Les 94 pas de marche
sont à portée, dont 67 avec ligne de vue, et n’amènent pas au patient.
Le nouveau passe par (20,28) jusqu’à (16,28) puis (15,27).
Les 102 pas sont à portée, **aucun avec ligne de vue**. À horizon
commun des 94 premiers pas, cela donne donc 67 contre zéro. La massue
ne couvre ni l’un ni l’autre. Les huit pas de marche de plus n’annonçaient
pas un tir supplémentaire. L’archer se déplace ensuite et tire à quatre
cases. Les positions figées n’anticipent pas cette poursuite.

Contre-exemple construit à la même distance de six cases. Dégager le
terrain et placer un mur en (22,30). Le départ et l’ancien pas vers
(22,28) restent masqués. Le pas vers (20,28) ouvre le tir. Le contrôle
de distance seul l’autorisait. La garde vérifie désormais la portée
de combat, archerie comprise, puis le couvert si un unique archer est
déjà à portée et n’a pas de ligne de vue. Au plus un test de vue au
départ puis un par point du détour. Le test crossing_from_cover vérifie
que la réservation et le trajet sont inchangés en cas de refus. Aucun
effet sur les 100 lignes, ni sur les coups observés, par rapport à
1cfe700. Une route passant brièvement à découvert peut donc être refusée
même si le détour restant sera dangereux lui aussi. Un départ déjà à
découvert ne bénéficie pas de cette garantie. Les ennemis mobiles, les
changements de terrain et les durées futures restent imprévisibles.

### Les autres hausses

Sur les 99 autres paires, aucun titulaire ni candidat n’augmente son
temps total à portée. Le temps exposé en soins monte d’un pas dans cinq
branches automatiques. F16 à +30, +60, +300 a quatre nouveaux pas classés
en soin pour trois sortants. D4 à +30, +60 en a cinq pour quatre sortants.
Aucun tir ou contact sur les titulaires concernés, tous deux à 1000 PV et
sans plaie à la fin. Les séquences de coups reçus par les colons
(tick, attaquant, cible, mode, dégâts et distance) sont identiques dans
ces 99 paires. Le comptage géométrique historique conserve le rayon de
base de huit cases pour les arcs. La garde utilise la portée effective.

## Ce que le moteur accepte

Seul un Tend automatique en marche sans progrès, vers une ancienne
case devenue hors de portée d'un patient qui saigne, peut changer.
Sur un blessé mobile, arrêter la marche dès le contact. Aucune poursuite
de ses changements de direction. S'il tombe, contrôler au pas suivant
chaque débit sanguin, au plus une fois par intervalle de 100 ticks.
Conserver un chemin qui passe déjà à portée. Le trajet restant et la
distance doivent tenir en douze cases. Une recherche A* au maximum par
contrôle, avec 128 cases fermées au plus, sans feu ni piège armé.
Refuser au-delà de douze pas puis couper au premier voisin du patient.
Le nouveau terminus est à portée de la cible immobile, ce qui arrête
les corrections. La réservation et le travail restent dans le même job.

Le contrôle géométrique porte sur le départ et les points retenus.
Aucun nouvel ennemi debout à portée. Si un ennemi couvre déjà le départ,
ne pas passer plus près de lui qu'au départ. Refuser si deux le couvrent.
En cas de refus ou d'inaccessibilité, conserver le trajet et la réservation
ordinaires. Un ancien détour peut donc subsister. Les ordres manuels ont
toujours leurs propres limites et interruptions.

Deux essais écartés sur +60 avec ordre. Refuser toute exposition a laissé
Zoe marcher vers l'archer qui la couvrait déjà. Attendre le centre de la
case suivante a permis la bifurcation à 1819, trop tard pour comprimer.
Les positions futures des adversaires et le temps total à portée ne sont
pas garantis. Zoe saigne aussi lors du geste. Sur les 1 800 pas, toutes
activités confondues, elle passe de 1 139 à 1 168 pas à portée, Thomas
reste à 851. Ce sauvetage s'accompagne donc de **29 pas d'exposition
supplémentaires** pour Zoe.

## Paires à 1 800 ticks

[Mesures par branche](triage.csv). F et D désignent les raids forêt et
désert, graines 1 à 32, carte 64 × 64 à K1. Geler les états à +30, +60,
+300, +750 et +1050 après la première hémorragie cherchée sur 4 000 pas.
Retenir le patient alors prioritaire si le titulaire marche vers un
rendez-vous valable. Rejouer sans ordre et, si proposé, avec le premier
remplaçant autorisé. Ajouter le raid forêt 2 à +30 et +60 sur patient
libre (Hugo comme référence), et le camp forestier C2 de 48 × 48 avec
rations à +30, +60, +120, +180 depuis 28 911. Hash initial et octets de
commande identiques dans les 100 paires. Les horizons se recouvrent.

| Groupe | Branches | Compressions | Ruptures | Pas exposés en soins | Patients vivants | Duos vivants | Recherches |
|---|---:|---:|---:|---:|---:|---:|---:|
| F auto | 43 | 24 | 159 → 155 | 9190 → 9155 | 22 | 19 | 253 → 250 |
| F transfert | 8 | 5 → 6 | 13 → 12 | 1889 → 2034 | 4 → 5 | 4 → 5 | 49 |
| D auto | 33 | 16 | 108 → 103 | 5402 → 5360 | 12 | 12 | 155 → 145 |
| D transfert | 8 | 4 | 18 | 1971 | 4 | 4 | 27 → 28 |
| C2 auto | 4 | 0 | 4 | 0 | 0 | 0 | 16 |
| C2 transfert | 4 | 4 | 17 → 15 | 0 | 4 | 4 | 37 |

Compression exige une transition du saignement à zéro sur patient vivant
avec Tend au seuil d'hémostase ou au-delà. Zéro dans le CSV signifie
aucun geste observé. Rupture compte les pertes ou changements de titulaire
entre fins de pas quand le blessé demande encore des soins, hors premier
transfert. Occupation compte Tend ou Rescue pour ce patient. Exposition
en soins compte les pas occupés à portée d'au moins un ennemi. Duo suit
le patient et le titulaire initial ou, sur ordre, le candidat. Les deux
expositions individuelles du CSV couvrent toutes les activités, y compris
après le soin. Sans candidat, la colonne reprend le titulaire.

Aucune compression observée plus tard sur ces paires. Au camp, avec
remplacement, 1195 → 1169 et 1117 → 1064, puis 584 et 514 sans changement.
Tom meurt encore sans ordre. Le raid F2 ne donne aucun geste aux deux
instants. F5 à +1050 sans ordre passe de 623 à 349, D30 à +750 de 457
à 155. Le patient de D17 à +60 avec ordre meurt malgré une recherche
de plus. F16 et D4 ont un pas exposé de plus en soin, sans augmentation
sur le titulaire à l'horizon complet. Un seul décès évité, sur le cas qui
a motivé la correction. Aucune estimation de fréquence ni preuve à K30.

## Reproduction

Copier rescue/paired.rs dans crates/sim/src sur 034d016d en conservant
le sous-dossier rescue, ajouter le module de test paired à rescue.rs.
Définir AID_DIR sur un dossier vide et AID_FREEZE=1 uniquement pour
la génération sur cette référence. Retirer AID_FREEZE pour les mesures.
Conserver les mêmes fichiers entre les versions.

    cargo test --release -p sim --lib paired_triage -- --ignored --nocapture
    cargo test --release -p sim --lib forest_four -- --ignored --nocapture

Recherches cumule job_paths pour tous les travaux, avec les tentatives
de correction. L'initialisation des tableaux A* reste proportionnelle
à la carte même avec la limite de visites. Mesure Windows GNU release,
sans test ni compilation en parallèle. Même banc instrumenté des deux
côtés, AID_TRACE absent, sortie redirigée, exécutables déjà construits.
Écarter une paire de chauffe, puis dix paires en alternant l’ordre.
Médianes **171,63 → 172,06 ms** pour tout le processus, chargement des
scènes et combats inclus. Plages 170,41–180,04 et 170,71–172,90 ms.
L’écart de 0,44 ms ne permet pas d’isoler le coût de la garde. Les
recherches de tous les travaux passent de 537 à 525.

Pour les traces, appliquer aussi sur la référence les seuls ajouts de
test de combat.rs, puis définir AID_TRACE=1 et relancer paired_triage.
Les lignes scene délimitent les branches jusqu’à pair. Les lignes coup
portent le tick absolu de fin de pas, soustraire 1185 pour le délai
de F4 à +60. Les lignes etat donnent d, id, x, y, PV, sang, débit,
plaies, activité, ennemis à portée, id du secouriste ou zéro et présence
d’un secouriste exposé. Les lignes trajet donnent les deux projections.

## Chromium 159, Windows GNU 1.88

Charger forest4-60.bin de la v41 en pause, cliquer sur le remplacement
de Zoe par Thomas, avancer de 617 ticks. [Fiche et trajet](triage-route.jpg)
à 1802, marche 101 et compression prévue dans 161. Sauvegarder localement,
avancer de 163 pas, recharger et répéter. Même hash 98761c4ac715d2c9
après chargement et 56e42ac921ceb328 à 1965, identique au natif.
[Compression observée](triage-soin.jpg) deux ticks après la prévision
à santé constante.

[Second joueur reconnecté](triage-duo.jpg). Relais local K1 depuis
1335, coupure TCP du second à partir de 1560. Lectures à 1803 et 1806
avec retard nul et délais de 160 et 157 ticks. Le test WebSocket relief
compare aussi les hashes au même tick après reconnexion et après compression.
