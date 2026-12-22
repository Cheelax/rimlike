# Du fil tendu au premier ouvrage · 22 décembre 2026

Marie montre son geste à Louis sur le mur (19, 20). Dans cet essai,
Louis achève le mur (22, 20) pour 5 bois et gagne 442 XP de construction.
La livraison peut se faire à plusieurs. Pour inscrire le souvenir, Louis
doit avoir réalisé tout le travail de construction après la leçon.
Un cercle doré situe l’ouvrage tant qu’il existe.

[Choix](autonomie-choix.jpg) · [Chantier confié](autonomie-ordre.jpg) ·
[Résultat et carnet](autonomie-resultat.jpg) · [Fiche](autonomie-fiche.jpg) ·
[Même départ, priorités habituelles](autonomie-priorites.jpg)

## Trois secondes pour répondre

Chromium 143.0.7499.4, Windows, SwiftShader, 1440 × 940, Vite local.
Forêt 1 K1, priorités par défaut. Recharger en pause [au tick 450](autonomie-450.bin), centrer
sur (19,20), choisir la vitesse et reprendre. Le bouton de transmission
déclenche au premier requestAnimationFrame deux mesures sur parties
distinctes. La première chronomètre sa présence jusqu’à sa disparition
sans réponse. La seconde déclenche son clic DOM après un délai de
3 000 ms, si le bouton existe encore. Temps par performance.now(),
ticks des trames reçues. Aucun pas scripté pendant les mesures.

| Départ | Retour à ×1 | Fenêtre visible sans réponse | Délai réel | Affichage → tentative → constat | Issue |
|---|---|---:|---:|---|---|
| ×1 | non | 5 477 ms | 3 064 ms | 504 → 686 → 691 | [démonstration](autonomie-v1-0.jpg) |
| ×1 | oui | 5 476 ms | 3 061 ms | 504 → 686 → 691 | [démonstration](autonomie-v1-1.jpg) |
| ×10 | non | 598 ms | 3 068 ms | 537 → 2 370 → 2 370 | [déjà fermé](autonomie-v10-0.jpg) |
| ×10 | oui | 5 531 ms | 3 065 ms | 504 → 686 → 690 | [démonstration à ×1](autonomie-v10-1.jpg) |

Le [réglage existant](rythme.md) reconnaît déjà l’entrée en phase 0.
Aucune modification de vitesse, pause forcée ou intervention sur l’horloge
coopérative. La présence visuelle peut dépasser la fenêtre du moteur à
cause des lots, du rendu et du délai de retour du Worker. Une passe par
condition et par mesure, sans estimation d’un taux de réussite humain.

Après le dernier clic à ×1, mise en pause et avance pilotée de 500 ticks.
La leçon tardive vaut 206 XP. Snapshot au choix, clic sur les priorités,
950 ticks, rechargement du même état puis clic pour confier le plan,
260 et 500 ticks supplémentaires. Les deux branches produisent ici
le même premier ouvrage. Le souvenir est unique dans chaque vue.

## Fondations appariées

Reprendre le [protocole de fondation](chantier.md) sur 48 × 48, graines
1 à 8 par ligne. Accepter immédiatement la première proposition dans
les 3 000 × K premiers ticks. À la fin de la leçon, comparer deux copies
du même état sur 1 000 × K ticks. L’une confie le plan proposé, l’autre
conserve les priorités. Aucune injection de ressources ou de compétences.
Les deux variantes du planificateur sont mesurées séparément.

[Construction automatique réservée au meilleur bâtisseur](autonomie.csv).
Les témoins ne produisent aucun premier ouvrage du novice. Chaque ordre
aboutit. Les délais moyens en ticks incluent le trajet. Les gestes
correspondent à l’XP effectivement acquise sur l’ouvrage. Le gain de murs
est la somme des différences de plans ouverts à horizon commun.

| Fondation | Leçons terminées / 8 | Ordres réussis | Délai | Gestes | Murs en plus |
|---|---:|---:|---:|---:|---:|
| Forêt K1 | 4 | 4 | 404 | 396 | 2 |
| Forêt K30 | 6 | 6 | 10 612 | 10 542 | 6 |
| Désert K1 | 6 | 6 | 404 | 400 | 6 |
| Désert K30 | 8 | 8 | 10 072 | 10 065 | 9 |

[Priorités par défaut](autonomie-libre.csv). Dans les deux branches,
24 premiers ouvrages sur 32 fondations, soit 24 sur 24 après leçon.
Aucun écart du nombre de murs à l’horizon par fondation. Un ordre peut
faire attendre la livraison. Le plan du témoin est choisi par les métiers.

| Fondation | Réussites par branche / 8 | Délai ordre | Délai témoin | Gestes ordre / témoin |
|---|---:|---:|---:|---:|
| Forêt K1 | 4 | 566 | 600 | 408 / 408 |
| Forêt K30 | 6 | 10 778 | 10 779 | 10 571 / 10 571 |
| Désert K1 | 6 | 566 | 579 | 431 / 431 |
| Désert K30 | 8 | 11 899 | 11 903 | 10 351 / 10 351 |

Chaque mur coûte 5 bois en forêt ou 5 pierres au désert. La construction
réutilise le plan et ses apports. Les tâches délaissées, la survie à long
terme et les autres types d’ouvrages ne sont pas chiffrés. Une ligne sans
offre reste vide. Un délai nul indique une absence de résultat à l’horizon.

## Reproduction sous Windows GNU 1.88

```powershell
$env:CARGO_BUILD_JOBS=1
$env:BUILD_FOLLOW=1
cargo run --release -p sim --example lesson
$env:BUILD_FREE=1
target/release/examples/lesson.exe
```

Le second passage écrit aussi build450.bin dans le répertoire temporaire
pour la mesure Chromium. Utiliser window.__rimlike.loadSnapshot(bytes)
en développement. Les captures montrent la partie à priorités libres.
La [fixture v34](../../../crates/sim/tests/fixtures/lesson-v34.bin)
sert de témoin distinct avec priorités restreintes.

Les tests Rust contrôlent la relecture à l’octet près, les réponses
opposées, le rejeu en cours, les apports et l’XP, l’annulation, le raid,
le travail partagé, le guide absent et la disparition suivie d’une
reconstruction. Le travail partagé, l’absence et la destruction sont
isolés par modification de l’état dans les tests. La présence du guide
est relevée à la finition. Une reconstruction ultérieure ne déplace pas
le souvenir. [Format et états](../../protocol.md#premier-ouvrage-autonome-v35).

Le test storySpeed reproduit les quatre combinaisons par pas de 20 ms.
Le test native-process-parity repart de la v34 avec réponses opposées,
compare les snapshots natif et WASM après chaque lot de 1, 100, 200,
400, 120 et 400 ticks et restaure le processus entre les lots.
Avec deux clients WASM et le relais WebSocket local, aid-lockstep coupe
le second pendant la démonstration puis pendant le chantier confié par
les deux joueurs. Après reprise, les hashes et les souvenirs concordent,
avec une seule clé soloBuild. Le test serveur contrôle aussi les
enveloppes de checkpoint v8 à v34 sur un même contenu. Il ne couvre
pas toutes les combinaisons historiques de sauvegardes.
