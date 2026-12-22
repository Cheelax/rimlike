//! Relève volontaire. L'aperçu ne réserve rien. Seul le vrai travail de chasse
//! peut aboutir à une dépouille, qui reste à transporter puis à dépecer.
use crate::{EventKind, Feature, Job, Sim, WorkType, jobs::may_hunt, map::chebyshev};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Relief {
    pawn: u32,
    helper: u32,
    animal: u32,
    until: u64,
    active: bool,
    pub hit: bool,
}

impl Sim {
    // Une chasse déjà engagée prime lorsque son titulaire a besoin de dormir.
    pub fn relief_target(&self) -> Option<(u32, u32, bool)> {
        if self
            .tail
            .relief
            .as_ref()
            .is_some_and(|r| r.active || self.tick < r.until)
        {
            return None;
        }
        for p in &self.pawns {
            if let Job::Hunt { target } = p.job {
                if p.is_colonist()
                    && p.is_alive()
                    && p.is_tired()
                    && self
                        .pawns
                        .iter()
                        .any(|a| a.id == target && a.hunted && a.is_alive())
                {
                    return Some((p.id, target, true));
                }
            }
        }
        let (id, _, _) = self.food_shortage()?;
        let p = self.pawns.iter().find(|p| p.id == id)?;
        let a = self
            .pawns
            .iter()
            .filter(|a| {
                a.faction == crate::Faction::Animal
                    && a.is_alive()
                    && matches!(
                        a.species,
                        Some(crate::Species::Deer | crate::Species::Rabbit)
                    )
                    && !a.tame_marked
                    && !a.hunted
                    && !self
                        .pawns
                        .iter()
                        .any(|h| matches!(h.job,Job::Hunt{target} if target==a.id))
            })
            .min_by_key(|a| (chebyshev(p.tile(), a.tile()), a.tile(), a.id))?;
        Some((id, a.id, false))
    }

    /// Colon, gibier, transfert, aide, métier, pas d'approche, pas jusqu'au
    /// poste, avis. MAX indique un trajet non trouvé. Vide hors décision.
    pub fn relief_offer(&self) -> Vec<u32> {
        let Some((id, target, transfer)) = self.relief_target() else {
            return vec![];
        };
        let pawn = self.pawns.iter().find(|p| p.id == id).unwrap();
        let at = self.pawns.iter().find(|a| a.id == target).unwrap().tile();
        let mut out = vec![id, target, u32::from(transfer)];
        if self.map.fire_count() > 0
            || self.raider_alive()
            || self
                .pawns
                .iter()
                .any(|p| p.is_colonist() && (p.is_downed() || p.is_bleeding()))
        {
            return out;
        }
        let mut helpers: Vec<_> = self
            .pawns
            .iter()
            .filter(|p| {
                p.id != id
                    && p.is_colonist()
                    && p.is_alive()
                    && !p.is_starving()
                    && !p.is_tired()
                    && !p.sick
                    && p.carrying.is_none()
                    && p.opinion_of(id) >= 0
                    && pawn.opinion_of(p.id) >= 0
                    && p.priorities[WorkType::Designated as usize] != 0
                    && self.displayed_job(p) != 33
                    && matches!(
                        p.job,
                        Job::Idle | Job::Research { .. } | Job::Haul { picked: false, .. }
                    )
                    && may_hunt(p.weapon, chebyshev(p.tile(), at))
            })
            .collect();
        helpers.sort_by_key(|p| {
            (
                -(p.opinion_of(id) + pawn.opinion_of(p.id)),
                chebyshev(p.tile(), pawn.tile()),
                p.id,
            )
        });
        for h in helpers.into_iter().take(6) {
            let path = self.colonist_adjacent(h.tile(), at);
            let steps = path.map_or(u32::MAX, |p| p.len() as u32);
            if out.len() == 3 || steps != u32::MAX {
                out.truncate(3);
                out.extend([
                    h.id,
                    h.job.code() as u32,
                    steps,
                    u32::MAX,
                    h.opinion_of(id) as u32,
                ]);
            }
            if steps == u32::MAX || self.colonist_path(h.tile(), at).is_none() {
                continue;
            }
            if self.map.crafting_spot_count() == 0
                || !self.pawns.iter().any(|p| {
                    p.is_colonist()
                        && p.is_alive()
                        && p.priorities[WorkType::Cook as usize] != 0
                        && self.colonist_path(p.tile(), at).is_some()
                })
            {
                break;
            }
            let mut spots = Vec::new();
            for y in 0..self.map.height() {
                for x in 0..self.map.width() {
                    if self.map.feature(x, y) == Feature::CraftingSpot && !self.is_reserved(x, y) {
                        spots.push((chebyshev(at, (x, y)), x, y))
                    }
                }
            }
            spots.sort_unstable();
            for (_, x, y) in spots.into_iter().take(6) {
                if let Some(p) = self.colonist_adjacent(at, (x, y)) {
                    out[6] = p.len() as u32;
                    break;
                }
            }
            break;
        }
        out
    }

