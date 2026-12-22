//! Une mission prioritaire à la fois. La dépouille et le poste sont ceux du
//! métier normal. Le suivi ne possède ni charge ni progression en double.
use crate::{
    Command, EventKind, Feature, Job, Reservation, Sim, Species, WorkType, map::chebyshev,
};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Order {
    serial: u32,
    pawn: u32,
    item: u32,
    pub ended: Option<u64>,
}

impl Sim {
    fn active_order(&self) -> Option<&Order> {
        self.tail.butchery.as_ref().filter(|o| o.ended.is_none())
    }

    pub fn has_carcass(&self) -> bool {
        self.active_order().is_some()
            || self
                .items
                .iter()
                .any(|s| s.kind.is_animal_corpse() && s.count > 0)
            || self
                .pawns
                .iter()
                .any(|p| matches!(p.job, Job::Butcher { .. }))
    }

    fn butcher_danger(&self) -> bool {
        self.map.fire_count() > 0
            || self.raider_alive()
            || self
                .pawns
                .iter()
                .any(|p| p.is_colonist() && p.is_alive() && (p.is_downed() || p.is_bleeding()))
    }

    fn butcher_needs(&self, i: usize) -> bool {
        let p = &self.pawns[i];
        p.is_tired()
            || p.sick
            || p.is_starving()
            || (p.is_hungry() && self.food_available() && self.meal_route(i).is_some())
    }

    /// État, série, pile, colon, poste x/y, métier, pas aller/retour, case
    /// de la prise x/y, genre. Le premier élément seul indique un blocage.
    pub fn butcher_offer(&self) -> Vec<u32> {
        let active = self.active_order();
        let serial = self.tail.butchery.as_ref().map_or(0, |o| o.serial);
        let stack = self
            .items
            .iter()
            .filter(|s| s.kind.is_animal_corpse() && s.count > 0)
            .min_by_key(|s| (s.reserved_by.is_some(), s.id));
        if active.is_some() || stack.is_none_or(|s| s.reserved_by.is_some()) {
            for p in &self.pawns {
                if let Job::Butcher {
                    item,
                    spot,
                    picked,
                    progress,
                } = p.job
                {
                    if active.is_some_and(|o| o.pawn != p.id || o.item != item) {
                        continue;
                    }
                    let phase = if !picked {
                        0
                    } else if progress == 0 {
                        1
                    } else {
                        2
                    };
                    return vec![
                        if active.is_some() { 2 } else { 3 },
                        serial,
                        item,
                        p.id,
                        spot.0,
                        spot.1,
                        21,
                        phase,
                        p.path.len() as u32,
                    ];
                }
            }
        }
        let Some(s) = stack else { return vec![] };
        if let Some(id) = s.reserved_by {
            return vec![4, serial, s.id, id];
        }
        if self.butcher_danger() {
            return vec![5];
        }
        if self.map.crafting_spot_count() == 0 {
            return vec![6];
        }
        let at = (s.x, s.y);
        let mut spots = Vec::new();
        for y in 0..self.map.height() {
            for x in 0..self.map.width() {
                if self.map.feature(x, y) == Feature::CraftingSpot && !self.is_reserved(x, y) {
                    spots.push((chebyshev(at, (x, y)), x, y));
                }
            }
        }
        if spots.is_empty() {
            return vec![7];
        }
        spots.sort_unstable();
        let Some((x, y, back)) = spots.into_iter().take(6).find_map(|(_, x, y)| {
            self.colonist_adjacent(at, (x, y))
                .map(|path| (x, y, path.len() as u32))
        }) else {
            return vec![8];
        };
        let mut candidates = Vec::new();
        let mut reason = 9;
        for (i, p) in self.pawns.iter().enumerate() {
            if !p.is_colonist() || !p.is_alive() || p.priorities[WorkType::Cook as usize] == 0 {
                continue;
            }
            reason = reason.max(10);
            if p.carrying.is_some()
                || self.displayed_job(p) == 33
                || !matches!(
                    p.job,
                    Job::Idle
                        | Job::Research { .. }
                        | Job::Haul { picked: false, .. }
                        | Job::Work { .. }
                        | Job::Farm { .. }
                )
            {
                continue;
            }
            reason = 11;
            if p.is_starving() || p.is_tired() || p.sick {
                continue;
            }
            candidates.push((chebyshev(p.tile(), at), p.tile(), p.id, i));
        }
        candidates.sort_unstable();
        for (_, tile, id, i) in candidates.into_iter().take(6) {
            if self.butcher_needs(i) {
                continue;
            }
            reason = 12;
            if let Some(path) = self.colonist_path(tile, at) {
                return vec![
                    1,
                    serial,
                    s.id,
                    id,
                    x,
                    y,
                    self.pawns[i].job.code() as u32,
                    path.len() as u32,
                    back,
                    s.x,
                    s.y,
                    s.kind as u32,
                ];
            }
        }
        vec![reason]
    }

