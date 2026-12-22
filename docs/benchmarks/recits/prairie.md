# Le vent des brandons

Essais locaux du 22 décembre 2026, Windows GNU 1.88.0, une compilation
à la fois. Aucun état de joueur réel.

## Deux camps joués dans Chromium

Globe 1, subdivision 4, jour 0. Le front naturel va de la prairie 20
(Orme) vers la prairie 964 (Aube), vers le nord. Deux contextes de
navigateur, deux propriétaires, un serveur persistant local et deux
salles. Cartes de test 64², graines 8 et 11 à K30, préparées au tick 601
avec un climat chaud (34 °C de base) et un temps clair. La variante
troupeau ajoute un lapin domestiqué chez Aube. Les choix sont faits dans
le panneau. L’horloge du globe avance de 160 s après le travail pour
franchir l’échéance de 150 s. Le temps local des cartes continue normalement.

| Ordres | Foyers initiaux Orme | Foyers initiaux Aube | Captures |
| --- | ---: | ---: | --- |
| Aucun | 2 | 2 | [Orme](prairie-idle-fin0.jpg) · [Aube](prairie-idle-fin1.jpg) |
| Marie creuse, Aube attend | 1 | 1 | [Orme](prairie-solo-fin0.jpg) · [Aube](prairie-solo-fin1.jpg) |
| Marie creuse, Alice rappelle le lapin | 1 | 0 | [Orme](prairie-herd-fin0.jpg) · [Aube](prairie-herd-fin1.jpg) |
| Marie creuse, Alice bat les braises, coupure en cours de travail | 1 | 0 | [Terre nue](prairie-cut-sortie0.jpg) · [Récit](prairie-cut-fin1.jpg) |

[Trajet de Marie](prairie-herd-choix0.jpg) · [Choix d’Alice](prairie-herd-choix1.jpg)

Le récit compte les foyers allumés à l’impact. L’indicateur de carte
suit les cases en feu à l’instant affiché, propagation comprise.
Après chaque partie, réouverture du fichier monde et comparaison du
registre. Le dernier essai redémarre aussi le serveur pendant les deux
sorties. Le test client prairie relit une copie prise avant la fermeture,
vérifie la présence du tick de fin, compte une seule commande interne
malgré le doublon et l’ordre du voisin, puis compare les deux récits.

## Fréquence

`pnpm --filter server exec tsx scripts/bench-prairie.ts` suit les
32 premières graines, 60 jours chacune. Deux propriétaires toujours
présents, première prairie avec voisin terrestre, vérification à chaque
heure du globe, impact simulé immédiatement au plafond prévu.
281 alertes en 1 920 jours de paire, soit une tous les 6,83 jours.
Première alerte dès le jour 0 pour 19 paires, au plus tard au jour 4.
Coût médian par appel 0,17 µs, p95 1,43 µs sur les moyennes par monde,
hors réseau, disque et simulation. Cette fréquence conditionnelle ne
mesure pas la présence simultanée de deux joueurs en conditions réelles.

## Propagation et coût

`cargo run -j1 --release -p sim-cli --example prairie`. Mêmes 48
graines par ligne, prairie 64², K30, 34 °C de base, ciel clair, quatre
directions, trois colons. 300 ticks de préparation puis 3 000 après
l’impact. Temps natifs des 3 300 ticks hors génération, lecture du reçu,
sauvegarde et réseau. « Cases » additionne le maximum du compteur de
cases enflammées par incendie sur chaque graine.

| Situation | Travaux achevés | Foyers | Cases | Pire carte | Morts | Médiane / p95 en µs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Sans front | — | 0 | 0 | 0 | 0 | 662 / 744 |
| Une volée après aide du voisin | — | 37 | 211 | 35 | 0 | 680 / 843 |
| Inaction | — | 71 | 324 | 39 | 0 | 691 / 1 082 |
| Coupe-feu local | 43 | 39 | 245 | 47 | 1 | 677 / 1 061 |
| Battue | 48 | 0 | 0 | 0 | 0 | 659 / 731 |

Au premier essai, un brandon brûlait encore 900 ticks. Même protocole,
729 cases sans action, 504 et deux morts avec l’aide du voisin, 537 et
un mort avec un coupe-feu local. Avec 120 ticks restants, la propagation
baisse en moyenne. Le pire feu local reste dangereux. Réduire les
foyers ne garantit pas la survie d’un pompier. Le travail échoue si le
site manque ou devient impraticable. Le banc force la tentative du
premier volontaire, même lorsque le bouton serait désactivé.

