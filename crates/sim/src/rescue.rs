//! Ordre ponctuel de pansement. Le job reste la seule réservation du blessé.
use crate::{
    Command, EventKind, ItemKind, Job, Pawn, Sim, Tech, health::*, map::chebyshev, path, research,
};
use serde::{Deserialize, Serialize};

#[derive(Default, Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Orders {
    pub serial: u32,
    active: Vec<Mission>,
    // Écrit séparément sous le marqueur de suivi, pour relire les ordres v15.
    #[serde(skip)]
    pub follow: Vec<(u32, u8)>,
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Mission {
    patient: u32,
    helper: u32,
    start: u64,
    label: String,
}

impl Orders {
    fn remove(&mut self, i: usize) -> Mission {
        let m = self.active.remove(i);
        self.follow.retain(|&(id, _)| id != m.helper);
        m
    }
    pub(super) fn assigned(&self, id: u32) -> bool {
        self.active.iter().any(|m| m.helper == id)
    }
}
impl Sim {
    fn route_danger(&self, points: &[(u32, u32)]) -> usize {
        self.pawns
            .iter()
            .filter(|e| {
                e.is_raider_like()
                    && e.is_alive()
                    && !e.is_downed()
                    && points.iter().any(|&t| {
                        chebyshev(e.tile(), t)
                            <= if e.weapon == Some(ItemKind::Bow) {
                                crate::combat::BOW_RANGE
                            } else {
                                1
                            }
                    })
            })
            .count()
    }
    fn aid_candidate(&self, p: &Pawn) -> bool {
        p.is_alive()
            && p.is_colonist()
            && !p.is_downed()
            && !p.is_starving()
            && p.rest > 0
            && p.carrying.is_none()
            && self.displayed_job(p) != 33
            && matches!(
                p.job,
                Job::Idle
                    | Job::Move { manual: false }
                    | Job::Defend { .. }
                    | Job::Attack { .. }
                    | Job::Work { .. }
                    | Job::Build { .. }
                    | Job::Research { .. }
                    | Job::Hunt { .. }
                    | Job::Farm { .. }
                    | Job::Sleep { .. }
                    | Job::Chat { .. }
            )
    }
    fn medic(&self, id: u32) -> Option<&Pawn> {
        self.pawns
            .iter()
            .find(|p| matches!(p.job,Job::Tend{target,..}|Job::Rescue{target,..} if target==id))
    }
    fn patient(&self, id: u32) -> Option<&Pawn> {
        self.pawns
            .iter()
            .find(|p| p.id == id && p.is_colonist() && p.is_alive() && p.needs_tending())
    }

    // État après le pas : le prochain débit peut être dès le pas suivant.
    // Projection à débit constant, sans prédire les fermetures spontanées.
    fn bleed_deadline(&self, p: &Pawn) -> u32 {
        let rate = p.bleed_rate();
        if rate == 0 {
            return u32::MAX;
        }
        let next = (BLEED_INTERVAL - self.tick % BLEED_INTERVAL) % BLEED_INTERVAL;
        1 + next as u32 + (p.blood.div_ceil(rate) - 1) * BLEED_INTERVAL as u32
    }

    /// Une seule alerte, le délai le plus court puis le plus petit id.
    pub fn urgent_patient(&self) -> Option<u32> {
        self.pawns
            .iter()
            .filter(|p| p.is_colonist() && p.is_alive() && p.is_bleeding())
            .min_by_key(|p| (self.bleed_deadline(p), p.id))
            .map(|p| p.id)
    }