    pub(super) fn assign_butcher(&mut self, command: &Command) {
        let Command::AssignButcher {
            serial,
            item,
            pawn,
            x,
            y,
            job,
            cancel,
        } = *command
        else {
            return;
        };
        if cancel {
            if self
                .active_order()
                .is_some_and(|o| o.serial == serial && o.item == item && o.pawn == pawn)
            {
                if let Some(i) = self.pawns.iter().position(|p| {
                    p.id == pawn && matches!(p.job,Job::Butcher{item:id,..} if id==item)
                }) {
                    self.end_butchery(format!(
                        "{} · mission annulée. La cuisine automatique reste active.",
                        self.pawns[i].name
                    ));
                    self.abandon_job(i);
                }
            }
            return;
        }
        if self.active_order().is_some()
            || self
                .tail
                .butchery
                .as_ref()
                .is_some_and(|o| o.ended == Some(self.tick))
        {
            return;
        }
        let offer = self.butcher_offer();
        if !offer.starts_with(&[1, serial, item, pawn, x, y, u32::from(job)]) {
            return;
        }
        let i = self.pawns.iter().position(|p| p.id == pawn).unwrap();
        let j = self.items.iter().position(|s| s.id == item).unwrap();
        let Some(path) = self.colonist_path(self.pawns[i].tile(), (offer[9], offer[10])) else {
            return;
        };
        self.abandon_job(i);
        self.items[j].reserved_by = Some(pawn);
        self.reservations.push(Reservation { x, y, pawn });
        self.pawns[i].set_path(path);
        self.pawns[i].job = Job::Butcher {
            spot: (x, y),
            item,
            picked: false,
            progress: 0,
        };
        self.tail.butchery = Some(Order {
            serial: serial.wrapping_add(1),
            item,
            pawn,
            ended: None,
        });
        self.log_butchery(format!(
            "{} prend en charge la dépouille. Poste ({x}, {y}) réservé.",
            self.pawns[i].name
        ));
    }

    fn log_butchery(&mut self, text: String) {
        self.tail.history.note(self.next_event_seq, text);
        self.push_event(EventKind::Butchery, 0);
    }
    fn end_butchery(&mut self, text: String) {
        self.tail.butchery.as_mut().unwrap().ended = Some(self.tick);
        self.log_butchery(text);
    }

    pub(super) fn butcher_unsafe(&self, i: usize, spot: (u32, u32)) -> bool {
        let p = &self.pawns[i];
        self.active_order().is_some_and(|o| o.pawn == p.id)
            && (self.butcher_danger()
                || self.butcher_needs(i)
                || p.priorities[WorkType::Cook as usize] == 0
                || p.path.last().is_some_and(|&(x, y)| {
                    !self
                        .map
                        .passable_for(x.into(), y.into(), crate::path::Walker::COLONIST)
                })
                || !self
                    .reservations
                    .iter()
                    .any(|r| r.pawn == p.id && (r.x, r.y) == spot))
    }

    pub(super) fn interrupt_butchery(&mut self, i: usize) {
        if self
            .active_order()
            .is_some_and(|o| o.pawn == self.pawns[i].id)
        {
            self.end_butchery(format!(
                "{} · mission interrompue avant le dépeçage.",
                self.pawns[i].name
            ));
        }
    }

    pub(super) fn finish_butchery(&mut self, i: usize, species: Species) {
        if self
            .active_order()
            .is_some_and(|o| o.pawn == self.pawns[i].id)
        {
            self.end_butchery(format!(
                "{} a dépecé la prise · +{} viande, +{} cuir au sol.",
                self.pawns[i].name,
                species.meat(),
                species.leather()
            ));
        }
    }

