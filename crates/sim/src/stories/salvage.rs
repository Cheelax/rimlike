//! Un seul rocher, jamais de livraison à distance.
use super::{DELIVERY, Scene, Stories};
use crate::{
    Designation, EventKind, Feature, ItemKind, Job, Pawn, Sim, map::chebyshev, path::Tile,
};

pub(super) const CACHE: u8 = 31;
pub(super) const TITLE: &str = "La cache sous la dalle";
const WORK: [u32; 2] = [120, 600];
const LABEL: [&str; 2] = ["Briser la dalle · 2 baies", "Tailler le bloc · 15 pierres"];
type Point = (u32, u32);

impl Sim {
    pub(super) fn cache_open(&self) -> bool {
        self.tail
            .stories
            .as_ref()
            .and_then(|b| b.scene.as_ref())
            .is_some_and(|s| s.page == CACHE)
    }
    fn free_food(&self) -> u32 {
        self.items
            .iter()
            .filter(|v| v.kind.is_food() && v.reserved_by.is_none())
            .fold(0u32, |n, v| n.saturating_add(v.count))
    }
    fn available_cache(&self, (x, y): Point) -> bool {
        x < self.map.width()
            && y < self.map.height()
            && self.map.feature(x, y) == Feature::Rock
            && self.map.designation(x, y) == Designation::None
            && !self.is_reserved(x, y)
            && !self.blueprints().iter().any(|b| (b.x, b.y) == (x, y))
    }
    pub(super) fn cache_safe(&self) -> bool {
        self.map.fire_count() == 0
            && self.raid_status()[1..3] == [0, 0]
            && !self
                .pawns
                .iter()
                .any(|p| p.is_colonist() && p.is_alive() && (p.is_downed() || p.is_bleeding()))
    }
    pub(super) fn cache_fit(&self, p: &Pawn) -> bool {
        p.is_colonist()
            && p.is_alive()
            && !p.is_downed()
            && !p.sick
            && !p.is_starving()
            && !p.is_tired()
            && p.carrying.is_none()
            && p.carrying_pawn.is_none()
            && self.displayed_job(p) != 33
    }
    fn cache_worker(&self, site: Point) -> Result<(usize, Vec<Tile>), &'static str> {
        if !self.cache_safe() {
            return Err("Urgence au camp");
        }
        if !self.available_cache(site) {
            return Err("Rocher pris ou disparu");
        }
        if self.free_food() >= 6 {
            return Err("Pénurie terminée");
        }
        self.site_worker(site, false)
    }
    pub(super) fn site_worker(
        &self,
        site: Point,
        build: bool,
    ) -> Result<(usize, Vec<Tile>), &'static str> {
        let mut workers: Vec<_> = self
            .pawns
            .iter()
            .enumerate()
            .filter(|(_, p)| {
                self.cache_fit(p)
                    && (!build || p.priorities[crate::work::WorkType::Build as usize] != 0)
                    && matches!(
                        p.job,
                        Job::Idle
                            | Job::Move { manual: false }
                            | Job::Work { .. }
                            | Job::Research { .. }
                            | Job::Chat { .. }
                            | Job::Haul { picked: false, .. }
                    )
            })
            .collect();
        if workers.is_empty() {
            return Err("Personne de libre");
        }
        workers.sort_by_key(|(_, p)| (chebyshev(p.tile(), site), p.tile(), p.id));
        workers
            .into_iter()
            .take(3)
            .find_map(|(i, p)| {
                if chebyshev(p.tile(), site) > 20 {
                    return None;
                }
                (if build {
                    self.path_to_work(p.tile(), site)
                } else {
                    self.colonist_adjacent(p.tile(), site)
                })
                .filter(|r| r.len() <= 24)
                .map(|r| (i, r))
            })
            .ok_or("Pas de trajet court")
    }
    pub(super) fn cache_site(&self, from: Point) -> Option<Point> {
        if self.free_food() >= 6 {
            return None;
        }
        let (x, y) = from;
        let site = (x.saturating_sub(16)..=(x + 16).min(self.map.width() - 1))
            .flat_map(|i| {
                (y.saturating_sub(16)..=(y + 16).min(self.map.height() - 1)).map(move |j| (i, j))
            })
            .filter(|&t| self.available_cache(t))
            .min_by_key(|&t| (chebyshev(from, t), t))?;
        self.cache_worker(site).ok().map(|_| site)
    }
    pub(super) fn choose_cache(&mut self, c: u8) {
        if c == 2 {
            self.close_site("Refus · aucun prélèvement", 0);
            return;
        }
        let at = self
            .tail
            .stories
            .as_ref()
            .unwrap()
            .scene
            .as_ref()
            .unwrap()
            .site;
        let Ok((i, path)) = self.cache_worker(at) else {
            return;
        };
        self.abandon_job(i);
        self.pawns[i].job = Job::Salvage {
            remaining: WORK[c as usize],
        };
        self.pawns[i].set_path(path);
        let b = self.tail.stories.as_mut().unwrap();
        b.due = self.tick + DELIVERY;
        let s = b.scene.as_mut().unwrap();
        s.choice = Some(c);
        s.witness = self.pawns[i].name.clone();
        self.tail.history.note(
            self.next_event_seq,
            format!(
                "{} · {} en ({}, {}) · {} s de travail",
                s.witness,
                LABEL[c as usize],
                at.0,
                at.1,
                WORK[c as usize] / 60
            ),
        );
        self.push_event(
            EventKind::StoryChosen,
            u32::from(CACHE) + 256 * (1 + u32::from(c)),
        );
    }
    pub(super) fn close_site(&mut self, result: &str, branch: u32) {
        let mut b = self.tail.stories.take().unwrap();
        let s = b.scene.take().unwrap();
        let (x, y) = s.site;
        self.tail.history.note(
            self.next_event_seq,
            format!("{} · ({x}, {y}) · {result}.", s.witness),
        );
        self.rest_story(&mut b);
        self.tail.stories = Some(b);
        self.push_event(EventKind::StorySettled, u32::from(s.page) + 256 * branch);
    }
    pub(super) fn tick_cache(&mut self) {
        let b = self.tail.stories.as_ref().unwrap();
        let s = b.scene.as_ref().unwrap();
        let Some(c) = s.choice else {
            if self.tick >= b.due {
                self.close_site("Sans réponse · aucun prélèvement", 0);
            }
            return;
        };
        let (x, y) = s.site;
        let Some(i) = self
            .pawns
            .iter()
            .position(|p| matches!(p.job, Job::Salvage { .. }))
        else {
            self.close_site("Travail interrompu · rien obtenu", 0);
            return;
        };
        let p = &self.pawns[i];
        let reason = if self.tick >= b.due {
            Some("Délai dépassé")
        } else if !self.available_cache((x, y)) {
            Some("Rocher pris ou disparu")
        } else if !self.cache_safe() || !self.cache_fit(p) {
            Some("Urgence ou fatigue")
        } else if self.free_food() >= 6 {
            Some("Pénurie terminée")
        } else if p.is_moving() {
            return;
        } else if chebyshev(p.tile(), (x, y)) != 1 || !self.map.passable(p.tile().0, p.tile().1) {
            Some("Accès coupé")
        } else {
            None
        };
        if let Some(reason) = reason {
            self.abandon_job(i);
            self.close_site(&format!("{reason} · rien obtenu"), 0);
            return;
        }
        let Job::Salvage { remaining } = &mut self.pawns[i].job else {
            unreachable!()
        };
        *remaining = remaining.saturating_sub(1);
        if *remaining != 0 {
            return;
        }
        self.abandon_job(i);
        self.map.set_feature(x, y, Feature::None);
        let (kind, n, text) = if c == 0 {
            (ItemKind::Berries, 2, "Dalle brisée · 2 baies au sol")
        } else {
            (ItemKind::Stone, 15, "Bloc taillé · 15 pierres au sol")
        };
        self.spawn_item(kind, n, x, y);
        self.close_site(text, u32::from(c) + 1);
    }
    pub(super) fn cache_page(&self, b: &Stories, s: &Scene) -> Vec<String> {
        let (x, y) = s.site;
        let ticks = b.due.saturating_sub(self.tick);
        let mut blocked = String::new();
        let (who, selected, deadline) = if let Some(c) = s.choice {
            let progress = self
                .pawns
                .iter()
                .find_map(|p| {
                    if let Job::Salvage { remaining } = p.job {
                        Some(format!(
                            "{} pas · {} s de travail restant",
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
                format!("{progress} · limite {} s à ×1", ticks.div_ceil(60)),
            )
        } else {
            let who = match self.cache_worker(s.site) {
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
                    "{} s à ×1 pour décider. Silence ou refus · aucun prélèvement.",
                    ticks.div_ceil(60)
                ),
            )
        };
        vec![
            b.serial.to_string(),
            TITLE.into(),
            format!(
                "({x}, {y}) · {who} · {} vivres libres\n« Un sachet de baies dans la fissure ! Si on taille le bloc, on écrase les fruits. »\nUn rocher sacrifié. Urgence, minage concurrent ou retour à 6 vivres libres · rien obtenu.",
                self.free_food()
            ),
            LABEL[0].into(),
            LABEL[1].into(),
            ticks.to_string(),
            selected,
            x.to_string(),
            y.to_string(),
            "Marche + 2 s · pierre perdue · maximum 20 s".into(),
            "Marche + 10 s · fruits perdus · maximum 20 s".into(),
            blocked.clone(),
            blocked,
            "Voir la dalle".into(),
            deadline,
            "Laisser la dalle intacte".into(),
        ]
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Biome, Command};
    fn scene(biome: Biome) -> (Sim, Point) {
        let mut s = Sim::new_in_biome(1, 48, 48, biome);
        s.tick = super::super::FIRST;
        s.items.clear();
        let (x, y) = s.pawns[0].tile();
        let site = (x + 1, y);
        s.map.set_feature(x + 1, y, Feature::Rock);
        s.tail.stories = Some(Stories {
            serial: 1,
            due: s.tick + 4200,
            scene: Some(Scene {
                page: CACHE,
                site,
                witness: String::from("Témoin"),
                choice: None,
            }),
            ..Default::default()
        });
        (s, site)
    }
    #[test]
    fn one_block_one_outcome() {
        for biome in [Biome::Desert, Biome::TemperateForest] {
            for c in [0, 1] {
                let (mut s, (x, y)) = scene(biome);
                s.step(&[c, 1 - c, 2].map(|choice| Command::ChooseStory { serial: 1, choice }));
                assert_eq!(s.story()[6], LABEL[c as usize]);
                let mut copy = Sim::restore(&s.snapshot()).unwrap();
                for state in [&mut s, &mut copy] {
                    for _ in 0..700 {
                        if !state.cache_open() {
                            break;
                        }
                        state.step(&[]);
                    }
                    assert_eq!(state.map.feature(x, y), Feature::None);
                    assert_eq!(
                        state
                            .items
                            .iter()
                            .filter(|v| (v.x, v.y) == (x, y))
                            .map(|v| (v.kind, v.count))
                            .collect::<Vec<_>>(),
                        vec![if c == 0 {
                            (ItemKind::Berries, 2)
                        } else {
                            (ItemKind::Stone, 15)
                        }]
                    );
                }
                assert_eq!(s.snapshot(), copy.snapshot());
            }
        }
    }
    #[test]
    fn no_free_delivery() {
        for case in 0..7 {
            let (mut s, (x, y)) = scene(Biome::Desert);
            s.choose_story(1, 1);
            let i = s
                .pawns
                .iter()
                .position(|p| matches!(p.job, Job::Salvage { .. }))
                .unwrap();
            s.pawns[i].job = Job::Salvage { remaining: 1 };
            match case {
                0 => s.map.set_feature(x, y, Feature::None),
                1 => s.map.set_designation(x, y, Designation::Mine),
                2 => s.abandon_job(i),
                3 => s.map.set_fire(x, y, 1),
                4 => s.spawn_item(ItemKind::Meal, 6, x, y),
                5 => s.pawns[i].rest = 0,
                _ => s.tick += DELIVERY,
            };
            s.tick_stories();
            assert!(!s.cache_open());
            assert!(!s.items.iter().any(|v| v.kind == ItemKind::Stone));
            assert!(s.story_notes().join(" ").contains("rien obtenu"));
            assert!(!matches!(s.pawns[i].job, Job::Salvage { .. }));
        }
    }
    #[test]
    fn unreachable_even_at_decision() {
        let (mut s, (x, y)) = scene(Biome::Desert);
        for i in x - 1..=x + 1 {
            for j in y - 1..=y + 1 {
                s.map.set_feature(i, j, Feature::Rock);
            }
        }
        s.choose_story(1, 0);
        assert!(s.story()[6].is_empty());
        assert!(s.story()[2].contains("Pas de trajet"));
    }
    #[test]
    fn unavailable_or_declined() {
        let (mut s, (x, y)) = scene(Biome::Desert);
        s.spawn_item(ItemKind::Meal, 6, x, y);
        s.choose_story(1, 0);
        assert!(s.story()[6].is_empty());
        s.items[0].reserved_by = Some(42);
        assert!(s.story()[11].is_empty());
        s.map.set_designation(x, y, Designation::Mine);
        s.choose_story(1, 1);
        assert!(s.story()[6].is_empty());
        s.map.set_designation(x, y, Designation::None);
        for p in &mut s.pawns {
            p.job = Job::Move { manual: true };
        }
        s.choose_story(1, 1);
        assert!(s.story()[6].is_empty());
        let mut silent = s.clone();
        s.choose_story(1, 2);
        silent.tick += 4200;
        silent.tick_stories();
        for mut state in [s, silent] {
            state.choose_story(1, 0);
            assert!(!state.cache_open());
            assert_eq!(state.map.feature(x, y), Feature::Rock);
        }
    }
}
