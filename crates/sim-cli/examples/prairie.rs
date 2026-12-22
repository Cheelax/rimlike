#![allow(clippy::disallowed_types)] // Chronomètre du banc CLI, hors simulation.
//! Comparaison appariée de fronts secs en prairie.
use sim::{Biome, Climate, Command, Sim, Weather};
use std::time::Instant;

fn main() {
    let tracing = std::env::var_os("TRACE").is_some();
    for mode in [0, 1, 2, 4, 6] {
        let mut times = vec![];
        let (mut works, mut starts, mut worst, mut lost, mut total) = (0, 0, 0, 0, 0);
        for seed in 1..=48 {
            let mut s = Sim::new_scaled_with_climate(
                seed,
                64,
                64,
                Biome::Grassland,
                Climate::new(340, 0),
                30,
            );
            s.force_weather(Weather::Clear, 6000);
            let wind = (seed % 4) as u8;
            let pawn = s.scouts().into_iter().find(|p| p.3).unwrap().0;
            let order = Command::MutualAid {
                nonce: [wind; 8],
                action: mode,
                count: 0,
                serial: pawn.to_le_bytes(),
            };
            let start = Instant::now();
            s.step(if mode >= 4 {
                std::slice::from_ref(&order)
            } else {
                &[]
            });
            for _ in 1..300 {
                s.step(&[])
            }
            let mut us = start.elapsed().as_micros();
            let work = mode >= 4 && s.snapshot().iter().rev().nth(4) != Some(&0);
            works += u32::from(work);
            let count = match (mode, work) {
                (0, _) | (6, true) => 0,
                (1, _) | (4, true) => 1,
                _ => 2,
            };
            let impact = Command::MutualAid {
                nonce: [wind + 4; 8],
                action: 7,
                count,
                serial: [0; 4],
            };
            let start = Instant::now();
            s.step(if count > 0 {
                std::slice::from_ref(&impact)
            } else {
                &[]
            });
            starts += s.fires_lit();
            let mut peak = s.fires_lit();
            let mut trace = vec![];
            for _ in 1..3000 {
                if tracing && (mode == 4 || mode == 2) {
                    for p in s.pawns().iter().filter(|p| p.is_colonist()) {
                        let (x, y) = p.tile();
                        trace.push((
                            p.id,
                            s.tick(),
                            (x, y),
                            p.job.code(),
                            s.map().fire_at(x, y),
                            p.hp,
                        ));
                    }
                }
                s.step(&[]);
                peak = peak.max(s.fires_lit())
            }
            us += start.elapsed().as_micros();
            times.push(us);
            for p in trace
                .iter()
                .filter(|v| v.1 == 301 && !s.pawns().iter().any(|q| q.id == v.0))
            {
                println!("mort {seed} {} volontaire {pawn}", p.0);
                let mut prev = None;
                for &(id, t, pos, j, f, h) in &trace {
                    if id == p.0 && prev != Some((pos, j, f, h)) {
                        println!("{t} {pos:?} {j} {f} {h}");
                        prev = Some((pos, j, f, h));
                    }
                }
            }
            worst = worst.max(peak);
            total += peak;
            lost += 3 - s
                .pawns()
                .iter()
                .filter(|p| p.is_colonist() && p.is_alive())
                .count();
        }
        times.sort();
        println!(
            "mode {mode}, travaux {works}, foyers {starts}, cases {total}, pire {worst}, pertes {lost}, µs médiane {} p95 {}",
            times[23], times[45]
        );
    }
}
