//! Combattre le feu ne doit plus coûter quarante-huit A\* par colon et par
//! tick — ni un seul A\* pour un foyer hors d'atteinte.
//!
//! Constat n°6 de `crates/sim-cli/CAMPAIGN-FINDINGS.md` : profil `sample` sur
//! un incendie, **99 % des échantillons** dans `find_job` →
//! `try_start_firefight` → `path_beside_fire` → `path::find_path_for`. Un colon
//! inactif relançait sa recherche **à chaque tick** tant qu'un foyer brûlait
//! dans son rayon, et cette recherche valait jusqu'à six foyers × huit voisines
//! = quarante-huit recherches de chemin. Le même incendie coûtait 0,3 s ou
//! 66 s en `debug` selon que des colons étaient à portée ou non ; les tests
//! statistiques du feu ont dû enfermer les colons dans un enclos de roche pour
//! tourner.
//!
//! Ce qui coûte n'est pas l'A\* qui **aboutit** — il s'arrête sur sa cible —
//! mais celui qui **échoue** : il explore toute la région où se tient le colon
//! avant de rendre `None`. D'où la scène ci-dessous : un réduit de roche
//! hermétique, où alternent colonnes d'arbres en feu et colonnes de terre nue.
//! Les colonnes de terre sont franchissables, ne brûlent pas et jouxtent les
//! flammes : ce sont exactement les voisines que `path_beside_fire` retient…
//! et aucune n'est atteignable. Un foyer de ce réduit est donc le pire cas
//! possible, et il y en a autant qu'on veut.
//!
//! **Second temps (2026-09-06, le même jour).** Une fois la lutte bornée à
//! `PATH_ATTEMPTS` A\* par colon et par salve, l'index de régions
//! (`sim::regions`) devait rendre ces A\*-là gratuits : un foyer dont aucune
//! voisine ne communique avec le colon est démontré hors d'atteinte en une
//! lecture. Il ne le faisait pas, pour une raison de **calendrier** : le feu
//! consume ses arbres au tick `% FIRE_INTERVAL == 0`, la lutte est réévaluée
//! au tick `% FIREFIGHT_RETRY == 0`, et les deux constantes sont égales. Un
//! arbre consumé change la franchissabilité, périme l'index, et l'index périmé
//! se tait — les six A\* de chaque colon exploraient donc toute la carte,
//! précisément aux ticks où la lutte cherchait. Mesuré sur un bosquet de
//! 20×20 arbres combattu par trois colons (60 graines) : 11 % des salves
//! tombaient sur un index périmé, et **93 %** du temps de l'incendie partait
//! dans ces A\*. Deux changements : `Sim::update` rafraîchit l'index une
//! seconde fois après le feu, avant les colons ; et `path_beside_fire` raye
//! les voisines d'une autre région **avant** de lancer quoi que ce soit, comme
//! `reach_adjacent` — `Sim::firefight_paths` compte donc désormais des A\*
//! lancés, plus des candidats examinés. Le même bosquet passe de 94 000 à
//! 930 000 ticks/s en `release`, et chaque A\* lancé engage une lutte.
//!
//! Les trois colons du réduit restent **inactifs**, et il le faut : un colon
//! qui a trouvé des flammes à sa portée les combat et ne cherche plus rien.
//! Le bosquet libre du décor est petit et proche exprès — assez pour prouver
//! que la lutte marche encore, trop petit pour occuper trois colons six cents
//! ticks.
//!
//! Ces tests mesurent du **travail** (`Sim::firefight_paths`, A\* lancés par la
//! lutte), jamais du temps : un chronomètre ne veut rien dire en intégration
//! continue. Ce qu'ils vérifient tient en une phrase — le coût de la lutte par
//! tick ne dépend ni du nombre de foyers, ni de la surface de la carte, ni de
//! ce que le feu consume, et le feu est quand même combattu.

use sim::fire::{FIRE_BURN_TICKS, FIREFIGHT_RETRY};
use sim::testmap::map_from;
use sim::{Climate, Command, Feature, Job, Sim, Weather};

/// Cinq secondes de jeu : assez pour que les trois colons éteignent le bosquet
/// libre et relancent ensuite leur recherche des centaines de fois.
const TICKS: u64 = 600;
/// Deux secondes de jeu : la tranche courte, pour la comparaison de surfaces —
/// sur une carte quatre fois plus grande, chaque A\* qui échoue coûte quatre
/// fois plus cher, et la conclusion se lit aussi bien sur deux cents ticks.
const SHORT: u64 = 200;
/// Colons posés par `Sim::from_map`.
const COLONISTS: u64 = 3;
/// `jobs::PATH_ATTEMPTS`, qui n'est pas public : la borne d'essais d'une
/// recherche, foyers et voisines confondus.
const PATH_ATTEMPTS: u64 = 6;

