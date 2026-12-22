//! Essais appariés sur la première hémorragie offrant deux secouristes.
use sim::{Biome, Command, Job, Sim};

fn main() {
    println!("biome,seed,tick,patient,branch,helper,job,eta,stopped,alive,colony,busy,notes");
    for biome in [Biome::TemperateForest, Biome::Desert] {
        for seed in 1..=32 {
            let mut s = Sim::new_in_biome(seed, 64, 64, biome);
            s.step(&[Command::TriggerRaid]);
            'raid: for _ in 0..4000 {
                s.step(&[]);
                for p in s
                    .pawns()
                    .iter()
                    .filter(|p| p.is_colonist() && p.is_bleeding())
                {
                    let a = s.first_aid(p.id);
                    if a.len() < 13 || a[2] != 1 {
                        continue;
                    }
                    let second = 13 + 2 * a[12] as usize;
                    if second >= a.len() {
                        continue;
                    }
                    for (branch, k) in [("auto", 0), ("A", 4), ("B", second)] {
                        let mut t = Sim::restore(&s.snapshot()).unwrap();
                        let mut stopped = 0;
                        let mut busy = 0;
                        for dt in 1..=1800 {
                            if dt == 1 && k != 0 {
                                t.step(&[Command::FirstAid {
                                    serial: a[0],
                                    seen: a[1],
                                    patient: p.id,
                                    helper: a[k],
                                    job: a[k + 1] as u8,
                                    cancel: false,
                                }])
                            } else {
                                t.step(&[])
                            }
                            for q in t.pawns() {
                                if q.id == p.id && q.is_alive() && !q.is_bleeding() && stopped == 0
                                {
                                    stopped = dt
                                }
                                if matches!(q.job,Job::Tend{target,..} if target==p.id) {
                                    busy += 1
                                }
                            }
                        }
                        let alive = t.pawns().iter().any(|q| q.id == p.id && q.is_alive());
                        let n = t
                            .pawns()
                            .iter()
                            .filter(|q| q.is_colonist() && q.is_alive())
                            .count();
                        println!(
                            "{biome:?},{seed},{},{},{branch},{},{},{},{stopped},{alive},{n},{busy},{}",
                            s.tick(),
                            p.id,
                            a[k],
                            if k == 0 { 0 } else { a[k + 1] },
                            if k == 0 { 0 } else { a[k + 6] },
                            t.story_notes().join(" ")
                        );
                    }
                    break 'raid;
                }
            }
        }
    }
}
