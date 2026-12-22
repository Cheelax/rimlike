//! Reconnaissance du dernier passage, sur la carte qui reçoit la caisse.
use crate::{
    Job, Pawn, Sim,
    path::{Tile, Walker},
};

const SORTIE: u32 = 300;

impl Sim {
    fn scout_tile(&self, (x, y): Tile) -> bool {
        self.map.in_bounds(x.into(), y.into())
            && self.map.passable_for(x.into(), y.into(), Walker::COLONIST)
            && self.map.fire_at(x.into(), y.into()) == 0
    }

    pub(crate) fn lookout(&self, p: &Pawn) -> Option<[Tile; 2]> {
        if !p.is_alive()
            || !p.is_colonist()
            || p.carrying.is_some()
            || p.carrying_pawn.is_some()
            || p.is_starving()
            || !matches!(self.displayed_job(p), 0..=5 | 8..=10 | 18 | 24 | 25)
            || self.raider_alive()
            || self.map.fire_count() != 0
        {
            return None;
        }
        let (x, y) = p.tile();
        for (dx, dy) in [(-1, 0), (0, -1), (0, 1), (1, 0)] {
            let at = |n: i32| ((x as i32 + n * dx) as u16, (y as i32 + n * dy) as u16);
            let line = [at(1), at(2)];
            if line.iter().all(|&t| self.scout_tile(t)) {
                return Some(line);
            }
        }
        None
    }

    pub fn scouts(&self) -> Vec<(u32, &str, i32, bool)> {
        self.pawns
            .iter()
            .filter(|p| p.is_colonist() && p.is_alive())
            .take(12)
            .map(|p| {
                (
                    p.id,
                    p.name.as_str(),
                    self.displayed_job(p),
                    self.lookout(p).is_some(),
                )
            })
            .collect()
    }

    pub(crate) fn start_scout(&mut self, id: u32, job: u8, nonce: [u8; 8]) {
        let Some(i) = self.pawns.iter().position(|p| p.id == id) else {
            return;
        };
        let p = &self.pawns[i];
        if self.displayed_job(p) != i32::from(job) {
            return;
        }
        let Some([via, post]) = self.lookout(p) else {
            return;
        };
        let (x, y) = p.tile();
        self.abandon_job(i);
        self.pawns[i].set_path(vec![via, post]);
        self.pawns[i].job = Job::Scout {
            remaining: SORTIE,
            home: (x as u16, y as u16),
            via,
            nonce,
        };
    }

    pub(crate) fn tick_scout(
        &mut self,
        i: usize,
        remaining: u32,
        home: Tile,
        via: Tile,
        nonce: [u8; 8],
    ) {
        if remaining == 0
            || self.raider_alive()
            || self.map.fire_count() != 0
            || self.pawns[i]
                .path
                .last()
                .is_some_and(|&t| !self.scout_tile(t))
        {
            self.abandon_job(i);
            return;
        }
        self.pawns[i].advance(&self.map);
        if remaining == SORTIE / 2 + 1 {
            if self.pawns[i].is_moving() {
                self.abandon_job(i);
                return;
            }
            self.pawns[i].set_path(vec![via, home]);
        }
        if remaining == 1 {
            if !self.pawns[i].is_moving()
                && let Some(r) = &mut self.tail.receipt
                && r[..8] == nonce
                && r[8] == 3
            {
                r[9] = 1;
            }
            self.abandon_job(i);
        } else {
            self.pawns[i].job = Job::Scout {
                remaining: remaining - 1,
                home,
                via,
                nonce,
            };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_a_complete_round_trip_marks_the_receipt() {
        let mut s = Sim::restore(include_bytes!("../tests/fixtures/debt-v17.bin")).unwrap();
        s.step(&[]);
        let (id, _, job, _) = s.scouts().into_iter().find(|p| p.3).unwrap();
        let home = s.pawn_mut(id).unwrap().tile();
        s.mutual_aid([5; 8], 3, job as u8, id);
        for _ in 0..150 {
            s.step(&[]);
        }
        assert_ne!(s.pawn_mut(id).unwrap().tile(), home);
        let mut cut = Sim::restore(&s.snapshot()).unwrap();
        let i = cut.pawns.iter().position(|p| p.id == id).unwrap();
        cut.abandon_job(i);
        for _ in 0..150 {
            cut.step(&[]);
            s.step(&[]);
        }
        assert_eq!(cut.tail.receipt.unwrap()[9], 0);
        assert_eq!(s.tail.receipt.unwrap()[9], 1);
        assert_eq!(s.pawn_mut(id).unwrap().tile(), home);
        assert!(!matches!(s.pawn_mut(id).unwrap().job, Job::Scout { .. }));
    }
}
