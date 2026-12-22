//! Une soirée, du premier crépuscule à risque à l'aube. Aucune météo tirée ici.
use crate::{
    EventKind, Job, Sim, climate, farm,
    items::ItemKind,
    map::{Feature, chebyshev},
    path,
};
use serde::{Deserialize, Serialize};
type Point = (u32, u32);
struct Plan {
    at: Point,
    route: Vec<path::Tile>,
    ticks: u32,
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Night {
    until: u64,
    dawn: u64,
    low: i32,
    plants: Vec<Point>,
    animals: Vec<u32>,
    // 0 en attente, 1 coupe, 2 garde, 3 refus, 4 silence.
    choice: u8,
    pawn: u32,
    name: String,
    at: Point,
    working: bool,
    elapsed: u32,
    progress: u32,
    vegetables: u32,
    lost: u32,
    called: Vec<u32>,
    inside: u32,
    done: bool,
}

impl Sim {
    fn frost_note(&mut self, text: String) {
        self.tail.history.note(self.next_event_seq, text);
        self.push_event(EventKind::Frost, 0);
    }

    fn cold_night(&self, outdoor: i32) -> Option<Night> {
        let hour = self.ticks_per_day() / 24;
        if self.time_of_day() != 18 * hour {
            return None;
        }
        // Écart diurne uniquement, à front et saison constants.
        let low = outdoor + i32::from(climate::DAY_CURVE[3] - climate::DAY_CURVE[18]);
        if low >= 0 {
            return None;
        }
        let plants = self
            .crops
            .iter()
            .filter(|c| {
                low + self.indoor_bonus(c.x, c.y) < climate::CROP_KILL_TEMP
                    && c.growth >= self.scaled(farm::GROW_TICKS).div_ceil(farm::CROP_YIELD)
            })
            .map(|c| (c.x, c.y))
            .collect::<Vec<_>>();
        let animals = self
            .pawns
            .iter()
            .filter(|p| {
                p.is_livestock()
                    && p.is_alive()
                    && !p.is_downed()
                    && self.map.room(p.tile().0, p.tile().1) == 0
            })
            .map(|p| p.id)
            .collect::<Vec<_>>();
        if plants.is_empty() && animals.is_empty() {
            return None;
        }
        let n = Night {
            until: self.tick + u64::from(6 * hour),
            dawn: self.tick + u64::from(12 * hour),
            low,
            plants,
            animals,
            choice: 0,
            pawn: u32::MAX,
            name: String::new(),
            at: (0, 0),
            working: false,
            elapsed: 0,
            progress: 0,
            vegetables: 0,
            lost: 0,
            called: vec![],
            inside: 0,
            done: false,
        };
        self.pawns
            .iter()
            .enumerate()
            .any(|(i, _)| {
                self.available(i)
                    && (self.frost_plan(&n, i, 1).is_some() || self.frost_plan(&n, i, 2).is_some())
            })
            .then_some(n)
    }

    fn early_yield(&self, x: u32, y: u32) -> u32 {
        self.crops
            .iter()
            .find(|c| (c.x, c.y) == (x, y))
            .map_or(0, |c| {
                c.growth.saturating_mul(farm::CROP_YIELD) / self.scaled(farm::GROW_TICKS)
            })
    }
    pub(crate) fn frost_notes(&self, lines: &mut Vec<String>) {
        let Some(n) = self.tail.frost.as_ref().filter(|n| n.done && n.elapsed > 0) else {
            return;
        };
        let text = match n.choice {
            1 if n.vegetables > 0 => format!(
                "Première gelée · J’ai coupé {} légumes à la tombée du jour.",
                n.vegetables
            ),
            2 if n.progress > 0 => format!(
                "Première gelée · J’ai appelé le troupeau. À l’aube, {} bêtes étaient à couvert.",
                n.inside
            ),
            _ => "Première gelée · J’ai dû m’arrêter en chemin.".into(),
        };
        lines.extend([format!("p{}", n.pawn), text]);
    }