    /// Série, tick, état (1 libre, 2 choisi, 3 automatique, 4 transport),
    /// délai d'hémorragie, puis lignes décrites dans docs/protocol.md.
    pub fn first_aid(&self, id: u32) -> Vec<u32> {
        let Some(patient) = self.patient(id) else {
            return vec![];
        };
        let owner = self.medic(id);
        let state = match owner.map(|p| &p.job) {
            None => 1,
            Some(Job::Rescue { .. }) => 4,
            _ if self.tail.aid.active.iter().any(|m| m.patient == id) => 2,
            _ => 3,
        };
        let mut out = vec![
            self.tail.aid.serial,
            self.tick as u32,
            state,
            self.bleed_deadline(patient),
        ];
        if state == 4 {
            return out;
        }
        let step = research::tend_step(TEND_STEP, self.research.is_done(Tech::Medicine));
        let mut rows = Vec::new();
        for p in &self.pawns {
            if p.id == id {
                continue;
            }
            let (route, progress) = if let Some(current) = owner {
                if current.id != p.id {
                    continue;
                }
                let Job::Tend { progress, .. } = p.job else {
                    continue;
                };
                (p.path.iter().rev().copied().collect::<Vec<_>>(), progress)
            } else {
                if !self.aid_candidate(p) {
                    continue;
                }
                let Some(route) = self.aid_path(p.tile(), patient.tile()) else {
                    continue;
                };
                (route, 0)
            };
            let contact = self
                .tail
                .aid
                .follow
                .iter()
                .any(|r| r.0 == p.id)
                .then(|| patient.tile());
            let mut arrival = p.clone();
            let Some(walk) = self.walk_until(&mut arrival, &route, contact) else {
                continue;
            };
            let finish = walk
                + (self.scaled(TEND_TICKS) * 100)
                    .saturating_sub(progress)
                    .div_ceil(step);
            let first = if chebyshev(arrival.tile(), patient.tile()) > 1 {
                // Le rendez-vous est périmé. Une éventuelle reprise reste inconnue.
                u32::MAX
            } else if patient.is_bleeding() {
                walk + (HEMOSTASIS_TICKS * 100)
                    .saturating_sub(progress)
                    .div_ceil(step)
                    .max(1)
            } else {
                finish
            };
            let points: Vec<_> = std::iter::once(p.tile())
                .chain(route.iter().map(|&(x, y)| (x.into(), y.into())))
                .collect();
            let danger = self.route_danger(&points);
            let mut row = vec![
                p.id,
                p.job.code() as u32,
                p.melee.level as u32,
                p.manipulation_percent(),
                danger as u32,
                walk,
                first,
                finish,
                points.len() as u32,
            ];
            for (x, y) in points {
                row.extend([x, y])
            }
            rows.push(row);
        }
        rows.sort_unstable_by_key(|r| (r[6], r[0]));
        for row in rows {
            out.extend(row)
        }
        out
    }

