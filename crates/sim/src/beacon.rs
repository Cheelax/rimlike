//! La lanterne du col. Une seule occasion au premier front pluvieux ou orageux près des rochers.
mod crossing;
use crate::{EventKind, Job, Sim, map::Feature, weather::Weather};
pub(super) use crossing::Crossing;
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
        let rain = self.weather == Weather::Rain;
        let window = if rain { duration } else { duration / 2 };
        if let Some(b) = self.tail.beacon.as_mut() {
            // Seule la pluie se termine exactement au prochain tirage.
            if b.until == self.tick && b.phase < 4 && !rain {
                b.until = self.tick + u64::from(window);
                self.signal(
                    "Le tonnerre arrive. Le passage reste ouvert jusqu’au gros de l’orage.".into(),
                );
            }
            return;
        }
        if self.tick < u64::from(self.ticks_per_day() / 4)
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
                until: self.tick + u64::from(window),
                phase: 0,
                first: u32::MAX,
                second: u32::MAX,
            });
            let sky = if rain {
                "La pluie fouette la pierre. L’orage est possible, sans certitude."
            } else {
                "Le tonnerre gronde."
            };
            self.signal(format!(
                "{sky} Le volet de la vieille balise bat dans le vent ({x}, {y})."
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
            && (b.phase == 4 || p.id != b.first)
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
                    | Job::Outside { .. }
                    | Job::Sleep { .. }
            )
    }
    pub fn beacon_route(&self, pawn: u32) -> Vec<u32> {
        if let Some(c) = &self.tail.crossing {
            return c
                .route
                .iter()
                .flat_map(|&(x, y)| [x.into(), y.into()])
                .collect();
        }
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

    // Projection à conditions constantes. Aucune avance du RNG ni de la carte.
    fn beacon_needs_steps(&self, ticks: u32) -> u32 {
        let k = u64::from(self.day_scale());
        ((self.tick + u64::from(ticks)).div_ceil(k) - self.tick.div_ceil(k)) as u32
    }

    fn beacon_risks(&self, p: &crate::Pawn, ticks: u32) -> u32 {
        let mut future = p.clone();
        let steps = self.beacon_needs_steps(ticks);
        future.hunger = future
            .hunger
            .saturating_sub(steps.saturating_mul(Self::hunger_loss(p, false)));
        future.rest = future
            .rest
            .saturating_sub(steps.saturating_mul(crate::pawn::REST_DECAY));
        u32::from(future.is_starving())
            | (u32::from(
                future.mood() < crate::pawn::MOOD_BREAK || p.mood() < crate::pawn::MOOD_BREAK,
            ) << 1)
            | (u32::from(future.is_tired()) << 2)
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
        if self.tail.crossing.is_some() {
            self.crossing_row(&mut row, routes);
        }
        if routes && matches!(b.phase, 0 | 2) {
            for (i, p) in self.pawns.iter().enumerate() {
                if self.keeper(i, b) {
                    let path = self.colonist_path(p.tile(), b.at);
                    let fire = path.as_ref().is_some_and(|path| {
                        path.iter()
                            .any(|&(x, y)| self.map.fire_at(x.into(), y.into()) != 0)
                    });
                    let ticks = path
                        .and_then(|path| self.walk_ticks(&mut p.clone(), &path))
                        .unwrap_or(u32::MAX);
                    let left = row[3];
                    let risks = self.beacon_risks(p, ticks.min(left)) | (u32::from(fire) << 3);
                    let waiting = if b.phase == 0 {
                        self.beacon_risks(p, left) & !risks
                    } else {
                        self.pawns
                            .iter()
                            .find(|q| q.id == b.first)
                            .map_or(0, |q| self.beacon_risks(q, ticks.min(left)))
                    };
                    row.extend([
                        p.id,
                        p.job.code() as u32,
                        ticks,
                        p.hunger / 10_000,
                        risks,
                        waiting,
                    ]);
                }
            }
        }
        row
    }
    pub(super) fn order_beacon(&mut self, phase: u8, pawn: u32, job: u8, stop: bool) {
        let Some(mut b) = self.tail.beacon else {
            return;
        };
        if matches!(phase, 8..=10) {
            self.order_crossing(phase, pawn, job, stop);
            return;
        }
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
                    6 => "La fenêtre de veille est passée. La lampe reste froide.",
                    _ => "On laisse la lanterne au vent.",
                }
                .into(),
            )
        }
    }
    pub(super) fn check_beacon(&mut self) {
        let Some(b) = self.tail.beacon else { return };
        if b.phase >= 4 {
            self.check_crossing(b);
            return;
        }
        if self.tick >= b.until || !matches!(self.weather, Weather::Rain | Weather::Storm) {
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
                let when = if self.weather == Weather::Rain {
                    "sous la pluie, sans tonnerre"
                } else {
                    "pendant l’orage"
                };
                self.signal(format!("{} a tenu le volet. {} a rallumé la balise {when}. Depuis le camp, on voit le col. (+8 d’avis mutuel)",self.pawns[i].name,self.pawns[j].name));
                self.end_beacon(4);
                self.start_crossing(b);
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
        assert_eq!(s.beacon(true).len(), 18);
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
    fn rain_does_not_consume_randomness_or_guarantee_thunder() {
        let mut s = Sim::new(4, 128, 128);
        for _ in 0..7600 {
            s.step(&[]);
            assert_ne!(s.weather(), Weather::Storm);
        }
        let row = s.beacon(true);
        assert_eq!(&row[..4], &[0, 57, 72, 3654]);
        assert_eq!(&row[12..18], &[2, 0, 398, 27, 0, 1]);
        let mut without = Sim::restore(&s.snapshot()).unwrap();
        without.tail.beacon = None;
        for _ in 7600..11255 {
            s.step(&[]);
            without.step(&[]);
            assert_eq!(s.rng, without.rng);
            assert_eq!(s.weather(), without.weather());
            assert_eq!(s.weather_until, without.weather_until);
            if s.tick() < 11255 {
                assert_ne!(s.weather(), Weather::Storm)
            }
        }
        assert_eq!(s.weather(), Weather::Clear);
        assert_eq!(s.beacon(false)[0], 6);
    }

    #[test]
    fn both_branches_get_natural_thunder_after_the_relay() {
        let mut s = Sim::new(753, 128, 128);
        for _ in 0..9200 {
            s.step(&[]);
            assert_ne!(s.weather(), Weather::Storm);
        }
        let mut lit = Sim::restore(&s.snapshot()).unwrap();
        for tick in 9200..16744 {
            s.step(&[]);
            match tick {
                9200 => lit.step(&[order(&lit, 2, false)]),
                9278 => lit.step(&[order(&lit, 0, false)]),
                _ => lit.step(&[]),
            }
            if tick == 9630 {
                assert_eq!(lit.beacon(false)[0], 4)
            }
            if tick < 16743 {
                assert_eq!(lit.weather(), Weather::Rain);
                assert_eq!(s.weather(), Weather::Rain);
            }
        }
        assert_eq!(lit.weather(), Weather::Storm);
        assert_eq!(s.weather(), Weather::Storm);
        assert_eq!(s.beacon(false)[0], 0);
        assert!(s.beacon(false)[3] > 0);
    }

    #[test]
    fn risks_use_the_trip_duration_and_the_first_keeper_wait() {
        let mut s = scene();
        let hunger = crate::pawn::STARVING + Sim::hunger_loss(&s.pawns[0], false) * 2;
        s.pawns[0].hunger = hunger;
        s.pawns[0].rest = 0;
        assert_eq!(s.beacon_risks(&s.pawns[0], 2) & 1, 0);
        assert_eq!(s.beacon_risks(&s.pawns[0], 3) & 7, 7);
        let b = s.tail.beacon.as_mut().unwrap();
        b.phase = 2;
        b.first = s.pawns[0].id;
        assert_eq!(s.beacon(true)[11] & 7, 7);
        assert_eq!(s.pawns[0].hunger, hunger);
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

    fn lit() -> Sim {
        let mut s = scene();
        for phase in [0, 2] {
            s.step(&[order(&s, phase / 2, false)]);
            for _ in 0..500 {
                if s.beacon(false)[0] == phase as u32 + 2 {
                    break;
                }
                s.step(&[])
            }
        }
        assert_eq!(s.beacon(false)[0], 4);
        s.force_weather(Weather::Clear, 12000);
        for _ in 0..600 {
            s.step(&[])
        }
        assert_eq!(s.beacon(false)[6], 1);
        s
    }
    fn answer(s: &Sim, phase: u8) -> Command {
        let row = s.beacon(true);
        Command::Beacon {
            phase,
            pawn: row[12],
            job: row[13] as u8,
            stop: false,
        }
    }
    #[test]
    fn crossing_first_choice_replay_and_echo() {
        for phase in [8, 9] {
            let mut s = lit();
            s.tail.receipt = Some([1; 14]);
            s.step(&[answer(&s, phase), answer(&s, 17 - phase)]);
            assert_eq!(s.beacon(false)[6], u32::from(phase) - 6);
            let bytes = s.snapshot();
            assert!(bytes.ends_with(&[1; 14]));
            let mut copy = Sim::restore(&bytes).unwrap();
            for _ in 0..2500 {
                s.step(&[]);
                copy.step(&[])
            }
            assert_eq!(s.state_hash(), copy.state_hash());
            assert_eq!(s.beacon(false)[6], u32::from(phase) - 2);
            let notes = s.story_notes();
            for p in &s.pawns[..2] {
                assert!(notes.contains(&format!("p{}", p.id)))
            }
            assert!(notes.join(" ").contains("la lampe dans l’orage"));
            assert_eq!(notes.join(" ").contains("−8 points"), phase == 8);
        }
    }
    #[test]
    fn no_retroactive_visit_or_phantom_witnesses() {
        let mut s = lit();
        s.tail.crossing = None;
        let old = s.snapshot();
        let mut s = Sim::restore(&old).unwrap();
        assert_eq!(old, s.snapshot());
        for _ in 0..5000 {
            s.step(&[])
        }
        assert_eq!(s.beacon(false).len(), 6);
        for refuse in [false, true] {
            let mut s = lit();
            if refuse {
                s.step(&[
                    order(&s, 0, true),
                    Command::Beacon {
                        phase: 8,
                        pawn: 0,
                        job: 0,
                        stop: true,
                    },
                ]);
            }
            s.pawns.remove(0);
            for _ in 0..5500 {
                s.step(&[])
            }
            assert_eq!(s.beacon(false)[6], if refuse { 8 } else { 9 });
            assert!(s.story_notes().join(" ").contains("se souvient du jour"));
        }
    }

    fn interrupted() -> Sim {
        let bytes = include_bytes!("../tests/fixtures/lise-v26.bin");
        let mut s = Sim::restore(bytes).unwrap();
        assert_eq!(s.snapshot(), bytes);
        let v = s.beacon(true);
        assert_eq!(v[26], 3);
        s.step(&[Command::Beacon {
            phase: 9,
            pawn: 1,
            job: 10,
            stop: false,
        }]);
        let mut s = Sim::restore(&s.snapshot()).unwrap();
        for _ in 1..561 {
            s.step(&[]);
        }
        let v = s.beacon(true);
        assert_eq!((v[6], v[9], v[12], v[15], v[18]), (11, 1238, 1, 3, 299));
        s
    }
    fn relay(stop: bool) -> Command {
        Command::Beacon {
            phase: 10,
            pawn: 3,
            job: 9,
            stop,
        }
    }
    #[test]
    fn one_relay_charges_once_and_remembers_both_actions() {
        let mut s = interrupted();
        s.tail.receipt = Some([7; 14]);
        let bytes = s.snapshot();
        assert!(bytes.ends_with(&[7; 14]));
        let mut copy = Sim::restore(&bytes).unwrap();
        for sim in [&mut s, &mut copy] {
            sim.step(&[
                Command::Beacon {
                    phase: 8,
                    pawn: 3,
                    job: 9,
                    stop: true,
                },
                Command::Beacon {
                    phase: 10,
                    pawn: 3,
                    job: 0,
                    stop: false,
                },
                relay(false),
                relay(true),
            ]);
            assert_eq!(sim.beacon(false)[6], 2);
            for _ in 1..298 {
                sim.step(&[])
            }
            let before = sim.pawns[2].rest;
            sim.step(&[]);
            assert_eq!(sim.beacon(false)[6], 4);
            assert_eq!(before - sim.pawns[2].rest, 80000 + crate::pawn::REST_DECAY);
            for _ in 0..2500 {
                sim.step(&[])
            }
            assert_eq!(sim.beacon(false)[6], 6);
            let notes = sim.story_notes();
            assert_eq!(notes.iter().filter(|n| n.contains("−8 points")).count(), 1);
            assert!(notes.iter().any(|n| n.contains("Jules")
                && n.contains("crise de nerfs")
                && n.contains("Julia a signalé")));
        }
        assert_eq!(s.state_hash(), copy.state_hash());
    }
    #[test]
    fn relay_respects_refusal_deadline_and_emergencies() {
        for expected in [8, 9, 10] {
            let mut s = interrupted();
            match expected {
                8 => s.step(&[relay(true), relay(false)]),
                9 => {
                    s.tick += 1237;
                    assert_eq!(s.beacon(true)[18], u32::MAX);
                    s.step(&[relay(false)]);
                    s.step(&[relay(false)]);
                }
                _ => {
                    s.step(&[relay(false)]);
                    s.pawns[2].gone = true;
                    s.step(&[]);
                }
            }
            for _ in 0..2000 {
                s.step(&[])
            }
            assert_eq!(s.beacon(false)[6], expected);
            assert!(!s.story_notes().join(" ").contains("−8 points"));
        }
    }

    #[test]
    fn relay_checks_the_remaining_trail_and_the_other_keeper() {
        let mut s = interrupted();
        let route = s.beacon_route(0);
        let (x, y) = (route[2], route[3]);
        let old = s.map.feature(x, y);
        s.map.set_feature(x, y, Feature::Rock);
        assert_eq!(s.beacon(true)[18], u32::MAX);
        s.apply(&relay(false));
        assert_eq!(s.beacon(false)[6], 11);
        s.map.set_feature(x, y, old);
        s.pawns[0].job = Job::Idle;
        s.apply(&Command::Beacon {
            phase: 10,
            pawn: 1,
            job: 0,
            stop: false,
        });
        assert_eq!(s.beacon(false)[6], 11);
        s.pawns[2].rest = 80_000;
        assert_ne!(s.beacon(true)[22] & 16, 0);
        s.step(&[relay(false)]);
        for _ in 0..400 {
            s.step(&[])
        }
        assert_eq!(s.beacon(false)[6], 10);
        assert!(!s.story_notes().join(" ").contains("−8 points"));
    }

    #[test]
    fn lost_guide_and_extinguished_lamp_cannot_complete_the_crossing() {
        let mut s = scene();
        s.step(&[order(&s, 0, true)]);
        for _ in 0..1000 {
            s.step(&[])
        }
        assert!(s.tail.crossing.is_none());
        let mut s = lit();
        let id = s.beacon(true)[12];
        s.step(&[answer(&s, 9)]);
        s.pawns.iter_mut().find(|p| p.id == id).unwrap().gone = true;
        s.check_beacon();
        assert_eq!(s.beacon(false)[6], 11);
        s.tick += 3600;
        s.check_beacon();
        assert_eq!(s.beacon(false)[6], 9);
        for p in &mut s.pawns {
            p.hp = 0
        }
        s.tick += 1800;
        s.check_beacon();
        assert!(
            s.story_notes()
                .join(" ")
                .contains("Le carnet garde la trace")
        );
        assert!(!s.story_notes().contains(&format!("p{id}")));
    }

    #[test]
    fn crossing_rejects_exhaustion_and_stops_at_new_obstacle() {
        let mut s = lit();
        let id = s.beacon(true)[12];
        let i = s.pawns.iter().position(|p| p.id == id).unwrap();
        s.pawns[i].rest = 1;
        s.apply(&answer(&s, 8));
        assert_eq!(s.beacon(false)[6], 1);
        s.pawns[i].rest = 900_000;
        s.step(&[answer(&s, 8)]);
        for _ in 0..500 {
            if s.beacon(false)[6] == 4 {
                break;
            }
            s.step(&[])
        }
        assert_eq!(s.beacon(false)[6], 4);
        let path = s.beacon_route(0);
        s.map.set_feature(path[2], path[3], Feature::Rock);
        for _ in 0..18 {
            s.step(&[])
        }
        assert_eq!(s.beacon(false)[6], 10);
    }
}
