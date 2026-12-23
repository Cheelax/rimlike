//! Le premier panier. L'invitation ne bloque ni le temps ni des provisions.
use crate::{EventKind, ItemKind, Job, Sim, map::chebyshev, pawn::NEED_MAX};
use serde::{Deserialize, Serialize};

type Point = (u32, u32);
const COST: u32 = 2;
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
enum Stage {
    Offer,
    Fetch,
    Walk,
    Shared,
    Kept,
    Expired,
    Interrupted,
    // Après les phases v31. Une offre ancienne n'a pas d'historique de faim.
    Tracking,
    Deferred,
    Return,
    ReturnFetch,
    ReturnWalk,
    ReturnShared,
    Queued,
    FirstQueued,
    TrackingQueued,
    Cancelled,
}

impl Stage {
    fn phase(self) -> u32 {
        match self {
            Self::Tracking | Self::Return => 0,
            Self::ReturnFetch => 1,
            Self::ReturnWalk => 2,
            Self::ReturnShared => 3,
            Self::Deferred => 7,
            Self::Queued | Self::FirstQueued | Self::TrackingQueued => 8,
            Self::Cancelled => 9,
            _ => self as u32,
        }
    }
    fn tracking(self) -> bool {
        matches!(self, Self::Tracking | Self::TrackingQueued)
    }