Le départ évite les zones, les piles, les bâtiments et les personnages
proches. La pluie, un raid ou un incendie existant empêchent l’impact.
Le rappel constate les bêtes à couvert à la fin de la sortie, puis elles
reprennent leur vie normale. La protection régionale reste acquise.
Prochaine mesure utile, suivre les blessures et les trajets de lutte sur
une saison complète avec des camps construits et des troupeaux dispersés.

## Rappeler la garde · 22 décembre 2026

### Décès sur af81522

Rejeu des 48 graines ci-dessus avec et sans coupe-feu. Un seul décès,
graine 1 avec coupe-feu. Le volontaire nº 1 (Louis) termine son travail
en (23,33) puis flâne. Au tick 1 721 il repart de (4,29), cette fois
comme pompier. Il passe par (12,24), (18,16), (23,10), (28,6), entre
en (28,5) au tick 2 294 et y reste sur une flamme de niveau 3. La
destination choisie au départ n’est plus sûre. Le moteur vérifiait
la cible à éteindre mais ne revérifiait pas le prochain pas.

De 2 300 à 2 570, 28 impacts de 36 points sans saignement. Les
blessures fusionnent au-delà de huit entrées. À 100 PV au tick 2 541,
le travail s’interrompt, puis une activité de soin apparaît au tick
2 542. La lutte reprend au plus tard au tick 2 551. À 2 561 il reste
28 PV, la brûlure suivante est fatale. Aucun déplacement hors des flammes
pendant cette interruption. La garde initiale avait bien abouti.
La variable TRACE active le relevé des déplacements, changements
d’activité, intensité et PV des disparus dans le banc court.

Après correction, les pompiers contournent les flammes et vérifient le
pas, y compris les diagonales. Si le poste prend lui-même feu, une
sortie adjacente libre permet de se dégager à pied. Aucun bonus de vie.
Sans intervention du joueur, sur les mêmes 48 graines, aucune perte
avec ou sans coupe-feu. Respectivement 43 et 0 travaux, 39 et 71 foyers,
212 et 312 cases cumulées (245 et 324 avant), pire carte 47 et 39.
Médiane et p95 sans trace en µs, 698 et 846 avec coupe-feu, 696 et
1 005 sans. Un succès sur ces graines ne garantit pas la survie ailleurs.

### Deux propriétaires dans Chromium

Serveur local persistant, deux contextes, cartes de prairie 64² à K30.
Sur le front 20 → 964, graines 8 et 11, Marie quitte le poste avant
achèvement. Alice termine sa bande de quatre cases. Le voisin voit
l’absence de protection amont. Le passage est accéléré de 160 s comme
dans le premier essai. [Sortie](repli-sortie.jpg) · [Retour](repli-retour.jpg)
· [Conséquence en aval](repli-aval.jpg).

Deuxième partie, front préparé après impact pour rejouer la situation
de Louis. Carte amont graine 1 chargée au tick 1 980, vent vers le sud,
trois cases dégagées et un foyer. Le bilan initial de l’aval est fixé
pour cet essai. Rappel par le bouton pendant la lutte. Louis se replie
à six cases du feu, tandis que Sarah et Marie voient leur route menacée.
Le récit d’Aube conserve la protection. [Trajet](repli-danger.jpg) ·
[Repli](repli-pompier.jpg) · [Travail conservé](repli-acquis.jpg).

Le test prairie coupe le serveur après diffusion du rappel et repart
du fichier déjà écrit. Il vérifie le refus de l’ordre du voisin, le
doublon du propriétaire, le bilan commun et l’absence de second départ.
Le test de parité compare les octets après double rappel au même tick,
restauration en mouvement et reprise du travail ordinaire.

### Saison en camps bâtis

`cargo run -j1 --release -p sim-cli --example prairie_season`.
Huit graines par ligne, 15 jours de 14 400 ticks, 64², 34 °C de base,
temps clair, mode paisible, trois lits, enceinte en bois avec portes,
stockage et ravitaillement quotidien de 24 repas. Quatre lapins domestiques
dispersés au départ et libres ensuite. Trois fronts imposés par carte
aux jours 0, 6 et 12, 300 ticks de préparation. Premier volontaire
disponible. Le rappel vise au plus un pompier par front, observé tous
les 30 ticks à quatre cases ou moins du feu. Six ordres en prairie,
cinq en savane. Les autres continuent la lutte.

