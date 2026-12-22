# La part du marchand

## Trois parties dans Chromium

À K = 1, sur 32 × 32, tracer au départ le stock (12,16)–(20,20) et le champ
(12,11)–(20,15). Les captures utilisent la simulation WASM au tick 28 920
chargée par le crochet solo de développement. Centrer sur le lieu de l’accord,
choisir dans le carnet, puis avancer les ticks jusqu’au retour. Les alertes
ordinaires de combat peuvent nécessiter de relancer le temps.

- Forêt tempérée, graine 2. [Offre de Basile](marchand/recolte-offre.jpg)
  et [refus sans dette](marchand/refus-journal.jpg).
- Même départ, accord de Hugo. [Échéance](marchand/recolte-accord.jpg),
  [bonne récolte](marchand/recolte-retour.jpg) et [paiement](marchand/recolte-journal.jpg).
- Toundra, graine 4. [Aucune récolte](marchand/penurie-retour.jpg),
  puis [remise négociée](marchand/penurie-journal.jpg).

## Campagne de sept jours

Lancer `cargo run --release -p sim-cli --example merchant` sur Windows GNU,
un job. Douze graines de 1 à 12 par biome, même installation, difficulté
par défaut. Aucun autre ordre. Toutes les 120 unités, consulter le carnet.
Répondre à la première offre uniquement. En cas d’accord, payer dès le retour
si possible, sinon négocier ou rompre. Le témoin utilise ce même exemple sur
1e6bae2 sans le nouveau récit. Les couples donnent colonies vivantes et nombre
total de colons vivants en fin de partie, arrivants compris.

| Biome | Offres | Témoin | Refus | Accord | Paiements / remises / ruptures |
|---|---:|---:|---:|---:|---:|
| Forêt tempérée | 12 | 11 / 41 | 11 / 41 | 11 / 41 | 10 / 1 / 1 |
| Désert | 12 | 12 / 40 | 12 / 40 | 12 / 43 | 12 / 0 / 0 |
| Toundra | 6 | 0 / 0 | 0 / 0 | 1 / 1 | 0 / 6 / 0 |

30 offres sur 36 camps. Sur les 30 accords, 60 repas déposés et 132 légumes
prélevés. Gain nominal de Guilde de 5 par paiement, perte de 2 par remise
ou de 6 par rupture. La réputation reste bornée. Le seuil de négociation
est fixé à moins de deux cases récoltées, soit moins de douze légumes.
Le stock peut avoir servi entre-temps. Sans récolte, le camp reste libre
de payer sur ses anciennes réserves.

Pour 3 628 800 ticks par politique, temps cumulé des trois biomes en release
hors compilation, avec lecture du carnet et sorties du programme, sur un
passage local. Témoin 2,35 s puis 2,36 s, refus 2,43 s, accord 2,50 s.
Les trajectoires et le nombre de survivants diffèrent. Ces durées donnent
un ordre de grandeur, sans isoler le coût du code. L’échantillon ne mesure
ni une stratégie de survie complète en toundra ni la fréquence sur le globe
à K = 30. La page occupe le carnet pendant deux jours, soit quatre heures à
cette échelle. Une suite utile serait de garder les contrats dans un volet
consultable pendant les autres récits.

## Contrats du carnet

À partir de la v18, le bouton **Contrats · Basile** reste sous la carte.
Une fois le marché accepté, le carnet tire ses autres pages normalement.
Le rappel change au retour, sans pause ni changement de page. Le volet
propose un lien vers le récit en cours. Les deux délais continuent de courir.

### Même départ aux deux échelles

Lancer `cargo run --release -p sim-cli --example merchant -- --contracts`.
Même carte, mêmes zones et graines 1 à 12 par biome. Accepter la première
offre observée au plus tard au troisième jour, puis ne rien choisir.
Observer le carnet toutes les 120 unités (2 s à ×1) pendant deux jours.
Chaque ligne donne K, biome, graine, tick de l’accord, nombre de séries
distinctes observées pendant la dette, délai du premier autre récit en
ticks, délai du retour et présence d’un récit à ce moment.

