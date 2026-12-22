//! Front régional. Une sortie achevée laisse un reçu que le relais vérifie
//! par rejeu avant de réduire le nombre de brandons chez le voisin.
use crate::{EventKind, Feature, Job, Sim, Terrain, Zone, path::Tile};

const WORK: u32 = 300;

fn mark(r: &mut [u8; 14], n: u8, x: u32, y: u32) {
    r[9] = n;
    r[10..12].copy_from_slice(&(x as u16).to_le_bytes());
    r[12..].copy_from_slice(&(y as u16).to_le_bytes());
}

impl Sim {
    fn strip(&self, x: u32, y: u32, wind: u8) -> Vec<(u32, u32)> {
        (-2..=2)
            .filter_map(|d| {
                let (a, b) = if wind % 2 == 0 {
                    (x as i32, y as i32 + d)
                } else {
                    (x as i32 + d, y as i32)
                };
                if !self.map.in_bounds(a, b) {
                    return None;
                }
                let (a, b) = (a as u32, b as u32);
                (self.map.feature(a, b) == Feature::None
                    && self.map.zone(a, b) == Zone::None
                    && self.map.get(a, b) == Terrain::Grass)
                    .then_some((a, b))
            })
            .collect()
    }

    fn firebreak_path(&self, from: (u32, u32), wind: u8) -> Option<Vec<Tile>> {
        let mut sites = Vec::new();
        for x in from.0.saturating_sub(8)..=(from.0 + 8).min(self.map.width() - 1) {
            for y in from.1.saturating_sub(8)..=(from.1 + 8).min(self.map.height() - 1) {
                let d = crate::map::chebyshev(from, (x, y));
                if d >= 2
                    && self.map.get(x, y) == Terrain::Grass
                    && self.map.feature(x, y) == Feature::None
                    && self.map.zone(x, y) == Zone::None
                    && self.strip(x, y, wind).len() >= 3
                {
                    sites.push((d, x, y));
                }
            }
        }
        sites.sort_unstable();
        sites.into_iter().take(6).find_map(|(_, x, y)| {
            crate::path::find_path_for(&self.map, from, (x, y), crate::path::Walker::COLONIST)
                .filter(|p| p.len() <= 12)
        })
    }

    /// Triplets de disponibilité puis trajet du volontaire demandé.
    pub fn prairie_plan(&self, id: u32, wind: u8) -> Vec<u32> {
        let roster = self.scouts();
        let mut result = vec![roster.len() as u32];
        for &(pawn, _, job, ready) in &roster {
            result.extend([pawn, job as u32, u32::from(ready)])
        }
        if roster.iter().any(|s| s.0 == id && s.3) {
            let from = self.pawns.iter().find(|p| p.id == id).unwrap().tile();
            if let Some(path) = self.firebreak_path(from, wind) {
                result.extend([from.0, from.1]);
                for (x, y) in path {
                    result.extend([x as u32, y as u32]);
                }
            }
        }
        result
    }

    pub(crate) fn prairie(&mut self, r: &mut [u8; 14], count: u8, id: u32) {
        let action = r[8];
        if action == 7 {
            self.embers(r, count.min(2));
            return;
        }
        let Some(i) = self.pawns.iter().position(|p| p.id == id) else {
            return;
        };
        let Some([via, post]) = self.lookout(&self.pawns[i]) else {
            return;
        };
        if action == 6 && self.livestock_count() != 0 {
            return;
        }
        if action == 5 {
            if self.livestock_count() == 0 {
                return;
            }
            for p in &mut self.pawns {
                if p.is_livestock() {
                    p.path.clear();
                    p.graze_at = self.tick;
                }
            }
        }
        let path = if action == 4 {
            let Some(path) = self.firebreak_path(self.pawns[i].tile(), r[0]) else {
                return;
            };
            path
        } else {
            vec![via, post]
        };
        let post = *path.last().unwrap();
        self.abandon_job(i);
        self.pawns[i].set_path(path);
        self.pawns[i].job = Job::Prairie {
            remaining: WORK,
            action,
            nonce: r[..8].try_into().unwrap(),
            post,
        };
    }

