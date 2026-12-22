# De la dépouille à la viande

**Hugo gagne 750 ticks sur la cuisine automatique**, au prix de sa recherche
interrompue. La viande tombe au sol. Le jeu ne crédite aucun repas fictif.

| Avant, même sauvegarde | Choix et trajets |
| --- | --- |
| ![Avant la mission](depecage-avant.png) | ![Travail de Hugo et distances](depecage-choix.png) |
| **Transport** | **Résultat au poste** |
| ![Hugo rapporte le cerf](depecage-transport.png) | ![Quantités produites](depecage-resultat.png) |

## Rejouer dans Chromium

Charger la [prairie 2](../../../crates/sim/tests/fixtures/butcher-2.bin)
en solo selon le [parcours rapide](rapide.md). La stratégie foyer sans lieu,
avec relève, a atteint 102 000. Arrêter ici les ordres scriptés.
Empreinte initiale `361eba198813fe15`. La pause manuelle sert aux captures.
Le panneau ne suspend jamais le jeu.

Cliquer sur « Suivre le dépeçage », « Voir la prise », « Confier à Hugo ».
La recherche attendra. Il part pour (3, 13), à 53 pas. Au pas 103 088 il
ramasse la dépouille. Le trajet de retour prévu est de 53 pas vers le poste
(37, 23). Le travail au poste commence à 104 080. Au pas achevé 104 222
(`fa4421d992f6848a`), le journal du tick interne 104 221 confirme 12 viandes
et 3 cuirs. Sans intervention, début de mission automatique à 102 811 et fin
à 104 972. À 105 600, empreintes `12f0047acd58fab7` sans ordre et
`1b2aa7b76d0fb319` avec mission.

Une mission explicite par camp, en plus de la cuisine autonome. L’aperçu
examine la première pile libre par identifiant, six postes et six candidats
au plus. Il ne garantit pas la meilleure solution. Un poste ou un travail
qui change invalide le choix. L’ordre ne s’applique qu’au prochain tick.
Annuler repose la charge et libère le poste. La cuisine automatique peut
reprendre dès le tick suivant. Ni la prise ni le trajet ne garantissent un
repas. Un raid, un feu, un blessé ou une urgence du cuisinier peuvent
interrompre le travail. La fiche signale aussi les travaux automatiques.

## Gabriel mange des légumes

[Désert 25](penurie.md), même [sauvegarde](../../../crates/sim/tests/fixtures/relief-25.bin)
à 31 200, empreinte `509485697f78fa9c`. Aucun autre ordre après le choix.
Le silence n’envoie même pas « Garder les tâches ». Les trois points de
contrôle concordent entre Rust et Chromium.

| Choix | 43 200 | 57 600 | 72 000 |
| --- | --- | --- | --- |
| Silence | 37c622ea5ce8a5e5 | 052282aed9eab74c | 3678322305fb0839 |
| Marquer le cerf 90 | c66fe21d9e8a5bf9 | 46aa40cdf7d442bd | fe06540c56180672 |
| Confier à Lucas | 0b3ce663e388a4e2 | 863a7d6236f644cb | 7600a53dd4b3867f |

- **Silence.** Lucas se couche à 31 953. Archers à 32 348. Gabriel finit sa
  crise à 33 600, se défend à 33 674. Emma part le soigner à 34 104.
  Il tombe à 34 701 et meurt à 34 777, avec 1 PV et aucun progrès du soin
  au tick précédent.
- **Chasser.** Le marquage laisse le choix au moteur. Lucas commence à poursuivre le cerf
  à 31 228 lors de la recherche de travail. À 32 348 le raid est un siège.
  Le pillard déclenche un piège à 34 840 et meurt à 35 801. Emma récolte
  à partir de 35 804. Gabriel dort puis réserve la pile 107 de six légumes
  en (31, 28). Il mange à 37 328 avec 202 PV. Aucune bête abattue avant ce
  repas. À 43 200 il a 396 PV, à 57 600 seulement 133 et la faim à zéro.
  À 61 320 il va manger la pile 110 de légumes avec 1 PV. Mort de faim au
  pas suivant, 61 321.
- **Relève.** Lucas part dès 31 201, soit 27 ticks plus tôt. Le repos passe
  sous 250 ‰ à 31 953. La mission s’interrompt, le marquage demeure.
  Emma chasse brièvement à 31 979. Archers à 32 348. Gabriel se défend à
  33 618, a encore 113 PV à 33 737 et meurt à 33 738 en combat.