| Biome et stratégie | Sorties réussies / 24 | Foyers | Blessures | Garde / lutte / repli (ticks) | ms par carte, médiane |
| --- | ---: | ---: | ---: | ---: | ---: |
| Prairie, sans garde | 0 | 32 | 4 | 0 / 11 378 / 64 | 195 |
| Prairie, coupe-feu | 6 | 29 | 9 | 1 794 / 14 932 / 119 | 194 |
| Prairie, rentrer les bêtes | 10 | 24 | 12 | 3 887 / 27 013 / 160 | 196 |
| Prairie, coupe-feu puis rappel | 5 | 32 | 32 | 1 495 / 43 063 / 4 273 | 194,5 |
| Savane, sans garde | 0 | 36 | 28 | 0 / 16 743 / 61 | 190 |
| Savane, coupe-feu | 2 | 32 | 24 | 598 / 24 032 / 155 | 201 |
| Savane, rentrer les bêtes | 6 | 28 | 1 | 2 392 / 13 385 / 16 | 193,5 |
| Savane, coupe-feu puis rappel | 3 | 33 | 17 | 1 196 / 23 663 / 4 066 | 199 |

Aucune perte parmi les 24 colons et 32 bêtes de départ par ligne.
Blessures = baisses de PV des colons ou du bétail sur une case en feu
aux ticks de combustion, y compris les expositions répétées. Ce relevé
peut manquer un feu éteint dans le même tick. Le temps de repli inclut
les dégagements immédiats et l’attente. Chronométrage natif avec relevés,
hors génération du camp. Le sol nu du camp limite les sites de coupe.
Les trajectoires divergent après chaque action. Sur cet échantillon,
rappeler systématiquement à quatre cases peut alourdir la lutte en
prairie. À comparer ensuite avec un rappel conditionné par une route
menacée et la présence d’un remplaçant, sur plus de graines.

## Qui prend le seau ? · 22 décembre 2026

### Les 32 baisses de PV contre 9

Sur les huit graines de prairie du banc précédent, les compteurs pris
dans burn_pawns confirment 32 impacts de brûlure sur les colons avec
rappel contre 9 en maintien. Répartition lutte / repli / autres activités
des colons : 15 / 2 / 15 contre 5 / 1 / 3. Aucun impact sur le bétail.
La sévérité brute vaut 384 contre 108. Elle précède la cicatrisation.

La graine 5 passe de 29 à 226 cases incendiées et de 0 à 27 impacts.
Avec rappel, 11 touchent des pompiers, un touche un colon en repli.
Les 15 autres surviennent en plein soin (activité 17). Au tick 174 840
le nº 28 est sur la case (42,2), déjà en feu. Du tick 174 850 au tick
174 910, les nº 1 et 28 y prennent chacun sept nouveaux impacts.
Le risque persiste quand le colon quitte la lutte pour soigner. Un
impact en repli peut aussi correspondre au dégagement automatique.
Les trajectoires divergent, on ne peut attribuer les 23 impacts
supplémentaires aux seuls pas du retour.

### Saison appariée

Même camp et calendrier que ci-dessus. Graines 1 à 32 par biome,
96 fronts par ligne. [Les 192 cartes](releve-saison.csv). Mode 4,
maintien après tentative de coupe-feu. Mode 8, même préparation puis
rappel à quatre cases. Mode 9, même préparation et maintien sauf si
l’aller expose au moins deux positions ou approche une flamme de
niveau 3, que le retour expose au plus une position et qu’un renfort
peut rejoindre le foyer avec au plus autant de positions exposées que
l’aller initial. Priorité au trajet le moins exposé puis au plus rapide
puis au plus petit numéro. Départ inclus, rayon d’une case. Consultation
tous les 30 ticks, au plus un ordre de lutte par front. Cette politique
de comparaison ne pilote jamais le jeu.

| Camp, décision | Ordres | Bandes | Foyers | Cases touchées | Lutte / repli / autre colon / bétail, impacts | Sévérité brute | Pertes colons / bêtes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Prairie, maintien | 0 | 21 | 114 | 869 | 24 / 7 / 7 / 0 | 456 | 3 / 0 |
| Prairie, rappel | 27 | 20 | 121 | 1 566 | 47 / 11 / 43 / 10 | 1 500 | 3 / 0 |
| Prairie, relève | 24 | 21 | 114 | 1 092 | 31 / 6 / 8 / 5 | 720 | 3 / 1 |
| Savane, maintien | 0 | 11 | 123 | 651 | 17 / 1 / 8 / 7 | 732 | 0 / 0 |
| Savane, rappel | 17 | 12 | 125 | 668 | 17 / 4 / 24 / 1 | 1 080 | 0 / 0 |
| Savane, relève | 15 | 14 | 118 | 821 | 19 / 2 / 11 / 1 | 588 | 0 / 0 |