| K | Biome | Accords / 12 | Autres récits | Premier récit à ×1, min–max | Récit au retour |
|---|---|---:|---:|---:|---:|
| 1 | Forêt tempérée | 12 | 41 | 2–122 s | 1 |
| 1 | Désert | 12 | 42 | 40–142 s | 2 |
| 1 | Toundra | 6 | 19 | 62–152 s | 2 |
| 30 | Forêt tempérée | 12 | 50 | 62 s | 0 |
| 30 | Désert | 12 | 50 | 62 s | 0 |
| 30 | Toundra | 12 | 48 | 62 s | 0 |

Les 66 accords ont tous laissé place à un autre récit. Médiane 62 s
aux deux échelles, à 2 s près. Une dispute peut arriver avant la fin
du repos. Basile revient au pas prévu, après 28 800 ou 864 000 ticks
(8 min ou 4 h à ×1). Le délai de réponse reste de 4 200 ticks (70 s).
Aucune deuxième offre pendant la dette. Le témoin v17 réservait la page
pendant tout ce temps. Les six absences d’offre à K1 limitent la
comparaison directe en toundra. Ce test local ne mesure pas le globe.

### Partie jouée dans Chromium

Forêt tempérée, graine 2, K1 et zones du test ci-dessus. Charger le
snapshot de l’offre au tick 28 920 avec le crochet de développement,
cliquer dans le carnet et avancer entre les décisions. La sauvegarde
`crates/sim/tests/fixtures/debt-v17.bin` provient du même départ sur
8965821, juste après acceptation au tick 28 921.

1. [Consulter le contrat](marchand/contrat.jpg) signé avec Hugo.
2. À 32 640, [finir la mouture](marchand/rencontre.jpg) avec Louis.
3. Relancer à ×1 au tick 57 700. [Basile revient](marchand/rappel.jpg)
   pendant « Le repas des absents ». Au tick 57 788, le temps tourne
   toujours. Pause manuelle pour les captures.
4. [Ouvrir les deux choix de Basile](marchand/choix.jpg) et payer.
   Le stock passe de 194 à 188 légumes, la Guilde gagne cinq points.
5. [Retrouver les deux choix de Louis](marchand/suite.jpg) et choisir
   « Sculpter des couverts ». La promesse figure une fois dans le journal.

### Coût du suivi

Même campagne de sept jours à K1 que ci-dessus, sans argument, release
Windows GNU, un job, hors compilation. Sur 8965821 puis v18, les 36 parties
avec accord passent de 2,51 à 2,65 s (+5,2 %), celles avec refus de
2,37 à 2,53 s (+6,9 %). Les résultats de survie et les 22 paiements,
7 remises et 1 rupture sont inchangés. Un seul passage par version,
lecture des pages et sorties incluses. La variation comparable du témoin
refus et les trajectoires différentes empêchent d’isoler le coût par tick.

### Délai de Basile

Chromium 143 sous Windows, forêt tempérée 32 × 32, graine 2, mêmes zones.
Accepter le premier accord en sondant tous les 120 ticks (28 920 à K1,
246 000 à K30). À K1, choisir aussi la première option à 32 640.
Les durées ci-dessous sont les arrondis à la seconde supérieure au début
de chaque phase. Le premier pas a déjà consommé un tick.

| Échelle | Retour à ×1 | Retour à ×10 | Réponse à ×1 | Réponse à ×10 |
|---|---:|---:|---:|---:|
| K1 | 8 min | 48 s | 70 s | 7 s |
| K30 | 4 h | 24 min | 70 s | 7 s |

Les sauvegardes WASM chargées via `loadSnapshot` évitent d’attendre quatre
heures. Pour chaque vitesse et échelle, vérifier la progression, la stabilité
du tick et du texte en [pause](marchand/delai-pause.jpg), puis la reprise.
En repartant à 600 ticks de l’expiration, le bouton disparaît sans clic dans
les quatre cas. Le HUD relit le décompte toutes les 500 ms. Un changement
de phase ou la fin du contrat se voit dès la trame reçue. Aucune horloge
locale ne prolonge le décompte en l’absence de trames.