    pub(crate) fn tick_prairie(
        &mut self,
        i: usize,
        remaining: u32,
        action: u8,
        nonce: [u8; 8],
        post: Tile,
    ) {
        if self.unsafe_step(i)
            || remaining == 0
            || self.raider_alive()
            || self.map.fire_count() != 0
            || !self
                .tail
                .receipt
                .is_some_and(|r| r[..8] == nonce && r[8] == action)
        {
            self.abandon_job(i);
            return;
        }
        self.pawns[i].advance(&self.map);
        if remaining > 1 {
            self.pawns[i].job = Job::Prairie {
                remaining: remaining - 1,
                action,
                nonce,
                post,
            };
            return;
        }
        let (x, y) = self.pawns[i].tile();
        self.abandon_job(i);
        if (x, y) != (post.0.into(), post.1.into()) {
            return;
        }
        let mut n = 1;
        if action == 4 {
            let strip = self.strip(x, y, nonce[0]);
            if strip.len() < 3 {
                return;
            }
            n = strip.len() as u8;
            for (a, b) in strip {
                self.map.set_terrain(a, b, Terrain::Dirt)
            }
        } else if action == 5 {
            let Some(home) = self.colony_center() else {
                return;
            };
            n = self
                .pawns
                .iter()
                .filter(|p| {
                    p.is_livestock()
                        && p.is_alive()
                        && (self.map.room(p.tile().0, p.tile().1) != 0
                            || crate::map::chebyshev(p.tile(), home)
                                <= crate::livestock::LIVESTOCK_HUDDLE)
                })
                .count()
                .min(255) as u8;
        }
        mark(self.tail.receipt.as_mut().unwrap(), n, x, y);
    }

