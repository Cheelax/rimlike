//! Diagnostic ponctuel de la fiche Réserves. Aucun ordre ni réservation.
use crate::{BuildKind, Feature, ItemKind, Job, Sim, WorkType, Zone, build, farm, map::chebyshev};

impl Sim {
    fn builder_access(&self, at: (u32, u32)) -> bool {
        self.pawns.iter().any(|p| {
            p.is_colonist()
                && p.is_alive()
                && !p.is_downed()
                && p.priorities[WorkType::Build as usize] > 0
                && self.colonist_adjacent(p.tile(), at).is_some()
        })
    }

    pub(crate) fn fire_site(&self, origin: (u32, u32)) -> Option<(u32, u32)> {
        self.nearby_fire_site(origin).or_else(|| {
            self.pawns
                .iter()
                .filter(|p| p.is_colonist() && p.is_alive() && !p.is_downed())
                .take(3)
                .find_map(|p| self.nearby_fire_site(p.tile()))
        })
    }

    fn nearby_fire_site(&self, origin: (u32, u32)) -> Option<(u32, u32)> {
        let (cx, cy) = origin;
        let mut sites = Vec::new();
        for x in cx.saturating_sub(6)..=(cx + 6).min(self.map.width() - 1) {
            for y in cy.saturating_sub(6)..=(cy + 6).min(self.map.height() - 1) {
                if build::can_place(&self.map, BuildKind::Campfire, x, y)
                    && self.map.zone(x, y) == Zone::None
                    && self.map.fire_at(x, y) == 0
                    && !self.is_reserved(x, y)
                    && !self.items.iter().any(|q| (q.x, q.y) == (x, y))
                    && !self.blueprints.iter().any(|q| (q.x, q.y) == (x, y))
                    && !self.pawns.iter().any(|p| p.tile() == (x, y))
                {
                    sites.push((chebyshev(origin, (x, y)), x, y));
                }
            }
        }
        sites.sort_unstable();
        sites
            .into_iter()
            .take(12)
            .find_map(|(_, x, y)| self.builder_access((x, y)).then_some((x, y)))
    }

