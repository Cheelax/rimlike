//! La pause bloque deux emplois. Les besoins et les déplacements restent ordinaires.
use super::{Stories, paving::Point};
use crate::{
    Biome, EventKind, Job, Sim,
    climate::HOT_MOOD_TEMP,
    map::chebyshev,
    path::{Tile, Walker, find_path_bounded},
};
use serde::{Deserialize, Serialize};
pub(super) const SHADE: u8 = 33;
pub(super) const TITLE: &str = "Une place à l’ombre";
const PAUSE: u32 = 360;
const RELIEF: i32 = 60;

fn engaged(job: &Job) -> bool {
    matches!(job, Job::Shade | Job::ShadeWait { .. })
}

fn seconds(ticks: u32) -> String {
    let tenths = ticks.div_ceil(6);
    format!("{},{}", tenths / 10, tenths % 10)
}

fn degrees(t: i32) -> String {
    format!("{},{} °C", t / 10, t % 10)
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Pair {
    ids: [u32; 2],
    names: [String; 2],
    pub(super) seats: [Point; 2],
    start: Option<u64>,
    together: u32,
}
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Shade {
    pub(super) active: Option<Pair>,
    memory: Option<(Pair, i32)>,
}
impl Shade {
    pub(crate) fn valid(&self, book: Option<&Stories>) -> bool {
        let scene = book
            .and_then(|b| b.scene.as_ref())
            .filter(|s| s.page == SHADE);
        match (&self.active, scene) {
            (None, None) => true,
            (Some(p), Some(s)) => {
                p.ids[0] != p.ids[1]
                    && p.together <= PAUSE
                    && chebyshev(p.seats[0], p.seats[1]) == 1
                    && s.site == p.seats[0]
                    && s.choice == p.start.map(|_| 0)
                    && (p.start.is_some() || p.together == 0)
            }
            _ => false,
        }
    }
    pub(crate) fn empty(&self) -> bool {
        self.active.is_none() && self.memory.is_none()
    }
}
impl Sim {
    fn shade_safe(&self) -> bool {
        self.biome() == Biome::Desert
            && self.outdoor_temperature() > HOT_MOOD_TEMP
            && self.map.indoor_count() > 0
            && self.raid_status()[..3] == [0, 0, 0]
            && self.map.fire_count() == 0
            && !self.pawns.iter().any(|p| {
                p.is_colonist()
                    && p.is_alive()
                    && (p.is_downed() || p.is_bleeding() || p.is_starving())
            })
    }
    fn seat(&self, (x, y): Point) -> bool {
        self.map.in_bounds(x as i32, y as i32)
            && self.map.is_indoor(x, y)
            && self.map.room_campfires(self.map.room(x, y)) == 0
            && self.map.passable_for(x, y, Walker::COLONIST)
    }
    fn free_for_shade(&self, i: usize, walking: bool) -> bool {
        let p = &self.pawns[i];
        p.is_colonist()
            && p.is_alive()
            && !p.sick
            && p.injuries.is_empty()
            && !p.is_hungry()
            && !p.is_tired()
            && p.carrying.is_none()
            && self.displayed_job(p) != 33
            && if walking {
                engaged(&p.job)
            } else {
                matches!(
                    p.job,
                    Job::Idle
                        | Job::Chat { .. }
                        | Job::Move { manual: false }
                        | Job::Work { .. }
                        | Job::Farm { .. }
                        | Job::Research { .. }
                        | Job::Haul { .. }
                )
            }
    }
    fn shade_paths(&self, p: &Pair, idx: [usize; 2]) -> Option<[Vec<Tile>; 2]> {
        let route = |j: usize| {
            let pawn = &self.pawns[idx[j]];
            if p.start.is_some() {
                return Some(pawn.path.iter().rev().copied().collect());
            }
            let path =
                find_path_bounded(&self.map, pawn.tile(), p.seats[j], Walker::COLONIST, 512)?;
            (path.len() <= 40).then_some(path)
        };
        Some([route(0)?, route(1)?])
    }
    pub(super) fn shade_candidate(&self) -> Option<Pair> {
        if !self.shade_safe() {
            return None;
        }
        let mut people = (0..self.pawns.len()).filter(|&i| self.free_for_shade(i, false));
        let idx = [people.next()?, people.next()?];
        let from = self.pawns[idx[0]].tile();
        let (x, y) = from;
        let mut seats = Vec::new();
        for a in x.saturating_sub(14)..=(x + 14).min(self.map.width() - 1) {
            for b in y.saturating_sub(14)..=(y + 14).min(self.map.height() - 1) {
                if self.seat((a, b)) {
                    for other in [(a + 1, b), (a, b + 1)] {
                        if self.seat(other) {
                            seats.push([(a, b), other]);
                        }
                    }
                }
            }
        }
        seats.sort_unstable_by_key(|s| (chebyshev(from, s[0]), *s));
        for seats in seats.into_iter().take(6) {
            let pair = Pair {
                ids: idx.map(|i| self.pawns[i].id),
                names: idx.map(|i| self.pawns[i].name.clone()),
                seats,
                start: None,
                together: 0,
            };
            if self.shade_paths(&pair, idx).is_some() {
                return Some(pair);
            }
        }
        None
    }
    fn shade_pair(&self, p: &Pair) -> Result<[usize; 2], &'static str> {
        if !p.seats.iter().all(|&s| self.seat(s)) {
            return Err("abri perdu ou foyer allumé");
        }
        if !self.shade_safe() {
            return Err(if self.outdoor_temperature() <= HOT_MOOD_TEMP {
                "chaleur passée"
            } else {
                "alerte au camp"
            });
        }
        let find = |id| {
            self.pawns
                .iter()
                .position(|q| q.id == id)
                .filter(|&i| self.free_for_shade(i, p.start.is_some()))
                .ok_or("besoin ou autre tâche prioritaire")
        };
        Ok([find(p.ids[0])?, find(p.ids[1])?])
    }
    pub(super) fn shade_intro(&self) -> String {
        let p = self.tail.shade.active.as_ref().unwrap();
        let [a, b] = &p.names;
        let (x, y) = p.seats[0];
        format!(
            "{a} et {b} · {} dehors. Pièce ({x}, {y}) plus chaude · {}.",
            degrees(self.outdoor_temperature()),
            degrees(self.tile_temperature(x, y))
        )
    }
    fn finish_shade(&mut self, reason: &str, success: bool) {
        let p = self.tail.shade.active.take().unwrap();
        let mut book = self.tail.stories.take().unwrap();
        book.scene = None;
        self.rest_story(&mut book);
        self.tail.stories = Some(book);
        let mut line = format!("{} et {} · {reason}", p.names[0], p.names[1]);
        if let Some(t) = p.start {
            line += &format!(
                " · {} ticks chacun dont {} ensemble",
                self.tick.saturating_sub(t),
                p.together
            );
        }
        for (j, id) in p.ids.iter().enumerate() {
            if let Some(i) = self
                .pawns
                .iter()
                .position(|q| q.id == *id && engaged(&q.job))
            {
                if success {
                    let q = &mut self.pawns[i];
                    let old = q.rest;
                    q.rest = (old + 60000).min(crate::pawn::NEED_MAX);
                    let other = p.ids[1 - j];
                    let before = q.opinion_of(other);
                    q.remember(other, 6, self.tick);
                    line += &format!(
                        " · {} repos +{} ‰, avis {before} → {}",
                        q.name,
                        (q.rest - old) / 1000,
                        q.opinion_of(other)
                    );
                }
                self.abandon_job(i);
            }
        }
        if success {
            self.tail.shade.memory = Some((p, self.outdoor_temperature()));
        } else {
            line += " · aucun bonus";
        }
        self.tail.history.note(self.next_event_seq, line);
        self.push_event(
            EventKind::StorySettled,
            u32::from(SHADE) + 256 * u32::from(success),
        );
    }
    fn shade_refused(&self, p: &Pair, idx: [usize; 2]) -> bool {
        (0..2).any(|j| self.pawns[idx[j]].opinion_of(p.ids[1 - j]) < 0)
    }
    // Projection à parcours et santé constants, sans avancer le monde.
    fn shade_warning(&self, p: &Pair, idx: [usize; 2], ticks: u32) -> Option<String> {
        if p.start.is_none() && self.shade_refused(p, idx) {
            return Some("Invitation refusée en l’état · avis négatif.".into());
        }
        let k = u64::from(self.day_scale());
        let steps =
            (self.tick.saturating_add(u64::from(ticks)).div_ceil(k) - self.tick.div_ceil(k)) as u32;
        for i in idx {
            let q = &self.pawns[i];
            let cause = if q
                .hunger
                .saturating_sub(steps.saturating_mul(Self::hunger_loss(q, false)))
                < crate::pawn::HUNGRY
            {
                "faim"
            } else if q
                .rest
                .saturating_sub(steps.saturating_mul(crate::pawn::REST_DECAY))
                < crate::pawn::TIRED
            {
                "fatigue"
            } else {
                continue;
            };
            return Some(format!(
                "Interruption probable · {cause} de {} avant la fin.",
                q.name
            ));
        }
        None
    }
    fn shade_times(&self, idx: [usize; 2], routes: &[Vec<Tile>; 2]) -> Option<[u32; 2]> {
        let time = |j: usize| self.walk_ticks(&mut self.pawns[idx[j]].clone(), &routes[j]);
        Some([time(0)?, time(1)?])
    }

    // Décaler seulement depuis une case plus fraîche que le siège.
    fn shade_delay(&self, p: &Pair, idx: [usize; 2], times: [u32; 2]) -> Option<(usize, u32)> {
        let j = usize::from(times[1] < times[0]);
        let delay = times[0].abs_diff(times[1]);
        let (x, y) = self.pawns[idx[j]].tile();
        let (a, b) = p.seats[j];
        (delay > 0 && times[j] > 0 && self.tile_temperature(x, y) < self.tile_temperature(a, b))
            .then_some((j, delay))
    }

    pub(super) fn choose_shade(&mut self, choice: u8) {
        if choice == 1 {
            self.finish_shade("les activités continuent", false);
            return;
        }
        let p = self.tail.shade.active.as_ref().unwrap();
        let idx = match self.shade_pair(p) {
            Ok(idx) => idx,
            Err(reason) => {
                self.finish_shade(reason, false);
                return;
            }
        };
        if self.shade_refused(p, idx) {
            self.finish_shade("invitation refusée", false);
            return;
        }
        let Some(routes) = self.shade_paths(p, idx) else {
            self.finish_shade("trajet impossible", false);
            return;
        };
        let mut departure = String::new();
        let mut jobs = [Job::Shade, Job::Shade];
        if choice == 2 {
            let Some((j, delay)) = self
                .shade_times(idx, &routes)
                .and_then(|times| self.shade_delay(p, idx, times))
            else {
                return;
            };
            jobs[j] = Job::ShadeWait {
                until: self.tick + u64::from(delay),
            };
            departure = format!(" {} attend {} s au départ.", p.names[j], seconds(delay));
        }
        for ((i, path), job) in idx.into_iter().zip(routes).zip(jobs) {
            self.abandon_job(i);
            self.pawns[i].job = job;
            self.pawns[i].set_path(path);
        }
        self.tail.shade.active.as_mut().unwrap().start = Some(self.tick);
        let b = self.tail.stories.as_mut().unwrap();
        b.scene.as_mut().unwrap().choice = Some(0);
        b.due = self.tick + 1800;
        self.tail.history.note(
            self.next_event_seq,
            self.shade_intro() + " En route pour six secondes de pause." + &departure,
        );
        self.push_event(EventKind::StoryChosen, 256 + u32::from(SHADE));
    }
    pub(super) fn tick_shade(&mut self) {
        let p = self.tail.shade.active.as_ref().unwrap();
        if self.tick >= self.tail.stories.as_ref().unwrap().due {
            self.finish_shade(
                if p.start.is_some() {
                    "trajet trop long"
                } else {
                    "sans réponse"
                },
                false,
            );
            return;
        }
        let idx = match self.shade_pair(p) {
            Ok(i) => i,
            Err(r) => {
                self.finish_shade(r, false);
                return;
            }
        };
        if p.start.is_none() {
            return;
        }
        if idx.iter().any(|&i| self.pawns[i].is_moving()) {
            return;
        }
        if idx.map(|i| self.pawns[i].tile()) != p.seats {
            self.finish_shade("trajet interrompu", false);
            return;
        }
        let p = self.tail.shade.active.as_mut().unwrap();
        if p.together == PAUSE {
            self.finish_shade("pause achevée", true);
        } else {
            p.together += 1;
        }
    }
    // Le repos réduit le ressenti individuel pendant les seuls ticks en commun.
    pub(crate) fn shade_comfort(&self, i: usize, outdoor: i32) -> i32 {
        let q = &self.pawns[i];
        let (x, y) = q.tile();
        let bonus = if q.job == Job::Shade
            && self
                .tail
                .shade
                .active
                .as_ref()
                .is_some_and(|p| p.together > 0 && p.ids.contains(&q.id))
        {
            -RELIEF
        } else {
            self.indoor_bonus(x, y)
        };
        outdoor + bonus + q.insulation_tenths()
    }

    pub(super) fn shade_page(&self, b: &Stories) -> Vec<String> {
        let Some(p) = &self.tail.shade.active else {
            return vec![];
        };
        let (x, y) = p.seats[0];
        let left = b.due.saturating_sub(self.tick).div_ceil(60);
        let mut row = vec![String::new(); 20];
        row[0] = b.serial.to_string();
        row[1] = TITLE.into();
        row[2] = self.shade_intro();
        row[3] = "Se retrouver".into();
        row[4] = "Continuer les activités".into();
        row[5] = b.due.saturating_sub(self.tick).to_string();
        row[7] = x.to_string();
        row[8] = y.to_string();
        row[9] = "Attente dans l’abri au chaud. Pendant 6 s à deux, ressenti extérieur −6 °C avant vêtements. À la fin seulement, jusqu’à +6 % de repos et +6 d’avis chacun.".into();
        row[18] = format!("{} et {} · repos et lien", p.names[0], p.names[1]);
        row[10] = "Aucune interruption ni prime.".into();
        row[13] = format!("Voir l’abri ({x}, {y})");
        row[14] = format!("Encore {left} s à ×1. Sans réponse, chacun continue.");
        if let Ok(idx) = self.shade_pair(p) {
            if let Some(paths) = self.shade_paths(p, idx) {
                let Some(times) = self.shade_times(idx, &paths) else {
                    row[11] = "Trajet interrompu".into();
                    return row;
                };
                let delays = idx.map(|i| match self.pawns[i].job {
                    Job::ShadeWait { until } => until.saturating_sub(self.tick).min(1800) as u32,
                    _ => 0,
                });
                let longest = (times[0] + delays[0]).max(times[1] + delays[1]);
                if p.start.is_none() && !self.shade_refused(p, idx) {
                    if let Some((j, delay)) = self.shade_delay(p, idx, times) {
                        row[15] = format!(
                            "Décaler le départ de {} · {} s dehors au lieu de patienter dans l’abri. Durée et bonus prévus inchangés.",
                            p.names[j],
                            seconds(delay)
                        );
                    }
                }
                for j in 0..2 {
                    let q = &self.pawns[idx[j]];
                    let (a, b) = q.tile();
                    let ticks = times[j];
                    let felt = self.outdoor_temperature() - RELIEF + q.insulation_tenths();
                    row[2] += &format!(
                        "\n{} · {} · trajet {} s, attente sur place {} s. Repos {} %, avis {}. Ressenti en pause ≈ {}{}.",
                        if j == 0 { "Bleu" } else { "Or" },
                        q.name,
                        seconds(ticks),
                        seconds(longest - ticks - delays[j]),
                        q.rest / 10000,
                        q.opinion_of(p.ids[1 - j]),
                        degrees(felt),
                        if felt > HOT_MOOD_TEMP {
                            " (encore chaud)"
                        } else {
                            ""
                        }
                    );
                    if delays[j] > 0 {
                        row[2] += &format!(" Départ dans {} s.", seconds(delays[j]));
                    }
                    row.extend([a.to_string(), b.to_string()]);
                    for (a, b) in &paths[j] {
                        row.extend([a.to_string(), b.to_string()]);
                    }
                    if j == 0 {
                        row[19] = ((row.len() - 20) / 2).to_string();
                    }
                }
                let remaining = longest + PAUSE - p.together;
                let cost = seconds(remaining);
                if let Some(warning) = self.shade_warning(p, idx, remaining) {
                    row[2] += &format!("\n{warning}");
                }
                if let Some(t) = p.start {
                    row[6] = format!(
                        "{} s engagées chacun · pause {}/6 s",
                        (self.tick.saturating_sub(t)) / 60,
                        p.together / 60
                    );
                    row[14] =
                        format!("≈ {cost} s restantes à ×1. Repos et lien seulement à la fin.");
                } else {
                    row[3] = format!("Se retrouver · ≈ {cost} s chacun");
                }
                return row;
            }
        }
        row[11] = "Trajet ou duo indisponible".into();
        row
    }
    pub(in crate::stories) fn shade_notes(&self, out: &mut Vec<String>) {
        if let Some((p, temp)) = &self.tail.shade.memory {
            let (x, y) = p.seats[0];
            out.extend([
                "shade".into(),
                format!(
                    "{} {} {x} {y} {temp} {} {}",
                    p.names[0], p.names[1], p.ids[0], p.ids[1]
                ),
            ]);
            for j in 0..2 {
                let (x, y) = p.seats[j];
                out.extend([
                    format!("p{}", p.ids[j]),
                    format!(
                        "Avec {}, j’ai pris six secondes à l’ombre en ({x}, {y}).",
                        p.names[1 - j]
                    ),
                ]);
            }
        }
    }
}

