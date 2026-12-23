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
    pub(crate) fn reserve_part(&mut self, k: usize, n: u32, pawn: u32) -> usize {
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

        self.items[k].reserved_by = Some(pawn);
        k
    }

    pub(super) fn assigned_food(&self, id: u32, item: u32) -> bool {
        self.active_portion()
            .is_some_and(|o| o.pawn == id && o.item == item)
    }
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
        if let Job::AwaitMeal { helper, .. } = p.job {
            if let Some(o) = self.active_portion() {
                if let Some(q) = self.pawns.iter().find(|q| q.id == helper) {
                    let carried = matches!(q.job, Job::Bring { load: Some(_) });
                    let stack = match &q.job {
                        Job::Bring { load: Some(s) } => Some(s),
                        _ => self.items.iter().find(|s| s.id == o.item),
                    };
                    if let Some(s) = stack {
                        let (x, y) = if carried { q.tile() } else { (s.x, s.y) };
                        return vec![
                            if carried { 13 } else { 12 },
                            o.serial,
                            id,
                            o.item,
                            37,
                            s.kind as u32,
                            s.count,
                            x,
                            y,
                            q.path.len() as u32,
                            s.freshness / 1000,
                            helper,
                        ];
                    }
                }
            }
        }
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
                    | Job::Outside { .. }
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
            if matches!(self.pawns[i].job, Job::AwaitMeal { .. })
                && self
                    .active_portion()
                    .is_some_and(|o| o.serial == serial && o.pawn == pawn && o.item == item)
            {
                self.interrupt_delivery(i);
                return;
            }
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
        let k = self.reserve_part(k, n, pawn);
        let item = self.items[k].id;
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
        self.interrupt_delivery(i);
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
        if let Some(i) = self
            .pawns
            .iter()
            .position(|p| p.id == pawn && matches!(p.job, Job::AwaitMeal { .. }))
        {
            if self.delivery_pair().is_none() {
                self.interrupt_delivery(i);
            }
            return;
        }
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

type Point = (u32, u32);

fn route(out: &mut Vec<u32>, from: Point, path: &[crate::path::Tile]) {
    out.extend([path.len() as u32 + 1, from.0, from.1]);
    for &(x, y) in path {
        out.extend([u32::from(x), u32::from(y)]);
    }
}

impl Sim {
    /// Une seule composante par consultation, hors de la boucle du jeu.
    /// Les diagonales de A* exigent les deux côtés libres, elles ne
    /// changent donc pas la composante à quatre voisins.
    pub fn food_access(&self, id: u32) -> Vec<u32> {
        let Some(p) = self
            .pawns
            .iter()
            .find(|p| p.id == id && p.is_colonist() && p.is_alive())
        else {
            return vec![];
        };
        let from = p.tile();
        let mut out = vec![];
        let mut reached = vec![];
        for (k, s) in self.items.iter().enumerate() {
            let Some(unit) = s.kind.nutrition() else {
                continue;
            };
            if s.count == 0 {
                continue;
            }
            if reached.is_empty() {
                reached = self.meal_area(from, None).0;
            }
            let accessible = reached[self.map.index(s.x, s.y)] == 1;
            out.extend([
                s.id,
                s.kind as u32,
                s.x,
                s.y,
                s.count,
                unit,
                s.reserved_by.unwrap_or(u32::MAX),
                self.shareable(k),
                u32::from(accessible),
            ]);
        }
        out
    }

    // Frontière accessible la plus proche de la pile. Aucune hypothèse sur
    // la possibilité de creuser ce mur ou de franchir cette eau.
    fn meal_area(&self, from: Point, target: Option<Point>) -> (Vec<u8>, Option<Point>) {
        let walker = self.work_walker(from);
        let mut seen = vec![0; self.map.tiles().len()];
        seen[self.map.index(from.0, from.1)] = if self.map.passable_for(from.0, from.1, walker) {
            1
        } else {
            2
        };
        let mut todo = vec![from];
        let mut best = None;
        while let Some((x, y)) = todo.pop() {
            for pos in [
                (x.saturating_sub(1), y),
                (x + 1, y),
                (x, y.saturating_sub(1)),
                (x, y + 1),
            ] {
                if pos.0 >= self.map.width()
                    || pos.1 >= self.map.height()
                    || seen[self.map.index(pos.0, pos.1)] != 0
                {
                    continue;
                }
                if self.map.passable_for(pos.0, pos.1, walker) {
                    seen[self.map.index(pos.0, pos.1)] = 1;
                    todo.push(pos)
                } else {
                    seen[self.map.index(pos.0, pos.1)] = 2;
                    let Some(to) = target else { continue };
                    let key = (pos.0.abs_diff(to.0) + pos.1.abs_diff(to.1), pos);
                    best = Some(best.map_or(key, |v| key.min(v)));
                }
            }
        }
        (seen, best.map(|v| v.1))
    }

