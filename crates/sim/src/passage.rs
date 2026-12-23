//! Dernière issue physique pendant le montage. Changement de poste sur ordre uniquement.
use crate::{Sim, map::Map, path::Walker, pawn::Job};

type Point = (u32, u32);
const LIMIT: usize = 64;

fn exits(map: &Map, (x, y): Point) -> impl Iterator<Item = Point> + '_ {
    [
        (x.wrapping_sub(1), y),
        (x + 1, y),
        (x, y.wrapping_sub(1)),
        (x, y + 1),
    ]
    .into_iter()
    .filter(|&(a, b)| {
        a < map.width() && b < map.height() && map.passable_for(a, b, Walker::COLONIST)
    })
}

// Aucune diagonale ne relie deux composantes cardinales (les deux flancs
// doivent être libres). Tester les voisins suffit même sur une grande carte.
fn pockets(map: &Map, gate: Point) -> (Vec<Vec<Point>>, bool) {
    partition(map, gate, LIMIT)
}
fn partition(map: &Map, gate: Point, limit: usize) -> (Vec<Vec<Point>>, bool) {
    let mut pending: Vec<_> = exits(map, gate).collect();
    if pending.len() < 2 {
        return (vec![], false);
    }
    let mut parts = Vec::new();
    let mut large = 0;
    while let Some(seed) = pending.pop() {
        let mut area = vec![seed];
        let mut i = 0;
        while i < area.len() && area.len() <= limit {
            for next in exits(map, area[i]) {
                if next == gate || area.contains(&next) {
                    continue;
                }
                pending.retain(|p| *p != next);
                if pending.is_empty() && parts.is_empty() && large == 0 {
                    return (vec![], false);
                }
                area.push(next);
            }
            // En examen approfondi, la dernière zone est déjà la plus
            // grande dès qu’elle dépasse toutes les précédentes.
            if limit > LIMIT
                && !parts.is_empty()
                && pending.is_empty()
                && large == 0
                && parts.iter().all(|a: &Vec<Point>| a.len() < area.len())
            {
                return (parts, false);
            }
            i += 1;
        }
        if area.len() > limit {
            large += 1;
        } else {
            parts.push(area);
        }
    }
    // Une zone entièrement parcourue est séparée même si l'autre côté
    // dépasse la limite. Deux grands côtés peuvent encore se rejoindre.
    if large == 0 {
        let max = parts.iter().map(Vec::len).max().unwrap_or(0);
        if parts.iter().filter(|a| a.len() == max).count() == 1 {
            parts.retain(|a| a.len() < max);
        }
    }
    (parts, large > 1)
}

impl Sim {
    fn active_site(&self, plan: u32, pawn: u32) -> Option<(usize, Point)> {
        let b = self.blueprints.iter().find(|b| {
            b.id == plan && b.ready() && b.kind.adjacent_only() && b.reserved_by == Some(pawn)
        })?;
        let i = self.pawns.iter().position(|p| {
            let building = matches!(p.job, Job::Build { blueprint } | Job::Outside { blueprint, .. } if blueprint == plan);
            building && p.id == pawn && p.is_alive() && p.is_colonist() && !p.is_downed()
        })?;
        Some((i, (b.x, b.y)))
    }

    // Pour un ordre, approfondir le diagnostic des côtés tronqués.
    pub(super) fn free_posts(&self, i: usize, gate: Point) -> Result<Vec<Point>, u32> {
        let (areas, unknown) = partition(&self.map, gate, 256);
        if unknown {
            return Err(3);
        }
        let inside = |at: &Point| areas.iter().any(|area| area.contains(at));
        if self.pawns.iter().any(|p| {
            p.is_colonist() && p.is_alive() && p.id != self.pawns[i].id && inside(&p.tile())
        }) {
            return Err(4);
        }
        let mut posts: Vec<_> = exits(&self.map, gate).filter(|p| !inside(p)).collect();
        posts.sort_unstable_by_key(|&p| (crate::map::chebyshev(self.pawns[i].tile(), p), p));
        Ok(posts)
    }

    fn offer(&self, plan: u32, pawn: u32) -> Result<(usize, Point, Vec<crate::path::Tile>), u32> {
        let (i, gate) = self.active_site(plan, pawn).ok_or(1u32)?;
        let p = &self.pawns[i];
        if !matches!(p.job, Job::Build { .. }) || !self.at_risk(plan, pawn) {
            return Err(2);
        }
        let walker = Walker {
            blocks_fire: true,
            ..self.work_walker(p.tile())
        };
        for post in self.free_posts(i, gate)? {
            if let Some(path) =
                crate::path::find_path_bounded(&self.map, p.tile(), post, walker, 256)
            {
                return Ok((i, post, path));
            }
        }
        Err(5)
    }