#[cfg(test)]
pub(super) fn observe(s: &Sim, b: &Stories, p: Option<&Pair>) {
    if std::env::var_os("SHADE_CALENDAR").is_none() {
        return;
    }
    let reason = if b.recent.contains(&SHADE) {
        "recent"
    } else if s.outdoor_temperature() <= HOT_MOOD_TEMP {
        "frais"
    } else if s.map.indoor_count() == 0 {
        "dehors"
    } else if !s.shade_safe() {
        "alerte"
    } else if (0..s.pawns.len())
        .filter(|&i| s.free_for_shade(i, false))
        .count()
        < 2
    {
        "occupes"
    } else if let Some(pair) = p {
        let idx = s.shade_pair(pair).unwrap();
        if s.shade_refused(pair, idx) {
            "refus"
        } else {
            "duo"
        }
    } else {
        "places"
    };
    println!("tirage {reason}");
    if matches!(reason, "alerte" | "occupes") {
        for q in s.pawns.iter().filter(|q| q.is_colonist() && q.is_alive()) {
            println!(
                "obstacle {} faim {} fatigue {} malade {} blessé {} affamé {} charge {}",
                q.job.code(),
                q.is_hungry(),
                q.is_tired(),
                q.sick,
                !q.injuries.is_empty(),
                q.is_starving(),
                q.carrying.is_some()
            );
        }
    }
}