    // Marquer depuis les piles partageables. Un seul rocher doit relier
    // les deux zones. Les pièces peuvent changer lors du percement.
    fn food_exit(&self, from: Point, area: &[u8]) -> Option<Vec<u32>> {
        use crate::Designation::Mine;
        let walker = self.work_walker(from);
        if walker.confined_room != 0 {
            return None;
        }
        let mut sources: Vec<_> = self
            .items
            .iter()
            .enumerate()
            .filter(|(k, s)| s.kind.is_food() && self.shareable(*k) > 0)
            .map(|(_, s)| (chebyshev(from, (s.x, s.y)), s.x, s.y, s.id))
            .collect();
        sources.sort_unstable();
        let mut seen = vec![false; area.len()];
        let mut best = None;
        for (_, a, b, id) in sources {
            let start = self.map.index(a, b);
            if area[start] == 1 {
                return Some(vec![11, a, b, a, b, 0]);
            }
            if seen[start] || !self.map.passable_for(a, b, walker) {
                continue;
            }
            seen[start] = true;
            let mut queue = vec![(a, b)];
            while let Some((x, y)) = queue.pop() {
                for (u, v) in [
                    (x.wrapping_sub(1), y),
                    (x + 1, y),
                    (x, y.wrapping_sub(1)),
                    (x, y + 1),
                ] {
                    if u >= self.map.width() || v >= self.map.height() {
                        continue;
                    }
                    let i = self.map.index(u, v);
                    if seen[i] {
                        continue;
                    }
                    if self.map.passable_for(u, v, walker) {
                        seen[i] = true;
                        queue.push((u, v));
                    } else if area[i] == 2
                        && self.map.feature(u, v).is_rock()
                        && self.map.get(u, v).walkable()
                    {
                        let key = (
                            self.map.designation(u, v) != Mine,
                            chebyshev(from, (u, v)),
                            u.abs_diff(a) + v.abs_diff(b),
                            u,
                            v,
                            a,
                            b,
                            id,
                        );
                        best = Some(best.map_or(key, |old| key.min(old)));
                    }
                }
            }
        }
        let (free, _, _, x, y, a, b, id) = best?;
        let (worker, done) = self
            .pawns
            .iter()
            .find_map(|p| match p.job {
                Job::Work {
                    kind: Mine,
                    x: u,
                    y: v,
                    progress,
                } if (u, v) == (x, y) => Some((p.id, progress / 100)),
                _ => None,
            })
            .unwrap_or((u32::MAX, 0));
        Some(vec![
            11,
            x,
            y,
            a,
            b,
            1,
            self.scaled(Mine.work_ticks()),
            u32::from(!free),
            worker,
            done,
            id,
        ])
    }

