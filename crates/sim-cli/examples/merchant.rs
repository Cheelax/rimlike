//! Même installation et mêmes graines pour les deux politiques du carnet.
// Chronométrage réservé au programme de mesure, comme dans recits.rs.
#![allow(clippy::disallowed_types)]
use sim::{Biome, Command, Sim, Zone};
use std::time::Instant;

fn prepare(s: &mut Sim) {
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
}

fn main() {
    if std::env::args().any(|a| a == "--contracts") {
        compare();
        return;
    }
    for biome in [Biome::TemperateForest, Biome::Desert, Biome::Tundra] {
        for accept in [false, true] {
            let start = Instant::now();
            let (mut offers, mut paid, mut deals, mut broken, mut alive, mut people) =
                (0, 0, 0, 0, 0, 0);
            for seed in 1..=12 {
                let mut s = Sim::new_in_biome(seed, 32, 32, biome);
                prepare(&mut s);
                let mut seen = false;
                while s.tick() < 100800 {
                    if s.tick() % 120 == 0 {
                        let contract = s.contract();
                        let p = if contract.is_empty() {
                            s.story()
                        } else {
                            contract
                        };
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

// Même politique à chaque échelle. Observer les autres pages sans y répondre.
fn compare() {
    for k in [1, 30] {
        for biome in [Biome::TemperateForest, Biome::Desert, Biome::Tundra] {
            let start = Instant::now();
            for seed in 1..=12 {
                let mut s = Sim::new_scaled(seed, 32, 32, biome, k);
                prepare(&mut s);
                let mut accepted = None;
                let mut pages = 0;
                let mut last = String::new();
                let mut first = None;
                let day = u64::from(s.ticks_per_day());
                while s.tick() < 5 * day {
                    if s.tick() % 120 == 0 {
                        let p = s.story();
                        if let Some(t) = accepted {
                            let elapsed = s.tick() - t;
                            if elapsed >= 2 * day {
                                s.step(&[]);
                                let c = s.contract();
                                assert!(!c[3].is_empty());
                                println!(
                                    "{k} {biome:?} {seed} {t} {pages} {} {elapsed} {}",
                                    first.unwrap_or(0),
                                    !s.story().is_empty()
                                );
                                break;
                            }
                            if !p.is_empty() && p[0] != last {
                                assert_ne!(p[1], "La part du marchand");
                                pages += 1;
                                first.get_or_insert(elapsed);
                                last = p[0].clone();
                            }
                        } else if p.get(1).is_some_and(|t| t == "La part du marchand") {
                            accepted = Some(s.tick());
                            s.step(&[Command::ChooseStory {
                                serial: p[0].parse().unwrap(),
                                choice: 0,
                            }]);
                            continue;
                        } else if s.tick() >= 3 * day {
                            break;
                        }
                    }
                    s.step(&[]);
                }
            }
            println!("Durée {k} {biome:?} {:?}", start.elapsed());
        }
    }
}
