# Remplacer Louis pendant la marche

Même [camp en forêt 2](compression.md), K1, carte 48 × 48, rations dès
la fondation. Origine au tick 28 911. Au pas suivant, le triage réserve
Tom pour Louis. Hugo peut désormais prendre sa place de +1 à +219 inclus.
**219 ticks, soit 3,65 s à ×1 et 0,365 s à ×10** en cadence nominale.
Le choix du premier tick sur patient libre reste disponible. À +300,
Louis est à 412 ticks du geste et Hugo à 563. À +600, Tom a quitté
le rendez-vous, le délai de Louis est inconnu. Dans les deux cas
le moteur conserve Louis. Aucun remplacement n’est possible à une
seconde de réaction à ×10 sur cette scène.

## Mesure appariée

Exécuter pour la version 41 le même banc que pour la version 40.

    cargo test --locked -p sim --lib aid_window -- --ignored --nocapture

La variable AID_DIR peut désigner un dossier existant pour exporter les
scènes. Le fichier medic-v40.bin est camp-60.bin produit sur d46c77e8.
Les lignes « fenêtre » donnent les intervalles possibles, borne droite
exclue, sans ordre. Chaque paire repart des mêmes octets. Soit on laisse
faire, soit on choisit le premier remplaçant autorisé par délai puis id.
Le banc ne force aucun remplacement quand il n’y a pas d’offre.

Les délais sont en ticks après la décision. Les colonnes donnent triage /
remplacement. Arrêt mesure le premier état vivant sans saignement, avec
l’id du soignant en fin de pas. Une fermeture spontanée reste possible
en général. Dans chaque paire ci-dessous le seuil de compression de Tend
est effectivement atteint au tick de l’arrêt observé. La mention « geste » vient du journal de compression sur
ordre. Ruptures compte les pertes ou changements de soignant entre fins
de pas quand le blessé vit et requiert encore des soins, hors transfert
initial. Coût compte les fins de pas en Tend pour ce patient, marche
incluse. Vie indique si le blessé et le remplaçant vivent tous deux
1 800 ticks après décision.

| Scène | Réaction | Prévu | Arrêt (id) | Ruptures | Coût | Vie | Ordre |
|---|---:|---|---|---|---|---|---|
| Camp | 30 | 682 / 464 | aucun / 1195 (1) | 1 / 2 | 953 / 1293 | non / oui | interrompu à 528 |
| Camp | 60 | 652 / 464 | aucun / 1117 (1) | 1 / 2 | 923 / 1272 | non / oui | interrompu à 525 |
| Camp | 120 | 592 / 464 | aucun / 584 (2) | 1 / 6 | 863 / 1718 | non / oui | geste à 584, rupture à 593 |
| Camp | 180 | 532 / 464 | aucun / 514 (2) | 1 / 7 | 803 / 1794 | non / oui | geste à 514, rupture à 652 |
| Forêt 4 | 30 | 527 / 317 | 857 (3) / 836 (3) | 5 / 2 | 1033 / 1014 | oui / oui | danger à 257 |
| Forêt 4 | 60 | 497 / 342 | 827 (3) / aucun | 5 / 2 | 1003 / 814 | oui / non | interrompu à 336 |
| Forêt 6 | 300 | 86 / 60 | 277 (3) / 281 (3) | 3 / 2 | 453 / 459 | oui / oui | danger à 84 |
| Forêt 5 | 1050 | 260 / 186 | 623 (1) / 266 (1) | 1 / 0 | 801 / 445 | oui / oui | geste à 266 |
| Désert 30 | 750 | 286 / 132 | 457 (2) / 287 (2) | 2 / 1 | 543 / 465 | oui / oui | interrompu à 194 |

Au camp, Louis (1) et Hugo (2) survivent dans toutes ces branches.
Sans ordre, Tom meurt à +1290 depuis le coup. À +60 Hugo est interrompu
après deux reprises et Louis assure le secours ultérieur. À +120 et
+180 Hugo comprime avant la rupture. Ce gain s’accompagne d’une
occupation plus longue. Il ne garantit pas la survie. En forêt 4 à +60,
le patient survit seulement si on garde le premier intervenant.

Les témoins sont des raids au premier pas, 64 × 64 à K1, sans gestion.
Origine au premier saignement dans les 4 000 pas, puis observation
des offres pendant 1 800 ticks. Forêts 2 et 3, aucune fenêtre de
remplacement. Forêt 4, première fenêtre de +1 à +91, puis plusieurs
brèves réouvertures. En forêt 6 la fenêtre du tableau va de +289 à +309.
En forêt 5, de +995 à +1113 puis de +1252 à +1501. Dans le désert 30,
de +737 à +765, soit moins de 50 ms à ×10. Ces graines et instants
ne donnent aucune fréquence générale, et l’estimation ignore les futurs coups et déplacements.

