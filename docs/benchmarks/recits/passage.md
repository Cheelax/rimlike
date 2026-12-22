# Le passage de Basile

Windows GNU 1.88.0, Node 24.20.0 et Chromium local, le 22 décembre 2026.
Deux colonies de test, deux identités distinctes. Carte de dette v17 en
case 4, réserve de 14 légumes en case 5, globe de subdivision 2, K = 1.
Le temps du globe avance artificiellement après le choix pour atteindre
l’arrivée. Les sorties de reconnaissance se jouent à vitesse normale.

[Orme choisit entre les deux envois](proposition-orme.jpg). Les six légumes
partent avant la réponse. Louis interrompt la coupe du bois pour reconnaître
le passage. Le trajet initial de 7 min 20 s gagne 3 min 36 s. Dans la seconde
partie Aube refuse, le convoi conserve sa date. Orme termine avec huit légumes
dans les deux parties. Aube n’a pas de dépôt dans ces captures, les légumes
arrivent au sol et ne sont donc pas encore libres pour le paiement.

| Partie | Choix | Bilan |
|---|---|---|
| Passage | [Aube](passage-choix-aube.jpg) · [Orme](passage-choix-orme.jpg) | [Aube](passage-bilan-aube.jpg) · [Orme](passage-bilan-orme.jpg) |
| Détour | [Aube](detour-choix-aube.jpg) · [Orme](detour-choix-orme.jpg) | [Aube](detour-bilan-aube.jpg) · [Orme](detour-bilan-orme.jpg) |

## Mesures

Du clic Playwright à la lecture des deux carnets, 7,50 s pour le passage
(dont 5 s de simulation), 1,10 s pour le refus. Une observation par cas,
rendu logiciel et attente de l’interface compris. Délai du clic d’envoi à
l’apparition de la proposition chez Aube de 1,20 s et 1,19 s.

Après les deux builds, `pnpm --filter server exec tsx ../client/scripts/bench-passage.ts`
alterne les deux versions de la même carte pendant 300 ticks, sur un seul
processus natif release. Restauration, progression, snapshot et retrait
compris, cinq passages de chauffe puis 31 mesures par cas.

| Rejeu local | Médiane | p95 |
|---|---:|---:|
| Détour | 0,512 ms | 0,874 ms |
| Reconnaissance | 0,459 ms | 0,576 ms |

Ces faibles écarts ne démontrent aucun gain de performance. Ni charge
soutenue, ni latence distante mesurée.

## Vérifications automatisées

Le test WebSocket mutual-aid confronte les propriétaires, les deux choix
concurrents, le silence jusqu’à la limite, la coupure pendant la sortie
et les reprises du fichier monde. Avec dépôt, il retrouve les six légumes
et les huit restants, puis rejoue deux paiements au même tick sur la
sauvegarde reçue. Le contrat se ferme et la Guilde gagne cinq points.
Le silence prolongé au-delà du contrat laisse une livraison tardive.
Le test native-process-parity compare tous les octets au milieu puis à
la fin du trajet après restauration. Le test du registre contrôle le
manifeste et la position après reprise, avec une autre caravane en route.
