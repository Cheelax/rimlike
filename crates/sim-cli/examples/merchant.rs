//! Même installation et mêmes graines pour les deux politiques du carnet.
// Chronométrage réservé au programme de mesure, comme dans recits.rs.
#![allow(clippy::disallowed_types)]
use sim::{Biome, Command, Sim, Zone};
use std::time::Instant;

fn main() {
    for biome in [Biome::TemperateForest, Biome::Desert, Biome::Tundra] {
        for accept in [false, true] {
            let start = Instant::now();
            let (mut offers, mut paid, mut deals, mut broken, mut alive, mut people) =
                (0, 0, 0, 0, 0, 0);
            for seed in 1..=12 {
                let mut s = Sim::new_in_biome(seed, 32, 32, biome);
                s.step(&[
                    Command::SetZone {
                        zone: Zone::Stockpile,
                        x0: 12,
                        y0: 16,
                        x1: 20,
                        y1: 20,
                    },
                    Command::SetZone {
                        zone: Zone::Growing,
                        x0: 12,
                        y0: 11,
                        x1: 20,
                        y1: 15,
                    },
                ]);
                let mut seen = false;
                while s.tick() < 100800 {
                    if s.tick() % 120 == 0 {
                        let p = s.story();
                        if p.get(1).is_some_and(|t| t == "La part du marchand") && p[6].is_empty() {
                            let choice = if p[3].starts_with("Accepter") {
                                if seen {
                                    s.step(&[]);
                                    continue;
                                }
                                seen = true;
                                offers += 1;
                                println!("{biome:?} {seed} offre {}", s.tick());
                                u8::from(!accept)
                            } else if p[11].is_empty() {
                                paid += 1;
                                println!("{biome:?} {seed} paiement {}", s.tick());
                                0
                            } else {
                                if p[4].starts_with("Négocier") {
                                    deals += 1
                                } else {
                                    broken += 1
                                }
                                1
                            };
                            s.step(&[Command::ChooseStory {
                                serial: p[0].parse().unwrap(),
                                choice,
                            }]);
                            continue;
                        }
                    }
                    s.step(&[]);
                }
                let n = s
                    .pawns()
                    .iter()
                    .filter(|p| p.is_colonist() && p.is_alive())
                    .count();
                alive += usize::from(n > 0);
                people += n;
            }
            println!(
                "TOTAL {biome:?} accord={accept} offres={offers} payées={paid} négociées={deals} rompues={broken} colonies={alive} colons={people} {:?}",
                start.elapsed()
            );
        }
    }
}
