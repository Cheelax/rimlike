# Paul saigne pendant le raid

Résultats historiques du protocole 15. Voir [le suivi en v16](suivi.md).

Démarrer un solo dans Chromium avec le client de développement. Pour
reproduire le raid, exécuter dans la console du client, une fois la carte ouverte.

```js
const d = window.__rimlike
d.paused = true
const { WasmSim } = await import("/src/wasm/sim.js")
const s = WasmSim.new_in_biome(30n, 64, 64, 6)
s.trigger_raid()
s.step(900)
const scene = s.snapshot()
s.free()
d.loadSnapshot(scene)
```

Après chargement, faire `d.selected = 1` et `d.actions.focusPawn(1)`.
La pause sert à comparer les mêmes 900 premiers ticks. Cliquer sur
« Envoyer Theo », avancer par `await d.rpc("step", 340)`. Recharger
la même scène avant d'envoyer Antoine et avancer de 370 ticks. Pour
annuler, cliquer après 25 ticks et en jouer encore 25. On peut aussi
relancer par `d.paused = false` et ouvrir le journal avec N. En temps
réel, le tick progresse pendant le secours.

| Comparaison | Antoine en route |
| --- | --- |
| ![Theo et Antoine](secours-choix.png) | ![Trajet après 25 ticks](secours-trajet.png) |
| **Theo comprime en 157 ticks et termine en 337** | **Antoine arrive trop loin de Paul après 365 ticks** |
| ![Pansement de Paul](secours-soin.png) | ![Paul a bougé](secours-interruption.png) |

[Annulation après 25 ticks et retour au triage](secours-annulation.png).
Paul survit dans les trois branches à 1 800 ticks, y compris sans ordre.
Un second saignement peut survenir pendant le bandage. Un autre colon peut
reprendre les soins après une interruption.

## Essais appariés

`cargo run --release -p sim --example first_aid` lance un raid au début
de chaque carte 64 × 64 à K = 1, graines 1 à 32 dans chaque biome.
On retient dans les 4 000 ticks suivants la première hémorragie avec
deux candidats. Une forêt n’offre pas cette situation. On recharge trois
fois le même état, sans autre commande pendant 1 800 ticks (30 s à ×1).
A et B désignent le premier et le deuxième délai estimé, départagés par id.

| Biome | Décision | Saignement arrêté au moins une fois | Délai moyen si arrêté (ticks) | Blessé vivant à la fin | Colons vivants en moyenne | Occupation moyenne (ticks) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Forêt tempérée | Auto | 20/31 | 643 | 18/31 | 2,52 | 637 |
| Forêt tempérée | A | 20/31 | 288 | 14/31 | 2,42 | 688 |
| Forêt tempérée | B | 24/31 | 646 | 24/31 | 2,68 | 716 |
| Désert | Auto | 19/32 | 669 | 17/32 | 2,47 | 614 |
| Désert | A | 24/32 | 336 | 20/32 | 2,44 | 763 |
| Désert | B | 19/32 | 584 | 18/32 | 2,47 | 731 |

Le délai compte les ticks jusqu'au premier état vivant sans hémorragie,
toutes causes et reprises automatiques comprises (0 dans le CSV si absent).
Les sous-groupes diffèrent. L’occupation additionne les ticks observés en
Tend pour ce patient, marche et reprises incluses. Elle ne chiffre ni les
frappes perdues ni la production. Seuls cinq ordres sur 126 vont eux-mêmes
au bout du bandage. La cible mobile peut quitter le chevet et la mêlée peut
tuer même après compression. Les positions et portées ennemies sont celles
de la consultation, sans prédiction des déplacements ni des lignes de tir.

Ces petits échantillons conditionnels ne disent pas quelle stratégie gagne
sur une colonie installée, en partie longue ou à K = 30. Mesurer ensuite
une nouvelle tentative de suivi quand le blessé s'éloigne, avec limite de
distance et réévaluation du danger.
