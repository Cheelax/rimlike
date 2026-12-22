//! Le bénéficiaire va au point de retrait. La portion reste une pile au sol
//! jusqu'au geste normal de Job::Eat, y compris pendant la péremption.
use crate::{EventKind, Job, Sim, map::chebyshev, pawn::NEED_MAX};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Order {
    serial: u32,
    pawn: u32,
    pub item: u32,
    arrived: bool,
    pub ended: Option<u64>,
}

impl Sim {
    fn active_portion(&self) -> Option<&Order> {
        self.tail.portion.as_ref().filter(|o| o.ended.is_none())
    }

    /// Ne partage une pile déjà réservée que si son propriétaire mange.
    /// On lui laisse même la quantité maximale qu'il pourrait manger à l'arrivée.
    fn shareable(&self, k: usize) -> u32 {
        let s = &self.items[k];
        match s.reserved_by {
            None => s.count,
            Some(id)
                if self
                    .pawns
                    .iter()
                    .any(|p| p.id == id && matches!(p.job,Job::Eat{item} if item==s.id)) =>
            {
                s.count.saturating_sub(s.kind.max_per_meal())
            }
            _ => 0,
        }
    }

    /// État, série, bénéficiaire, pile, activité, genre, quantité, x, y,
    /// distance restante, fraîcheur en millièmes. Un blocage raccourcit la réponse.
    pub fn portion_offer(&self, id: u32) -> Vec<u32> {
        let Some(p) = self
            .pawns
            .iter()
            .find(|p| p.id == id && p.is_colonist() && p.is_alive())
        else {
            return vec![0];
        };
        let serial = self.tail.portion.as_ref().map_or(0, |o| o.serial);
        let row = |state, k: usize, n, steps| {
            let s = &self.items[k];
            vec![
                state,
                serial,
                id,
                s.id,
                p.job.code() as u32,
                s.kind as u32,
                n,
                s.x,
                s.y,
                steps,
                s.freshness / 1000,
            ]
        };
        if let Job::Eat { item } = p.job {
            if let Some(k) = self
                .items
                .iter()
                .position(|s| s.id == item && s.reserved_by == Some(id))
            {
                let state = if let Some(o) = self
                    .active_portion()
                    .filter(|o| o.pawn == id && o.item == item)
                {
                    if o.arrived { 3 } else { 2 }
                } else {
                    4
                };
                let s = &self.items[k];
                return row(
                    state,
                    k,
                    s.count.min(s.kind.max_per_meal()),
                    p.path.len() as u32,
                );
            }
            return vec![5];
        }
        if !p.is_hungry() {
            return vec![6];
        }
        if let Some(o) = self.active_portion() {
            return vec![7, o.pawn];
        }
        if p.is_downed()
            || p.carrying.is_some()
            || self.displayed_job(p) == 33
            || !matches!(
                p.job,
                Job::Idle
                    | Job::Work { .. }
                    | Job::Research { .. }
                    | Job::Farm { .. }
                    | Job::Build { .. }
                    | Job::Move { manual: false }
                    | Job::Sleep { .. }
                    | Job::Hunt { .. }
                    | Job::Chat { .. }
            )
        {
            return vec![8];
        }
        let from = p.tile();
        let mut reason = 9;
        let mut candidates = Vec::new();
        for (k, s) in self.items.iter().enumerate() {
            if !s.kind.is_food() || s.count == 0 {
                continue;
            }
            reason = reason.max(10);
            let free = self.shareable(k);
            if free > 0 {
                reason = 11;
                candidates.push((
                    chebyshev(from, (s.x, s.y)),
                    s.kind.food_rank(),
                    s.x,
                    s.y,
                    k,
                    free,
                ));
            }
        }
        candidates.sort_unstable();
        for (_, _, x, y, k, free) in candidates.into_iter().take(8) {
            if let Some(path) = self.colonist_path(from, (x, y)) {
                let kind = self.items[k].kind;
                let n = free
                    .min(kind.max_per_meal())
                    .min((NEED_MAX - p.hunger).div_ceil(kind.nutrition().unwrap()));
                return row(1, k, n, path.len() as u32);
            }
        }
        vec![reason]
    }

