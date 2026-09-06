//! Chercher un poste ne doit pas coûter un balayage de carte, ni un A\* raté.
//!
//! Le dépeçage a été le point chaud d'une campagne tombée à **2 600 ticks/s**
//! (`crates/sim-cli/CAMPAIGN-FINDINGS.md`, §3, « le poste hors d'atteinte ») :
//! un colon retenait le poste le plus proche de sa dépouille sans se demander
//! s'il y menait un chemin, la ramassait, découvrait le mur, la reposait — et
//! recommençait au tick suivant. Trois correctifs l'ont éteint le même jour
//! (poste vérifié au démarrage, index de régions, poste demandé avant la
//! charge), et la première scène ci-dessous est celle du constat : une
//! dépouille et un poste **mutuellement inatteignables** sur une carte 64×64 —
//! la dépouille sur un îlot, le poste dans un réduit de roche, les colons entre
//! les deux. Elle vérifie que la démonstration tient : **zéro** A\*.
//!
//! Ce qui restait, et que cette scène mesure aussi, c'est la **liste des
//! candidats** : `try_start_butcher`, comme la cuisine, la fabrication et la
//! recherche, dressait la liste des postes en parcourant **toutes** les cases
//! de la carte — 4 096 lectures sur 64×64, 16 384 sur 128×128 — à chaque
//! appel, alors que `Map` savait déjà combien il y en avait. C'est l'invariant
//! « pas de balayage de carte sans court-circuit » : le compteur servait de
//! garde à l'entrée, pas de domaine à la recherche. La carte tient maintenant
//! la liste de ces cases (`Map::feature_tiles`), sur le modèle de
//! `stockpile_tiles` et `grave_tiles`.
//!
//! Ces tests mesurent du **travail** (`Sim::job_paths`, A\* lancés par la
//! recherche de travail ; `Sim::station_scans`, cases examinées pour dresser
//! la liste des postes), jamais du temps : un chronomètre ne veut rien dire en
//! intégration continue. Ce qu'ils vérifient tient en une phrase — le coût de
//! la recherche d'un poste par tick ne dépend que du nombre de postes, jamais
//! de la surface de la carte, et le dépeçage se fait quand même dès qu'un
//! poste est à portée.

use sim::testmap::map_from;
use sim::{Feature, ItemKind, Job, Sim};

/// Dix secondes de jeu : une vingtaine de salves par colon désœuvré, et des
/// centaines de recherches pour un colon qui vient de flâner.
const TICKS: u64 = 600;
/// Colons posés par `Sim::from_map`.
const COLONISTS: u64 = 3;
/// Postes de fabrication de la scène : **un seul**. C'est le domaine que la
/// recherche a le droit d'examiner à chaque appel — pas une case de plus.
const STATIONS: u64 = 1;
/// Côté de la carte du constat.
const SIZE: u32 = 64;
/// Côté intérieur du réduit de roche qui enferme le poste.
const ROOM: u32 = 5;
/// Côté de l'îlot de terre qui porte les dépouilles.
const ISLAND: u32 = 2;
/// Distance des colons au réduit comme à l'îlot, en cases.
const GAP: u32 = 10;
/// Dépouilles posées : sur l'îlot ou au pied des colons selon la scène.
const CORPSES: u32 = 4;

/// Où sont le poste et les dépouilles.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Layout {
    /// Le constat : le poste dans le réduit, les dépouilles sur l'îlot. Rien
    /// ne communique avec rien.
    BothSealed,
    /// Le poste dans le réduit, les dépouilles sous la main des colons.
    SpotSealed,
    /// Le poste à portée, les dépouilles sur l'îlot.
    CorpsesSealed,
    /// Tout à portée : le garde-fou.
    Open,
}

