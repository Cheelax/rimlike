//! La réponse aux trois éclats. Ni tirage, ni emprunt de la file des récits.
use super::{Beacon, Job, Sim, Weather};
use crate::path::{Tile, Walker};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[repr(u8)]
enum Stage {
    Approach,
    Waiting,
    Shutter,
    Outbound,
    Alone,
    Together,
    Flashes,
    Escort,
    Refused,
    Silence,
    Interrupted,
}
use Stage::*;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Crossing {
    stage: Stage,
    storm: bool,
    pub(super) route: Vec<Tile>,
    index: usize,
    due: u64,
    lead: u32,
    echo: String,
}

const EFFORT: u32 = 80_000;

impl Sim {
    pub(super) fn start_crossing(&mut self, b: Beacon) {
        let (w, h) = (self.map.width() - 1, self.map.height() - 1);
        let (x, y) = b.at;
        let mut edges = Vec::new();
        for d in 0..=4 {
            for a in [x.saturating_sub(d), (x + d).min(w)] {
                edges.extend([(a, 0), (a, h)]);
            }
            for a in [y.saturating_sub(d), (y + d).min(h)] {
                edges.extend([(0, a), (w, a)]);
            }
        }
        edges.sort_unstable_by_key(|&p| (crate::map::chebyshev(p, b.at), p));
        edges.dedup();
        for p in edges
            .into_iter()
            .filter(|&(u, v)| self.map.passable(u, v) && self.map.fire_at(u, v) == 0)
            .take(4)
        {
            let Some(mut route) = self.aid_path(p, b.at) else {
                continue;
            };
            route.insert(0, (p.0 as u16, p.1 as u16));
            self.tail.crossing = Some(Crossing {
                stage: Approach,
                storm: self.weather == Weather::Storm,
                route,
                index: 0,
                due: self.tick + self.scaled64(600),
                lead: u32::MAX,
                echo: String::new(),
            });
            break;
        }
    }

    fn witness(&self, id: u32) -> Option<usize> {
        self.pawns
            .iter()
            .position(|p| p.id == id && p.is_colonist() && p.is_alive())
    }

    pub(super) fn crossing_row(&self, row: &mut Vec<u32>, routes: bool) {
        let c = self.tail.crossing.as_ref().unwrap();
        if c.stage == Approach {
            return;
        }
        let (x, y) = c.route[c.index];
        row.extend([
            c.stage as u32,
            x.into(),
            y.into(),
            c.due.saturating_sub(self.tick) as u32,
            u32::from(c.storm),
            c.lead,
        ]);
        if routes && c.stage == Waiting {
            let b = self.tail.beacon.unwrap();
            for id in [b.first, b.second] {
                let Some(i) = self.witness(id) else { continue };
                let p = &self.pawns[i];
                if !self.keeper(i, b) {
                    continue;
                }
                let estimate = |target| {
                    self.aid_path(p.tile(), target)
                        .and_then(|path| self.walk_ticks(&mut p.clone(), &path))
                        .unwrap_or(u32::MAX)
                };
                let mut guide = p.clone();
                let trip = self
                    .aid_path(p.tile(), (x.into(), y.into()))
                    .and_then(|path| {
                        let out = self.walk_ticks(&mut guide, &path)?;
                        Some(out + self.walk_ticks(&mut guide, &c.route[1..])?)
                    })
                    .unwrap_or(u32::MAX);
                row.extend([
                    id,
                    p.job.code() as u32,
                    p.rest / 10000,
                    if p.rest < EFFORT {
                        u32::MAX
                    } else {
                        estimate(b.at)
                    },
                    trip,
                    p.hunger / 10000,
                ]);
            }
        }
    }

    pub(super) fn order_crossing(&mut self, phase: u8, id: u32, job: u8, stop: bool) {
        let Some(c) = self.tail.crossing.as_ref() else {
            return;
        };
        if c.stage != Waiting || self.tick >= c.due {
            return;
        }
        if stop {
            self.finish_crossing(Refused);
            return;
        }
        let b = self.tail.beacon.unwrap();
        if ![b.first, b.second].contains(&id) {
            return;
        }
        let Some(i) = self.witness(id) else { return };
        let p = &self.pawns[i];
        if !self.keeper(i, b) || p.job.code() != i32::from(job) || phase == 8 && p.rest < EFFORT {
            return;
        }
        let (x, y) = c.route[0];
        let target = if phase == 8 {
            b.at
        } else {
            (x.into(), y.into())
        };
        let Some(path) = self.aid_path(p.tile(), target) else {
            return;
        };
        self.abandon_job(i);
        self.pawns[i].job = Job::Beacon;
        self.pawns[i].set_path(path);
        let c = self.tail.crossing.as_mut().unwrap();
        c.lead = id;
        c.stage = if phase == 8 { Shutter } else { Outbound };
        c.due = 0;
        let action = if phase == 8 {
            "retourne au volet pour répondre à Lise"
        } else {
            "va chercher Lise à la lisière"
        };
        self.signal(format!("{} {action}.", self.pawns[i].name));
    }