À K1, sauvegarder à 56 520, avancer à 57 670 [avant le retour](marchand/delai-retour.jpg)
et reprendre à ×1. À 57 748, [le récit reste ouvert](marchand/delai-reponse.jpg)
et il reste 4 172 ticks pour répondre. Un clic [ouvre le contrat](marchand/delai-choix.jpg).
Honorer la promesse laisse 188 légumes sur 194 et [les deux choix de Louis](marchand/delai-suite.jpg).
Recharger la sauvegarde locale rétablit les 1 200 ticks du trajet, soit 20 s à ×1.

En salle locale à ×1, rouvrir le snapshot du tick 57 720 ou 1 110 000.
Connecter un deuxième navigateur, interrompre sa connexion TCP puis attendre
son retour par le snapshot de l’hôte. Après reconnexion à [K1](marchand/delai-multi1.jpg),
les deux joueurs lisent 1 min 5 s aux ticks 58 058 et 58 064. À
[K30](marchand/delai-multi30.jpg), ils lisent tous deux 1 min 7 s au tick
1 110 236 (3 964 ticks restants). Les captures montrent les choix ouverts quelques secondes plus tard. Dans les deux salles, le second joueur
paie et le bouton disparaît chez les deux. Ces essais utilisent deux contextes
Chromium sur le même poste, sans serveur distant.

## Entraide entre colonies du globe

Essai local du 22 décembre 2026 sous Chromium, deux contextes distincts,
deux propriétaires et deux salles WebSocket. Aube (case 4) reprend
la dette v17 à K1 avec un dépôt vidé pour l’essai. Orme (case 5)
dispose de 14 légumes. Globe de graine 1, subdivision 2, trajet de
44 heures de jeu, relais toutes les 300 ms. Seule l’horloge du globe
est accélérée pour les captures. À K30 ordinaire la même route prendrait
3 h 40 réelles, à comparer aux 4 h avant retour puis 70 s de réponse.

- À 136 ms par heure du globe, [Aube demande six légumes](marchand/fast-ask.jpg).
  [Orme décide](marchand/fast-send.jpg) et [la caravane part](marchand/fast-trip.jpg).
  Après livraison, [Aube en a six et garde le choix](marchand/fast-0.jpg),
  [Orme en conserve huit](marchand/fast-1.jpg).
- À 455 ms par heure, la dette est avancée avant ouverture. [Orme choisit
  trois malgré le délai](marchand/late-send.jpg). Après expiration,
  [Aube reçoit trois légumes](marchand/late-0.jpg), [Orme en garde onze](marchand/late-1.jpg).
  Le total reste de quatorze dans chaque essai.

Le test `mutual-aid.test.ts` emploie le serveur local et le WASM, deux
ordres concurrents, une coupure, deux reprises depuis le disque et une
fausse confirmation. Il vérifie les stocks relus. La parité du reçu est
testée entre le processus natif et le WASM. Le fuzz existant a exercé
720 000 commandes joueur (3 × 40 000 ticks à 6 ordres par tick).
L’ordre interne 34 a ses propres tests et ne fait pas partie de ce tirage.

Mesures Windows GNU, Rust 1.88.0, release, même poste. Médiane de cinq
paires alternées avec `rimlike-sim bench --size 128 --ticks 20000`.

| Scénario | 6094250 (ticks/s) | Entraide (ticks/s) | Écart |
| --- | ---: | ---: | ---: |
| Vide | 1 773 317 | 1 759 572 | −0,8 % |
| Démonstration | 878 233 | 861 505 | −1,9 % |
| Démonstration + 12 | 204 338 | 202 213 | −1,0 % |

Ces séquences courtes (10 à 101 ms) mesurent le moteur hors transfert.
Elles ne mesurent ni la charge réseau ni le coût des écritures disque.
