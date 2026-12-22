#![allow(clippy::disallowed_types)]
//! Saison sèche appariée. Le chronomètre inclut les relevés.
use sim::{
    Biome, Climate, Command, Difficulty, Faction, Feature, ItemKind, Job, Sim, Species, Terrain,
    Weather, Zone,
};
use std::time::Instant;

fn camp(seed: u64, biome: Biome) -> Sim {
    let mut s = Sim::new_scaled_with_climate(seed, 64, 64, biome, Climate::new(340, 0), 1);
    s.set_difficulty(Difficulty::Peaceful);
    s.force_weather(Weather::Clear, 216001);
    for x in 24..=40 {
        for y in 24..=40 {
            let f = if (x, y) == (32, 24) || (x, y) == (32, 40) {
                Feature::DoorWood
            } else if (x == 24 || x == 40 || y == 24 || y == 40)
                && !s.pawns().iter().any(|p| p.tile() == (x, y))
            {
                Feature::WallWood
            } else if x == 28 && (29..=31).contains(&y) {
                Feature::Bed
            } else {
                Feature::None
            };
            s.map_mut().set_terrain(x, y, Terrain::Dirt);
            s.map_mut().set_feature(x, y, f);
            if (30..=34).contains(&x) && (30..=34).contains(&y) {
                s.map_mut().set_zone(x, y, Zone::Stockpile)
            }
        }
    }
    for (x, y) in [(12, 32), (49, 32), (32, 13), (32, 51)] {
        s.map_mut().set_terrain(x, y, Terrain::Grass);
        s.map_mut().set_feature(x, y, Feature::None);
        let id = s.spawn_animal(x, y, Species::Rabbit);
        s.pawn_mut(id).unwrap().faction = Faction::Colony;
    }
    s
}

// Le joueur consulte le même aperçu que le panneau toutes les 30 itérations.
// Menace prolongée ou feu maximal. Retour court en zone exposée et renfort
// le moins longtemps exposé, puis le plus rapide, puis le plus petit id.
fn relief(s: &Sim, id: u32) -> Option<(u32, u8)> {
    let v = s.fire_relief(id);
    let mut i = 3;
    let mut candidates = vec![];
    let mut n = 0;
    while i < v.len() {
        let r = &v[i..];
        if n == 0 && r[4] < 2 && r[5] < 3 {
            return None;
        }
        if n == 1 && (r[3] == u32::MAX || r[4] > 1) {
            return None;
        }
        if n >= 2 && r[3] != u32::MAX && r[4] <= v[7] {
            candidates.push((r[4], r[3], r[0], r[1] as u8));
        }
        n += 1;
        i += 9 + 2 * r[8] as usize;
    }
    candidates
        .into_iter()
        .min()
        .map(|(_, _, id, job)| (id, job))
}

