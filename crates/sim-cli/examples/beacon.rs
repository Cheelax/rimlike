//! Deux suites de 5 000 ticks depuis chaque offre, puis observation du ciel.
#![allow(clippy::disallowed_types)]
use sim::{Command, Sim, weather::Weather};
use std::time::Instant;

fn main() {
    let demo = std::env::args().any(|a| a == "--demo");
    println!(
        "seed,offer,weather,candidates,mode,first,holder,second,lit,storm,phase5000,alive,us,phase_end,until,first_sky,second_sky,lit_sky"
    );
    for seed in 1..=48 {
        let mut s = Sim::new(seed, 64, 64);
        let mut storm = 0;
        for _ in 0..6 * s.ticks_per_day() {
            let orders = if demo && s.tick() < 6000 {
                sim::scenario::demo_commands(&s, s.tick())
            } else {
                Vec::new()
            };
            s.step(&orders);
            if s.weather() == Weather::Storm && storm == 0 {
                storm = s.tick()
            }
            if !s.beacon(false).is_empty() {
                break;
            }
        }
        let row = s.beacon(true);
        if row.is_empty() {
            println!(
                "{seed},0,none,0,none,0,0,0,0,{storm},-1,{},0,-1,0,0,0,0",
                alive(&s)
            );
            continue;
        }
        let n = (row.len() - 6) / 6;
        if n >= 2 && std::env::var_os("EXPORT_BEACON").is_some() {
            std::fs::write(format!("beacon-{seed}.bin"), s.snapshot()).unwrap();
        }
        for mode in if seed % 2 == 0 { [0, 1] } else { [1, 0] } {
            let mut copy = Sim::restore(&s.snapshot()).unwrap();
            let mut thunder = storm;
            let (mut first, mut holder, mut second, mut lit) = (0, 0, 0, 0);
            let mut next = 0;
            let mut phase = 0;
            let mut sky = [0; 3];
            let mut sample = (0, 0, 0);
            let start = Instant::now();
            // Au moins jusqu'au prochain tirage pour une pluie. Une prolongation
            // éventuelle couvre au plus une demi-journée supplémentaire.
            for t in 1..=row[3] + s.ticks_per_day() / 2 + 2 {
                let mut cmd = Command::Nop;
                if mode == 1 && next <= 2 && phase == next {
                    let v = copy.beacon(true);
                    if let Some(p) = v[6..]
                        .chunks_exact(6)
                        .filter(|p| p[2] < v[3])
                        .min_by_key(|p| p[2])
                    {
                        cmd = Command::Beacon {
                            phase: next as u8,
                            pawn: p[0],
                            job: p[1] as u8,
                            stop: false,
                        };
                        if next == 0 {
                            first = copy.tick() + 1
                        } else {
                            second = copy.tick() + 1
                        }
                    }
                    next += 2;
                }
                copy.step(&[cmd]);
                if first == copy.tick() {
                    sky[0] = copy.weather() as u8
                }
                if second == copy.tick() {
                    sky[1] = copy.weather() as u8
                }
                if copy.weather() == Weather::Storm && thunder == 0 {
                    thunder = copy.tick()
                }
                let now = copy.beacon(false)[0];
                if now == 2 && holder == 0 {
                    holder = copy.tick()
                }
                if now == 4 && lit == 0 {
                    sky[2] = copy.weather() as u8;
                    lit = copy.tick()
                }
                phase = now;
                if t == 5000 {
                    sample = (phase, alive(&copy), start.elapsed().as_micros())
                }
                if t >= 5000 && t > row[3] && phase >= 4 {
                    break;
                }
            }
            while thunder == 0 && copy.tick() < 6 * u64::from(s.ticks_per_day()) {
                copy.step(&[]);
                if copy.weather() == Weather::Storm {
                    thunder = copy.tick()
                }
            }
            let (p, a, us) = sample;
            println!(
                "{seed},{},{:?},{n},{mode},{first},{holder},{second},{lit},{thunder},{p},{a},{us},{phase},{},{},{},{}",
                s.tick(),
                s.weather(),
                s.tick() + u64::from(row[3]),
                sky[0],
                sky[1],
                sky[2]
            );
        }
    }
}
fn alive(s: &Sim) -> usize {
    s.pawns()
        .iter()
        .filter(|p| p.is_colonist() && p.is_alive())
        .count()
}