    /// Aperçu à la demande. Même pile, même quantité pour les deux choix.
    pub fn meal_plan(&self, id: u32) -> Vec<u32> {
        let mut out = self.portion_offer(id);
        let Some(p) = self.pawns.iter().find(|p| p.id == id) else {
            return out;
        };
        let from = p.tile();
        if out[0] == 11 {
            if let Some(s) = self
                .items
                .iter()
                .enumerate()
                .filter(|(k, s)| s.kind.is_food() && self.shareable(*k) > 0)
                .map(|(_, s)| s)
                .min_by_key(|s| (chebyshev(from, (s.x, s.y)), s.kind.food_rank(), s.x, s.y))
            {
                let (area, edge) = self.meal_area(from, Some((s.x, s.y)));
                if let Some(plan) = self.food_exit(from, &area) {
                    return plan;
                }
                let (x, y) = edge.unwrap_or((s.x, s.y));
                out.extend([
                    x,
                    y,
                    s.x,
                    s.y,
                    0,
                    u32::from(self.work_walker(from).confined_room != 0),
                ]);
            }
        }
        if out[0] != 1 {
            return out;
        }
        let pile = (out[7], out[8]);
        let direct = self.colonist_path(from, pile).unwrap();
        route(&mut out, from, &direct);
        if self.map.fire_count() != 0
            || self.raider_alive()
            || self
                .pawns
                .iter()
                .any(|q| q.is_colonist() && q.is_alive() && (q.is_bleeding() || q.is_downed()))
        {
            out.push(1);
            return out;
        }
        let Some(back) = self.colonist_path(pile, from) else {
            out.push(2);
            return out;
        };
        let mut candidates: Vec<_> = self
            .pawns
            .iter()
            .filter(|q| {
                q.id != id
                    && q.is_colonist()
                    && q.is_alive()
                    && !q.is_hungry()
                    && !q.is_tired()
                    && !q.sick
                    && q.carrying.is_none()
                    && q.carrying_pawn.is_none()
                    && self.displayed_job(q) != 33
                    && matches!(
                        q.job,
                        Job::Idle
                            | Job::Move { manual: false }
                            | Job::Research { .. }
                            | Job::Work { .. }
                            | Job::Farm { .. }
                            | Job::Build { .. }
                            | Job::Outside { .. }
                            | Job::Chat { .. }
                    )
            })
            .collect();
        candidates.sort_by_key(|q| (chebyshev(q.tile(), pile), q.tile(), q.id));
        let mut reason = 3;
        for q in candidates {
            reason = 4;
            if let Some(path) = self.colonist_path(q.tile(), pile) {
                out.extend([0, q.id, q.job.code() as u32]);
                route(&mut out, q.tile(), &path);
                route(&mut out, pile, &back);
                return out;
            }
        }
        out.push(reason);
        out
    }

    pub(super) fn bring_meal(
        &mut self,
        serial: u32,
        pawn: u32,
        item: u32,
        job: u8,
        helper: u32,
        activity: u8,
    ) {
        let v = self.meal_plan(pawn);
        if !v.starts_with(&[1, serial, pawn, item, job.into()])
            || !v[12 + 2 * v[11] as usize..].starts_with(&[0, helper, activity.into()])
        {
            return;
        }
        self.order_portion(serial, pawn, item, job, false);
        if self.active_portion().is_none_or(|o| o.pawn != pawn) {
            return;
        }
        let i = self.pawns.iter().position(|p| p.id == pawn).unwrap();
        let j = self.pawns.iter().position(|p| p.id == helper).unwrap();
        let at = self.pawns[i].tile();
        let path = self
            .colonist_path(self.pawns[j].tile(), (v[7], v[8]))
            .unwrap();
        self.abandon_job(j);
        self.pawns[i].path.clear();
        self.pawns[i].job = Job::AwaitMeal { helper, at };
        self.pawns[j].job = Job::Bring { load: None };
        self.pawns[j].set_path(path);
        self.log_portion(format!(
            "{} part chercher la part de {}.",
            self.pawns[j].name, self.pawns[i].name
        ));
    }

    fn delivery_pair(&self) -> Option<(usize, usize, u32)> {
        let o = self.active_portion()?;
        let i = self
            .pawns
            .iter()
            .position(|p| p.id == o.pawn && p.is_alive() && !p.is_downed())?;
        let Job::AwaitMeal { helper, at } = self.pawns[i].job else {
            return None;
        };
        let j = self
            .pawns
            .iter()
            .position(|p| p.id == helper && p.is_alive())?;
        if self.pawns[i].tile() != at || self.gathering_interrupted(j) {
            return None;
        }
        match &self.pawns[j].job {
            Job::Bring { load: None }
                if self
                    .items
                    .iter()
                    .any(|s| s.id == o.item && s.count > 0 && s.reserved_by == Some(o.pawn)) => {}
            Job::Bring { load: Some(s) } if s.id == o.item => {}
            _ => return None,
        }
        Some((i, j, o.item))
    }

