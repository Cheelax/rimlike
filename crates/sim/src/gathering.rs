//! Une destination de flânerie, après les métiers et la conversation spontanée.
use crate::{
    Feature, Job, Sim,
    map::chebyshev,
    path::{Tile, Walker},
};
use serde::{Deserialize, Serialize};

type Point = (u32, u32);

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Gathering {
    at: Point,
    fire: bool,
    walks: Vec<Walk>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Walk {
    id: u32,
    tick: u64,
    path: Vec<Tile>,
}

impl Sim {
    pub fn can_gather(&self, x: u32, y: u32) -> bool {
        self.map.in_bounds(x as i32, y as i32)
            && self.map.fire_at(x, y) == 0
            && match self.map.feature(x, y) {
                Feature::Campfire => true,
                Feature::None => self.map.passable_for(x, y, Walker::COLONIST),
                _ => false,
            }
    }

    pub(super) fn set_gathering(&mut self, point: Option<Point>) {
        let Some((x, y)) = point else {
            self.tail.gathering = None;
            return;
        };
        if self.can_gather(x, y) && self.tail.gathering.as_ref().is_none_or(|g| g.at != (x, y)) {
            self.tail.gathering = Some(Gathering {
                at: (x, y),
                fire: self.map.feature(x, y) == Feature::Campfire,
                walks: vec![],
            });
        }
    }

    pub(super) fn refresh_gathering(&mut self) {
        let Some(g) = &self.tail.gathering else {
            return;
        };
        let (x, y) = g.at;
        if !self.can_gather(x, y) || g.fire != (self.map.feature(x, y) == Feature::Campfire) {
            self.tail.gathering = None;
        } else if let Some(g) = &mut self.tail.gathering {
            g.walks.retain(|w| {
                w.tick == self.tick
                    && !w.path.is_empty()
                    && self
                        .pawns
                        .iter()
                        .any(|p| p.id == w.id && p.is_alive() && matches!(p.job, Job::Idle))
            });
        }
    }

    /// Coordonnées puis identifiants des colons présents, activité quelconque.
    pub fn gathering(&self) -> Vec<u32> {
        let Some(g) = &self.tail.gathering else {
            return vec![];
        };
        let mut result = vec![g.at.0, g.at.1];
        result.extend(
            self.pawns
                .iter()
                .filter(|p| p.is_colonist() && p.is_alive() && chebyshev(p.tile(), g.at) <= 1)
                .map(|p| p.id),
        );
        result
    }

    pub(super) fn join_gathering(&mut self, i: usize) -> bool {
        let Some(g) = &self.tail.gathering else {
            return false;
        };
        let p = &self.pawns[i];
        let id = p.id;
        let from = p.tile();
        let at = g.at;
        let idle = p.idle_ticks.saturating_add(1);
        self.pawns[i].idle_ticks = idle;
        if idle < 90
            || chebyshev(from, at) <= 1
            || self.pawns[i].is_hungry()
            || self.pawns[i].sick
            || self.map.fire_count() != 0
            || self.raider_alive()
            || !self.can_gather(at.0, at.1)
            || g.fire != (self.map.feature(at.0, at.1) == Feature::Campfire)
        {
            return true;
        }
        // Garder Idle pour reconsidérer les besoins et tout ordre à chaque pas.
        // Un trajet interrompu disparaît en fin de tick, sans toucher au chemin de travail.
        let index = if let Some(index) = g.walks.iter().position(|w| w.id == id) {
            index
        } else {
            if (self.tick + u64::from(id)) % 120 != 0 {
                return true;
            }
            let Some(mut path) = self.colonist_adjacent(from, at) else {
                return true;
            };
            path.reverse();
            let g = self.tail.gathering.as_mut().unwrap();
            g.walks.push(Walk {
                id,
                tick: self.tick,
                path,
            });
            g.walks.len() - 1
        };
        let walker = self.work_walker(from);
        let walk = &mut self.tail.gathering.as_mut().unwrap().walks[index];
        if let Some(&(x, y)) = walk.path.last() {
            let next = (u32::from(x), u32::from(y));
            if chebyshev(from, next) <= 1
                && self.map.in_bounds(next.0 as i32, next.1 as i32)
                && self.map.passable_for(next.0, next.1, walker)
            {
                let p = &mut self.pawns[i];
                std::mem::swap(&mut p.path, &mut walk.path);
                p.advance(&self.map);
                std::mem::swap(&mut p.path, &mut walk.path);
                walk.tick = self.tick;
            }
        }
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Command::SetGathering as Place, Faction, testmap::map_from};

    fn camp() -> Sim {
        let mut s = Sim::from_map(1, map_from(&["....................."; 7]));
        s.pawns.clear();
        s.spawn_pawn(1, 3, Faction::Colony);
        s.map.set_feature(10, 3, Feature::Campfire);
        s
    }

    #[test]
    fn idle_neighbors_meet_without_a_dialogue_order() {
        let mut s = camp();
        s.spawn_pawn(19, 3, Faction::Colony);
        let a = s.pawns[0].id;
        let b = s.pawns[1].id;
        s.step(&[Place(Some((10, 3)))]);
        for _ in 0..130 {
            s.step(&[]);
        }
        assert!(!s.tail.gathering.as_ref().unwrap().walks.is_empty());
        let mut copy = Sim::restore(&s.snapshot()).unwrap();
        for _ in 0..500 {
            s.step(&[]);
            copy.step(&[]);
        }
        assert_eq!(copy.snapshot(), s.snapshot());
        assert!(s.pawns[0].last_chat_with(b) > 0);
        assert_eq!(s.gathering(), vec![10, 3, a, b]);
    }

    #[test]
    fn last_valid_order_wins_and_destroyed_fire_is_forgotten() {
        let mut s = camp();
        let mut old = Sim::restore(&s.snapshot()).unwrap();
        s.step(&[Place(Some((2, 2))), Place(None)]);
        old.step(&[]);
        assert_eq!(s.snapshot(), old.snapshot());
        s.step(&[
            Place(Some((4, 2))),
            Place(Some((10, 3))),
            Place(Some((u32::MAX, 0))),
        ]);
        assert_eq!(s.gathering(), [10, 3]);
        s.map.set_feature(10, 3, Feature::None);
        s.step(&[]);
        assert!(s.gathering().is_empty());
    }

    #[test]
    fn closed_route_then_interrupted_by_sleep() {
        let mut s = camp();
        for y in 0..7 {
            s.map.set_feature(5, y, Feature::WallStone);
        }
        s.step(&[Place(Some((10, 3)))]);
        for _ in 0..400 {
            s.step(&[]);
        }
        assert_eq!(s.pawns[0].tile(), (1, 3));
        s.map.set_feature(5, 3, Feature::None);
        for _ in 0..120 {
            s.step(&[]);
        }
        assert_ne!(s.pawns[0].tile(), (1, 3));
        s.pawns[0].rest = 1;
        s.step(&[]);
        assert!(matches!(s.pawns[0].job, Job::Sleep { .. }));
        assert!(s.tail.gathering.unwrap().walks.is_empty());
    }

    #[test]
    fn ordered_work_interrupts_walk_even_between_retries() {
        let mut s = camp();
        s.map.set_feature(1, 1, Feature::Tree);
        s.step(&[Place(Some((10, 3)))]);
        for _ in 0..130 {
            s.step(&[]);
        }
        assert!(!s.tail.gathering.as_ref().unwrap().walks.is_empty());
        s.step(&[crate::Command::Designate {
            kind: crate::Designation::Chop,
            x0: 1,
            y0: 1,
            x1: 1,
            y1: 1,
        }]);
        assert!(matches!(s.pawns[0].job, Job::Work { .. }));
        assert!(s.tail.gathering.unwrap().walks.is_empty());
    }

    #[test]
    fn fire_and_new_obstacle_cancel_current_walk() {
        let mut s = camp();
        s.step(&[Place(Some((10, 3)))]);
        for _ in 0..130 {
            s.step(&[]);
        }
        let mut blocked = Sim::restore(&s.snapshot()).unwrap();
        let &(x, y) = blocked.tail.gathering.as_ref().unwrap().walks[0]
            .path
            .last()
            .unwrap();
        blocked
            .map
            .set_feature(x.into(), y.into(), Feature::WallStone);
        let before = (blocked.pawns[0].x, blocked.pawns[0].y);
        blocked.step(&[]);
        assert_eq!((blocked.pawns[0].x, blocked.pawns[0].y), before);
        assert!(blocked.tail.gathering.unwrap().walks.is_empty());
        s.map.set_fire(10, 3, 2);
        s.step(&[]);
        assert!(s.gathering().is_empty());
    }

    #[test]
    fn no_departure_during_danger_or_hunger() {
        let mut s = camp();
        s.set_gathering(Some((10, 3)));
        s.pawns[0].idle_ticks = 100;
        s.tick = 120 - u64::from(s.pawns[0].id);
        s.pawns[0].hunger = 1;
        s.join_gathering(0);
        assert!(s.tail.gathering.as_ref().unwrap().walks.is_empty());
        s.pawns[0].hunger = 900000;
        s.spawn_pawn(20, 0, Faction::Raider);
        s.join_gathering(0);
        assert!(s.tail.gathering.unwrap().walks.is_empty());
    }
}
