# Faut-il attendre dehors ?

**Sur 14 invitations acceptées, le départ décalé évite 1 576 ticks
d’attente dans l’abri.** Le premier arrivé attend sur sa case de départ
pendant la différence estimée des marches. La pièce ajoute 6 °C.
L’excès cumulé des deux participants baisse de 94 560 unités par rapport au
départ immédiat, sans changer la durée de travail, le nombre de cases
parcourues ni le temps au-dessus du seuil. Par rapport à la poursuite
des activités, la coordination reste plus chaude en cumul sur 900 ticks.
Le repos commun ne refroidit pas la pièce après les six secondes.

| Série sur six jours | Cartes > 32 °C | Tirages | Duo consentant / négatif | Invitations | Refus | Arrêts en cours | Pauses complètes |
|---|---:|---:|---:|---:|---:|---:|---:|
| K1 printemps | 12 | 188 | 4 / 1 | 1 | 1 | 0 | 0 |
| K1 pic | 32 | 184 | 27 / 6 | 6 | 0 | 1 | 5 |
| K30 printemps | 12 | 378 | 8 / 2 | 2 | 0 | 0 | 2 |
| K30 pic | 31 | 360 | 28 / 4 | 7 | 1 | 0 | 6 |

Les issues correspondent à l’invitation au premier tick disponible.
On ne compte pas les rejeux en double. Toutes les cartes ont eu un
intérieur à un moment donné. Le calendrier du carnet produit davantage
de tirages à K30. Seize ouvertures ne permettent pas d’en déduire une
fréquence générale.

| Série | Page récente | Trop frais | Pas encore d’intérieur | Alerte | Moins de deux libres | Places ou accès |
|---|---:|---:|---:|---:|---:|---:|
| K1 printemps | 2 | 180 | 0 | 0 | 1 | 0 |
| K1 pic | 7 | 118 | 0 | 3 | 13 | 10 |
| K30 printemps | 7 | 360 | 0 | 0 | 0 | 1 |
| K30 pic | 18 | 220 | 8 | 27 | 39 | 16 |

Aux 53 tirages avec trop peu de colons disponibles, les 156 observations
individuelles comptent 91 blessés, 30 colons ayant faim et deux charges
en main. Ces états se recouvrent. Aux 30 alertes, 78 des 88 observations
signalent la famine. Changer de partenaire n’aurait pas levé ces obstacles.
Le décalage vise les attentes constatées chez les duos consentants.

## Effets à 900 ticks

Cumuls sur les mêmes 28 participants aux 14 départs, interruption comprise.

| Choix | Excès | Ticks chauds | Marche vers l’abri | Attente dehors / dedans | Travail |
|---|---:|---:|---:|---:|---:|
| Continuer | 517 220 | 24 632 | 0 | 0 / 0 | 13 |
| Immédiat | 689 578 | 16 134 | 7 468 | 0 / 1 576 | 13 |
| Décalé | 595 018 | 16 134 | 7 468 | 1 576 / 0 | 13 |

Les 13 ticks de travail sont ceux de Hugo. Le coût en production est
plus visible dans les cas préparés. Le gain de repos est de 60 000
par colon pour les 13 succès. Onze duos gagnent 6 d’avis chacun,
Camille et Lucas ainsi que Maxime et Clara restent au plafond de 100.
Lea et Arthur restent au-dessus de 32 °C pendant les 900 ticks à K1.
Leur excès diminue quand même. Theo et Eva s’arrêtent quand la chaleur
retombe après 159 ticks de repos commun. Aucun bonus ni souvenir,
malgré un écart ultérieur de +4 d’avis au tick 900. Les refus d’Arthur
et Sophie au printemps K1 (−4) et de Camille et Nathan au pic K30 (−14)
ne consomment aucun tick de marche dédiée.