    pub(super) fn order_portion(
        &mut self,
        serial: u32,
        pawn: u32,
        item: u32,
        job: u8,
        cancel: bool,
    ) {
        let Some(i) = self.pawns.iter().position(|p| p.id == pawn) else {
            return;
        };
        if cancel {
            if self
                .active_portion()
                .is_some_and(|o| o.serial == serial && o.pawn == pawn && o.item == item)
                && matches!(self.pawns[i].job,Job::Eat{item:key} if key==item)
            {
                self.end_portion(format!(
                    "{} · retrait annulé, portion libérée.",
                    self.pawns[i].name
                ));
                self.abandon_job(i);
            }
            return;
        }
        if self.active_portion().is_some()
            || self
                .tail
                .portion
                .as_ref()
                .is_some_and(|o| o.ended == Some(self.tick))
        {
            return;
        }
        let offer = self.portion_offer(pawn);
        if !offer.starts_with(&[1, serial, pawn, item, job.into()]) {
            return;
        }
        let (n, x, y) = (offer[6], offer[7], offer[8]);
        let Some(path) = self.colonist_path(self.pawns[i].tile(), (x, y)) else {
            return;
        };
        self.abandon_job(i);
        let k = self.items.iter().position(|s| s.id == item).unwrap();
        let k = if n < self.items[k].count {
            let mut part = self.items[k].clone();
            self.items[k].count -= n;
            part.count = n;
            part.id = self.next_id;
            self.next_id += 1;
            self.items.push(part);
            self.items.len() - 1
        } else {
            k
        };
        let item = self.items[k].id;
        self.items[k].reserved_by = Some(pawn);
        self.pawns[i].set_path(path);
        self.pawns[i].job = Job::Eat { item };
        self.tail.portion = Some(Order {
            serial: serial.wrapping_add(1),
            pawn,
            item,
            arrived: false,
            ended: None,
        });
        self.log_portion(format!(
            "{} · portion réservée en ({x}, {y}), quantité {n}.",
            self.pawns[i].name
        ));
    }