Les pertes concernent les 96 colons et 128 lapins initiaux par ligne.
Les impacts incluent les arrivants de la colonie. La colonne autres du
CSV recense aussi les impacts hors colonie, exclus du tableau. Cases
touchées = allumages cumulés, propagation comprise, sans dédoublonner
un second feu au même endroit. En prairie 28, les trois colons de départ
meurent à satiété nulle aux ticks 37 296 et 39 592, sans brûlure, dans
les trois branches. En prairie 18 avec relève, le lapin nº 9 reste en
(45,30) du tick 10 700 au tick 10 740. Cinq impacts de niveau 3 lui
coûtent ses 150 PV. Aucune garantie de survie avec la relève.

Le maintien donne le moins d’impacts et de cases touchées dans les deux
biomes. La relève réduit la sévérité par rapport au rappel dans les deux
biomes et au maintien en savane, où elle laisse cependant brûler 170
cases de plus. Plusieurs mesures sont dominées par une seule graine.
Le temps clair imposé, les repas déposés et les camps préparés limitent
la portée de ces résultats. L’ancien compteur après tick manque un
impact en prairie avec rappel et un en savane avec maintien. TRACE=1
donne les détails par graine et les baisses de PV aux ticks où la carte
enregistre une brûlure, ainsi que les disparitions. Une baisse simultanée
ailleurs peut venir de la faim. Seuls les compteurs à la source attribuent
les impacts au feu.

### Trois décisions jouées dans Chromium

Serveur local persistant, deux contextes et propriétaires, même couple
Orme 20 et Aube 964, K30, 64², climat de base 34 °C. Front préparé
après impact vers le sud. En amont, graine 6, départ du coupe-feu au
tick 601 et allumage au tick 901. En aval, graine 11, bilan fixé à
un foyer pour isoler l’effet sur le registre. Aucun arrêt de l’horloge.

- Au tick de chargement 1 311, [comparaison du retour](releve-choix.jpg)
  puis [maintien](releve-maintien.jpg). Même départ et
  [rappel simple](releve-rappel.jpg) dans une autre partie.
- Au chargement 2 001, Nathan combat en (28,2). L’aperçu indique
  16 ticks acquis, une flamme de niveau 3 sur le bord du trajet,
  14,8 s pour rentrer et 0,4 s pour faire venir Adam nº 2, inactif.
  Adam nº 3 lutte déjà. [Relève](releve-releve.jpg) et
  [récit chez Aube](releve-aval.jpg). Les trois cases restent acquises.

Le test prairie envoie aussi l’ordre depuis le voisin, un doublon et
un rappel concurrent. Après réouverture du fichier, un seul échange,
même foyer et même bilan. La parité du processus natif et du WASM
compare les octets après double envoi et concurrence au même tick,
restauration et 600 ticks de marche et de lutte. Les durées affichées
supposent la carte inchangée. Un renfort engagé ailleurs entre le clic
et le lot peut manquer. Une route devenue dangereuse peut interrompre
l’intervention après l’échange.

### Coût du travail et du relevé

`cargo run -j1 --release -p sim-cli --example prairie_season`, sans
TRACE. Même bilan de jeu que le CSV. Chaque carte est chronométrée
après création du camp, observations et décisions comprises. Le p95
est la 31e durée triée sur 32. Le temps de repli inclut l’attente.
Les mesures excluent le réseau et le rendu.

| Biome et mode | Garde / lutte / repli (ticks) | Médiane (ms) | p95 (ms) |
| --- | ---: | ---: | ---: |
| Prairie 4 | 6 279 / 88 529 / 536 | 205 | 224 |
| Prairie 8 | 5 980 / 171 550 / 22 185 | 205 | 218 |
| Prairie 9 | 6 279 / 100 096 / 18 184 | 205 | 220 |
| Savane 4 | 3 289 / 61 722 / 268 | 210,5 | 244 |
| Savane 8 | 3 887 / 62 356 / 14 122 | 205,5 | 215 |
| Savane 9 | 4 186 / 77 098 / 10 578 | 207,5 | 222 |
