//! Les sept pages du contrat conservent le format de Scene. Une case rend
//! six légumes. Au-delà de deux cases, la décision ne change plus.
use super::{EventKind, REST, Scene, Sim, Stories, WINDOW};
use crate::{
    ItemKind::{Meal, Vegetables},
    Zone,
};

pub(super) const TITLE: &str = "La part du marchand";
pub(super) const OFFER: u8 = 21;
const DEBT: u8 = 22; // + 0, 1 ou 2 cases récoltées
const RETURN: u8 = 25; // même décalage, figé au retour
const FULL: u8 = RETURN + 2;
const SHARE: u32 = 6;

pub(super) fn valid(page: u8) -> bool {
    (OFFER..=FULL).contains(&page)
}

impl Sim {
    pub(crate) fn record_harvest(&mut self) {
        if let Some(b) = &mut self.tail.stories
            && self.tick < b.due
            && let Some(s) = &mut b.scene
            && (DEBT..DEBT + 2).contains(&s.page)
        {
            s.page += 1;
        }
    }

    fn vegetables_available(&self) -> u32 {
        self.items
            .iter()
            .filter(|s| {
                s.kind == Vegetables
                    && s.reserved_by.is_none()
                    && self.map.zone(s.x, s.y) == Zone::Stockpile
            })
            .map(|s| s.count)
            .sum()
    }

    fn merchant_event(&mut self, kind: EventKind, line: String) {
        self.tail.history.note(self.next_event_seq, line);
        self.push_event(kind, u32::from(OFFER));
    }

    fn close_contract(&mut self, b: &mut Stories, result: &str, gain: i32) {
        let scene = b.scene.take().unwrap();
        b.due = self.tick + REST;
        let before = self.goodwill()[2];
        if gain != 0 {
            self.add_goodwill(2, gain);
        }
        let delta = self.goodwill()[2] - before;
        self.merchant_event(
            EventKind::StorySettled,
            format!("{} · {result} · Guilde {delta:+}", scene.witness),
        );
    }

    pub(super) fn answer_merchant(&mut self, choice: u8) {
        let mut b = self.tail.stories.take().unwrap();
        let s = b.scene.as_mut().unwrap();
        match (s.page, choice) {
            (OFFER, 0) => {
                if let Some((x, y)) = self.map.nearest_passable(s.site.0, s.site.1) {
                    self.spawn_item(Meal, 2, x, y);
                    s.site = (x, y);
                    s.page = DEBT;
                    b.due = self.tick + 2 * u64::from(self.ticks_per_day());
                    self.merchant_event(
                        EventKind::StoryChosen,
                        format!(
                            "{} reçoit deux repas de Basile et promet six légumes dans deux jours.",
                            s.witness
                        ),
                    );
                }
            }
            (OFFER, 1) => self.close_contract(&mut b, "Offre de Basile refusée, sans dette", 0),
            (RETURN..=FULL, 0) if self.vegetables_available() >= SHARE => {
                let taken = self.take_stock_matching(Vegetables, SHARE, s.site, true);
                debug_assert_eq!(taken, SHARE);
                self.close_contract(&mut b, "Basile repart avec six légumes. Promesse tenue", 5);
            }
            (FULL, 1) => {
                self.close_contract(&mut b, "Promesse rompue. Basile repart les mains vides", -6)
            }
            (RETURN..=FULL, 1) => self.close_contract(
                &mut b,
                "Mauvaise récolte. Basile renonce à sa part après discussion",
                -2,
            ),
            _ => {}
        }
        self.tail.stories = Some(b);
    }

    pub(super) fn merchant_deadline(&mut self, b: &mut Stories) {
        let s = b.scene.as_mut().unwrap();
        if s.page == OFFER {
            self.close_contract(b, "Basile a passé son chemin, sans engagement", 0);
            return;
        }
        if s.page < RETURN {
            s.page += RETURN - DEBT;
            b.serial = b.serial.wrapping_add(1);
            b.due += WINDOW;
            self.merchant_event(
                EventKind::StoryOpened,
                format!(
                    "Basile revient chercher ses six légumes. {}",
                    yield_text(s.page)
                ),
            );
        }
        // Une avance rapide peut traverser les deux échéances.
        if self.tick >= b.due {
            self.close_contract(b, "Sans réponse, Basile considère la promesse rompue", -6);
        }
    }

