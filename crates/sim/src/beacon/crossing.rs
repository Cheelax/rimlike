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
    Relay,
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
    // Sérialisé par Tail avec la fin 0x5254, pour conserver la lecture de 0x5253.
    #[serde(skip)]
    pub(crate) incident: Option<Incident>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Incident {
    guide: u32,
    cause: Cause,
    failure: Option<Cause>,
    flashed: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
enum Cause {
    Crisis = 1,
    Hunger,
    Danger,
    Fire,
    Route,
    Order,
    Rest,
    Lost,
    Timeout,
    Other,
}
impl Cause {
    fn label(self) -> &'static str {
        match self {
            Self::Crisis => "crise de nerfs",
            Self::Hunger => "repas urgent",
            Self::Danger => "alerte au camp",
            Self::Fire => "incendie",
            Self::Route => "chemin coupé",
            Self::Order => "nouvel ordre",
            Self::Rest => "repos insuffisant",
            Self::Lost => "gardien hors de combat",
            Self::Timeout => "délai écoulé",
            Self::Other => "changement de tâche",
        }
    }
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
                incident: None,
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
        if let Some(a) = c.incident {
            row.extend([a.cause as u32, a.guide, a.failure.map_or(0, |f| f as u32)]);
        }
        if routes && matches!(c.stage, Waiting | Relay) {
            let b = self.tail.beacon.unwrap();
            let clear = self.clear_trail(c);
            for id in [b.first, b.second] {
                let Some(i) = self.witness(id) else { continue };
                let p = &self.pawns[i];
                if id == c.lead || !self.keeper(i, b) {
                    continue;
                }
                let estimate = |target| {
                    self.aid_path(p.tile(), target)
                        .and_then(|path| self.walk_ticks(&mut p.clone(), &path))
                        .unwrap_or(u32::MAX)
                };
                let mut guide = p.clone();
                let trip = if c.stage == Relay {
                    u32::MAX
                } else {
                    self.aid_path(p.tile(), (x.into(), y.into()))
                        .and_then(|path| {
                            let out = self.walk_ticks(&mut guide, &path)?;
                            Some(out + self.walk_ticks(&mut guide, &c.route[1..])?)
                        })
                        .unwrap_or(u32::MAX)
                };
                let lamp = estimate(b.at);
                let lamp_risk = if lamp == u32::MAX {
                    0
                } else {
                    let steps = self.beacon_needs_steps(lamp.max(1));
                    let tired = p
                        .rest
                        .saturating_sub(crate::pawn::REST_DECAY.saturating_mul(steps))
                        < EFFORT;
                    self.beacon_risks(p, lamp.max(1))
                        | (u32::from(tired) << 4)
                        | (u32::from(!clear) << 3)
                };
                row.extend([
                    id,
                    p.job.code() as u32,
                    p.rest / 10000,
                    if p.rest < EFFORT
                        || c.stage == Relay
                            && (self.tick + u64::from(lamp.max(1)) > c.due || !clear)
                    {
                        u32::MAX
                    } else {
                        lamp
                    },
                    trip,
                    p.hunger / 10000,
                    if trip == u32::MAX {
                        0
                    } else {
                        self.beacon_risks(p, trip) | (u32::from(!clear) << 3)
                    },
                    lamp_risk,
                ]);
            }
        }
    }

    fn clear_trail(&self, c: &Crossing) -> bool {
        c.route[c.index..].iter().all(|&(x, y)| {
            self.map.passable_for(x.into(), y.into(), Walker::COLONIST)
                && self.map.fire_at(x.into(), y.into()) == 0
        })
    }

    pub(super) fn order_crossing(&mut self, phase: u8, id: u32, job: u8, stop: bool) {
        let Some(c) = self.tail.crossing.as_ref() else {
            return;
        };
        let relay = phase == 10;
        if c.stage != (if relay { Relay } else { Waiting }) || self.tick >= c.due {
            return;
        }
        if stop {
            self.finish_crossing(Refused);
            return;
        }
        let b = self.tail.beacon.unwrap();
        if id == c.lead || ![b.first, b.second].contains(&id) {
            return;
        }
        let Some(i) = self.witness(id) else { return };
        let p = &self.pawns[i];
        if !self.keeper(i, b) || p.job.code() != i32::from(job) || phase != 9 && p.rest < EFFORT {
            return;
        }
        let (x, y) = c.route[0];
        let target = if phase != 9 {
            b.at
        } else {
            (x.into(), y.into())
        };
        let Some(path) = self.aid_path(p.tile(), target) else {
            return;
        };
        if relay
            && (!self.clear_trail(c)
                || self
                    .walk_ticks(&mut p.clone(), &path)
                    .is_none_or(|n| self.tick + u64::from(n.max(1)) > c.due))
        {
            return;
        }
        self.abandon_job(i);
        self.pawns[i].job = Job::Beacon;
        self.pawns[i].set_path(path);
        let c = self.tail.crossing.as_mut().unwrap();
        c.lead = id;
        c.stage = if phase != 9 { Shutter } else { Outbound };
        // La marche du guide peut durer plus longtemps que la fenêtre de relais.
        // Le volet initial reste sans échéance après le départ.
        if phase == 8 {
            c.due = 0;
        }
        let action = if relay {
            "prend le relais au volet pour Lise"
        } else if phase != 9 {
            "retourne au volet pour répondre à Lise"
        } else {
            "va chercher Lise à la lisière"
        };
        self.signal(format!("{} {action}.", self.pawns[i].name));
    }

    fn interrupt_crossing(&mut self, cause: Cause) {
        let c = self.tail.crossing.as_ref().unwrap();
        let lead = c.lead;
        let guide = matches!(c.stage, Outbound | Together);
        let b = self.tail.beacon.unwrap();
        let other = if lead == b.first { b.second } else { b.first };
        let relay =
            guide && self.tick + 1 < c.due && self.witness(other).is_some() && self.clear_trail(c);
        let c = self.tail.crossing.as_mut().unwrap();
        if let Some(a) = &mut c.incident {
            a.failure = Some(cause)
        } else {
            c.incident = Some(Incident {
                guide: if guide { lead } else { u32::MAX },
                cause,
                failure: None,
                flashed: c.stage == Alone,
            });
        }
        if relay {
            c.stage = Relay;
        }
        if let Some(i) = self
            .witness(lead)
            .filter(|&i| matches!(self.pawns[i].job, Job::Beacon))
        {
            self.abandon_job(i)
        }
        let role = if guide {
            "Guide interrompu"
        } else {
            "Passage interrompu"
        };
        self.signal(format!(
            "{role} ({}){}.",
            cause.label(),
            if relay {
                " : Lise attend un signal du second gardien"
            } else {
                ""
            }
        ));
        if !relay {
            self.finish_crossing(Interrupted)
        }
    }

    fn finish_crossing(&mut self, stage: Stage) {
        let due = self.tick + self.scaled64(1800);
        let c = self.tail.crossing.as_mut().unwrap();
        c.stage = stage;
        c.due = due;
        let lead = c.lead;
        let relay = c.incident.is_some();
        if let Some(i) = self
            .witness(lead)
            .filter(|&i| matches!(self.pawns[i].job, Job::Beacon))
        {
            self.abandon_job(i)
        }
        self.signal(
            match stage {
                Refused if relay => "Le camp renonce au relais. Lise rebrousse chemin.",
                Silence if relay => "Le temps du relais est passé. Lise rebrousse chemin.",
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
        if !matches!(stage, Outbound | Together | Shutter) && self.tick < c.due
            || !c.echo.is_empty()
        {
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
            Waiting | Relay => self.finish_crossing(Silence),
            Alone => {
                let (x, y) = c.route[c.index + 1];
                if !self.map.passable_for(x.into(), y.into(), Walker::COLONIST)
                    || self.map.fire_at(x.into(), y.into()) != 0
                {
                    self.interrupt_crossing(if self.map.fire_at(x.into(), y.into()) != 0 {
                        Cause::Fire
                    } else {
                        Cause::Route
                    });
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
                if stage == Shutter && c.incident.is_some() && self.tick >= c.due {
                    self.interrupt_crossing(Cause::Timeout);
                    return;
                }
                let Some(i) = self.witness(c.lead).filter(|&i| !self.pawns[i].is_downed()) else {
                    self.interrupt_crossing(Cause::Lost);
                    return;
                };
                let p = &self.pawns[i];
                if !matches!(p.job, Job::Beacon) {
                    self.interrupt_crossing(match p.job {
                        Job::Break { .. } => Cause::Crisis,
                        Job::Eat { .. } | Job::AwaitMeal { .. } => Cause::Hunger,
                        Job::Defend { .. }
                        | Job::Attack { .. }
                        | Job::Retreat { .. }
                        | Job::Flee => Cause::Danger,
                        Job::Firefight { .. } => Cause::Fire,
                        Job::Move { manual: true } => Cause::Order,
                        Job::Idle if !self.clear_trail(c) => Cause::Route,
                        _ => Cause::Other,
                    });
                    return;
                }
                if stage == Together {
                    let index = (c.route.len() - 1).saturating_sub(p.path.len());
                    self.tail.crossing.as_mut().unwrap().index = index;
                }
                if self.map.fire_at(p.tile().0, p.tile().1) > 0
                    || !self.map.passable(p.tile().0, p.tile().1)
                {
                    self.interrupt_crossing(if self.map.fire_at(p.tile().0, p.tile().1) != 0 {
                        Cause::Fire
                    } else {
                        Cause::Route
                    });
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
                        self.interrupt_crossing(Cause::Rest);
                        return;
                    }
                    self.pawns[i].rest -= EFFORT;
                    self.abandon_job(i);
                    let c = self.tail.crossing.as_mut().unwrap();
                    if let Some(a) = &mut c.incident {
                        a.flashed = true;
                    }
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
                let detail = if let Some(a) = c.incident {
                    let name = |id| {
                        self.witness(id)
                            .map(|i| self.pawns[i].name.as_str())
                            .unwrap_or("le gardien")
                    };
                    let mut line = if a.guide != u32::MAX {
                        format!(
                            "Le guide ({}) a dû renoncer ({}).",
                            name(a.guide),
                            a.cause.label()
                        )
                    } else {
                        format!("Le passage a été interrompu ({}).", a.cause.label())
                    };
                    if a.flashed {
                        line.push_str(&format!(" Au volet, {} a signalé le chemin.", name(c.lead)));
                    }
                    if let Some(reason) = a.failure {
                        line.push_str(&format!(" Relais interrompu ({}).", reason.label()));
                    }
                    line.push_str(match stage {
                        Flashes => " Lise a gagné le col seule.",
                        Refused => " Le camp a refusé le relais.",
                        Silence => " Le délai du relais a expiré.",
                        _ => " Lise a rebroussé chemin.",
                    });
                    line
                } else {
                    detail.to_owned()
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