    fn frost_emergency(&self) -> bool {
        self.raider_alive()
            || self.map.fire_count() > 0
            || self
                .pawns
                .iter()
                .any(|p| p.is_colonist() && p.is_alive() && (p.is_downed() || p.is_bleeding()))
    }

    fn available(&self, i: usize) -> bool {
        let p = &self.pawns[i];
        p.is_colonist()
            && p.is_alive()
            && !p.is_downed()
            && !p.is_starving()
            && !p.is_tired()
            && p.carrying.is_none()
            && self.displayed_job(p) != 33
            && matches!(
                p.job,
                Job::Idle
                    | Job::Move { manual: false }
                    | Job::Research { .. }
                    | Job::Work { .. }
                    | Job::Farm { .. }
                    | Job::Build { .. }
            )
            && !self.frost_emergency()
    }
    fn frost_plan(&self, n: &Night, i: usize, action: u8) -> Option<Plan> {
        let p = &self.pawns[i];
        let from = p.tile();
        let mut sites = Vec::new();
        if action == 1 {
            for &(x, y) in &n.plants {
                if matches!(self.map.feature(x, y), Feature::Crop | Feature::CropRipe)
                    && !self.pawns.iter().any(|q| {
                        q.id != p.id
                            && matches!(q.job,Job::Farm{x:a,y:b,sow:false,..} if (a,b)==(x,y))
                    })
                {
                    sites.push((chebyshev(from, (x, y)), x, y));
                }
            }
        } else if action == 2 && !n.animals.is_empty() && self.map.indoor_count() > 0 {
            for x in 0..self.map.width() {
                for y in 0..self.map.height() {
                    if self.map.room(x, y) != 0 && self.map.passable(x, y) {
                        sites.push((chebyshev(from, (x, y)), x, y));
                    }
                }
            }
        }
        sites.sort_unstable();
        for (_, x, y) in sites.into_iter().take(24) {
            let at = (x, y);
            let Some(route) = self.colonist_path(from, at) else {
                continue;
            };
            let Some(walk) = self.walk_ticks(&mut p.clone(), &route) else {
                continue;
            };
            let ticks = walk
                + if action == 1 {
                    self.scaled(farm::HARVEST_TICKS)
                } else {
                    1
                };
            if self.tick + u64::from(ticks) >= n.until {
                continue;
            }
            if action == 2
                && !self.pawns.iter().any(|q| {
                    n.animals.contains(&q.id)
                        && q.is_alive()
                        && !q.is_downed()
                        && self.map.room(q.tile().0, q.tile().1) == 0
                        && self
                            .colonist_path(q.tile(), at)
                            .and_then(|path| self.walk_ticks(&mut q.clone(), &path))
                            .is_some_and(|t| self.tick + u64::from(t + ticks) < n.dawn)
                })
            {
                continue;
            }
            return Some(Plan { at, route, ticks });
        }
        None
    }

    pub fn frost(&self, plans: bool) -> Vec<u32> {
        let Some(n) = &self.tail.frost else {
            return vec![];
        };
        let mut row = vec![
            u32::from(n.choice),
            n.pawn,
            n.at.0,
            n.at.1,
            n.until.saturating_sub(self.tick) as u32,
            n.dawn.saturating_sub(self.tick) as u32,
            n.low as u32,
            n.plants.len() as u32,
            n.animals.len() as u32,
            n.vegetables,
            n.lost,
            n.inside,
            n.elapsed,
            n.working.into(),
            n.done.into(),
            n.called.len() as u32,
        ];
        if plans && n.choice == 0 {
            for (i, p) in self
                .pawns
                .iter()
                .enumerate()
                .filter(|(i, _)| self.available(*i))
            {
                for action in [1, 2] {
                    if let Some(plan) = self.frost_plan(n, i, action) {
                        row.extend([
                            action.into(),
                            p.id,
                            p.job.code() as u32,
                            plan.ticks,
                            plan.at.0,
                            plan.at.1,
                        ]);
                    }
                }
            }
        }
        row
    }

