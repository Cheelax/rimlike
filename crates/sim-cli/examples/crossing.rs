//! Six jours de recherche, même politique de montée que l’essai de la balise.
#![allow(clippy::disallowed_types)]
use sim::{Command, Sim};
use std::time::Instant;

fn main() {
    println!("seed,offer,lit,sky,visit,branch,start,end,stage,alive,rest,duty,us");
    for seed in 1..=48 {
        let mut s = Sim::new(seed, 64, 64);
        let (mut offer, mut lit, mut sky) = (0, 0, 0);
        let mut next = 0;
        for _ in 0..6 * s.ticks_per_day() {
            let row = s.beacon(false);
            let mut cmd = Command::Nop;
            if !row.is_empty() {
                if offer == 0 {
                    offer = s.tick()
                }
                if row[0] == 4 && lit == 0 {
                    lit = s.tick();
                    sky = s.weather() as u8
                }
                if row[0] > 4 || row.len() > 6 || lit > 0 && s.tick() > lit + 601 {
                    break;
                }
                if next <= 2 && row[0] == next {
                    let v = s.beacon(true);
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
                    }
                    next += 2;
                }
            }
            s.step(&[cmd]);
        }
        if s.beacon(false).len() <= 6 {
            println!("{seed},{offer},{lit},{sky},0,0,0,0,0,0,0,0,0");
            continue;
        }
        for k in 0..3 {
            let phase = [0, 8, 9][(k + seed as usize) % 3];
            let mut copy = Sim::restore(&s.snapshot()).unwrap();
            let (mut start, mut end) = (0, 0);
            let mut duty = 0;
            let timer = Instant::now();
            for t in 1..=6000 {
                let mut cmd = Command::Nop;
                if phase != 0 && start == 0 && t % 60 == 1 && t <= 3600 {
                    let row = copy.beacon(true);
                    if let Some(p) = row[12..]
                        .chunks_exact(8)
                        .filter(|p| p[phase as usize - 5] != u32::MAX)
                        .min_by_key(|p| p[phase as usize - 5])
                    {
                        cmd = Command::Beacon {
                            phase,
                            pawn: p[0],
                            job: p[1] as u8,
                            stop: false,
                        };
                        start = t;
                    }
                }
                copy.step(&[cmd]);
                let current = copy.beacon(false)[6];
                if matches!(current, 2 | 3 | 5) {
                    duty += 1;
                }
                if end == 0 && (6..=10).contains(&current) {
                    end = t
                }
            }
            let us = timer.elapsed().as_micros();
            let stage = copy.beacon(false)[6];
            let living = copy
                .pawns()
                .iter()
                .filter(|p| p.is_colonist() && p.is_alive());
            let alive = living.clone().count();
            let rest = living.map(|p| u64::from(p.rest)).sum::<u64>();
            println!(
                "{seed},{offer},{lit},{sky},{},{phase},{start},{end},{stage},{alive},{rest},{duty},{us}",
                s.tick()
            );
        }
    }
}
