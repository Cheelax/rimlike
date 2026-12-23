# Dernière issue à deux

Résultats historiques de la PR 98. Voir la [reprise après coupure](reprise/README.md) pour le banc actuel et ses commandes.

Sur les deux cartes, **seul le premier ordre valable change le chantier**.
Même quand les deux joueurs demandent exactement le même poste, le second
lit un refus. Le moteur peut aussi appliquer un ordre dont son auteur
ne verra jamais le retour. La reconnexion laisse alors le résultat incertain.

[Demande en attente](desert-identiques-attente.jpg) · [Alice](desert-identiques-0.jpg) · [Bob](desert-identiques-1.jpg) · [Annulation en forêt](foret-inverses-0.jpg) · [Coupure avant retour](foret-echo-1.jpg) · [Clic tardif](desert-tard-1.jpg)

## 16 parties, 32 sauvegardes

Chaque cellule joueur donne le résultat et les délais **attente / résultat**
en millisecondes depuis le clic DOM, au premier rafraîchissement qui trouve
le texte affiché. Un tiret indique l’absence de commande ou de message.
La dernière colonne donne la case du constructeur chez Bob à la première
trame sans le plan initial, y compris si le chantier a été annulé.
Le tick est celui de la commande dans le bundle. Le pas achevé porte le tick suivant.

| Carte | Essai | Tick | Alice | Bob | Case |
|---|---|---:|---|---|---|
| Désert | Plan remplacé | 94188 | — | refus · 272 / 983 | 15,21 |
| Désert | Coupure avant remise | — | — | incertain · 217 / 822 | 15,21 |
| Désert | Coupure après effet | 94173 | — | poste · 216 / 814 | 16,20 |
| Désert | Coupure avant retour | 94182 | — | incertain · 271 / 972 | 16,20 |
| Désert | Clic tardif | 94419 | — | refus · 210 / 1406 | 15,21 |
| Désert | Deux postes identiques | 94224 | poste · 301 / 961 | refus · 214 / 978 | 16,20 |
| Désert | Poste puis annulation | 94182 | poste · 222 / 947 | refus · 231 / 958 | 16,20 |
| Désert | Annulation puis poste | 94182 | annulation · 211 / 1028 | refus · 212 / 923 | 15,21 |
| Forêt | Plan remplacé | 10561 | — | refus · 183 / 952 | 17,18 |
| Forêt | Coupure avant remise | — | — | incertain · 200 / 799 | 17,18 |
| Forêt | Coupure après effet | 10558 | — | poste · 190 / 860 | 18,19 |
| Forêt | Coupure avant retour | 10546 | — | incertain · 192 / 788 | 18,19 |
| Forêt | Clic tardif | 10777 | — | refus · 200 / 1439 | 17,18 |
| Forêt | Deux postes identiques | 10564 | poste · 199 / 898 | refus · 192 / 907 | 18,19 |
| Forêt | Poste puis annulation | 10564 | poste · 173 / 945 | refus · 182 / 959 | 18,19 |
| Forêt | Annulation puis poste | 10564 | annulation · 196 / 921 | refus · 195 / 931 | 17,18 |

Les 22 demandes ont produit un retour final en 788 à 1 439 ms.
Les 32 sessions ont gardé ×1 avec l’aide solo activée, sans indication
de ralentissement du Worker. La salle tourne à sa cadence habituelle
de 60 ticks/s. Ce contrôle porte sur le réglage de vitesse et les trames,
sans garantie de débit physique. Un essai par combinaison sur une machine
partagée avec les tests. La mesure inclut le rendu, avant présentation physique.

## Méthode

- Deux pages Chromium, deux Workers, WebSockets locaux, vraie classe Room,
  K1. Sauvegardes du [banc solo](../README.md) avancées de 120 ticks avant
  ouverture. Désert 28, plan 240, poste (16,20). Forêt 16, plan 43, poste (18,19).
- Le banc double chaque clic DOM et compte les commandes 47 à la sortie
  des clients. Il retient les commandes 650 ms puis les remet ensemble,
  Alice avant Bob, au même tick. Pour le clic tardif, il vise 45 ticks avant
  la pose témoin et impose 1 200 ms. Le remplacement annule puis crée un
  plan de sol à la même case avant l’ordre de Bob. Les matériaux restitués
  sur place permettent ce sol, mais empêchent un nouvel établi.
- Coupure avant remise au relais, ou à la diffusion du bundle déjà ordonné
  sans le transmettre à Bob, ou après affichage de l’effet. Bob rejoint de
  nouveau la salle par snapshot. Dans le deuxième cas, le poste change bien
  et Bob reste sans preuve personnelle. Aucun rejeu automatique.
- Pour chaque commande, le banc rejoue le préfixe du tick avec et sans
  sa dernière commande par le pas WASM ordinaire. Le changement de hash
  confirme la mutation à ce rang. Il restaure aussi chaque sauvegarde
  et compare son hash à un rejeu complet au même tick. Ces contrôles
  complètent les observations du constructeur et du nouveau numéro de plan.
  Les [données](mesures.json) conservent les textes, délais, ordres, positions
  et empreintes. Le reçu réseau reste hors du rapport.

## Reproduire sous Windows

Depuis la racine, attendre chaque fin de commande. Le [script](jeu.mjs)
ouvre et ferme Vite sur 127.0.0.1:5289 et une salle éphémère par essai.

~~~powershell
rustup override set 1.88.0-x86_64-pc-windows-gnu
$env:CARGO_BUILD_JOBS='1'
corepack pnpm install --frozen-lockfile
corepack pnpm build:wasm
npm.cmd install --prefix target/browser playwright@1.57.0
target/browser/node_modules/.bin/playwright.cmd install chromium
apps/server/node_modules/.bin/tsx.cmd docs/benchmarks/recits/penurie/acces/sortie/passage/poste/rythme/duo/jeu.mjs
~~~