Ces trajectoires modifient l’ordre des actions et des tirages avant le raid.
Le test ne permet pas d’attribuer le siège à un tirage isolé. Dans les trois
cas Emma et Lucas finissent avec une nouvelle recrue, respectivement Nathan,
Tom et Antoine. Le marquage a prolongé la vie de Gabriel sans le sauver à terme.

## Les deux pertes de la relève

Le [banc précédent](releve.md) a perdu deux lignes, toutes deux désert 3
avec lieu. Les stratégies produisent la même trajectoire, 3 survivants sans
relève (`2e28a05273600cf0`) et 0 avec (`349ed18c84587aaf`).

Sans relève, lapin à 31 810. Julia part le chercher à 31 812, le ramasse à
32 218, craque à 32 850. Pendant la charge de 33 083, Laura dort
puis combat avec Tom. Le pillard meurt à 35 501. Laura reprend le dépeçage
à 39 829. Tom meurt de faim à 46 621. Le camp survit.

Avec relève, Julia part à 28 201 pour Tom. Lapins à 29 532 et 30 309.
Elle dépèce le premier à 31 023. Tom mange à 31 845. Julia porte le second
à 32 969. Laura craque à 33 025 et la charge de 33 083 oblige Julia à
lâcher la prise. Laura combat à 33 728, tombe à 34 501 et meurt à 34 801
avant les soins de Tom. Tom reprend le travail à 34 803 et lâche la charge
en crise à 36 803. Les crises interrompent encore Julia à 42 919, 46 942,
51 022 et 55 035. Tom et Julia meurent de faim à 57 597 et 59 249.

La dépouille est bien reposée et peut être reprise. Aucun doublon, gain
fictif ou blocage persistant de réservation observé. La perte est réelle,
sans défaut de relève établi. Aucun traitement par graine ni modification
des crises. Dans ce cas précis les missions supplémentaires aux lots de
600 ticks ne sauvent pas le camp.

## Campagnes et coût

Windows GNU 1.88, release, un job. Graines 1 à 12, 64 × 64, K = 1,
120 000 ticks, deux stratégies avec et sans lieu. À chaque lot de 600 ticks,
la troisième politique confie le dépeçage si possible, sinon accepte la
relève faisable. La gestion suivante s’adapte à l’état. Le banc rejoue
les ordres trois fois et compare les snapshots. Temps du sim seul, somme
des médianes par partie en ms, autres travaux locaux en cours.

| Biome | Sans ordre supplémentaire, camps / colons | Avant → après (ms) | Relève, camps / colons | Avec dépeçage, camps / colons | Missions |
| --- | --- | --- | --- | --- | --- |
| Prairie | 38 / 158 | 4 334 → 4 689 | 38 / 157 | 38 / 157 | 10 |
| Forêt | 44 / 192 | 5 665 → 5 681 | 44 / 194 | 44 / 193 | 24 |
| Désert | 40 / 166 | 5 650 → 5 132 | 38 / 168 | 38 / 168 | 18 |

Les 144 empreintes sans ordre supplémentaire sont identiques avant/après,
15,65 s puis 15,50 s (−0,9 %, dispersion importante entre biomes).
Les 144 avec seule relève reproduisent aussi le relevé précédent.
52 missions sur 40 parties modifiées. Les mêmes 120 camps survivent, avec
518 colons contre 519. La stratégie mixte change aussi le nombre de relèves
(50 contre 48). Ni ces paires ni les stratégies identiques ne constituent
des essais indépendants. Aucun bénéfice de survie démontré.

[Base](depecage-base.csv) · [Témoin](depecage-temoin.csv) ·
[Relève](depecage-releve.csv) · [Missions](depecage-missions.csv)

Deux clients Chromium dans une salle locale séparée, graine 25, K = 1.
Après coupure de la connexion invitée et reconnexion automatique,
deux joueurs des deux côtés et `cdf244edecc501ff` au tick 186.
Le test relief.test.ts couvre la coupure pendant la mission avec deux
clients WASM, un vrai serveur et deux ordres concurrents.

## Reproduire

```powershell
cargo test -j1 -p sim --lib desert_intervention -- --nocapture
cargo test -j1 -p sim --lib butchery
cargo build -j1 --release -p sim-cli
target/release/rimlike-sim disputes --lieu
target/release/rimlike-sim disputes --releve
target/release/rimlike-sim disputes --depecage
```

Pour exporter les scènes avant décision, définir RIMLIKE_EXPORT sur un
dossier existant avant la dernière commande. Le nom donne biome, graine,
foyer, lieu, tick et travail quitté. Pour la prairie, 5-2-true-false-102000-24.bin.
