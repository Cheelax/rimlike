# Rendez-vous à couvert après le pansement

[Point de départ et sauvegardes](soutien.md) · [216 observations](rendez-vous.csv)

## Forêt 4, K1

À d780, Zoe vient de comprimer la plaie de Victor. Elle saigne.
[Deux choix](rdv-avant-1-0-500.jpg) permettent d’envoyer Thomas. Sans
clic, le triage habituel continue. Avec le rendez-vous, Zoe termine
d’abord le pansement à d960 comme dans les deux autres branches.
Elle remonte six cases de (15, 27) vers (9, 21).
L’archer revient à portée à d1115 au journal. Le moteur libère Zoe
et Thomas conserve son travail. [Le sang s’arrête](rdv-fin.jpg) à
d1154 en fin de pas. Le journal date les événements au début du pas.

Le moteur cherche sur les huit dernières cases précédant le patient,
en remontant le trajet du renfort, le premier point hors de portée
avec deux cases de marge. Ce couvert est une distance de sécurité,
sans bonus de défense. Le moteur recalcule ce choix une fois au départ,
vérifie la possibilité de se replier sans se rapprocher des menaces,
puis surveille la destination, le pas suivant et les besoins vitaux.
Le retour du danger, la compression ou la limite de 480 ticks mettent
fin à l’attente. Une destination indisponible laisse le soutien direct
continuer. Un feu sous le renfort peut interrompre son soin.
Deux corrections ordinaires du suivi au plus, aucune recherche de
nouvel abri pendant la marche.

### Comparaison au même tick

Pour les trois clics à 500 ms de la PR 87, le soutien simple recalcule
à d1146 et d1170 puis s’interrompt à d1225 au journal. Aucune compression
sur ordre. À d1225 Thomas est en (12, 30) et Zoe en (11, 32).
Une reprise automatique finit par arrêter le saignement à d2629.
Les quatre délais partent de la première offre. La dernière ligne
simule 1,5 s à ×1. Les lectures Chromium ont leur propre chronologie.

| Ordre après | Sans ordre | Soutien direct | Rendez-vous | Exposition de Thomas à d5000, dans le même ordre |
|---|---:|---:|---:|---|
| d822 | d2681 | d2629 automatique | d1154 | 741 / 876 / 901 |
| d829 | d2681 | d2629 automatique | d1154 | 741 / 862 / 901 |
| d831 | d2681 | d2629 automatique | d1154 | 741 / 858 / 901 |
| d870 | d2681 | d1377 | d1154 | 741 / 989 / 901 |

Santé de Zoe à d1800, PV / sang / débit / plaies. Exposition de Zoe
depuis le pas suivant la décision jusqu’à d1800. Coût pour Thomas
jusqu’à d5000 en ticks de soin de Zoe et de combat, reprises incluses.

| Délai | Choix | Santé de Zoe | Exposition | Soin / combat |
|---|---|---|---:|---:|
| 42 | Aucun | 812 / 627 / 58 / 4 | 929 | 1001 / 1035 |
| 42 | Direct | 910 / 761 / 29 / 2 | 931 | 2108 / 790 |
| 42 | Repli | 911 / 951 / 0 / 2 | 873 | 3306 / 756 |
| 90 | Aucun | 812 / 627 / 58 / 4 | 881 | 1001 / 987 |
| 90 | Direct | 725 / 760 / 31 / 5 | 916 | 3249 / 859 |
| 90 | Repli | 900 / 931 / 0 / 2 | 832 | 3129 / 758 |

Les trois vivent à d5000. Thomas est intact aux deux horizons.
Victor reste à terre sans saignement, 735 PV et 171 de sang à d1800,
1000 et 251 à d5000. À d5000 Zoe est à terre sans ordre, debout
avec les deux formes de soutien. Après le repli il lui reste une
plaie. À d822 le repli coûte 34 ticks de combat et 25 ticks à portée
supplémentaires à Thomas par rapport au soutien direct.

## Témoins de la PR 87