/// Distance des colons au mur du réduit, en cases. Bien à l'intérieur de
/// `fire::FIREFIGHT_RADIUS` (25) : les foyers murés **sont** l'affaire des
/// colons, c'est tout le problème.
const GAP: u32 = 15;
/// Colonnes d'arbres du réduit. Le réduit grandit ensuite en hauteur, pas en
/// largeur : c'est ce qui garde ses foyers dans le rayon de lutte quand on en
/// demande deux cents.
const ROOM_COLS: u32 = 4;
/// Bosquet libre, à quatre cases des colons : deux cases de côté, quatre
/// arbres, atteignables. C'est lui qui prouve qu'accélérer la lutte ne l'a pas
/// arrêtée.
const GROVE: u32 = 2;
const GROVE_GAP: u32 = 4;

/// Le réduit, ses colonnes et sa carte : ce que `scene` et
/// `walled_in_two_waves` partagent.
struct Room {
    x0: u32,
    y0: u32,
    rows: u32,
}

impl Room {
    fn tree_columns(&self) -> impl Iterator<Item = u32> + '_ {
        (self.x0..self.x0 + 2 * ROOM_COLS + 1).skip(1).step_by(2)
    }
}

/// Carte plate `size × size` de terre nue — l'herbe prendrait feu au-dessus de
/// `GRASS_FIRE_TEMP` et l'incendie sortirait du décor. `Sim::from_map` y pose
/// trois colons au centre. Tout est repéré par rapport à ce centre pour que la
/// même scène tienne à n'importe quelle taille de carte.
///
/// `fires` arbres dans le réduit muré, plus, si `grove`, les quatre du bosquet
/// libre. Rien n'est allumé : c'est à l'appelant de le faire.
fn build(size: u32, fires: u32, grove: bool) -> (Sim, Room) {
    assert!(fires % ROOM_COLS == 0, "réduit incomplet");
    let rows = fires / ROOM_COLS;
    let (cx, cy) = (size / 2, size / 2);
    // Réduit : intérieur en colonnes alternées arbre / terre nue, ceint d'un
    // mur de roche d'une case.
    let x0 = cx + GAP;
    let y0 = cy - rows / 2;
    let room_x = x0..x0 + 2 * ROOM_COLS + 1;
    let room_y = y0..y0 + rows;
    let wall_x = x0 - 1..x0 + 2 * ROOM_COLS + 2;
    let wall_y = y0 - 1..y0 + rows + 1;
    // Bosquet libre, du côté opposé.
    let grove_x = cx - GROVE_GAP - GROVE..cx - GROVE_GAP;
    let grove_y = cy..cy + GROVE;

    let rows_ascii: Vec<String> = (0..size)
        .map(|y| {
            (0..size)
                .map(|x| {
                    if room_x.contains(&x) && room_y.contains(&y) {
                        // Une colonne sur deux porte un arbre ; l'autre reste
                        // de la terre nue, franchissable et hors d'atteinte.
                        if (x - x0) % 2 == 1 { 'T' } else { ',' }
                    } else if wall_x.contains(&x) && wall_y.contains(&y) {
                        '#'
                    } else if grove && grove_x.contains(&x) && grove_y.contains(&y) {
                        'T'
                    } else {
                        ','
                    }
                })
                .collect()
        })
        .collect();
    let refs: Vec<&str> = rows_ascii.iter().map(String::as_str).collect();
    let mut s = Sim::from_map(1, map_from(&refs));
    // Temps sec et stable : ni la pluie ni la foudre ne doivent décider du
    // résultat.
    s.force_weather(Weather::Clear, u64::MAX);
    // Un tick pour que la couche « intérieur » et les colons soient posés.
    s.step(&[]);
    let center = s.colony_center().expect("colonie éteinte");
    assert!(
        sim::map::chebyshev(center, (x0 + 2 * ROOM_COLS - 1, y0 + rows - 1))
            <= sim::fire::FIREFIGHT_RADIUS,
        "le réduit est hors du rayon de lutte, la scène ne mesure rien : {center:?}"
    );
    (s, Room { x0, y0, rows })
}

/// Allume les rangées `rows` du réduit ; rend le nombre d'arbres qui ont pris.
/// Un arbre qui brûle déjà — le feu se transmet d'une rangée à l'autre dans
/// une même colonne — ne compte pas, c'est à l'appelant de dire s'il l'exige.
fn light_rows(s: &mut Sim, room: &Room, rows: std::ops::Range<u32>) -> u32 {
    let mut lit = 0;
    for y in rows {
        for x in room.tree_columns() {
            if s.ignite(x, y) {
                lit += 1;
            }
        }
    }
    lit
}

