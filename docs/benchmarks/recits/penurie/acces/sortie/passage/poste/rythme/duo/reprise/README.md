# Qui a changé le poste ?

Après la disparition du chantier chez Alice et avant tout retour chez Bob,
la PR 98 laissait Bob dans le doute. Il retrouve maintenant son résultat
sur les deux cartes. Une nouvelle salle restaurée depuis le même état
sur disque laisse encore le résultat inconnu. La clé privée a disparu.

[Forêt avant](avant-foret.jpg) · [Forêt après](foret-echo-vu-1.jpg) ·
[Refus de l’ordre identique](desert-echo-identiques-1.jpg) ·
[Annulation](foret-echo-annulation-1.jpg) · [Reprise disque](desert-echo-disque-1.jpg) ·
[Avant envoi](foret-hors-ligne-1.jpg)

## Comparaison

Délais de Bob depuis le double clic jusqu’au texte final, en millisecondes.
Le temps de reconnexion est inclus. La première ligne attend en plus la
fin du chantier chez Alice avant de fermer la connexion.

| Coupure | Désert 28 avant → après | Forêt 16 avant → après | Résultat avant → après |
|---|---:|---:|---|
| Après observation chez Alice | 6 624 → 7 706 | 5 741 → 6 786 | inconnu → poste changé |
| À la diffusion du bundle | 907 → 1 794 | 858 → 1 669 | inconnu → poste changé |
| Avant remise à la salle | 890 → 1 936 | 770 → 1 753 | inconnu → inconnu |
| Aucune, ordres identiques | 850 → 901 | 896 → 881 | refus → refus |

Le délai supplémentaire lors des coupures vient notamment de l’attente
de la reconnexion. La notification antérieure concluait dès la déconnexion.
Sur les huit essais comparables, le débit moyen des bundles passe de
48,69 à 48,63 ticks/s. L’horloge vise 60 ticks/s. La cadence mesurée
sous Windows reste inférieure à cette cible avant comme après.
Une partie par combinaison, machine partagée avec les tests. Ces mesures
ne permettent pas de conclure à un gain de vitesse.

[Avant, 8 parties](avant.json) · [Après, 28 parties](mesures.json) ·
[Coûts bruts](cout.json)

- Sur 10 retours perdus récupérables, les 10 résultats sont exacts.
  Les deux cartes couvrent le poste, l’annulation et les refus face
  à un ordre identique ou contraire, ainsi que l’observation tardive.
  Zéro réémission et zéro attribution à tort sur les 38 demandes.
  Avant envoi, avant remise et après réouverture disque, les six
  résultats restent inconnus. Le remplacement et le clic tardif
  produisent des refus. Les 56 sauvegardes relues sur disque retrouvent
  le hash du rejeu indépendant. Toutes les sessions restent à ×1.
- Surcoût JSON hors encadrement WebSocket de 45 octets par ordre suivi,
  69 par demande de reprise et 157 à 199 octets par historique utile.
  Le script mesure les champs ajoutés et exclut leurs valeurs privées.
- Dans Node avec le même WASM, copie au départ de 15 974 octets en désert
  et 15 076 en forêt. Pour 60 puis 480 ticks, médianes de 0,93 et 2,38 ms
  en désert, 0,50 et 1,01 ms en forêt. P95 maximal de 5,58 ms. Cinq
  passages de chauffe puis trente mesures par cas, une commande au
  premier tick. Le coût inclut sauvegarde, restauration, simulation,
  comparaison et libération. Il exclut réseau, rendu et simulation active.

## Reproduire

Sous Windows, suivre la [préparation du banc](../README.md) jusqu’à
l’installation de Chromium incluse, avec une seule compilation à la fois.
Depuis la racine, lancer chaque ligne après la fin de la précédente.

~~~powershell
$d = 'docs/benchmarks/recits/penurie/acces/sortie/passage/poste/rythme/duo'
apps/server/node_modules/.bin/tsx.cmd "$d/jeu.mjs"
apps/server/node_modules/.bin/tsx.cmd "$d/reprise/cout.mjs"
~~~

Pour la référence, exporter f25b1261ce9b8612fb9b717ba076cc274259e83e
dans un répertoire séparé. Y reprendre la préparation, copier le script
jeu.mjs actuel au même emplacement, créer le sous-dossier reprise et
lancer le premier script avec --avant. Le WASM est identique et peut
être réutilisé. L’option --suite reprend une série interrompue.
Vite écoute sur 127.0.0.1:5289 et chaque salle sur un port éphémère.

[Le banc](../jeu.mjs) reprend les deux sauvegardes historiques à K1,
deux pages Chromium avec chacune son Worker, et les ordres simultanés
retenus 650 ms, Alice en premier. Le clic tardif attend 1 200 ms.
Le cas hors-ligne ferme le WebSocket du Worker avant son premier envoi
de commande. Pour echo-vu et echo-disque, le banc masque le bundle
et la suite à Bob, attend la première trame sans le plan chez Alice
puis coupe. Dans echo-disque, Bob rejoint une nouvelle Room à partir
de la sauvegarde d’Alice relue sur disque. La salle témoin reste en
mémoire pour Alice. Les autres cas echo coupent à la diffusion.

Le contrôle compare les ordres sortants, les ticks et les messages
du Worker, les textes du DOM et les hashes avec et sans chaque ordre
au rang concerné. Le débit utilise les ticks entre premier et dernier
bundle divisés par le temps réel correspondant. La position du colon
après une longue coupure peut déjà avoir changé. Seule Alice sert
de témoin de cette position dans les deux cas tardifs de coupure.
Les tests unitaires couvrent aussi clé erronée, expiration, réutilisation,
preuve ambiguë et réception sans confirmation de l’effet.
