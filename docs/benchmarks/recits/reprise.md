# Reprise du convoi de Basile

Windows GNU 1.88.0, Node 24.20.0 et Chromium local, le 22 décembre 2026.
Les joueurs, les identités et les fichiers monde sont synthétiques.

## Deux carnets après deux redémarrages

Même trajet que [le col](passage.md), graine 1, subdivision 2, échelle 1.
Deux contextes Chromium indépendants, deux connexions monde et deux salles.
Aube dispose ici d’un dépôt. Orme propose le passage avec six légumes sur
quatorze. Aube mobilise Louis. Après confirmation du gain de six heures,
copie du fichier, arrêt du serveur, restauration de la copie et redémarrage
sur le même port. Avance artificielle du globe de 50 heures avant la
reconnexion automatique des deux camps. Le dégel précède le déchargement.

- Livraison et paiement encore dû chez [Aube](recu-livraison-aube.jpg)
  et [Orme](recu-livraison-orme.jpg).
- Paiement par la commande du contrat. Le test retient la réponse de
  saveChecked après le renommage, puis redémarre avec la copie du fichier.
  [Aube](recu-paiement-aube.jpg) retrouve un ordre sur un sans réponse
  et zéro légume libre. [Orme](recu-paiement-orme.jpg) voit le paiement
  et garde huit légumes. Aucun renvoi.

## Coupures reproductibles

Après les builds natif et WASM, lancer

`pnpm --filter client exec vitest run --maxWorkers=1 test/mutual-aid.test.ts test/native-process-parity.test.ts`.
Le test passage redémarre aussi depuis huit images prises au renommage
avant diffusion. Les captures excluent toute sauvegarde de fermeture.

| Image | Orme | Aube | Résultat à la reprise |
|---|---:|---:|---|
| Débit en attente | 14 | 0 | Demande ouverte, aucun prélèvement |
| Départ validé | 8 | 0 | Une caisse en transit |
| Sortie en cours | 8 | 0 | Détour, aucun nouvel éclaireur |
| Retour validé | 8 | 0 | Col, six heures gagnées |
| Arrivée | 8 | 0 | Caisse à décharger |
| Crédit en attente | 8 | 0 | Déchargement repris une fois |
| Crédit validé | 8 | 6 | Plus de caisse en attente |
| Paiement | 8 | 0 | Six légumes remis, Guilde +5 une seule fois |

Les autres cas couvrent la concurrence, le refus, l’expiration, une carte
altérée malgré un reçu correct, la perte de la salle pendant le job 34,
un doublon après reprise, une écriture en erreur puis rétablie et un serveur
en mémoire. La parité natif/WASM couvre la sortie et le règlement concurrent.
Le scénario historique de dette v17 reste lisible.

## Coût du délai de confirmation

Même script `pnpm --filter server exec tsx ../client/scripts/bench-reprise.ts`
sur 8af153a puis sur cette branche. Deux clients WebSocket locaux dans le
processus Node du serveur. Globe subdivision 4, snapshots identiques de la
fixture de dette. Une nouvelle demande synthétique puis un refus toutes
les 50 ms plus le temps de réponse et de vérification. Cinq échauffements,
61 mesures du départ de l’ordre à sa lecture dans les deux carnets.
Le test relit ensuite le fichier renommé. RSS maximale échantillonnée
aux réponses pour Node, clients inclus.

| Cartes | Fichier | Version | Médiane | p95 | RSS (Mio) | Réponses avant fichier |
|---:|---:|---|---:|---:|---:|---:|
| 2 | 27 573 o | 8af153a | 0,72 ms | 1,02 ms | 119,3 | 61/61 |
| 2 | 27 573 o | Reprise | 1,69 ms | 2,12 ms | 89,2 | 0/61 |
| 96 | 987 827 o | 8af153a | 9,69 ms | 20,80 ms | 231,7 | 61/61 |
| 96 | 987 827 o | Reprise | 8,90 ms | 21,11 ms | 224,5 | 0/61 |

Une série par version. Ces mesures isolent la publication et le fichier.
Elles excluent le rendu, le moteur natif et la latence distante. Les cartes
sont stockées, seules deux connexions monde sont actives. Les variations
de mémoire et de médiane ne suffisent pas à établir un gain. Pas de test
de panne physique du disque. Les reçus récents sont bornés et un ordre
introuvable reste incertain, voir [le protocole](../../protocol.md#ordres-et-persistance-pendant-le-transport).

### Ordres traités par le moteur natif

Avec `--orders`, les mêmes deux connexions monde restent ouvertes.
Une salle active envoie un objectif de fabrication par lot après livraison,
pendant la dette. Mesure du départ de la commande à la réception du lot,
attente du tick comprise. Après chaque réponse, restauration du snapshot du
fichier et contrôle de l’objectif. Même moteur natif release et mêmes
bibliothèques de protocole pour les deux relais, sources du serveur 8af153a
puis nouvelles sources. Cinq échauffements puis 61 ordres par taille.

| Cartes | Relais | Médiane | p95 | RSS Node (Mio) | Objectifs absents du fichier |
|---:|---|---:|---:|---:|---:|
| 2 | 8af153a | 62,11 ms | 63,88 ms | 111,0 | 0/61 |
| 2 | Reprise | 62,17 ms | 71,44 ms | 93,8 | 0/61 |
| 96 | 8af153a | 60,60 ms | 77,50 ms | 234,6 | 0/61 |
| 96 | Reprise | 61,18 ms | 82,38 ms | 217,6 | 0/61 |

La RSS exclut le processus Rust. Cette série ne mesure pas 96 salles actives.
Les captures précèdent une précision de vocabulaire du message de reconnexion
qui situe désormais la réponse manquante avant la coupure.
