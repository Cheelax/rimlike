//! Une seule dispute du camp fait l'objet d'une page. Les autres gardent
//! leurs règles habituelles. Aucun tirage supplémentaire.
use super::{EventKind, Sim, Stories};
use crate::{
    social::{CHAT_COOLDOWN, OPINION_MAX, QUARREL_OPINION},
    traits::Trait,
};
use serde::{Deserialize, Serialize};

pub(super) const PAGE: u32 = 20;
pub(super) const TITLE: &str = "Les mots de trop";
const WINDOW: u64 = 1800;
const LETTER: u32 = 600;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
enum Stage {
    Open(u64),
    Writing(u32),
    Silent(u64),
    Written,
    Reunited,
    Closed,
    Waiting(u64),
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Bond {
    ids: [u32; 2],
    names: [String; 2],
    stage: Stage,
    note: String,
}

impl Bond {
    pub(crate) fn valid(&self, book: &Stories) -> bool {
        self.ids[0] != self.ids[1]
            && match self.stage {
                Stage::Open(until) => book.scene.is_none() && until <= book.due,
                Stage::Writing(n) => (1..=LETTER).contains(&n),
                _ => true,
            }
    }
    fn pair(&self, a: u32, b: u32) -> bool {
        self.ids == [a, b] || self.ids == [b, a]
    }
}

fn duration(ticks: u64) -> String {
    let seconds = ticks.div_ceil(60);
    match (seconds / 60, seconds % 60) {
        (0, s) => format!("{s} s"),
        (m, 0) => format!("{m} min"),
        (m, s) => format!("{m} min {s} s"),
    }
}
impl Sim {
    fn unsafe_for_letter(&self) -> bool {
        self.map.fire_count() > 0
            || self.raid_status()[1] != 0
            || self.pawns.iter().any(|p| {
                p.is_colonist() && (!p.is_alive() || p.is_downed() || p.sick || p.is_starving())
            })
    }

    /// Disputes sans rixe écartées, hors snapshot. Dans l’ordre : prologue,
    /// page sociale réservée, récit prioritaire, attente annulée, crise en
    /// cours, crise récente. Une dispute ne compte que dans une catégorie.
    pub fn bond_counts(&self) -> [u64; 6] {
        self.bond_counts.map(crate::WorkCounter::get)
    }

    pub(crate) fn offer_bond(&mut self, i: usize, k: usize) {
        let blocked = if self.tick < 33000 {
            Some(0)
        } else if self.tail.bond.is_some() {
            Some(1)
        } else if self.tail.stories.as_ref().is_none_or(|b| {
            b.sequel.is_some() || (b.scene.is_some() && b.due >= self.tick + super::REST)
        }) {
            Some(2)
        } else if self.unsafe_for_letter() || self.traveler().first().is_some_and(|p| *p < 4) {
            Some(4)
        } else if self.recent_crisis() {
            Some(5)
        } else {
            None
        };
        if let Some(index) = blocked {
            self.bond_counts[index].add(1);
            return;
        }
        let mut pair = [&self.pawns[i], &self.pawns[k]];
        pair.sort_by_key(|p| {
            (
                !p.has_trait(Trait::Sociable),
                p.has_trait(Trait::Brawler),
                p.id,
            )
        });
        let names = pair.map(|p| {
            if self
                .pawns
                .iter()
                .any(|q| q.id != p.id && q.is_colonist() && q.name == p.name)
            {
                format!("{} nº {}", p.name, p.id)
            } else {
                p.name.clone()
            }
        });
        let note = format!("{} et {} viennent de se disputer.", names[0], names[1]);
        self.tail.bond = Some(Bond {
            ids: pair.map(|p| p.id),
            names,
            stage: Stage::Waiting(self.tick + super::REST),
            note,
        });
        self.try_publish_bond();
    }

    /// Une page en cours reste prioritaire. Ne jamais retarder une suite
    /// promise, ni rattraper une dispute après la reprise du dialogue.
    fn try_publish_bond(&mut self) {
        let Some(b) = &self.tail.stories else { return };
        if b.scene.is_some() {
            return;
        }
        if b.sequel.is_some() {
            self.discard_waiting();
            return;
        }
        let end = self.tick + WINDOW.min(u64::from(self.scaled(CHAT_COOLDOWN / 2)));
        self.tail.bond.as_mut().unwrap().stage = Stage::Open(end);
        let b = self.tail.stories.as_mut().unwrap();
        b.due = b.due.max(end);
        b.serial = b.serial.wrapping_add(1);
        self.log_bond(EventKind::StoryOpened);
    }

