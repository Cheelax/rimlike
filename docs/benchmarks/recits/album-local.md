# Mon album local · 22 décembre 2026

Ouvrir le Journal (N), puis « Album local · Créer une page illustrée ».
L’étoile garde le souvenir et le bouton du récit le sélectionne pour la page.
Une épingle reste visible après la sortie du tampon des 32 événements. Elle
prend priorité sur la version récente du même fait. Retirer une épingle
désélectionne aussi le souvenir. Si le fait est encore récent, il reste proposé.

## Parcours vérifiés

Windows GNU 1.88, Chromium 143.0.7499.4 avec SwiftShader, 1440 × 940.
Clics dans le Journal, commandes de scénario et sauvegarde par le crochet de
développement. Les deux serveurs tournaient en local.

1. Solo, graine 1, pause. Déclencher une visite par `triggerTraderVisit`,
   avancer d’un tick, [épingler le marchand](album-visite.jpg).
   Allumer les 36 premiers arbres par `ignite`, avancer d’un tick.
   Les 32 entrées du moteur sont toutes de genre 36. Sauvegarder.
2. Recharger le navigateur, lancer un autre solo graine 1. Aucune épingle.
   Charger le point local. [Composer la visite et un incendie](album-reprise.jpg).
   [PNG téléchargé](album-page.png) de 1080 × 982, inspection visuelle à
   430 pixels de large et lecture des blocs par longueur, uniquement IHDR,
   IDAT et IEND. Texte copié identique au texte alternatif après normalisation
   des fins de ligne. Aucune requête de page observée pendant les deux exports.
3. [Retirer la visite](album-retrait.jpg), charger sans sauvegarder, vérifier
   son retour. Retirer à nouveau, sauvegarder, recharger le navigateur puis
   la partie. La visite ne figure plus parmi les choix.
4. Deux onglets du même profil Chromium, salle nommée, deux noms, même visite
   par commande 19 en lockstep. Seul le second épingle. Le premier peut encore
   épingler. Couper la seconde connexion par un relais WebSocket local.
   [Après reconnexion](album-retour.jpg), puis après rechargement complet,
   le second retrouve son étoile.

## Portée et limites

- Solo, un seul point de reprise. Sauvegarder après les changements.
  Un identifiant aléatoire lie l’enveloppe locale et une entrée séparée.
  Les octets de simulation restent inchangés. Les anciens enregistrements
  base64 et les snapshots nus ouvrent un album vide. Une nouvelle sauvegarde
  remplace la précédente. Le remplacement de l’album d’une autre partie
  demande confirmation. Deux emplacements alternent pour préserver le dernier
  point si le quota bloque la nouvelle écriture.
- Multi, écriture locale immédiate. Clé dérivée de l’origine et du chemin
  du serveur, de la salle, de sa date de fondation et du profil (clé publique
  du monde ou nom en salle nommée). Aucun jeton. L’identité par nom est une
  convention locale. Dans le même navigateur, réutiliser ce nom pour la même
  salle reprend le même album. Ce stockage ne protège pas contre quiconque
  a accès au profil du navigateur. Les paramètres d’URL sont ignorés.
  Deux fondations portant exactement le même horodatage pour la même salle
  seraient indiscernables. Une reprise avant la dernière modification masque
  l’album jusqu’au tick correspondant. Le client ne sait pas distinguer des
  branches serveur divergentes de même fondation au même tick.
- 24 épingles par album, 32 albums multi non vides. Refus explicite au plafond,
  sans rotation automatique. Pas de synchronisation entre appareils.
  Une écriture périmée détectée impose de rouvrir le carnet. Les écritures
  simultanées dans plusieurs onglets ne sont pas transactionnelles.
  Sans date de fondation ou sans Web Crypto, la composition récente reste
  disponible. Effacer les données du site efface les albums.
- Seuls des entiers validés désignent les faits, prénoms du catalogue, images
  et dates du jeu. Jamais de texte libre, de capture de fenêtre ou de partage
  automatique. La formulation suit le catalogue client. Les événements
  différents de même genre au même tick gardent leur numéro d’ordre local.
- Tests ciblés avec Vitest, 28 côté client (`pins`, `album`, `aid-lockstep`),
  74 du protocole et 102 côté serveur (`room`, `server`, `room-persistence`).
  Quota, stockage refusé et corruption simulés. Build WASM et client réussi,
  avertissement Vite sur la taille du JS. Pas de téléphone physique ni de
  restauration de globe en navigateur.
