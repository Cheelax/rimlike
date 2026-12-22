//! Fréquence sans ordre et suites appariées à partir du même front.
#![allow(clippy::disallowed_types)]
use sim::{Command, Sim};
use std::time::Instant;

fn main() {
    let demo = std::env::args().any(|arg| arg == "--demo");
    println!("seed,tick,candidates,mode,phase,alive,us");
    for seed in 1..=48 {
        let mut s = Sim::new(seed, 64, 64);
        for _ in 0..6 * s.ticks_per_day() {
            let orders = if demo && s.tick() < 6000 {
                sim::scenario::demo_commands(&s, s.tick())
            } else {
                Vec::new()
            };
            s.step(&orders);
            if !s.beacon(false).is_empty() {
                break;
            }
        }
        let row = s.beacon(true);
        if row.is_empty() {
            println!("{seed},0,0,none,-1,{},0", alive(&s));
            continue;
        }
        let n = (row.len() - 6) / 3;
        if n >= 2 && std::env::var_os("EXPORT_BEACON").is_some() {
            std::fs::write(format!("beacon-{seed}.bin"), s.snapshot()).unwrap();
        }
        for mode in if seed % 2 == 0 { [0, 1] } else { [1, 0] } {
            let mut copy = Sim::restore(&s.snapshot()).unwrap();
            let start = Instant::now();
            let mut next = 0;
            for _ in 0..5000 {
                let mut cmd = Command::Nop;
                if mode == 1 && next <= 2 && copy.beacon(false)[0] == next {
                    let v = copy.beacon(true);
                    if let Some(p) = v[6..]
                        .chunks_exact(3)
                        .filter(|p| p[2] < v[3])
                        .min_by_key(|p| p[2])
                    {
                        cmd = Command::Beacon {
                            phase: next as u8,
                            pawn: p[0],
                            job: p[1] as u8,
                            stop: false,
                        };
                    }
                    next += 2;
                }
                copy.step(&[cmd]);
            }
            let us = start.elapsed().as_micros();
            println!(
                "{seed},{},{n},{mode},{},{},{us}",
                s.tick(),
                copy.beacon(false)[0],
                alive(&copy)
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