    pub(super) fn relieve(&mut self, pawn: u32, helper: u32, animal: u32, job: u8, accept: bool) {
        let offer = self.relief_offer();
        if offer.len() != 8
            || offer[0] != pawn
            || offer[1] != animal
            || offer[3] != helper
            || offer[4] != u32::from(job)
            || offer[6] == u32::MAX
        {
            return;
        }
        self.tail.relief = Some(Relief {
            pawn,
            helper,
            animal,
            until: self.tick + u64::from(self.ticks_per_day() / 4),
            active: accept,
            hit: false,
        });
        if !accept {
            return;
        }
        let a = self.pawns.iter().position(|p| p.id == pawn).unwrap();
        let b = self.pawns.iter().position(|p| p.id == helper).unwrap();
        if offer[2] == 1 {
            self.abandon_job(a)
        }
        self.abandon_job(b);
        self.set_hunted(animal, true);
        self.pawns[b].job = Job::Hunt { target: animal };
        self.log_relief(format!(
            "{} part chasser pour {}.",
            self.pawns[b].name, self.pawns[a].name
        ));
    }

    fn log_relief(&mut self, text: String) {
        self.tail.history.note(self.next_event_seq, text);
        self.push_event(EventKind::Relief, 0);
    }

    pub(super) fn relief_health(&self, i: usize, target: u32) -> Option<u32> {
        let r = self.tail.relief.as_ref()?;
        if !r.active || r.helper != self.pawns[i].id || r.animal != target {
            return None;
        }
        self.pawns.iter().find(|p| p.id == target).map(|p| p.hp)
    }

    pub(super) fn relief_carcass(&mut self, id: u32) {
        let Some(r) = self.tail.relief.as_mut() else {
            return;
        };
        if !r.active || r.animal != id || !r.hit {
            return;
        }
        r.active = false;
        let (a, b) = (r.pawn, r.helper);
        let Some(h) = self
            .pawns
            .iter()
            .find(|p| p.id == b && p.is_alive() && matches!(p.job,Job::Hunt{target} if target==id))
        else {
            self.log_relief("Relève interrompue.".into());
            return;
        };
        let name = h.name.clone();
        let Some(p) = self.pawns.iter_mut().find(|p| p.id == a && p.is_alive()) else {
            self.log_relief(format!("{name} a participé à la chasse. Dépouille au sol."));
            return;
        };
        let before = p.opinion_of(b);
        // Le geste change l’avis sans inventer une conversation.
        p.remember(b, 5, p.last_chat_with(b));
        let text = format!(
            "{name} a participé à la chasse. Dépouille à dépecer. Avis de {} sur {name} {:+}.",
            p.name,
            p.opinion_of(b) - before
        );
        self.log_relief(text);
    }

    pub(super) fn check_relief(&mut self) {
        let Some(r) = self.tail.relief.as_ref().filter(|r| r.active) else {
            return;
        };
        let h = self.pawns.iter().position(|p| {
            p.id == r.helper && matches!(p.job,Job::Hunt{target} if target==r.animal)
        });
        let animal = r.animal;
        let r_helper = r.helper;
        if let Some(i) = h {
            if self.pawns.iter().any(|p| p.id == animal && p.hunted)
                && !self.pawns[i].is_tired()
                && !self
                    .pawns
                    .iter()
                    .any(|p| p.is_colonist() && (p.is_downed() || p.is_bleeding()))
            {
                return;
            }
            self.abandon_job(i);
        }
        self.tail.relief.as_mut().unwrap().active = false;
        let name = self
            .pawns
            .iter()
            .find(|p| p.id == r_helper)
            .map_or("Le camarade", |p| p.name.as_str());
        self.log_relief(format!(
            "{name} ne poursuit plus la relève. Aucun gain de relation."
        ));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Command, Faction, Species, testmap::map_from};

    fn scene() -> (Sim, u32, u32, u32) {
        let mut s = Sim::from_map(5, map_from(&["............."; 7]));
        s.pawns.clear();
        let a = s.spawn_pawn(1, 1, Faction::Colony);
        let b = s.spawn_pawn(6, 3, Faction::Colony);
        let animal = s.spawn_animal(7, 3, Species::Deer);
        s.pawn_mut(a).unwrap().rest = 100;
        s.pawn_mut(a).unwrap().job = Job::Hunt { target: animal };
        s.set_hunted(animal, true);
        s.map.set_feature(3, 3, Feature::CraftingSpot);
        (s, a, b, animal)
    }

