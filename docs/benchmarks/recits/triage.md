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
à la carte même avec la limite de visites. Six paires Windows GNU release,
ordre alterné, exécutables de test déjà construits et sortie redirigée,
processus et chargement des scènes compris. Durées en ms, 320, 182, 191,
198, 186, 211 avant et 330, 235, 230, 190, 198, 199 après, médianes
194,5 et 214,7 ms. La suite de tests debug tournait aussi. La dispersion
ne permet pas d'isoler le coût de la correction. Sur les 100 branches,
les recherches de tous les travaux passent de 537 à 525.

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
