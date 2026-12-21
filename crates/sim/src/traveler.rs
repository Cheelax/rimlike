//! Le foulard rouge. Rencontre unique, sans tirage sur le flux du monde.
use crate::{DayScale, EventKind, Feature, ItemKind, Job, Pawn, Sim, Trait, map::chebyshev, path};
use serde::{
    Deserialize, Serialize,
    de::{SeqAccess, Visitor},
};

const ARRIVAL: u64 = 19_800;
const END: u64 = ARRIVAL + 7200;
type Point = (u32, u32);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
enum Stage {
    Waiting,
    Fetch,
    Shelter,
    Trail,
    Hosted,
    Treated,
    Gone,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Encounter {
    stage: Stage,
    scout: String,
    lead: Option<u32>,
    helper: Option<u32>,
    healer: String,
    partner: String,
    position: Point,
    camp: Point,
    work: u32,
}

/// Ancienne fin de snapshot (échelle seule, implicite à 1) tant qu'il n'y a
/// aucune rencontre. Le marqueur réserve une suite obligatoire, même à K=1.
/// Le même décodage sert à postcard, au processus natif et au WASM.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct Tail {
    pub scale: DayScale,
    pub encounter: Option<Encounter>,
}
const MARKER: u32 = 0x5246;
impl Serialize for Tail {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        match &self.encounter {
            None => self.scale.serialize(s),
            Some(e) => (MARKER, (self.scale.get(), e)).serialize(s),
        }
    }
}
impl<'de> Deserialize<'de> for Tail {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct ReadTail;
        impl<'de> Visitor<'de> for ReadTail {
            type Value = Tail;
            fn expecting(&self, f: &mut core::fmt::Formatter) -> core::fmt::Result {
                f.write_str("échelle et rencontre")
            }
            fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Tail, A::Error> {
                let tag = seq.next_element::<u32>().ok().flatten().unwrap_or(1);
                if tag != MARKER {
                    return Ok(Tail {
                        scale: DayScale::new(tag),
                        encounter: None,
                    });
                }
                let (k, e) = seq
                    .next_element::<(u32, Encounter)>()?
                    .ok_or_else(|| serde::de::Error::custom("rencontre absente"))?;
                Ok(Tail {
                    scale: DayScale::new(k),
                    encounter: Some(e),
                })
            }
        }
        d.deserialize_tuple(2, ReadTail)
    }
}

fn available(p: &Pawn) -> bool {
    p.is_colonist()
        && p.is_alive()
        && !p.is_downed()
        && !matches!(p.job, Job::Break { .. } | Job::AidTraveler)
}

fn bonus(p: &Pawn) -> Option<Trait> {
    [Trait::Sociable, Trait::Industrious, Trait::Tough]
        .into_iter()
        .find(|t| p.has_trait(*t))
}

fn rate(p: &Pawn) -> u32 {
    2 + u32::from(bonus(p).is_some())
}

const CAMP: u32 = 3600;
const TRAIL: u32 = 1440;

impl Encounter {
    fn target(&self) -> Point {
        match self.stage {
            Stage::Fetch | Stage::Shelter => self.camp,
            _ => self.position,
        }
    }
    fn total(&self) -> u32 {
        if matches!(self.stage, Stage::Trail | Stage::Treated) {
            TRAIL
        } else {
            CAMP
        }
    }
    fn finished(&self) -> bool {
        matches!(self.stage, Stage::Hosted | Stage::Treated | Stage::Gone)
    }
}

impl Sim {
    fn discover(&mut self) -> Option<Encounter> {
        let center = (self.map.width() / 2, self.map.height() / 2);
        let camp = self.map.nearest_passable(center.0, center.1)?;
        // Anneau borné autour du camp, côté choisi par la composition du groupe.
        let first = self.pawns.iter().find(|p| available(p))?;
        let r = 12
            .min(center.0.saturating_sub(1))
            .min(center.1.saturating_sub(1));
        let (x, y) = center;
        let mut sites = [
            (x - r, y),
            (x + r, y),
            (x, y - r),
            (x, y + r),
            (x - r, y - r),
            (x + r, y + r),
            (x - r, y + r),
            (x + r, y - r),
        ];
        sites.rotate_left(first.name.bytes().map(usize::from).sum::<usize>() % 8);
        let position = sites
            .into_iter()
            .find(|&pt| {
                self.map.feature(pt.0, pt.1) == Feature::None
                    && path::find_path_for(&self.map, camp, pt, path::Walker::COLONIST).is_some()
            })
            .or_else(|| {
                path::find_path_for(&self.map, first.tile(), camp, path::Walker::COLONIST)
                    .map(|_| first.tile())
            })?;
        let mut scouts: Vec<_> = self.pawns.iter().filter(|p| available(p)).collect();
        scouts.sort_by_key(|p| (chebyshev(p.tile(), position), p.tile(), p.id));
        let p = scouts.into_iter().find(|p| {
            path::find_path_for(&self.map, p.tile(), position, path::Walker::COLONIST).is_some()
        })?;
        let scout = p.name.clone();
        self.push_event(EventKind::TravelerSeen, p.id);
        Some(Encounter {
            stage: Stage::Waiting,
            scout,
            lead: None,
            helper: None,
            healer: String::new(),
            partner: String::new(),
            position,
            camp,
            work: 0,
        })
    }