    pub(super) fn interrupt_delivery(&mut self, index: usize) {
        if !matches!(
            self.pawns[index].job,
            Job::AwaitMeal { .. } | Job::Bring { .. }
        ) {
            return;
        }
        for p in &mut self.pawns {
            if let Job::Bring { load: Some(mut s) } = p.job.clone() {
                (s.x, s.y) = p.tile();
                s.reserved_by = None;
                self.items.push(s);
            }
            if matches!(p.job, Job::AwaitMeal { .. } | Job::Bring { .. }) {
                p.path.clear();
                p.job = Job::Idle;
            }
        }
        if let Some(o) = self.active_portion() {
            let item = o.item;
            if let Some(s) = self.items.iter_mut().find(|s| s.id == item) {
                s.reserved_by = None;
            }
            let text = if let Some(s) = self.items.iter().find(|s| s.id == item) {
                format!("Apport interrompu · portion libre en ({}, {}).", s.x, s.y)
            } else {
                "Apport interrompu · portion disparue ou périmée.".into()
            };
            self.end_portion(text);
        }
    }

    pub(super) fn tick_bring(&mut self, j: usize) {
        let Some((i, _, item)) = self.delivery_pair() else {
            self.interrupt_delivery(j);
            return;
        };
        let here = self.pawns[j].tile();
        let walker = self.work_walker(here);
        if let Some(&(x, y)) = self.pawns[j].path.last() {
            let next = (u32::from(x), u32::from(y));
            if let Some((a, b)) = [next, (here.0, next.1), (next.0, here.1)]
                .into_iter()
                .find(|&(a, b)| !self.map.passable_for(a, b, walker))
            {
                self.log_portion(format!("Passage fermé en ({a}, {b})."));
                self.interrupt_delivery(j);
                return;
            }
            self.pawns[j].advance(&self.map);
            return;
        }
        let at = self.pawns[i].tile();
        if let Job::Bring { load: Some(mut s) } = self.pawns[j].job.clone() {
            if here != at || !self.map.passable_for(at.0, at.1, walker) {
                self.interrupt_delivery(j);
                return;
            }
            (s.x, s.y) = here;
            self.items.push(s);
            self.pawns[j].job = Job::Idle;
            self.pawns[i].job = Job::Eat { item };
            self.tail.portion.as_mut().unwrap().arrived = true;
            let before = self.pawns[i].hunger;
            self.do_eat(i, item);
            if self.pawns[i].hunger > before {
                let (a, b) = (self.pawns[i].id, self.pawns[j].id);
                self.pawns[i].remember(b, 1, self.tick);
                self.pawns[j].remember(a, 1, self.tick);
                self.log_portion(format!(
                    "{} se souvient du repas apporté par {}.",
                    self.pawns[i].name, self.pawns[j].name
                ));
                self.tail.history.note(
                    self.next_event_seq,
                    format!(
                        "{} se souvient d’avoir nourri {}.",
                        self.pawns[j].name, self.pawns[i].name
                    ),
                );
                self.push_event(EventKind::Portion, b);
            }
            return;
        }
        let Some(k) = self
            .items
            .iter()
            .position(|s| s.id == item && (s.x, s.y) == here)
        else {
            self.interrupt_delivery(j);
            return;
        };
        let Some(path) = self.colonist_path(here, at) else {
            self.interrupt_delivery(j);
            return;
        };
        self.pawns[j].job = Job::Bring {
            load: Some(self.items.remove(k)),
        };
        self.pawns[j].set_path(path);
    }

