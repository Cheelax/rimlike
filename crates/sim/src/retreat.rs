//! Repli des volontaires et pompiers vers le centre de la carte.
use crate::{
    Job, Sim,
    path::{self, Tile, Walker},
};

impl Sim {
    pub(crate) fn unsafe_step(&self, i: usize) -> bool {
        let p = &self.pawns[i];
        let Some(&(x, y)) = p.path.last() else {
            return false;
        };
        let (x, y) = (u32::from(x), u32::from(y));
        let (a, b) = p.tile();
        let blocked = |x, y| !self.map.passable_for(x, y, Walker::FIREFIGHTER);
        blocked(x, y) || (a != x && b != y && (blocked(x, b) || blocked(a, y)))
    }

    fn fire_home(&self, from: (u32, u32)) -> Option<(Tile, Vec<Tile>)> {
        // Même ancrage que spawn_starting_pawns, y compris au bord d'un lac.
        let center = self
            .map
            .nearest_passable(self.map.width() / 2, self.map.height() / 2)?;
        let mut sites = vec![];
        for x in center.0.saturating_sub(3)..=(center.0 + 3).min(self.map.width() - 1) {
            for y in center.1.saturating_sub(3)..=(center.1 + 3).min(self.map.height() - 1) {
                if self.map.passable_for(x, y, Walker::FIREFIGHTER)
                    && !self
                        .burning
                        .iter()
                        .any(|f| crate::map::chebyshev((x, y), (f.x, f.y)) <= 1)
                {
                    sites.push((crate::map::chebyshev(center, (x, y)), x, y));
                }
            }
        }
        sites.sort_unstable();
        sites.into_iter().take(3).find_map(|(_, x, y)| {
            path::find_path_for(&self.map, from, (x, y), Walker::FIREFIGHTER)
                .map(|p| ((x as u16, y as u16), p))
        })
    }

    pub(crate) fn recall_fire(&mut self, id: u32, job: i32) -> u8 {
        let Some(i) = self.pawns.iter().position(|p| {
            p.id == id && p.is_colonist() && p.is_alive() && !p.is_downed() && p.job.code() == job
        }) else {
            return 0;
        };
        let Some((home, path)) = self.fire_home(self.pawns[i].tile()) else {
            return 2;
        };
        self.abandon_job(i);
        self.pawns[i].set_path(path);
        self.pawns[i].job = Job::Retreat {
            home,
            retries: 1,
            wait: 300,
        };
        1
    }

    pub(crate) fn tick_retreat(
        &mut self,
        i: usize,
        mut home: Tile,
        mut retries: u8,
        mut wait: u16,
    ) {
        if self.unsafe_step(i) {
            self.pawns[i].path.clear();
            if retries > 0 {
                retries -= 1;
                if let Some((target, path)) = self.fire_home(self.pawns[i].tile()) {
                    home = target;
                    self.pawns[i].set_path(path);
                }
            }
        }
        if self.pawns[i].is_moving() {
            self.pawns[i].advance(&self.map);
        } else if wait > 0 {
            wait -= 1;
        } else {
            self.abandon_job(i);
            return;
        }
        self.pawns[i].job = Job::Retreat {
            home,
            retries,
            wait,
        };
    }

    fn available_for_fire(&self, p: &crate::Pawn) -> bool {
        p.is_colonist()
            && p.is_alive()
            && !p.is_downed()
            && !p.is_starving()
            && p.carrying.is_none()
            && p.carrying_pawn.is_none()
            && !matches!(p.job, Job::Move { manual: true })
            && matches!(self.displayed_job(p), 0..=5 | 8..=10 | 18 | 24 | 25)
            && !self.raider_alive()
    }

    fn relief_path(&self, p: &crate::Pawn, at: (u32, u32)) -> Option<Vec<Tile>> {
        let mut sites = vec![];
        for x in at.0.saturating_sub(1)..=(at.0 + 1).min(self.map.width() - 1) {
            for y in at.1.saturating_sub(1)..=(at.1 + 1).min(self.map.height() - 1) {
                if (x, y) != at && self.map.passable_for(x, y, Walker::FIREFIGHTER) {
                    sites.push((crate::map::chebyshev(p.tile(), (x, y)), x, y));
                }
            }
        }
        sites.sort_unstable();
        sites.into_iter().find_map(|(_, x, y)| {
            path::find_path_for(&self.map, p.tile(), (x, y), Walker::FIREFIGHTER)
        })
    }

