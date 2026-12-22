//! Six jours de recherche, même politique de montée que l’essai de la balise.
use sim::{Command, Sim};

fn main() {
    println!(
        "k,seed,offer,lit,sky,visit,branch,start,eta,job,rest,fed,duty,break_stage,next_job,end,stage,rest_end"
    );
    let replay = std::env::args().any(|a| a == "--replay");
    for k in [1, 30] {
        for seed in 1..=48 {
            if replay {
                let Ok(bytes) = std::fs::read(format!("target/lise-{k}-{seed}.bin")) else {
                    continue;
                };
                measure(k, seed, 0, 0, 0, &bytes);
                continue;
            }
            let mut s = Sim::new_scaled(seed, 64, 64, Default::default(), k);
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
                    if row[0] > 4 || row.len() > 6 || lit > 0 && s.tick() > lit + 601 * k as u64 {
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
                if s.tick() < 6000 {
                    let mut orders = sim::scenario::demo_commands(&s, s.tick());
                    orders.push(cmd);
                    s.step(&orders);
                } else {
                    s.step(&[cmd]);
                }
            }
            if s.beacon(false).len() <= 6 {
                println!("{k},{seed},{offer},{lit},{sky},0,0,0,0,0,0,0,0,0,0,0,0,0");
                continue;
            }
            let snapshot = s.snapshot();
            if std::env::var_os("EXPORT_LISE").is_some() {
                std::fs::write(format!("target/lise-{k}-{seed}.bin"), &snapshot).unwrap();
            }
            measure(k, seed, offer, lit, sky, &snapshot);
        }
    }
}

fn measure(k: u32, seed: u64, offer: u64, lit: u64, sky: u8, snapshot: &[u8]) {
    // Le même outil sur la v26 lit des lignes de six valeurs au lieu de huit.
    for phase in [8u8, 9] {
        let mut copy = Sim::restore(snapshot).unwrap();
        let visit = copy.tick();
        let (
            mut start,
            mut eta,
            mut job,
            mut rest,
            mut fed,
            mut duty,
            mut prev,
            mut interrupted,
            mut after,
            mut lead,
        ) = (0, 0, 0, 0, 0, 0, 1, 0, 0, 0);
        for t in 1..=6000 * k {
            let mut cmd = Command::Nop;
            if start == 0 && t % 60 == 1 {
                let row = copy.beacon(true);
                let col = phase as usize - 5;
                if let Some(p) = row[12..]
                    .chunks_exact(if matches!(row.len(), 18 | 24) { 6 } else { 8 })
                    .filter(|p| p[col] != u32::MAX)
                    .min_by_key(|p| p[col])
                {
                    (lead, job, rest, fed, eta, start) = (p[0], p[1], p[2], p[5], p[col], t);
                    cmd = Command::Beacon {
                        phase,
                        pawn: lead,
                        job: job as u8,
                        stop: false,
                    };
                }
            }
            if prev == 11 && t % 60 == 1 {
                let row = copy.beacon(true);
                if row.len() > 15 && row[18] != u32::MAX {
                    cmd = Command::Beacon {
                        phase: 10,
                        pawn: row[15],
                        job: row[16] as u8,
                        stop: false,
                    };
                }
            }
            copy.step(&[cmd]);
            let stage = copy.beacon(false)[6];
            if matches!(stage, 2 | 3 | 5) {
                duty += 1;
            }
            if prev != 11 && interrupted == 0 && matches!(stage, 10 | 11) {
                interrupted = prev;
                after = copy
                    .pawns()
                    .iter()
                    .find(|p| p.id == lead)
                    .map_or(-1, |p| p.job.code());
            }
            if (6..=10).contains(&stage) {
                let p = copy.pawns().iter().find(|p| p.id == lead);
                let remaining = p.map_or(0, |p| p.rest);
                println!(
                    "{k},{seed},{offer},{lit},{sky},{visit},{phase},{start},{eta},{job},{rest},{fed},{duty},{interrupted},{after},{t},{stage},{remaining}"
                );
                break;
            }
            prev = stage;
        }
    }
}
