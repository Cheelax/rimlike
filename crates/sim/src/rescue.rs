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
mod meeting;

// Commande 45, bits 31 et 30 de danger. Le bit 30 seul est invalide.
// Dans follow, 128 réserve le repli avant le départ, 1 et 2 restent
// les reprises normales. Une reprise consomme aussi la demande de repli.
const MEET: u32 = 1 << 30;
const PENDING: u8 = 128;
const SUPPORT: u32 = 1 << 31;

struct Estimate {
    danger: u32,
    walk: u32,
    first: u32,
    finish: u32,
    points: Vec<(u32, u32)>,
}
impl Estimate {
    fn encode(self, p: &Pawn, reason: Option<u32>) -> Vec<u32> {
        let mut row = vec![
            p.id,
            p.job.code() as u32,
            p.melee.level as u32,
            p.manipulation_percent(),
            self.danger,
            self.walk,
            self.first,
            self.finish,
            self.points.len() as u32,
        ];
        if let Some(reason) = reason {
            row.push(reason);
        }
        for (x, y) in self.points {
            row.extend([x, y])
        }

        row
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
    // Un rendez-vous encore valable reste prioritaire. Sur une cible mobile,
    // couper au contact sans la poursuivre. Une fois au sol, bifurquer au
    // premier pas suivant le débit sanguin.
    fn stale_triage(&self, p: &Pawn, patient: &Pawn) -> bool {
        matches!(p.job,Job::Tend{target,progress:0} if target==patient.id)
            && patient.is_bleeding()
            && !self.tail.aid.assigned(p.id)
            && p.path
                .first()
                .is_some_and(|&(x, y)| chebyshev((x.into(), y.into()), patient.tile()) > 1)
    }

    pub(super) fn redirect_triage(&mut self, i: usize, k: usize) {
        let p = &self.pawns[i];
        let patient = &self.pawns[k];
        if !self.stale_triage(p, patient) {
            return;
        }
        let (x, y) = p.tile();
        let to = patient.tile();
        if chebyshev((x, y), to) <= 1 {
            self.pawns[i].path.clear();
            return;
        }
        // Un contrôle après chaque débit, seulement en fin de trajet.
        if !patient.is_downed()
            || p.path.len() > 12
            || chebyshev((x, y), to) > 12
            || self.tick % BLEED_INTERVAL != 1
            || self.map.fire_at(x, y) != 0
            || p.path
                .iter()
                .any(|&(a, b)| chebyshev((a.into(), b.into()), to) <= 1)
        {
            return;
        }
        self.count_job_path(1);
        let Some(mut route) =
            path::find_path_bounded(&self.map, (x, y), to, path::Walker::FIREFIGHTER, 128)
        else {
            return;
        };
        if route.len() > 12 {
            return;
        }
        // S'arrêter au premier voisin. Refuser toute exposition nouvelle.
        let Some(end) = route
            .iter()
            .position(|&(a, b)| chebyshev((a.into(), b.into()), to) <= 1)
        else {
            return;
        };
        route.truncate(end + 1);
        let points: Vec<_> = std::iter::once((x, y))
            .chain(route.iter().map(|&(a, b)| (a.into(), b.into())))
            .collect();
        if self.safe_turn(&points) {
            self.pawns[i].set_path(route);
        }
    }

    // Aucune entrée dans un rayon de tir. Si le départ est déjà couvert
    // par un seul ennemi, permettre de s'en éloigner sans s'en rapprocher.
    fn safe_turn(&self, points: &[(u32, u32)]) -> bool {
        let mut exposed = false;
        for e in self
            .pawns
            .iter()
            .filter(|e| e.is_raider_like() && e.is_alive() && !e.is_downed())
        {
            let range = if e.weapon == Some(ItemKind::Bow) {
                research::bow_range(
                    crate::combat::BOW_RANGE,
                    self.research.is_done(Tech::Archery),
                )
            } else {
                1
            };
            let start = chebyshev(e.tile(), points[0]);
            if start <= range {
                if exposed {
                    return false;
                }
                exposed = true;
                // Le rayon seul ne distingue pas un abri d’une ligne de tir.
                // Ne pas quitter un couvert face au seul archer déjà à portée.
                let visible = |t| crate::combat::line_of_sight(&self.map, e.tile(), t);
                if range > 1
                    && !visible(points[0])
                    && points[1..]
                        .iter()
                        .any(|&t| chebyshev(e.tile(), t) <= range && visible(t))
                {
                    return false;
                }
            }
            if points
                .iter()
                .any(|&t| chebyshev(e.tile(), t) < start.min(range + 1))
            {
                return false;
            }
        }
        true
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
                    | Job::Outside { .. }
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

    // Le premier Tend garde son travail et sa réservation. Le second
    // vise son titulaire uniquement tant que celui-ci termine au contact.
    fn dressing(&self, medic: &Pawn) -> Option<(u32, u32)> {
        let Job::Tend { target, progress } = medic.job else {
            return None;
        };
        if !medic.is_bleeding()
            || medic.is_downed()
            || medic.is_moving()
            || progress < HEMOSTASIS_TICKS * 100
        {
            return None;
        }
        let patient = self.patient(target)?;
        if patient.is_bleeding() || chebyshev(medic.tile(), patient.tile()) > 1 {
            return None;
        }
        Some((
            target,
            self.aid_estimate(medic, patient, &[], progress)?.finish,
        ))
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

        let dressing = owner.is_none().then(|| self.dressing(patient)).flatten();
        if let Some((target, remaining)) = dressing {
            out[2] = 5;
            out.extend([target, remaining]);
        }
        let mut rows = Vec::new();
        let mut baseline = None;
        if let Some(p) = owner {
            let Job::Tend { progress, .. } = p.job else {
                return out;
            };
            let route = p.path.iter().rev().copied().collect::<Vec<_>>();
            let Some(row) = self.aid_estimate(p, patient, &route, progress) else {
                return out;
            };
            let mut refusal = None;
            if state == 3 {
                let reason = if progress != 0 || !p.is_moving() {
                    1
                } else if !patient.is_bleeding() {
                    2
                } else if row.first == u32::MAX {
                    3
                } else {
                    0
                };
                refusal = Some(reason);
                if reason == 0 {
                    baseline = Some(row.first);
                }
            }
            out.extend(row.encode(p, refusal));
            if baseline.is_none() {
                return out;
            }
        }
        for p in &self.pawns {
            if p.id == id || !self.aid_candidate(p) {
                continue;
            }
            let Some(route) = self.aid_path(p.tile(), patient.tile()) else {
                continue;
            };
            let Some(row) = self.aid_estimate(p, patient, &route, 0) else {
                continue;
            };
            let reason = dressing
                .map(|_| u32::MAX)
                .or(baseline)
                .map(|limit| self.replacement_reason(p, &row, limit));
            let reason = if dressing.is_some() && reason == Some(0) {
                Some(self.cover(&route).map_or(0, |n| (n as u32 + 1) << 8))
            } else {
                reason
            };
            rows.push(row.encode(p, reason));
        }
        rows.sort_unstable_by_key(|r| (r[6], r[0]));
        for row in rows {
            out.extend(row)
        }
        out
    }

    fn replacement_reason(&self, p: &Pawn, row: &Estimate, limit: u32) -> u32 {
        if row.danger > 1 || self.map.fire_at(p.tile().0, p.tile().1) > 0 {
            4
        } else if row.first >= limit {
            5
        } else {
            0
        }
    }

    fn aid_estimate(
        &self,
        p: &Pawn,
        patient: &Pawn,
        route: &[path::Tile],
        progress: u32,
    ) -> Option<Estimate> {
        let step = research::tend_step(TEND_STEP, self.research.is_done(Tech::Medicine));
        let stale = self.stale_triage(p, patient);
        let contact =
            (stale || self.tail.aid.follow.iter().any(|r| r.0 == p.id)).then(|| patient.tile());
        let mut arrival = p.clone();
        let mut walk = self.walk_until(&mut arrival, route, contact)?;
        // En repli, les deux marches se font en parallèle vers la même case.
        let meeting = matches!(patient.job, Job::MeetMedic {helper,..} if helper==p.id);
        let mut destination = patient.tile();
        if meeting {
            let mut moving = patient.clone();
            let retreat: Vec<_> = patient.path.iter().rev().copied().collect();
            walk = walk.max(self.walk_until(&mut moving, &retreat, None)?);
            destination = moving.tile();
        }
        let finish = walk
            + (self.scaled(TEND_TICKS) * 100)
                .saturating_sub(progress)
                .div_ceil(step);
        let first = if chebyshev(arrival.tile(), destination) > 1 {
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
        // Le trajet affiché s’arrête au contact prévu, comme le délai.
        let route = if stale && !arrival.path.is_empty() {
            &route[..route.len() - arrival.path.len()]
        } else {
            route
        };
        let mut points: Vec<_> = std::iter::once(p.tile())
            .chain(route.iter().map(|&(x, y)| (x.into(), y.into())))
            .collect();
        if stale && points.last() != Some(&arrival.tile()) {
            points.push(arrival.tile());
        }
        if meeting {
            // Le chemin du patient est déjà rangé de la jonction vers lui.
            for &(x, y) in &patient.path {
                let tile = (x.into(), y.into());
                if points.last() != Some(&tile) {
                    points.push(tile);
                }
            }
            if points.last() != Some(&patient.tile()) {
                points.push(patient.tile());
            }
        }
        let danger = self.route_danger(&points);
        Some(Estimate {
            danger: danger as u32,
            walk,
            first,
            finish,
            points,
        })
    }

    pub(super) fn order_aid(&mut self, c: &Command) {
        let (serial, seen, patient, helper, job, cancel, replace) = match *c {
            Command::FirstAid {
                serial,
                seen,
                patient,
                helper,
                job,
                cancel,
            } => (serial, seen, patient, helper, job, cancel, None),
            Command::ReplaceMedic {
                serial,
                seen,
                patient,
                owner,
                helper,
                job,
                delay,
                danger,
            } => (
                serial,
                seen,
                patient,
                helper,
                job,
                false,
                Some((owner, delay, danger)),
            ),
            _ => return,
        };
        if replace.is_some_and(|(_, _, d)| d & (SUPPORT | MEET) == MEET) {
            return;
        }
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
        if helper == patient || !self.aid_candidate(p) || p.job.code() != i32::from(job) {
            return;
        }
        let Some(route) = self.aid_path(p.tile(), v.tile()) else {
            return;
        };
        // Aucun abandon avant validation complète des deux trajets au tick courant.
        let previous = match (self.medic(patient), replace) {
            (None, None) => None,
            (None, Some((target, delay, danger))) if danger & SUPPORT != 0 => {
                if self.dressing(v).map(|d| d.0) != Some(target) {
                    return;
                }
                let Some(row) = self.aid_estimate(p, v, &route, 0) else {
                    return;
                };
                if self.replacement_reason(p, &row, u32::MAX) != 0
                    || row.first > delay
                    || row.danger > (danger & !(SUPPORT | MEET))
                    || (danger & MEET != 0 && self.cover(&route).is_none())
                {
                    return;
                }
                None
            }
            (Some(current), Some((owner, delay, danger)))
                if danger & SUPPORT == 0
                    && current.id == owner
                    && matches!(current.job, Job::Tend { progress: 0, .. })
                    && current.is_moving()
                    && v.is_bleeding()
                    && !self.tail.aid.assigned(owner) =>
            {
                let path = current.path.iter().rev().copied().collect::<Vec<_>>();
                let Some(old) = self.aid_estimate(current, v, &path, 0) else {
                    return;
                };
                let Some(new) = self.aid_estimate(p, v, &route, 0) else {
                    return;
                };
                if old.first == u32::MAX
                    || self.replacement_reason(p, &new, old.first) != 0
                    || new.first > delay
                    || new.danger > danger
                {
                    return;
                }
                self.pawns.iter().position(|q| q.id == owner)
            }
            _ => return,
        };
        let mission = Mission {
            helper,
            patient,
            start: self.tick,
            label: format!("{} → {}", p.name, v.name),
        };
        if let Some(k) = previous {
            self.abandon_job(k);
        }
        self.abandon_job(i);
        self.pawns[i].job = Job::Tend {
            target: patient,
            progress: 0,
        };
        self.pawns[i].set_path(route);
        self.tail.aid.serial = self.tail.aid.serial.wrapping_add(1).max(1);
        if replace.is_some_and(|(_, _, d)| d & (SUPPORT | MEET) == SUPPORT | MEET) {
            self.tail.aid.follow.push((helper, PENDING));
            self.aid_note(
                &mission,
                "ordre reçu · rendez-vous après le pansement",
                false,
            );
        } else {
            self.aid_note(&mission, "ordre reçu", false);
        }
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
            self.release_meeting(helper);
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
            // Une interruption du premier soin ne reporte pas le rendez-vous
            // sur un autre patient. Le renfort conserve son ordre de soin.
            if let Some(m) = self.tail.aid.active.iter().find(|m| m.patient == p.id) {
                self.tail.aid.follow.retain(|r| *r != (m.helper, PENDING));
            }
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
            self.release_meeting(m.helper);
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
            self.release_meeting(self.pawns[i].id);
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
            .map_or(0, |r| r.1 & !PENDING);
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

#[cfg(test)]
mod tests {
    use super::*;
    fn camp() -> Sim {
        Sim::restore(include_bytes!("../tests/fixtures/medic-v40.bin")).unwrap()
    }
    fn replace() -> Command {
        Command::ReplaceMedic {
            serial: 0,
            seen: 28971,
            patient: 3,
            owner: 1,
            helper: 2,
            job: 0,
            delay: 464,
            danger: 1,
        }
    }
    fn refused(s: &mut Sim, c: Command) {
        let before = s.snapshot();
        s.order_aid(&c);
        assert_eq!(before, s.snapshot());
    }

    #[test]
    fn moving_patient_crosses_a_stale_route() {
        let mut s = camp();
        let i = s.pawns.iter().position(|p| p.id == 1).unwrap();
        let k = s.pawns.iter().position(|p| p.id == 3).unwrap();
        // Déplacer Tom sur la case du soignant. Aucun détour ni recherche.
        s.pawns[k].x = s.pawns[i].x;
        s.pawns[k].y = s.pawns[i].y;
        let row = s.first_aid(3);
        assert_eq!((row[9], row[10], row[12]), (0, 60, 1));
        s.redirect_triage(i, k);
        assert!(s.pawns[i].path.is_empty());
        assert_eq!(s.medic(3).unwrap().id, 1);
        assert_eq!(s.job_paths(), 0);
    }

    #[test]
    fn valid_or_already_intersecting_route_keeps_priority() {
        let mut s = fallen();
        for path in [vec![(15, 27)], vec![(15, 27), (16, 28)]] {
            s.pawns[2].set_path(path);
            let before = s.snapshot();
            s.redirect_triage(2, 0);
            assert_eq!(before, s.snapshot());
        }
    }

    #[test]
    fn redirect_after_fall() {
        let mut s = fallen();
        assert_eq!(s.first_aid(1)[10], u32::MAX);
        s.step(&[]);
        let row = s.first_aid(1);
        assert_eq!((row[4], row[10]), (3, 161));
        assert_eq!(
            &row[12 + 2 * row[12] as usize..14 + 2 * row[12] as usize],
            &[15, 27]
        );
        let mut restored = Sim::restore(&s.snapshot()).unwrap();
        // La marche réelle prend ici deux ticks de plus que la projection.
        for _ in 0..163 {
            assert!(s.patient(1).unwrap().is_bleeding());
            assert_eq!(s.medic(1).unwrap().id, 3);
            s.step(&[]);
            restored.step(&[]);
        }
        assert!(!s.patient(1).unwrap().is_bleeding());
        assert_eq!(s.snapshot(), restored.snapshot());
        println!("compression {:016x}", s.state_hash());
    }

    fn support(s: &Sim) -> Command {
        let r = s.first_aid(3);
        assert_eq!(r[2], 5);
        assert_eq!(r[15] & 255, 0);
        Command::ReplaceMedic {
            serial: r[0],
            seen: r[1],
            patient: 3,
            owner: r[4],
            helper: r[6],
            job: r[7] as u8,
            delay: r[12],
            danger: SUPPORT | r[10],
        }
    }

    #[test]
    fn support_preserves_both_reservations_and_rejects_stale_orders() {
        let mut s = Sim::restore(include_bytes!("../tests/fixtures/compression-v42.bin")).unwrap();
        assert_eq!(s.state_hash(), 0x56e42ac921ceb328);
        let c = support(&s);
        for n in 0..5 {
            let mut bad = c.clone();
            if let Command::ReplaceMedic {
                owner,
                job,
                delay,
                danger,
                seen,
                ..
            } = &mut bad
            {
                match n {
                    0 => *owner = 2,
                    1 => *job = 0,
                    2 => *delay -= 1,
                    3 => *danger = SUPPORT,
                    _ => *seen -= 121,
                }
            }
            refused(&mut s, bad);
        }
        let mut late = s.clone();
        for _ in 0..163 {
            late.step(&[]);
        }
        let expired = support(&late);
        for _ in 0..17 {
            late.step(&[]);
        }
        refused(&mut late, expired);
        let before = s.pawns.clone();
        s.order_aid(&c);
        assert_eq!(s.pawns[2], before[2]);
        assert_eq!(s.pawns[1].tile(), before[1].tile());
        assert_eq!(s.medic(3).unwrap().id, 2);
        refused(&mut s, c);
        let mut copy = Sim::restore(&s.snapshot()).unwrap();
        for d in 781..=1800 {
            s.step(&[]);
            copy.step(&[]);
            if d < 960 {
                assert_eq!(s.medic(1).unwrap().id, 3);
            }
            if d == 960 {
                assert!(s.patient(1).is_none());
            }
            if d == 1090 {
                assert!(!s.pawns[2].is_bleeding());
            }
        }
        assert_eq!(s.snapshot(), copy.snapshot());
    }

    #[test]
    #[ignore]
    fn support_comparison() {
        for at in [0, 780, 943] {
            let mut s = fallen();
            let mut exposure = [0; 3];
            let mut busy = 0;
            let mut fighting = 0;
            let mut bleeding = true;
            for d in 617..=5000 {
                if d == at + 1 {
                    s.order_aid(&support(&s));
                }
                s.step(&[]);
                if d <= 780 {
                    continue;
                }
                for (i, p) in s.pawns[..3].iter().enumerate() {
                    exposure[i] += u32::from(s.route_danger(&[p.tile()]) > 0);
                }
                busy += u32::from(matches!(s.pawns[1].job, Job::Tend { target: 3, .. }));
                fighting += u32::from(matches!(
                    s.pawns[1].job,
                    Job::Attack { .. } | Job::Defend { .. }
                ));
                if bleeding != s.pawns[2].is_bleeding() {
                    bleeding = !bleeding;
                    println!("{at},{d},saigne={bleeding}");
                }
                if [943, 960, 1800, 3000, 5000].contains(&d) {
                    for (i, p) in s.pawns[..3].iter().enumerate() {
                        assert_eq!(p.id, i as u32 + 1);
                        println!(
                            "{at},{d},{},{},{},{},{},{},{},{},{},{},{}",
                            p.name,
                            p.hp,
                            p.blood,
                            p.bleed_rate(),
                            p.injuries.len(),
                            p.is_alive(),
                            p.is_downed(),
                            exposure[i],
                            busy,
                            fighting,
                            p.job.code()
                        );
                    }
                }
            }
        }
    }

    fn fallen() -> Sim {
        let mut s = Sim::new_in_biome(4, 64, 64, crate::Biome::TemperateForest);
        s.step(&[Command::TriggerRaid]);
        while s.tick() < 1185 {
            s.step(&[]);
        }
        let r = s.first_aid(1);
        let k = 14 + 2 * r[12] as usize;
        let c = Command::ReplaceMedic {
            serial: r[0],
            seen: r[1],
            patient: 1,
            owner: 3,
            helper: 2,
            job: r[k + 1] as u8,
            delay: r[k + 6],
            danger: r[k + 4],
        };
        s.step(&[c.clone(), c]);
        while s.tick() < 1801 {
            s.step(&[]);
        }
        assert!(s.patient(1).unwrap().is_downed());
        s
    }

    #[test]
    fn crossing_from_cover_to_an_open_shot_is_not_a_safe_turn() {
        let mut s = fallen();
        // L'archer est à six cases des deux points, derrière le mur au départ.
        for x in 20..=23 {
            for y in 29..=33 {
                s.map.set_feature(x, y, crate::map::Feature::None);
                s.map.set_terrain(x, y, crate::map::Terrain::Grass);
            }
        }
        s.map.set_feature(22, 30, crate::map::Feature::WallStone);
        s.pawns[2].set_path(vec![(22, 28)]);
        let from = (23, 34);
        let start = (21, 28);
        let end = (20, 28);
        assert!(!crate::combat::line_of_sight(&s.map, from, start));
        assert!(crate::combat::line_of_sight(&s.map, from, end));
        assert!(!crate::combat::line_of_sight(&s.map, from, (22, 28)));
        assert_eq!(s.aid_path(start, (14, 26)).unwrap()[0], (20, 28));
        assert!(!s.safe_turn(&[start, end]));
        let before = s.snapshot();
        s.redirect_triage(2, 0);
        assert_eq!(before, s.snapshot());
    }

    #[test]
    fn unsafe_or_unreachable_turn_keeps_the_reservation() {
        let base = fallen();
        for obstacle in 0..3 {
            let mut s = base.clone();
            match obstacle {
                0 => s.map.set_feature(14, 26, crate::map::Feature::WallStone),
                1 => s.map.set_fire(14, 26, 2),
                _ => {
                    let enemy = s.pawns.iter_mut().find(|p| p.id == 8).unwrap();
                    enemy.x = crate::fixed::from_int(17);
                    enemy.y = crate::fixed::from_int(28);
                }
            }
            let before = s.snapshot();
            s.redirect_triage(2, 0);
            assert_eq!(before, s.snapshot());
        }
    }

    #[test]
    fn concurrent_replacements_and_mobile_patient() {
        let mut s = camp();
        let row = s.first_aid(3);
        let k = 14 + 2 * row[12] as usize;
        assert_eq!(
            (row[4], row[10], row[k], row[k + 6], row[k + 9]),
            (1, 652, 2, 464, 0)
        );
        for _ in 0..60 {
            s.step(&[]);
        }
        let mut single = s.clone();
        single.step(&[replace()]);
        s.step(&[replace(), replace()]);
        assert_eq!(s.snapshot(), single.snapshot());
        assert_eq!(s.first_aid(3)[2], 2);
        assert_eq!(s.medic(3).unwrap().id, 2);
        let mut restored = Sim::restore(&s.snapshot()).unwrap();
        for _ in 1..584 {
            s.step(&[]);
            restored.step(&[]);
            assert!(
                s.pawns
                    .iter()
                    .filter(|p| matches!(p.job, Job::Tend { target: 3, .. }))
                    .count()
                    <= 1
            );
        }
        assert_eq!(s.snapshot(), restored.snapshot());
        assert!(
            s.story_notes()
                .iter()
                .any(|n| n.contains("saignement arrêté (+584 ticks)"))
        );
    }

    #[test]
    fn first_valid_replacement_wins_even_with_two_candidates() {
        let mut s = camp();
        let mut extra = s.pawns.iter().find(|p| p.id == 2).unwrap().clone();
        extra.id = 1000;
        s.pawns.push(extra);
        let mut other = replace();
        if let Command::ReplaceMedic { helper, .. } = &mut other {
            *helper = 1000;
        }
        for (first, second, winner) in [(replace(), other.clone(), 2), (other, replace(), 1000)] {
            let mut t = s.clone();
            t.step(&[first, second]);
            assert_eq!(t.medic(3).unwrap().id, winner);
            assert_eq!(t.tail.aid.active.len(), 1);
            assert_eq!(
                t.pawns
                    .iter()
                    .filter(|p| matches!(p.job, Job::Tend { target: 3, .. }))
                    .count(),
                1
            );
        }
    }

    #[test]
    fn no_abandon_on_stale_order_or_worse_route() {
        for n in 0..7 {
            let mut s = camp();
            let mut c = replace();
            let Command::ReplaceMedic {
                owner,
                serial,
                seen,
                delay,
                danger,
                job,
                ..
            } = &mut c
            else {
                unreachable!()
            };
            match n {
                0 => *owner = 4,
                1 => *serial = 1,
                2 => *seen -= 121,
                3 => *delay -= 1,
                4 => *danger = 0,
                5 => *job = 1,
                _ => {
                    let p = s.pawns.iter_mut().find(|p| p.id == 1).unwrap();
                    p.job = Job::Tend {
                        target: 3,
                        progress: 100,
                    };
                    assert_eq!(s.first_aid(3)[13], 1);
                }
            }
            refused(&mut s, c);
        }
        let mut s = camp();
        for _ in 0..240 {
            s.step(&[]);
        }
        let row = s.first_aid(3);
        let k = 14 + 2 * row[12] as usize;
        assert_eq!(row[k + 9], 5);
        refused(
            &mut s,
            Command::ReplaceMedic {
                serial: row[0],
                seen: row[1],
                patient: 3,
                owner: 1,
                helper: 2,
                job: row[k + 1] as u8,
                delay: row[k + 6],
                danger: row[k + 4],
            },
        );
        for _ in 0..300 {
            s.step(&[]);
        }
        assert_eq!(s.first_aid(3)[13], 3);
        let mut c = replace();
        if let Command::ReplaceMedic { seen, .. } = &mut c {
            *seen = s.tick as u32;
        }
        refused(&mut s, c);
    }

    #[test]
    fn other_patient_and_danger() {
        let mut s = camp();
        let mut other = s.patient(3).unwrap().clone();
        other.id = 1000;
        s.pawns.push(other);
        let i = s.pawns.iter().position(|p| p.id == 2).unwrap();
        s.pawns[i].job = Job::Tend {
            target: 1000,
            progress: 0,
        };
        refused(&mut s, replace());
        assert_eq!(s.medic(1000).unwrap().id, 2);
        let mut s = camp();
        let mut enemy = s.pawns.iter().find(|p| p.id == 55).unwrap().clone();
        enemy.id = 1001;
        s.pawns.push(enemy);
        let row = s.first_aid(3);
        assert_eq!(row[14 + 2 * row[12] as usize + 9], 4);
        let mut c = replace();
        if let Command::ReplaceMedic { danger, .. } = &mut c {
            *danger = 2;
        }
        refused(&mut s, c);
    }
}

#[cfg(test)]
mod paired;

#[cfg(test)]
#[test]
fn delayed_support() {
    for at in [822, 829, 831] {
        for meet in [false, true] {
            let mut s =
                Sim::restore(include_bytes!("../tests/fixtures/compression-v42.bin")).unwrap();
            let mut stopped = 0;
            for d in 780..=1300 {
                if d == at {
                    let r = s.first_aid(3);
                    let c = Command::ReplaceMedic {
                        serial: r[0],
                        seen: r[1],
                        patient: 3,
                        owner: r[4],
                        helper: r[6],
                        job: r[7] as u8,
                        delay: r[12] + 60,
                        danger: SUPPORT | if meet { MEET } else { 0 } | r[10],
                    };
                    s.order_aid(&c);
                    assert_eq!(s.medic(3).unwrap().id, 2);
                    let b = s.snapshot();
                    let mut rival = c.clone();
                    if let Command::ReplaceMedic { danger, .. } = &mut rival {
                        *danger ^= MEET;
                    }
                    s.order_aid(&rival);
                    s.order_aid(&c);
                    assert_eq!(s.snapshot(), b);
                }
                if d == 960 {
                    assert!(!s.pawns[0].needs_tending());
                    assert_eq!(s.pawns[2].job.code() == 46, meet);
                }
                if d == 1000 && meet {
                    let view = s.first_aid(3);
                    assert_ne!(view[10], u32::MAX);
                    assert!(view[12] > 1);
                    let mut copy = Sim::restore(&s.snapshot()).unwrap();
                    assert_eq!(copy.snapshot(), s.snapshot());
                    let mut fire = copy.clone();
                    let Job::MeetMedic { at, .. } = fire.pawns[2].job else {
                        unreachable!()
                    };
                    fire.map.set_fire(at.0.into(), at.1.into(), 1);
                    fire.step(&[]);
                    assert!(!matches!(fire.pawns[2].job, Job::MeetMedic { .. }));
                    // Le feu sous le renfort interrompt aussi le soin.
                    assert!(!fire.tail.aid.assigned(2));
                    copy.order_aid(&Command::FirstAid {
                        serial: copy.tail.aid.serial,
                        seen: copy.tick as u32,
                        patient: 3,
                        helper: 2,
                        job: 17,
                        cancel: true,
                    });
                    assert!(copy.medic(3).is_none());
                    assert_eq!(copy.pawns[2].job.code(), 0);
                    assert!(!copy.pawns[2].is_moving());
                }
                if meet && d == 1116 {
                    // L'archer est à nouveau à portée. Le repli cesse,
                    // Thomas conserve sa réservation et sa progression.
                    assert!(!matches!(s.pawns[2].job, Job::MeetMedic { .. }));
                    assert_eq!(s.medic(3).unwrap().id, 2);
                }
                if !meet && [1225, 1226].contains(&d) {
                    assert_eq!(s.tail.aid.assigned(2), d == 1225);
                }
                if !s.pawns[2].is_bleeding() && stopped == 0 {
                    stopped = d;
                }
                s.step(&[]);
            }
            assert_eq!(stopped, if meet { 1154 } else { 0 });
        }
    }
}