    fn second(self) -> bool {
        matches!(
            self,
            Self::Return | Self::ReturnFetch | Self::ReturnWalk | Self::ReturnShared | Self::Queued
        )
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Meal {
    pair: [u32; 2],
    names: [String; 2],
    at: Point,
    spot: Option<Point>,
    stage: Stage,
    until: u64,
    item: u32,
    together: u32,
}

// Codes de trame, dans l’ordre de priorité présenté au joueur.
enum Wait {
    Missing = 1,
    Hunger,
    Rest,
    Sick,
    Emergency,
    Full,
    Busy,
    ColonyHunger,
    Reserve,
    Split,
    Path,
}

struct Plan {
    pair: [usize; 2],
    stack: usize,
    path: Vec<crate::path::Tile>,
    guest: Vec<crate::path::Tile>,
}

impl Sim {
    // Garder au minimum un légume par colon vivant qui n'a pas déjà
    // un repas cuisiné libre. Les piles réservées ne comptent jamais.
    fn reserve_floor(&self) -> u32 {
        let meals = self
            .items
            .iter()
            .filter(|s| s.kind == ItemKind::Meal && s.reserved_by.is_none())
            .map(|s| s.count)
            .sum::<u32>();
        let alive = self
            .pawns
            .iter()
            .filter(|p| p.is_colonist() && p.is_alive())
            .count() as u32;
        alive.saturating_sub(meals)
    }
    fn colony_hungry(&self) -> bool {
        self.pawns
            .iter()
            .any(|p| p.is_colonist() && p.is_alive() && p.is_hungry())
    }
    fn surplus(&self, cost: u32) -> bool {
        self.vegetables().map(|(_, s)| s.count).sum::<u32>() >= self.reserve_floor() + cost
    }

    // Même contrôle pour le bouton et l’ordre reçu. Les chemins seront
    // revérifiés au retrait puis à chaque pas si le terrain change.
    fn feast_plan(&self, m: &Meal) -> Result<Plan, Wait> {
        let pair = self.diners(m).ok_or(Wait::Missing)?;
        let [a, b] = pair;
        if pair.iter().any(|&i| self.pawns[i].is_hungry()) {
            return Err(Wait::Hunger);
        }
        if pair.iter().any(|&i| self.pawns[i].is_tired()) {
            return Err(Wait::Rest);
        }
        if pair.iter().any(|&i| self.pawns[i].sick) {
            return Err(Wait::Sick);
        }
        if self.gathering_interrupted(a) {
            return Err(Wait::Emergency);
        }
        if pair.iter().any(|&i| self.pawns[i].hunger >= NEED_MAX) {
            return Err(Wait::Full);
        }
        if pair.iter().any(|&i| !self.meal_job_free(i)) {
            return Err(Wait::Busy);
        }
        if m.stage.second() && self.colony_hungry() {
            return Err(Wait::ColonyHunger);
        }
        if !self.surplus(COST) {
            return Err(Wait::Reserve);
        }
        let spot = self.meeting_point();
        let at = spot.unwrap_or(m.at);
        let from = self.pawns[a].tile();
        let mut stacks: Vec<_> = self
            .vegetables()
            .filter(|(_, s)| s.count >= COST)
            .map(|(k, s)| (chebyshev(from, (s.x, s.y)), s.x, s.y, s.id, k))
            .collect();
        if stacks.is_empty() {
            return Err(Wait::Split);
        }
        stacks.sort_unstable();
        let (k, path) = stacks
            .into_iter()
            .take(crate::jobs::PATH_ATTEMPTS)
            .find_map(|(_, x, y, _, k)| {
                let path = self.colonist_path(from, (x, y))?;
                self.colonist_adjacent((x, y), at)?;
                Some((k, path))
            })
            .ok_or(Wait::Path)?;
        let guest = self
            .colonist_adjacent(self.pawns[b].tile(), at)
            .ok_or(Wait::Path)?;
        Ok(Plan {
            pair: [a, b],
            stack: k,
            path,
            guest,
        })
    }

    pub(super) fn first_harvest(&mut self, i: usize, at: Point) {
        let second = self.tail.feast.is_some();
        if second
            && (!matches!(
                self.tail.feast.as_ref().map(|m| m.stage),
                Some(Stage::Deferred)
            ) || self.colony_hungry()
                || !self.ready_for_meal(i))
        {
            return;
        }
        let a = &self.pawns[i];
        let guest = self
            .pawns
            .iter()
            .enumerate()
            .filter(|(j, p)| {
                p.id != a.id
                    && p.is_colonist()
                    && p.is_alive()
                    && (!second || self.ready_for_meal(*j))
            })
            .map(|(_, p)| p)
            .min_by_key(|p| {
                (
                    p.is_downed() || p.sick,
                    p.is_hungry() || p.is_tired(),
                    chebyshev(p.tile(), at),
                    p.tile(),
                    p.id,
                )
            });
        let meal = Meal {
            pair: [a.id, guest.map_or(a.id, |p| p.id)],
            names: [
                a.name.clone(),
                guest.map_or_else(String::new, |p| p.name.clone()),
            ],
            at,
            spot: None,
            stage: if second {
                Stage::Return
            } else if guest.is_some() {
                Stage::Tracking
            } else {
                Stage::Expired
            },
            until: self.tick + u64::from(self.ticks_per_day() / 2),
            item: 0,
            together: 0,
        };
        if !second || (guest.is_some() && self.feast_plan(&meal).is_ok()) {
            self.tail.feast = Some(meal);
        }
    }
    fn meeting_point(&self) -> Option<Point> {
        self.tail.gathering.as_ref().map(|g| g.at)
    }
    fn diners(&self, m: &Meal) -> Option<[usize; 2]> {
        let [a, b] = m.pair.map(|id| {
            self.pawns
                .iter()
                .position(|p| p.id == id && p.is_alive() && p.is_colonist())
        });
        Some([a?, b?])
    }
    fn ready_for_meal(&self, i: usize) -> bool {
        let p = &self.pawns[i];
        !self.gathering_interrupted(i) && p.hunger < NEED_MAX && self.meal_job_free(i)
    }
    fn meal_job_free(&self, i: usize) -> bool {
        let p = &self.pawns[i];
        p.carrying.is_none()
            && self.displayed_job(p) != 33
            && matches!(
                p.job,
                Job::Idle
                    | Job::Move { manual: false }
                    | Job::Research { .. }
                    | Job::Work { .. }
                    | Job::Farm { .. }
                    | Job::Build { .. }
                    | Job::Outside { .. }
                    | Job::Chat { .. }
            )
    }
    fn vegetables(&self) -> impl Iterator<Item = (usize, &crate::ItemStack)> {
        self.items
            .iter()
            .enumerate()
            .filter(|(_, s)| s.kind == ItemKind::Vegetables && s.reserved_by.is_none())
    }
    pub(super) fn feast_stack(&self) -> Option<u32> {
        self.tail
            .feast
            .as_ref()
            .filter(|m| matches!(m.stage.phase(), 1 | 2))
            .map(|m| m.item)
    }
    pub fn harvest_meal(&self) -> Vec<u32> {
        let Some(m) = &self.tail.feast else {
            return vec![];
        };
        let (x, y) = if matches!(m.stage.phase(), 0 | 8) {
            self.meeting_point()
        } else {
            m.spot
        }
        .unwrap_or(m.at);
        let free: u32 = self.vegetables().map(|(_, s)| s.count).sum();
        let active = matches!(m.stage.phase(), 0 | 8) && self.tick < m.until;
        let reason = if active {
            self.feast_plan(m).err().map_or(0, |w| w as u32)
        } else {
            0
        };
        let ready = active && m.stage.phase() == 0 && reason == 0;
        vec![
            m.stage.phase(),
            m.pair[0],
            m.pair[1],
            x,
            y,
            free,
            COST,
            free.saturating_sub(COST),
            u32::from(ready),
            m.until.saturating_sub(self.tick) as u32,
            u32::from(m.stage.second()),
            self.reserve_floor(),
            u32::from(m.stage.tracking()),
            reason,
        ]
    }
    pub(super) fn answer_feast(&mut self, share: bool) {
        let Some(m) = self
            .tail
            .feast
            .as_ref()
            .filter(|m| matches!(m.stage.phase(), 0 | 8) && self.tick < m.until)
        else {
            return;
        };
        if m.stage.phase() == 8 {
            if !share {
                self.tail.feast.as_mut().unwrap().stage = Stage::Cancelled;
            }
            return;
        }
        if !share {
            self.tail.feast.as_mut().unwrap().stage = Stage::Kept;
            return;
        }
        if let Ok(plan) = self.feast_plan(m) {
            self.start_feast(plan);
        } else {
            // Le consentement seul est mémorisé, sans réserver ni modifier les métiers.
            self.tail.feast.as_mut().unwrap().stage = match m.stage {
                Stage::Return => Stage::Queued,
                Stage::Tracking => Stage::TrackingQueued,
                _ => Stage::FirstQueued,
            };
        }
    }

    fn start_feast(&mut self, plan: Plan) {
        let Plan {
            pair: [a, b],
            stack: k,
            path,
            guest,
        } = plan;
        let spot = self.meeting_point();
        self.abandon_job(a);
        self.abandon_job(b);
        let k = self.reserve_part(k, COST, self.pawns[a].id);
        let m = self.tail.feast.as_mut().unwrap();
        m.stage = if m.stage.second() {
            Stage::ReturnFetch
        } else {
            Stage::Fetch
        };
        m.item = self.items[k].id;
        m.spot = spot;
        for (i, p) in [(a, path), (b, guest)] {
            self.pawns[i].job = Job::Feast;
            self.pawns[i].set_path(p);
        }
    }
    pub(super) fn tick_feast(&mut self) {
        let Some(m) = &self.tail.feast else { return };
        if matches!(m.stage.phase(), 0 | 8) {
            // Le prochain état observable est celui du tick + 1.
            let stage = match self.diners(m) {
                None if m.stage.phase() == 8 => Stage::Interrupted,
                None => Stage::Expired,
                Some(_) if self.tick + 1 >= m.until => {
                    if m.stage.tracking() {
                        Stage::Deferred
                    } else {
                        Stage::Expired
                    }
                }
                Some(pair)
                    if m.stage.tracking()
                        && !pair.into_iter().any(|i| self.pawns[i].is_hungry()) =>
                {
                    if m.stage.phase() == 8 {
                        Stage::FirstQueued
                    } else {
                        Stage::Offer
                    }
                }
                _ => m.stage,
            };
            if stage.phase() == 8
                && let Ok(plan) = self.feast_plan(m)
            {
                self.start_feast(plan);
            } else if stage != m.stage {
                self.tail.feast.as_mut().unwrap().stage = stage;
            }
            return;
        }
        if !matches!(m.stage.phase(), 1 | 2) {
            return;
        }
        let mut meal = self.tail.feast.take().unwrap();
        if self.advance_feast(&mut meal).is_none() {
            meal.stage = Stage::Interrupted;
            for i in 0..self.pawns.len() {
                if matches!(self.pawns[i].job, Job::Feast) {
                    self.abandon_job(i)
                }
            }
            // Un affamé peut déjà avoir repris cette pile avec un vrai job de repas.
            if !self.pawns.iter().any(|p| p.id == meal.pair[0])
                && let Some(s) = self
                    .items
                    .iter_mut()
                    .find(|s| s.id == meal.item && s.reserved_by == Some(meal.pair[0]))
            {
                s.reserved_by = None;
            }
        }
        self.tail.feast = Some(meal);
    }
    fn advance_feast(&mut self, m: &mut Meal) -> Option<()> {
        let [a, b] = self.diners(m)?;
        if self.tick >= m.until
            || !self.surplus(0)
            || (m.stage.second() && self.colony_hungry())
            || self.meeting_point() != m.spot
            || [a, b].into_iter().any(|i| {
                !matches!(self.pawns[i].job, Job::Feast)
                    || self.gathering_interrupted(i)
                    || self.pawns[i].hunger >= NEED_MAX
            })
        {
            return None;
        }
        let k = self.items.iter().position(|s| {
            s.id == m.item
                && s.kind == ItemKind::Vegetables
                && s.count == COST
                && s.reserved_by == Some(m.pair[0])
        })?;
        let at = m.spot.unwrap_or(m.at);
        let here = self.pawns[a].tile();
        if m.stage.phase() == 1 {
            if self.pawns[a].is_moving() {
                return Some(());
            }
            if here != (self.items[k].x, self.items[k].y) {
                return None;
            }
            let path = self.colonist_adjacent(here, at)?;
            self.pawns[a].set_path(path);
            m.stage = if m.stage.second() {
                Stage::ReturnWalk
            } else {
                Stage::Walk
            };
        }
        // La pile suit le porteur et reste périssable. En cas d'arrêt elle reste sur place.
        (self.items[k].x, self.items[k].y) = here;
        if self.pawns[a].is_moving() || self.pawns[b].is_moving() {
            return Some(());
        }
        if chebyshev(here, at) > 1 || chebyshev(self.pawns[b].tile(), at) > 1 {
            return None;
        }
        m.together += 1;
        if m.together < 180 {
            return Some(());
        }
        let veg = self.items.remove(k);
        let nutrition = veg.kind.nutrition().unwrap();
        for (i, other) in [(a, m.pair[1]), (b, m.pair[0])] {
            self.nourish(i, veg.kind, nutrition);
            self.pawns[i].remember(other, 5, self.tick);
            self.pawns[i].job = Job::Idle;
        }
        m.stage = if m.stage.second() {
            Stage::ReturnShared
        } else {
            Stage::Shared
        };
        self.tail.history.note(
            self.next_event_seq,
            format!(
                "{} · {} et {} ont partagé deux légumes.",
                if m.stage.second() {
                    "Panier reporté"
                } else {
                    "Première récolte"
                },
                m.names[0],
                m.names[1]
            ),
        );
        self.push_event(EventKind::Portion, m.pair[0]);
        Some(())
    }
    pub(crate) fn feast_notes(&self, out: &mut Vec<String>) {
        if let Some(m) = self.tail.feast.as_ref().filter(|m| m.stage.phase() == 3) {
            out.extend([
                "basket".into(),
                format!(
                    "{} et {} ont partagé deux légumes {}.",
                    m.names[0],
                    m.names[1],
                    if m.stage.second() {
                        "après le report pour faim"
                    } else {
                        "de la première récolte"
                    }
                ),
            ]);
            for i in 0..2 {
                let guest = &m.names[1 - i];
                out.extend([
                    format!("p{}",m.pair[i]),
                    format!("Je me souviens du premier panier. Avec {guest}, on a croqué les légumes encore couverts de terre."),
                ]);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Command, Faction, testmap::map_from};

    const YES: Command = Command::HarvestMeal { share: true };
    const NO: Command = Command::HarvestMeal { share: false };
    fn scene() -> Sim {
        let mut s = Sim::from_map(5, map_from(&["....................."; 7]));
        s.pawns.clear();
        s.items.clear();
        for x in [1, 19] {
            s.spawn_pawn(x, 3, Faction::Colony);
        }
        for p in &mut s.pawns {
            p.hunger = 500_000;
        }
        s.spawn_item(ItemKind::Vegetables, 6, 3, 3);
        assert!(s.harvest_meal().is_empty());
        s.first_harvest(0, (3, 3));
        s.tick_feast();
        s.set_gathering(Some((10, 3)));
        s
    }
    fn count(s: &Sim) -> u32 {
        s.items
            .iter()
            .filter(|v| v.kind == ItemKind::Vegetables)
            .map(|v| v.count)
            .sum()
    }
    #[test]
    fn first_agreement_survives_reload_and_competing_orders() {
        let bytes = include_bytes!("../tests/fixtures/first-v32.bin");
        let mut s = Sim::restore(bytes).unwrap();
        assert_eq!(s.snapshot(), bytes);
        let mut witness = s.clone();
        let mut refused = s.clone();
        refused.step(&[NO, YES]);
        s.step(&[YES, NO, YES]);
        witness.step(&[]);
        assert_eq!(s.harvest_meal()[0], 8);
        assert_eq!(s.items, witness.items);
        let mut restored = Sim::restore(&s.snapshot()).unwrap();
        let mut cancelled = s.clone();
        cancelled.step(&[NO, YES]);
        for _ in 0..1500 {
            restored.step(&[]);
            s.step(&[YES]);
            refused.step(&[YES]);
            cancelled.step(&[YES]);
        }
        assert_eq!(restored.snapshot(), s.snapshot());
        assert_eq!(s.harvest_meal()[0], 3);
        assert_eq!(refused.harvest_meal()[0], 4);
        assert_eq!(cancelled.harvest_meal()[0], 9);
        assert_eq!(refused.items, cancelled.items);
    }

    #[test]
    fn queued_diners_recheck_every_condition() {
        let mut s = scene();
        s.pawns[0].hunger = 0;
        s.answer_feast(true);
        assert_eq!(s.harvest_meal()[13], 2);
        s.pawns[0].hunger = 500_000;
        s.pawns[1].sick = true;
        s.tick_feast();
        assert_eq!(s.harvest_meal()[13], 4);
        s.pawns[1].sick = false;
        s.items[0].count = 3;
        s.tick_feast();
        assert_eq!(s.harvest_meal()[13], 9);
        assert_eq!(s.items[0].reserved_by, None);
        s.items[0].count = 6;
        s.tick_feast();
        assert_eq!(s.harvest_meal()[0], 1);
    }

    #[test]
    fn together_once() {
        let mut s = scene();
        let pair = s.tail.feast.as_ref().unwrap().pair;
        assert_eq!(&s.harvest_meal()[3..9], &[10, 3, 6, 2, 4, 1]);
        s.step(&[YES, YES, NO]);
        assert_eq!(s.harvest_meal()[0], 1);
        let mut restored = Sim::restore(&s.snapshot()).unwrap();
        for _ in 0..900 {
            s.step(&[]);
            restored.step(&[YES]);
            if s.harvest_meal()[0] == 3 {
                break;
            }
            assert_eq!(count(&s), 6);
        }
        assert_eq!(s.snapshot(), restored.snapshot());
        assert_eq!(s.harvest_meal()[0], 3);
        assert_eq!(count(&s), 4);
        for i in 0..2 {
            assert!(s.pawns[i].hunger > 500_000);
            assert!(chebyshev(s.pawns[i].tile(), (10, 3)) <= 1);
            assert_eq!(s.pawns[i].opinion_of(pair[1 - i]), 5);
            assert!(s.story_notes().contains(&format!("p{}", pair[i])));
        }
        assert!(s.story_notes().contains(&"basket".into()));
    }
    #[test]
    fn silence_refusal_and_reservations() {
        let mut s = scene();
        s.items[0].reserved_by = Some(999);
        s.answer_feast(true);
        assert_eq!(s.harvest_meal()[0], 8);
        assert_eq!(s.harvest_meal()[5], 0);
        assert_eq!(s.items[0].reserved_by, Some(999));
        s.items[0].reserved_by = None;
        let mut silent = s.clone();
        silent.tail.feast.as_mut().unwrap().until = 1;
        silent.step(&[]);
        silent.step(&[YES]);
        assert_eq!(silent.harvest_meal()[0], 5);
        s.step(&[NO, YES]);
        s.first_harvest(1, (7, 3));
        assert_eq!(s.harvest_meal()[0], 9);
        for state in [&s, &silent] {
            assert_eq!(count(state), 6);
            assert!(!state.story_notes().contains(&"basket".into()));
        }
    }
    #[test]
    fn interruptions_return_the_portions() {
        for mode in 0..4 {
            let mut s = scene();
            s.step(&[YES]);
            for _ in 0..500 {
                if s.harvest_meal()[0] == 2 {
                    break;
                }
                s.step(&[]);
            }
            assert_eq!(s.harvest_meal()[0], 2);
            match mode {
                0 => s.pawns[0].rest = 0,
                1 => s.set_gathering(None),
                2 => s.abandon_job(1),
                _ => s.pawns[0].hunger = 0,
            }
            s.step(&[]);
            assert_eq!(s.harvest_meal()[0], 6);
            assert_eq!(count(&s), 6);
            assert!(
                s.items.iter().all(|v| v.reserved_by.is_none_or(|id| s
                    .pawns
                    .iter()
                    .any(|p| p.id == id && matches!(p.job,Job::Eat{item} if item==v.id)))),
                "mode {mode} {:?}",
                s.items
            );
            assert!(!s.story_notes().contains(&"basket".into()));
        }
    }
    #[test]
    fn unreachable_gathering_and_fire() {
        let mut s = scene();
        for y in 0..7 {
            s.map.set_feature(12, y, crate::Feature::WallWood);
        }
        assert_eq!(s.harvest_meal()[8], 0);
        s.answer_feast(true);
        assert!(s.feast_stack().is_none());
        let mut s = scene();
        s.step(&[YES]);
        s.map.set_feature(10, 1, crate::Feature::Tree);
        s.step(&[Command::Ignite { x: 10, y: 1 }]);
        assert_eq!(s.harvest_meal()[0], 6);
        assert_eq!(count(&s), 6);
    }
    #[test]
    fn world_receipt_stays_last() {
        let mut s = scene();
        let receipt = [7; 14];
        s.tail.receipt = Some(receipt);
        let bytes = s.snapshot();
        assert!(bytes.ends_with(&receipt));
        assert_eq!(Sim::restore(&bytes).unwrap().snapshot(), bytes);
    }
    #[test]
    fn only_unbroken_hunger_defers_once() {
        let mut s = scene();
        s.pawns[0].hunger = 0;
        s.tail.feast = None;
        s.first_harvest(0, (3, 3));
        s.tail.feast.as_mut().unwrap().until = 3;
        s.tick_feast();
        let mut silent = s.clone();
        let mut refused = s.clone();
        refused.answer_feast(false);
        s.answer_feast(true);
        s = Sim::restore(&s.snapshot()).unwrap();
        silent.pawns[0].hunger = 500_000;
        silent.tick = 1;
        silent.tick_feast();
        silent.pawns[0].hunger = 0;
        for sim in [&mut silent, &mut refused, &mut s] {
            sim.tick = 2;
            sim.tick_feast();
            sim.pawns[0].hunger = 500_000;
            sim.tick = 3;
        }
        silent.first_harvest(0, (4, 3));
        refused.first_harvest(0, (4, 3));
        assert_eq!(silent.harvest_meal()[0], 5);
        assert_eq!(refused.harvest_meal()[0], 4);
        assert_eq!(s.harvest_meal()[0], 7);
        let mut s = Sim::restore(&s.snapshot()).unwrap();
        s.items[0].reserved_by = Some(999);
        s.first_harvest(0, (4, 3));
        assert_eq!(s.harvest_meal()[0], 7);
        s.items[0].reserved_by = None;
        s.items[0].count = 3;
        s.first_harvest(0, (4, 3));
        assert_eq!(s.harvest_meal()[0], 7);
        s.items[0].count = 6;
        s.first_harvest(0, (4, 3));
        assert_eq!(s.harvest_meal()[10], 1);
        let mut refused = s.clone();
        refused.step(&[NO, YES]);
        refused.first_harvest(0, (4, 3));
        assert_eq!(refused.harvest_meal()[0], 4);
        s.pawns[0].hunger = 0;
        s.tick = s.tail.feast.as_ref().unwrap().until;
        s.tick_feast();
        s.pawns[0].hunger = 500_000;
        s.first_harvest(0, (4, 3));
        assert_eq!(s.harvest_meal()[0], 5);
    }

    #[test]
    fn return_rechecks_reserve_and_never_repeats() {
        let bytes = include_bytes!("../tests/fixtures/return-v32.bin");
        let mut s = Sim::restore(bytes).unwrap();
        assert_eq!(s.snapshot(), bytes);
        let mut denied = s.clone();
        denied.answer_feast(true);
        for stack in &mut denied.items {
            if stack.kind.is_food() && stack.reserved_by.is_none() {
                stack.reserved_by = Some(999);
            }
        }
        denied.tick_feast();
        assert_eq!(denied.harvest_meal()[0], 6);
        assert_eq!(count(&denied), 6);
        let mut other = s.clone();
        s.step(&[YES, NO, YES]);
        other.step(&[YES]);
        for _ in 0..600 {
            s.step(&[]);
            other.step(&[]);
        }
        assert_eq!(s.snapshot(), other.snapshot());
        assert_eq!(s.harvest_meal()[0], 3);
        s.first_harvest(0, (5, 3));
        assert_eq!(s.harvest_meal()[0], 3);
    }

    #[test]
    fn queued_return_restores_without_preempting_cooking() {
        let mut s = Sim::restore(include_bytes!("../tests/fixtures/return-v32.bin")).unwrap();
        s.step(&[]);
        let mut control = s.clone();
        s.step(&[YES, NO, YES]);
        control.step(&[]);
        assert_eq!(s.harvest_meal()[0], 8);
        assert_eq!(s.items, control.items);
        let mut cancelled = s.clone();
        cancelled.step(&[NO, YES]);
        cancelled.first_harvest(0, (4, 3));
        assert_eq!(cancelled.harvest_meal()[0], 9);
        let mut restored = Sim::restore(&s.snapshot()).unwrap();
        for _ in 0..3600 {
            s.step(&[]);
            restored.step(&[]);
        }
        assert_eq!(s.snapshot(), restored.snapshot());
        assert_eq!(s.harvest_meal()[0], 3);
    }

    #[test]
    fn campaign_snapshot() {
        let bytes = include_bytes!("../tests/fixtures/basket-v31.bin");
        let mut s = Sim::restore(bytes).unwrap();
        assert_eq!(s.snapshot(), bytes);
        s.step(&[YES]);
        for _ in 0..400 {
            s.step(&[]);
        }
        assert_eq!(s.harvest_meal()[0], 3);
        assert_eq!(count(&s), 4);
    }
}