    /// Les deux chemins et la réservation sont validés avant toute mutation.
    pub(crate) fn replace_firefighter(
        &mut self,
        id: u32,
        helper: u32,
        job: u8,
        target: (u32, u32),
    ) -> u8 {
        let Some(i) = self
            .pawns
            .iter()
            .position(|p| p.id == id && p.is_colonist() && p.is_alive() && !p.is_downed())
        else {
            return 0;
        };
        let Job::Firefight { at, progress } = self.pawns[i].job else {
            return 0;
        };
        if at != target
            || self.map.fire_at(at.0, at.1) == 0
            || !self
                .reservations
                .iter()
                .any(|r| r.pawn == id && (r.x, r.y) == at)
        {
            return 0;
        }
        let Some(j) = self.pawns.iter().position(|p| {
            p.id == helper && self.available_for_fire(p) && p.job.code() == i32::from(job)
        }) else {
            return 3;
        };
        let Some(path) = self.relief_path(&self.pawns[j], at) else {
            return 2;
        };
        let status = self.recall_fire(id, 27);
        if status != 1 {
            return status;
        }
        self.abandon_job(j);
        self.reservations.push(crate::Reservation {
            x: at.0,
            y: at.1,
            pawn: helper,
        });
        self.pawns[j].set_path(path);
        self.pawns[j].job = Job::Firefight { at, progress };
        1
    }

    /// Pas exposés (feu à une case, départ compris), intensité maximale
    /// et première case à cette intensité. La prévision ne simule pas le vent.
    pub fn route_risk(&self, from: (u32, u32), route: &[Tile]) -> [u32; 4] {
        let mut risk = [0; 4];
        for (x, y) in std::iter::once(from).chain(route.iter().map(|&(x, y)| (x.into(), y.into())))
        {
            let mut peak = 0;
            for a in x.saturating_sub(1)..=(x + 1).min(self.map.width() - 1) {
                for b in y.saturating_sub(1)..=(y + 1).min(self.map.height() - 1) {
                    peak = peak.max(u32::from(self.map.fire_at(a, b)));
                }
            }
            risk[0] += u32::from(peak > 0);
            if peak > risk[1] {
                risk[1..].copy_from_slice(&[peak, x, y]);
            }
        }
        risk
    }

    /// Cible et travail, puis mission, retour et au plus douze candidats.
    pub fn fire_relief(&self, id: u32) -> Vec<u32> {
        let Some(p) = self.pawns.iter().find(|p| p.id == id) else {
            return vec![];
        };
        let Job::Firefight { at, progress } = p.job else {
            return vec![];
        };
        let mut out = vec![at.0, at.1, progress];
        let mut row = |q: &crate::Pawn, ready: bool, route: Option<Vec<Tile>>| {
            let eta = route
                .as_ref()
                .and_then(|path| self.walk_ticks(&mut q.clone(), path));
            let path = route.unwrap_or_default();
            let (x, y) = q.tile();
            out.extend([
                q.id,
                self.displayed_job(q) as u32,
                u32::from(ready),
                eta.unwrap_or(u32::MAX),
            ]);
            out.extend(self.route_risk((x, y), &path));
            out.extend([path.len() as u32 + 1, x, y]);
            for (a, b) in path {
                out.extend([u32::from(a), u32::from(b)]);
            }
        };
        row(p, true, Some(p.path.iter().rev().copied().collect()));
        row(p, true, self.fire_home(p.tile()).map(|r| r.1));
        for q in self
            .pawns
            .iter()
            .filter(|q| q.id != id && q.is_alive() && q.is_colonist())
            .take(12)
        {
            let ready = self.available_for_fire(q);
            row(q, ready, ready.then(|| self.relief_path(q, at)).flatten());
        }
        out
    }

    /// Une ligne par sortie, foyer ou retour. L'interface affiche la route
    /// réellement suivie, sans lancer une recherche par rafraîchissement.
    pub fn fire_watch(&self) -> Vec<u32> {
        let mut rows = vec![];
        for (i, p) in self.pawns.iter().enumerate() {
            let (x, y) = p.tile();
            let phase = match p.job {
                Job::Prairie { nonce, .. }
                    if self
                        .tail
                        .receipt
                        .is_some_and(|r| r[..8] == nonce && r[10] == 2) =>
                {
                    4
                }
                Job::Prairie { .. } | Job::Firefight { .. } => 0,
                Job::Retreat { home, .. } if !p.is_moving() => {
                    if (x, y) == (home.0.into(), home.1.into()) {
                        2
                    } else {
                        3
                    }
                }
                Job::Retreat { .. } => 1,
                _ => continue,
            };
            let distance = self
                .burning
                .iter()
                .map(|f| crate::map::chebyshev((x, y), (f.x, f.y)))
                .min()
                .unwrap_or(u32::MAX);
            let hazard = p
                .path
                .iter()
                .any(|&(a, b)| self.map.fire_at(a.into(), b.into()) != 0);
            rows.extend([
                p.id,
                p.job.code() as u32,
                p.hp,
                distance,
                phase,
                u32::from(hazard || self.unsafe_step(i)),
                p.path.len() as u32 + 1,
                x,
                y,
            ]);
            for &(a, b) in p.path.iter().rev() {
                rows.extend([u32::from(a), u32::from(b)])
            }
        }
        rows
    }
}