/// La scène historique : `fires` foyers murés et les quatre du bosquet libre,
/// tous allumés d'un coup.
fn scene(size: u32, fires: u32) -> Sim {
    let (mut s, room) = build(size, fires, true);
    let lit = light_rows(&mut s, &room, room.y0..room.y0 + room.rows);
    assert_eq!(lit, fires, "des arbres murés n'ont pas pris");
    let (cx, cy) = (size / 2, size / 2);
    for y in cy..cy + GROVE {
        for x in cx - GROVE_GAP - GROVE..cx - GROVE_GAP {
            assert!(s.ignite(x, y), "l'arbre libre n'a pas pris ({x}, {y})");
        }
    }
    assert_eq!(
        s.map().fire_count(),
        fires + GROVE * GROVE,
        "foyers manquants"
    );
    s
}

/// Ticks entre les deux vagues de `walled_in_two_waves` : la première se
/// consume pendant que la seconde brûle encore.
const WAVE_GAP: u64 = 300;

/// Le réduit seul, sans bosquet libre, allumé en **deux vagues** séparées de
/// `WAVE_GAP` ticks. C'est le décalage qui compte : quand la première vague se
/// consume (`FIRE_BURN_TICKS` après son allumage), la seconde brûle encore, et
/// les colons cherchent donc un foyer **au tick même** où un arbre vient de
/// disparaître de la carte. Rien d'autre ne bouge : les colons n'ont rien à
/// bâtir ni à miner, seule la consommation périme l'index de régions.
///
/// Entre les deux vagues, le feu gagne de lui-même quelques arbres de la
/// seconde par les colonnes — allumés à des ticks différents, donc consumés à
/// des ticks différents : autant de salves de plus sur un index qui vient de
/// changer. On exige seulement qu'à la fin tout le réduit brûle.
fn walled_in_two_waves(size: u32, fires: u32) -> Sim {
    let (mut s, room) = build(size, fires, false);
    let half = room.rows / 2;
    let lit = light_rows(&mut s, &room, room.y0..room.y0 + half);
    assert_eq!(lit, half * ROOM_COLS, "la première vague n'a pas pris");
    for _ in 0..WAVE_GAP {
        s.step(&[]);
    }
    light_rows(&mut s, &room, room.y0 + half..room.y0 + room.rows);
    assert_eq!(s.map().fire_count(), fires, "foyers manquants");
    s
}

/// A\* lancés par la lutte pendant `TICKS` ticks de la scène.
fn paths(size: u32, fires: u32) -> u64 {
    paths_for(size, fires, TICKS)
}

fn paths_for(size: u32, fires: u32, ticks: u64) -> u64 {
    let mut s = scene(size, fires);
    let before = s.firefight_paths();
    for _ in 0..ticks {
        s.step(&[]);
    }
    s.firefight_paths() - before
}

/// Plafond : par colon et par **salve** (un tick sur `FIREFIGHT_RETRY`), la
/// recherche a droit à `PATH_ATTEMPTS` A\*, pas un de plus — et une seule
/// recherche par colon et par salve, `drop_work_for_fire` et `find_job` se
/// partageant la réponse. Mesuré : **10 688** et **11 208** A\* (40 et 200
/// foyers) avant la première correction, **461** après elle — c'étaient alors
/// des candidats examinés, presque tous rejetés en O(1) par l'index de régions
/// — et **5** depuis que le compteur ne voit que les A\* lancés : les cinq
/// luttes engagées sur le bosquet libre. Le scénario passe de 49 à 1 153
/// ticks/s en `release`.
const CEILING: u64 = TICKS * COLONISTS * PATH_ATTEMPTS / FIREFIGHT_RETRY;

#[test]
fn un_foyer_inatteignable_ne_relance_plus_un_a_star_par_tick() {
    let paths = paths(96, 40);
    assert!(
        paths <= CEILING,
        "réduit de 40 foyers : {paths} A* lancés, plafond {CEILING}"
    );
}

#[test]
fn le_cout_de_la_lutte_ne_depend_pas_du_nombre_de_foyers() {
    // Cinq fois plus de foyers murés : avant, la borne d'essais tenait déjà le
    // **nombre** de foyers examinés, mais chacun coûtait ses huit voisines.
    let peu = paths(96, 40);
    let beaucoup = paths(96, 200);
    assert!(
        beaucoup <= peu * 3 / 2,
        "cinq fois plus de foyers ont multiplié la lutte : {peu} → {beaucoup}"
    );
    assert!(
        beaucoup <= CEILING,
        "réduit de 200 foyers : {beaucoup} A* lancés, plafond {CEILING}"
    );
}