    fn log_portion(&mut self, text: String) {
        let id = self.tail.portion.as_ref().unwrap().pawn;
        self.tail.history.note(self.next_event_seq, text);
        self.push_event(EventKind::Portion, id);
    }
    fn end_portion(&mut self, text: String) {
        self.tail.portion.as_mut().unwrap().ended = Some(self.tick);
        self.log_portion(text);
    }
    pub(super) fn interrupt_portion(&mut self, i: usize) {
        if self
            .active_portion()
            .is_some_and(|o| o.pawn == self.pawns[i].id)
        {
            self.end_portion(format!(
                "{} · retrait interrompu, réservation levée.",
                self.pawns[i].name
            ));
        }
    }
    pub(super) fn stop_portion(&mut self, i: usize, item: u32) -> bool {
        let p = &self.pawns[i];
        if !self
            .active_portion()
            .is_some_and(|o| o.pawn == p.id && o.item == item)
        {
            return false;
        }
        let Some(s) = self
            .items
            .iter()
            .find(|s| s.id == item && s.reserved_by == Some(p.id) && s.count > 0)
        else {
            self.end_portion(format!("{} · portion disparue ou périmée.", p.name));
            return true;
        };
        p.path.last().is_some_and(|&(x, y)| {
            !self
                .map
                .passable_for(x.into(), y.into(), self.work_walker(p.tile()))
        }) || !self.map.passable_for(s.x, s.y, self.work_walker(p.tile()))
    }
    /// Un pas distinct au point de retrait avant le geste de consommation.
    pub(super) fn receive_portion(&mut self, i: usize, item: u32) -> bool {
        let p = &self.pawns[i];
        if self
            .active_portion()
            .is_some_and(|o| o.pawn == p.id && o.item == item && !o.arrived)
        {
            self.tail.portion.as_mut().unwrap().arrived = true;
            self.log_portion(format!(
                "{} · portion remise sur place, repas en attente.",
                p.name
            ));
            return true;
        }
        false
    }
    pub(super) fn finish_portion(&mut self, i: usize, item: u32, n: u32) {
        let p = &self.pawns[i];
        if self
            .active_portion()
            .is_some_and(|o| o.pawn == p.id && o.item == item)
        {
            self.end_portion(format!("{} a mangé sa portion · quantité {n}.", p.name));
        }
    }
    pub(super) fn check_portion(&mut self) {
        let Some(o) = self.active_portion() else {
            return;
        };
        let (pawn, item) = (o.pawn, o.item);
        let p = self.pawns.iter().find(|p| {
            p.id == pawn
                && p.is_alive()
                && !p.is_downed()
                && matches!(p.job,Job::Eat{item:key} if key==item)
        });
        if p.is_none()
            || !self
                .items
                .iter()
                .any(|s| s.id == item && s.reserved_by == Some(pawn))
        {
            for s in &mut self.items {
                if s.id == item && s.reserved_by == Some(pawn) {
                    s.reserved_by = None
                }
            }
            self.end_portion("Retrait interrompu · bénéficiaire ou portion indisponible.".into());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Command, Faction, ItemKind, testmap::map_from};

    fn scene() -> (Sim, u32) {
        let mut s = Sim::from_map(5, map_from(&["............."; 7]));
        s.pawns.clear();
        s.items.clear();
        let id = s.spawn_pawn(1, 1, Faction::Colony);
        s.pawns[0].hunger = 200_000;
        s.spawn_item(ItemKind::Meal, 3, 10, 1);
        (s, id)
    }
    fn order(s: &Sim, id: u32, cancel: bool) -> Command {
        let offer = s.portion_offer(id);
        assert_eq!(offer[0], if cancel { 2 } else { 1 });
        Command::Portion {
            serial: offer[1],
            pawn: id,
            item: offer[3],
            job: offer[4] as u8,
            cancel,
        }
    }
    fn meals(s: &Sim) -> u32 {
        s.items
            .iter()
            .filter(|s| s.kind == ItemKind::Meal)
            .map(|s| s.count)
            .sum()
    }

    #[test]
    fn separate_pickup_and_consumption() {
        let (mut s, id) = scene();
        let cmd = order(&s, id, false);
        s.step(&[cmd.clone(), cmd]);
        assert_eq!(s.items.len(), 2);
        assert_eq!(s.items[0].count, 2);
        assert_eq!(s.items[0].reserved_by, None);
        assert_eq!(s.items[1].reserved_by, Some(id));
        for _ in 0..400 {
            if s.portion_offer(id)[0] == 3 {
                break;
            }
            s.step(&[]);
        }
        assert_eq!(s.portion_offer(id)[0], 3);
        assert!(s.pawns[0].is_hungry());
        assert_eq!(meals(&s), 3);
        let mut restored = Sim::restore(&s.snapshot()).unwrap();
        s.step(&[]);
        restored.step(&[]);
        assert_eq!(s.snapshot(), restored.snapshot());
        assert_eq!(meals(&s), 2);
        assert!(!s.pawns[0].is_hungry());
        assert_eq!(
            s.events()
                .iter()
                .filter(|e| e.kind == EventKind::Portion)
                .count(),
            3
        );
    }

    #[test]
    fn share_only_surplus() {
        let (mut s, id) = scene();
        let other = s.spawn_pawn(2, 2, Faction::Colony);
        s.pawns[1].hunger = 100_000;
        s.items[0].reserved_by = Some(other);
        assert_eq!(s.portion_offer(id), [10]);
        s.pawns[1].job = Job::Eat {
            item: s.items[0].id,
        };
        s.items[0].count = 1;
        assert_eq!(s.portion_offer(id), [10]);
        s.items[0].count = 2;
        s.apply(&order(&s, id, false));
        assert_eq!(s.items[0].reserved_by, Some(other));
        assert_eq!(s.items[0].count, 1);
        assert_eq!(s.items[1].reserved_by, Some(id));
    }

    #[test]
    fn stock_removed_or_route_closed() {
        for sold in [false, true] {
            let (mut s, id) = scene();
            s.map.set_zone(10, 1, crate::Zone::Stockpile);
            s.items[0].freshness = 500_000;
            s.step(&[order(&s, id, false)]);
            assert_eq!(s.items[0].freshness, s.items[1].freshness);
            if sold {
                assert_eq!(s.take_from_stock(ItemKind::Meal, 3, (1, 1)), 3);
            } else {
                s.map.set_feature(10, 1, crate::Feature::WallStone);
            }
            s.step(&[]);
            assert_eq!(meals(&s), if sold { 0 } else { 3 });
            assert!(s.active_portion().is_none());
            assert!(s.pawns[0].is_hungry());
            assert!(s.items.iter().all(|s| s.reserved_by.is_none()));
        }
    }

    #[test]
    fn two_beneficiaries_compete_for_one_meal() {
        let (mut s, id) = scene();
        let other = s.spawn_pawn(3, 3, Faction::Colony);
        s.pawns[1].hunger = 200_000;
        s.items[0].count = 1;
        s.step(&[order(&s, id, false), order(&s, other, false)]);
        assert_eq!(s.items[0].reserved_by, Some(id));
        for _ in 0..300 {
            s.step(&[])
        }
        assert_eq!(meals(&s), 0);
        assert!(s.pawns[1].is_hungry());
        assert!(!s.pawns[0].is_hungry());
    }

    #[test]
    fn interruption_releases_without_eating() {
        for mode in 0..4 {
            let (mut s, id) = scene();
            let cmd = order(&s, id, false);
            s.step(std::slice::from_ref(&cmd));
            match mode {
                0 => {
                    s.apply(&order(&s, id, true));
                    s.apply(&cmd);
                }
                1 => {
                    s.pawns[0].hp = 0;
                    s.remove_dead();
                    s.check_portion();
                }
                2 => {
                    s.items[1].freshness = 1;
                    s.spoil_items(120);
                    s.step(&[]);
                }
                _ => s.apply(&Command::MoveTo {
                    pawn: id,
                    x: 3,
                    y: 3,
                }),
            }
            assert!(s.active_portion().is_none(), "mode {mode}");
            assert_eq!(meals(&s), if mode == 2 { 2 } else { 3 });
            assert!(s.items.iter().all(|s| s.reserved_by != Some(id)));
        }
    }
}
