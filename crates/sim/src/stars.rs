//! Les deux places sont fixées à l'invitation. Aucun déplacement avant accord.
use crate::{EventKind, Feature, Job, Pawn, Sim, Weather, map::chebyshev, path::Tile};
use serde::{Deserialize, Serialize};

#[cfg(test)]
mod managed;

type Point = (u32, u32);
const PERIOD: u32 = 90;
const COST: u32 = 12_000;
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
enum Stage {
    Offer,
    Walk,
    Look,
    Done,
    Rest,
    Silent,
    Clouds,
    Danger,
    Blocked,
    Cancelled,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Site {
    at: Point,
    walk: u32,
    visible: u32,
}
impl Site {
    fn seats(self) -> [Point; 2] {
        [self.at, (self.at.0 + 1, self.at.1)]
    }
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Night {
    ids: [u32; 2],
    names: [String; 2],
    sites: [Site; 2],
    stage: Stage,
    far: bool,
    deadline: u64,
    elapsed: u32,
}
impl Night {
    fn site(&self) -> Site {
        self.sites[usize::from(self.far)]
    }
    fn seen(&self) -> u32 {
        self.elapsed / PERIOD
    }
    fn result(&self) -> String {
        let [a, b] = &self.names;
        let action = match self.stage {
            Stage::Done => format!(
                "ont compté {} étoiles filantes {}.",
                self.seen(),
                if self.far {
                    "à l’horizon"
                } else {
                    "près du camp"
                }
            ),
            Stage::Cancelled => "ont écourté leur sortie.".into(),
            Stage::Rest => "ont préféré garder leurs forces.".into(),
            Stage::Silent => "ont laissé passer la nuit.".into(),
            Stage::Clouds => "ont perdu de vue les étoiles sous les nuages.".into(),
            Stage::Danger => "ont renoncé à la veille pour reprendre leurs activités.".into(),
            Stage::Blocked => "ont trouvé le passage ou la vue obstrués.".into(),
            _ => String::new(),
        };
        format!("{a} et {b} {action}")
    }
}

fn free(p: &Pawn) -> bool {
    matches!(
        p.job,
        Job::Idle | Job::Move { manual: false } | Job::Chat { .. }
    ) && p.carrying.is_none()
}
impl Sim {
    fn safe_watch(&self, p: &Pawn) -> bool {
        self.fit_observer(p) && p.hunger >= 110_000 && p.rest >= 300_000
    }
    fn fit_observer(&self, p: &Pawn) -> bool {
        p.is_colonist()
            && p.is_alive()
            && !p.is_downed()
            && !p.sick
            && !p.is_bleeding()
            && self.displayed_job(p) != 33
    }
    fn emergency(&self) -> bool {
        self.map.fire_count() != 0
            || self.raider_alive()
            || self
                .pawns
                .iter()
                .any(|q| q.is_colonist() && q.is_alive() && (q.is_bleeding() || q.is_downed()))
    }
    fn view_at(&self, at: Point, far: bool) -> u32 {
        let (x, y) = at;
        if x == 0 || y == 0 || x + 2 >= self.map.width() || y + 1 >= self.map.height() {
            return 0;
        }
        for u in x..=x + 1 {
            if self.map.is_indoor(u, y)
                || self.map.feature(u, y) != Feature::None
                || !self.can_gather(u, y)
                || self.blueprints.iter().any(|b| (b.x, b.y) == (u, y))
            {
                return 0;
            }
        }
        // Au camp, la lueur masque les traînées basses. Hors du camp,
        // les deux bords du champ de vision doivent être libres.
        if !far {
            return 2;
        }
        let open = [x - 1, x, x + 1, x + 2]
            .into_iter()
            .filter(|&u| {
                self.map.feature(u, y - 1) == Feature::None && !self.map.is_indoor(u, y - 1)
            })
            .count();
        if open < 3 { 0 } else { open as u32 + 1 }
    }
    fn star_routes(&self, pair: [usize; 2], site: Site) -> Option<([Vec<Tile>; 2], u32)> {
        let mut routes = [vec![], vec![]];
        let mut longest = 0;
        for (j, seat) in site.seats().into_iter().enumerate() {
            let p = &self.pawns[pair[j]];
            let route = self.colonist_path(p.tile(), seat)?;
            if route.len() > 32 {
                return None;
            }
            longest = longest.max(self.walk_ticks(&mut p.clone(), &route)?);
            routes[j] = route;
        }
        (longest <= 540).then_some((routes, longest))
    }
    fn star_site(&self, pair: [usize; 2], far: bool, minimum: u32) -> Option<Site> {
        let [a, b] = pair.map(|i| self.pawns[i].tile());
        let mid = ((a.0 + b.0) / 2, (a.1 + b.1) / 2);
        let mut candidates = vec![];
        for x in mid.0.saturating_sub(12)..=(mid.0 + 12).min(self.map.width() - 1) {
            for y in mid.1.saturating_sub(12)..=(mid.1 + 12).min(self.map.height() - 1) {
                let d = chebyshev(mid, (x, y));
                if (if far { 8..=12 } else { 0..=4 }).contains(&d) {
                    let visible = self.view_at((x, y), far);
                    if visible > 0 {
                        candidates.push((
                            chebyshev(a, (x, y)).max(chebyshev(b, (x + 1, y))),
                            x,
                            y,
                            visible,
                        ))
                    }
                }
            }
        }
        candidates.sort_unstable();
        candidates
            .into_iter()
            .take(24)
            .find_map(|(_, x, y, visible)| {
                let mut site = Site {
                    at: (x, y),
                    visible,
                    walk: 0,
                };
                site.walk = self.star_routes(pair, site)?.1;
                (!far || site.walk > minimum + 30).then_some(site)
            })
    }
    fn invite_stars(&self) -> Option<Night> {
        if self.weather != Weather::Clear || self.emergency() {
            return None;
        }
        let mut eligible = self
            .pawns
            .iter()
            .enumerate()
            .filter(|(_, p)| {
                self.safe_watch(p) && free(p) && p.hunger >= 185_000 && p.rest >= 420_000
            })
            .map(|(i, _)| i);
        let pair = [eligible.next()?, eligible.next()?];
        let near = self.star_site(pair, false, 0)?;
        let far = self.star_site(pair, true, near.walk)?;
        Some(Night {
            ids: pair.map(|i| self.pawns[i].id),
            names: pair.map(|i| self.pawns[i].name.clone()),
            sites: [near, far],
            stage: Stage::Offer,
            far: false,
            deadline: self.tick + 900,
            elapsed: 0,
        })
    }
    fn observers(&self, n: &Night) -> Result<[usize; 2], Stage> {
        if self.weather != Weather::Clear {
            return Err(Stage::Clouds);
        }
        if self.emergency() {
            return Err(Stage::Danger);
        }
        let find = |id| {
            self.pawns
                .iter()
                .position(|p| {
                    p.id == id
                        && self.safe_watch(p)
                        && if n.stage == Stage::Offer {
                            free(p)
                        } else {
                            p.job == Job::Stargaze
                        }
                })
                .ok_or(Stage::Danger)
        };
        Ok([find(n.ids[0])?, find(n.ids[1])?])
    }
    pub(super) fn watch_stars(&mut self, choice: u8) {
        let Some(mut n) = self.tail.stars.take() else {
            return;
        };
        if choice == 3 && matches!(n.stage, Stage::Walk | Stage::Look) {
            self.end_stars(&mut n, Stage::Cancelled);
        } else if n.stage == Stage::Offer && choice <= 2 {
            if choice == 0 {
                self.end_stars(&mut n, Stage::Rest)
            } else {
                n.far = choice == 2;
                let site = n.site();
                match self.observers(&n).and_then(|pair| {
                    if self.view_at(site.at, n.far) < site.visible {
                        return Err(Stage::Blocked);
                    }
                    let (routes, time) = self.star_routes(pair, site).ok_or(Stage::Blocked)?;
                    Ok((pair, routes, time))
                }) {
                    Ok((pair, routes, time)) => {
                        n.sites[usize::from(n.far)].walk = time;
                        for (i, path) in pair.into_iter().zip(routes) {
                            self.abandon_job(i);
                            self.pawns[i].job = Job::Stargaze;
                            self.pawns[i].set_path(path);
                        }
                        n.stage = Stage::Walk;
                    }
                    Err(reason) => self.end_stars(&mut n, reason),
                }
            }
        }
        self.tail.stars = Some(n)
    }
    fn end_stars(&mut self, n: &mut Night, stage: Stage) {
        n.stage = stage;
        for (j, id) in n.ids.iter().enumerate() {
            if let Some(i) = self
                .pawns
                .iter()
                .position(|p| p.id == *id && p.job == Job::Stargaze)
            {
                if stage == Stage::Done {
                    self.pawns[i].remember(n.ids[1 - j], n.seen() as i32, self.tick)
                }
                self.abandon_job(i)
            }
        }
        self.tail.history.note(
            self.next_event_seq,
            format!("Nuit des étoiles · {}", n.result()),
        );
        self.push_event(EventKind::Stars, n.seen());
    }
    fn advance_stars(&mut self, n: &mut Night) -> Result<(), Stage> {
        if self.tick > n.deadline.saturating_add(1000)
            || (n.stage == Stage::Offer && self.tick >= n.deadline)
        {
            return Err(Stage::Silent);
        }
        let pair = self.observers(n)?;
        if n.stage == Stage::Offer {
            if (n.deadline - self.tick) % 30 == 0 {
                for (j, site) in n.sites.iter_mut().enumerate() {
                    if self.view_at(site.at, j == 1) < site.visible {
                        return Err(Stage::Blocked);
                    }
                    site.walk = self.star_routes(pair, *site).ok_or(Stage::Blocked)?.1;
                }
            }
            return Ok(());
        }
        let site = n.site();
        if self.view_at(site.at, n.far) < site.visible {
            return Err(Stage::Blocked);
        }
        if pair.iter().any(|&i| self.pawns[i].is_moving()) {
            return Ok(());
        }
        if pair.map(|i| self.pawns[i].tile()) != site.seats() {
            return Err(Stage::Blocked);
        }
        n.stage = Stage::Look;
        n.elapsed += 1;
        if n.elapsed % PERIOD == 0 {
            for i in pair {
                self.pawns[i].rest -= COST
            }
            if n.seen() == site.visible {
                return Err(Stage::Done);
            }
        }
        Ok(())
    }
    pub(super) fn tick_stars(&mut self) {
        if self.tail.stars.is_none() {
            if self.time_of_day() == 21 * (self.ticks_per_day() / 24) {
                self.tail.stars = self.invite_stars()
            }
            return;
        }
        if self
            .tail
            .stars
            .as_ref()
            .is_some_and(|n| matches!(n.stage, Stage::Offer | Stage::Walk | Stage::Look))
        {
            let mut n = self.tail.stars.take().unwrap();
            if let Err(stage) = self.advance_stars(&mut n) {
                self.end_stars(&mut n, stage)
            }
            self.tail.stars = Some(n)
        }
    }
    pub fn stars(&self) -> Vec<u32> {
        let Some(n) = &self.tail.stars else {
            return vec![];
        };
        let mut out = vec![
            n.stage as u32,
            n.ids[0],
            n.ids[1],
            n.deadline.saturating_sub(self.tick) as u32,
            u32::from(n.far),
            n.elapsed,
            n.seen(),
            PERIOD,
        ];
        for site in n.sites {
            out.extend([
                site.at.0,
                site.at.1,
                site.walk,
                site.visible,
                (COST * site.visible
                    + crate::pawn::REST_DECAY
                        * (site.walk + site.visible * PERIOD).div_ceil(self.day_scale()))
                .div_ceil(10000),
            ]);
        }
        self.trail_data(&mut out);
        out
    }
    pub(super) fn star_notes(&self, out: &mut Vec<String>) {
        self.trail_notes(out);
        if let Some(n) = &self.tail.stars {
            out.extend(["stars".into(), format!("{} et {}", n.names[0], n.names[1])]);
            if n.stage == Stage::Done {
                for j in 0..2 {
                    out.extend([format!("p{}",n.ids[j]),format!("Avec {}, j’ai compté {} étoiles filantes. On a fait le même vœu sans se le dire.",n.names[1-j],n.seen())])
                }
            }
            if n.stage as u8 >= 3 {
                out.extend(["starsResult".into(), n.result()])
            }
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
enum Leg {
    Offer,
    Out,
    Search,
    Back,
    Found,
    Empty,
    Declined,
    Silent,
    Interrupted,
    Blocked,
    Waiting,
    Hungry,
    Sleeping,
    Busy,
    Cancelled,
    Danger,
}

#[derive(Clone, PartialEq, Eq, Debug, Serialize, Deserialize)]
pub(super) struct Trail {
    id: u32,
    name: String,
    target: Point,
    home: Point,
    leg: Leg,
    until: u64,
    started: u64,
    elapsed: u32,
    duration: u32,
    ore: bool,
    walks: [u32; 2],
    route: Vec<Tile>,
}

impl Trail {
    fn active(&self) -> bool {
        matches!(
            self.leg,
            Leg::Offer | Leg::Waiting | Leg::Out | Leg::Search | Leg::Back
        )
    }
    fn result(&self) -> String {
        let action = match self.leg {
            Leg::Found => "a rapporté un fragment de minerai.",
            Leg::Empty => "a fouillé la terre sans rien rapporter.",
            Leg::Declined => "a préféré garder ses forces.",
            Leg::Hungry => "a perdu la piste faute d’avoir assez mangé.",
            Leg::Sleeping => "dormait encore quand la piste a disparu.",
            Leg::Busy => "était encore occupé à la fin du délai.",
            Leg::Cancelled => "a renoncé avant de partir.",
            Leg::Danger => "a renoncé par sécurité.",
            Leg::Silent => "a laissé la piste se perdre.",
            Leg::Blocked => "a perdu la piste devant un obstacle.",
            Leg::Interrupted => "a interrompu la sortie sans rien rapporter.",
            _ => return String::new(),
        };
        format!("{} {action}", self.name)
    }
}
const EFFORT: u32 = 4000;
impl Sim {
    fn trail_ready(&self, p: &Pawn) -> bool {
        self.safe_watch(p)
            && (free(p) || matches!(p.job, Job::Sleep { .. }))
            && p.hunger >= 240_000
            && p.rest >= 440_000
    }

    // Le délai de réponse reste fixe. La récupération suit les besoins du monde.
    fn trail_window(&self) -> u64 {
        self.scaled64(1800).max(3600)
    }
    fn trail_wait(p: &Pawn) -> u32 {
        if p.hunger < 240_000 {
            2
        } else if matches!(p.job, Job::Sleep { .. }) {
            1
        } else if !free(p) {
            3
        } else {
            0
        }
    }
    fn clear_stone_site(&self, (x, y): Point) -> bool {
        self.can_gather(x, y)
            && self.map.feature(x, y) == Feature::None
            && !self.map.is_indoor(x, y)
            && !self.blueprints.iter().any(|b| (b.x, b.y) == (x, y))
    }
    fn plan_trail(&self, t: &mut Trail, p: &Pawn) -> Option<Vec<Tile>> {
        let home = p.tile();
        if !self.clear_stone_site(t.target) || home == t.target {
            return None;
        }
        let route = self.colonist_path(home, t.target)?;
        let back = self.colonist_path(t.target, home)?;
        if route.len() > 32 || back.len() > 32 {
            return None;
        }
        let mut walker = p.clone();
        let a = self.walk_ticks(&mut walker, &route)?;
        let b = self.walk_ticks(&mut walker, &back)?;
        if a + b > 1080 {
            return None;
        }
        t.home = home;
        t.walks = [a, b];
        t.route = route.clone();
        Some(route)
    }
    fn invite_trail(&mut self) -> Option<Trail> {
        let n = self.tail.stars.as_ref()?;
        if self.emergency() {
            return None;
        }
        let i = n
            .ids
            .iter()
            .find_map(|id| {
                self.pawns
                    .iter()
                    .position(|p| p.id == *id && self.trail_ready(p))
            })
            .or_else(|| {
                n.ids.iter().find_map(|id| {
                    self.pawns.iter().position(|p| {
                        p.id == *id
                            && self.fit_observer(p)
                            && p.rest >= 440_000
                            && p.hunger < 240_000
                            && (free(p) || matches!(p.job, Job::Sleep { .. } | Job::Eat { .. }))
                    })
                })
            })?;
        let p = &self.pawns[i];
        // Un seul tirage d'occasion et une issue figée avant toute décision.
        let roll = self.rng.chance(2, 3);
        #[cfg(test)]
        managed::ROLL.set(Some(roll));
        if !roll {
            return None;
        }
        let mut t = Trail {
            id: p.id,
            name: p.name.clone(),
            target: (0, 0),
            home: p.tile(),
            leg: Leg::Offer,
            until: self.tick + 1800,
            started: 0,
            elapsed: 0,
            duration: if n.far { 240 } else { 420 },
            ore: self.rng.chance(if n.far { 3 } else { 1 }, 4),
            walks: [0; 2],
            route: vec![],
        };
        let (x, y) = n.site().at;
        let mut candidates = vec![];
        for u in x.saturating_sub(12)..=(x + 12).min(self.map.width() - 1) {
            for v in y.saturating_sub(12)..=(y + 12).min(self.map.height() - 1) {
                let d = chebyshev((x, y), (u, v));
                if (7..=12).contains(&d)
                    && chebyshev(p.tile(), (u, v)) >= 6
                    && self.clear_stone_site((u, v))
                {
                    candidates.push((d, u, v))
                }
            }
        }
        candidates.sort_unstable();
        for (_, u, v) in candidates.into_iter().take(24) {
            t.target = (u, v);
            if self.plan_trail(&mut t, p).is_some() {
                return Some(t);
            }
        }
        None
    }
    fn finish_trail(&mut self, t: &mut Trail, leg: Leg) {
        t.leg = leg;
        if let Some(i) = self
            .pawns
            .iter()
            .position(|p| p.id == t.id && p.job == Job::SeekStone)
        {
            self.abandon_job(i);
            if leg == Leg::Found {
                self.spawn_item(crate::ItemKind::Ore, 1, t.home.0, t.home.1)
            }
        }
        self.tail.history.note(self.next_event_seq, t.result());
        self.push_event(EventKind::StoneTrail, leg as u32);
    }
    pub(super) fn cancel_waiting_trail(&mut self, pawn: u32) {
        if self
            .tail
            .trail
            .as_ref()
            .is_some_and(|t| t.id == pawn && matches!(t.leg, Leg::Offer | Leg::Waiting))
        {
            let mut t = self.tail.trail.take().unwrap();
            self.finish_trail(&mut t, Leg::Cancelled);
            self.tail.trail = Some(t);
        }
    }
    // Le second témoin doit pouvoir partir maintenant. Aucune réservation.
    fn relief(&self, t: &Trail) -> Result<Trail, u32> {
        let night = self.tail.stars.as_ref().ok_or(4u32)?;
        let p = self
            .pawns
            .iter()
            .find(|p| p.id != t.id && night.ids.contains(&p.id))
            .ok_or(4u32)?;
        if self.tick >= t.until || self.emergency() || !self.fit_observer(p) || p.rest < 440_000 {
            return Err(4);
        }
        let reason = Self::trail_wait(p);
        if reason != 0 {
            return Err(reason);
        }
        let mut next = t.clone();
        next.id = p.id;
        next.name = p.name.clone();
        self.plan_trail(&mut next, p).ok_or(5u32)?;
        Ok(next)
    }
    pub(super) fn seek_stone(&mut self, choice: u8) {
        let Some(mut t) = self.tail.trail.take() else {
            return;
        };
        if t.leg == Leg::Offer && choice == 0 {
            self.finish_trail(&mut t, Leg::Declined)
        } else if t.leg == Leg::Offer && choice == 1 {
            if self.tick >= t.until {
                self.finish_trail(&mut t, Leg::Silent)
            } else {
                t.leg = Leg::Waiting;
                t.started = self.tick;
                t.until = t
                    .until
                    .saturating_sub(1800)
                    .saturating_add(self.trail_window());
                if let Err(leg) = self.try_depart(&mut t) {
                    self.finish_trail(&mut t, leg)
                }
            }
        } else if choice == 3
            && t.leg == Leg::Waiting
            && self.tick > t.started
            && let Ok(mut next) = self.relief(&t)
            && self.try_depart(&mut next).is_ok()
        {
            t = next;
        } else if choice == 2 && t.leg == Leg::Waiting && self.tick > t.started {
            self.finish_trail(&mut t, Leg::Cancelled)
        } else if choice == 2 && t.active() && t.leg != Leg::Offer && self.tick > t.started {
            self.finish_trail(&mut t, Leg::Interrupted)
        }
        self.tail.trail = Some(t)
    }
    fn try_depart(&mut self, t: &mut Trail) -> Result<(), Leg> {
        let i = self
            .pawns
            .iter()
            .position(|p| p.id == t.id)
            .ok_or(Leg::Danger)?;
        let p = &self.pawns[i];
        if self.emergency() || !self.fit_observer(p) || p.rest < 440_000 {
            return Err(Leg::Danger);
        }
        if matches!(p.job, Job::Move { manual: true }) {
            return Err(Leg::Cancelled);
        }
        if !self.clear_stone_site(t.target) {
            return Err(Leg::Blocked);
        }
        let reason = Self::trail_wait(p);
        if self.tick >= t.until {
            return Err(if t.leg == Leg::Offer {
                Leg::Silent
            } else {
                match reason {
                    1 => Leg::Sleeping,
                    2 => Leg::Hungry,
                    _ => Leg::Busy,
                }
            });
        }
        // Seule la consommation ordinaire peut remonter la satiété du témoin.
        if t.leg == Leg::Waiting && reason == 0 {
            let route = self.plan_trail(t, p).ok_or(Leg::Blocked)?;
            self.abandon_job(i);
            self.pawns[i].job = Job::SeekStone;
            self.pawns[i].set_path(route);
            t.leg = Leg::Out;
            t.started = self.tick;
        } else if self.tick % 30 == 0 && self.plan_trail(t, p).is_none() {
            // Le témoin se déplace encore. Un détour provisoire ne clôt pas la piste.
            t.route.clear();
            t.walks = [0; 2];
            t.home = p.tile();
        }
        Ok(())
    }
    fn advance_trail(&mut self, t: &mut Trail) -> Result<(), Leg> {
        if matches!(t.leg, Leg::Offer | Leg::Waiting) {
            return self.try_depart(t);
        }
        let i = self
            .pawns
            .iter()
            .position(|p| p.id == t.id)
            .ok_or(Leg::Interrupted)?;
        let p = &self.pawns[i];
        if self.emergency() {
            return Err(Leg::Interrupted);
        }
        if p.job != Job::SeekStone || !self.safe_watch(p) || self.tick - t.started > 2400 {
            return Err(Leg::Interrupted);
        }
        if t.leg != Leg::Back && !self.clear_stone_site(t.target) {
            return Err(Leg::Blocked);
        }
        if p.is_moving() {
            return Ok(());
        }
        if t.leg == Leg::Back {
            if p.tile() != t.home {
                return Err(Leg::Blocked);
            }
            return Err(if t.ore { Leg::Found } else { Leg::Empty });
        }
        if p.tile() != t.target {
            return Err(Leg::Blocked);
        }
        t.leg = Leg::Search;
        t.elapsed += 1;
        if t.elapsed % 60 == 0 {
            self.pawns[i].rest -= EFFORT;
        }
        if t.elapsed == t.duration {
            let back = self
                .colonist_path(t.target, t.home)
                .filter(|r| !r.is_empty() && r.len() <= 32)
                .ok_or(Leg::Blocked)?;
            self.pawns[i].set_path(back);
            t.leg = Leg::Back;
        }
        Ok(())
    }
    pub(super) fn tick_trail(&mut self) {
        if self.tail.trail.is_none() {
            if self.tail.stars.as_ref().is_some_and(|n| {
                n.stage == Stage::Done
                    && self.tick
                        == n.deadline.saturating_sub(900) + u64::from(7800 * self.day_scale())
            }) {
                self.tail.trail = self.invite_trail()
            }
        } else if self.tail.trail.as_ref().is_some_and(Trail::active) {
            let mut t = self.tail.trail.take().unwrap();
            if let Err(leg) = self.advance_trail(&mut t) {
                self.finish_trail(&mut t, leg)
            }
            self.tail.trail = Some(t)
        }
    }
    fn trail_data(&self, out: &mut Vec<u32>) {
        let Some(t) = &self.tail.trail else { return };
        out.extend([
            t.leg as u32,
            t.id,
            t.target.0,
            t.target.1,
            t.home.0,
            t.home.1,
            t.until.saturating_sub(self.tick) as u32,
            t.walks[0],
            t.duration,
            t.walks[1],
            t.elapsed,
            u32::from(t.leg == Leg::Back && t.ore),
        ]);
        if t.active()
            && let Some(p) = self.pawns.iter().find(|p| p.id == t.id)
        {
            let steps = (t.walks[0] + t.walks[1] + t.duration).div_ceil(self.day_scale());
            out.extend([
                p.hunger,
                p.rest,
                steps * Self::hunger_loss(p, false),
                steps * crate::pawn::REST_DECAY + EFFORT * (t.duration / 60),
                Self::trail_wait(p),
                if t.duration == 240 { 75 } else { 25 },
            ]);
            out.push(if t.leg == Leg::Offer {
                (t.until
                    .saturating_sub(1800)
                    .saturating_add(self.trail_window()))
                .saturating_sub(self.tick) as u32
            } else {
                0
            });
            let relief;
            let route = if t.leg == Leg::Waiting {
                out.push(u32::from(t.route.is_empty()));
                match self.relief(t) {
                    Err(reason) => {
                        out.push(reason);
                        return;
                    }
                    Ok(candidate) => relief = candidate,
                }
                let other = self.pawns.iter().find(|q| q.id == relief.id).unwrap();
                let steps =
                    (relief.walks[0] + relief.walks[1] + t.duration).div_ceil(self.day_scale());
                out.extend([
                    0,
                    relief.id,
                    relief.home.0,
                    relief.home.1,
                    relief.walks[0],
                    relief.walks[1],
                    other.hunger,
                    other.rest,
                    steps * Self::hunger_loss(other, false),
                    steps * crate::pawn::REST_DECAY + EFFORT * (t.duration / 60),
                ]);
                &relief.route
            } else {
                &t.route
            };
            for &(x, y) in route {
                out.extend([u32::from(x), u32::from(y)])
            }
        }
    }
    fn trail_notes(&self, out: &mut Vec<String>) {
        if let Some(t) = &self.tail.trail {
            out.extend(["seeker".into(), t.name.clone()]);
            if t.leg == Leg::Waiting
                && let Some(n) = &self.tail.stars
            {
                out.extend([
                    "stoneOther".into(),
                    n.names[usize::from(n.ids[0] == t.id)].clone(),
                ]);
            }
            if !t.active() {
                out.extend(["stone".into(), t.result(), format!("p{}", t.id), t.result()])
            }
        }
    }
}