#[cfg(test)]
#[path = "shade_audit.rs"]
mod audit;
#[cfg(test)]
mod tests {
    use super::audit;
    use super::*;
    use crate::{BuildKind, Command, Designation, Feature, Material, Zone, climate::Climate};
    const YES: Command = Command::ChooseStory {
        serial: 1,
        choice: 0,
    };
    const NO: Command = Command::ChooseStory {
        serial: 1,
        choice: 1,
    };

    fn prepared(k: u32) -> Sim {
        for seed in 1..200 {
            let mut s =
                Sim::new_scaled_with_climate(seed, 32, 32, Biome::Desert, Climate::new(380, 0), k);
            for x in 12..=23 {
                for y in 11..=20 {
                    s.map.set_terrain(x, y, crate::Terrain::Sand);
                    s.map.set_feature(
                        x,
                        y,
                        match (x, y) {
                            (19, 15) => Feature::DoorWood,
                            (19 | 22, 14..=16) | (19..=22, 14 | 16) => Feature::WallWood,
                            _ => Feature::None,
                        },
                    );
                }
            }
            s.map.refresh_indoor();
            s.step(&[Command::Designate {
                kind: Designation::Chop,
                x0: 0,
                y0: 0,
                x1: 31,
                y1: 31,
            }]);
            s.step(&[]);
            let mut b = Stories::default();
            s.open_story(&mut b);
            s.tail.stories = Some(b);
            if s.tail.shade.active.as_ref().is_some_and(|p| {
                s.pawns
                    .iter()
                    .filter(|q| p.ids.contains(&q.id))
                    .all(|q| p.ids.iter().all(|&id| q.opinion_of(id) >= 0))
            }) {
                return s;
            }
        }
        panic!("aucun tirage");
    }

