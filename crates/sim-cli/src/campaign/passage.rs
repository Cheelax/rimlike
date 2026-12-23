//! Contrôle indépendant après pose : étiquetage exhaustif des composantes.
use sim::{Sim, path::Walker};
use std::{collections::BTreeMap, time::Instant};

#[derive(Default)]
pub(super) struct Audit {
    plans: Vec<(u32, u32, u32)>,
    warnings: BTreeMap<(u32, u32), u64>,
    calls: u64,
    ns: u128,
    unknown: u64,
    closed: u32,
    hit: u32,
    missed: u32,
}

impl Audit {
    pub fn record(&mut self, s: &Sim, t: u64) {
        for i in 0..self.plans.len() {
            let (id, x, y) = self.plans[i];
            if !s.map().passable_for(x, y, Walker::COLONIST) {
                self.closed += 1;
                self.check(s, t, id, x, y);
            }
        }
        self.plans.clear();
        self.plans.extend(
            s.blueprints()
                .iter()
                .filter(|b| s.map().passable_for(b.x, b.y, Walker::COLONIST))
                .map(|b| (b.id, b.x, b.y)),
        );
        let start = Instant::now();
        let data = s.passage_risks();
        self.ns += start.elapsed().as_nanos();
        self.calls += 1;
        self.unknown += u64::from(data[0]);
        for row in data[1..].chunks_exact(5) {
            self.warnings.entry((row[0], row[3])).or_insert(t);
        }
    }

    fn check(&mut self, s: &Sim, t: u64, id: u32, x: u32, y: u32) {
        let m = s.map();
        let mut labels = vec![0; m.tiles().len()];
        let mut sizes = vec![0];
        let neighbors = |(x, y): (u32, u32)| {
            [
                (x.wrapping_sub(1), y),
                (x + 1, y),
                (x, y.wrapping_sub(1)),
                (x, y + 1),
            ]
        };
        for seed in neighbors((x, y)) {
            let mut size = 0;
            let mut stack = vec![seed];
            while let Some((a, b)) = stack.pop() {
                if a >= m.width() || b >= m.height() || !m.passable_for(a, b, Walker::COLONIST) {
                    continue;
                }
                let label = &mut labels[m.index(a, b)];
                if *label != 0 {
                    continue;
                }
                *label = sizes.len();
                size += 1;
                stack.extend(neighbors((a, b)));
            }
            if size > 0 {
                sizes.push(size);
            }
        }
        for p in s.pawns().iter().filter(|p| p.is_colonist() && p.is_alive()) {
            let (a, b) = p.tile();
            let zone = labels[m.index(a, b)];
            if zone == 0 || !(1..sizes.len()).any(|j| j != zone && sizes[j] >= sizes[zone]) {
                continue;
            }
            if let Some(first) = self.warnings.remove(&(id, p.id)) {
                self.hit += 1;
                eprintln!("vrai {id} {} {first} {t} {}", p.id, t - first);
            } else {
                self.missed += 1;
                eprintln!("manqué {id} {} {t} {}", p.id, sizes[zone]);
            }
        }
    }

    pub fn summary(&self, name: &str) {
        eprintln!(
            "bilan {name} {} {} {} {} {} {} {} {:?}",
            self.calls,
            self.ns,
            self.unknown,
            self.closed,
            self.hit,
            self.missed,
            self.warnings.len(),
            self.warnings
        );
    }
}

pub(super) fn trace(s: &Sim, tick: u64, prev: &mut String) {
    if tick == 94020 {
        std::fs::write("target/bench.bin", s.snapshot()).unwrap();
    }
    let mut state = String::new();
    for (x, y) in [(15, 21), (14, 21), (16, 21), (15, 20), (15, 22)] {
        state.push_str(&format!(
            "{:?}/{} ",
            s.map().feature(x, y),
            u8::from(s.map().passable(x, y))
        ));
        for b in s.blueprints().iter().filter(|v| (v.x, v.y) == (x, y)) {
            state.push_str(&format!(
                "#{}{:?} {} {:?} {} ",
                b.id,
                b.kind,
                b.delivered,
                b.reserved_by,
                b.progress > 0
            ));
        }
    }
    for p in s.pawns().iter().filter(|p| p.is_colonist()) {
        let (x, y) = p.tile();
        if (13..=17).contains(&x) && (19..=23).contains(&y) {
            state.push_str(&format!("{}@{},{}:{} ", p.id, x, y, p.job.code()));
        }
    }
    if state != *prev {
        eprintln!("{tick} {state}");
        *prev = state;
    }
}

#[derive(Default)]
pub(super) struct Work {
    research: u32,
    first: bool,
    last: [Option<bool>; 3],
    jobs: [[u32; 32]; 3],
    walking: [u32; 3],
}
impl Work {
    pub(super) fn sample(&mut self, s: &Sim, tick: u64, site: u32, builder: u32) {
        let progress = s.research().progress.iter().sum::<u32>();
        if matches!(tick, 94020 | 10420) && self.last.iter().all(Option::is_none) {
            eprintln!("début {tick} {} {progress}", s.state_hash());
            self.research = progress;
        }
        let b = s.blueprints().iter().find(|b| b.id == site);
        if tick % 600 == 0 || matches!(tick, 94020 | 94141 | 94181 | 10420 | 10541 | 115199) {
            eprintln!(
                "suivi {tick} {} {progress} {:?}",
                s.state_hash(),
                b.map(|v| (v.progress, v.delivered, v.reserved_by))
            );
        }
        for p in s.pawns().iter().filter(|p| p.is_colonist()) {
            if progress > self.research && !self.first && p.job.code() == 24 && !p.is_moving() {
                eprintln!(
                    "recherche {tick} {} {:?} {:?} {progress}",
                    p.id,
                    p.job,
                    p.tile()
                );
                self.first = true;
            }
            if !(1..=3).contains(&p.id) {
                continue;
            }
            let i = p.id as usize - 1;
            let job = p.job.code() as usize;
            self.jobs[i][job.min(31)] += 1;
            self.walking[i] += u32::from(p.is_moving());

            if tick % 100 == 0 || tick == 115199 || tick == 94020 || tick == 10420 {
                let access = s
                    .food_access(p.id)
                    .chunks_exact(9)
                    .any(|r| r[8] == 1 && r[7] > 0);
                if self.last[i] != Some(access) || tick == 115199 {
                    eprintln!("accès {tick} {} {:?} {access} {}", p.id, p.tile(), p.hunger);
                    self.last[i] = Some(access);
                }
            }
            if tick == 115199 {
                eprintln!("travail {} {} {:?}", p.id, self.walking[i], self.jobs[i]);
            }
            if p.id == builder && tick == 94141 {
                eprintln!("offre {:?}", s.build_post(site, builder));
            }
        }
        self.research = progress;
    }
}
