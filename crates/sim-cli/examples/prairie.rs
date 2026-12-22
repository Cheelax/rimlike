#![allow(clippy::disallowed_types)] // Chronomètre du banc CLI, hors simulation.
//! Comparaison appariée de fronts secs en prairie.
use sim::{Biome, Climate, Command, Sim, Weather};
use std::time::Instant;

fn main() {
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
            for _ in 1..3000 {
                s.step(&[]);
                peak = peak.max(s.fires_lit())
            }
            us += start.elapsed().as_micros();
            times.push(us);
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