    const LATER: Command = Command::ChooseStory {
        serial: 1,
        choice: 2,
    };
    fn old_offer(k: u32) -> Sim {
        let bytes: &[u8] = if k == 1 {
            include_bytes!("../../tests/fixtures/shade1.bin")
        } else {
            include_bytes!("../../tests/fixtures/shade30.bin")
        };
        let s = Sim::restore(bytes).unwrap();
        assert_eq!(s.snapshot(), bytes);
        s
    }

    #[test]
    fn staggered_departure_survives_reload_and_competing_orders() {
        for k in [1, 30] {
            let mut s = old_offer(k);
            let mut copy = old_offer(k);
            let mut declined = old_offer(k);
            declined.step(&[NO, LATER]);
            assert!(declined.tail.shade.empty());
            let offer = s.story();
            assert!(offer[15].contains("Décaler"), "{offer:?}");
            let pair = s.tail.shade.active.clone().unwrap();
            let idx = s.shade_pair(&pair).unwrap();
            let paths = s.shade_paths(&pair, idx).unwrap();
            let times = s.shade_times(idx, &paths).unwrap();
            let (j, delay) = s.shade_delay(&pair, idx, times).unwrap();
            let start = (s.pawns[idx[j]].x, s.pawns[idx[j]].y);
            s.step(&[
                Command::ChooseStory {
                    serial: 0,
                    choice: 2,
                },
                LATER,
                YES,
                NO,
            ]);
            copy.step(&[LATER]);
            for t in 1..=times[0].max(times[1]) + PAUSE {
                if t <= delay {
                    assert_eq!((s.pawns[idx[j]].x, s.pawns[idx[j]].y), start);
                    assert!(matches!(s.pawns[idx[j]].job, Job::ShadeWait { .. }));
                }
                if t == times[0].max(times[1]) {
                    assert!(idx.iter().all(|&i| !s.pawns[i].is_moving()));
                }
                if [1, delay, delay + 2, 300].contains(&t) {
                    copy = Sim::restore(&copy.snapshot()).unwrap();
                    assert_eq!(s.snapshot(), copy.snapshot());
                }
                assert!(s.tail.shade.memory.is_none());
                copy.step(&[]);
                s.step(&[NO]);
            }
            assert_eq!(s.snapshot(), copy.snapshot());
            let (memory, temp) = s.tail.shade.memory.as_ref().unwrap();
            assert_eq!(memory.ids, pair.ids);
            assert_eq!(memory.together, PAUSE);
            assert_eq!(*temp, s.outdoor_temperature());
            let notes = s.story_notes();
            let (x, y) = pair.seats[0];
            assert!(notes.contains(&format!(
                "{} {} {x} {y} {temp} {} {}",
                pair.names[0], pair.names[1], pair.ids[0], pair.ids[1]
            )));
            for j in 0..2 {
                assert!(
                    notes
                        .chunks_exact(2)
                        .any(|n| n[0] == format!("p{}", pair.ids[j])
                            && n[1].contains(&pair.names[1 - j]))
                );
            }
        }
    }