    fn log_bond(&mut self, kind: EventKind) {
        self.tail.history.note(
            self.next_event_seq,
            self.tail.bond.as_ref().unwrap().note.clone(),
        );
        self.push_event(kind, PAGE);
    }

    fn silence(&self) -> u64 {
        u64::from(self.scaled(CHAT_COOLDOWN * 2))
    }

    pub(super) fn answer_bond(&mut self, c: u8) {
        let delay = self.silence();
        if self.unsafe_for_letter() {
            return;
        }
        let Some(b) = &mut self.tail.bond else { return };
        if !matches!(b.stage, Stage::Open(end) if self.tick < end) {
            return;
        }
        let [a, z] = &b.names;
        if c == 0 {
            b.stage = Stage::Writing(LETTER);
            b.note = format!("Après la dispute, {a} prépare un mot pour {z}.");
        } else {
            b.stage = Stage::Silent(self.tick + delay);
            b.note = format!(
                "Le travail passe avant les excuses. Après leur dispute, {a} et {z} s’évitent."
            );
        }
        self.log_bond(EventKind::StoryChosen);
    }

    fn discard_waiting(&mut self) {
        self.tail.bond = None;
        self.bond_counts[3].add(1);
    }

    pub(super) fn tick_bond(&mut self) {
        let Some(b) = &self.tail.bond else { return };
        if let Stage::Waiting(end) = b.stage {
            if self.tick > end || self.unsafe_for_letter() || self.recent_crisis() {
                self.discard_waiting();
            } else {
                self.try_publish_bond();
            }
            return;
        }
        if let Stage::Open(end) = b.stage {
            if self.tick >= end || self.unsafe_for_letter() {
                let b = self.tail.bond.as_mut().unwrap();
                b.stage = Stage::Closed;
                b.note = format!(
                    "{} et {} ont laissé passer la dispute.",
                    b.names[0], b.names[1]
                );
                self.log_bond(EventKind::StorySettled);
            }
        }
    }

    /// Le billet emprunte les créneaux libres sans rendre les secours
    /// indisponibles. L’activité affichée suit le travail qui prime ce tick.
    pub fn displayed_job(&self, pawn: &crate::Pawn) -> i32 {
        if matches!(pawn.job, crate::Job::Idle)
            && self
                .tail
                .bond
                .as_ref()
                .is_some_and(|b| matches!(b.stage, Stage::Writing(_)) && b.ids[0] == pawn.id)
            && !self.unsafe_for_letter()
        {
            33
        } else {
            pawn.job.code()
        }
    }

    pub(crate) fn write_apology(&mut self, i: usize) -> bool {
        let Some(b) = &self.tail.bond else {
            return false;
        };
        let Stage::Writing(n) = b.stage else {
            return false;
        };
        if b.ids[0] != self.pawns[i].id || self.unsafe_for_letter() {
            return false;
        }
        let b = self.tail.bond.as_mut().unwrap();
        if n > 1 {
            b.stage = Stage::Writing(n - 1);
            return true;
        }
        b.stage = Stage::Written;
        let [a, z] = &b.names;
        let mut gains = [0; 2];
        for (index, id) in b.ids.into_iter().enumerate() {
            let other = b.ids[1 - index];
            if let Some(p) = self.pawns.iter_mut().find(|p| p.id == id) {
                if let Some(o) = p.opinions.iter_mut().find(|o| o.id == other) {
                    let before = o.value;
                    o.value = (before - QUARREL_OPINION).min(OPINION_MAX);
                    gains[index] = o.value - before;
                }
            }
        }
        b.note = format!(
            "{a} a glissé un billet à {z}. Avis mutuels · {a} +{}, {z} +{}.",
            gains[0], gains[1]
        );
        self.log_bond(EventKind::StorySettled);
        true
    }