Exemple à K30, graine 3065882319, tick 1 128 860. L’abri est à 42,1 °C
contre 36,1 °C dehors. Les deux colons restent engagés 592 ticks.

| Colon | Marche | Attente déplacée | Excès témoin / immédiat / décalé | Repos initial / témoin / décalé |
|---|---:|---:|---:|---:|
| Arthur | 117 | 115 | 36 900 / 43 020 / 36 120 | 879 248 / 877 868 / 937 868 |
| Sophie | 232 | 0 | 36 900 / 32 100 / 32 100 | 878 994 / 877 614 / 937 614 |

## Protocole

Même [échantillon du globe](../../../../crates/sim/tests/fixtures/shade-climates.csv)
que dans [Trajectoires](trajectoires.md), les 32 lignes du biome 6.
On fixe le calendrier au premier tick. La courbe annuelle du moteur
atteint son maximum au jour 15 sur 60 et toutes les amplitudes sont positives.
La fenêtre chaude commence la veille du sommet, au jour 14. Le témoin
commence au jour 0 du printemps. Aucun tri sur la météo, la survie ou
les récits obtenus. Chaque colonie démarre neuve, sur 32 × 32, avec
sa graine, sa moyenne et son amplitude propres. Le même script ordonne
culture, stockage, récolte, coupe et construction d’un abri à deux places.
Aucune intervention ensuite. Les pages expirent sans réponse dans la campagne.

Premier passage de trois jours par période et par échelle, soit 43 200 ou
1 296 000 ticks. Aucune invitation à K1. À K30, deux dans la période
chaude, une acceptée et une refusée en rejeu. Pour observer aussi K1,
on prolonge **les quatre séries** à six jours, J0–5 et J14–19 inclus.
Les trois premiers jours y sont inclus une seule fois. La fin de la fenêtre
chaude descend à 914 millièmes du maximum de l’amplitude saisonnière.
On compare donc des débuts de partie, sans simuler les mois précédents.

## Lecture des traces

[Une ligne par carte et période](cartes.csv). Le compteur serial suit
les numéros du carnet, y compris les pages prioritaires. On compte les
occasions au tirage pondéré lui-même, après les priorités du carnet.
Classement exclusif dans cet ordre : page récente, température ≤ 32 °C,
aucun intérieur, sécurité du camp, moins de deux colons disponibles,
aucune paire de places avec deux chemins dans les bornes, puis duo
accessible à avis négatif ou consentant. Ce sont les deux premiers colons
admissibles du moteur. Un même duo peut se présenter à plusieurs tirages.
Les compteurs de chaleur extérieure excluent le premier tick des ordres.

[Chaque colon avant et après](colons.csv). À chaque ouverture on recharge
les mêmes octets et on joue 900 ticks avec la poursuite des activités (1),
l’invitation immédiate (0) et, si proposée, la coordination (2).
Les cases comptent les changements de case pendant toute la fenêtre.
Les quatre durées en ticks sont l’attente au départ, la marche, l’attente
au siège puis le repos commun. Le reste de la fenêtre inclut la reprise.
Le ressenti est évalué avant le déplacement. L’excès additionne les
dixièmes de degré au-dessus de 32 °C par tick. Le jeu applique un malus
d’humeur au franchissement, sans dégâts proportionnels à cette somme.
Le travail compte les ticks aux emplois 2–5, 8–11, 18, 20, 21, 24 et 30
comme dans l’audit précédent. Il ne mesure pas les objets produits.

## Cas préparés

Les sauvegardes v52 shade1 et shade30 de Jules et Clara sont séparées des
campagnes. La coupe était en cours. Les marches durent 97 et 128 ticks.
Avec la coordination, Jules attend ses 31 ticks dehors et son excès baisse
de 1 860 aux deux échelles. Les deux restent engagés 488 ticks, dont
360 ensemble. À K1, ils travaillent ensuite 412 ticks chacun contre 636
et 596 chez les témoins. À K30, 412 contre 900 chacun. Le gain de repos
est de 60 000 par rapport au témoin. Le +6 d’avis est le versement réel.
À K1 le témoin gagne aussi 4 par conversation. Les fiches personnelles
retiennent chaque siège et le nom du partenaire. L’album situe l’abri
au premier siège et garde la température de fin, 37 °C à K1 contre 36 °C
au départ. Le test relit aussi le format antérieur au récit.