    fn send_aid(&mut self, i: usize, to: Point) -> bool {
        let Some(route) =
            path::find_path_for(&self.map, self.pawns[i].tile(), to, path::Walker::COLONIST)
        else {
            return false;
        };
        self.abandon_job(i);
        self.pawns[i].set_path(route);
        self.pawns[i].job = Job::AidTraveler;
        true
    }

    pub(super) fn aid_traveler(&mut self, action: u8, id: u32) {
        let Some(e) = &self.tail.encounter else {
            return;
        };
        if e.finished() || action > 2 {
            return;
        }
        let Some(i) = self.pawns.iter().position(|p| p.id == id && available(p)) else {
            return;
        };
        let extra = action == 2;
        if extra {
            if e.lead.is_none() || e.helper.is_some() {
                return;
            }
        } else if e.lead.is_some() || self.tick >= END || !matches!(e.stage, Stage::Waiting) {
            return;
        }
        let dest = if extra { e.target() } else { e.position };
        if !self.send_aid(i, dest) {
            return;
        }
        let e = self.tail.encounter.as_mut().unwrap();
        if extra {
            e.helper = Some(id);
            self.push_event(EventKind::TravelerHelp, id);
        } else {
            e.stage = if action == 0 {
                Stage::Fetch
            } else {
                Stage::Trail
            };
            e.lead = Some(id);
            e.healer.clone_from(&self.pawns[i].name);
        }
    }

    fn aid_index(&self, id: Option<u32>) -> Option<usize> {
        self.pawns.iter().position(|p| {
            Some(p.id) == id && p.job == Job::AidTraveler && p.is_alive() && !p.is_downed()
        })
    }

    fn release_aid(&mut self, e: &Encounter) {
        for id in [e.lead, e.helper].into_iter().flatten() {
            if let Some(i) = self.aid_index(Some(id)) {
                self.abandon_job(i)
            }
        }
    }

    #[inline]
    pub(super) fn tick_traveler(&mut self) {
        if self.tick == ARRIVAL && self.tail.encounter.is_none() {
            self.tail.encounter = self.discover()
        }
        if self.tail.encounter.as_ref().is_none_or(Encounter::finished) {
            return;
        }
        let mut e = self.tail.encounter.take().unwrap();
        self.progress_aid(&mut e);
        self.tail.encounter = Some(e);
    }

    fn progress_aid(&mut self, e: &mut Encounter) {
        if e.lead.is_none() {
            if self.tick >= END {
                e.stage = Stage::Gone;
                self.push_event(EventKind::TravelerLeft, 0);
            }
            return;
        }
        // Si le renfort a été réaffecté avant de contribuer, libérer sa place.
        if e.helper.is_some() && e.partner.is_empty() && self.aid_index(e.helper).is_none() {
            e.helper = None;
        }
        if let Some(i) = self.aid_index(e.lead) {
            let p = &self.pawns[i];
            if e.stage == Stage::Shelter {
                e.position = p.tile()
            }
            if p.is_moving() {
                return;
            }
            if e.stage == Stage::Fetch && p.tile() == e.position && self.send_aid(i, e.camp) {
                e.stage = Stage::Shelter;
                return;
            }
            let p = &self.pawns[i];
            if e.stage != Stage::Fetch
                && p.tile() == e.target()
                && self.map.fire_at(p.tile().0, p.tile().1) == 0
            {
                e.work += rate(p);
                if let Some(j) = self.aid_index(e.helper) {
                    let other = &self.pawns[j];
                    if !other.is_moving() && other.tile() == e.target() {
                        e.work += rate(other);
                        if e.partner.is_empty() {
                            e.partner.clone_from(&other.name)
                        }
                    }
                }
                if e.work >= e.total() {
                    let hosted = e.stage == Stage::Shelter;
                    let (kind, n, event) = if hosted {
                        (ItemKind::Bow, 1, EventKind::TravelerHosted)
                    } else {
                        (ItemKind::Meal, 3, EventKind::TravelerBandaged)
                    };
                    e.stage = if hosted {
                        Stage::Hosted
                    } else {
                        Stage::Treated
                    };
                    self.spawn_item(kind, n, e.position.0, e.position.1);
                    self.push_event(event, e.lead.unwrap());
                    self.release_aid(e);
                }
                return;
            }
        }
        // Un autre ordre, un mur ou une blessure peut interrompre les secours.
        self.release_aid(e);
        self.push_event(EventKind::TravelerInterrupted, e.lead.unwrap());
        e.stage = Stage::Waiting;
        e.lead = None;
        e.helper = None;
        e.work = 0;
        e.partner.clear();
    }