    fn at_risk(&self, plan: u32, pawn: u32) -> bool {
        self.passage_risks()[1..]
            .chunks_exact(5)
            .any(|r| r[0] == plan && r[3] == pawn)
    }

    pub fn build_post(&self, plan: u32, pawn: u32) -> Vec<u32> {
        match self.offer(plan, pawn) {
            Err(reason) => vec![reason],
            Ok((i, (x, y), path)) => {
                let mut p = self.pawns[i].clone();
                let (a, b) = p.tile();
                let Some(ticks) = self.walk_ticks(&mut p, &path) else {
                    return vec![5];
                };
                let mut out = vec![0, x, y, ticks, a, b];
                for (u, v) in path {
                    out.extend([u32::from(u), u32::from(v)])
                }
                out
            }
        }
    }

    pub(super) fn secure_build(&mut self, plan: u32, pawn: u32, post: Option<Point>) -> bool {
        if let Some(post) = post {
            if let Ok((i, actual, path)) = self.offer(plan, pawn) {
                if actual == post {
                    self.pawns[i].set_path(path);
                    self.pawns[i].job = Job::Outside {
                        blueprint: plan,
                        post,
                    };
                    return true;
                }
            }
        } else if self.at_risk(plan, pawn) {
            if let Some(b) = self.blueprints.iter().find(|b| b.id == plan) {
                let (x, y) = (b.x as i32, b.y as i32);
                self.apply(&crate::Command::CancelBuild {
                    x0: x,
                    y0: y,
                    x1: x,
                    y1: y,
                });
                return !self.blueprints.iter().any(|b| b.id == plan);
            }
        }
        false
    }

