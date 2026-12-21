// Le chronomètre reste dans le CLI, hors de la simulation.
#![allow(clippy::disallowed_types)]
use sim::{Biome, Sim};
fn main() {
    for k in [1, 4] {
        for biome in [Biome::TemperateForest, Biome::Desert] {
            for seed in 1..=6 {
                let mut s = Sim::new_scaled(seed, 64, 64, biome, k);
                let mut seq = 0;
                let mut stories = vec![];
                let t = std::time::Instant::now();
                for _ in 0..(300 * k) {
                    for _ in 0..100 {
                        s.step(&[]);
                    }
                    for e in s.events() {
                        if e.seq > seq && e.kind as u32 == 51 {
                            stories.push((e.tick, e.arg));
                        }
                        seq = seq.max(e.seq);
                    }
                }
                println!(
                    "{k} {biome:?} {seed} {} {} {:?}",
                    t.elapsed().as_millis(),
                    s.pawns()
                        .iter()
                        .filter(|p| p.is_alive() && p.is_colonist())
                        .count(),
                    stories
                );
            }
        }
    }
}