    /// Format documenté dans docs/protocol.md. Un seul feu suivi, cuisson en priorité.
    pub fn kitchen(&self) -> Vec<u32> {
        let colonists = || {
            self.pawns
                .iter()
                .filter(|p| p.is_colonist() && p.is_alive())
        };
        let fire = BuildKind::Campfire;
        let mut data = vec![
            0,
            0,
            0,
            0,
            fire.cost(),
            0,
            0,
            0,
            0,
            0,
            0,
            farm::RAW_PER_MEAL,
        ];
        let mut piles = Vec::new();
        for q in &self.items {
            if q.kind == ItemKind::Meal {
                data[7] += q.count;
            }
            if q.reserved_by.is_some() {
                continue;
            }
            if q.kind == ItemKind::Wood {
                data[8] += q.count;
            }
            if q.kind.is_raw_food() {
                data[9] = data[9].max(q.count);
                if q.count >= farm::RAW_PER_MEAL {
                    piles.push((q.x, q.y));
                }
            }
        }
        for b in &self.blueprints {
            if b.kind == BuildKind::CraftingSpot {
                data[10] += b.missing();
            }
        }
        for p in colonists() {
            data.extend([
                p.id,
                match p.last_meal_quality {
                    -1 => 0,
                    1 => 2,
                    _ => 1,
                },
            ]);
        }
        if self.map.campfire_count() == 0 {
            if let Some(b) = self.blueprints.iter().find(|b| b.kind == fire) {
                let at = (b.x, b.y);
                let phase = if !self.builder_access(at) {
                    3
                } else if b.ready() {
                    if self.pawns.iter().any(|p| p.tile() == at) {
                        14
                    } else {
                        2
                    }
                } else if b.reserved_by.is_some() {
                    15
                } else if data[8] == 0 {
                    16
                } else if !colonists()
                    .any(|p| !p.is_downed() && p.priorities[WorkType::Deliver as usize] > 0)
                {
                    17
                } else if !colonists()
                    .filter(|p| !p.is_downed() && p.priorities[WorkType::Deliver as usize] > 0)
                    .any(|p| {
                        self.items
                            .iter()
                            .filter(|q| q.kind == ItemKind::Wood && q.reserved_by.is_none())
                            .map(|q| (q.x, q.y))
                            .min_by_key(|&pos| (chebyshev(p.tile(), pos), pos))
                            .is_some_and(|pos| {
                                self.colonist_path(p.tile(), pos).is_some()
                                    && self.path_to_work(pos, at).is_some()
                            })
                    })
                {
                    18
                } else {
                    2
                };
                data[..4].copy_from_slice(&[phase, b.x, b.y, b.delivered]);
                data[5] = b.reserved_by.unwrap_or(0);
                data[6] = b.progress / self.scaled(fire.work_ticks());
            } else {
                let center = (self.map.width() / 2, self.map.height() / 2);
                let anchor = self
                    .items
                    .iter()
                    .find(|q| self.map.zone(q.x, q.y) == Zone::Stockpile)
                    .map_or(center, |q| (q.x, q.y));
                if let Some((x, y)) = self.fire_site(anchor) {
                    data[..3].copy_from_slice(&[1, x, y]);
                }
            }
            return data;
        }
        if let Some((at, id, picked, progress)) = colonists().find_map(|p| match p.job {
            Job::Cook {
                campfire,
                picked,
                progress,
                ..
            } if self.map.feature(campfire.0, campfire.1) == Feature::Campfire => {
                Some((campfire, p.id, picked, progress))
            }
            _ => None,
        }) {
            data[..3].copy_from_slice(&[if picked { 5 } else { 4 }, at.0, at.1]);
            data[5] = id;
            data[6] = progress / self.scaled(farm::COOK_TICKS);
            return data;
        }
        let mut fires = Vec::new();
        for y in 0..self.map.height() {
            for x in 0..self.map.width() {
                if self.map.feature(x, y) == Feature::Campfire {
                    fires.push((self.is_reserved(x, y), x, y));
                }
            }
        }
        fires.sort_unstable();
        let (busy, x, y) = fires[0];
        data[1] = x;
        data[2] = y;
        let cooks =
            || colonists().filter(|p| !p.is_downed() && p.priorities[WorkType::Cook as usize] > 0);
        data[0] = if data[7] >= farm::MEALS_TARGET {
            6
        } else if busy {
            7
        } else if piles.is_empty() {
            8
        } else if cooks().next().is_none() {
            9
        } else if cooks().all(|p| p.is_hungry() || p.is_tired()) {
            10
        } else if cooks().all(|p| !matches!(p.job, Job::Idle)) {
            11
        } else if !cooks().filter(|p| matches!(p.job, Job::Idle)).any(|p| {
            piles.sort_unstable_by_key(|&at| (chebyshev(p.tile(), at), at));
            piles.iter().take(6).any(|&at| {
                self.colonist_path(p.tile(), at).is_some()
                    && self.colonist_adjacent(at, (x, y)).is_some()
            })
        }) {
            12
        } else {
            13
        };
        data
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Biome, Command, Material};

    #[test]
    fn inspect_cancel_and_restore() {
        let mut s = Sim::new_scaled(4, 48, 48, Biome::Desert, 1);
        let before = s.snapshot();
        let data = s.kitchen();
        assert_eq!(before, s.snapshot());
        assert_eq!(data[0], 1);
        let (x, y) = (data[1] as i32, data[2] as i32);
        let build = Command::Build {
            kind: BuildKind::Campfire,
            material: Material::Wood,
            x0: x,
            y0: y,
            x1: x,
            y1: y,
        };
        let cancel = Command::CancelBuild {
            x0: x,
            y0: y,
            x1: x,
            y1: y,
        };
        s.step(&[build.clone(), build.clone()]);
        assert_eq!(s.blueprints.len(), 1);
        assert_eq!(s.kitchen()[0], 16);
        let mut restored = Sim::restore(&s.snapshot()).unwrap();
        assert_eq!(s.kitchen(), restored.kitchen());
        for sim in [&mut s, &mut restored] {
            sim.step(&[cancel.clone(), build.clone(), cancel.clone()]);
            assert_eq!(sim.kitchen()[0], 1);
            assert!(sim.blueprints.is_empty());
            for p in &mut sim.pawns {
                p.priorities[WorkType::Build as usize] = 0;
            }
            assert_eq!(sim.kitchen()[0], 0);
            sim.step(std::slice::from_ref(&build));
            assert_eq!(sim.kitchen()[0], 3);
        }
        assert_eq!(s.snapshot(), restored.snapshot());
    }
}