    pub(crate) fn chat_blocked(&self, a: u32, z: u32) -> bool {
        self.tail.bond.as_ref().is_some_and(|b| match b.stage {
            Stage::Writing(_) => b.ids[0] == a || b.ids[0] == z,
            Stage::Silent(end) => self.tick < end && b.pair(a, z),
            _ => false,
        })
    }

    // Un duo déjà en train de se parler ne peut plus promettre de s’éviter.
    // Ne jamais bloquer un bavardage naturel en attendant la réponse.
    pub(crate) fn resume_dialogue(&mut self, a: u32, z: u32) {
        let Some(b) = &self.tail.bond else { return };
        if !b.pair(a, z) {
            return;
        }
        match b.stage {
            Stage::Waiting(_) => self.discard_waiting(),
            Stage::Open(_) => {
                let b = self.tail.bond.as_mut().unwrap();
                b.stage = Stage::Closed;
                b.note = format!(
                    "{} et {} ont repris la conversation sans attendre.",
                    b.names[0], b.names[1]
                );
                self.log_bond(EventKind::StorySettled);
            }
            _ => {}
        }
    }

    pub(crate) fn make_peace(&mut self, a: u32, z: u32) -> bool {
        let Some(b) = &mut self.tail.bond else {
            return false;
        };
        if !b.pair(a, z) {
            return false;
        }
        if !matches!(b.stage, Stage::Silent(end) if self.tick >= end) {
            return false;
        }
        b.stage = Stage::Reunited;
        b.note = format!(
            "Après le silence, {} et {} se reparlent. La conversation se termine en paix (jusqu’à +4 chacun).",
            b.names[0], b.names[1]
        );
        self.log_bond(EventKind::StorySettled);
        true
    }

    pub(super) fn bond_left(&mut self, id: u32, died: bool) {
        let Some(b) = &mut self.tail.bond else { return };
        if b.ids.contains(&id) && matches!(b.stage, Stage::Waiting(_)) {
            self.discard_waiting();
            return;
        }
        if !b.ids.contains(&id)
            || !matches!(
                b.stage,
                Stage::Open(_) | Stage::Writing(_) | Stage::Silent(_)
            )
        {
            return;
        }
        b.stage = Stage::Closed;
        let name = &b.names[usize::from(b.ids[1] == id)];
        let reason = if died {
            "a perdu la vie"
        } else {
            "a quitté le camp en caravane"
        };
        b.note = format!(
            "{} et {} se sont disputés. Depuis, {name} {reason}.",
            b.names[0], b.names[1]
        );
        self.log_bond(EventKind::StorySettled);
    }

    pub(super) fn bond_notes(&self, out: &mut Vec<String>) {
        let Some(b) = &self.tail.bond else { return };
        if matches!(b.stage, Stage::Waiting(_)) {
            return;
        }
        for id in b.ids {
            if self.pawns.iter().any(|p| p.id == id && p.is_alive()) {
                let detail = match b.stage {
                    Stage::Writing(n) => format!(" Encore {} s d’écriture à ×1.", n.div_ceil(60)),
                    Stage::Silent(end) if self.tick >= end => {
                        " Au prochain bavardage, ils feront la paix.".into()
                    }
                    Stage::Silent(end) => {
                        format!(" Encore {} de silence à ×1.", duration(end - self.tick))
                    }
                    _ => String::new(),
                };
                out.extend([format!("p{id}"), format!("{}{detail}", b.note)]);
            }
        }
    }

