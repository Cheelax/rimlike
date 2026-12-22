//! Une seule ration pour la garde. Le garde réserve le dépôt jusqu’au matin.
//! Les repas restent déclenchés par livestock_needs, même après livraison.
use super::*;

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Feed {
    pub(super) tracked: bool,
    pub(super) hungry: u32,
    pub(super) losses: u32,
    pub(super) stores: u32,
    pub(super) eaten: u32,
    pasture: u32,
    work: u32,
    carrier: u32,
    item: u32,
    units: u32,
    source: Point,
    // 0 libre, 1 collecte, 2 transport, 3 déposé, 4 mangé, 5 interrompu, 6 disparu, 7 restitué.
    phase: u8,
}

impl Feed {
    pub(super) fn new() -> Self {
        Self {
            tracked: true,
            ..Self::default()
        }
    }
}

struct Trip {
    index: usize,
    first: Vec<path::Tile>,
    last: Vec<path::Tile>,
    ticks: u32,
}

impl Sim {
    pub(crate) fn night_ration(&self) -> Option<u32> {
        self.tail
            .frost
            .as_ref()
            .filter(|n| matches!(n.feed.phase, 1..=3))
            .map(|n| n.feed.item)
    }

    pub(crate) fn record_store_feed(&mut self, i: usize, units: u32) {
        if let Some(n) = self
            .tail
            .frost
            .as_mut()
            .filter(|n| !n.done && n.animals.contains(&self.pawns[i].id))
        {
            n.feed.stores += units;
        }
    }

    pub(crate) fn record_pasture(&mut self, i: usize) {
        if let Some(n) = self
            .tail
            .frost
            .as_mut()
            .filter(|n| !n.done && n.animals.contains(&self.pawns[i].id))
        {
            n.feed.pasture += 1;
        }
    }

    pub(crate) fn consume_ration(&mut self, i: usize) -> bool {
        let Some(n) = self
            .tail
            .frost
            .as_mut()
            .filter(|n| n.feed.phase == 3 && !n.done)
        else {
            return false;
        };
        let p = &self.pawns[i];
        let room = self.map.room(n.at.0, n.at.1);
        if room == 0 || self.map.room(p.tile().0, p.tile().1) != room || !n.animals.contains(&p.id)
        {
            return false;
        }
        let Some(k) = self.items.iter().position(|s| {
            s.id == n.feed.item
                && s.reserved_by == Some(n.pawn)
                && (s.x, s.y) == n.at
                && is_fodder(s.kind)
                && s.count == n.feed.units
        }) else {
            return false;
        };
        n.feed.eaten = self.items.remove(k).count;
        n.feed.phase = 4;
        true
    }

    fn trip(&self, n: &Night, i: usize) -> Option<Trip> {
        if n.choice != 2
            || !n.working
            || n.feed.phase != 0
            || !self.available(i)
            || self.map.room(n.at.0, n.at.1) == 0
        {
            return None;
        }
        let p = &self.pawns[i];
        let from = p.tile();
        let mut piles = self
            .items
            .iter()
            .enumerate()
            .filter(|(_, s)| is_fodder(s.kind) && s.reserved_by.is_none() && s.count > 0)
            .map(|(k, s)| {
                (
                    s.count < LIVESTOCK_FEED,
                    chebyshev(from, (s.x, s.y)),
                    s.x,
                    s.y,
                    s.id,
                    k,
                )
            })
            .collect::<Vec<_>>();
        piles.sort_unstable();
        for (_, _, x, y, _, index) in piles {
            let Some(first) = self.colonist_path(from, (x, y)) else {
                continue;
            };
            let Some(last) = self.colonist_path((x, y), n.at) else {
                continue;
            };
            let mut walker = p.clone();
            let Some(a) = self.walk_ticks(&mut walker, &first) else {
                continue;
            };
            let Some(b) = self.walk_ticks(&mut walker, &last) else {
                continue;
            };
            let ticks = a + b + 2;
            if self.tick + u64::from(ticks) < n.dawn {
                return Some(Trip {
                    index,
                    first,
                    last,
                    ticks,
                });
            }
        }
        None
    }

