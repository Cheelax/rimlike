//! L'éclaircie laisse un lieu candidat au directeur pendant un jour.
use super::{DELIVERY, Scene};
use crate::{
    BuildKind, Designation, EventKind, Feature, ItemKind, Job, Sim, Terrain, Zone, map::chebyshev,
    work::WorkType,
};

pub(super) const PAVING: u8 = 32;
pub(super) const TITLE: &str = "Les pieds au sec";
pub(super) type Point = (u32, u32);
const WORK: [u32; 2] = [180, 600];
const LABEL: [&str; 2] = ["Poser des planches", "Daller en pierre"];
const COST: [(ItemKind, u32, &str); 2] =
    [(ItemKind::Wood, 2, "bois"), (ItemKind::Stone, 3, "pierres")];

// Temps réel comme la fenêtre des récits, sans immobiliser le carnet.
const RETURN_WINDOW: u64 = 18_000;

#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub(crate) struct Deferred {
    serial: u32,
    created: u64,
    due: u64,
    ground: Terrain,
    scene: Scene,
}

impl Sim {
    pub fn deferred_paving(&self) -> Vec<String> {
        let Some(d) = &self.tail.deferred else {
            return vec![];
        };
        self.paving_page(d.serial, d.due, &d.scene, true)
    }

    pub(super) fn resume_paving(&mut self, serial: u32, choice: u8) {
        let Some(d) = &self.tail.deferred else { return };
        if d.serial != serial
            || self.tick <= d.created
            || self.tick >= d.due
            || d.scene.choice.is_some()
        {
            return;
        }
        if choice == 5 {
            self.finish_paving("Report abandonné · aucune dépense", 0);
            return;
        }
        let site = d.scene.site;
        if self.paving_check(site).is_err()
            || self.map.get(site.0, site.1) != d.ground
            || self.reachable_stone(site).is_none()
        {
            return;
        }
        self.start_paving(site, 1);
    }

    pub(super) fn tick_deferred(&mut self) {
        let Some(d) = &self.tail.deferred else { return };
        let site = d.scene.site;
        if d.scene.choice.is_some() {
            self.advance_paving(site, 1, d.due);
        } else if self.tick >= d.due {
            self.finish_paving("Report expiré · aucune dépense", 0);
        } else if !self.exposed(site) || self.map.get(site.0, site.1) != d.ground {
            self.finish_paving("Seuil ou porte modifiés · aucune dépense", 0);
        }
    }

    fn finish_paving(&mut self, result: &str, branch: u32) {
        if let Some(d) = self.tail.deferred.take() {
            let (x, y) = d.scene.site;
            self.tail.history.note(
                self.next_event_seq,
                format!("Reprise du seuil · ({x}, {y}) · {result}."),
            );
            self.push_event(EventKind::StorySettled, u32::from(PAVING) + 256 * branch);
        } else {
            self.close_site(result, branch);
        }
    }
    pub(super) fn paving_open(&self) -> bool {
        self.tail
            .stories
            .as_ref()
            .and_then(|b| b.scene.as_ref())
            .is_some_and(|s| s.page == PAVING)
    }

    fn exposed(&self, (x, y): Point) -> bool {
        x < self.map.width()
            && y < self.map.height()
            && self.map.zone(x, y) != Zone::Growing
            && [
                (x.wrapping_sub(1), y),
                (x + 1, y),
                (x, y.wrapping_sub(1)),
                (x, y + 1),
            ]
            .into_iter()
            .any(|(i, j)| {
                i < self.map.width() && j < self.map.height() && self.map.feature(i, j).is_door()
            })
            && !self.map.is_indoor(x, y)
            && self.map.feature(x, y) == Feature::None
            && self.map.designation(x, y) == Designation::None
            && crate::build::can_place(&self.map, BuildKind::Floor, x, y)
            && !self.is_reserved(x, y)
            && !self.blueprints().iter().any(|b| (b.x, b.y) == (x, y))
    }

    pub(crate) fn record_runoff(&mut self) {
        self.tail.runoff = None;
        if self.map.stockpile_count() == 0 || self.tick < super::FIRST || self.paving_open() {
            return;
        }
        let Some(p) = self.pawns.iter().find(|p| p.is_colonist() && p.is_alive()) else {
            return;
        };
        let from = p.tile();
        let (x, y) = from;
        self.tail.runoff = (x.saturating_sub(16)..=(x + 16).min(self.map.width() - 1))
            .flat_map(|i| {
                (y.saturating_sub(16)..=(y + 16).min(self.map.height() - 1)).map(move |j| (i, j))
            })
            .filter(|&t| self.exposed(t))
            .min_by_key(|&t| (chebyshev(t, from), t))
            .map(|(x, y)| (self.tick, x, y));
    }