    pub(super) fn bond_page(&self, serial: u32) -> Vec<String> {
        let Some(b) = &self.tail.bond else {
            return vec![];
        };
        let Stage::Open(end) = b.stage else {
            return vec![];
        };
        let [a, z] = &b.names;
        let Some(p) = self.pawns.iter().find(|p| p.id == b.ids[0]) else {
            return vec![];
        };
        let (x, y) = p.tile();
        vec![
            serial.to_string(),
            TITLE.into(),
            format!(
                "{}\n{a} — « J’ai parlé trop vite. Si je laissais un mot à {z} ? »",
                b.note
            ),
            format!("Laisser {a} écrire"),
            "Garder le rythme".into(),
            end.saturating_sub(self.tick).to_string(),
            String::new(),
            x.to_string(),
            y.to_string(),
            format!(
                "{} à ×1 sur les prochains travaux, hors urgences. Jusqu’à +{} d’avis chacun à la fin.",
                duration(LETTER.into()),
                -QUARREL_OPINION
            ),
            format!(
                "Aucun travail retardé. Le duo s’évite {} à ×1, puis fera la paix au prochain bavardage (jusqu’à +{} chacun).",
                duration(self.silence()),
                crate::social::CHAT_OPINION
            ),
            String::new(),
            String::new(),
            format!("Retrouver {a}"),
        ]
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Biome, Command};
    fn start() -> Sim {
        let mut s = Sim::new_scaled(7, 64, 64, Biome::TemperateForest, 30);
        for _ in 0..47204 {
            s.step(&[]);
        }
        assert_eq!(s.story()[1], TITLE);
        assert!(
            s.events()
                .iter()
                .any(|e| e.kind == EventKind::Quarrel && e.tick + 1 == s.tick)
        );
        s
    }
    fn answer(choice: u8) -> Command {
        Command::ChooseStory { serial: 3, choice }
    }

    #[test]
    fn waiting_yields_to_the_current_page_and_never_resurfaces_after_a_crisis() {
        // Graine 1, forêt, K=1, sept jours avec le joueur de campagne.
        let bytes = include_bytes!("../../tests/fixtures/before-quarrel.bin");
        let mut s = Sim::restore(bytes).unwrap();
        assert_eq!(s.snapshot(), bytes);
        let original = s.story();
        assert_eq!(original[1], "Les dents du peigne");
        for _ in 0..120 {
            s.step(&[]);
        }
        assert!(
            s.events()
                .iter()
                .any(|e| e.kind == EventKind::Quarrel && e.tick == 100891)
        );
        assert!(matches!(
            s.tail.bond.as_ref().unwrap().stage,
            Stage::Waiting(_)
        ));
        assert_eq!(s.story()[0], original[0]);
        let mut restored = Sim::restore(&s.snapshot()).unwrap();
        let [a, z] = s.tail.bond.as_ref().unwrap().ids;
        s.resume_dialogue(a, z);
        assert!(s.tail.bond.is_none());
        let mut attacked = Sim::restore(&restored.snapshot()).unwrap();
        attacked.spawn_pawn(1, 1, crate::Faction::Raider);
        attacked.tick_bond();
        assert!(attacked.tail.bond.is_none());
        for _ in 0..1141 {
            restored.step(&[]);
        }
        assert_eq!(restored.story()[1], TITLE);
        let stale = original[0].parse().unwrap();
        restored.step(&[Command::ChooseStory {
            serial: stale,
            choice: 0,
        }]);
        assert_eq!(restored.story()[1], TITLE);
    }

    #[test]
    fn only_the_letter_delays_ordinary_work() {
        let mut s = Sim::new_scaled(6, 64, 64, Biome::TemperateForest, 30);
        for _ in 0..67193 {
            s.step(&[]);
        }
        let mut busy = Sim::restore(&s.snapshot()).unwrap();
        let a = s.tail.bond.as_ref().unwrap().ids[0];
        let chop = Command::Designate {
            kind: crate::Designation::Chop,
            x0: 0,
            y0: 0,
            x1: 63,
            y1: 63,
        };
        s.step(&[chop.clone(), answer(0)]);
        busy.step(&[chop, answer(1)]);
        assert_eq!(
            s.displayed_job(s.pawns.iter().find(|p| p.id == a).unwrap()),
            33
        );
        assert!(matches!(
            busy.pawn_mut(a).unwrap().job,
            crate::pawn::Job::Work { .. }
        ));
        for _ in 0..LETTER {
            s.step(&[]);
        }
        assert!(matches!(
            s.pawn_mut(a).unwrap().job,
            crate::pawn::Job::Work { .. }
        ));
    }