    pub(super) fn check_butchery(&mut self) {
        if let Some(o) = self.active_order() {
            if !self
                .pawns
                .iter()
                .any(|p| p.id == o.pawn && matches!(p.job,Job::Butcher{item,..} if item==o.item))
            {
                self.end_butchery("Mission interrompue avant le dépeçage.".into());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Faction, ItemKind, testmap::map_from};

    fn scene() -> Sim {
        let mut s = Sim::from_map(5, map_from(&["............."; 7]));
        s.pawns.clear();
        s.items.clear();
        s.spawn_pawn(1, 1, Faction::Colony);
        s.map.set_feature(10, 3, Feature::CraftingSpot);
        s.spawn_item(ItemKind::DeerCorpse, 1, 1, 1);
        s
    }
    fn order(s: &Sim, cancel: bool) -> Command {
        let offer = s.butcher_offer();
        assert_eq!(offer[0], if cancel { 2 } else { 1 });
        Command::AssignButcher {
            serial: offer[1],
            item: offer[2],
            pawn: offer[3],
            x: offer[4],
            y: offer[5],
            job: offer[6] as u8,
            cancel,
        }
    }
    fn count(s: &Sim, kind: ItemKind) -> u32 {
        s.items
            .iter()
            .filter(|v| v.kind == kind)
            .map(|v| v.count)
            .sum()
    }
    #[test]
    fn once_even_when_repeated_and_reloaded() {
        let mut s = scene();
        let initial = s.snapshot();
        let cmd = order(&s, false);
        assert_eq!(s.snapshot(), initial);
        s.step(&[cmd.clone(), cmd.clone()]);
        assert!(s.pawns[0].carrying.is_some());
        let mut restored = Sim::restore(&s.snapshot()).unwrap();
        for _ in 0..4000 {
            s.step(&[]);
            restored.step(&[]);
            if s.active_order().is_none() {
                break;
            }
        }
        assert_eq!(s.snapshot(), restored.snapshot());
        assert_eq!(count(&s, ItemKind::Meat), Species::Deer.meat());
        assert_eq!(count(&s, ItemKind::Leather), Species::Deer.leather());
        assert_eq!(count(&s, ItemKind::DeerCorpse), 0);
        assert_eq!(
            s.events()
                .iter()
                .filter(|e| e.kind == EventKind::Butchery)
                .count(),
            2
        );
        s.apply(&cmd);
        assert!(s.active_order().is_none());
    }
    #[test]
    fn stale_offer_cannot_evict_another_worker() {
        let mut s = scene();
        let cmd = order(&s, false);
        s.reservations.push(Reservation {
            x: 10,
            y: 3,
            pawn: 999,
        });
        assert_eq!(s.butcher_offer(), [7]);
        let before = s.snapshot();
        s.apply(&cmd);
        assert_eq!(s.snapshot(), before);
        s.reservations.clear();
        s.items[0].reserved_by = Some(999);
        assert_eq!(s.butcher_offer()[0], 4);
        s.apply(&cmd);
        assert_eq!(s.items[0].reserved_by, Some(999));
        s.items[0].reserved_by = None;
        s.pawns[0].rest = 1;
        s.apply(&cmd);
        assert_eq!(s.butcher_offer(), [11]);
        assert!(s.active_order().is_none());
    }
    #[test]
    fn stale_cancel_does_not_interrupt_a_new_order() {
        let mut s = scene();
        let start = order(&s, false);
        s.apply(&start);
        let cancel = order(&s, true);
        s.step(std::slice::from_ref(&cancel));
        let next = order(&s, false);
        s.step(&[next, cancel]);
        assert_eq!(s.butcher_offer()[0], 2);
    }

    #[test]
    fn interruption_returns_the_carcass_without_reward() {
        for reason in 0..6 {
            let mut s = scene();
            let start = order(&s, false);
            s.step(std::slice::from_ref(&start));
            let cancel = order(&s, true);
            match reason {
                0 => s.step(&[cancel, start]),
                1 => {
                    s.pawns[0].hunger = 1;
                    s.step(&[])
                }
                2 => {
                    s.map.set_feature(10, 3, Feature::None);
                    s.step(&[])
                }
                3 => {
                    s.spawn_pawn(12, 6, Faction::Raider);
                    s.step(&[])
                }
                4 => {
                    let &(x, y) = s.pawns[0].path.last().unwrap();
                    s.map.set_feature(x.into(), y.into(), Feature::Rock);
                    s.step(&[])
                }
                _ => {
                    s.pawns[0].rest = 1;
                    s.step(&[])
                }
            }
            assert!(s.active_order().is_none());
            assert!(!s.is_reserved(10, 3));
            assert_eq!(count(&s, ItemKind::DeerCorpse), 1);
            assert_eq!(count(&s, ItemKind::Meat), 0);
            assert!(!s.story_notes().join(" ").contains("a dépecé"));
        }
    }
}
