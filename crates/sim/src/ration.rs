//! Plafond au moment de manger. Ne touche jamais aux réservations.
use crate::{ItemKind, Sim, pawn::NEED_MAX};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Policy {
    until: u64,
    cancelled: bool,
    meals: Vec<Intake>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
struct Intake {
    id: u32,
    raw: u32,
    cooked: u32,
    gain: u32,
    left: u32,
}

impl Sim {
    pub(super) fn ration_active(&self) -> bool {
        self.tail
            .ration
            .as_ref()
            .is_some_and(|r| !r.cancelled && self.tick < r.until)
    }
    pub(super) fn set_ration(&mut self, enabled: bool) {
        if enabled {
            self.tail.ration = Some(Policy {
                until: self.tick + u64::from(self.ticks_per_day()),
                cancelled: false,
                meals: Vec::new(),
            });
        } else if let Some(r) = &mut self.tail.ration {
            r.cancelled = true;
        }
    }

    pub(super) fn ration_count(&mut self, i: usize, item: u32, kind: ItemKind, wanted: u32) -> u32 {
        if !self.ration_active() {
            return wanted;
        }
        let p = &self.pawns[i];
        let n = if kind.is_raw_food() && !p.is_starving() && !self.assigned_food(p.id, item) {
            wanted.min(2)
        } else {
            wanted
        };
        let meals = &mut self.tail.ration.as_mut().unwrap().meals;
        let j = meals.iter().position(|m| m.id == p.id).unwrap_or_else(|| {
            meals.push(Intake {
                id: p.id,
                ..Default::default()
            });
            meals.len() - 1
        });
        let m = &mut meals[j];
        if kind == ItemKind::Meal {
            m.cooked += n
        } else {
            m.raw += n
        }
        m.left += wanted - n;
        m.gain += (n * kind.nutrition().unwrap()).min(NEED_MAX - p.hunger);
        n
    }

    /// Lecture ponctuelle du panneau. Un reste éventuel n'est jamais compté
    /// parmi les portions libres. Aucun itinéraire n'est réservé ici.
    pub fn ration_advice(&self) -> [u32; 5] {
        let mobile: Vec<_> = self
            .pawns
            .iter()
            .enumerate()
            .filter(|(_, p)| p.is_colonist() && p.is_alive() && !p.is_downed())
            .collect();
        let people = mobile.len() as u32;
        let mut full = 0u32;
        let mut waiting = Vec::new();
        let mut urgent = 0;
        for &(i, p) in &mobile {
            if p.is_starving() {
                urgent += 1;
            }
            if p.is_hungry()
                && !matches!(p.job, crate::Job::Eat { .. })
                && self.meal_route(i).is_none()
            {
                waiting.push(p.tile());
            }
        }
        let mut spare = 0;
        for q in &self.items {
            if !q.kind.is_food() {
                continue;
            }
            let target = (q.x, q.y);
            if let Some(id) = q.reserved_by {
                if waiting.is_empty()
                    || !q.kind.is_raw_food()
                    || q.count <= 2
                    || self.assigned_food(id, q.id)
                {
                    continue;
                }
                let Some((_, p)) = mobile.iter().find(|(_, p)| {
                    p.id == id && matches!(p.job,crate::Job::Eat{item} if item==q.id)
                }) else {
                    continue;
                };
                let wanted = (NEED_MAX - p.hunger)
                    .div_ceil(q.kind.nutrition().unwrap())
                    .min(q.kind.max_per_meal());
                // Il ne resterait rien au régime normal. Les urgences restent exemptes.
                if !p.is_starving()
                    && wanted >= q.count
                    && self.colonist_path(p.tile(), target).is_some()
                    && waiting
                        .iter()
                        .any(|&from| self.colonist_path(from, target).is_some())
                {
                    spare = spare.max(q.count - 2);
                }
            } else {
                let portions = q.count / q.kind.max_per_meal();
                if portions > 0
                    && mobile
                        .iter()
                        .all(|(_, p)| self.colonist_path(p.tile(), target).is_some())
                {
                    full = full.saturating_add(portions);
                    if full >= people {
                        break;
                    }
                }
            }
        }
        let advice = if people > 0 && full >= people {
            2
        } else if spare > 0 {
            1
        } else {
            0
        };
        [advice, waiting.len() as u32, spare, people, urgent]
    }

    pub fn rations(&self) -> Vec<u32> {
        let Some(r) = &self.tail.ration else {
            return vec![0, 0];
        };
        let status = if r.cancelled {
            3
        } else if self.ration_active() {
            1
        } else {
            2
        };
        let mut out = vec![
            status,
            if status == 1 {
                (r.until - self.tick) as u32
            } else {
                0
            },
        ];
        for p in self.pawns.iter().filter(|p| p.is_colonist()) {
            let empty = Intake::default();
            let m = r.meals.iter().find(|m| m.id == p.id).unwrap_or(&empty);
            out.extend([p.id, m.raw, m.cooked, m.gain, m.left]);
        }
        // Les prises des morts et des départs restent dans le bilan.
        for m in &r.meals {
            if !self.pawns.iter().any(|p| p.is_colonist() && p.id == m.id) {
                out.extend([m.id, m.raw, m.cooked, m.gain, m.left]);
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Command, Faction, Job, testmap::map_from};

    const ON: Command = Command::Ration { enabled: true };
    const OFF: Command = Command::Ration { enabled: false };

    #[test]
    fn advice_requires_a_real_surplus_and_a_route() {
        let mut s = Sim::from_map(5, map_from(&["......W......"; 7]));
        s.pawns.clear();
        s.items.clear();
        let id = s.spawn_pawn(1, 1, Faction::Colony);
        s.spawn_pawn(2, 1, Faction::Colony);
        s.spawn_item(ItemKind::Meat, 3, 1, 1);
        for p in &mut s.pawns {
            p.hunger = 200_000;
        }
        s.items[0].reserved_by = Some(id);
        assert_eq!(s.ration_advice()[0], 0);
        s.pawns[0].job = Job::Eat {
            item: s.items[0].id,
        };
        let before = s.snapshot();
        assert_eq!(s.ration_advice(), [1, 1, 1, 2, 0]);
        assert_eq!(before, s.snapshot());
        s.pawns[0].hunger = 99_999;
        assert_eq!(s.ration_advice()[0], 0);
        s.pawns[0].hunger = 200_000;
        for n in [2, 6] {
            s.items[0].count = n;
            assert_eq!(s.ration_advice()[0], 0);
        }
        s.items[0].count = 3;
        s.items[0].x = 10;
        assert_eq!(s.ration_advice()[0], 0);
        s.items[0].x = 1;
        s.spawn_item(ItemKind::Meal, 2, 10, 1);
        assert_eq!(s.ration_advice()[0], 1);
        s.spawn_item(ItemKind::Meal, 2, 3, 1);
        assert_eq!(s.ration_advice()[0], 2);
    }

    #[test]
    fn actual_bites_conserve_food_and_release_the_stack() {
        for (h, kind, units) in [
            (100_000, ItemKind::Meat, 2),
            (99_999, ItemKind::Meat, 5),
            (200_000, ItemKind::Meal, 1),
            (250_000, ItemKind::Berries, 2),
            (200_000, ItemKind::Vegetables, 2),
        ] {
            let mut s = Sim::from_map(5, map_from(&["............."; 7]));
            s.pawns.clear();
            s.items.clear();
            let id = s.spawn_pawn(1, 1, Faction::Colony);
            s.spawn_item(kind, 6, 1, 1);
            s.pawns[0].hunger = h;
            let item = s.items[0].id;
            s.items[0].reserved_by = Some(id);
            s.pawns[0].job = Job::Eat { item };
            s.apply(&ON);
            assert_eq!(s.items[0].reserved_by, Some(id));
            assert_eq!(s.rations()[5], 0);
            let mut resumed = Sim::restore(&s.snapshot()).unwrap();
            for sim in [&mut s, &mut resumed] {
                sim.do_eat(0, item);
                assert_eq!(sim.items[0].count, 6 - units);
                assert_eq!(sim.items[0].reserved_by, None);
                let gain = (units * kind.nutrition().unwrap()).min(NEED_MAX - h);
                assert_eq!(sim.pawns[0].hunger, h + gain);
                assert_eq!(sim.rations()[5], gain);
                assert_eq!(sim.rations()[3] + sim.rations()[4], units);
            }
            assert_eq!(s.snapshot(), resumed.snapshot());
        }
    }

    #[test]
    fn orders_do_not_extend_or_restart_the_same_day() {
        let mut s = Sim::restore(include_bytes!("../tests/fixtures/stone-v36.bin")).unwrap();
        assert_eq!(s.rations(), [0, 0]);
        s.step(&[OFF, ON, ON, OFF]);
        let day = s.ticks_per_day();
        assert_eq!(s.rations()[..2], [1, day - 1]);
        s.step(&[ON]);
        assert_eq!(s.rations()[1], day - 2);
        let mut restored = Sim::restore(&s.snapshot()).unwrap();
        s.step(&[OFF, ON]);
        assert_eq!(s.rations()[..2], [3, 0]);
        restored.tick += u64::from(day - 3);
        assert!(restored.ration_active());
        restored.step(&[]);
        assert_eq!(restored.rations()[..2], [2, 0]);
        assert_eq!(restored.ration_count(0, 0, ItemKind::Meat, 5), 5);
    }
}
