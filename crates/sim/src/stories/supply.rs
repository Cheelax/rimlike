//! Lecture du carnet uniquement. Aucun ordre ni réservation.
use super::paving::Point;
use crate::{Designation, Feature, ItemKind, Job, Sim, WorkType, Zone, map::chebyshev};

pub(super) struct Supply {
    pub text: String,
    pub target: Option<Point>,
    pub tool: &'static str,
}

impl Sim {
    pub(super) fn paving_supply(&self, site: Point, ticks: u64) -> Supply {
        let hint = |text, target, tool| Supply { text, target, tool };
        let stone = ItemKind::Stone;
        // Ne pas conseiller une deuxième extraction pendant un transport.
        if let Some((p, count)) = self.pawns.iter().find_map(|p| match (&p.job, p.carrying) {
            (Job::Haul { picked: true, .. }, Some((ItemKind::Stone, n)))
                if p.is_colonist() && p.is_alive() =>
            {
                Some((p, n))
            }
            _ => None,
        }) {
            return hint(
                format!("{} transporte {count} pierres. Attendre le dépôt.", p.name),
                Some(p.tile()),
                "",
            );
        }
        let mut stacks = Vec::new();
        let mut held = 0u32;
        for v in self.items.iter().filter(|v| v.kind == stone) {
            let at = (v.x, v.y);
            if v.reserved_by.is_some() {
                held = held.saturating_add(v.count);
            } else if self.map.zone(v.x, v.y) != Zone::Stockpile && self.map.passable(v.x, v.y) {
                stacks.push((chebyshev(site, at), at, v.count));
            }
        }
        stacks.sort_unstable();
        for (_, at, n) in stacks.into_iter().take(4) {
            if self.colonist_path(site, at).is_some() {
                let cost = if self.map.zone(at.0, at.1) == Zone::Growing {
                    "Culture protégée. Agrandir la réserve hors du champ et attendre le transport."
                } else {
                    "Tracer un stockage sur la pile. La zone restera après le récit."
                };
                return hint(
                    format!("{n} pierres libres au sol. {cost}"),
                    Some(at),
                    if self.map.zone(at.0, at.1) == Zone::Growing {
                        ""
                    } else {
                        "stockpile"
                    },
                );
            }
        }
        if held > 0 {
            return hint(
                format!("{held} pierres réservées. Attendre leur libération ou le dépôt."),
                None,
                "",
            );
        }
        // Borné même sur les grandes cartes. D'abord les ordres en attente.
        let (x, y) = site;
        const RADIUS: u32 = 22;
        let mut rocks = Vec::new();
        for i in x.saturating_sub(RADIUS)..=(x + RADIUS).min(self.map.width() - 1) {
            for j in y.saturating_sub(RADIUS)..=(y + RADIUS).min(self.map.height() - 1) {
                if self.map.feature(i, j) == Feature::Rock {
                    let new = self.map.designation(i, j) != Designation::Mine;
                    if !new || !self.is_reserved(i, j) {
                        rocks.push((new, chebyshev(site, (i, j)), (i, j)));
                    }
                }
            }
        }
        rocks.sort_unstable();
        let mut workers: Vec<_> = self
            .pawns
            .iter()
            .filter(|p| {
                p.is_colonist()
                    && p.is_alive()
                    && !p.is_downed()
                    && p.priorities[WorkType::Designated as usize] != 0
            })
            .collect();
        workers.sort_by_key(|p| (chebyshev(site, p.tile()), p.tile(), p.id));
        if workers.is_empty() {
            return hint(
                "Activer le travail désigné d’un colon pour miner.".into(),
                None,
                "",
            );
        }
        let work = self.scaled(Designation::Mine.work_ticks());
        for (new, _, at) in rocks.into_iter().take(4) {
            if workers
                .iter()
                .take(3)
                .any(|p| self.path_to_work(p.tile(), at).is_some())
            {
                let action = if new { "Miner" } else { "Minage demandé" };
                let warning = if u64::from(work) > ticks {
                    " Délai court, penser au report."
                } else {
                    ""
                };
                return hint(
                    format!(
                        "{action} · 15 pierres · {} s de base hors attente. Puis stocker la pile.{warning}",
                        work.div_ceil(60)
                    ),
                    Some(at),
                    if new { "mine" } else { "" },
                );
            }
        }
        hint(
            "Aucune source repérée à proximité. Vérifier les accès.".into(),
            None,
            "",
        )
    }
}