    pub(super) fn fodder_row(&self, n: &Night, plans: bool, row: &mut Vec<u32>) {
        let f = &n.feed;
        let mut stock = 0;
        let mut loose = 0;
        if !n.done {
            for s in &self.items {
                if is_fodder(s.kind) && s.reserved_by.is_none() {
                    if self.map.zone(s.x, s.y) == Zone::Stockpile {
                        stock += s.count
                    } else {
                        loose += s.count
                    }
                }
            }
        }
        row.extend([
            if n.done && !f.tracked {
                u32::MAX
            } else {
                f.hungry
            },
            f.losses,
            f.stores,
            f.eaten,
            f.pasture,
            f.work,
            f.carrier,
            f.units,
            f.phase.into(),
            stock,
            loose,
        ]);
        if !plans {
            row.push(
                self.pawns
                    .iter()
                    .filter(|p| {
                        p.is_alive()
                            && n.animals.contains(&p.id)
                            && self.hungry_by_dawn(p.hunger, n.dawn)
                    })
                    .count() as u32,
            );
        }
        if !plans || n.choice != 2 || !n.working || f.phase != 0 {
            return;
        }
        for (i, p) in self.pawns.iter().enumerate() {
            let Some(t) = self.trip(n, i) else { continue };
            let s = &self.items[t.index];
            row.extend([
                p.id,
                p.job.code() as u32,
                s.id,
                s.count.min(LIVESTOCK_FEED),
                s.kind as u32,
                s.x,
                s.y,
                t.ticks,
                u32::from(self.map.zone(s.x, s.y) == Zone::Stockpile),
                1 + (t.first.len() + t.last.len()) as u32,
                p.tile().0,
                p.tile().1,
            ]);
            for (x, y) in t.first.into_iter().chain(t.last) {
                row.extend([u32::from(x), u32::from(y)])
            }
        }
    }

    pub(crate) fn order_fodder(&mut self, pawn: u32, job: u8, item: u32, count: u32) {
        let Some(i) = self
            .pawns
            .iter()
            .position(|p| p.id == pawn && p.job.code() == i32::from(job))
        else {
            return;
        };
        let Some(t) = self.tail.frost.as_ref().and_then(|n| self.trip(n, i)) else {
            return;
        };
        let k = t.index;
        if self.items[k].id != item || count != self.items[k].count.min(LIVESTOCK_FEED) {
            return;
        }
        self.abandon_job(i);
        let k = self.reserve_part(k, count, pawn);
        let s = &self.items[k];
        let f = &mut self.tail.frost.as_mut().unwrap().feed;
        f.carrier = pawn;
        f.source = (s.x, s.y);
        f.item = s.id;
        f.units = count;
        f.phase = 1;
        self.pawns[i].job = Job::Fodder { load: None };
        self.pawns[i].set_path(t.first);
    }

    pub(super) fn tick_feed(&mut self, n: &mut Night) {
        let f = &mut n.feed;
        f.hungry = 0;
        f.losses = n.animals.len() as u32;
        for p in &self.pawns {
            if p.is_alive() && n.animals.contains(&p.id) {
                f.losses -= 1;
                f.hungry += u32::from(p.hunger < LIVESTOCK_FEED_AT);
            }
        }
        if f.phase == 3 {
            if !self.items.iter().any(|s| {
                s.id == f.item
                    && (s.reserved_by == Some(n.pawn) || (!n.working && s.reserved_by.is_none()))
                    && (s.x, s.y) == n.at
            }) {
                f.phase = 6;
            } else if !n.working {
                f.phase = 7;
            }
            if f.phase != 3
                && let Some(s) = self
                    .items
                    .iter_mut()
                    .find(|s| s.id == f.item && s.reserved_by == Some(n.pawn))
            {
                s.reserved_by = None;
            }
            return;
        }
        if !matches!(f.phase, 1 | 2) {
            return;
        }
        let Some(i) = self
            .pawns
            .iter()
            .position(|p| p.id == f.carrier && matches!(p.job, Job::Fodder { .. }))
        else {
            f.phase = 5;
            return;
        };
        let p = &self.pawns[i];
        if n.working && p.is_alive() && !p.is_downed() && !p.is_starving() && !p.is_tired() {
            f.work += 1;
            if p.is_moving() {
                return;
            }
            if f.phase == 1
                && p.tile() == f.source
                && let Some(k) = self.items.iter().position(|s| {
                    s.id == f.item
                        && s.count == f.units
                        && s.reserved_by == Some(p.id)
                        && (s.x, s.y) == f.source
                })
                && let Some(route) = self.colonist_path(p.tile(), n.at)
                && self
                    .walk_ticks(&mut p.clone(), &route)
                    .is_some_and(|t| self.tick + u64::from(t + 1) < n.dawn)
            {
                self.pawns[i].job = Job::Fodder {
                    load: Some(self.items.remove(k)),
                };
                self.pawns[i].set_path(route);
                f.phase = 2;
                return;
            }
            if f.phase == 2
                && p.tile() == n.at
                && let Job::Fodder { load } = &mut self.pawns[i].job
                && let Some(mut s) = load.take()
            {
                (s.x, s.y) = n.at;
                s.reserved_by = Some(n.pawn);
                self.items.push(s);
                f.phase = 3;
                self.abandon_job(i);
                return;
            }
        }
        f.phase = 5;
        self.abandon_job(i);
    }
}
