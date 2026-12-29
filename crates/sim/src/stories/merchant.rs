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

#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub(crate) struct Contract {
    pub(super) serial: u32,
    due: u64,
    scene: Scene,
}
impl Contract {
    pub(crate) fn valid(&self, book: &Stories) -> bool {
        (DEBT..=FULL).contains(&self.scene.page)
            && self.scene.choice.is_none()
            && book
                .scene
                .as_ref()
                .is_none_or(|s| !valid(s.page) && book.serial != self.serial)
    }
}

impl Sim {
    // Conserver les octets et le hash du checkpoint v17 jusqu’au premier pas.
    pub(crate) fn migrate_contract(&mut self) {
        if let Some(b) = &mut self.tail.stories
            && b.scene
                .as_ref()
                .is_some_and(|s| (DEBT..=FULL).contains(&s.page))
        {
            let scene = b.scene.take().unwrap();
            if scene.page < RETURN {
                b.serial = b.serial.wrapping_add(1);
            }
            self.tail.contract = Some(Contract {
                serial: b.serial,
                due: b.due,
                scene,
            });
            b.due = self.tick + REST;
        }
    }

    /// Numéro et paiement effectif. Aucune règle ne consulte ce témoin.
    pub fn last_settlement(&self) -> Option<(u32, bool)> {
        self.settlement.0
    }

    pub fn contract_serial(&self) -> Option<u32> {
        self.tail.contract.as_ref().map(|c| c.serial)
    }

    /// Dette ou retour de Basile, vide sans colon vivant pour lui répondre. La
    /// dette, elle, court toujours.
    pub fn contract(&self) -> Vec<String> {
        if !self.has_reader() {
            return vec![];
        }
        if let Some(c) = &self.tail.contract {
            return self.merchant_page(c.serial, c.due, &c.scene);
        }
        if let Some(b) = &self.tail.stories
            && let Some(s) = &b.scene
            && (DEBT..=FULL).contains(&s.page)
        {
            let serial = b.serial.wrapping_add(u32::from(s.page < RETURN));
            return self.merchant_page(serial, b.due, s);
        }
        vec![]
    }

    pub(crate) fn record_harvest(&mut self) {
        if let Some(b) = &mut self.tail.contract
            && self.tick < b.due
            && (DEBT..DEBT + 2).contains(&b.scene.page)
        {
            b.scene.page += 1;
        }
    }

    /// Stock libre et délai total avant la fin du choix, retour compris.
    pub fn aid_status(&self) -> [u32; 2] {
        let left = self.tail.contract.as_ref().map_or(0, |c| {
            let end = c.due + if c.scene.page < RETURN { WINDOW } else { 0 };
            end.saturating_sub(self.tick) as u32
        });
        [self.vegetables_available(), left]
    }