    pub(super) fn merchant_page(&self, b: &Stories, s: &Scene) -> Vec<String> {
        let ticks = b.due.saturating_sub(self.tick);
        let seconds = ticks.div_ceil(60);
        let stock = self.vegetables_available();
        let name = &s.witness;
        let mut p = vec![
            b.serial.to_string(),
            TITLE.into(),
            String::new(),
            String::new(),
            String::new(),
            ticks.to_string(),
            String::new(),
            s.site.0.to_string(),
            s.site.1.to_string(),
            String::new(),
            String::new(),
            String::new(),
            String::new(),
            "Voir le lieu de l’accord".into(),
            String::new(),
        ];
        if s.page == OFFER {
            p[2] = format!(
                "{name} — « Basile nous laisse deux repas aujourd’hui. Il demande six légumes sur la prochaine récolte et repassera dans deux jours. Si on récolte moins de douze légumes, il veut bien en discuter. »"
            );
            p[3] = "Accepter l’avance".into();
            p[4] = "Refuser".into();
            p[9] = format!("+2 repas maintenant · {stock} légumes libres en stock");
            p[10] = "Aucune dette, aucun frais".into();
            p[14] = format!("Sans réponse dans {seconds} s à ×1, Basile repart sans engagement.");
        } else {
            p[2] = format!(
                "Avec {name}, nous avons promis six légumes à Basile contre deux repas reçus. {}\nStock hors réservations · {stock} légumes.",
                yield_text(s.page)
            );
            if s.page < RETURN {
                p[6] = "Mettre de côté six légumes en zone de stockage".into();
                p[14] = format!(
                    "Retour de Basile dans {} h de jeu ({} min {} s à ×1).",
                    (ticks * 24).div_ceil(u64::from(self.ticks_per_day())),
                    seconds / 60,
                    seconds % 60
                );
            } else {
                p[2] = format!("Basile est de retour. {}", p[2]);
                p[3] = "Honorer la promesse".into();
                if stock < SHARE {
                    p[9] = format!("Il manque {} légumes libres en stock.", SHARE - stock);
                    p[11] = "bloqué".into();
                } else {
                    p[9] = format!("Stock {stock} → {} · Guilde +5", stock - SHARE);
                }
                if s.page == FULL {
                    p[4] = "Rompre la promesse".into();
                    p[10] = "Garder les légumes · Guilde −6".into();
                } else {
                    p[4] = "Négocier une remise de dette".into();
                    p[10] = "Basile renonce aux six légumes · Guilde −2".into();
                }
                p[14] = format!("Sans réponse dans {seconds} s à ×1, promesse rompue · Guilde −6.");
            }
        }
        p
    }
}

fn yield_text(page: u8) -> &'static str {
    match page {
        DEBT | RETURN => "Aucune récolte depuis l’accord.",
        23 | 26 => "Six légumes récoltés depuis l’accord.",
        _ => "Au moins douze légumes récoltés depuis l’accord.",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Biome, Command};

    fn offer() -> Sim {
        let mut s = Sim::new_scaled(2, 32, 32, Biome::TemperateForest, 30);
        s.tick = 33000;
        s.map.set_zone(2, 2, Zone::Growing);
        s.tick_stories();
        assert_eq!(s.story()[1], TITLE);
        s
    }
    fn resume(s: &Sim) -> Sim {
        let r = Sim::restore(&s.snapshot()).unwrap();
        assert_eq!(r.state_hash(), s.state_hash());
        assert_eq!(r.story(), s.story());
        r
    }
    fn deadline(s: &mut Sim) {
        s.tick = s.tail.stories.as_ref().unwrap().due;
        s.tick_stories();
    }
    fn meals(s: &Sim) -> u32 {
        s.items
            .iter()
            .filter(|i| i.kind == Meal)
            .map(|i| i.count)
            .sum()
    }

    #[test]
    fn silence_and_refusal_are_free() {
        for refuse in [false, true] {
            let mut s = offer();
            let before = (meals(&s), s.goodwill()[2], s.next_trader_at);
            if refuse {
                s.choose_story(1, 1)
            } else {
                deadline(&mut s)
            }
            s.choose_story(1, 0);
            assert!(s.story().is_empty());
            assert_eq!(before, (meals(&s), s.goodwill()[2], s.next_trader_at));
        }
    }

    #[test]
    fn one_advance_and_one_payment_only_from_free_stacks() {
        let mut s = resume(&offer());
        let n = meals(&s);
        let visit = s.next_trader_at;
        s.choose_story(1, 0);
        s.choose_story(1, 0);
        s.choose_story(1, 1);
        assert_eq!(meals(&s), n + 2);
        assert_eq!(s.story()[5], (2 * s.ticks_per_day()).to_string());
        s.record_harvest();
        let mut s = resume(&s);
        s.record_harvest();
        deadline(&mut s);
        let mut s = resume(&s);
        assert!(s.story()[4].starts_with("Rompre"));
        s.map.set_zone(3, 3, Zone::Stockpile);
        s.spawn_item(Vegetables, 12, 3, 3);
        s.items.last_mut().unwrap().reserved_by = Some(1);
        s.map.set_zone(4, 4, Zone::Stockpile);
        s.spawn_item(Vegetables, 5, 4, 4);
        s.choose_story(2, 0);
        assert!(!s.story()[11].is_empty());
        assert_eq!(s.vegetables_available(), 5);
        s.spawn_item(Vegetables, 2, 4, 4);
        s.choose_story(1, 1);
        let rep = s.goodwill()[2];
        let pay = Command::ChooseStory {
            serial: 2,
            choice: 0,
        };
        s.step(&[
            pay.clone(),
            pay,
            Command::ChooseStory {
                serial: 2,
                choice: 1,
            },
        ]);
        assert_eq!(s.goodwill()[2], rep + 5);
        assert_eq!(s.stored_totals()[Vegetables as usize], 13);
        assert_eq!(s.next_trader_at, visit);
        assert!(
            resume(&s)
                .story_notes()
                .join(" ")
                .contains("Promesse tenue")
        );
    }

    #[test]
    fn failed_crop_can_be_negotiated_but_silence_expires() {
        for harvest in 0..=1 {
            let mut s = offer();
            s.choose_story(1, 0);
            for _ in 0..harvest {
                s.record_harvest();
            }
            deadline(&mut s);
            s.record_harvest();
            assert!(s.story()[4].starts_with("Négocier"));
            let rep = s.goodwill()[2];
            s.choose_story(2, 1);
            assert_eq!(s.goodwill()[2], rep - 2);
            assert!(s.story().is_empty());
        }
        let mut s = offer();
        s.choose_story(1, 0);
        s.fast_forward(3 * s.ticks_per_day());
        s.tick_stories();
        assert!(s.story().is_empty());
        assert!(s.story_notes().join(" ").contains("promesse rompue"));
    }
}
