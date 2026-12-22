//! La lanterne du col. Une seule occasion au premier front orageux près des rochers.
use crate::{EventKind, Job, Sim, map::Feature, weather::Weather};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Beacon {
    at: (u32, u32),
    until: u64,
    phase: u8,
    first: u32,
    second: u32,
}

impl Sim {
    pub(super) fn offer_beacon(&mut self, duration: u32) {
        if self.tail.beacon.is_some()
            || self.tick < u64::from(self.ticks_per_day() / 4)
            || self
                .pawns
                .iter()
                .filter(|p| p.is_colonist() && p.is_alive())
                .take(2)
                .count()
                < 2
        {
            return;
        }
        let (cx, cy) = (self.map.width() / 2, self.map.height() / 2);
        // Recherche bornée, une seule fois par front. Départage par distance, x, y.
        let mut sites = Vec::new();
        for x in cx.saturating_sub(26).max(1)..(cx + 27).min(self.map.width().saturating_sub(1)) {
            for y in
                cy.saturating_sub(26).max(1)..(cy + 27).min(self.map.height().saturating_sub(1))
            {
                let d = crate::map::chebyshev((x, y), (cx, cy));
                if d >= 8
                    && self.map.feature(x, y) == Feature::None
                    && self.map.passable(x, y)
                    && self.map.fire_at(x, y) == 0
                    && [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)]
                        .into_iter()
                        .any(|(a, b)| {
                            matches!(self.map.feature(a, b), Feature::Rock | Feature::OreRock)
                        })
                {
                    sites.push((d, x, y));
                }
            }
        }
        sites.sort_unstable();
        for (_, x, y) in sites.into_iter().take(4) {
            if self
                .pawns
                .iter()
                .filter(|p| {
                    p.is_colonist()
                        && p.is_alive()
                        && !p.is_downed()
                        && self.colonist_path(p.tile(), (x, y)).is_some()
                })
                .take(2)
                .count()
                < 2
            {
                continue;
            }
            self.tail.beacon = Some(Beacon {
                at: (x, y),
                until: self.tick + u64::from(duration / 2),
                phase: 0,
                first: u32::MAX,
                second: u32::MAX,
            });
            self.signal(format!(
                "Le volet de la vieille balise bat dans le vent ({x}, {y})."
            ));
            return;
        }
    }
    fn signal(&mut self, text: String) {
        self.tail.history.note(self.next_event_seq, text);
        self.push_event(EventKind::Beacon, 0);
    }
    fn keeper(&self, i: usize, b: Beacon) -> bool {
        let p = &self.pawns[i];
        p.is_colonist()
            && p.is_alive()
            && !p.is_downed()
            && p.id != b.first
            && p.carrying.is_none()
            && self.displayed_job(p) != 33
            && matches!(
                p.job,
                Job::Idle
                    | Job::Move { manual: false }
                    | Job::Work { .. }
                    | Job::Farm { .. }
                    | Job::Research { .. }
                    | Job::Build { .. }
                    | Job::Sleep { .. }
            )
    }
    pub fn beacon_route(&self, pawn: u32) -> Vec<u32> {
        let Some(b) = self.tail.beacon.filter(|b| matches!(b.phase, 0 | 2)) else {
            return vec![];
        };
        let Some(i) = self.pawns.iter().position(|p| p.id == pawn) else {
            return vec![];
        };
        if !self.keeper(i, b) {
            return vec![];
        }
        let from = self.pawns[i].tile();
        let Some(path) = self.colonist_path(from, b.at) else {
            return vec![];
        };
        let mut points = vec![from.0, from.1];
        for (x, y) in path {
            points.extend([u32::from(x), u32::from(y)])
        }
        points
    }

    pub fn beacon(&self, routes: bool) -> Vec<u32> {
        let Some(b) = self.tail.beacon else {
            return vec![];
        };
        let mut row = vec![
            b.phase.into(),
            b.at.0,
            b.at.1,
            b.until.saturating_sub(self.tick) as u32,
            b.first,
            b.second,
        ];
        if routes && matches!(b.phase, 0 | 2) {
            for (i, p) in self.pawns.iter().enumerate() {
                if self.keeper(i, b) {
                    let ticks = self
                        .colonist_path(p.tile(), b.at)
                        .and_then(|path| self.walk_ticks(&mut p.clone(), &path))
                        .unwrap_or(u32::MAX);
                    row.extend([p.id, p.job.code() as u32, ticks]);
                }
            }
        }
        row
    }
    pub(super) fn order_beacon(&mut self, phase: u8, pawn: u32, job: u8, stop: bool) {
        let Some(mut b) = self.tail.beacon else {
            return;
        };
        if phase != b.phase || phase > 3 || self.tick >= b.until {
            return;
        }
        if stop {
            self.end_beacon(if phase == 0 { 7 } else { 5 });
            return;
        }
        if !matches!(phase, 0 | 2) {
            return;
        }
        let Some(i) = self
            .pawns
            .iter()
            .position(|p| p.id == pawn && p.job.code() == i32::from(job))
        else {
            return;
        };
        if !self.keeper(i, b) {
            return;
        }
        let Some(route) = self.colonist_path(self.pawns[i].tile(), b.at) else {
            return;
        };
        if self
            .walk_ticks(&mut self.pawns[i].clone(), &route)
            .is_none_or(|t| self.tick + u64::from(t) >= b.until)
        {
            return;
        }
        self.abandon_job(i);
        self.pawns[i].job = Job::Beacon;
        self.pawns[i].set_path(route);
        if phase == 0 {
            b.first = pawn
        } else {
            b.second = pawn
        }
        b.phase += 1;
        self.tail.beacon = Some(b);
        let what = if phase == 0 {
            "monte au col"
        } else {
            "emporte la mèche"
        };
        self.signal(format!("{} {what}.", self.pawns[i].name));
    }
    fn end_beacon(&mut self, phase: u8) {
        self.tail.beacon.as_mut().unwrap().phase = phase;
        for i in 0..self.pawns.len() {
            if matches!(self.pawns[i].job, Job::Beacon) {
                self.abandon_job(i)
            }
        }
        if phase != 4 {
            self.signal(
                match phase {
                    5 => "La montée s’arrête. La lampe reste froide.",
                    6 => "Le vent a fermé le passage avant l’allumage.",
                    _ => "On laisse la lanterne au vent.",
                }
                .into(),
            )
        }
    }
    pub(super) fn check_beacon(&mut self) {
        let Some(b) = self.tail.beacon else { return };
        if b.phase >= 4 {
            return;
        }
        if self.tick >= b.until || self.weather != Weather::Storm {
            self.end_beacon(6);
            return;
        }
        if self.map.fire_at(b.at.0, b.at.1) != 0 || !self.map.passable(b.at.0, b.at.1) {
            self.end_beacon(5);
            return;
        }
        if b.phase == 0 {
            return;
        }
        let find = |id| {
            self.pawns.iter().position(|p| {
                p.id == id
                    && p.is_alive()
                    && !p.is_downed()
                    && matches!(p.job, Job::Beacon)
                    && (p.is_moving() || p.tile() == b.at)
            })
        };
        let Some(i) = find(b.first) else {
            self.end_beacon(5);
            return;
        };
        if b.phase == 1 && !self.pawns[i].is_moving() {
            self.tail.beacon.as_mut().unwrap().phase = 2;
            self.signal(format!(
                "{} tient le volet à deux mains.",
                self.pawns[i].name
            ));
        } else if b.phase == 3 {
            let Some(j) = find(b.second) else {
                self.end_beacon(5);
                return;
            };
            if !self.pawns[j].is_moving() {
                self.pawns[i].remember(b.second, 8, self.tick);
                self.pawns[j].remember(b.first, 8, self.tick);
                self.signal(format!("{} a tenu le volet. {} a rallumé la balise. Depuis le camp, on voit le col. (+8 d’avis mutuel)",self.pawns[i].name,self.pawns[j].name));
                self.end_beacon(4);
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Command, Faction, testmap::map_from};

    fn scene() -> Sim {
        let mut map = map_from(&["...................."; 20]);
        map.set_feature(8, 1, Feature::Rock);
        let mut s = Sim::from_map(5, map);
        s.pawns.clear();
        s.spawn_pawn(8, 10, Faction::Colony);
        s.spawn_pawn(10, 11, Faction::Colony);
        s.tick = 15001;
        s.force_weather(Weather::Storm, 20000);
        s.offer_beacon(4800);
        assert_eq!(s.beacon(true).len(), 12);
        s
    }
    fn order(s: &Sim, i: usize, stop: bool) -> Command {
        Command::Beacon {
            phase: s.beacon(false)[0] as u8,
            pawn: s.pawns[i].id,
            job: s.pawns[i].job.code() as u8,
            stop,
        }
    }
    #[test]
    fn first_order_wins_then_two_distinct_keepers() {
        let mut s = scene();
        let other = order(&s, 1, false);
        s.step(&[order(&s, 0, false), other]);
        assert_eq!(s.beacon(false)[4], s.pawns[0].id);
        for _ in 0..400 {
            if s.beacon(false)[0] == 2 {
                break;
            }
            s.step(&[]);
        }
        assert_eq!(s.beacon(false)[0], 2);
        s.step(&[order(&s, 0, false)]);
        assert_eq!(s.beacon(false)[0], 2);
        s.step(&[order(&s, 1, false)]);
        let mut restored = Sim::restore(&s.snapshot()).unwrap();
        for _ in 0..500 {
            s.step(&[]);
            restored.step(&[]);
            if s.beacon(false)[0] == 4 {
                break;
            }
        }
        assert_eq!(s.beacon(false)[0], 4);
        assert_eq!(s.state_hash(), restored.state_hash());
        for i in 0..2 {
            assert_eq!(s.pawns[i].opinion_of(s.pawns[1 - i].id), 8);
            assert!(!matches!(s.pawns[i].job, Job::Beacon));
        }
    }
    #[test]
    fn silence_refusal_recall_move_and_timeout_release_jobs() {
        for (mode, phase) in [6, 7, 5, 5, 6].into_iter().enumerate() {
            let mut s = scene();
            if mode >= 2 {
                s.step(&[order(&s, 0, false)])
            }
            match mode {
                1 | 2 => s.step(&[order(&s, 0, true)]),
                3 => s.step(&[Command::MoveTo {
                    pawn: s.pawns[0].id,
                    x: 4,
                    y: 4,
                }]),
                _ => {
                    s.tail.beacon.as_mut().unwrap().until = s.tick;
                    s.step(&[])
                }
            }
            assert_eq!(s.beacon(false)[0], phase);
            assert!(s.pawns.iter().all(|p| !matches!(p.job, Job::Beacon)));
            assert_eq!(s.pawns[0].opinion_of(s.pawns[1].id), 0);
        }
    }
    #[test]
    fn beacon_preserves_world_receipt_at_end_of_snapshot() {
        let mut s = scene();
        let receipt = [1, 2, 3, 4, 5, 6, 7, 8, 2, 6, 11, 0, 12, 0];
        s.tail.receipt = Some(receipt);
        let bytes = s.snapshot();
        assert!(bytes.ends_with(&receipt));
        let copy = Sim::restore(&bytes).unwrap();
        assert_eq!(copy.tail.receipt, Some(receipt));
        assert_eq!(copy.beacon(true), s.beacon(true));
    }

    #[test]
    fn old_meal_snapshot_roundtrips() {
        let bytes = include_bytes!("../tests/fixtures/meal-4.bin");
        let s = Sim::restore(bytes).unwrap();
        assert!(s.beacon(false).is_empty());
        assert_eq!(s.snapshot(), bytes);
    }
}