fn main() {
    for biome in [Biome::Grassland, Biome::Savanna] {
        for mode in [4, 8, 9] {
            let mut times = vec![];
            let mut totals = [0u64; 21];
            for seed in 1..=32 {
                let previous = totals;
                let trace = std::env::var_os("TRACE").is_some();
                let mut health = Vec::new();
                let mut s = camp(seed, biome);
                let initial: Vec<_> = s
                    .pawns()
                    .iter()
                    .filter(|p| p.is_colonist() || p.is_livestock())
                    .map(|p| (p.id, p.is_livestock()))
                    .collect();

                let start = Instant::now();
                let mut sent = false;
                let mut recalled = false;
                for t in 0..216000u64 {
                    let day = t / 14400;
                    let turn = t % (6 * 14400);
                    let mut orders = vec![];
                    let make = |action, count, id: u32| Command::MutualAid {
                        action,
                        count,
                        serial: id.to_le_bytes(),
                        nonce: [
                            (seed % 4) as u8,
                            day as u8,
                            action,
                            t as u8,
                            (t >> 8) as u8,
                            1,
                            1,
                            1,
                        ],
                    };
                    if t % 14400 == 0 {
                        s.spawn_item(ItemKind::Meal, 24, 32, 32)
                    }
                    if turn == 0 {
                        sent = false;
                        recalled = false;
                        if let Some(p) = s.scouts().into_iter().find(|p| p.3) {
                            sent = true;
                            orders.push(make(4, 0, p.0));
                        }
                    }
                    if turn == 300 {
                        let success =
                            sent && s.snapshot().iter().rev().nth(4).is_some_and(|&n| n > 0);
                        totals[0] += u64::from(success);
                        orders.push(make(7, if success { 1 } else { 2 }, 0));
                    }
                    let mut observed = vec![];
                    for p in s
                        .pawns()
                        .iter()
                        .filter(|p| p.is_colonist() || p.is_livestock())
                    {
                        let (x, y) = p.tile();
                        if t % 10 == 0 && s.map().fire_count() > 0 {
                            observed.push((p.id, p.hp, x, y));
                        }
                        match p.job {
                            Job::Prairie { .. } => totals[3] += 1,
                            Job::Firefight { at, .. } => {
                                totals[4] += 1;
                                if mode == 9 && !recalled && orders.is_empty() && t % 30 == 0 {
                                    if let Some((helper, job)) = relief(&s, p.id) {
                                        let mut order = make(9, job, p.id);
                                        if let Command::MutualAid { nonce, .. } = &mut order {
                                            nonce[..2].copy_from_slice(&[at.0 as u8, at.1 as u8]);
                                            nonce[4..].copy_from_slice(&helper.to_le_bytes());
                                        }
                                        orders.push(order);
                                        recalled = true;
                                        totals[8] += 1;
                                    }
                                }
                                if mode == 8
                                    && !recalled
                                    && orders.is_empty()
                                    && t % 30 == 0
                                    && s.burning()
                                        .iter()
                                        .any(|f| x.abs_diff(f.x).max(y.abs_diff(f.y)) <= 4)
                                {
                                    orders.push(make(8, 27, p.id));
                                    recalled = true;
                                    totals[8] += 1;
                                }
                            }
                            Job::Retreat { .. } => totals[5] += 1,
                            _ => {}
                        }
                    }
                    if trace {
                        health.clear();
                        for p in s
                            .pawns()
                            .iter()
                            .filter(|p| p.is_colonist() || p.is_livestock())
                        {
                            let (x, y) = p.tile();
                            health.push((
                                p.id,
                                p.is_livestock(),
                                p.job.code(),
                                p.hp,
                                p.hunger,
                                x,
                                y,
                                s.map().fire_at(x, y),
                            ));
                        }
                    }
                    if trace && seed == 28 && matches!(t, 37296 | 39592) {
                        for p in s.pawns().iter().filter(|p| p.is_colonist()) {
                            println!(
                                "Diagnostic {biome:?} {mode} {t} {} {:?} {:?} {:?}",
                                p.id,
                                p.tile(),
                                s.portion_offer(p.id),
                                s.items()
                                    .iter()
                                    .filter(|i| i.kind.is_food())
                                    .map(|i| (i.count, i.x, i.y, i.reserved_by))
                                    .collect::<Vec<_>>()
                            );
                        }
                    }
                    let burns = s.burn_stats();
                    let burning = s.map().fire_count() > 0;
                    s.step(&orders);
                    if trace {
                        for &(id, animal, job, hp, hunger, x, y, level) in &health {
                            let after = s.pawns().iter().find(|p| p.id == id).map_or(0, |p| p.hp);
                            if after < hp && (after == 0 || burns != s.burn_stats()) {
                                println!(
                                    "PV {biome:?} {mode} #{seed} t={t} id={id} bête={animal} job={job} {hp}->{after} satiété={hunger} ({x},{y}) feu={level} combustion_sur_carte={}",
                                    burns != s.burn_stats()
                                );
                            }
                        }
                    }
                    if burning && s.map().fire_count() == 0 {
                        if let Some(e) = s
                            .events()
                            .iter()
                            .rev()
                            .find(|e| e.kind == sim::EventKind::FireOut)
                        {
                            totals[10] += u64::from(e.arg);
                        }
                    }
                    for (id, hp, x, y) in observed {
                        if s.map().fire_at(x, y) == 0 {
                            continue;
                        }
                        totals[2] += 1;
                        if s.pawns()
                            .iter()
                            .find(|p| p.id == id)
                            .is_none_or(|p| p.hp < hp)
                        {
                            totals[9] += 1;
                        }
                    }
                    if turn == 300 {
                        totals[1] += u64::from(s.fires_lit())
                    }
                }
                times.push(start.elapsed().as_millis());
                totals[10] += u64::from(s.fires_lit());
                for (i, [hits, damage]) in s.burn_stats().into_iter().enumerate() {
                    totals[11 + i] += hits;
                    totals[16 + i] += damage;
                }
                for (id, animal) in initial {
                    if !s.pawns().iter().any(|p| p.id == id) {
                        totals[6 + usize::from(animal)] += 1;
                    }
                }
                if trace {
                    let delta: Vec<_> = totals.iter().zip(previous).map(|(a, b)| a - b).collect();
                    println!("{biome:?} {mode} #{seed} {delta:?}");
                }
                if seed == 8 {
                    println!("{biome:?} {mode} initial {totals:?}");
                }
            }
            times.sort();
            println!(
                "{biome:?} {mode} travaux foyers expositions garde lutte retour pertes bêtes rappels baissesPV cases impacts[5] gravité[5] {totals:?} ms {times:?}"
            );
        }
    }
}