## Coût et contrôles

WASM de production sous Node 24.20.0, Windows GNU. Médiane / p90 en ms
pour la commande puis 900 ticks, hors restauration, affichage et aperçu.
Six tours de chauffe puis 30 mesures par branche en permutant l’ordre.

| Graine et tick | Continuer | Immédiat | Décalé |
|---|---:|---:|---:|
| K1 3907602426 à 74296 | 3,90 / 5,85 | 2,96 / 4,01 | 2,85 / 3,70 |
| K30 3065882319 à 1128860 | 1,46 / 2,16 | 1,80 / 2,46 | 1,80 / 2,58 |

Un premier passage K30 donnait 1,19, 1,50 et 1,52 ms de médiane.
Les variations du poste dépassent l’écart entre les invitations. La
coordination simule les deux marches en plus au clic, sans recalcul des
chemins par tick pour l’attente. Ces deux cas ne bornent pas le coût global.

Chromium 1600 × 1080, mêmes octets pour les trois choix d’Arthur et Sophie.
[Offre](calendrier.jpg), puis à +75 ticks [départ décalé](decale.jpg),
[départ immédiat](direct.jpg) ou [activités poursuivies](libre.jpg).
À +900, le [journal](souvenir.jpg) et la note du moteur donnent les mêmes
participants et 36,1 °C pour les deux pauses réussies. Aucune note de
succès chez le témoin ou après le [refus](refus.jpg) sur la graine
1655520692. [Interruption de Theo et Eva](interruption.jpg), graine
395943847. En cas de chevauchement, fermer les feuillets précédents.
Les petits écrans restent à vérifier.

624 tests Rust exécutés, formatage et Clippy strict. Fuzz de quatre
graines à 4 000 ticks et six commandes par tick, sans désert tiré.
Les tests ciblés couvrent les anciens octets, les ordres concurrents et
périmés, les besoins, le raid et la reprise en attente. Builds natif et
WASM, vérifications de types, 78 tests protocole, 305 serveur et 774 client,
dont deux clients reconnectés dans la même salle après coupure de l’un
et parité du processus natif avec le WASM aux deux échelles.
Build Vite réussi avec avertissement de taille des fichiers.

## Reproduction sous PowerShell

Depuis la racine, avec un dossier d’export vide. Exécuter chaque commande
après le succès de la précédente. Omettre SHADE_EXTENDED pour trois jours.

~~~powershell
$env:CARGO_BUILD_JOBS=1
$env:SHADE_CALENDAR=1
$env:SHADE_EXTENDED=1
$env:SHADE_DIR=(New-Item -ItemType Directory -Path target/mesure-ombre -Force).FullName
cargo test --release -p sim --lib shade_calendar -- --ignored --nocapture
cargo test --release -p sim --lib shade_replay -- --ignored --nocapture
corepack.cmd pnpm build:wasm
node docs/benchmarks/recits/ombre/cout.mjs target/mesure-ombre/offre-30-14-3065882319-1128860.bin
~~~

Les lignes carte, tirage et fin donnent les agrégats. Les lignes mesure
donnent les données individuelles. Pour Chromium, lancer le client Vite,
ouvrir le solo et mettre en pause. Charger les octets de l’offre via
window.__rimlike.loadSnapshot, centrer sur « Voir l’abri », cliquer sur un
choix et avancer via window.__rimlike.rpc("step", 75), puis 825 ticks.
Ouvrir le journal avec N. Recharger la même offre pour chaque branche.