/// Carte plate `size × size` de terre nue — l'herbe prendrait feu au-dessus de
/// `GRASS_FIRE_TEMP` et la lutte contre l'incendie brouillerait la mesure.
/// `Sim::from_map` y pose trois colons au centre ; tout est repéré par rapport
/// à ce centre pour que la même scène tienne à n'importe quelle taille.
///
/// À l'est, un carré de terre ceint de roche : ses voisines intérieures sont
/// franchissables et pourtant hors d'atteinte, exactement ce que l'index de
/// régions sait démontrer. À l'ouest, un carré de terre ceint d'eau profonde :
/// personne n'y pose le pied, et l'îlot ne communique pas plus avec le réduit
/// qu'avec les colons.
fn scene(size: u32, layout: Layout) -> Sim {
    let (cx, cy) = (size / 2, size / 2);
    let (rx0, ry0) = (cx + GAP, cy - ROOM / 2);
    let room = (rx0 - 1..rx0 + ROOM + 1, ry0 - 1..ry0 + ROOM + 1);
    let inside = (rx0..rx0 + ROOM, ry0..ry0 + ROOM);
    let (ix0, iy0) = (cx - GAP - ISLAND, cy - ISLAND / 2);
    let water = (ix0 - 1..ix0 + ISLAND + 1, iy0 - 1..iy0 + ISLAND + 1);
    let island = (ix0..ix0 + ISLAND, iy0..iy0 + ISLAND);
    let rows: Vec<String> = (0..size)
        .map(|y| {
            (0..size)
                .map(|x| {
                    if room.0.contains(&x) && room.1.contains(&y) {
                        if inside.0.contains(&x) && inside.1.contains(&y) {
                            ','
                        } else {
                            '#'
                        }
                    } else if water.0.contains(&x) && water.1.contains(&y) {
                        if island.0.contains(&x) && island.1.contains(&y) {
                            ','
                        } else {
                            'W'
                        }
                    } else {
                        ','
                    }
                })
                .collect()
        })
        .collect();
    let refs: Vec<&str> = rows.iter().map(String::as_str).collect();
    let mut s = Sim::from_map(1, map_from(&refs));
    let spot = match layout {
        Layout::BothSealed | Layout::SpotSealed => (rx0 + ROOM / 2, ry0 + ROOM / 2),
        // Hors du carré de trois cases où les colons sont posés.
        Layout::CorpsesSealed | Layout::Open => (cx - 3, cy),
    };
    s.map_mut()
        .set_feature(spot.0, spot.1, Feature::CraftingSpot);
    assert_eq!(s.map().crafting_spot_count(), STATIONS as u32);
    for k in 0..CORPSES {
        let (x, y) = match layout {
            Layout::BothSealed | Layout::CorpsesSealed => (ix0 + k % ISLAND, iy0 + k / ISLAND),
            Layout::SpotSealed | Layout::Open => (cx - 2 + k, cy + 3),
        };
        s.spawn_item(ItemKind::DeerCorpse, 1, x, y);
    }
    // L'index de régions se recalcule au début du tick : un tour à vide, et la
    // scène est prête à être mesurée.
    s.step(&[]);
    let center = s.pawns()[0].tile();
    // Le poste est infranchissable, donc sans région : c'est sa voisine de
    // terre qu'on interroge, celle où le colon se tiendrait.
    assert_eq!(
        s.map().same_region(center, (spot.0 + 1, spot.1)),
        Some(matches!(layout, Layout::CorpsesSealed | Layout::Open)),
        "le poste n'est pas où la scène le veut"
    );
    let corpse = &s.items()[0];
    assert_eq!(
        s.map().same_region(center, (corpse.x, corpse.y)),
        Some(matches!(layout, Layout::SpotSealed | Layout::Open)),
        "la dépouille n'est pas où la scène la veut"
    );
    s
}

/// (A\* lancés par la recherche de travail, cases examinées pour lister les
/// postes) pendant `TICKS` ticks de la scène.
fn work(size: u32, layout: Layout) -> (u64, u64) {
    let mut s = scene(size, layout);
    let (paths, scans) = (s.job_paths(), s.station_scans());
    for _ in 0..TICKS {
        s.step(&[]);
    }
    (s.job_paths() - paths, s.station_scans() - scans)
}