    #[test]
    fn one_letter_survives_reload_and_costs_ten_seconds() {
        let mut s = start();
        let [a, z] = s.tail.bond.as_ref().unwrap().ids;
        let before = s.pawn_mut(a).unwrap().opinion_of(z);
        let mut twin = Sim::restore(&s.snapshot()).unwrap();
        twin.step(&[answer(0)]);
        s.step(&[answer(2), answer(0), answer(1)]);
        assert_eq!(s.snapshot(), twin.snapshot());
        for _ in 1..LETTER - 1 {
            s.step(&[]);
        }
        assert_eq!(s.pawn_mut(a).unwrap().opinion_of(z), before);
        let mut restored = Sim::restore(&s.snapshot()).unwrap();
        restored.step(&[answer(0)]);
        s.step(&[]);
        assert_eq!(s.snapshot(), restored.snapshot());
        assert_eq!(
            s.pawn_mut(a).unwrap().opinion_of(z),
            before - QUARREL_OPINION
        );
        assert_eq!(
            s.story_notes()
                .iter()
                .filter(|t| t.contains("billet"))
                .count(),
            3
        );
    }

    #[test]
    fn gathering_respects_silence_then_allows_peace() {
        let mut s = start();
        let at = (0..64)
            .flat_map(|x| (0..64).map(move |y| (x, y)))
            .filter(|&(x, y)| s.can_gather(x, y))
            .min_by_key(|&p| crate::map::chebyshev((32, 32), p))
            .unwrap();
        s.step(&[answer(1), Command::SetGathering(Some(at))]);
        let [a, z] = s.tail.bond.as_ref().unwrap().ids;
        assert!(s.chat_blocked(a, z));
        for _ in 0..80000 {
            s.step(&[]);
            if matches!(s.tail.bond.as_ref().unwrap().stage, Stage::Reunited) {
                break;
            }
        }
        assert!(s.gathering().contains(&a) && s.gathering().contains(&z));
        assert!(s.story_notes().iter().any(|t| t.contains("se reparlent")));
    }

    #[test]
    fn silence_ends_once_at_a_real_chat() {
        let mut s = start();
        s.step(&[answer(1), answer(0)]);
        let [a, z] = s.tail.bond.as_ref().unwrap().ids;
        assert!(s.chat_blocked(z, a));
        assert!(!s.chat_blocked(a, 999));
        let mut s = Sim::restore(&s.snapshot()).unwrap();
        for _ in 0..80000 {
            s.step(&[]);
            if matches!(s.tail.bond.as_ref().unwrap().stage, Stage::Reunited) {
                break;
            }
        }
        assert!(!s.chat_blocked(z, a));
        assert_eq!(s.pawn_mut(a).unwrap().last_chat_with(z), s.tick - 1);
        assert!(s.story_notes().iter().any(|t| t.contains("se reparlent")));
        assert!(!s.make_peace(a, z));
    }

    #[test]
    fn names_are_not_keys_and_silence_is_optional() {
        let mut s = Sim::new_scaled(7, 64, 64, Biome::TemperateForest, 30);
        for _ in 0..47203 {
            s.step(&[]);
        }
        for id in [2, 3] {
            s.pawn_mut(id).unwrap().name = "Lou".into();
        }
        s.step(&[]);
        assert!(s.story()[2].contains("Lou nº 2 et Lou nº 3"));
        let before = s.pawn_mut(2).unwrap().opinion_of(3);
        for _ in 0..WINDOW {
            s.step(&[]);
        }
        s.step(&[answer(0)]);
        assert_eq!(s.pawn_mut(2).unwrap().opinion_of(3), before);
        assert!(matches!(s.tail.bond.unwrap().stage, Stage::Closed));
    }

    #[test]
    fn no_substitute_and_no_penalty_when_interrupted() {
        let source = start();
        for died in [true, false] {
            let mut s = Sim::restore(&source.snapshot()).unwrap();
            let [a, z] = s.tail.bond.as_ref().unwrap().ids;
            s.step(&[answer(0)]);
            if died {
                s.pawn_mut(z).unwrap().hp = 0;
                s.remove_dead();
            } else {
                s.form_caravan(&[z], &[]);
            }
            let s = Sim::restore(&s.snapshot()).unwrap();
            assert!(s.story_notes().contains(&format!("p{a}")));
            assert!(!s.story_notes().contains(&format!("p{z}")));
            assert!(matches!(s.tail.bond.unwrap().stage, Stage::Closed));
        }
        let mut s = source;
        s.spawn_pawn(1, 1, crate::Faction::Raider);
        s.step(&[answer(0)]);
        assert!(s.story().is_empty());
        assert!(matches!(s.tail.bond.unwrap().stage, Stage::Closed));
    }
}