    fn embers(&mut self, r: &mut [u8; 14], limit: u8) {
        if limit == 0 || self.weather.is_wet() || self.map.fire_count() != 0 || self.raider_alive()
        {
            return;
        }
        let (w, h) = (self.map.width(), self.map.height());
        // Deux bandes courtes sur le bord au vent, sans ciblage du camp.
        for depth in 1..=2 {
            for j in 0..16 {
                let k = |size: u32| (size / 2 + j / 2).saturating_sub((j % 2) * j);
                let (x, y) = match r[0] % 4 {
                    0 => (depth, k(h)),
                    1 => (k(w), depth),
                    2 => (w - 1 - depth, k(h)),
                    _ => (k(w), h - 1 - depth),
                };
                if x >= w
                    || y >= h
                    || self.map.zone(x, y) != Zone::None
                    || !matches!(
                        self.map.feature(x, y),
                        Feature::None | Feature::Bush | Feature::BushUnripe
                    )
                    || self
                        .pawns
                        .iter()
                        .any(|p| crate::map::chebyshev(p.tile(), (x, y)) <= 3)
                    || self.items.iter().any(|s| s.x == x && s.y == y)
                {
                    continue;
                }
                if self.ignite(x, y) {
                    // Brandons en fin de combustion. Une propagation éventuelle
                    // retrouve la durée normale et le vent de la carte.
                    self.burning.last_mut().unwrap().ticks = crate::fire::FIRE_BURN_TICKS - 120;
                    mark(r, r[9] + 1, x, y);
                    if r[9] == limit {
                        break;
                    }
                }
            }
            if r[9] == limit {
                break;
            }
        }
        if r[9] > 0 {
            self.push_event(EventKind::FireStarted, 3)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Faction, Species, Weather};
    fn camp() -> Sim {
        let mut s = Sim::new(1, 32, 32);
        for x in 0..32 {
            for y in 0..32 {
                s.map.set_feature(x, y, Feature::None);
                s.map.set_terrain(x, y, Terrain::Grass);
            }
        }
        s
    }
    #[test]
    fn strip_restores_and_never_touches_crops() {
        let mut s = camp();
        let id = s.pawns[0].id;
        let (x, y) = *s
            .firebreak_path(s.pawns[0].tile(), 2)
            .unwrap()
            .last()
            .unwrap();
        s.map.set_zone(x.into(), u32::from(y) + 1, Zone::Growing);
        s.mutual_aid([2; 8], 4, 0, id);
        for _ in 0..120 {
            s.step(&[])
        }
        let mut b = Sim::restore(&s.snapshot()).unwrap();
        for _ in 120..WORK {
            s.step(&[]);
            b.step(&[])
        }
        assert_eq!(s.snapshot(), b.snapshot());
        assert_eq!(s.tail.receipt.unwrap()[9], 4);
        assert_eq!(s.map.get(x.into(), y.into()), Terrain::Dirt);
        assert_eq!(s.map.get(x.into(), u32::from(y) + 1), Terrain::Grass);
    }
    #[test]
    fn recall_is_idempotent_and_replans_only_once() {
        let mut s = camp();
        let id = s.pawns[0].id;
        s.mutual_aid([2; 8], 4, 0, id);
        for _ in 0..110 {
            s.step(&[])
        }
        let pos = s.pawns[0].tile();
        s.mutual_aid([2; 8], 8, 35, id);
        assert_eq!(s.pawns[0].tile(), pos);
        assert_eq!(s.tail.receipt.unwrap()[9..11], [0, 1]);
        let before = s.snapshot();
        s.mutual_aid([2; 8], 8, 35, id);
        assert_eq!(s.snapshot(), before);
        for _ in 0..2 {
            let &(x, y) = s.pawns[0].path.last().unwrap();
            s.map.set_feature(x.into(), y.into(), Feature::WallWood);
            s.step(&[]);
            assert!(matches!(s.pawns[0].job, Job::Retreat { retries: 0, .. }));
        }
        assert_eq!(s.fire_watch()[4], 3);
        let mut b = Sim::restore(&s.snapshot()).unwrap();
        for _ in 0..310 {
            s.step(&[]);
            b.step(&[])
        }
        assert_eq!(s.snapshot(), b.snapshot());
        assert_eq!(s.tail.receipt.unwrap()[9], 0);
    }
    #[test]
    fn trapped_guard_reports_refusal_and_completes_the_strip() {
        let mut s = camp();
        let id = s.pawns[0].id;
        s.mutual_aid([2; 8], 4, 0, id);
        for _ in 0..110 {
            s.step(&[])
        }
        let (x, y) = s.pawns[0].tile();
        // Le mur sépare le poste des trois destinations centrales.
        for b in 0..32 {
            s.map.set_feature(x + 1, b, Feature::WallWood);
        }
        s.mutual_aid([2; 8], 8, 35, id);
        assert_eq!(s.fire_watch()[4], 4);
        assert_eq!(s.pawns[0].tile(), (x, y));
        for _ in 110..WORK {
            s.step(&[])
        }
        assert!(s.tail.receipt.unwrap()[9] >= 3);
    }
    #[test]
    fn relief_is_atomic_and_keeps_progress() {
        let mut s = camp();
        let (id, helper) = (s.pawns[0].id, s.pawns[1].id);
        let at = (5, 5);
        s.map.set_fire(5, 5, 2);
        s.pawns[0].job = Job::Firefight { at, progress: 700 };
        s.reservations.push(crate::Reservation {
            x: 5,
            y: 5,
            pawn: id,
        });
        let before = s.snapshot();
        assert_eq!(s.replace_firefighter(id, id, 27, at), 3);
        assert_eq!(s.replace_firefighter(id, u32::MAX, 0, at), 3);
        assert_eq!(s.replace_firefighter(id, helper, 7, at), 3);
        assert_eq!(s.snapshot(), before);
        for x in 4..=6 {
            for y in 4..=6 {
                s.map.set_feature(x, y, Feature::WallWood);
            }
        }
        assert_eq!(s.replace_firefighter(id, helper, 0, at), 2);
        assert_eq!(s.reservations[0].pawn, id);
        s.map.set_feature(6, 6, Feature::None);
        s.map.set_feature(6, 5, Feature::None);
        let pos = s.pawns[1].tile();
        assert_eq!(s.replace_firefighter(id, helper, 0, (6, 5)), 0);
        let mut nonce = [5; 8];
        nonce[4..].copy_from_slice(&helper.to_le_bytes());
        s.mutual_aid(nonce, 9, 0, id);
        s.mutual_aid(nonce, 9, 0, id);
        assert_eq!(s.pawns[1].tile(), pos);
        assert_eq!(s.reservations.len(), 1);
        assert_eq!(s.reservations[0].pawn, helper);
        assert_eq!(s.pawns[1].job, Job::Firefight { at, progress: 700 });
        assert!(matches!(s.pawns[0].job, Job::Retreat { .. }));
        let &(x, y) = s.pawns[1].path.last().unwrap();
        s.map.set_fire(x.into(), y.into(), 3);
        s.do_firefight(1, at, 700);
        assert_eq!(s.pawns[1].tile(), pos);
        assert!(s.reservations.is_empty());
    }
    #[test]
    fn burning_post_is_left_on_foot() {
        let mut s = camp();
        let pos = s.pawns[0].tile();
        s.map.set_fire(pos.0, pos.1, 3);
        s.do_firefight(0, pos, 0);
        assert_eq!(s.pawns[0].tile(), pos);
        assert!(s.pawns[0].is_moving());
        for _ in 0..14 {
            s.step(&[])
        }
        assert_ne!(s.pawns[0].tile(), pos);
    }
    #[test]
    fn firefighter_stops_before_new_flames() {
        let mut s = camp();
        let (x, y) = s.pawns[0].tile();
        s.pawns[0].set_path(vec![((x + 1) as u16, y as u16)]);
        s.pawns[0].job = Job::Firefight {
            at: (x + 2, y),
            progress: 0,
        };
        s.map.set_fire(x + 2, y, 1);
        s.map.set_fire(x + 1, y, 3);
        assert_eq!(s.fire_watch()[5], 1);
        s.do_firefight(0, (x + 2, y), 0);
        assert_eq!(s.pawns[0].tile(), (x, y));
        assert_eq!(s.pawns[0].job, Job::Idle);
    }
    #[test]
    fn herd_moves_and_beating_is_reserved_for_empty_camps() {
        let mut s = camp();
        let id = s.pawns[0].id;
        let rabbit = s.spawn_animal(10, 10, Species::Rabbit);
        s.pawn_mut(rabbit).unwrap().faction = Faction::Colony;
        s.mutual_aid([2; 8], 6, 0, id);
        assert!(!matches!(s.pawns[0].job, Job::Prairie { .. }));
        s.mutual_aid([3; 8], 5, 0, id);
        for _ in 0..WORK {
            s.step(&[])
        }
        assert_ne!(s.pawn_mut(rabbit).unwrap().tile(), (10, 10));
        assert_eq!(s.tail.receipt.unwrap()[9], 1);
    }
    #[test]
    fn embers_obey_weather_wind_and_receipt() {
        let mut s = camp();
        for y in 0..32 {
            s.map.set_feature(1, y, Feature::Bush)
        }
        s.force_weather(Weather::Rain, 300);
        s.mutual_aid([0; 8], 7, 2, 0);
        assert_eq!(s.map.fire_count(), 0);
        s.force_weather(Weather::Clear, 300);
        s.mutual_aid([4; 8], 7, 1, 0);
        s.mutual_aid([4; 8], 7, 1, 0);
        assert_eq!(s.map.fire_count(), 1);
        assert_eq!(s.burning()[0].x, 1);
        assert_eq!(s.tail.receipt.unwrap()[9], 1);
    }
}
