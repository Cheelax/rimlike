# Le col de Basile

Windows GNU 1.88.0, Node 24.20.0 et Chromium local, le 22 décembre 2026.
Deux propriétaires, Aube en case 4 sur la dette v17 et Orme en case 5
avec 14 légumes. Globe de graine 1, subdivision 2, K = 1. Une heure de
jeu vaut dix secondes. Le temps du globe avance artificiellement après
la décision pour atteindre l’arrivée. La reconnaissance se joue à ×1.

## Deux routes

[Orme choisit entre les deux envois](proposition-orme.jpg). Les six légumes
partent avant la réponse. Le donateur voit les disponibilités de la demande.
Le destinataire voit les activités courantes. Louis interrompt la coupe du
bois pour reconnaître le col. Son activité est vérifiée à nouveau côté natif.

[Globe d’Aube](passage-globe-aube.jpg) · [Globe d’Orme](passage-globe-orme.jpg)

| Parcours depuis 5 | Durée | Affichage à ×1 |
|---|---:|---:|
| Tronc commun 50 → 84 → 25 | 24 h | 4 min |
| Détour par 147 → 120 → 4, tronc compris | 44 h | 7 min 20 s |
| Col par 88 → 4, tronc compris | 38 h | 6 min 20 s |

Le test du registre change le trajet à 23 h sur la case 84. La caravane
entre en 25 à 24 h, en 88 à 30 h et arrive à 38 h, y compris après reprise.
À 24 h la bifurcation est déjà fermée. L’hiver et les routes sans gain
ne proposent aucun col. [Essai entre voisins, 120 et 4](sans-col-orme.jpg).

| Partie | Choix ou réouverture | Bilan |
|---|---|---|
| Col | [Aube](passage-choix-aube.jpg) · [Orme](passage-choix-orme.jpg) | [Aube](passage-bilan-aube.jpg) · [Orme](passage-bilan-orme.jpg) |
| Refus | [Aube](detour-choix-aube.jpg) · [Orme](detour-choix-orme.jpg) | [Aube](detour-bilan-aube.jpg) · [Orme](detour-bilan-orme.jpg) |
| Coupure | [Aube](reprise-retour-aube.jpg) · [Orme](reprise-retour-orme.jpg) | [Aube](reprise-bilan-aube.jpg) · [Orme](reprise-bilan-orme.jpg) |

Orme termine avec huit légumes. Sans dépôt chez Aube dans ces captures,
les légumes sont au sol. Le paiement manuel est testé séparément avec dépôt.

## Perte de salle

Sur 0156183 deux ordres de fabrication appliqués pendant la sortie fixaient
l’objectif à 5 puis 7. Le fichier monde indiquait encore 0 après la coupure.
Avec la correction, le test WebSocket lit le fichier avant déconnexion
pendant le job 34 et y trouve 7. Un troisième ordre à 9 est envoyé sans
attendre son bundle. Le test redémarre avec la copie prise avant déconnexion,
en écartant la sauvegarde de fermeture. Il retrouve 7, trois colons et un
seul job à terminer. Le convoi garde le détour. Dans Chromium, la même
séquence 5 puis 7, suivie du redémarrage depuis la copie avant coupure,
retrouve aussi 7 et affiche la reprise des deux côtés.

Un ordre non confirmé peut avoir atteint le disque avant la perte de
connexion. Il faut vérifier son effet avant de le redonner. Les limites
de la sauvegarde sont décrites dans [le protocole](../../protocol.md#le-passage-de-basile).

Le test avec dépôt retrouve six légumes et huit restants. Deux paiements
sont émis dans le même tick via WebSocket. Après reprise depuis le fichier
lu dès confirmation, la dette est close, six légumes ont été consommés
et la Guilde a gagné cinq points. Le test native-process-parity compare
les octets au milieu et à la fin de la reconnaissance après restauration.

## Mesures

Du clic Playwright à la lecture des deux carnets, 7,59 s pour le passage
(dont 5 s de simulation), 1,08 s pour le refus. Une observation par cas,
rendu logiciel et attente de l’interface compris. Délai du clic d’envoi à
l’apparition de la proposition chez Aube de 1,19 s dans les deux cas.

Après les deux builds, `pnpm --filter server exec tsx ../client/scripts/bench-passage.ts`
alterne les deux versions de la même carte pendant 300 ticks, sur un seul
processus natif release. Restauration, progression, snapshot et retrait
compris, cinq passages de chauffe puis 31 mesures par cas. La dernière
ligne inclut le renommage du monde de 20 758 octets avec deux copies
du snapshot de test.

| Rejeu local | Médiane | p95 |
|---|---:|---:|
| Détour | 0,741 ms | 0,884 ms |
| Reconnaissance | 0,624 ms | 0,724 ms |
| Reconnaissance et sauvegarde | 1,634 ms | 1,867 ms |

Le débit d’écriture dépend de la taille du monde. Les ordres confirmés
peuvent attendre davantage sur un gros fichier ou si les écritures
s’accumulent. Ni charge soutenue, ni latence distante mesurée.