    #[test]
    fn waiting_never_overrides_refusal_needs_or_raid() {
        for cause in 0..4 {
            let mut s = old_offer(1);
            let p = s.tail.shade.active.clone().unwrap();
            let [a, _] = s.shade_pair(&p).unwrap();
            if cause == 0 {
                s.pawns[a].remember(p.ids[1], -100, s.tick);
                assert!(s.story()[15].is_empty());
                s.step(&[LATER]);
            } else {
                s.step(&[LATER]);
                let q = s
                    .pawns
                    .iter_mut()
                    .find(|q| matches!(q.job, Job::ShadeWait { .. }))
                    .unwrap();
                match cause {
                    1 => q.hunger = crate::pawn::HUNGRY - 1,
                    2 => q.rest = crate::pawn::TIRED - 1,
                    _ => s.step(&[Command::TriggerRaid]),
                }
                s.step(&[]);
            }
            assert!(s.tail.shade.empty());
            assert!(s.pawns.iter().all(|q| !engaged(&q.job)));
            assert!(!s.story_notes().iter().any(|n| n == "shade"));
        }
    }

    #[test]
    fn same_tick_and_reload() {
        for k in [1, 30] {
            let mut s = prepared(k);
            let bytes = s.snapshot();
            let mut no = Sim::restore(&bytes).unwrap();
            no.step(&[NO, YES]);
            assert!(no.tail.shade.empty());
            let mut same = Sim::restore(&bytes).unwrap();
            s.step(&[
                Command::ChooseStory {
                    serial: 0,
                    choice: 1,
                },
                YES,
                NO,
            ]);
            same.step(&[YES]);
            assert_eq!(s.snapshot(), same.snapshot());
            assert!(
                s.pawns.iter().any(|q| q.job == Job::Shade),
                "{:?} {:?}",
                s.story_notes(),
                s.story()
            );
            for t in 0..700 {
                if [5, 160, 590].contains(&t) {
                    same = Sim::restore(&same.snapshot()).unwrap();
                }
                s.step(&[]);
                same.step(&[]);
            }
            assert_eq!(s.snapshot(), same.snapshot());
            assert!(s.tail.shade.memory.is_some(), "{:?}", s.story_notes());
            assert!(s.pawns.iter().all(|q| q.job != Job::Shade));
        }
    }
    #[test]
    fn preview_shows_heat_before_the_order() {
        let mut s = prepared(1);
        let before = s.snapshot();
        let data = s.story();
        assert_eq!(before, s.snapshot());
        for text in ["plus chaude", "attente", "36,0 °C", "42,0 °C", "30,0 °C"] {
            assert!(data[2].contains(text), "{data:?}");
        }
        assert!(data[9].contains("À la fin seulement"));
        s.set_climate(Climate::new(450, 0));
        assert!(s.story()[2].contains("encore chaud"));
        let p = s.tail.shade.active.clone().unwrap();
        let [i, _] = s.shade_pair(&p).unwrap();
        s.pawns[i].hunger = crate::pawn::HUNGRY + 100;
        assert!(s.story()[2].contains("faim"));
        s.pawns[i].remember(p.ids[1], -100, s.tick);
        assert!(s.story()[2].contains("avis négatif"));
    }
    #[test]
    fn legacy_and_priority() {
        let bytes = include_bytes!("../../tests/fixtures/seuil-v50.bin");
        let old = Sim::restore(bytes).unwrap();
        assert_eq!(old.snapshot(), bytes);
        let mut s = prepared(1);
        s.tail.shade = Shade::default();
        let mut b = Stories {
            sequel: Some(1),
            ..Default::default()
        };
        s.open_story(&mut b);
        assert_eq!(b.scene.unwrap().page, 1);
        assert!(s.tail.shade.empty());
        s.set_climate(Climate::new(200, 0));
        assert!(s.shade_candidate().is_none());
    }
    #[test]
    fn only_a_full_pause_earns_rest_and_opinion() {
        for k in [1, 30] {
            let mut s = prepared(k);
            let p = s.tail.shade.active.clone().unwrap();
            let [a, b] = s.shade_pair(&p).unwrap();
            s.step(&[YES]);
            for _ in 0..1800 {
                let Some(scene) = s.tail.shade.active.as_ref() else {
                    break;
                };
                if scene.together == PAUSE {
                    let mut interrupted = Sim::restore(&s.snapshot()).unwrap();
                    interrupted.abandon_job(a);
                    interrupted.step(&[]);
                    s.step(&[]);
                    for (i, j) in [(a, b), (b, a)] {
                        assert_eq!(s.pawns[i].rest, interrupted.pawns[i].rest + 60000);
                        assert_eq!(
                            s.pawns[i].opinion_of(s.pawns[j].id),
                            interrupted.pawns[i].opinion_of(s.pawns[j].id) + 6
                        );
                    }
                    assert!(interrupted.tail.shade.empty());
                    break;
                }
                s.step(&[]);
            }
            assert!(s.tail.shade.memory.is_some());
        }
    }
    #[test]
    fn no_reward() {
        for case in 0..8 {
            let mut s = prepared(1);
            let p = s.tail.shade.active.clone().unwrap();
            let i = s.pawns.iter().position(|q| q.id == p.ids[0]).unwrap();
            let old = s.pawns[i].opinion_of(p.ids[1]);
            match case {
                0 => s.tail.stories.as_mut().unwrap().due = s.tick,
                1 => s.map.set_feature(19, 15, Feature::WallWood),
                2 => s.pawns[i].remember(p.ids[1], -200, s.tick),
                _ => {
                    s.step(&[YES]);
                    for _ in 0..140 {
                        s.step(&[]);
                    }
                    match case {
                        3 => s.map.set_feature(19, 15, Feature::None),
                        4 => s.pawns[i].hunger = 1,
                        5 => s.abandon_job(i),
                        6 => s.step(&[Command::TriggerRaid]),
                        _ => s.map.set_feature(20, 15, Feature::Campfire),
                    }
                }
            }
            s.step(&[YES]);
            assert!(s.tail.shade.empty(), "{case}");
            assert!(s.pawns.iter().all(|q| q.job != Job::Shade));
            assert!(
                s.pawns[i].opinion_of(p.ids[1]) <= old,
                "{case} {:?}",
                s.story_notes()
            );
        }
    }