#[test]
fn le_cout_de_la_lutte_ne_depend_pas_de_la_surface() {
    // Quatre fois la surface (96×96 → 192×192). Le compteur ne voit pas le
    // prix d'un A\*, seulement leur nombre — mais c'est bien la surface qui
    // fait ce prix quand la recherche échoue, puisqu'elle explore toute la
    // région du colon avant de rendre `None`. C'est aussi pour cela que cette
    // comparaison-là tourne sur `SHORT` ticks et non `TICKS` : sur 192×192,
    // chaque A\* qui échoue explore 36 864 cases, et le test en `debug` y
    // passerait plus d'une minute pour la même conclusion.
    let petite = paths_for(96, 40, SHORT);
    let grande = paths_for(192, 40, SHORT);
    assert!(
        grande <= petite * 3 / 2,
        "quadrupler la surface a multiplié la lutte : {petite} → {grande}"
    );
}

#[test]
fn un_foyer_mure_ne_coute_aucun_a_star_meme_quand_le_feu_consume() {
    // Le réduit seul, en deux vagues : la première se consume pendant que la
    // seconde brûle. Avant le second rafraîchissement de l'index dans
    // `Sim::update`, chaque consommation périmait l'index au tick même où les
    // colons cherchaient, et les six A\* de chacun exploraient toute la carte.
    // L'index est fait pour répondre « hors d'atteinte » en une lecture : ici,
    // il doit le faire à **chaque** salve, consommation ou pas.
    let mut s = walled_in_two_waves(96, 40);
    let paths = s.firefight_paths();
    let rebuilds = s.region_rebuilds();
    // Jusqu'à ce que la seconde vague soit consumée à son tour, avec de la
    // marge : le feu vieillit par pas de `FIRE_INTERVAL`.
    let horizon = u64::from(FIRE_BURN_TICKS) + WAVE_GAP;
    for _ in 0..horizon {
        s.step(&[]);
    }
    assert_eq!(s.map().fire_count(), 0, "le réduit brûle encore");
    assert!(
        s.region_rebuilds() >= rebuilds + 2,
        "les deux vagues devaient chacune rebâtir l'index : {} → {}",
        rebuilds,
        s.region_rebuilds()
    );
    assert_eq!(
        s.firefight_paths() - paths,
        0,
        "des A* ont été lancés vers des foyers que l'index démontre hors d'atteinte"
    );
}

#[test]
fn le_feu_est_quand_meme_combattu() {
    // Le garde-fou du lot : borner la recherche ne doit pas empêcher les
    // colons d'aller battre les flammes qu'ils peuvent atteindre.
    let mut s = scene(96, 40);
    let (cx, cy) = (48, 48);
    let grove_x = cx - GROVE_GAP - GROVE..cx - GROVE_GAP;
    let grove_y = cy..cy + GROVE;
    let mut fought = false;
    for _ in 0..TICKS {
        s.step(&[]);
        fought |= s
            .pawns()
            .iter()
            .any(|p| matches!(p.job, Job::Firefight { .. }));
    }
    assert!(fought, "aucun colon n'est parti battre les flammes");
    // Une case éteinte, c'est un arbre du bosquet libre qui ne brûle plus et
    // qui est encore debout : `FIRE_BURN_TICKS` (900) dépasse la durée du
    // test, aucun foyer ne s'éteint donc de lui-même.
    let saved = grove_y
        .flat_map(|y| grove_x.clone().map(move |x| (x, y)))
        .filter(|&(x, y)| s.map().fire_at(x, y) == 0 && s.map().feature(x, y) == Feature::Tree)
        .count();
    assert!(saved > 0, "aucun foyer du bosquet libre n'a été éteint");
}

// ----------------------------------------------------------------------
// L'incendie de bosquet : la scène du banc d'équilibrage, colons à portée
// ----------------------------------------------------------------------

