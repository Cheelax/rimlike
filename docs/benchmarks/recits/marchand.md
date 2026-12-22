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