    /// Vue de lecture, indépendante des noms encore présents sur la carte.
    pub fn traveler(&self) -> Vec<u32> {
        let Some(e) = &self.tail.encounter else {
            return vec![];
        };
        let mut data = vec![
            e.stage as u32,
            e.position.0,
            e.position.1,
            END.saturating_sub(self.tick) as u32,
            e.work,
            e.total(),
            u32::from(e.helper.is_some()),
            e.camp.0,
            e.camp.1,
            e.lead.unwrap_or(u32::MAX),
        ];
        if !e.finished() && e.helper.is_none() {
            for p in self.pawns.iter().filter(|p| available(p)) {
                let second = 60 * rate(p);
                data.extend([
                    p.id,
                    bonus(p).map_or(0, |t| t as u32 + 1),
                    CAMP / second,
                    TRAIL / second,
                ]);
            }
        }
        data
    }

    pub fn traveler_name(&self, slot: u8) -> &str {
        let Some(e) = &self.tail.encounter else {
            return "";
        };
        match slot {
            0 => &e.scout,
            1 => &e.healer,
            2 => &e.partner,
            _ => "",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Biome, Command};

    fn meet(biome: Biome, k: u32) -> Sim {
        let mut s = Sim::new_scaled(42, 128, 128, biome, k);
        for _ in 0..ARRIVAL {
            s.step(&[])
        }
        assert!(s.traveler().is_empty());
        s.step(&[]);
        assert_eq!(s.traveler()[0], 0);
        s
    }

    #[test]
    fn both_routes_resume_once_with_ordered_competition() {
        for biome in [Biome::TemperateForest, Biome::Desert] {
            for action in [0, 1] {
                let mut s = meet(biome, 1);
                let d = s.traveler();
                let pawn = d[10];
                let helper = d[14];
                let order = Command::AidTraveler { action, pawn };
                s.step(&[
                    order.clone(),
                    Command::AidTraveler {
                        action: 1 - action,
                        pawn: helper,
                    },
                    Command::AidTraveler {
                        action: 2,
                        pawn: helper,
                    },
                ]);
                for _ in 0..200 {
                    s.step(&[])
                }
                let bytes = s.snapshot();
                assert!(Sim::restore(&bytes[..bytes.len() - 1]).is_err());
                let mut b = Sim::restore(&bytes).unwrap();
                for _ in 0..5200 {
                    s.step(&[]);
                    b.step(&[])
                }
                assert_eq!(s.state_hash(), b.state_hash());
                assert_eq!(
                    s.traveler()[0],
                    4 + u32::from(action),
                    "{biome:?} {:?}",
                    s.traveler()
                );
                assert!(!s.traveler_name(2).is_empty());
                s.step(&[order]);
                assert_eq!(
                    s.events
                        .iter()
                        .filter(|e| matches!(
                            e.kind,
                            EventKind::TravelerHosted | EventKind::TravelerBandaged
                        ))
                        .count(),
                    1
                );
                assert!(!s.pawns.iter().any(|p| p.job == Job::AidTraveler));
            }
        }
    }

    #[test]
    fn slow_world_expires_without_taking_a_worker() {
        let mut s = meet(Biome::TemperateForest, 30);
        s = Sim::restore(&s.snapshot()).unwrap();
        assert_eq!(s.day_scale(), 30);
        for _ in 0..7200 {
            s.step(&[])
        }
        assert_eq!(s.traveler()[0], 6);
        assert!(s.traveler_name(1).is_empty());
        assert_eq!(s.events.last().unwrap().kind, EventKind::TravelerLeft);
    }

    #[test]
    fn released_helper_can_be_replaced() {
        let mut s = meet(Biome::Desert, 1);
        let d = s.traveler();
        s.step(&[
            Command::AidTraveler {
                action: 0,
                pawn: d[10],
            },
            Command::AidTraveler {
                action: 2,
                pawn: d[14],
            },
        ]);
        assert_eq!(s.traveler()[6], 1);
        let (x, y) = s.pawns.iter().find(|p| p.id == d[14]).unwrap().tile();
        s.step(&[Command::MoveTo { pawn: d[14], x, y }]);
        assert_eq!(s.traveler()[6], 0);
        s.step(&[Command::AidTraveler {
            action: 2,
            pawn: d[18],
        }]);
        assert_eq!(s.traveler()[6], 1);
    }

    #[test]
    fn interruption_and_character() {
        let mut s = meet(Biome::TemperateForest, 1);
        let id = s.traveler()[10];
        let p = s.pawns.iter_mut().find(|p| p.id == id).unwrap();
        p.traits = [Some(Trait::Sociable), None];
        let (x, y) = p.tile();
        assert_eq!(&s.traveler()[12..14], &[20, 8]);
        s.step(&[Command::AidTraveler {
            action: 1,
            pawn: id,
        }]);
        s.step(&[Command::MoveTo { pawn: id, x, y }]);
        assert_eq!(s.traveler()[0], 0);
    }
}