    #[test]
    #[ignore = "trois jours par saison et par désert"]
    fn shade_calendar() {
        let extended = std::env::var_os("SHADE_EXTENDED").is_some();
        for k in [1, 30] {
            for day in [0, 14] {
                for (seed, climate) in audit::maps("globe", Biome::Desert) {
                    println!("carte {k} {day} {seed}");
                    let mut s =
                        Sim::new_scaled_with_climate(seed, 32, 32, Biome::Desert, climate, k);
                    manage_day(&mut s, day);
                    let mut hot = 0;
                    let mut room = false;
                    let mut pages = 0;
                    for _ in 1..s.ticks_per_day() * if extended { 6 } else { 3 } {
                        s.step(&[]);
                        hot += u32::from(s.outdoor_temperature() > HOT_MOOD_TEMP);
                        room |= s.map.indoor_count() > 0;
                        if let Some(b) = &s.tail.stories {
                            if b.serial != pages {
                                pages = b.serial;
                                if s.tail.shade.active.is_some() {
                                    println!(
                                        "offre {} {}",
                                        s.tick,
                                        s.story()[2].replace('\n', " ")
                                    );
                                    if let Ok(dir) = std::env::var("SHADE_DIR") {
                                        std::fs::write(
                                            std::path::Path::new(&dir).join(format!(
                                                "offre-{k}-{day}-{seed}-{}.bin",
                                                s.tick
                                            )),
                                            s.snapshot(),
                                        )
                                        .unwrap();
                                    }
                                }
                            }
                        }
                    }
                    println!("fin {hot} {room} {pages}");
                }
            }
        }
    }

