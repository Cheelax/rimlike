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