## Chromium 159.0.8154.6 sur Windows

Profil local isolé, rendu logiciel 1440 × 940, pause automatique
désactivée. Charger camp-0.bin de la v40 par loadSnapshot en pause,
puis reprendre au rythme choisi. Les clics passent par les boutons.
Les instants observés dépendent du rendu et de la fréquence de lecture.

- [À ×1, comparaison depuis la fiche et l’alerte](remplacement-choix.jpg).
  Ouvrir la fiche depuis l’hémorragie et cliquer dans l’alerte pendant
  la marche. Louis à 29 023, Hugo à 29 031. Sauvegarder en pause
  à 29 052, avancer de quinze pas, recharger par les actions locales.
  Même hash b4ed85b9ebd88ef8. Reprendre à ×1. Le journal donne
  compression à +590 depuis l’ordre et interruption à +635.
  Second essai depuis camp-60, bouton de la fiche en marche, Hugo
  confirmé à 29 091.
- [À ×10, ordre reçu](remplacement-rapide.jpg). Sur camp-0 relancé
  à ×10, Louis à 28 978, Hugo à 29 036. Compression à +591 après
  ordre, rupture à +604. Clic automatisé dès apparition du bouton.
  Cela vérifie le passage de l’ordre, pas le temps de lecture humain.
- [À +300, aucun gain](remplacement-refus.jpg) et [à +600, Tom hors
  trajet](remplacement-mobile.jpg). Vérification des motifs en pause.
- [Deux joueurs après reconnexion](remplacement-duo.jpg). Relais
  local en mémoire, salle restaurée depuis camp-0 à K1. À 28 953 les
  deux voient Louis. Le premier ordonne le remplacement. Le second
  voit Hugo à 28 974. Couper son TCP et laisser le transport reprendre.
  À 29 130 les deux voient Hugo avec 299 ticks avant compression et
  retard nul. Le test relief compare aussi les hashes au même tick
  après deux envois concurrents et une reconnexion.

## Coût du calcul

WASM release sous Node 24.20, cinq séries de mille opérations, ordre
alterné, après 200 échauffements par cas. Restaurer medic-v40.bin hors
chronomètre avant chaque pas et mesurer avec performance.now, y compris
apply_encoded dans le cas avec ordre. Pour la lecture seule, conserver
la même instance sans avancer. Médianes des moyennes arrondies en µs,
18 pour un pas sans commande, 46 avec remplacement, 29 pour first_aid(3).
Ces coûts locaux excluent rendu, transport et restauration. La lecture
cherche un chemin par candidat disponible pendant la marche, la commande
un seul. Ni les grandes cartes ni K30 ne sont mesurés.

## Contrôles locaux sur de4ceaf

Windows GNU 1.88.0, une compilation à la fois. Suite Rust complète
(579 réussites), puis quatre tests ciblés de remplacement incluant
un cas supplémentaire avec deux candidats distincts et les deux
ordres de passage. Formatage, Clippy, fuzz général de 36 000 commandes,
builds natif, WASM et client, contrôles TypeScript, 76 tests protocole,
290 serveur et 719 client. La parité utilise le processus natif et le
WASM, avec double ordre, échanges de snapshots et comparaison des hashes.

## Pourquoi Victor meurt en forêt 4

    cargo test --locked -p sim --lib forest_four -- --ignored --nocapture

Raid au premier pas, carte 64 × 64 à K1. Première plaie au tick 1125.
Le banc conserve les deux instantanés à 1155 et 1185, avec export
facultatif dans AID_DIR. Chaque paire repart du même instantané.
Ci-dessous, les temps **d** sont comptés depuis la décision.

[Au clic à +60](remplacement-victor.jpg), Victor (1) est en combat.
Il passe de (26,30) à +30 à (26,31) à +60. Zoe (3) est déjà en marche.
Thomas (2) est libre. Les deux itinéraires ont chacun un ennemi à portée
et le raid en compte deux. Un seul coup a ouvert la plaie. Le sang
est encore à 1000, le débit à 16 par cent pas. Le gain théorique passe
de 210 à 155 ticks. Le danger connu comprend la mobilité de Victor,
l’exposition de Thomas qui cesse de se défendre et l’abandon du trajet
de Zoe. Le premier trajet n’est pas mis en réserve pendant les deux
reprises possibles du second. Les futurs coups, la fuite des pillards
et les détours ne sont pas calculés à l’avance.

