//! Repli facultatif, sur le chemin déjà réservé au soin.
use super::*;
use path::Tile;
fn point((x, y): Tile) -> (u32, u32) {
    (x.into(), y.into())
}
impl Sim {
    fn sheltered(&self, t: Tile, margin: u32) -> bool {
        let (x, y) = point(t);
        self.map.passable_for(x, y, path::Walker::COLONIST)
            && self.map.fire_at(x, y) == 0
            && self
                .pawns
                .iter()
                .filter(|e| e.is_raider_like() && e.is_alive() && !e.is_downed())
                .all(|e| {
                    let range = if e.weapon == Some(ItemKind::Bow) {
                        research::bow_range(
                            crate::combat::BOW_RANGE,
                            self.research.is_done(Tech::Archery),
                        )
                    } else {
                        1
                    };
                    chebyshev(e.tile(), (x, y)) > range + margin
                })
    }
    // Au plus huit pas en sens inverse, avec deux cases de marge.
    pub(super) fn cover(&self, route: &[Tile]) -> Option<usize> {
        route
            .iter()
            .enumerate()
            .rev()
            .skip(1)
            .take(8)
            .find(|&(_, t)| self.sheltered(*t, 2))
            .map(|(i, _)| i)
    }
    pub(crate) fn start_meeting(&mut self, i: usize) {
        if self.tail.aid.follow.is_empty() {
            return;
        }
        let Some(m) = self
            .tail
            .aid
            .active
            .iter()
            .find(|m| {
                m.patient == self.pawns[i].id && self.tail.aid.follow.contains(&(m.helper, PENDING))
            })
            .cloned()
        else {
            return;
        };
        let helper = m.helper;
        self.tail.aid.follow.retain(|r| r.0 != helper);
        let Some(j) = self.pawns.iter().position(|p| {
            p.id == helper && matches!(p.job,Job::Tend{target,progress:0} if target==m.patient)
        }) else {
            return;
        };
        let path = &self.pawns[j].path;
        let Some(n) = path
            .iter()
            .take(9)
            .enumerate()
            .skip(1)
            .find_map(|(n, &t)| self.sheltered(t, 2).then_some(n))
        else {
            self.aid_note(&m, "abri indisponible · soutien direct", true);
            return;
        };
        let at = path[n];
        let route = &path[1..=n];
        if path.first().copied().map(point) != Some(self.pawns[i].tile())
            || !self.safe_turn(
                &std::iter::once(self.pawns[i].tile())
                    .chain(route.iter().copied().map(point))
                    .collect::<Vec<_>>(),
            )
            || route.iter().any(|&(x, y)| {
                self.map.fire_at(x.into(), y.into()) != 0
                    || !self
                        .map
                        .passable_for(x.into(), y.into(), path::Walker::COLONIST)
            })
        {
            self.aid_note(&m, "repli refusé · soutien direct", true);
            return;
        }
        let route = route.to_vec();
        self.pawns[j].path.drain(..n);
        self.pawns[i].set_path(route);
        self.pawns[i].job = Job::MeetMedic {
            helper,
            at,
            until: self.tick.saturating_add(480),
        };
        self.aid_note(
            &m,
            &format!("repli de {n} cases vers ({}, {})", at.0, at.1),
            true,
        );
    }
    pub(super) fn release_meeting(&mut self, helper: u32) {
        if let Some(p) = self
            .pawns
            .iter_mut()
            .find(|p| matches!(p.job,Job::MeetMedic{helper:h,..} if h==helper))
        {
            p.job = Job::Idle;
            p.path.clear();
        }
    }
    fn valid_meeting(&self, i: usize, at: Tile) -> bool {
        let p = &self.pawns[i];
        !p.is_starving()
            && p.rest > 0
            && self.sheltered(at, 0)
            && self.map.fire_at(p.tile().0, p.tile().1) == 0
            && p.path.last().is_none_or(|&(x, y)| {
                self.map.fire_at(x.into(), y.into()) == 0
                    && self
                        .map
                        .passable_for(x.into(), y.into(), path::Walker::COLONIST)
            })
    }
    pub(crate) fn meet_step(&mut self, i: usize, helper: u32, at: Tile, until: u64) {
        if self.tick >= until || !self.valid_meeting(i, at) || !self.tail.aid.assigned(helper) {
            self.release_meeting(helper);
            if let Some(m) = self
                .tail
                .aid
                .active
                .iter()
                .find(|m| m.helper == helper)
                .cloned()
            {
                self.aid_note(&m, "fin du repli · reprise du suivi", false);
            }
            self.defend_if_threatened(i);
        } else {
            self.pawns[i].advance(&self.map)
        }
    }
    pub(crate) fn wait_for_meeting(&mut self, i: usize, k: usize) -> bool {
        let Job::MeetMedic { helper, at, .. } = self.pawns[k].job else {
            return false;
        };
        if helper != self.pawns[i].id || !self.valid_meeting(k, at) {
            return false;
        }
        if self.pawns[i].is_moving() {
            self.pawns[i].advance(&self.map);
            return true;
        }
        self.pawns[k].is_moving()
    }
}