/// Plafond des cases examinées : à chaque appel, la recherche du dépeçage lit
/// la liste des postes — `STATIONS` cases — et rien d'autre ; et un colon ne
/// cherche pas plus d'une fois par tick. Mesuré : **37** appels en six cents
/// ticks (les colons désœuvrés sont freinés par `RETRY_TICKS`), donc **37**
/// cases examinées après correction, sur 64×64 comme sur 128×128 — contre
/// **151 552** et **606 208** avant, soit 4 096 puis 16 384 cases lues par
/// appel.
const CEILING: u64 = TICKS * COLONISTS * STATIONS;

#[test]
fn une_depouille_et_un_poste_mutuellement_inatteignables_ne_coutent_aucun_a_star() {
    // La scène du constat. Trois questions, trois démonstrations gratuites :
    // le poste est-il tenable (index de régions, avant toute recherche), la
    // dépouille est-elle joignable (même index), et — quand les deux le sont —
    // le poste est vérifié **avant** d'envoyer le colon. Aucune des trois ne
    // lance d'A\* ici.
    for layout in [
        Layout::BothSealed,
        Layout::SpotSealed,
        Layout::CorpsesSealed,
    ] {
        let (paths, _) = work(SIZE, layout);
        assert_eq!(paths, 0, "{paths} A* lancés pour rien");
    }
}

#[test]
fn chercher_le_poste_ne_balaie_plus_la_carte() {
    let (_, scans) = work(SIZE, Layout::BothSealed);
    assert!(
        scans <= CEILING,
        "poste et dépouille murés : {scans} cases examinées pour lister les postes, plafond {CEILING}"
    );
}

#[test]
fn le_cout_de_la_liste_des_postes_ne_depend_pas_de_la_surface() {
    // Quatre fois la surface (64×64 → 128×128). Avant, la note suivait
    // exactement le rapport des surfaces : chaque appel lisait la carte.
    let (_, petite) = work(SIZE, Layout::BothSealed);
    let (_, grande) = work(2 * SIZE, Layout::BothSealed);
    assert!(
        grande <= petite * 3 / 2,
        "quadrupler la surface a multiplié la liste des postes : {petite} → {grande}"
    );
}

#[test]
fn un_poste_a_portee_depece_quand_meme() {
    // Le garde-fou du lot : lire une liste plutôt que la carte ne doit pas
    // faire perdre un poste, et le dépeçage doit aboutir.
    let mut s = scene(SIZE, Layout::Open);
    let mut butchered = false;
    for _ in 0..TICKS {
        s.step(&[]);
        butchered |= s
            .pawns()
            .iter()
            .any(|p| matches!(p.job, Job::Butcher { .. }));
    }
    assert!(butchered, "aucun colon n'est parti dépecer");
    assert!(
        s.items()
            .iter()
            .any(|i| i.kind == ItemKind::Meat && i.count > 0),
        "le dépeçage n'a rien produit"
    );
}

#[test]
fn la_liste_des_postes_voyage_avec_le_snapshot() {
    // La liste décide où un colon va dépecer : elle est de l'état, donc du
    // snapshot. Une sim relue a la même liste, le même hash, et reste égale.
    let mut a = scene(SIZE, Layout::Open);
    for _ in 0..60 {
        a.step(&[]);
    }
    let b = Sim::restore(&a.snapshot()).expect("snapshot relisible");
    assert_eq!(
        a.map().feature_tiles(Feature::CraftingSpot),
        b.map().feature_tiles(Feature::CraftingSpot)
    );
    assert_eq!(
        a.map().feature_tiles(Feature::CraftingSpot).len(),
        STATIONS as usize
    );
    assert_eq!(a.state_hash(), b.state_hash());
    assert_eq!(a, b);
}
