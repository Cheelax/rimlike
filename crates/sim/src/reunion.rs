//! Une page par camp. Tant que personne ne peut se retrouver, conserver
//! la dernière compression de chaque patient, dans l’ordre des gestes.
use crate::{
    EventKind, Job, Sim,
    map::chebyshev,
    path::{Tile, Walker},
};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Reunion {
    pending: Vec<([u32; 2], u64)>,
    page: Option<Page>,
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Page {
    ids: [u32; 2],
    names: [String; 2],
    stage: Stage,
    until: u64,
    together: u32,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
enum Stage {
    Offer,
    Walk,
    Talk,
    Done,
    Rest,
    Silent,
    Interrupted,
    Refused,
    Blocked,
}

impl Reunion {
    pub(super) fn empty(&self) -> bool {
        self.pending.is_empty() && self.page.is_none()
    }
}
impl Page {
    fn result(&self) -> String {
        let [a, b] = &self.names;
        match self.stage {
            Stage::Done => format!(
                "{a} rejoint {b}. Un merci, puis quelques instants épaule contre épaule. Opinion réciproque +8."
            ),
            Stage::Rest => format!("{a} laisse {b} souffler. Chacun garde son temps."),
            Stage::Silent => format!("Le moment est passé pour {a} et {b}."),
            Stage::Interrupted => format!("Retrouvailles interrompues entre {a} et {b}."),
            Stage::Refused => format!("{b} préfère garder ses distances avec {a}."),
            Stage::Blocked => format!("{a} ne trouve plus de passage vers {b}."),
            _ => String::new(),
        }
    }
}
impl Sim {
    pub(super) fn record_stop(&mut self, k: usize, i: usize) {
        if self.tail.reunion.page.is_some()
            || k == i
            || ![k, i]
                .iter()
                .all(|&j| self.pawns[j].is_colonist() && self.pawns[j].is_alive())
        {
            return;
        }
        let ids = [self.pawns[k].id, self.pawns[i].id];
        let until = self.tick + 2 * u64::from(self.ticks_per_day());
        let pending = &mut self.tail.reunion.pending;
        pending.retain(|(pair, _)| pair[0] != ids[0]);
        pending.push((ids, until));
    }
    fn present_pair(&self, ids: [u32; 2]) -> Option<[usize; 2]> {
        let find = |id| {
            self.pawns
                .iter()
                .position(|p| p.id == id && p.is_colonist() && p.is_alive())
        };
        Some([find(ids[0])?, find(ids[1])?])
    }
    fn ready_pair(&self, ids: [u32; 2], walking: bool) -> Option<[usize; 2]> {
        let pair = self.present_pair(ids)?;
        if self.map.fire_count() != 0
            || self.raider_alive()
            || self
                .pawns
                .iter()
                .any(|p| p.is_colonist() && p.is_alive() && (p.is_downed() || p.is_bleeding()))
        {
            return None;
        }
        pair.iter()
            .all(|&i| {
                let p = &self.pawns[i];
                !p.sick
                    && p.injuries.is_empty()
                    && p.hunger >= 110_000
                    && p.rest >= 300_000
                    && p.carrying.is_none()
                    && if walking {
                        p.job == Job::Reunion
                    } else {
                        self.displayed_job(p) != 33
                            && matches!(
                                p.job,
                                Job::Idle | Job::Move { manual: false } | Job::Chat { .. }
                            )
                    }
            })
            .then_some(pair)
    }
    fn reunion_route(&self, [a, b]: [usize; 2]) -> Option<Vec<Tile>> {
        let path =
            self.path_adjacent_for(self.pawns[a].tile(), self.pawns[b].tile(), Walker::COLONIST)?;
        (path.len() <= 48).then_some(path)
    }
    fn settle_reunion(&mut self, page: &mut Page, stage: Stage) {
        for (j, id) in page.ids.iter().enumerate() {
            if let Some(i) = self
                .pawns
                .iter()
                .position(|p| p.id == *id && p.job == Job::Reunion)
            {
                if stage == Stage::Done {
                    self.pawns[i].remember(page.ids[1 - j], 8, self.tick)
                }
                self.abandon_job(i)
            }
        }
        page.stage = stage;
        self.tail.history.note(self.next_event_seq, page.result());
        self.push_event(EventKind::Reunion, stage as u32);
    }
    pub(super) fn choose_reunion(&mut self, ids: [u32; 2], choice: u8) {
        let Some(mut page) = self.tail.reunion.page.take() else {
            return;
        };
        if page.ids == ids && page.stage == Stage::Offer && choice <= 1 && self.tick < page.until {
            if let Some([a, b]) = self.ready_pair(ids, false) {
                if choice == 0 {
                    self.settle_reunion(&mut page, Stage::Rest)
                } else if self.pawns[b].opinion_of(ids[0]) < 0 {
                    self.settle_reunion(&mut page, Stage::Refused)
                } else if let Some(path) = self.reunion_route([a, b]) {
                    for i in [a, b] {
                        self.abandon_job(i);
                        self.pawns[i].job = Job::Reunion;
                    }
                    self.pawns[a].set_path(path);
                    page.stage = Stage::Walk;
                    page.until = self.tick + 1800;
                } else {
                    self.settle_reunion(&mut page, Stage::Blocked)
                }
            } else {
                self.settle_reunion(&mut page, Stage::Interrupted)
            }
        }
        self.tail.reunion.page = Some(page)
    }
    pub(super) fn tick_reunion(&mut self) {
        if self.tail.reunion.empty() {
            return;
        }
        if self.tail.reunion.page.is_none() {
            if self.tick % 60 != 0 {
                return;
            }
            let mut pending = std::mem::take(&mut self.tail.reunion.pending);
            pending.retain(|&(ids, end)| end > self.tick && self.present_pair(ids).is_some());
            for &(ids, _) in &pending {
                if let Some(pair) = self.ready_pair(ids, false) {
                    if self.reunion_route(pair).is_none() {
                        continue;
                    }
                    self.tail.reunion.page = Some(Page {
                        ids,
                        names: pair.map(|i| self.pawns[i].name.clone()),
                        stage: Stage::Offer,
                        until: self.tick + 1800,
                        together: 0,
                    });
                    return;
                }
            }
            self.tail.reunion.pending = pending;
            return;
        }
        if self
            .tail
            .reunion
            .page
            .as_ref()
            .is_some_and(|p| !matches!(p.stage, Stage::Offer | Stage::Walk | Stage::Talk))
        {
            return;
        }
        let Some(mut page) = self.tail.reunion.page.take() else {
            return;
        };
        let offer = page.stage == Stage::Offer;
        if self.tick >= page.until {
            self.settle_reunion(
                &mut page,
                if offer { Stage::Silent } else { Stage::Blocked },
            );
        } else if let Some([a, b]) = self.ready_pair(page.ids, !offer) {
            if !offer && !self.pawns[a].is_moving() {
                if chebyshev(self.pawns[a].tile(), self.pawns[b].tile()) != 1 {
                    self.settle_reunion(&mut page, Stage::Blocked)
                } else {
                    page.stage = Stage::Talk;
                    page.together += 1;
                    if page.together == 240 {
                        self.settle_reunion(&mut page, Stage::Done)
                    }
                }
            }
        } else {
            self.settle_reunion(&mut page, Stage::Interrupted)
        }
        self.tail.reunion.page = Some(page);
    }
    pub fn reunion(&self) -> Vec<u32> {
        let Some(p) = &self.tail.reunion.page else {
            return vec![];
        };
        let mut row = vec![
            p.stage as u32,
            p.ids[0],
            p.ids[1],
            p.until.saturating_sub(self.tick) as u32,
            p.together,
        ];
        if let Some(pair) = self.present_pair(p.ids) {
            for i in pair {
                let (x, y) = self.pawns[i].tile();
                row.extend([x, y])
            }
        }
        row
    }
    pub(super) fn reunion_notes(&self, out: &mut Vec<String>) {
        if let Some(p) = &self.tail.reunion.page {
            out.extend([
                "patient".into(),
                p.names[0].clone(),
                "medic".into(),
                p.names[1].clone(),
                "reunion".into(),
                p.result(),
            ]);
            if p.stage == Stage::Done && self.present_pair(p.ids).is_some() {
                out.extend([
                    format!("p{}", p.ids[0]),
                    format!(
                        "J’ai pu remercier {} d’avoir arrêté mon saignement.",
                        p.names[1]
                    ),
                    format!("p{}", p.ids[1]),
                    format!(
                        "Après les soins, {} a pris le temps de me dire merci.",
                        p.names[0]
                    ),
                ]);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Biome, Command};

    const YES: Command = Command::Reunion {
        patient: 1,
        medic: 3,
        choice: 1,
    };
    const NO: Command = Command::Reunion {
        patient: 1,
        medic: 3,
        choice: 0,
    };
    fn offer() -> Sim {
        let mut s = Sim::new(4, 64, 64);
        s.step(&[Command::TriggerRaid]);
        for _ in 0..5640 {
            s.step(&[])
        }
        assert_eq!(&s.reunion()[..3], &[0, 1, 3]);
        s
    }
    #[test]
    fn raid_hold_changes_only_by_the_pending_memory() {
        let mut s = Sim::restore(include_bytes!("../tests/fixtures/raid-hold.bin")).unwrap();
        for _ in 0..include_str!("../tests/fixtures/raid-hold.ticks")
            .trim()
            .parse::<usize>()
            .unwrap()
        {
            s.step(&[])
        }
        assert!(!s.tail.reunion.pending.is_empty());
        s.tail.reunion = Reunion::default();
        assert_eq!(s.state_hash(), 0x50282b580f8f9631);
    }
    #[test]
    fn old_compression_does_not_invent_a_witness() {
        let bytes = include_bytes!("../tests/fixtures/compression-v42.bin");
        let mut s = Sim::restore(bytes).unwrap();
        assert_eq!(s.snapshot(), bytes);
        for _ in 0..180 {
            s.step(&[]);
        }
        assert!(s.tail.reunion.pending.iter().all(|(ids, _)| ids[0] != 1));
        assert!(s.reunion().is_empty());
    }
    #[test]
    fn reunion_keeps_the_first_valid_choice_and_resumes() {
        let mut s = offer();
        let mut rest = s.clone();
        rest.step(&[NO, YES]);
        assert_eq!(rest.reunion()[0], 4);
        let before = s.pawns[0].opinion_of(3);
        s.step(&[
            Command::Reunion {
                patient: 1,
                medic: 2,
                choice: 1,
            },
            YES,
            NO,
            YES,
        ]);
        assert_eq!(s.reunion()[0], 1);
        let mut copy = Sim::restore(&s.snapshot()).unwrap();
        for d in 0..800 {
            s.step(&[]);
            copy.step(&[YES]);
            if d == 350 {
                assert_eq!(s.reunion()[0], 2);
                copy = Sim::restore(&copy.snapshot()).unwrap();
            }
        }
        assert_eq!(s.snapshot(), copy.snapshot());
        assert_eq!(s.reunion()[0], 3);
        assert_eq!(s.pawns[0].opinion_of(3), before + 8);
        assert_eq!(
            s.events
                .iter()
                .filter(|e| e.kind == EventKind::Reunion)
                .count(),
            1
        );
    }
    #[test]
    fn reunion_requires_both_people_until_the_last_tick() {
        let mut s = offer();
        let mut refused = s.clone();
        refused.pawns[2].remember(1, -100, refused.tick);
        refused.step(&[YES]);
        assert_eq!(refused.reunion()[0], 7);
        let mut silent = s.clone();
        for _ in 0..1801 {
            silent.step(&[])
        }
        assert_eq!(silent.reunion()[0], 5);
        s.step(&[YES]);
        for _ in 0..350 {
            s.step(&[])
        }
        for reason in 0..6 {
            let mut t = s.clone();
            match reason {
                0 => t.pawns[2].hp = 0,
                1 => t.form_caravan(&[3], &[]),
                2 => t.pawns[0].hunger = 1,
                3 => t.pawns[2].rest = 1,
                4 => t.pawns[0].add_injury(crate::health::BodyPart::Torso, 25, 0),
                _ => {
                    t.trigger_raid();
                }
            }
            t.tick_reunion();
            assert_eq!(t.reunion()[0], 6, "{reason}");
            assert!(t.pawns.iter().all(|p| p.job != Job::Reunion));
            assert!(
                !t.story_notes()
                    .iter()
                    .any(|line| line.contains("remercier"))
            );
        }
    }

    #[test]
    #[ignore]
    fn reunion_cohort() {
        for (tag, biome) in [("F", Biome::TemperateForest), ("D", Biome::Desert)] {
            for seed in 1..=32 {
                let mut s = Sim::new_in_biome(seed, 64, 64, biome);
                s.step(&[Command::TriggerRaid]);
                compare(s, &format!("{tag}{seed}"));
                if std::env::var_os("REUNION_NATURAL").is_some() {
                    compare(
                        Sim::new_in_biome(seed, 64, 64, biome),
                        &format!("auto-{tag}{seed}"),
                    );
                }
            }
        }
        for (label, transfer, when, id) in [("F4-60", "1", 822, 3), ("F17-30", "0", 504, 3)] {
            let dir = std::env::var("AID_DIR").unwrap();
            let mut s =
                Sim::restore(&std::fs::read(format!("{dir}/{label}.bin")).unwrap()).unwrap();
            let line = include_str!("../../../docs/benchmarks/recits/triage.csv")
                .lines()
                .find(|l| l.starts_with(&format!("42,{label},{transfer},")))
                .unwrap();
            let c: Vec<_> = line.split(',').collect();
            assert_eq!(format!("{:016x}", s.state_hash()), c[13]);
            let bytes: Vec<_> = (0..c[14].len())
                .step_by(2)
                .map(|k| u8::from_str_radix(&c[14][k..k + 2], 16).unwrap())
                .collect();
            let orders: Vec<Command> = if bytes.is_empty() {
                vec![]
            } else {
                vec![postcard::from_bytes(&bytes).unwrap()]
            };
            for d in 1..=when {
                s.step(if d == 1 { &orders } else { &[] });
            }
            let r = s.first_aid(id);
            assert_eq!(r[2], 5);
            let mut k = 6;
            while r[k + 9] & 255 != 0 {
                k += 10 + 2 * r[k + 8] as usize
            }
            for mode in 0..3 {
                let mut t = s.clone();
                if mode != 0 {
                    t.apply(&Command::ReplaceMedic {
                        serial: r[0],
                        seen: r[1],
                        patient: id,
                        owner: r[4],
                        helper: r[k],
                        job: r[k + 1] as u8,
                        delay: r[k + 6] + 60,
                        danger: r[k + 4] | (1 << 31) | if mode == 2 { 1 << 30 } else { 0 },
                    });
                }
                if label == "F4-60" {
                    let mut fed = t.clone();
                    for _ in when..5000 {
                        fed.step(&[])
                    }
                    fed.step(&[Command::Designate {
                        kind: crate::map::Designation::Harvest,
                        x0: 16,
                        y0: 16,
                        x1: 47,
                        y1: 47,
                    }]);
                    compare(fed, &format!("baies-{mode}"));
                }
                compare(t, &format!("{label}/{mode}"));
            }
        }
    }
    fn compare(mut s: Sim, label: &str) {
        let start = s.tick;
        let mut stop = false;
        let mut alive = false;
        let mut traced = vec![];
        let horizon = if label.starts_with("auto-") {
            86400
        } else {
            28800
        };
        for _ in 0..horizon {
            s.step(&[]);
            stop |= !s.tail.reunion.empty();
            if label.contains('/') {
                for &(ids, end) in &s.tail.reunion.pending {
                    if !traced.contains(&(ids, end)) {
                        traced.push((ids, end));
                        println!("stop,{label},{},{ids:?}", s.tick - start);
                    }
                }
                if [5000, 9000, 14000, 24000].contains(&(s.tick - start)) {
                    for p in s.pawns.iter().filter(|p| p.is_colonist() && p.is_alive()) {
                        println!(
                            "state,{label},{},{},{},{},{},{},{}",
                            s.tick - start,
                            p.id,
                            p.job.code(),
                            p.injuries.len(),
                            p.hunger,
                            p.rest,
                            s.raider_alive()
                        );
                    }
                }
            }
            if (s.tick - start) % 60 == 0 {
                alive |= s
                    .tail
                    .reunion
                    .pending
                    .iter()
                    .any(|&(ids, _)| s.present_pair(ids).is_some() && !s.raider_alive());
            }
            if let Some(page) = &s.tail.reunion.page {
                let [patient, medic] = page.ids;
                let mut baseline = s.clone();
                baseline.tail.reunion = Reunion::default();
                println!(
                    "bytes,{label},{}",
                    s.snapshot().len() - baseline.snapshot().len()
                );
                println!(
                    "offer,{label},{},{patient},{medic},{:?},{}",
                    s.tick - start,
                    page.names,
                    s.snapshot().len()
                );
                if let Ok(dir) = std::env::var("REUNION_DIR") {
                    std::fs::write(
                        format!("{dir}/{}.bin", label.replace('/', "_")),
                        s.snapshot(),
                    )
                    .unwrap();
                }
                for mode in 0..=2 {
                    let mut t = s.clone();
                    let mut cost = 0;
                    for d in 0..1802 {
                        let cmd = Command::Reunion {
                            patient,
                            medic,
                            choice: mode,
                        };
                        t.step(if d == 42 && mode < 2 {
                            std::slice::from_ref(&cmd)
                        } else {
                            &[]
                        });
                        cost += t.pawns.iter().filter(|p| p.job == Job::Reunion).count();
                    }
                    println!(
                        "branch,{label},{mode},{:?},{cost}",
                        t.tail.reunion.page.unwrap().stage
                    );
                }
                return;
            }
        }
        println!(
            "none,{label},{stop},{alive},{}",
            s.pawns
                .iter()
                .filter(|p| p.is_colonist() && p.is_alive())
                .count()
        )
    }
}
