# Trois secondes pour répondre au panier · 22 décembre 2026

Sur D1 et D4 rapides, les deux invitations ont expiré à ×10. En activant
**Options → Récits en solo → Revenir à ×1 pour les choix à durée limitée**,
les deux duos ont partagé les légumes. Sur D4, le dernier état reçu au
moment du clic ne précédait le départ possible que de sept ticks.

## Mesure en temps réel

Chromium 159.0.8154.6 sous Windows, rendu logiciel SwiftShader, 1 440 × 940,
client Vite de développement. Une passe par condition sur la version finale.
Les ticks du tableau sont ceux des états **observés** sur le thread principal.
Le clic, l’application de l’ordre dans le Worker et le retour du résultat
sont distincts.

| Désert K1 | Option | Premier affichage | Délai réel (ms) | Clic | Premier constat après clic | Issue constatée |
|---|---|---:|---:|---:|---|---|
| D1 | non | 22 197 | 3 077 | 24 021 | accord à 24 136 | expiration à 29 368 |
| D4 | non | 24 725 | 3 041 | 26 529 | accord à 26 635 | expiration à 31 896 |
| D1 | oui | 22 168 | 3 071 | 22 350 | accord à 22 361 | repas à 23 211 |
| D4 | oui | 24 683 | 3 057 | 24 865 | duo en route à 24 874 | repas à 25 088 |

1. Charger en pause avec `window.__rimlike.loadSnapshot(bytes)` le témoin
   [D1 au tick 21 900](rythme-d1.bin) ou [D4 au tick 24 601](rythme-d4.bin).
   Ces deux snapshots viennent de `basket_extended` sur 54c5979b, exportés
   après le pas indiqué, avant la [première invitation](accord-panier.md).
   Colonie paisible 48 × 48. Aucun nouvel ordre du planificateur après chargement.
2. Centrer la caméra sur le lieu (22,20 ou 24,20, zoom 1,6). Cliquer ×10.
   Au premier `requestAnimationFrame` avec le bouton « Partager » visible,
   démarrer un délai de 3 000 ms puis déclencher le clic DOM sur ce bouton.
   Mesurer avec `performance.now()`. Aucun pas scripté pendant l’essai.
3. Après la réponse, utiliser « Reprendre ×10 » si proposé. Attendre la phase
   3 (repas) ou 5 (expiration) avant de mettre en pause pour la capture.

Sur D4, l’invitation apparaît à 24 679 et le seul départ possible est à
24 872. À ×1, trois secondes consomment 180 des 193 ticks. Un premier
essai avec détection en fin de lot a raté ce départ (clic affiché à
24 871, accord observé à 24 881). Le Worker vérifie donc les pages à chaque
tick accéléré lorsque l’option est active. Cela ajoute des lectures WASM
dont le coût dépend de la colonie. Le rendu, l’ordonnancement et la réaction
humaine peuvent toujours épuiser la marge. Aucun surplus n’est réservé
d’avance. Ces quatre observations ne mesurent pas une probabilité de réussite.

| Réglage mémorisé | Motif et reprise en un geste |
|---|---|
| ![Option cochée](rythme-option.jpg) | ![D1 ralenti, accord donné](rythme-accord.jpg) |
| ![D4 sans option, invitation expirée](rythme-temoin.jpg) | ![D4 avec option, repas partagé](rythme-d4.jpg) |

## Autres choix et reprise

Dans Chromium, la case est initialement vide et reste cochée après
rechargement. Avec la pause automatique des événements désactivée pour
isoler le test, [Milo](rythme-milo.jpg) ramène ×10 à ×1 sans pause.
Sauvegarde en pause, reprise ×10 toujours en pause, avance de 1 000 ticks
puis chargement local. Au tick 21 046, Milo attend encore et le jeu
avance à ×10. Une pause automatique configurée séparément reste prioritaire.

Le suivi couvre le panier et son retour, Milo, les choix du carnet et
des contrats, la première gelée, la lanterne et le miroir de Lise.
Une page chargée ou déjà présente à l’activation est connue. Plusieurs
décisions au même tick partagent un bouton. Changer la vitesse à la main
efface ce bouton. Le réglage reste local au navigateur.

Après compilation du WASM et du processus natif, depuis la racine :

```powershell
pnpm --filter client exec vitest run test/storySpeed.test.ts test/simrunner.test.ts test/aid-lockstep.test.ts --maxWorkers=1
```

Le test WASM rejoue les quatre cas avec une horloge pilotée par pas de
20 ms. Les tests de cadence couvrent le lot interrompu, les décisions
simultanées, la pause, la reprise, le chargement et l’horloge du relais.
Le test réseau emploie deux clients WASM et un serveur WebSocket local.
Les deux joueurs acceptent le même panier, le second se reconnecte en
attente par snapshot et leurs hashes concordent après le repas.