    pub(super) fn order_frost(&mut self, action: u8, pawn: u32, job: u8) {
        let Some(n) = &self.tail.frost else { return };
        if n.choice != 0 || self.tick >= n.until {
            return;
        }
        if action == 3 {
            self.tail.frost.as_mut().unwrap().choice = 3;
            return;
        }
        let Some(i) = self
            .pawns
            .iter()
            .position(|p| p.id == pawn && p.job.code() == i32::from(job))
        else {
            return;
        };
        if !self.available(i) {
            return;
        }
        let Some(plan) = self.frost_plan(n, i, action) else {
            return;
        };
        self.abandon_job(i);
        let n = self.tail.frost.as_mut().unwrap();
        n.choice = action;
        n.at = plan.at;
        n.pawn = pawn;
        n.name.clone_from(&self.pawns[i].name);
        n.working = true;
        self.pawns[i].job = Job::Frost;
        self.pawns[i].set_path(plan.route);
    }

    pub(super) fn frozen_plant(&mut self, x: u32, y: u32) {
        if let Some(n) = &mut self.tail.frost {
            if !n.done && n.plants.contains(&(x, y)) {
                n.lost += 1
            }
        }
    }

    pub(super) fn frost_herd(&mut self, i: usize) -> bool {
        let Some(n) = &mut self.tail.frost else {
            return false;
        };
        if !n.working || n.choice != 2 || n.progress == 0 || !n.animals.contains(&self.pawns[i].id)
        {
            return false;
        }
        let at = n.at;
        let me = self.pawns[i].tile();
        if self.map.room(me.0, me.1) != 0 {
            return true;
        }
        let id = self.pawns[i].id;
        if !n.called.contains(&id) {
            // Une seule tentative par bête, même si le chemin vient de se fermer.
            n.called.push(id);
            self.pawns[i].path.clear();
            let Some(route) = self.colonist_path(me, at) else {
                return false;
            };
            self.pawns[i].set_path(route);
        }
        if self.pawns[i]
            .path
            .last()
            .is_some_and(|&(x, y)| !self.map.passable(x.into(), y.into()))
        {
            self.pawns[i].path.clear();
            return false;
        }
        if !self.pawns[i].is_moving() {
            return false;
        }
        self.pawns[i].advance(&self.map);
        true
    }