| Décision | Sans ordre | Avec remplacement |
|---|---|---|
| +30 | Zoe comprime à d857, sang 197 | À d257, deux ennemis couvrent le détour. Zoe reprend à la fin du pas d258 et comprime à d836, sang 280. |
| +60 | Même trajectoire, compression à d827 | Deux détours à d282 et d304. Rupture à d336, Zoe reprend à d337. Décès à d816 sans compression. |

À +60 avec ordre, Victor est déjà en (24,33) à d61. La perte par cent
pas monte à 33, 53, 69, 89, 113, 132 puis 146 à d390 après de nouvelles
blessures. Sans ordre elle vaut 112 à d300 et reste à 112 jusqu’au soin.
Les combats divergent. Ces traces ne permettent pas d’attribuer chaque
changement de coup à une décision précise.

Le transfert laisse exactement un Tend, celui de Thomas, à la fin
du premier pas. Le test vérifie chaque pas jusqu’à la rupture et le
retour de Zoe dès la fin du même pas de simulation (le journal date
la rupture au début du pas). À d337, Zoe repart de (20,13) vers Victor
en (22,32). À d616 il tombe en (14,26), sang 292. À d711 Zoe arrive
au rendez-vous dépassé. La réservation automatique est alors libre un
pas, puis Zoe repart à d712. Ce cas existe aussi sans remplacement
(d438 puis d439 à +60) et dans la branche sauvée à +30 (d713 puis
d714). Il n’y a ni double réservation ni abandon au transfert.

À d815, tick 2000, Victor a encore 495 points de vie, 146 de sang
et une perte de 146. Zoe est en (17,29), toujours en Tend. Le débit
du tick 2000 épuise exactement le sang (combat.rs, tick_blood), puis
recompute_hp met la vie à zéro. La mort est observée au tick 2001.
L’ordre n’a pas bloqué le triage. Celui-ci n’a pas rattrapé le blessé
à temps. Aucun changement de règle médicale.

## Trois secondes pour lire à ×10

La pause automatique couvre notamment le raid et la chute d’un colon.
Elle ne réagit pas à la première plaie. Tom tombe après la fenêtre.
L’option existante **Options → Récits en solo → Revenir à ×1 pour les
choix à durée limitée**, désactivée par défaut, couvre maintenant le
premier remplacement possible pour le blessé de l’alerte. Le Worker
interrompt le lot accéléré à ce pas. Le triage et la marche continuent.
Le joueur peut reprendre sa vitesse sans nouveau ralentissement tant
que le même blessé reste prioritaire. Un choix déjà affiché au chargement
avec l’option active ne déclenche pas de retour à ×1.

Charger [le camp à 28 911](remplacement-avant.bin) en pause dans
Chromium, pause automatique désactivée pour isoler les réglages.
Lancer à ×10. Comme pour le [panier](rythme.md), démarrer la mesure au
premier rendu du bouton puis attendre trois secondes réelles, sans pas
scripté. Cliquer sur le bouton s’il est toujours proposé. Les ticks
sont les dernières lectures à l’écran, pas les ticks de commande.

| Option | Premier affichage | Lecture (ms) | Tentative | Résultat |
|---|---:|---:|---:|---|
| Non | 28 977 | 3013 | 30 792 | Bouton disparu, Tom mort |
| Oui | 28 918 | 3013 | 29 100 | Hugo confirmé à 29 112, compression après 609 ticks, rupture à 661 |
| Non | 29 006 | 3008 | 30 812 | Bouton disparu, Tom mort |
| Oui | 28 921 | 3027 | 29 102 | [Hugo confirmé à 29 115](remplacement-ralenti.jpg), compression après 591 ticks, fin à 771 |

Reprise à ×10 après chaque ordre. Une action en retard reste soumise à
la revalidation. Ces essais automatisés simulent une lecture de trois
secondes et ne mesurent pas la réaction de joueurs. Le réglage ne donne
aucune durée minimale sur les autres raids. Il ajoute une lecture
de l’urgence à chaque pas accéléré et, avant la première offre, une
lecture des secours si un blessé est prioritaire. Le coût des lectures
sur une grande colonie est inconnu.

Coopération rejouée avec le réglage enregistré sur les deux profils.
Même vitesse serveur, aucune pause ni proposition de reprise. Après
coupure et reconnexion du second, au tick 29 133 les deux voient Hugo,
296 ticks avant compression et retard nul.

Sur le complément, le seul changement Rust touche le banc de test.
Vérifications locales du banc forest_four, du format, de Clippy,
des builds WASM et client, du contrôle TypeScript client et des
721 tests client, dont deux nouveaux essais de lecture chronométrée.