/// Bosquet dense de 20×20 arbres sur de la terre nue, le même que celui de
/// `tests/balance_fire.rs`, mais sur une carte assez étroite pour que les
/// trois colons naissent à portée de lutte : le bord du bosquet est à
/// quatorze cases de leur point d'apparition. Plein été, temps clair : le feu
/// se propage franchement et consume ses arbres pendant toute la durée de la
/// lutte — le bosquet est donc traversé de poches de terre nue que les flammes
/// bordent et que les arbres restants murent. C'est la scène de la mesure
/// « 93 % du temps » en tête de fichier.
fn grove_in_reach(seed: u64) -> Sim {
    const WIDTH: u32 = 70;
    const HEIGHT: u32 = 28;
    const SIDE: u32 = 20;
    const X0: u32 = 2;
    const Y0: u32 = 4;
    let rows: Vec<String> = (0..HEIGHT)
        .map(|y| {
            (0..WIDTH)
                .map(|x| {
                    if (X0..X0 + SIDE).contains(&x) && (Y0..Y0 + SIDE).contains(&y) {
                        'T'
                    } else {
                        ','
                    }
                })
                .collect()
        })
        .collect();
    let refs: Vec<&str> = rows.iter().map(String::as_str).collect();
    let mut s = Sim::from_map_with_climate(seed, map_from(&refs), Climate::new(300, 0));
    s.force_weather(Weather::Clear, u64::MAX);
    let center = s.colony_center().expect("colonie éteinte");
    assert!(
        sim::map::chebyshev(center, (X0 + SIDE - 1, Y0 + SIDE / 2)) <= sim::fire::FIREFIGHT_RADIUS,
        "le bosquet est hors du rayon de lutte : {center:?}"
    );
    s.step(&[Command::Ignite {
        x: X0 + SIDE / 2,
        y: Y0 + SIDE / 2,
    }]);
    assert!(
        s.map().fire_count() > 0,
        "graine {seed} : le bosquet n'a pas pris"
    );
    s
}

/// Un incendie de bosquet dure quelques milliers de ticks ; au-delà, c'est que
/// quelque chose ne s'éteint pas.
const GROVE_MAX_TICKS: u64 = 60_000;

#[test]
fn un_bosquet_combattu_ne_lance_que_les_a_star_qui_engagent_une_lutte() {
    // Depuis l'index de régions, un A\* de lutte ne peut échouer que si
    // l'index se tait ; et l'index ne se tait plus aux salves. Chaque A\*
    // lancé doit donc **aboutir**, et un A\* qui aboutit engage une lutte —
    // sauf le colon qui, sa besogne lâchée, préfère dormir ou manger : on en
    // tolère un par colon. Mesuré sur 60 graines : 706 A\* pour 706 luttes
    // engagées ; avant la correction, 2 259 candidats comptés pour 7 luttes
    // sur la graine 1.
    for seed in 1..=3 {
        let mut s = grove_in_reach(seed);
        let paths = s.firefight_paths();
        let rebuilds = s.region_rebuilds();
        let mut fights_started = 0u64;
        let mut fought_ticks = 0u64;
        let mut previous: Vec<Option<(u32, u32)>> = Vec::new();
        let mut ticks = 0;
        while s.map().fire_count() > 0 && ticks < GROVE_MAX_TICKS {
            s.step(&[]);
            ticks += 1;
            let now: Vec<Option<(u32, u32)>> = s
                .pawns()
                .iter()
                .map(|p| match p.job {
                    Job::Firefight { at, .. } => Some(at),
                    _ => None,
                })
                .collect();
            for (k, at) in now.iter().enumerate() {
                if at.is_some() {
                    fought_ticks += 1;
                    if previous.get(k).copied().flatten() != *at {
                        fights_started += 1;
                    }
                }
            }
            previous = now;
        }
        assert_eq!(
            s.map().fire_count(),
            0,
            "graine {seed} : le bosquet brûle encore"
        );
        assert!(
            s.region_rebuilds() > rebuilds,
            "graine {seed} : aucun arbre consumé, la scène ne mesure rien"
        );
        let launched = s.firefight_paths() - paths;
        assert!(
            launched <= fights_started + COLONISTS,
            "graine {seed} : {launched} A* lancés pour {fights_started} luttes engagées ({fought_ticks} ticks de lutte)"
        );
    }
}

#[test]
fn le_compteur_de_mesure_ne_touche_pas_a_letat() {
    // `Sim::firefight_paths` compte du travail, pas de l'état : deux sims
    // arrivées au même endroit restent égales et de même hash, et un
    // aller-retour de snapshot ne fait pas revenir le compteur.
    let mut a = scene(96, 40);
    for _ in 0..300 {
        a.step(&[]);
    }
    let b = Sim::restore(&a.snapshot()).expect("snapshot relisible");
    assert_eq!(a.state_hash(), b.state_hash());
    assert_eq!(a, b);
    assert!(a.firefight_paths() > 0);
    assert_eq!(
        b.firefight_paths(),
        0,
        "le compteur ne sort pas du snapshot"
    );
}
