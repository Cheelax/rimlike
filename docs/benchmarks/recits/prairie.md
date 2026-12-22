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
