//! Dernière issue physique pendant le montage. Aucun effet sur les décisions.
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
    let mut pending: Vec<_> = exits(map, gate).collect();
    if pending.len() < 2 {
        return (vec![], false);
    }
    let mut parts = Vec::new();
    let mut large = 0;
    while let Some(seed) = pending.pop() {
        let mut area = vec![seed];
        let mut i = 0;
        while i < area.len() && area.len() <= LIMIT {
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
            i += 1;
        }
        if area.len() > LIMIT {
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
            let Job::Build { blueprint } = worker.job else {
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