    pub(super) fn post_valid(&self, i: usize, plan: u32, post: Point) -> bool {
        let p = &self.pawns[i];
        let Some(_) = self.active_site(plan, p.id) else {
            return false;
        };
        let walker = Walker {
            blocks_fire: true,
            ..self.work_walker(p.tile())
        };
        let next = p
            .path
            .last()
            .map_or(p.tile(), |&(x, y)| (x.into(), y.into()));
        self.map.passable_for(post.0, post.1, walker)
            && self.map.passable_for(next.0, next.1, walker)
            && (p.is_moving() || p.tile() == post)
    }
    /// Premier entier : examen incomplet. Puis plan, x, y, colon, surface
    /// de la poche, pour chaque risque distinct. Les portes restent libres
    /// hors consigne temporaire de confinement.
    pub fn passage_risks(&self) -> Vec<u32> {
        let mut out = vec![0];
        if self.blueprints.is_empty() {
            return out;
        }
        for worker in self
            .pawns
            .iter()
            .filter(|p| p.is_colonist() && p.is_alive())
        {
            let (Job::Build { blueprint } | Job::Outside { blueprint, .. }) = worker.job else {
                continue;
            };
            let Some(b) = self
                .blueprints
                .iter()
                .find(|b| b.id == blueprint && b.ready())
            else {
                continue;
            };
            if !b.kind.adjacent_only() || !self.map.passable_for(b.x, b.y, Walker::COLONIST) {
                continue;
            }
            let (areas, unknown) = pockets(&self.map, (b.x, b.y));
            out[0] |= u32::from(unknown);
            for area in areas {
                for p in self
                    .pawns
                    .iter()
                    .filter(|p| p.is_colonist() && p.is_alive())
                {
                    // Le constructeur rejoint son poste avant la fermeture.
                    let at = if p.id == worker.id {
                        p.path
                            .first()
                            .map_or(p.tile(), |&(x, y)| (x.into(), y.into()))
                    } else {
                        p.tile()
                    };
                    if area.contains(&at) {
                        out.extend([b.id, b.x, b.y, p.id, area.len() as u32]);
                    }
                }
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Command, map::Feature, testmap::map_from};

    #[test]
    fn corners_doors_and_traps() {
        let mut m = map_from(&[".....", ".###.", ".#...", ".###.", "....."]);
        assert_eq!(pockets(&m, (3, 2)), (vec![vec![(2, 2)]], false));
        m.set_feature(1, 2, Feature::DoorWood);
        assert_eq!(pockets(&m, (3, 2)), (vec![], false));
        m.set_feature(1, 2, Feature::SpikeTrap);
        assert_eq!(pockets(&m, (3, 2)).0.len(), 1);
        m.set_feature(1, 2, Feature::DoorStone);
        assert!(pockets(&m, (3, 2)).0.is_empty());
    }
    #[test]
    fn long_corridor_unknown() {
        let row = ".".repeat(150);
        assert_eq!(pockets(&map_from(&[&row]), (75, 0)), (vec![], true));
    }
    #[test]
    fn compare_all_neighbourhoods_with_astar() {
        use crate::path::find_path_for;
        let gate = (1, 1);
        let mut positives = 0;
        for mask in 0..256 {
            let mut map = map_from(&["...", "...", "..."]);
            let cells: Vec<_> = (0..9)
                .map(|i| (i % 3, i / 3))
                .filter(|&p| p != gate)
                .collect();
            for (i, &(x, y)) in cells.iter().enumerate() {
                if mask & (1 << i) != 0 {
                    map.set_feature(x, y, Feature::Rock);
                }
            }
            let (parts, unknown) = pockets(&map, gate);
            assert!(!unknown);
            let connected: Vec<_> = cells
                .iter()
                .copied()
                .filter(|&p| find_path_for(&map, gate, p, Walker::COLONIST).is_some())
                .collect();
            map.set_feature(1, 1, Feature::ResearchBench);
            let sizes: Vec<_> = connected
                .iter()
                .map(|&from| {
                    connected
                        .iter()
                        .filter(|&&to| find_path_for(&map, from, to, Walker::COLONIST).is_some())
                        .count()
                })
                .collect();
            for &p in &cells {
                let expected = connected.iter().position(|&q| q == p).is_some_and(|i| {
                    connected.iter().enumerate().any(|(j, &other)| {
                        sizes[j] >= sizes[i]
                            && find_path_for(&map, p, other, Walker::COLONIST).is_none()
                    })
                });
                positives += usize::from(expected);
                assert_eq!(
                    parts.iter().any(|a| a.contains(&p)),
                    expected,
                    "{mask} {p:?}"
                );
            }
        }
        println!("{positives} cas positifs sur 2048");
    }

    fn fixture() -> Sim {
        Sim::restore(include_bytes!("../tests/fixtures/bench-v48.bin")).unwrap()
    }
    const MOVE: Command = Command::SecureBuild {
        plan: 240,
        pawn: 3,
        post: Some((16, 20)),
    };
    const CANCEL: Command = Command::SecureBuild {
        plan: 240,
        pawn: 3,
        post: None,
    };
    #[test]
    fn site_result_follows_command_order() {
        for orders in [[MOVE, MOVE, CANCEL], [CANCEL, CANCEL, MOVE]] {
            let mut reference = fixture();
            for _ in 0..180 {
                reference.step(&[]);
            }
            let start = reference.snapshot();
            reference.step(&orders);
            for rank in 0..4 {
                let mut s = Sim::restore(&start).unwrap();
                assert_eq!(
                    s.step_with_site(&orders, rank),
                    (rank < 3).then_some(rank == 0)
                );
                assert_eq!(s.snapshot(), reference.snapshot());
            }
        }
    }

    #[test]
    fn directed_build() {
        let mut s = fixture();
        for _ in 0..180 {
            s.step(&[])
        }
        let old = s.snapshot();
        let data = s.build_post(240, 3);
        assert_eq!(&data[..3], &[0, 16, 20]);
        assert_eq!(&data[4..], &[15, 21, 16, 21, 16, 20]);
        assert_eq!(s.snapshot(), old);
        let before = s.blueprints.iter().find(|b| b.id == 240).unwrap().progress;
        assert!(before > 0);
        s.step(&[MOVE, MOVE, CANCEL]);
        let b = s.blueprints.iter().find(|b| b.id == 240).unwrap();
        assert_eq!(
            (b.progress, b.delivered, b.reserved_by),
            (before, 15, Some(3))
        );
        assert_eq!(s.pawns.iter().find(|p| p.id == 3).unwrap().tile(), (15, 21));
        let mut t = Sim::restore(&s.snapshot()).unwrap();
        for _ in 1..data[3] {
            s.step(&[]);
            t.step(&[])
        }
        let p = s.pawns.iter().find(|p| p.id == 3).unwrap();
        assert_eq!(p.tile(), (16, 20));
        assert!(!p.is_moving());
        for _ in 0..240 {
            s.step(&[]);
            t.step(&[])
        }
        assert_eq!(s.snapshot(), t.snapshot());
        assert_eq!(s.map.feature(16, 21), Feature::ResearchBench);
    }

    #[test]
    fn obsolete_and_blocked() {
        let mut s = fixture();
        s.apply(&CANCEL);
        let mut t = fixture();
        t.apply(&CANCEL);
        t.apply(&MOVE);
        t.apply(&CANCEL);
        assert_eq!(s.snapshot(), t.snapshot());
        let mut s = fixture();
        s.blueprints.iter_mut().find(|b| b.id == 240).unwrap().id = 246;
        s.pawns.iter_mut().find(|p| p.id == 3).unwrap().job = Job::Build { blueprint: 246 };
        assert_eq!(s.passage_risks()[1], 246);
        let old = s.snapshot();
        s.apply(&CANCEL);
        s.apply(&MOVE);
        assert_eq!(s.snapshot(), old);
        let mut s = fixture();
        s.map.set_feature(16, 20, Feature::Rock);
        let old = s.snapshot();
        s.apply(&MOVE);
        assert_eq!(s.snapshot(), old);
        // Les trois sorties extérieures sont impraticables.
        s.map.set_feature(16, 22, Feature::Rock);
        s.map.set_feature(17, 21, Feature::Rock);
        assert_ne!(s.build_post(240, 3)[0], 0);
        let mut changed = fixture();
        changed.apply(&MOVE);
        changed.map.set_feature(16, 20, Feature::Rock);
        changed.step(&[]);
        assert!(!matches!(
            changed.pawns.iter().find(|p| p.id == 3).unwrap().job,
            Job::Outside { .. }
        ));
        let mut s = fixture();
        for _ in 0..380 {
            s.step(&[])
        }
        let mut t = Sim::restore(&s.snapshot()).unwrap();
        t.step(&[MOVE]);
        assert_ne!(t.map.feature(16, 21), Feature::ResearchBench);
        s.step(&[]);
        let old = s.snapshot();
        s.apply(&MOVE);
        s.apply(&CANCEL);
        assert_eq!(s.snapshot(), old);
    }

    #[test]
    fn fire_and_late_arrival() {
        let mut s = fixture();
        for (x, y) in [(16, 20), (17, 21), (16, 22)] {
            s.map.set_fire(x, y, 1);
        }
        assert_eq!(s.build_post(240, 3), [5]);
        let old = s.snapshot();
        s.apply(&MOVE);
        assert_eq!(s.snapshot(), old);

        let mut s = fixture();
        s.step(&[MOVE]);
        for _ in 1..420 {
            s.step(&[]);
        }
        let i = s.pawns.iter().position(|p| p.id == 3).unwrap();
        let other = crate::pawn::Pawn::at_tile(999, 15, 21, "Léo".into());
        s.pawns.push(other);
        assert_eq!(s.free_posts(i, (16, 21)), Err(4));
        s.step(&[]);
        assert_ne!(s.map.feature(16, 21), Feature::ResearchBench);
        let b = s.blueprints.iter().find(|b| b.id == 240).unwrap();
        // Le nouvel arrivant peut reprendre le montage ordinaire au même tick.
        assert_eq!((b.delivered, b.reserved_by), (15, Some(999)));
        assert_eq!(s.passage_risks()[4], 999);
        assert!(b.progress > 0);
    }

    #[test]
    fn desert() {
        let mut s = Sim::restore(include_bytes!("../tests/fixtures/bench-v48.bin")).unwrap();
        let bytes = s.snapshot();
        assert_eq!(s.passage_risks(), [1, 240, 16, 21, 3, 1]);
        assert_eq!(s.snapshot(), bytes);
        let mut saved = Sim::restore(&bytes).unwrap();
        let cancel = Command::CancelBuild {
            x0: 16,
            y0: 21,
            x1: 16,
            y1: 21,
        };
        saved.step(&[cancel.clone(), cancel]);
        assert_eq!(saved.passage_risks().len(), 1);
        s.step(&[]);
        for _ in 1..381 {
            s.step(&[]);
            saved.step(&[]);
        }
        assert_eq!(s.map.feature(16, 21), Feature::ResearchBench);
        assert_eq!(s.passage_risks().len(), 1);
        assert_eq!(s.pawns.iter().find(|p| p.id == 3).unwrap().tile(), (15, 21));
        assert_ne!(
            saved.pawns.iter().find(|p| p.id == 3).unwrap().tile(),
            (15, 21)
        );
    }
}