    pub(crate) fn mutual_aid(&mut self, nonce: [u8; 8], action: u8, count: u8, serial: u32) {
        if action == 8 && count == 35 {
            if self.tail.receipt.is_some_and(|r| {
                r[..8] == nonce && (4..=6).contains(&r[8]) && r[9] == 0 && r[10] == 0
            }) {
                let status = self.recall_fire(serial, 35);
                self.tail.receipt.as_mut().unwrap()[10] = status;
            }
            return;
        }
        if self.tail.receipt.is_some_and(|r| r[..8] == nonce) {
            return;
        }
        let [free, left] = self.aid_status();
        let active = self
            .tail
            .contract
            .as_ref()
            .is_some_and(|c| c.serial == serial)
            && left > 0;
        let n = u32::from(count);
        let mut receipt = [0; 14];
        receipt[..8].copy_from_slice(&nonce);
        receipt[8] = action;
        // 0 = refus, sinon quantité. Le délai tient sur quatre octets.
        receipt[10..].copy_from_slice(&left.to_le_bytes());
        if action == 9 {
            let helper = u32::from_le_bytes(nonce[4..].try_into().unwrap());
            receipt[9] =
                self.replace_firefighter(serial, helper, count, (nonce[0].into(), nonce[1].into()));
        } else if action == 8 {
            receipt[9] = self.recall_fire(serial, 27);
        } else if (4..=7).contains(&action) {
            receipt[10..].fill(0);
            self.prairie(&mut receipt, count, serial);
        } else if action == 3 {
            if left > 0 {
                self.start_scout(serial, count, nonce);
            }
        } else if (1..=SHARE).contains(&n) {
            receipt[9] = match action {
                0 if active => SHARE.saturating_sub(free).min(n) as u8,
                1 if free >= n => {
                    let taken = self.take_stock_matching(Vegetables, n, (0, 0), true);
                    debug_assert_eq!(taken, n);
                    self.add_goodwill(2, 1);
                    count
                }
                2 => {
                    // Déchargement au dépôt, même après expiration.
                    let (x, y) = self
                        .map
                        .stockpile_tiles()
                        .first()
                        .copied()
                        .unwrap_or((self.map.width() / 2, self.map.height() / 2));
                    self.spawn_item(Vegetables, n, x, y);
                    if !active {
                        receipt[10..].fill(0);
                    }
                    count
                }
                _ => 0,
            };
        }
        self.tail.receipt = Some(receipt);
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

    pub(super) fn refuse_offer(&mut self, b: &mut Stories, result: &str) {
        let scene = b.scene.take().unwrap();
        b.due = self.tick + REST;
        self.settle(scene, result, 0);
    }

    fn settle(&mut self, scene: Scene, result: &str, gain: i32) {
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
                    // Le prochain numéro appartient au retour, même si plusieurs récits passent.
                    b.serial = b.serial.wrapping_add(1);
                    b.due = self.tick + REST;
                    self.merchant_event(
                        EventKind::StoryChosen,
                        format!(
                            "{} reçoit deux repas de Basile et promet six légumes dans deux jours.",
                            s.witness
                        ),
                    );
                    self.tail.contract = Some(Contract {
                        serial: b.serial,
                        due: self.tick + 2 * u64::from(self.ticks_per_day()),
                        scene: b.scene.take().unwrap(),
                    });
                }
            }
            (OFFER, 1) => self.refuse_offer(&mut b, "Offre de Basile refusée, sans dette"),
            _ => {}
        }
        self.tail.stories = Some(b);
    }

    pub(super) fn answer_contract(&mut self, choice: u8) {
        let c = self.tail.contract.take().unwrap();
        let s = &c.scene;
        if self.tick >= c.due {
            self.tail.contract = Some(c);
            return;
        }
        let serial = c.serial;
        match (s.page, choice) {
            (RETURN..=FULL, 0) if self.vegetables_available() >= SHARE => {
                let taken = self.take_stock_matching(Vegetables, SHARE, s.site, true);
                debug_assert_eq!(taken, SHARE);
                self.settle(c.scene, "Basile repart avec six légumes. Promesse tenue", 5);
            }
            (FULL, 1) => self.settle(
                c.scene,
                "Promesse rompue. Basile repart les mains vides",
                -6,
            ),
            (RETURN..=FULL, 1) => self.settle(
                c.scene,
                "Mauvaise récolte. Basile renonce à sa part après discussion",
                -2,
            ),
            _ => self.tail.contract = Some(c),
        }
        if self.tail.contract.is_none() {
            self.settlement.0 = Some((serial, choice == 0));
        }
    }

    pub(super) fn tick_contract(&mut self) {
        let Some(b) = &mut self.tail.contract else {
            return;
        };
        if self.tick < b.due {
            return;
        }
        let s = &mut b.scene;
        if s.page < RETURN {
            s.page += RETURN - DEBT;
            b.due += WINDOW;
            let harvest = yield_text(s.page);
            self.merchant_event(
                EventKind::StoryOpened,
                format!("Basile revient chercher ses six légumes. {harvest}"),
            );
        }
        // Une avance rapide peut traverser les deux échéances.
        if self
            .tail
            .contract
            .as_ref()
            .is_some_and(|c| self.tick >= c.due)
        {
            let c = self.tail.contract.take().unwrap();
            self.settlement.0 = Some((c.serial, false));
            self.settle(
                c.scene,
                "Sans réponse, Basile considère la promesse rompue",
                -6,
            );
        }
    }

    pub(super) fn merchant_page(&self, serial: u32, due: u64, s: &Scene) -> Vec<String> {
        let ticks = due.saturating_sub(self.tick);
        let seconds = ticks.div_ceil(60);
        let stock = self.vegetables_available();
        let mut p = vec![
            serial.to_string(),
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
            let name = self.page_voice(&s.witness);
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
                "Avec {}, nous avons promis six légumes à Basile contre deux repas reçus. {}\nStock hors réservations · {stock} légumes.",
                s.witness,
                yield_text(s.page)
            );
            if s.page < RETURN {
                p[6] = "Prévoir six légumes libres en stock. Remise possible sous douze légumes récoltés.".into();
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

    #[test]
    fn legacy_checkpoint_keeps_the_advance_and_deadline() {
        let bytes = include_bytes!("../../tests/fixtures/debt-v17.bin");
        let mut s = Sim::restore(bytes).unwrap();
        assert_eq!(s.snapshot(), bytes);
        let c = s.contract();
        assert_eq!(c[5], "28799");
        assert!(s.story().is_empty());
        s.step(&[]);
        assert_eq!(s.contract()[0], c[0]);
        assert_eq!(s.contract()[2], c[2]);
        assert_eq!(s.contract()[5], "28798");
        assert_eq!(resume(&s).contract(), s.contract());
        let mut old = s.tail.contract.take().unwrap();
        old.scene.page = RETURN + 1;
        let b = s.tail.stories.as_mut().unwrap();
        b.scene = Some(old.scene);
        b.due = s.tick + 180;
        let mut s = resume(&s);
        let rep = s.goodwill()[2];
        s.step(&[Command::ChooseStory {
            serial: old.serial,
            choice: 1,
        }]);
        assert_eq!(s.goodwill()[2], rep - 2);
        assert!(s.contract().is_empty());
    }

    #[test]
    fn concurrent_pages_keep_their_own_orders() {
        let mut s = offer();
        s.choose_story(1, 0);
        s.tick = s.tail.contract.as_ref().unwrap().due - 10;
        s.tail.stories.as_mut().unwrap().recent.clear();
        s.tick_stories();
        assert_ne!(s.story()[1], TITLE);
        let story = s.story();
        s.choose_story(2, 1);
        assert_eq!(s.story(), story);
        deadline(&mut s);
        let rep = s.goodwill()[2];
        let settle = Command::ChooseStory {
            serial: 2,
            choice: 1,
        };
        let answer = Command::ChooseStory {
            serial: 3,
            choice: 0,
        };
        let mut a = resume(&s);
        a.step(&[settle.clone(), answer.clone(), settle.clone()]);
        assert_eq!(a.goodwill()[2], rep - 2);
        assert!(!a.story()[6].is_empty());
        assert!(a.contract().is_empty());
        s.tick = s.tail.contract.as_ref().unwrap().due;
        s.step(&[settle, answer]);
        assert_eq!(s.goodwill()[2], rep - 6);
        assert!(s.contract().is_empty());
    }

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
        s.tick = s
            .tail
            .contract
            .as_ref()
            .map_or_else(|| s.tail.stories.as_ref().unwrap().due, |c| c.due);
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
    fn aid_is_atomic_and_does_not_pay() {
        let mut a = offer();
        a.choose_story(1, 0);
        a.map.set_zone(3, 3, Zone::Stockpile);
        a.mutual_aid([1; 8], 0, 6, 2);
        assert_eq!(a.tail.receipt.unwrap()[9], 6);
        let mut b = offer();
        b.map.set_zone(3, 3, Zone::Stockpile);
        b.spawn_item(Vegetables, 12, 3, 3);
        b.items.last_mut().unwrap().reserved_by = Some(1);
        b.map.set_zone(4, 4, Zone::Stockpile);
        b.spawn_item(Vegetables, 4, 4, 4);
        b.mutual_aid([2; 8], 1, 5, 2);
        assert_eq!(b.tail.receipt.unwrap()[9], 0);
        b.mutual_aid([3; 8], 1, 4, 2);
        let mut b = resume(&b);
        b.mutual_aid([3; 8], 1, 4, 2);
        assert_eq!(b.stored_totals()[Vegetables as usize], 12);
        a.mutual_aid([4; 8], 2, 4, 2);
        let mut a = resume(&a);
        a.mutual_aid([4; 8], 2, 4, 2);
        assert_eq!(a.vegetables_available(), 4);
        deadline(&mut a);
        assert!(!a.contract().is_empty());
        deadline(&mut a);
        a.mutual_aid([5; 8], 2, 2, 2);
        assert_eq!(a.vegetables_available(), 6);
        assert_eq!(&a.tail.receipt.unwrap()[10..], &[0; 4]);
    }

    #[test]
    fn basile_waits_for_the_living() {
        let mut s = offer();
        let witness = s.tail.stories.as_ref().unwrap().scene.as_ref().unwrap();
        let witness = witness.witness.clone();
        assert!(s.story()[2].starts_with(&format!("{witness} — «")));
        let fall = |s: &mut Sim, all: bool| {
            for p in &mut s.pawns {
                if p.is_colonist() && (all || p.name == witness) {
                    p.hp = 0;
                }
            }
            s.remove_dead();
        };
        fall(&mut s, false);
        assert!(s.story()[2].contains(&format!("reprend la page de {witness} — «")));
        s.choose_story(1, 0);
        assert!(s.contract()[2].contains(&format!("Avec {witness}")));
        fall(&mut s, true);
        deadline(&mut s);
        let mut s = resume(&s);
        assert!(s.contract().is_empty());
        assert_eq!(s.contract_serial(), Some(2));
        deadline(&mut s);
        assert_eq!(s.contract_serial(), None);
        assert!(s.story_notes().join(" ").contains("promesse rompue"));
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
            assert!(s.contract().is_empty());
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
        assert_eq!(s.contract()[5], (2 * s.ticks_per_day()).to_string());
        s.record_harvest();
        let mut s = resume(&s);
        s.record_harvest();
        deadline(&mut s);
        let mut s = resume(&s);
        assert!(s.contract()[4].starts_with("Rompre"));
        s.map.set_zone(3, 3, Zone::Stockpile);
        s.spawn_item(Vegetables, 12, 3, 3);
        s.items.last_mut().unwrap().reserved_by = Some(1);
        s.map.set_zone(4, 4, Zone::Stockpile);
        s.spawn_item(Vegetables, 5, 4, 4);
        s.choose_story(2, 0);
        assert!(!s.contract()[11].is_empty());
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
        assert_eq!(s.last_settlement(), Some((2, true)));
        assert_eq!(resume(&s).last_settlement(), None);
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
            assert!(s.contract()[4].starts_with("Négocier"));
            let rep = s.goodwill()[2];
            s.choose_story(2, 1);
            assert_eq!(s.goodwill()[2], rep - 2);
            assert!(s.contract().is_empty());
        }
        let mut s = offer();
        s.choose_story(1, 0);
        s.fast_forward(3 * s.ticks_per_day());
        s.tick_stories();
        assert!(s.contract().is_empty());
        assert!(s.story_notes().join(" ").contains("promesse rompue"));
    }
}