Les 100 branches sans soutien supplémentaire reproduisent les deux
hashes v43 à d1800 et d5000. Pour les neuf branches éligibles, cloner
après 42, 49, 51 et 90 ticks. À délai égal, même première fin de soin
dans les trois modes sur les 36 comparaisons. Les décalages se recouvrent,
soit quatre cartes distinctes. Les expositions comptent les fins de pas
à portée, sans ligne de vue, jusqu’au décès ou à l’horizon.

| Carte | Comparaisons | Compressions sur ordre direct | Replis acceptés et compression sur ordre | Survivants à d5000 dans les trois modes |
|---|---:|---:|---:|---|
| F4 après remplacement | 4 | 1 | 4 | 3 |
| F6 avec et sans remplacement | 16 | 16 | 0 | 3 |
| F17 | 12 | 12 | 12 | 1 |
| D12 | 4 | 4 | 0 | 3 |

En F6 et D12 le bouton de repli est absent. Le banc force la demande
et vérifie son refus octet pour octet. En F17 +30 à délai 42, compression
à d764 en direct et d771 en repli. Le renfort passe 287 / 516 / 623 ticks
à portée et compte 4 / 3 / 3 plaies à d1800. Le titulaire meurt avant
d1800 et le renfort avant d5000 dans les trois modes. Seul le premier
patient survit. Aucun gain de survie démontré. Pas de conclusion à K30.

Pour reproduire, préparer AID_DIR comme dans [le banc de soutien](soutien.md)
puis exécuter les deux tests successivement.

    cargo test -p sim --lib delayed_support
    cargo test --release -p sim --lib support_cohort -- --ignored --nocapture

Les lignes rdv du CSV donnent les modes 0 sans nouvel ordre, 1 direct,
2 demande de repli. La colonne compression indique la première transition
de saignement à arrêt avec le renfort en soin au début du pas, zéro si
absente. sur_ordre distingue la mission active du retour au triage.
repli compte les fins de pas en activité 46. Les données de santé
restent vides après décès.

## Lecture sans pause

Chromium 159 sous Windows, rendu logiciel, 1540 × 950. Charger avant.bin
à d700 en solo, centrer sur Zoe et régler la vitesse avant de relancer.
Aucune pause ensuite. À la première image avec le bouton de rendez-vous
dans le DOM, déclencher un clic différé seulement si ce bouton existe
encore. Une lecture par ligne, captures comprises. Délais automatisés,
sans mesure de lecture humaine. Le rendu peut être en retard sur le Worker.

| Départ | Retour à ×1 activé | Attente prévue / réelle en ms | Vu à d | Réaction à d | Ordre au journal | Compression au journal |
|---|---|---|---:|---:|---:|---:|
| [×1](rdv-avant-1-0-500.jpg) | non | 500 / 552 | 790 | [821](rdv-reaction-1-0-500.jpg) | 824 | 1153 |
| [×1](rdv-avant-1-1-500.jpg) | oui | 500 / 581 | 788 | [821](rdv-reaction-1-1-500.jpg) | 824 | 1153 |
| [×10](rdv-avant-10-0-500.jpg) | non | 500 / 561 | 882 | [1198](rdv-reaction-10-0-500.jpg) | expiré | — |
| [×10](rdv-avant-10-1-500.jpg) | oui | 500 / 566 | 793 | [825](rdv-reaction-10-1-500.jpg) | 828 | 1153 |
| ×1 | non | 1500 / 1552 | 788 | 880 | 883 | 1153 |
| ×1 | oui | 1500 / 1563 | 789 | 881 | 884 | 1153 |
| ×10 | non | 1500 / 1579 | 891 | [1823](rdv-reaction-10-0-1500.jpg) | expiré | — |
| ×10 | oui | 1500 / 1578 | 790 | [883](rdv-reaction-10-1-1500.jpg) | 886 | 1153 |

À ×10 les 180 ticks disponibles durent 300 ms. Le rendez-vous ne
prolonge pas le premier pansement. Le ralentissement reste volontaire.
