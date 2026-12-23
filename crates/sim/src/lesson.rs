//! Un seul chantier, une réservation, un seul geste rémunéré par tick.
use crate::{Job, Pawn, Sim, Tech, WorkType, map::chebyshev, path::Tile};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
enum Phase {
    Offer,
    Walk,
    Show,
    Practice,
    Done,
    Alone,
    Missed,
    Interrupted,
    Follow(Follow),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
enum Status {
    #[default]
    Open,
    Ordinary,
    Waiting,
    Building,
    Cancelled,
    Urgent,
    Released,
    Shared,
    Finished,
    Lost,
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
struct Follow {
    status: Status,
    target: Option<u32>,
    // Plan, travail en centièmes, gestes. Une interruption peut séparer deux passages.
    work: Vec<(u32, u32, u32)>,
    result: Option<(crate::build::Blueprint, u32, bool)>,
}
impl Lesson {
    fn follow(&mut self) -> &mut Follow {
        if self.phase == Phase::Done {
            self.phase = Phase::Follow(Follow::default())
        }
        let Phase::Follow(f) = &mut self.phase else {
            unreachable!()
        };
        f
    }
    fn completed(&self) -> bool {
        matches!(self.phase, Phase::Done | Phase::Follow(_))
    }
    fn state(&self) -> Option<&Follow> {
        if let Phase::Follow(f) = &self.phase {
            Some(f)
        } else {
            None
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub(crate) struct Lesson {
    site: u32,
    at: (u32, u32),
    kind: u8,
    pair: [u32; 2],
    names: [String; 2],
    levels: [u8; 2],
    job: i32,
    phase: Phase,
    shown: u32,
    xp: u32,
}
fn level(p: &Pawn) -> u8 {
    p.skills[WorkType::Build as usize].level
}
fn available(p: &Pawn) -> bool {
    matches!(p.job, Job::Deliver { .. } | Job::Haul { .. })
        || p.carrying.is_none()
            && matches!(
                p.job,
                Job::Idle
                    | Job::Move { manual: false }
                    | Job::Work { .. }
                    | Job::Farm { .. }
                    | Job::Research { .. }
                    | Job::Build { .. }
                    | Job::Outside { .. }
            )
}
impl Sim {
    // Un mur attend que sa case se libère. Deux équipes debout sur le
    // chantier de l’autre ne pourraient jamais terminer (désert 4 à K30).
    fn blocks_site(&self, at: (u32, u32)) -> bool {
        self.blueprints
            .iter()
            .any(|b| (b.x, b.y) == at && b.kind.adjacent_only())
    }

    // Chercher une seconde place distincte de la destination du maître.
    fn lesson_path(&self, i: usize, j: usize, at: (u32, u32)) -> Option<Vec<Tile>> {
        let p = &self.pawns[i];
        let teacher = p
            .path
            .first()
            .map_or_else(|| p.tile(), |&(x, y)| (x.into(), y.into()));
        let from = self.pawns[j].tile();
        let mut spots = Vec::new();
        for x in at.0.saturating_sub(1)..=at.0 + 1 {
            for y in at.1.saturating_sub(1)..=at.1 + 1 {
                if (x, y) != at
                    && (x, y) != teacher
                    && self.can_gather(x, y)
                    && !self.blocks_site((x, y))
                {
                    spots.push((chebyshev(from, (x, y)), x, y));
                }
            }
        }
        spots.sort_unstable();
        spots
            .into_iter()
            .find_map(|(_, x, y)| self.colonist_path(from, (x, y)))
    }

    pub(super) fn offer_lesson(&mut self, i: usize, k: usize) {
        let a = &self.pawns[i];
        if self.tail.lesson.is_some()
            || self.tick >= 2 * u64::from(self.ticks_per_day())
            || level(a) < 3
            || self.gathering_interrupted(i)
        {
            return;
        }
        let b = &self.blueprints[k];
        let at = (b.x, b.y);
        let mut options: Vec<_> = self
            .pawns
            .iter()
            .enumerate()
            .filter(|(j, p)| {
                p.is_colonist()
                    && p.is_alive()
                    && level(p) < level(a)
                    && available(p)
                    && self.displayed_job(p) != 33
                    && !self.gathering_interrupted(*j)
            })
            .map(|(j, p)| (chebyshev(p.tile(), at), p.tile(), level(p), p.id, j))
            .collect();
        options.sort_unstable();
        let Some((_, _, _, _, j)) = options
            .into_iter()
            .find(|&(_, _, _, _, j)| self.lesson_path(i, j, at).is_some())
        else {
            return;
        };
        let pupil = &self.pawns[j];
        self.tail.lesson = Some(Lesson {
            site: b.id,
            at,
            kind: b.kind as u8,
            pair: [a.id, pupil.id],
            names: [a.name.clone(), pupil.name.clone()],
            levels: [level(a), level(pupil)],
            job: pupil.job.code(),
            phase: Phase::Offer,
            shown: 0,
            xp: 0,
        });
    }

    fn lesson_pair(&self, l: &Lesson) -> Option<(usize, usize)> {
        let [a, b] = l.pair.map(|id| {
            self.pawns
                .iter()
                .position(|p| p.id == id && p.is_alive() && p.is_colonist())
        });
        let (i, j) = (a?, b?);
        if !matches!(self.pawns[i].job, Job::Build { blueprint } | Job::Outside { blueprint,.. } if blueprint == l.site)
            || !self
                .blueprints
                .iter()
                .any(|b| b.id == l.site && b.ready() && b.reserved_by == Some(l.pair[0]))
            || self.gathering_interrupted(i)
            || self.gathering_interrupted(j)
        {
            return None;
        }
        Some((i, j))
    }
    pub(super) fn answer_lesson(&mut self, teach: bool) {
        let Some(l) = self
            .tail
            .lesson
            .as_ref()
            .filter(|l| l.phase == Phase::Offer)
        else {
            return;
        };
        if !teach {
            self.end_lesson(Phase::Alone);
            return;
        }
        let Some((i, j)) = self.lesson_pair(l) else {
            self.end_lesson(Phase::Interrupted);
            return;
        };
        let Some(path) = self.lesson_path(i, j, l.at) else {
            self.end_lesson(Phase::Interrupted);
            return;
        };
        if !available(&self.pawns[j])
            || self.displayed_job(&self.pawns[j]) == 33
            || level(&self.pawns[j]) >= level(&self.pawns[i])
        {
            self.end_lesson(Phase::Interrupted);
            return;
        }
        let l = self.tail.lesson.as_mut().unwrap();
        l.job = self.pawns[j].job.code();
        l.phase = Phase::Walk;
        self.abandon_job(j);
        self.pawns[j].job = Job::Apprentice;
        self.pawns[j].set_path(path);
    }

    fn end_lesson(&mut self, phase: Phase) {
        let l = self.tail.lesson.as_mut().unwrap();
        l.phase = phase;
        if let Some(j) = self
            .pawns
            .iter()
            .position(|p| p.id == l.pair[1] && matches!(p.job, Job::Apprentice))
        {
            self.abandon_job(j);
        }
    }

    pub(super) fn check_lesson(&mut self) {
        let Some(l) = &self.tail.lesson else { return };
        if l.completed() {
            self.check_follow();
            return;
        }
        if !matches!(
            l.phase,
            Phase::Offer | Phase::Walk | Phase::Show | Phase::Practice
        ) {
            return;
        }
        let Some((i, j)) = self.lesson_pair(l) else {
            self.end_lesson(Phase::Interrupted);
            return;
        };
        let p = &self.pawns[j];
        if l.phase == Phase::Offer {
            if !available(p) || self.displayed_job(p) == 33 || level(p) >= level(&self.pawns[i]) {
                self.end_lesson(Phase::Missed)
            } else {
                self.tail.lesson.as_mut().unwrap().job = p.job.code()
            }
        } else if !matches!(p.job, Job::Apprentice)
            || (!p.is_moving() && (chebyshev(p.tile(), l.at) != 1 || self.blocks_site(p.tile())))
        {
            self.end_lesson(Phase::Interrupted);
        }
    }
    pub(super) fn lesson_worker(&mut self, i: usize, site: u32) -> Option<usize> {
        let Some(l) = self.tail.lesson.as_ref().filter(|l| {
            l.site == site && matches!(l.phase, Phase::Walk | Phase::Show | Phase::Practice)
        }) else {
            return Some(i);
        };
        let (_, j) = self.lesson_pair(l)?;
        let p = &self.pawns[j];
        if !matches!(p.job, Job::Apprentice) || p.is_moving() || chebyshev(p.tile(), l.at) != 1 {
            return None;
        }
        let cost = self.scaled(180);
        let l = self.tail.lesson.as_mut().unwrap();
        if l.shown < cost {
            l.phase = Phase::Show;
            l.shown += 1;
            return None;
        }
        l.phase = Phase::Practice;
        l.xp += 1;
        Some(j)
    }
    pub(super) fn finish_lesson(&mut self, site: u32) {
        if let Some(l) = self.tail.lesson.as_ref().filter(|l| l.site == site) {
            match l.phase {
                Phase::Offer => self.end_lesson(Phase::Missed),
                Phase::Practice => self.end_lesson(Phase::Done),
                _ => {}
            }
        }
    }
    // Un plan déjà commencé ne peut pas devenir un premier ouvrage par simple finition.
    fn next_site(&self, l: &Lesson) -> Option<&crate::build::Blueprint> {
        let from = self
            .pawns
            .iter()
            .find(|p| p.id == l.pair[1] && p.is_colonist() && p.is_alive())?
            .tile();
        self.blueprints
            .iter()
            .filter(|b| b.progress == 0 && (!b.ready() || b.reserved_by.is_none()))
            .min_by_key(|b| (!b.ready(), chebyshev(from, (b.x, b.y)), b.x, b.y, b.id))
    }
    pub(super) fn assign_build(&mut self, site: Option<u32>) {
        let Some(l) = self
            .tail
            .lesson
            .as_ref()
            .filter(|l| l.completed() && l.state().is_none_or(|f| f.status == Status::Open))
        else {
            return;
        };
        if site.is_some() && self.next_site(l).map(|b| b.id) != site {
            return;
        }
        let f = self.tail.lesson.as_mut().unwrap().follow();
        f.target = site;
        f.status = if site.is_some() {
            Status::Waiting
        } else {
            Status::Ordinary
        };
    }
    fn check_follow(&mut self) {
        let l = self.tail.lesson.as_ref().unwrap();
        let Some(f) = l.state() else { return };
        if let Some((b, _, _)) = &f.result {
            if f.status == Status::Lost {
                return;
            }
            use crate::{Feature, build};
            let present = match build::result_feature(b.kind, b.material) {
                Some(expected) => {
                    matches!(
                        (expected, self.map.feature(b.x, b.y)),
                        (Feature::Grave, Feature::GraveFilled)
                            | (Feature::SpikeTrap, Feature::SpikeTrapSprung)
                    ) || self.map.feature(b.x, b.y) == expected
                }
                None => self.map.get(b.x, b.y) == build::result_terrain(b.material),
            };
            if !present {
                self.tail.lesson.as_mut().unwrap().follow().status = Status::Lost
            }
            return;
        }
        let pupil = l.pair[1];
        let target = f.target;
        let status = f.status;
        if !f.work.is_empty()
            && f.work
                .iter()
                .any(|w| !self.blueprints.iter().any(|b| b.id == w.0))
        {
            self.tail
                .lesson
                .as_mut()
                .unwrap()
                .follow()
                .work
                .retain(|w| self.blueprints.iter().any(|b| b.id == w.0));
        }
        let Some(id) = target else { return };
        let Some(i) = self
            .pawns
            .iter()
            .position(|p| p.id == pupil && p.is_alive() && p.is_colonist())
        else {
            self.release_plan(Status::Released);
            return;
        };
        let active = matches!(self.pawns[i].job,Job::Build{blueprint} | Job::Outside{blueprint,..} if blueprint==id);
        let Some(k) = self.blueprints.iter().position(|b| b.id == id) else {
            self.release_plan(Status::Cancelled);
            return;
        };
        if self.gathering_interrupted(i) {
            if active {
                self.abandon_job(i)
            }
            self.release_plan(Status::Urgent);
            return;
        }
        if status == Status::Building {
            if !active {
                self.release_plan(Status::Released)
            }
            return;
        }
        let b = &self.blueprints[k];
        if !b.ready() {
            return;
        }
        if b.reserved_by.is_some()
            || !available(&self.pawns[i])
            || self.displayed_job(&self.pawns[i]) == 33
        {
            self.release_plan(Status::Released);
            return;
        }
        let from = self.pawns[i].tile();
        let at = (b.x, b.y);
        let path = if b.kind.adjacent_only() {
            self.colonist_adjacent(from, at)
        } else {
            self.path_to_work(from, at)
        };
        let Some(path) = path else {
            self.release_plan(Status::Released);
            return;
        };
        self.abandon_job(i);
        self.blueprints[k].reserved_by = Some(pupil);
        self.pawns[i].job = Job::Build { blueprint: id };
        self.pawns[i].set_path(path);
        self.tail.lesson.as_mut().unwrap().follow().status = Status::Building;
    }
    fn release_plan(&mut self, status: Status) {
        let f = self.tail.lesson.as_mut().unwrap().follow();
        f.target = None;
        f.status = status;
    }
    pub(super) fn assigned_site(&self, id: u32) -> bool {
        self.tail
            .lesson
            .as_ref()
            .and_then(Lesson::state)
            .is_some_and(|f| f.target == Some(id))
    }
    pub(super) fn track_build(&mut self, i: usize, k: usize, step: u32) {
        let Some(l) = self
            .tail
            .lesson
            .as_mut()
            .filter(|l| l.completed() && l.pair[1] == self.pawns[i].id)
        else {
            return;
        };
        let f = l.follow();
        if f.result.is_some() {
            return;
        }
        let id = self.blueprints[k].id;
        if let Some(w) = f.work.iter_mut().find(|w| w.0 == id) {
            w.1 += step;
            w.2 += 1
        } else {
            f.work.push((id, step, 1))
        }
    }
    pub(super) fn finish_first_build(&mut self, k: usize, i: usize) {
        let Some(l) = self.tail.lesson.as_mut().filter(|l| l.completed()) else {
            return;
        };
        let b = &self.blueprints[k];
        let [mentor, pupil] = l.pair;
        let Some((_, amount, xp)) = l
            .state()
            .and_then(|f| f.work.iter().find(|w| w.0 == b.id))
            .copied()
        else {
            return;
        };
        let f = l.follow();
        if amount != b.progress || self.pawns[i].id != pupil {
            if f.target.is_none() || f.target == Some(b.id) {
                f.target = None;
                f.status = Status::Shared
            }
            return;
        }
        f.status = Status::Finished;
        f.target = None;
        f.work.clear();
        f.result = Some((
            b.clone(),
            xp,
            self.pawns
                .iter()
                .any(|p| p.id == mentor && p.is_colonist() && p.is_alive()),
        ));
    }
    pub fn lesson(&self) -> Vec<u32> {
        let Some(l) = &self.tail.lesson else {
            return vec![];
        };
        let (progress, total) =
            self.blueprints
                .iter()
                .find(|b| b.id == l.site)
                .map_or((0, 0), |b| {
                    (
                        b.progress,
                        self.scaled(
                            b.kind
                                .work_ticks_with(b.material, self.research.is_done(Tech::Masonry)),
                        ) * 100,
                    )
                });
        let mut data = vec![
            match l.phase {
                Phase::Offer => 0,
                Phase::Walk => 1,
                Phase::Show => 2,
                Phase::Practice => 3,
                Phase::Done | Phase::Follow(_) => 4,
                Phase::Alone => 5,
                Phase::Missed => 6,
                Phase::Interrupted => 7,
            },
            l.pair[0],
            l.pair[1],
            l.at.0,
            l.at.1,
            l.kind.into(),
            l.levels[0].into(),
            l.levels[1].into(),
            l.job as u32,
            l.shown,
            self.scaled(180),
            l.xp,
            progress,
            total,
            l.site,
        ];
        if l.completed() {
            let f = l.state();
            let status = f.map_or(Status::Open, |f| f.status);
            data.push(status as u32);
            let result = f.and_then(|f| f.result.as_ref());
            let site = if status == Status::Open {
                self.next_site(l)
            } else {
                result.map(|r| &r.0).or_else(|| {
                    self.blueprints
                        .iter()
                        .find(|b| Some(b.id) == f.and_then(|f| f.target))
                })
            };
            if let Some(b) = site {
                data.extend([
                    b.id,
                    b.x,
                    b.y,
                    b.kind as u32,
                    b.delivered,
                    b.needed,
                    b.progress,
                    self.scaled(
                        b.kind
                            .work_ticks_with(b.material, self.research.is_done(Tech::Masonry)),
                    ) * 100,
                    b.material as u32,
                    result.map_or(0, |r| r.1),
                ]);
            }
        }
        data
    }
    pub(super) fn lesson_notes(&self, out: &mut Vec<String>) {
        let Some(l) = self.tail.lesson.as_ref().filter(|l| l.completed()) else {
            return;
        };
        let [a, b] = &l.names;
        let kinds = [
            "mur",
            "porte",
            "sol",
            "lit",
            "feu de camp",
            "atelier",
            "tombe",
            "table de recherche",
            "piège",
            "forge",
        ];
        if let Some((bp, xp, present)) = l.state().and_then(|f| f.result.as_ref()) {
            let absent = if *present {
                ""
            } else {
                " En l’absence du guide."
            };
            let lost = if l.state().unwrap().status == Status::Lost {
                " L’ouvrage a disparu."
            } else {
                ""
            };
            let text = format!(
                "Premier ouvrage en autonomie · {} ({}, {}). {b} a repris le geste appris avec {a}, du premier au dernier coup (+{xp} XP).{absent}{lost}",
                kinds[bp.kind as usize], bp.x, bp.y
            );
            out.extend([
                "soloBuild".into(),
                text.clone(),
                format!("p{}", l.pair[1]),
                text,
            ]);
        }
        let kind = kinds.get(l.kind as usize).copied().unwrap_or("chantier");
        let site = format!("{kind} ({}, {})", l.at.0, l.at.1);
        out.extend([
            "lesson".into(),
            format!("Premier chantier à deux · {site}. {a} a guidé {b} jusqu’au dernier geste (+{} XP en construction).",l.xp),
            format!("p{}", l.pair[0]),
            format!("Chantier · {site}. J’ai montré à {b} comment prendre la mesure. À la fin, je tenais juste le fil."),
            format!("p{}", l.pair[1]),
            format!("Chantier · {site}. {a} m’a laissé finir. Je sais maintenant tendre le fil sans le faire trembler."),
        ]);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Command, ItemKind};
    const YES: Command = Command::TeachBuild { teach: true };
    const NO: Command = Command::TeachBuild { teach: false };
    fn offer() -> Sim {
        Sim::restore(include_bytes!("../tests/fixtures/lesson-v34.bin")).unwrap()
    }
    fn wood(s: &Sim) -> u32 {
        s.items
            .iter()
            .filter(|s| s.kind == ItemKind::Wood)
            .map(|s| s.count)
            .sum::<u32>()
            + s.pawns
                .iter()
                .filter_map(|p| p.carrying)
                .filter(|(k, _)| *k == ItemKind::Wood)
                .map(|(_, n)| n)
                .sum::<u32>()
            + s.blueprints.iter().map(|b| b.delivered).sum::<u32>()
    }
    #[test]
    fn first_build_replay_and_competing_orders() {
        let mut s = graduate();
        let data = s.lesson();
        let site = Some(data[16]);
        let assign = Command::AssignBuild { site };
        let ordinary = Command::AssignBuild { site: None };
        let mut witness = Sim::restore(&s.snapshot()).unwrap();
        witness.step(&[ordinary.clone(), assign.clone()]);
        assert_eq!(witness.lesson()[15], 1);
        let before = wood(&s);
        let xp = |s: &Sim| s.pawns.iter().find(|p| p.id == data[2]).unwrap().skills[0].xp;
        let initial = xp(&s);
        s.step(&[assign.clone(), ordinary, assign.clone()]);
        assert_eq!(s.lesson()[15], 3);
        assert_eq!(wood(&s), before);
        for _ in 0..110 {
            s.step(&[])
        }
        let mut copy = Sim::restore(&s.snapshot()).unwrap();
        for _ in 0..400 {
            s.step(&[]);
            copy.step(std::slice::from_ref(&assign));
        }
        assert_eq!(s.snapshot(), copy.snapshot());
        assert_eq!(s.lesson()[15], 8);
        assert_eq!(xp(&s) - initial, 442);
        assert_eq!(s.lesson()[25], 442);
        assert_eq!(
            s.story_notes().iter().filter(|v| *v == "soloBuild").count(),
            1
        );
        s.map.set_feature(data[17], data[18], crate::Feature::None);
        s.step(&[]);
        assert_eq!(s.lesson()[15], 9);
        s.map
            .set_feature(data[17], data[18], crate::Feature::WallWood);
        s.step(&[]);
        assert_eq!(s.lesson()[15], 9);
        assert!(s.story_notes().iter().any(|v| v.contains("disparu")));
    }
    fn graduate() -> Sim {
        let mut s = offer();
        assert_eq!(
            s.snapshot(),
            include_bytes!("../tests/fixtures/lesson-v34.bin").as_slice()
        );
        s.step(&[YES]);
        for _ in 0..650 {
            s.step(&[])
        }
        assert_eq!(s.lesson()[0], 4);
        s
    }
    #[test]
    fn cancelled_or_urgent_build_releases_plan() {
        let mut s = graduate();
        let data = s.lesson();
        s.step(&[Command::AssignBuild {
            site: Some(data[16]),
        }]);
        let mut raid = Sim::restore(&s.snapshot()).unwrap();
        raid.step(&[Command::TriggerRaid]);
        assert_eq!(raid.lesson()[15], 5);
        let (x, y) = (data[17] as i32, data[18] as i32);
        let before = wood(&s);
        s.step(&[Command::CancelBuild {
            x0: x,
            x1: x,
            y0: y,
            y1: y,
        }]);
        assert_eq!(wood(&s), before);
        assert_eq!(s.lesson()[15], 4);
        for sim in [s, raid] {
            assert!(!sim.story_notes().contains(&"soloBuild".into()));
            assert!(!sim.assigned_site(data[16]));
        }
    }
    #[test]
    fn shared_work_and_absent_teacher() {
        for shared in [true, false] {
            let mut s = graduate();
            let data = s.lesson();
            s.step(&[Command::AssignBuild {
                site: Some(data[16]),
            }]);
            if shared {
                // Un geste antérieur d’un autre bâtisseur.
                s.blueprints
                    .iter_mut()
                    .find(|b| b.id == data[16])
                    .unwrap()
                    .progress += 100;
            } else {
                s.pawns.retain(|p| p.id != data[1]);
            }
            for _ in 0..500 {
                s.step(&[])
            }
            assert_eq!(s.lesson()[15], if shared { 7 } else { 8 });
            assert_eq!(
                s.story_notes()
                    .iter()
                    .any(|v| v.contains("absence du guide")),
                !shared
            );
        }
    }
    #[test]
    fn one_worker_one_tool_and_one_memory_each() {
        let mut s = offer();
        let data = s.lesson();
        let initial = wood(&s);
        let skill = |s: &Sim, id| s.pawns.iter().find(|p| p.id == id).unwrap().skills[0].xp;
        let teacher = skill(&s, data[1]);
        let pupil = skill(&s, data[2]);
        s.step(&[YES, NO, YES]);
        assert_eq!(wood(&s), initial);
        assert_eq!(s.lesson()[0], 1);
        for phase in 1..=3 {
            assert_eq!(s.lesson()[0], phase);
            let mut other = Sim::restore(&s.snapshot()).unwrap();
            for _ in 0..800 {
                s.step(&[]);
                other.step(&[]);
                if s.lesson()[0] != phase {
                    break;
                }
                assert_eq!(s.lesson()[11], skill(&s, data[2]) - pupil);
                assert_eq!(skill(&s, data[1]), teacher);
                if phase < 3 {
                    assert_eq!(s.lesson()[12], data[12])
                }
                assert!(!s.story_notes().contains(&"lesson".into()));
            }
            assert_eq!(s.snapshot(), other.snapshot());
        }
        let l = s.lesson();
        assert_eq!(l[0], 4);
        assert_eq!(l[9], 180);
        assert_eq!(l[11], 442);
        assert_eq!(skill(&s, l[1]), teacher);
        assert_eq!(skill(&s, l[2]), pupil + 442);
        assert_eq!(
            s.story_notes()
                .iter()
                .filter(|n| n.contains("mur ("))
                .count(),
            3
        );
        assert_eq!(
            Sim::restore(&s.snapshot()).unwrap().story_notes(),
            s.story_notes()
        );
    }

    #[test]
    fn pupil_leaves_other_wall_plans_free() {
        use crate::{Biome, BuildKind, Designation, Material};
        let mut s = Sim::new_scaled(4, 48, 48, Biome::Desert, 30);
        s.step(&[
            Command::Designate {
                kind: Designation::Mine,
                x0: 4,
                y0: 4,
                x1: 43,
                y1: 43,
            },
            Command::Build {
                kind: BuildKind::Wall,
                material: Material::Stone,
                x0: 19,
                y0: 20,
                x1: 29,
                y1: 20,
            },
        ]);
        for _ in 1..13433 {
            s.step(&[]);
        }
        assert_eq!(s.lesson()[0], 0);
        s.step(&[YES]);
        for _ in 0..40000 {
            if s.lesson()[0] == 2 {
                let p = s
                    .pawns
                    .iter()
                    .find(|p| matches!(p.job, Job::Apprentice))
                    .unwrap();
                assert!(!s.blocks_site(p.tile()));
            }
            if s.lesson()[0] == 4 {
                break;
            }
            s.step(&[]);
        }
        assert_eq!(s.lesson()[0], 4);
    }

    #[test]
    fn silence_and_refusal_leave_the_job_unchanged() {
        let mut a = offer();
        let mut b = offer();
        a.step(&[NO, YES]);
        b.step(&[]);
        for _ in 0..400 {
            a.step(&[]);
            b.step(&[])
        }
        assert_eq!(a.lesson()[0], 5);
        assert_eq!(b.lesson()[0], 6);
        a.tail.lesson = None;
        b.tail.lesson = None;
        assert_eq!(a.snapshot(), b.snapshot());
    }

    #[test]
    fn fire_stops_the_demonstration_before_any_reward() {
        let mut s = offer();
        s.step(&[YES]);
        for _ in 0..100 {
            s.step(&[])
        }
        assert_eq!(s.lesson()[0], 2);
        let (x, y) = (0..48)
            .flat_map(|x| (0..48).map(move |y| (x, y)))
            .find(|&(x, y)| s.map.feature(x, y) == crate::Feature::Tree)
            .unwrap();
        s.step(&[Command::Ignite { x, y }]);
        assert_eq!(s.lesson()[0], 7);
        assert_eq!(s.lesson()[11], 0);
        assert!(!s.story_notes().contains(&"lesson".into()));
    }

    #[test]
    fn cancellation_orders_and_emergencies_release_the_student() {
        let l = offer().lesson();
        let (x, y) = (l[3] as i32, l[4] as i32);
        for cmd in [
            Command::CancelBuild {
                x0: x,
                y0: y,
                x1: x,
                y1: y,
            },
            Command::MoveTo {
                pawn: l[2],
                x: l[3],
                y: l[4],
            },
            Command::MoveTo {
                pawn: l[1],
                x: l[3],
                y: l[4],
            },
            Command::TriggerRaid,
        ] {
            let mut s = offer();
            s.step(&[YES]);
            for _ in 0..300 {
                s.step(&[])
            }
            assert_eq!(s.lesson()[0], 3);
            let before = wood(&s);
            let xp = s.lesson()[11];
            s.step(std::slice::from_ref(&cmd));
            assert_eq!(s.lesson()[0], 7, "{cmd:?}");
            assert_eq!(s.lesson()[11], xp);
            assert_eq!(wood(&s), before);
            assert!(s.pawns.iter().all(|p| !matches!(p.job, Job::Apprentice)));
            assert!(!s.story_notes().contains(&"lesson".into()));
        }
    }
}