    pub(super) fn order_aid(&mut self, c: &Command) {
        let Command::FirstAid {
            serial,
            seen,
            patient,
            helper,
            job,
            cancel,
        } = *c
        else {
            return;
        };
        if serial != self.tail.aid.serial || (self.tick as u32).wrapping_sub(seen) > 120 {
            return;
        }
        let Some(i) = self.pawns.iter().position(|p| p.id == helper) else {
            return;
        };
        if cancel {
            if matches!(self.pawns[i].job,Job::Tend{target,..} if target==patient)
                && self
                    .tail
                    .aid
                    .active
                    .iter()
                    .any(|m| m.patient == patient && m.helper == helper)
            {
                self.end_aid(helper, "annulé · retour au triage");
                self.abandon_job(i);
            }
            return;
        }
        let Some(v) = self.patient(patient) else {
            return;
        };
        let p = &self.pawns[i];
        if helper == patient
            || self.medic(patient).is_some()
            || !self.aid_candidate(p)
            || p.job.code() != i32::from(job)
        {
            return;
        }
        let Some(route) = self.aid_path(p.tile(), v.tile()) else {
            return;
        };
        let mission = Mission {
            helper,
            patient,
            start: self.tick,
            label: format!("{} → {}", p.name, v.name),
        };
        self.abandon_job(i);
        self.pawns[i].job = Job::Tend {
            target: patient,
            progress: 0,
        };
        self.pawns[i].set_path(route);
        self.tail.aid.serial = self.tail.aid.serial.wrapping_add(1).max(1);
        self.aid_note(&mission, "ordre reçu", false);
        self.tail.aid.active.push(mission);
    }
    fn aid_note(&mut self, m: &Mission, reason: &str, completed_tick: bool) {
        self.tail.history.note(
            self.next_event_seq,
            format!(
                "{} · {} (+{} ticks)",
                m.label,
                reason,
                self.tick.saturating_sub(m.start) + u64::from(completed_tick)
            ),
        );
        self.push_event(EventKind::FirstAid, m.patient);
    }
    pub(super) fn end_aid(&mut self, helper: u32, reason: &str) {
        if let Some(i) = self.tail.aid.active.iter().position(|m| m.helper == helper) {
            let m = self.tail.aid.remove(i);
            self.aid_note(&m, reason, false);
        }
    }
    pub(super) fn interrupt_aid(&mut self, i: usize) {
        if !self.tail.aid.active.is_empty() {
            let p = &self.pawns[i];
            let reason = if !p.is_alive() {
                "interrompu · secouriste perdu"
            } else if p.is_downed() {
                "interrompu · secouriste à terre"
            } else if p.is_starving() || p.rest == 0 {
                "interrompu · besoin vital"
            } else {
                "interrompu · autre priorité"
            };
            self.end_aid(p.id, reason)
        }
    }
    pub(super) fn compress_aid(&mut self, i: usize, target: u32) {
        if let Some(m) = self
            .tail
            .aid
            .active
            .iter()
            .find(|m| m.helper == self.pawns[i].id && m.patient == target)
            .cloned()
        {
            self.aid_note(&m, "saignement arrêté", true)
        }
    }
    pub(super) fn finish_aid(&mut self, i: usize, target: u32) {
        if let Some(index) = self
            .tail
            .aid
            .active
            .iter()
            .position(|m| m.patient == target && m.helper == self.pawns[i].id)
        {
            let m = self.tail.aid.remove(index);
            self.aid_note(&m, "pansement terminé", true)
        }
    }
    // Seulement à l'arrivée ou après rupture du contact pendant le geste.
    // Le même Tend garde la réservation et le travail déjà effectué.
    pub(super) fn follow_patient(&mut self, i: usize, k: usize) {
        let p = &self.pawns[i];
        let helper = p.id;
        let Some(m) = self
            .tail
            .aid
            .active
            .iter()
            .find(|m| m.helper == helper)
            .cloned()
        else {
            self.abandon_job(i);
            return;
        };
        let retries = self
            .tail
            .aid
            .follow
            .iter()
            .find(|r| r.0 == helper)
            .map_or(0, |r| r.1);
        let from = p.tile();
        let to = self.pawns[k].tile();
        let reason = if retries >= 2 {
            "interrompu · blessé encore en mouvement après deux reprises"
        } else if chebyshev(from, to) > 8 {
            "interrompu · blessé trop loin"
        } else if let Some(route) = self.aid_path(from, to) {
            let points: Vec<_> = std::iter::once(from)
                .chain(route.iter().map(|&(x, y)| (x.into(), y.into())))
                .collect();
            if route.len() > 8 {
                "interrompu · détour trop long"
            } else if self.route_danger(&points) > 1 {
                "interrompu · plusieurs ennemis sur le nouveau trajet"
            } else {
                self.tail.aid.follow.retain(|r| r.0 != helper);
                self.tail.aid.follow.push((helper, retries + 1));
                self.pawns[i].set_path(route);
                self.aid_note(
                    &m,
                    if retries == 0 {
                        "trajet recalculé · 1/2"
                    } else {
                        "trajet recalculé · 2/2"
                    },
                    false,
                );
                return;
            }
        } else {
            "interrompu · blessé inaccessible ou trajet en feu"
        };
        self.end_aid(helper, reason);
        self.abandon_job(i);
    }
    pub(super) fn aid_blocked(&self, i: usize, target: u32) -> bool {
        let p = &self.pawns[i];
        self.tail
            .aid
            .active
            .iter()
            .any(|m| m.patient == target && m.helper == p.id)
            && (p.is_starving()
                || p.rest == 0
                || self.map.fire_at(p.tile().0, p.tile().1) > 0
                || p.path.last().is_some_and(|&(x, y)| {
                    !self
                        .map
                        .passable_for(x.into(), y.into(), path::Walker::COLONIST)
                        || self.map.fire_at(x.into(), y.into()) > 0
                }))
    }
    pub(super) fn check_aid(&mut self) {
        for i in (0..self.tail.aid.active.len()).rev() {
            let m = &self.tail.aid.active[i];
            if self.patient(m.patient).is_none()
                || self.medic(m.patient).is_none_or(|p| p.id != m.helper)
            {
                let (helper, patient) = (m.helper, m.patient);
                let reason = if !self.pawns.iter().any(|p| p.id == patient && p.is_alive()) {
                    "interrompu · blessé perdu"
                } else if self.patient(patient).is_none() {
                    "interrompu · soins devenus inutiles"
                } else {
                    "interrompu · secouriste indisponible"
                };
                self.end_aid(helper, reason);
                if let Some(k) = self.pawns.iter().position(|p| {
                    p.id == helper && matches!(p.job,Job::Tend{target,..} if target==patient)
                }) {
                    self.abandon_job(k)
                }
            }
        }
    }
}