    pub(super) fn expose_meal(&mut self) -> Option<(usize, u32)> {
        let id = self.active_portion()?.item;
        let j = self
            .pawns
            .iter()
            .position(|p| matches!(p.job, Job::Bring { load: Some(_) }))?;
        let here = self.pawns[j].tile();
        let Job::Bring { load } = &mut self.pawns[j].job else {
            return None;
        };
        let mut s = load.take()?;
        (s.x, s.y) = here;
        self.items.push(s);
        Some((j, id))
    }
    pub(super) fn pack_meal(&mut self, carried: Option<(usize, u32)>) {
        if let Some((j, id)) = carried {
            if self.items.last().is_some_and(|s| s.id == id) {
                self.pawns[j].job = Job::Bring {
                    load: self.items.pop(),
                };
            } else {
                self.interrupt_delivery(j);
            }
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

    fn delivery() -> (Sim, Command) {
        let (mut s, pawn) = scene();
        let helper = s.spawn_pawn(8, 1, Faction::Colony);
        let item = s.items[0].id;
        let cmd = Command::BringMeal {
            serial: 0,
            pawn,
            item,
            job: 0,
            helper,
            activity: 0,
        };
        (s, cmd)
    }

    #[test]
    fn raw_delivery_keeps_the_promised_quantity() {
        let (mut s, cmd) = delivery();
        s.items[0].kind = ItemKind::Meat;
        s.items[0].count = 6;
        s.step(&[Command::Ration { enabled: true }, cmd]);
        assert!(s.active_portion().is_some());
        for _ in 0..500 {
            s.step(&[]);
            if s.active_portion().is_none() {
                break;
            }
        }
        let eaten = s.rations()[3];
        assert!(eaten > 2);
        assert!(s.rations()[5] > 790_000 && s.rations()[5] <= eaten * 180_000);
        assert_eq!(
            s.items
                .iter()
                .filter(|q| q.kind == ItemKind::Meat)
                .map(|q| q.count)
                .sum::<u32>()
                + eaten,
            6
        );
    }

    #[test]
    fn shared_once_after_real_walk() {
        let (mut s, cmd) = delivery();
        let direct = order(&s, s.pawns[0].id, false);
        let mut other = Sim::restore(&s.snapshot()).unwrap();
        other.step(&[direct.clone(), cmd.clone()]);
        assert_eq!(other.portion_offer(other.pawns[0].id)[0], 2);
        s.step(&[cmd.clone(), direct, cmd]);
        assert_eq!(s.portion_offer(s.pawns[0].id)[0], 12);
        for _ in 0..100 {
            if matches!(s.pawns[1].job, Job::Bring { load: Some(_) }) {
                break;
            }
            s.step(&[]);
        }
        assert_eq!(meals(&s), 2);
        assert_eq!(s.pawns[1].tile(), (10, 1));
        assert!(s.pawns[0].is_hungry());
        let mut restored = Sim::restore(&s.snapshot()).unwrap();
        for _ in 0..400 {
            s.step(&[]);
            restored.step(&[]);
            if s.active_portion().is_none() {
                break;
            }
        }
        assert_eq!(s.snapshot(), restored.snapshot());
        assert_eq!(s.pawns[1].tile(), s.pawns[0].tile());
        assert!(!s.pawns[0].is_hungry());
        assert_eq!(meals(&s), 2);
        assert_eq!(
            s.story_notes()
                .iter()
                .filter(|n| n.contains("se souvient"))
                .count(),
            2
        );
    }

    #[test]
    fn return_interrupted() {
        for mode in 0..7 {
            let (mut s, cmd) = delivery();
            let pawn = s.pawns[0].id;
            s.items[0].freshness = 500000;
            s.apply(&cmd);
            for _ in 0..150 {
                if s.pawns[1].tile().0 == 7 {
                    break;
                }
                s.step(&[]);
            }
            let v = s.portion_offer(pawn);
            assert_eq!(v[0], 13);
            let here = s.pawns[1].tile();
            match mode {
                0 => s.apply(&Command::Portion {
                    serial: v[1],
                    pawn,
                    item: v[3],
                    job: 37,
                    cancel: true,
                }),
                1 => s.apply(&Command::MoveTo { pawn, x: 2, y: 2 }),
                2 => {
                    s.pawns[1].hp = 0;
                    s.remove_dead();
                }
                3 => {
                    if let Job::Bring { load: Some(stack) } = &mut s.pawns[1].job {
                        stack.freshness = 1;
                    }
                    s.spoil_items(120);
                }
                4 => {
                    s.pawns[1].hunger = 0;
                    s.check_portion();
                }
                5 => {
                    s.map.set_feature(6, 1, crate::Feature::WallStone);
                    for _ in 0..50 {
                        s.step(&[]);
                        if s.active_portion().is_none() {
                            break;
                        }
                    }
                }
                _ => {
                    s.pawns[0].hp = 0;
                    s.remove_dead();
                }
            }
            assert!(s.active_portion().is_none(), "mode {mode}");
            assert!(s.items.iter().all(|i| i.reserved_by.is_none()));
            assert_eq!(meals(&s), if mode == 3 { 2 } else { 3 });
            if mode != 3 {
                assert!(
                    s.items
                        .iter()
                        .any(|i| i.id == v[3] && (i.x, i.y) == here && i.freshness <= 500000)
                );
            }
            assert!(!s.story_notes().iter().any(|n| n.contains("se souvient")));
        }
    }

    #[test]
    fn access_after_mining() {
        let mut s = Sim::from_map(5, map_from(&["................................"; 32]));
        s.pawns.clear();
        s.items.clear();
        let id = s.spawn_pawn(13, 16, Faction::Colony);
        s.pawns[0].hunger = 200_000;
        for y in 0..32 {
            s.map.set_feature(16, y, crate::Feature::Rock);
        }
        s.spawn_item(ItemKind::Vegetables, 6, 19, 16);
        let before = s.snapshot();
        if let Ok(path) = std::env::var("FOOD_FIXTURE") {
            std::fs::write(path, &before).unwrap();
        }
        assert_eq!(s.food_access(id)[4..], [6, 150_000, u32::MAX, 6, 0]);
        assert_eq!(&s.meal_plan(id)[..8], &[11, 16, 16, 19, 16, 1, 360, 0]);
        s.map.set_feature(16, 16, crate::Feature::WallStone);
        assert_eq!(&s.meal_plan(id)[1..3], &[16, 15]);
        for y in 0..32 {
            s.map.set_feature(17, y, crate::Feature::Rock);
        }
        assert_eq!(s.meal_plan(id)[5], 0);
        s = Sim::restore(&before).unwrap();
        assert_eq!(s.snapshot(), before);
        let mine = Command::Designate {
            kind: crate::Designation::Mine,
            x0: 16,
            y0: 16,
            x1: 16,
            y1: 16,
        };
        s.step(&[mine.clone(), mine]);
        for _ in 0..100 {
            s.step(&[]);
        }
        assert_eq!(s.meal_plan(id)[7], 1);
        let mut resumed = Sim::restore(&s.snapshot()).unwrap();
        for _ in 0..900 {
            s.step(&[]);
            resumed.step(&[]);
            if s.pawns[0].hunger > 200_000 {
                break;
            }
        }
        assert_eq!(s.snapshot(), resumed.snapshot());
        assert!(s.pawns[0].hunger > 200_000);
        assert!(
            s.items
                .iter()
                .filter(|v| v.kind.is_food())
                .map(|v| v.count)
                .sum::<u32>()
                < 6
        );
    }

    #[test]
    fn ninth_stack_is_reachable() {
        let (mut s, id) = scene();
        for y in 0..7 {
            s.map.set_feature(4, y, crate::Feature::Rock);
        }
        for y in 0..7 {
            s.spawn_item(ItemKind::Berries, 1, 5, y);
        }
        s.spawn_item(ItemKind::Berries, 1, 6, 1);
        s.spawn_item(ItemKind::Vegetables, 2, 1, 6);
        s.map.set_feature(4, 6, crate::Feature::Rock);
        // Huit piles de l'autre côté plus proches que la dernière.
        s.spawn_item(ItemKind::Berries, 1, 5, 0);
        let rows = s.food_access(id);
        for r in rows.chunks_exact(9) {
            assert_eq!(
                r[8] == 1,
                s.colonist_path(s.pawns[0].tile(), (r[2], r[3])).is_some()
            );
        }
        assert_eq!(s.portion_offer(id)[0], 11);
        assert_eq!(s.meal_plan(id)[5], 0);
        assert_eq!(rows.chunks_exact(9).filter(|r| r[8] == 1).count(), 1);
    }

    #[test]
    fn closed_wall_has_a_location_but_no_order() {
        let (mut s, cmd) = delivery();
        for y in 0..7 {
            s.map.set_feature(5, y, crate::Feature::WallStone);
        }
        let before = s.snapshot();
        let v = s.meal_plan(s.pawns[0].id);
        assert_eq!(v[..2], [11, 5]);
        s.apply(&cmd);
        assert_eq!(s.snapshot(), before);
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