    fn compare(s: &Sim) {
        let serial = s.tail.stories.as_ref().unwrap().serial;
        let ids = s.tail.shade.active.as_ref().unwrap().ids;
        for choice in [0, 1] {
            let mut a = Sim::restore(&s.snapshot()).unwrap();
            let (mut work, mut hot, mut cost, mut rest, mut excess) = (0, 0, 0, 0, 0);
            for t in 0..900 {
                if t == 0 {
                    a.step(&[Command::ChooseStory { serial, choice }]);
                } else {
                    a.step(&[]);
                }
                rest = 0;
                for q in a.pawns.iter().filter(|q| ids.contains(&q.id)) {
                    work += u32::from(matches!(q.job.code(),2..=5|8..=11|18|20|21|24|30));
                    hot += u32::from(q.comfort > HOT_MOOD_TEMP);
                    excess += (q.comfort - HOT_MOOD_TEMP).max(0);
                    cost += u32::from(q.job == Job::Shade);
                    rest += q.rest;
                }
            }
            println!(
                "branche {choice} travail {work} chaud {hot} excès {excess} coût {cost} repos {rest} souvenir {}",
                a.tail.shade.memory.is_some()
            );
        }
    }

    fn manage(s: &mut Sim) -> (u32, u32) {
        manage_day(s, 0)
    }
    fn manage_day(s: &mut Sim, day: u32) -> (u32, u32) {
        let mut orders = vec![
            Command::SetZone {
                zone: Zone::Growing,
                x0: 4,
                y0: 4,
                x1: 27,
                y1: 27,
            },
            Command::Designate {
                kind: Designation::Harvest,
                x0: 0,
                y0: 0,
                x1: 31,
                y1: 31,
            },
            Command::SetZone {
                zone: Zone::Stockpile,
                x0: 12,
                y0: 12,
                x1: 17,
                y1: 18,
            },
            Command::Designate {
                kind: Designation::Chop,
                x0: 0,
                y0: 0,
                x1: 31,
                y1: 31,
            },
        ];
        let (ox, oy) = (18..=25)
            .flat_map(|x| (7..=22).map(move |y| (x, y)))
            .filter(|&(x, y)| {
                (x..x + 4).all(|a| {
                    (y..y + 3).all(|b| crate::build::can_place(&s.map, BuildKind::Wall, a, b))
                })
            })
            .min_by_key(|&pt| (chebyshev(pt, (18, 15)), pt))
            .unwrap_or((19, 14));
        for x in 19..=22 {
            for y in 14..=16 {
                if y == 15 && (20..=21).contains(&x) {
                    continue;
                }
                orders.push(Command::Build {
                    kind: if (x, y) == (19, 15) {
                        BuildKind::Door
                    } else {
                        BuildKind::Wall
                    },
                    material: Material::Wood,
                    x0: (x + ox - 19) as i32,
                    y0: (y + oy - 14) as i32,
                    x1: (x + ox - 19) as i32,
                    y1: (y + oy - 14) as i32,
                });
            }
        }
        orders.push(Command::SetCalendar { day_of_year: day });
        s.step(&orders);
        (ox, oy)
    }
    #[test]
    #[ignore = "rejeu des pauses naturelles et des refus"]
    fn shade_diagnostics() {
        for (k, seed, climate) in [
            (1, 13, Climate::new(380, 0)),
            (30, 16, Climate::new(380, 0)),
            (1, 23, Climate::new(380, 0)),
            (1, 25, Climate::new(380, 0)),
            (1, 30, Climate::new(380, 0)),
            (1, 31, Climate::new(380, 0)),
            (1, 3065882319, Climate::new(259, 114)),
        ] {
            let mut s = Sim::new_scaled_with_climate(seed, 32, 32, Biome::Desert, climate, k);
            manage(&mut s);
            while s.tick < 6 * u64::from(s.ticks_per_day()) && s.tail.shade.active.is_none() {
                s.step(&[]);
            }
            assert!(s.tail.shade.active.is_some());
            println!(
                "diagnostic K{k} graine {seed} tick {} {:?}",
                s.tick,
                s.story()[2]
            );
            audit::trace(&s, k, seed);
        }
    }
    #[test]
    #[ignore = "campagne appariée et export de la scène Chromium"]
    fn shade_campaign() {
        for k in [1, 30] {
            let s = prepared(k);
            println!("préparé K{k}");
            compare(&s);
            if let Ok(dir) = std::env::var("SHADE_DIR") {
                std::fs::write(
                    std::path::Path::new(&dir).join(format!("shade{k}.bin")),
                    s.snapshot(),
                )
                .unwrap();
            }
            for series in ["chaud", "globe", "défaut"] {
                for biome in [Biome::Desert, Biome::TemperateForest] {
                    let (mut rooms, mut seen, mut pages, mut possible) = (0, 0, 0, 0);
                    let mut hot_maps = 0;
                    for (seed, climate) in audit::maps(series, biome) {
                        let mut s = Sim::new_scaled_with_climate(seed, 32, 32, biome, climate, k);
                        let mut hot = false;
                        let (ox, oy) = manage(&mut s);
                        let mut room = false;
                        let mut serial = 0;
                        for _ in 1..s.ticks_per_day() * if k == 1 { 6 } else { 3 } {
                            s.step(&[]);
                            hot |= s.outdoor_temperature() > HOT_MOOD_TEMP;
                            room |= s.map.is_indoor(ox + 1, oy + 1);
                            if let Some(b) = &s.tail.stories {
                                if b.serial != serial {
                                    serial = b.serial;
                                    pages += 1;
                                    if b.scene.as_ref().is_some_and(|s| {
                                        s.page >= 3 && !super::super::merchant::valid(s.page)
                                    }) && s.shade_candidate().is_some()
                                    {
                                        possible += 1;
                                    }
                                    if s.tail.shade.active.is_some() {
                                        seen += 1;
                                        println!("naturel K{k} {biome:?} {seed} tick {}", s.tick);
                                        compare(&s);
                                        if series == "chaud" {
                                            audit::trace(&s, k, seed);
                                        }
                                    }
                                }
                            }
                        }
                        rooms += usize::from(room);
                        hot_maps += usize::from(hot);
                    }
                    println!(
                        "{series} K{k} {biome:?} cartes chaudes {hot_maps} abris {rooms}/32 pages {pages} éligibles après ouverture {possible} pauses {seen}"
                    );
                }
            }
        }
    }
}
