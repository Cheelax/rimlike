# Une page du carnet · 22 décembre 2026

Depuis le Journal (N), choisir « Créer une page illustrée ». La leçon terminée et
le panier partagé proposent aussi « Illustrer ce souvenir ». Rien n’est coché
d’avance. On peut décocher puis remplacer un souvenir. Le PNG est celui de
l’aperçu. Le texte est copié séparément, sur demande.

| Sélection | Capture du jeu | PNG téléchargé |
|---|---|---|
| Leçon, ouvrage, marchand | [Trois choix](page-chantier.jpg) | [1080 × 1422](page-chantier.png) |
| Les deux chantiers | [Après retrait](page-duo.jpg) | [1080 × 1106](page-duo.png) |
| Panier de Louis et Marie | [Un choix](page-panier.jpg) | [1080 × 728](page-panier.png) |

## Rejouer les essais

Windows GNU 1.88, compilation WASM avec un seul travail. Chromium 143.0.7499.4,
SwiftShader, fenêtre 1440 × 940. Partie solo en pause, chargement des témoins
du dépôt par le crochet de développement, clics sur les choix et avancées
par le Worker.

1. Journal vide au démarrage. Charger `lesson-v34.bin` depuis
   `crates/sim/tests/fixtures`, accepter la transmission, avancer de 710 ticks,
   confier le chantier à Sarah, avancer de 1200 ticks. Déclencher la visite
   par `triggerTraderVisit` puis avancer d’un tick. Sauvegarder par `snapshot`.
2. Cliquer sur l’ouvrage avant la leçon, puis sur la visite. Télécharger et
   copier, décocher la visite, recommencer. Même snapshot octet par octet
   après les deux exports. Recharger ce snapshot, sélectionner les chantiers
   dans l’autre ordre. Le PNG est identique. Allumer un feu sur le mur
   (19, 20) puis avancer de trois ticks donne un quatrième choix, désactivé
   quand les trois autres sont cochés.
3. Charger `basket-v31.bin`, accepter le partage et avancer de 500 ticks.
   Seuls le panier et la harde figurent au choix. La visite précédente n’est
   pas reprise. Un premier essai avec le journal de session la conservait
   à tort. La sélection lit désormais la trame du moteur.
4. Recharger le chantier initial, choisir « Avancer seul », avancer de
   710 ticks. Aucun souvenir de leçon.

Sur ces trois PNG, parcours des blocs par longueur depuis la signature.
Seuls IHDR, IDAT et IEND sont présents. Inspection visuelle à 360 pixels de
large dans Chromium. Le presse-papiers relu après chaque clic correspond au
texte alternatif de l’aperçu, fins de ligne Windows normalisées. Aucune
requête observée pendant la composition et les deux exports du chantier.
Les deux planches sont intégrées au code du client, ce qui alourdit le
chargement initial. Aucun appel de partage ni capture de la fenêtre.

## Portée

Les deux finitions et le panier dépendent de leur phase effective. Les
prénoms proviennent des notes historiques, après vérification du format et
du catalogue de `names.rs`. Un nom absent ou inconnu donne un rôle générique.
Les portraits utilisent les cases de la planche du jeu. Les événements
datés utilisent uniquement leur genre et leur tick, dans l’ordre du tampon.
Une entrée sortie du tampon ne peut plus être proposée. Aucun ordre relatif
n’est déduit entre les souvenirs sans date et la chronologie du journal.
La sélection est figée à l’ouverture et ne fait pas partie de la sauvegarde.

`pnpm --filter client exec vitest run test/album.test.ts test/aid-lockstep.test.ts`
a validé 22 cas. Deux clients WASM et un relais WebSocket local retrouvent
le même hash et la même page après coupure pendant la leçon puis pendant
l’ouvrage. Le départ du guide, la disparition de l’ouvrage et les noms hors
catalogue de 500 caractères sont couverts par des données de test.
La reconnexion a été testée hors navigateur. Aucun téléphone physique testé.
