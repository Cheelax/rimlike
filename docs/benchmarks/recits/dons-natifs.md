# Dons de Basile contrôlés par le serveur

Essai local du 22 décembre 2026 sous Windows GNU 1.88.0, moteur release,
Node 24.20.0. Données synthétiques, aucune connexion à un monde public.

## Trois passages par version

Même scénario nominal de `apps/client/test/mutual-aid.test.ts`, lancé
séparément à chaque passage. Deux clients WASM et le relais dans le même
processus de test. Fichier monde activé. Temps entre le premier envoi de
l'ordre du donateur et le premier constat du statut en route, après
déconnexion du destinataire. CPU utilisateur + système de Node depuis
l'ouverture des deux salles jusqu'à ce constat, RSS de Node à cet instant.
Mesures par `performance.now()`, `process.cpuUsage()` et
`process.memoryUsage().rss`. Processus Rust relevé à part par
`Get-Process rimlike-native` immédiatement ensuite.

| Mesure | c0845d9 | Avec contrôle |
|---|---:|---:|
| Départ en ms | 345, 344, 318 | 359, 343, 334 |
| CPU Node en ms | 125, 31, 62 | 30, 31, 16 |
| RSS Node en octets | 92856320, 93458432, 93536256 | 96256000, 97517568, 96886784 |
| Mémoire résidente Rust en octets | absent | 4902912, 4902912, 4898816 |

Médianes de latence de 344 puis 343 ms. La cadence réseau et le sondage
toutes les 5 ms masquent les petits écarts. La somme des médianes de mémoire
résidente augmente d'environ 7,9 Mio, pages partagées potentiellement
comptées deux fois. Le CPU cumulé Rust est lu à zéro dans les trois essais,
sous la résolution du compteur. La variabilité CPU de Node et la taille de
l'échantillon empêchent de conclure à un gain. Pas de mesure de charge
soutenue ni de grand monde.

## Contrôles fonctionnels

- Deux pages Chromium, Aube et Orme. Aube demande six légumes, Orme en
  choisit trois. [Départ](don-depart.png) avec onze libres sur quatorze.
  [Arrivée](don-arrivee.png) après avance de l'horloge du monde. Dans ce
  parcours sans dépôt, la caisse tombe au centre et le stock libre reste
  à zéro. Le paiement du contrat reste manuel.
- Avec dépôt, le test WebSocket contrôle 11 et 3 après deux redémarrages,
  la concurrence, la déconnexion et le refus d'une confirmation ordinaire.
  Il lit le fichier monde avant la sauvegarde de fermeture pour contrôler
  le stock et le registre ensemble. Une coupure juste après application
  locale du débit et avant reçu permet de renvoyer le don une seule fois.
  Un snapshot modifié hors reçu au débit laisse 14 et zéro caravane.
  À la réception, il laisse zéro au dépôt et une seule caisse en attente.
  La reprise valide chaque opération une fois. Un journal absent explicitement
  bloque le débit et informe les deux propriétaires.
- Le test Rust `aid_is_atomic_and_does_not_pay` garde les douze légumes
  réservés, refuse cinq puis prélève les quatre libres. Les tests de parité
  comparent le processus Rust au WASM, y compris les reçus répétés.