    fn finish_crossing(&mut self, stage: Stage) {
        let due = self.tick + self.scaled64(1800);
        let c = self.tail.crossing.as_mut().unwrap();
        c.stage = stage;
        c.due = due;
        let lead = c.lead;
        if let Some(i) = self
            .witness(lead)
            .filter(|&i| matches!(self.pawns[i].job, Job::Beacon))
        {
            self.abandon_job(i)
        }
        self.signal(
            match stage {
                Flashes => "Trois éclats en retour. Lise a trouvé le col seule.",
                Escort => "Deux silhouettes au col. Lise et son guide ont franchi le passage.",
                Refused => "On a refusé le passage. Lise rebrousse chemin.",
                Silence => "Sans réponse, Lise a repris la route de la vallée.",
                _ => "Le passage s’interrompt. Lise renonce au col.",
            }
            .into(),
        );
    }

    pub(super) fn check_crossing(&mut self, b: Beacon) {
        let Some(c) = self.tail.crossing.as_ref() else {
            return;
        };
        let stage = c.stage;
        if self.tick < c.due || !c.echo.is_empty() {
            return;
        }
        let sky = if c.storm {
            "dans l’orage"
        } else {
            "sous la pluie"
        };
        match stage {
            Approach => {
                let due = self.tick + self.scaled64(3600);
                let c = self.tail.crossing.as_mut().unwrap();
                c.stage = Waiting;
                c.due = due;
                self.signal(format!("À la lisière, Lise lève son miroir. « J’ai vu votre lampe {sky}. Où passe le sentier ? »"));
            }
            Waiting => self.finish_crossing(Silence),
            Alone => {
                let (x, y) = c.route[c.index + 1];
                if !self.map.passable_for(x.into(), y.into(), Walker::COLONIST)
                    || self.map.fire_at(x.into(), y.into()) != 0
                {
                    self.finish_crossing(Interrupted);
                    return;
                }
                let c = self.tail.crossing.as_mut().unwrap();
                c.index += 1;
                c.due = self.tick + 18;
                if c.index + 1 == c.route.len() {
                    self.finish_crossing(Flashes)
                }
            }
            Shutter | Outbound | Together => {
                let Some(i) = self.witness(c.lead).filter(|&i| {
                    !self.pawns[i].is_downed() && matches!(self.pawns[i].job, Job::Beacon)
                }) else {
                    self.finish_crossing(Interrupted);
                    return;
                };
                let p = &self.pawns[i];
                if stage == Together {
                    let index = (c.route.len() - 1).saturating_sub(p.path.len());
                    self.tail.crossing.as_mut().unwrap().index = index;
                }
                if self.map.fire_at(p.tile().0, p.tile().1) > 0
                    || !self.map.passable(p.tile().0, p.tile().1)
                {
                    self.finish_crossing(Interrupted);
                    return;
                }
                if p.is_moving() {
                    return;
                }
                if stage == Outbound {
                    let c = self.tail.crossing.as_mut().unwrap();
                    self.pawns[i].set_path(c.route[1..].to_vec());
                    c.stage = Together;
                    self.signal(format!(
                        "Lise range son miroir et emboîte le pas à {}.",
                        self.pawns[i].name
                    ));
                } else if stage == Shutter {
                    if p.rest < EFFORT {
                        self.finish_crossing(Interrupted);
                        return;
                    }
                    self.pawns[i].rest -= EFFORT;
                    self.abandon_job(i);
                    let c = self.tail.crossing.as_mut().unwrap();
                    c.stage = Alone;
                    c.due = self.tick + 18;
                    self.signal(format!("{} fait jouer le lourd volet trois fois (−8 points de repos). Lise s’engage seule.",self.pawns[i].name));
                } else {
                    self.finish_crossing(Escort)
                }
            }
            _ => {
                let names = [b.first, b.second]
                    .into_iter()
                    .filter_map(|id| self.witness(id))
                    .map(|i| self.pawns[i].name.as_str())
                    .collect::<Vec<_>>();
                let who = match names.as_slice() {
                    [a, z] => format!("{a} et {z} se rappellent"),
                    [a] => format!("{a} se souvient du jour où le duo a allumé"),
                    _ => "Le carnet garde la trace de".into(),
                };
                let detail = match stage {
                    Flashes => "Trois éclats ont suffi pour que Lise trouve sa voie.",
                    Escort => "Au retour, les pas de Lise se confondaient avec ceux du guide.",
                    Refused => "Ce jour-là, on a dit non à Lise.",
                    Silence => "La question de Lise est restée en suspens.",
                    _ => "Lise n’a jamais atteint le col.",
                };
                let text = format!("{who} la lampe {sky}. {detail}");
                self.tail.crossing.as_mut().unwrap().echo = text.clone();
                self.signal(text);
            }
        }
    }

    pub(crate) fn crossing_notes(&self, lines: &mut Vec<String>) {
        if let Some(c) = self.tail.crossing.as_ref().filter(|c| !c.echo.is_empty()) {
            let b = self.tail.beacon.unwrap();
            for id in [b.first, b.second] {
                if self.witness(id).is_some() {
                    lines.extend([format!("p{id}"), c.echo.clone()]);
                }
            }
        }
    }
}