    pub(super) fn tick_frost(&mut self, outdoor: i32) {
        if self.tail.frost.is_none() {
            if let Some(n) = self.cold_night(outdoor) {
                self.tail.frost = Some(n);
                self.frost_note("La première gelée • Une nuit froide se prépare.".into());
            }
            return;
        }
        if self.tail.frost.as_ref().is_some_and(|n| n.done) {
            return;
        }
        let mut n = self.tail.frost.take().unwrap();
        if n.choice == 0 && self.tick >= n.until {
            n.choice = 4
        }
        if n.working {
            if let Some(i) = self
                .pawns
                .iter()
                .position(|p| p.id == n.pawn && matches!(p.job, Job::Frost))
            {
                let p = &self.pawns[i];
                let (x, y) = n.at;
                if self.tick >= n.dawn
                    || self.frost_emergency()
                    || p.is_downed()
                    || p.is_starving()
                    || p.is_tired()
                    || !p.is_alive()
                    || (n.choice == 2 && self.map.room(x, y) == 0)
                    || (n.choice == 1 && self.tick >= n.until)
                {
                    n.working = false;
                } else {
                    n.elapsed += 1;
                    if !p.is_moving() {
                        if p.tile() != n.at {
                            n.working = false
                        } else if n.choice == 2 {
                            n.progress = 1
                        } else {
                            n.progress += 1;
                            if n.progress >= self.scaled(farm::HARVEST_TICKS)
                                || !matches!(
                                    self.map.feature(x, y),
                                    Feature::Crop | Feature::CropRipe
                                )
                            {
                                let count = self.early_yield(x, y);
                                if count > 0 {
                                    self.map.set_feature(x, y, Feature::None);
                                    self.crops.retain(|c| (c.x, c.y) != (x, y));
                                    self.record_harvest();
                                    self.spawn_item(ItemKind::Vegetables, count, x, y);
                                    n.vegetables += count;
                                }
                                n.progress = 0;
                                if let Some(plan) = self.frost_plan(&n, i, 1) {
                                    n.at = plan.at;
                                    self.pawns[i].set_path(plan.route)
                                } else {
                                    n.working = false
                                }
                            }
                        }
                    }
                }
                if !n.working {
                    self.abandon_job(i)
                }
            } else {
                n.working = false
            }
        }
        n.inside = self
            .pawns
            .iter()
            .filter(|p| {
                n.animals.contains(&p.id)
                    && p.is_alive()
                    && self.map.room(p.tile().0, p.tile().1) != 0
            })
            .count() as u32;
        if self.tick >= n.dawn {
            n.done = true;
            let memory = match n.choice {
                1 => format!(
                    "{} a pris la faucille. {} légumes coupés avant minuit.",
                    n.name, n.vegetables
                ),
                2 if n.progress > 0 => format!(
                    "{} a appelé le troupeau depuis la porte. {} bêtes sous toit au matin.",
                    n.name, n.inside
                ),
                2 => format!("{} n’a pas atteint la porte.", n.name),
                _ => "Personne n’a pris la garde.".into(),
            };
            self.frost_note(format!(
                "La première gelée • {memory} {} plants gelés.",
                n.lost
            ));
        }
        self.tail.frost = Some(n)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        Command, animals::Species, biome::Biome, climate::Climate, map::Terrain, pawn::Faction,
    };

