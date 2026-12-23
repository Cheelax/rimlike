# Après le combat · 23 décembre 2026

[Choix sur la carte](merci-choix.jpg) · [Marche](merci-marche.jpg) ·
[Au contact](merci-duo.jpg) · [Merci](merci-oui.jpg) · [Journal](merci-journal.jpg) ·
[Épingle](merci-album.jpg) · [Repos](merci-repos.jpg) · [Refus](merci-refus.jpg)

Une seule page par camp. Le moteur retient pour chaque patient la dernière
compression sur plaie qui saigne, même en triage automatique. Il ne déduit
rien de la réservation, du transport, du pansement final ou du prénom.
Le geste ne prouve pas que le patient serait mort sans lui.

Pendant deux jours, chaque seconde à ×1, le premier duo admissible dans
l’ordre des gestes peut ouvrir la page. Deux colons présents, debout, sans
plaie ni maladie, libres ou en bavardage ou marche autonome, sans charge,
faim ≥ 11 % et repos ≥ 30 %. Ni feu ni pillard ni autre colon à terre ou
en hémorragie. Trajet vers une case voisine de 48 pas au plus.

La réponse reste possible au plus 30 secondes à ×1. Le premier choix
valide gagne. Laisser souffler préserve les activités sans prime de repos.
Une opinion négative du secouriste entraîne un refus. Sinon il attend
le patient et tous deux consacrent 240 ticks au contact avant le gain
de 8 points chacun, dans les limites usuelles de l’opinion. Une urgence,
un nouvel ordre incompatible ou un absent coupe la scène. Seule la fin
heureuse donne les deux notes personnelles et le souvenir illustré.
Les épingles restent locales. En solo, sauvegarder après avoir épinglé.

## Occasions naturelles

64 cartes 64 × 64 à K1, graines 1 à 32 dans chaque biome. Six jours
maximum, aucun raid forcé. Stockage 5 × 5 et culture 4 × 4 au départ,
cueillette sur la carte tous les 1 800 ticks. Les trois branches repartent
du même snapshot à l’ouverture, gestion identique, réponse après 42 ticks
ou silence, lecture après 1 802 ticks. [Résultats WASM](retrouvailles.csv)
et [script](retrouvailles.mjs). Les phases suivent [le protocole](../../protocol.md).

| Biome | Pillards observés | Offres | Merci | Refus | Interruption après accord |
|---|---:|---:|---:|---:|---:|
| Forêt | 31 | 16 | 11 | 3 | 2 |
| Désert | 32 | 1 | 1 | 0 | 0 |

17 choix de repos aboutissent sans occupation. Sans réponse, 8 délais
expirent et 9 scènes s’interrompent. D13 est la seule offre en désert.
Le témoin sans aucun ordre pendant six jours ne donne aucune offre ni
compression et aucun survivant sur ces mêmes 64 cartes. Ce résultat dépend
de la gestion, du biome et de K. Il ne mesure pas une fréquence en production.

## Raid au premier pas

[Résultats natifs](retrouvailles-raids.csv), mêmes graines et dimensions,
sans autre gestion, horizon de deux jours ou première offre. La colonne
duo_hors_raid indique au moins une observation de la paire vivante hors
raid ou une offre. Sur 64 départs, 14 sans compression, 4 sans duo observé
hors raid après compression, 5 sans disponibilité commune malgré cette
observation. Les 41 autres ouvrent la page, 23 en forêt et 18 en désert.

Après 42 ticks, 25 rencontres aboutissent, 13 sont refusées et 3
interrompues. Coût cumulé en fins de pas avec activité 47 pour les deux
colons, 478 à 2 268 pour les réussites, moyenne 1 080,72. Le dernier
pas libère les deux colons. Les interruptions coûtent 2 508 au total.
Repos et silence ne réservent aucun temps. Sans réponse, 35 expirations
et 6 interruptions. À l’offre, le snapshot gagne 45 à 51 octets face
au même état dont on retire uniquement la mémoire. Pas de mesure CPU.

## Relève et repli

[Entrées du rendez-vous](rendez-vous.md), empreintes initiales vérifiées
contre triage.csv. Les modes 0, 1, 2 sont sans soutien supplémentaire,
soutien direct et repli. En F4 +60 après remplacement, Zoe comprime Victor
à d780. Après décision à d822, Thomas arrête le sang de Zoe à d2681,
d2629 ou d1154. Trois survivants sans offre sur les 28 800 pas suivants.
À d9822 Victor est toujours à terre et les trois jauges de nourriture
sont à 40 517 sur un million. En F17 +30, décision à d504, Thomas
comprime Zoe à d764 ou d771 en soutien. Dans les trois modes, un seul
survivant et aucune scène. Les compressions répétées ne créent pas
plusieurs pages.

Ajouter à d5000 sur les trois branches F4 une cueillette du carré
(16,16) à (47,47). Les lignes baies donnent le délai depuis d5001.

| Soutien | Offre à d | Patient et secouriste | Rencontre à +42 | Occupation |
|---|---:|---|---|---:|
| Aucun | 21016 | Victor et Zoe | Merci | 998 |
| Direct | 10936 | Zoe et Thomas | [Merci](merci-soutien.jpg) | 756 |
| Repli | 10936 | Zoe et Thomas | [Interruption](merci-repli.jpg) après 216 ticks ensemble | 1760 |

## Reproduire sous Windows

Préparer AID_DIR avec F4-60.bin et F17-30.bin selon [triage](triage.md).
Définir REUNION_NATURAL à 1 pour inclure les témoins inactifs et
REUNION_DIR sur un dossier existant pour exporter les offres. Exécuter
chaque commande après la précédente, avec CARGO_BUILD_JOBS à 1.

    cargo test -p sim --lib reunion
    cargo test -p sim --lib reunion_cohort -- --ignored --nocapture
    corepack pnpm build:wasm
    node docs/benchmarks/recits/retrouvailles.mjs
    cargo build --release -p sim-host
    corepack pnpm --filter client test
    corepack pnpm --filter client dev

Chromium 159, 1540 × 950, SwiftShader, solo en pause. Charger les octets
par window.__rimlike.loadSnapshot, cliquer sur « Voir le duo » puis sur
le choix. F4.bin à 5641, avancer avec rpc("step", n) de 60, 310 puis
300 ticks pour la marche, le contact et la fin. Ouvrir le souvenir,
sélectionner la carte, épingler, retourner au journal et sauvegarder.
L’épingle locale contient seulement [[62,36,35,1,3]]. Reprendre F4
pour laisser souffler, F12 pour le refus, puis baies-1 et baies-2
à 12121 avec 42 ticks avant le clic et 1260 ensuite. Ces lectures
pilotées ne mesurent pas la réactivité humaine.

Le test de reprise v42 ne reconstitue pas de secouriste pour une plaie
déjà comprimée. Les trois entrées de raid et leurs durées restent
identiques. Seule l’empreinte finale raid-hold change, de 50282b580f8f9631
à fc0ad0883cb2edc3. Retirer la mémoire en attente dans le test rend
l’ancienne empreinte. Les tests de parité comparent les snapshots en
marche et au contact. Deux clients WebSocket émettent des choix opposés,
le second se reconnecte et les états sont comparés octet pour octet.