    fn paving_stock(&self, c: usize) -> u32 {
        self.items
            .iter()
            .filter(|v| {
                v.kind == COST[c].0
                    && v.reserved_by.is_none()
                    && self.map.zone(v.x, v.y) == Zone::Stockpile
            })
            .fold(0u32, |n, v| n.saturating_add(v.count))
    }
    // Un report peut survivre à la fermeture d'une pièce. Ne débiter
    // que les piles dont le trajet vient d'être vérifié, sans débit partiel.
    fn reachable_stone(&self, site: Point) -> Option<Vec<u32>> {
        let mut stacks: Vec<_> = self
            .items
            .iter()
            .filter(|v| {
                v.kind == ItemKind::Stone
                    && v.reserved_by.is_none()
                    && self.map.zone(v.x, v.y) == Zone::Stockpile
            })
            .map(|v| (chebyshev(site, (v.x, v.y)), (v.x, v.y), v.id, v.count))
            .collect();
        stacks.sort_unstable();
        let mut ids = vec![];
        let mut count = 0u32;
        for (_, at, id, n) in stacks.into_iter().take(8) {
            if self.colonist_path(site, at).is_some() {
                ids.push(id);
                count = count.saturating_add(n);
                if count >= COST[1].1 {
                    return Some(ids);
                }
            }
        }
        None
    }
    fn paving_check(&self, site: Point) -> Result<(), &'static str> {
        if !self.exposed(site) {
            return Err("Case modifiée ou occupée");
        }
        if !self.cache_safe()
            || self
                .pawns
                .iter()
                .any(|p| p.is_colonist() && p.is_alive() && p.is_starving())
            || self.traveler().first().is_some_and(|&n| n < 4)
        {
            return Err("Urgence au camp");
        }
        Ok(())
    }

    pub(super) fn paving_site(&self) -> Option<Point> {
        if self.tail.deferred.is_some() {
            return None;
        }
        let (tick, x, y) = self.tail.runoff?;
        let site = (x, y);
        if self.tick.saturating_sub(tick) > u64::from(self.ticks_per_day())
            || self.weather.is_wet()
            || !(0..2).any(|c| self.paving_stock(c) >= COST[c].1)
        {
            return None;
        }
        self.paving_check(site).ok()?;
        self.site_worker(site, true).ok().map(|_| site)
    }

    pub(super) fn choose_paving(&mut self, choice: u8) {
        if choice == 2 {
            self.close_site("Refus · sol et stock inchangés", 0);
            return;
        }
        let book = self.tail.stories.as_ref().unwrap();
        let scene = book.scene.as_ref().unwrap();
        let site = scene.site;
        if choice == 3 {
            if self.tail.deferred.is_some() || !self.exposed(site) {
                return;
            }
            self.tail.deferred = Some(Deferred {
                serial: book.serial,
                scene: scene.clone(),
                created: self.tick,
                due: self.tick + RETURN_WINDOW,
                ground: self.map.get(site.0, site.1),
            });
            self.close_site("Report de 5 min · rien réservé · reprendre manuellement", 0);
            return;
        }
        self.start_paving(site, choice)
    }
    fn start_paving(&mut self, site: Point, choice: u8) {
        let c = choice as usize;
        let (_, n, unit) = COST[c];
        if self.paving_check(site).is_err() || self.paving_stock(c) < n {
            return;
        }
        let Ok((i, path)) = self.site_worker(site, true) else {
            return;
        };
        self.abandon_job(i);
        self.pawns[i].job = Job::Pave { remaining: WORK[c] };
        self.pawns[i].set_path(path);
        let s = if let Some(d) = &mut self.tail.deferred {
            d.due = self.tick + DELIVERY;
            &mut d.scene
        } else {
            let b = self.tail.stories.as_mut().unwrap();
            b.due = self.tick + DELIVERY;
            b.scene.as_mut().unwrap()
        };
        s.choice = Some(choice);
        s.witness = self.pawns[i].name.clone();
        self.tail.history.note(
            self.next_event_seq,
            format!(
                "{} · {} en ({}, {}) · {} s de travail · {n} {unit} à la fin.",
                s.witness,
                LABEL[c],
                site.0,
                site.1,
                WORK[c] / 60
            ),
        );
        self.push_event(
            EventKind::StoryChosen,
            u32::from(PAVING) + 256 * (1 + u32::from(choice)),
        );
    }

    pub(super) fn tick_paving(&mut self) {
        let b = self.tail.stories.as_ref().unwrap();
        let s = b.scene.as_ref().unwrap();
        let Some(choice) = s.choice else {
            if self.tick >= b.due {
                self.close_site("Sans réponse · sol et stock inchangés", 0);
            } else if self.paving_check(s.site).is_err() {
                self.close_site("Chantier indisponible · aucune dépense", 0);
            }
            return;
        };
        self.advance_paving(s.site, choice, b.due);
    }
    fn advance_paving(&mut self, site: Point, choice: u8, due: u64) {
        let (x, y) = site;
        let c = choice as usize;
        let (kind, n, unit) = COST[c];
        let Some(i) = self
            .pawns
            .iter()
            .position(|p| matches!(p.job, Job::Pave { .. }))
        else {
            self.finish_paving("Travail interrompu · aucune dépense", 0);
            return;
        };
        let p = &self.pawns[i];
        let reason = if self.tick >= due {
            Some("Délai dépassé")
        } else if self
            .tail
            .deferred
            .as_ref()
            .is_some_and(|d| self.map.get(x, y) != d.ground)
        {
            Some("Sol modifié")
        } else if let Err(reason) = self.paving_check(site) {
            Some(reason)
        } else if !self.cache_fit(p) || p.priorities[WorkType::Build as usize] == 0 {
            Some("Constructeur indisponible")
        } else if self.paving_stock(c) < n {
            Some("Stock insuffisant")
        } else if p.is_moving() {
            return;
        } else if p.tile() != site || !self.map.passable(x, y) {
            Some("Accès coupé")
        } else {
            None
        };
        if let Some(reason) = reason {
            self.abandon_job(i);
            self.finish_paving(&format!("{reason} · aucune dépense"), 0);
            return;
        }
        let Job::Pave { remaining } = &mut self.pawns[i].job else {
            unreachable!()
        };
        *remaining = remaining.saturating_sub(1);
        if *remaining != 0 {
            return;
        }
        // Aucun autre ordre entre contrôle et débit.
        let paid = if self.tail.deferred.is_some() {
            let Some(ids) = self.reachable_stone(site) else {
                self.abandon_job(i);
                self.finish_paving("Réserve inaccessible · aucune dépense", 0);
                return;
            };
            self.take_stock_where(kind, n, site, |v| ids.contains(&v.id))
        } else {
            self.take_stock_matching(kind, n, site, true)
        };
        debug_assert_eq!(paid, n);
        self.abandon_job(i);
        let (floor, result) = if c == 0 {
            (Terrain::WoodFloor, "Plancher combustible")
        } else {
            (Terrain::StoneFloor, "Dallage incombustible")
        };
        self.map.set_terrain(x, y, floor);
        self.finish_paving(
            &format!("{result} · −{n} {unit} · passage à 90"),
            1 + u32::from(choice),
        );
    }

    pub(super) fn paving_page(
        &self,
        serial: u32,
        due: u64,
        s: &Scene,
        deferred: bool,
    ) -> Vec<String> {
        let (x, y) = s.site;
        if x >= self.map.width() || y >= self.map.height() {
            return vec![];
        }
        let ticks = due.saturating_sub(self.tick);
        let mut blocked = String::new();
        let (who, selected, deadline) = if let Some(c) = s.choice {
            let time = self
                .pawns
                .iter()
                .find_map(|p| {
                    if let Job::Pave { remaining } = p.job {
                        Some(format!(
                            "{} pas · {} s de travail",
                            p.path.len(),
                            remaining.div_ceil(60)
                        ))
                    } else {
                        None
                    }
                })
                .unwrap_or_else(|| "Interruption".into());
            (
                s.witness.clone(),
                LABEL[c as usize].to_owned(),
                format!("{time} · limite {} s à ×1", ticks.div_ceil(60)),
            )
        } else {
            let who = match self
                .paving_check(s.site)
                .and_then(|_| self.site_worker(s.site, true))
            {
                Ok((i, path)) => format!("{} · {} pas", self.pawns[i].name, path.len()),
                Err(reason) => {
                    blocked = reason.to_owned();
                    reason.to_owned()
                }
            };
            (
                who,
                String::new(),
                format!(
                    "{} s à ×1 · sans réponse, sol inchangé.",
                    ticks.div_ceil(60)
                ),
            )
        };
        let stock = [self.paving_stock(0), self.paving_stock(1)];
        let reason = |i: usize| {
            if stock[i] < COST[i].1 {
                format!("Manque {} {}", COST[i].1 - stock[i], COST[i].2)
            } else {
                blocked.clone()
            }
        };
        let mut page = vec![
            serial.to_string(),
            TITLE.into(),
            format!(
                "Seuil extérieur ({x}, {y}) · {who}\n« À chaque averse, on rentre avec de la terre aux semelles. On refait le seuil ? »\nPassage {} → 90 (plus rapide). Stock libre · {} bois, {} pierres. Débit à la fin, limite 20 s. Urgence ou manque de stock · abandon sans frais.",
                self.map.get(x, y).move_cost().unwrap_or_default(),
                stock[0],
                stock[1]
            ),
            LABEL[0].into(),
            LABEL[1].into(),
            ticks.to_string(),
            selected,
            x.to_string(),
            y.to_string(),
            "2 bois · marche + 3 s · combustible".into(),
            "3 pierres · marche + 10 s · sol incombustible".into(),
            reason(0),
            reason(1),
            "Voir le seuil".into(),
            deadline,
            "Garder le sol nu".into(),
        ];
        if s.choice.is_none() && stock[1] < COST[1].1 && self.paving_check(s.site).is_ok() {
            let supply = self.paving_supply(s.site, ticks);
            page.push(supply.text);
            if let Some((x, y)) = supply.target {
                page.extend([x.to_string(), y.to_string(), supply.tool.into()]);
            }
        }
        if deferred {
            page[1] = "Reprendre le seuil".into();
            if s.choice.is_none() && page[12].is_empty() && self.reachable_stone(s.site).is_none() {
                page[12] = "Pas assez de pierres accessibles parmi les 8 piles proches".into();
            }
            page[2] = format!(
                "Seuil ({x}, {y}) · {who}\n{} pierres libres en réserve. Débit à la pose uniquement. Urgence ou rupture de stock · abandon sans frais.",
                stock[1]
            );
            page[15] = "Abandonner le report".into();
        }
        page
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Command, Weather, stories::Stories};
    fn offered() -> (Sim, Point, u32) {
        let s = Sim::restore(include_bytes!("../../tests/fixtures/seuil-v50.bin")).unwrap();
        let data = s.story();
        assert_eq!(data[1], TITLE);
        (
            s,
            (data[7].parse().unwrap(), data[8].parse().unwrap()),
            data[0].parse().unwrap(),
        )
    }
    #[test]
    fn deferred_is_manual_serialized_and_paid_once() {
        let (mut s, (x, y), serial) = offered();
        let order = |choice| Command::ChooseStory { serial, choice };
        let before = s.paving_stock(1);
        s.step(&[order(3), order(4), order(2)]);
        assert!(s.story().is_empty());
        assert!(s.deferred_paving()[6].is_empty());
        let mut copy = Sim::restore(&s.snapshot()).unwrap();
        for state in [&mut s, &mut copy] {
            state.step(&[
                Command::ChooseStory {
                    serial: serial + 1,
                    choice: 5,
                },
                order(4),
                order(4),
                order(5),
            ]);
            assert_eq!(state.deferred_paving()[6], LABEL[1]);
            assert_eq!(state.paving_stock(1), before);
            *state = Sim::restore(&state.snapshot()).unwrap();
            for _ in 0..1200 {
                state.step(&[]);
            }
            state.step(&[order(4)]);
            assert_eq!(state.map.get(x, y), Terrain::StoneFloor);
            assert_eq!(state.paving_stock(1), before - 3);
            assert!(state.deferred_paving().is_empty());
        }
        assert_eq!(s.snapshot(), copy.snapshot());
    }

    #[test]
    fn disconnected_stock_cannot_pay_for_a_return() {
        let (mut s, site, serial) = offered();
        s.choose_story(serial, 3);
        s.tick += 1;
        let before = s.paving_stock(1);
        for v in &s.items {
            if v.kind == ItemKind::Stone {
                s.map.set_feature(v.x, v.y, Feature::Rock);
            }
        }
        assert!(s.reachable_stone(site).is_none());
        s.choose_story(serial, 4);
        assert!(s.deferred_paving()[6].is_empty());
        assert_eq!(s.paving_stock(1), before);
    }

    #[test]
    fn no_relaunch_after_refusal_expiry_or_interruption() {
        let (base, (x, y), serial) = offered();
        let before = base.paving_stock(1);
        for case in 0..9 {
            let mut s = base.clone();
            s.choose_story(serial, if case == 0 { 2 } else { 3 });
            s.tick += 1;
            match case {
                0 => s.choose_story(serial, 3),
                1 => s.choose_story(serial, 5),
                2 => s.tick += RETURN_WINDOW,
                3 => s.map.set_zone(x, y, Zone::Growing),
                4 => s.map.set_terrain(x, y, Terrain::WoodFloor),
                5 => {
                    for (i, j) in [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)] {
                        if s.map.feature(i, j).is_door() {
                            s.map.set_feature(i, j, Feature::None)
                        }
                    }
                }
                _ => {
                    s.choose_story(serial, 4);
                    let i = s
                        .pawns
                        .iter()
                        .position(|p| matches!(p.job, Job::Pave { .. }))
                        .unwrap();
                    match case {
                        6 => s.abandon_job(i),
                        7 => s.map.set_fire(1, 1, 1),
                        _ => {
                            for v in &mut s.items {
                                if v.kind == ItemKind::Stone {
                                    v.reserved_by = Some(42)
                                }
                            }
                        }
                    }
                }
            }
            s.tick_deferred();
            s.choose_story(serial, 4);
            assert!(s.deferred_paving().is_empty(), "{case}");
            assert_eq!(s.stored_totals()[ItemKind::Stone as usize], before);
            assert!(!s.pawns.iter().any(|p| matches!(p.job, Job::Pave { .. })));
            assert_ne!(s.map.get(x, y), Terrain::StoneFloor);
        }
    }

    #[test]
    fn manual_supply_rechecks_each_stage_and_resumes() {
        let mut s = Sim::restore(include_bytes!("../../tests/fixtures/pierre-v50.bin")).unwrap();
        let initial = s.snapshot();
        let page = s.story();
        assert_eq!(&page[17..], ["21", "27", "mine"]);
        assert_eq!(initial, s.snapshot());
        let serial = page[0].parse().unwrap();
        let pave = Command::ChooseStory { serial, choice: 1 };
        let mine = Command::Designate {
            kind: Designation::Mine,
            x0: 21,
            y0: 27,
            x1: 21,
            y1: 27,
        };
        s.step(&[pave.clone(), mine.clone(), mine.clone()]);
        assert_eq!(s.story()[19], "");
        assert!(s.story()[6].is_empty());
        let mut other = Sim::restore(&s.snapshot()).unwrap();
        for state in [&mut s, &mut other] {
            for _ in 1..600 {
                state.step(&[]);
            }
            assert_eq!(&state.story()[17..], ["21", "27", "stockpile"]);
            assert_eq!(state.paving_stock(1), 0);
            let store = Command::SetZone {
                zone: Zone::Stockpile,
                x0: 21,
                y0: 27,
                x1: 21,
                y1: 27,
            };
            state.step(&[mine.clone(), pave.clone(), store.clone(), store]);
            assert_eq!(state.paving_stock(1), 15);
            assert_eq!(state.story().len(), 16);
            assert!(state.story()[6].is_empty());
            state.step(&[
                Command::ChooseStory {
                    serial: serial - 1,
                    choice: 0,
                },
                pave.clone(),
                Command::ChooseStory { serial, choice: 0 },
            ]);
            assert_eq!(state.story()[6], LABEL[1]);
            for _ in 0..1200 {
                state.step(&[]);
            }
            assert_eq!(state.paving_stock(1), 12);
            assert_eq!(state.map.get(25, 32), Terrain::StoneFloor);
        }
        assert_eq!(s.snapshot(), other.snapshot());
    }

    #[test]
    fn supply_excludes_ore_and_tracks_reservations_and_emergencies() {
        let (mut s, site, serial) = offered();
        for v in &mut s.items {
            if v.kind == ItemKind::Stone {
                v.reserved_by = Some(42);
            }
        }
        assert!(s.story()[16].contains("réservées"));
        s.items.retain(|v| v.kind != ItemKind::Stone);
        s.map.set_feature(26, 29, Feature::OreRock);
        assert_ne!(s.paving_supply(site, 4200).target, Some((26, 29)));
        s.map.set_fire(1, 1, 1);
        assert_eq!(s.story().len(), 16);
        s.choose_story(serial, 0);
        assert!(s.story()[6].is_empty());
    }

    #[test]
    fn one_payment_even_across_resume_and_competing_orders() {
        for c in [0, 1] {
            let (mut s, (x, y), serial) = offered();
            let order = |choice| Command::ChooseStory { serial, choice };
            s.step(&[
                Command::ChooseStory {
                    serial: serial - 1,
                    choice: 2,
                },
                order(c),
                order(1 - c),
                order(2),
            ]);
            assert_eq!(s.story()[6], LABEL[c as usize]);
            let mut other = Sim::restore(&s.snapshot()).unwrap();
            for state in [&mut s, &mut other] {
                for _ in 0..1200 {
                    let before = state.stored_totals();
                    state.step(&[]);
                    if !state.paving_open() {
                        let (kind, n, _) = COST[c as usize];
                        assert_eq!(
                            before[kind as usize] - state.stored_totals()[kind as usize],
                            n
                        );
                        break;
                    }
                }
                let floor = state.map.get(x, y);
                assert_eq!(floor.move_cost(), Some(90));
                assert_eq!(
                    floor,
                    if c == 0 {
                        Terrain::WoodFloor
                    } else {
                        Terrain::StoneFloor
                    }
                );
                let stock = state.stored_totals();
                state.choose_story(serial, c);
                assert_eq!(state.stored_totals(), stock);
                assert_eq!(state.ignite(x, y), c == 0);
            }
            assert_eq!(s.snapshot(), other.snapshot());
        }
    }

    #[test]
    fn nothing_on_abort_or_changed_site() {
        for case in 0..8 {
            let (mut s, (x, y), serial) = offered();
            s.choose_story(serial, 1);
            let i = s
                .pawns
                .iter()
                .position(|p| matches!(p.job, Job::Pave { .. }))
                .unwrap();
            s.pawns[i].job = Job::Pave { remaining: 1 };
            match case {
                0 => s.abandon_job(i),
                1 => s.map.set_feature(x, y, Feature::Rock),
                2 => s.map.set_fire(x, y, 1),
                3 => s.items.retain(|v| v.kind != ItemKind::Stone),
                4 => s.tick += DELIVERY,
                5 => s.pawns[i].priorities[WorkType::Build as usize] = 0,
                6 => s.map.set_terrain(x, y, Terrain::WoodFloor),
                _ => s.pawns[i].rest = 0,
            }
            let stock = s.stored_totals();
            let floor = s.map.get(x, y);
            s.tick_stories();
            assert!(!s.paving_open());
            assert_eq!(s.stored_totals(), stock);
            assert_eq!(s.map.get(x, y), floor);
            assert!(!matches!(s.pawns[i].job, Job::Pave { .. }));
        }
    }

    #[test]
    fn refusal_timeout_and_reserved_stock() {
        for refusal in [false, true] {
            let (mut s, (x, y), serial) = offered();
            for v in &mut s.items {
                if v.kind == ItemKind::Stone {
                    v.reserved_by = Some(42);
                }
            }
            let stock = s.stored_totals();
            let floor = s.map.get(x, y);
            s.choose_story(serial, 1);
            assert!(s.story()[6].is_empty());
            assert!(s.story()[12].contains("Manque"));
            if refusal {
                s.choose_story(serial, 2);
            } else {
                s.tick += super::super::WINDOW;
                s.choose_story(serial, 0);
                s.tick_stories();
            }
            assert!(!s.paving_open());
            assert_eq!(s.stored_totals(), stock);
            assert_eq!(s.map.get(x, y), floor);
            assert!(s.story_notes().join(" ").contains(if refusal {
                "Refus"
            } else {
                "Sans réponse"
            }));
        }
    }

    #[test]
    fn exposure_survives_reload_but_expires_and_yields_to_sequel() {
        let (mut s, _, serial) = offered();
        s.choose_story(serial, 2);
        s.record_runoff();
        let mut s = Sim::restore(&s.snapshot()).unwrap();
        assert!(s.paving_site().is_some());
        s.force_weather(Weather::Rain, s.tick + 600);
        assert!(s.paving_site().is_none());
        s.force_weather(Weather::Clear, s.tick + 600);
        let mut b = Stories {
            sequel: Some(1),
            ..Default::default()
        };
        s.open_story(&mut b);
        assert_eq!(b.scene.unwrap().page, 1);
        s.tick += u64::from(s.ticks_per_day()) + 1;
        assert!(s.paving_site().is_none());
    }
}