    fn scene(seed: u64, k: u32, biome: Biome) -> Sim {
        let mut s = Sim::new_scaled_with_climate(seed, 64, 64, biome, Climate::new(-35, 0), k);
        s.tick = u64::from(6480 * k);
        for x in 20..45 {
            for y in 22..43 {
                s.map.set_terrain(x, y, Terrain::Grass);
                let wall = (36..=41).contains(&x)
                    && (28..=33).contains(&y)
                    && (x == 36 || x == 41 || y == 28 || y == 33);
                s.map.set_feature(
                    x,
                    y,
                    if (x, y) == (36, 30) {
                        Feature::DoorWood
                    } else if wall {
                        Feature::WallWood
                    } else {
                        Feature::None
                    },
                );
            }
        }
        for x in 25..29 {
            for y in 30..32 {
                s.map.set_feature(x, y, Feature::Crop);
                s.crops.push(farm::Crop {
                    x,
                    y,
                    growth: s.scaled(farm::GROW_TICKS) * 2 / 3,
                });
            }
        }
        for x in 30..33 {
            s.spawn_animal(x, 37, Species::Deer);
            s.pawns.last_mut().unwrap().faction = Faction::Colony;
        }
        s
    }
    fn orders(s: &Sim) -> [Command; 2] {
        let row = s.frost(true);
        std::array::from_fn(|i| {
            let a = row[16..]
                .chunks_exact(6)
                .find(|a| a[0] == i as u32 + 1)
                .unwrap();
            Command::Frost {
                action: a[0] as u8,
                pawn: a[1],
                job: a[2] as u8,
            }
        })
    }
    #[test]
    fn first_order_and_resume() {
        let mut s = scene(1, 1, Biome::TemperateForest);
        let bytes = s.snapshot();
        if let Ok(path) = std::env::var("FROST_FIXTURE") {
            std::fs::write(path, &bytes).unwrap();
        }
        s = Sim::restore(&bytes).unwrap();
        s.step(&[]);
        let mut pair = orders(&s);
        for choice in 1..=2 {
            let mut a = s.clone();
            a.step(&pair);
            assert_eq!(a.frost(false)[0], choice);
            for _ in 0..180 {
                a.step(&[])
            }
            let mut b = Sim::restore(&a.snapshot()).unwrap();
            for _ in 0..7020 {
                a.step(&[]);
                b.step(&[])
            }
            assert_eq!(a.snapshot(), b.snapshot());
            let row = a.frost(false);
            println!("{row:?}");
            assert_eq!(row[14], 1);
            assert!(row[if choice == 1 { 9 } else { 11 }] > 0);
            pair.reverse();
        }
    }
    #[test]
    fn no_impossible_choice() {
        for (crops, herd, roof, expected) in [
            (false, false, true, 0),
            (false, true, false, 0),
            (true, true, false, 1),
            (true, false, true, 1),
            (false, true, true, 2),
        ] {
            let mut s = scene(1, 1, Biome::TemperateForest);
            if !crops {
                s.crops.clear()
            }
            if !herd {
                s.pawns.retain(|p| !p.is_livestock())
            }
            if !roof {
                s.map.set_feature(36, 30, Feature::None)
            }
            s.step(&[]);
            let row = s.frost(true);
            if expected == 0 {
                assert!(row.is_empty())
            } else {
                assert!(row.len() > 16 && row[16..].chunks_exact(6).all(|a| a[0] == expected))
            }
        }
    }
    #[test]
    fn refusal_and_emergency() {
        let mut s = scene(1, 1, Biome::TemperateForest);
        s.step(&[]);
        s.set_gathering(Some((30, 30)));
        assert!(s.tail.gathering.is_some());
        let mut refused = s.clone();
        let mut emergency = s.clone();
        emergency.step(&orders(&s));
        emergency.map.set_fire(23, 23, 2);
        emergency.step(&[]);
        assert_eq!(emergency.frost(false)[13], 0);
        refused.step(&[Command::Frost {
            action: 3,
            pawn: 0,
            job: 0,
        }]);
        s.step(&[]);
        for _ in 1..7200 {
            s.step(&[]);
            refused.step(&[])
        }
        assert_eq!(s.frost(false)[0], 4);
        assert_eq!(refused.frost(false)[0], 3);
        refused.tail.frost.as_mut().unwrap().choice = 4;
        assert_eq!(s.snapshot(), refused.snapshot());
    }

    #[test]
    #[ignore = "campagne de nuits en release"]
    fn compare_nights() {
        for k in [1, 30] {
            for biome in [Biome::TemperateForest, Biome::Tundra, Biome::Desert] {
                for seed in 1..=3 {
                    let mut s = scene(seed, k, biome);
                    let mut frequency = 0;
                    let climate = match biome {
                        Biome::Tundra => Climate::new(-50, 180),
                        Biome::Desert => Climate::new(280, 80),
                        _ => Climate::default(),
                    };
                    for day in 0..climate::YEAR_DAYS {
                        let mut sample = s.clone();
                        sample.set_climate(climate);
                        sample.set_calendar(day);
                        sample.step(&[]);
                        frequency += usize::from(sample.tail.frost.is_some());
                    }
                    println!("frequency {k} {biome:?} {seed} {frequency}");

                    s.step(&[]);
                    let [cut, herd] = orders(&s);
                    for (action, commands) in [
                        vec![],
                        vec![cut],
                        vec![herd],
                        vec![Command::Frost {
                            action: 3,
                            pawn: 0,
                            job: 0,
                        }],
                    ]
                    .into_iter()
                    .enumerate()
                    {
                        let mut a = s.clone();
                        a.step(&commands);
                        for _ in 1..7200 * k {
                            a.step(&[])
                        }
                        let r = a.frost(false);
                        println!(
                            "night {k} {biome:?} {seed} {action} {} {} {} {} {}",
                            r[9],
                            r[10],
                            r[11],
                            r[12],
                            a.snapshot().len()
                        );
                    }
                }
            }
        }
    }
}