    #[test]
    fn tired_hunter_is_replaced_once() {
        let (mut s, a, b, animal) = scene();
        let cmd = Command::Relieve {
            pawn: a,
            helper: b,
            animal,
            job: 0,
            accept: true,
        };
        let bytes = s.snapshot();
        assert_eq!(s.relief_offer()[2], 1);
        assert_eq!(s.snapshot(), bytes);
        s.step(&[cmd.clone(), cmd]);
        for _ in 0..4000 {
            if !s.tail.relief.as_ref().unwrap().active {
                break;
            }
            s.step(&[]);
        }
        assert!(matches!(s.pawn_mut(a).unwrap().job, Job::Sleep { .. }));
        assert_eq!(s.pawn_mut(a).unwrap().opinion_of(b), 5);
        assert_eq!(s.pawn_mut(a).unwrap().last_chat_with(b), 0);
        assert_eq!(
            s.events()
                .iter()
                .filter(|e| e.kind == EventKind::Relief)
                .count(),
            2
        );
        assert_eq!(
            s.items.iter().filter(|p| p.kind.is_animal_corpse()).count(),
            1
        );
        assert!(!s.items.iter().any(|p| p.kind.is_food()));
        assert!(s.relief_offer().is_empty());
    }

    #[test]
    fn interruption_does_not_create_gratitude_or_duplicate_work() {
        let (mut s, a, b, animal) = scene();
        let other = s.spawn_pawn(2, 2, Faction::Colony);
        s.pawn_mut(b).unwrap().remember(a, 10, 0);
        s.pawn_mut(b).unwrap().job = Job::Research { bench: (4, 1) };
        s.reservations.push(crate::Reservation {
            x: 4,
            y: 1,
            pawn: b,
        });
        let offer = s.relief_offer();
        assert_eq!(&offer[3..5], &[b, 24]);
        s.relieve(a, b, animal, 0, true);
        assert!(s.tail.relief.is_none());
        s.relieve(a, b, animal, 24, true);
        assert!(!s.is_reserved(4, 1));
        assert_eq!(
            s.pawns
                .iter()
                .filter(|p| matches!(p.job, Job::Hunt { .. }))
                .count(),
            1
        );
        s.step(&[Command::Hunt { animal, on: false }]);
        assert!(!s.tail.relief.as_ref().unwrap().active);
        assert_eq!(s.pawn_mut(a).unwrap().opinion_of(b), 0);
        assert_eq!(s.pawn_mut(a).unwrap().opinion_of(other), 0);
        assert!(s.items.is_empty());
    }

    #[test]
    fn blocked_or_changed_offer_leaves_jobs_alone() {
        let (mut s, a, b, animal) = scene();
        s.map.set_feature(3, 3, Feature::None);
        assert_eq!(s.relief_offer()[6], u32::MAX);
        s.relieve(a, b, animal, 0, true);
        assert!(s.tail.relief.is_none());
        s.map.set_feature(3, 3, Feature::CraftingSpot);
        s.reservations.push(crate::Reservation {
            x: 3,
            y: 3,
            pawn: a,
        });
        assert_eq!(s.relief_offer()[6], u32::MAX);
        s.reservations.clear();
        for y in 0..7 {
            s.map.set_feature(5, y, Feature::WallWood);
        }
        assert_eq!(s.relief_offer()[6], u32::MAX);
        for y in 0..7 {
            s.map.set_feature(5, y, Feature::None);
            s.map.set_feature(8, y, Feature::WallWood);
        }
        s.pawn_mut(b).unwrap().weapon = Some(crate::ItemKind::Bow);
        let remote = s.spawn_animal(11, 3, Species::Rabbit);
        s.set_hunted(remote, true);
        s.pawn_mut(a).unwrap().job = Job::Hunt { target: remote };
        assert_eq!(s.relief_offer()[5], u32::MAX);
        s.pawn_mut(a).unwrap().job = Job::Hunt { target: animal };
        s.pawn_mut(b).unwrap().job = Job::Move { manual: true };
        assert_eq!(s.relief_offer().len(), 3);
        s.relieve(a, b, animal, 0, true);
        assert!(s.tail.relief.is_none());
        assert!(matches!(s.pawn_mut(a).unwrap().job, Job::Hunt { .. }));
    }
}
