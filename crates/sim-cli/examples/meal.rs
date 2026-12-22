//! Comparaison appariée sur les offres exportées par disputes --portion.
#![allow(clippy::disallowed_types)]
use sim::{Command, Sim};
use std::time::Instant;

fn main() {
    let mut files = std::fs::read_dir(std::env::var_os("RIMLIKE_EXPORT").unwrap())
        .unwrap()
        .flatten()
        .map(|f| f.path())
        .collect::<Vec<_>>();
    files.sort();
    println!("scene,mode,repas,vivants,travail,us,partage");
    let mut hashes = std::collections::BTreeSet::new();
    for file in files {
        if file.extension().is_none_or(|e| e != "bin") {
            continue;
        }
        let name = file.file_stem().unwrap().to_str().unwrap();
        let pawn = name.split('-').nth(5).unwrap().parse().unwrap();
        let bytes = std::fs::read(&file).unwrap();
        let s = Sim::restore(&bytes).unwrap();
        let v = s.meal_plan(pawn);
        if v[0] != 1 {
            continue;
        }
        let k = 12 + 2 * v[11] as usize;
        if v[k] != 0 || !hashes.insert(s.state_hash()) {
            continue;
        }
        let (serial, item, job) = (v[1], v[3], v[4] as u8);
        for (mode, cmd) in [
            Command::Nop,
            Command::Portion {
                serial,
                pawn,
                item,
                job,
                cancel: false,
            },
            Command::BringMeal {
                serial,
                pawn,
                item,
                job,
                helper: v[k + 1],
                activity: v[k + 2] as u8,
            },
        ]
        .into_iter()
        .enumerate()
        {
            let mut s = Sim::restore(&bytes).unwrap();
            let mut meal = 0;
            let mut work = 0u64;
            let mut last = s.pawns().iter().find(|p| p.id == pawn).unwrap().hunger;
            let start = Instant::now();
            for t in 1..=2400 {
                s.step(if t == 1 {
                    std::slice::from_ref(&cmd)
                } else {
                    &[]
                });
                for p in s.pawns().iter().filter(|p| p.is_colonist() && p.is_alive()) {
                    if p.id == pawn {
                        if meal == 0 && p.hunger > last {
                            meal = t;
                        }
                        last = p.hunger;
                    }
                    if matches!(p.job.code(),2..=5|8..=11|20|21|23|24|26|28..=30) {
                        work += 1;
                    }
                }
            }
            let elapsed = start.elapsed().as_micros();
            let alive = s
                .pawns()
                .iter()
                .filter(|p| p.is_colonist() && p.is_alive())
                .count();
            let shared = s
                .story_notes()
                .iter()
                .any(|t| t.contains("se souvient du repas apporté"));
            println!("{name},{mode},{meal},{alive},{work},{elapsed},{shared}");
        }
    }
}
