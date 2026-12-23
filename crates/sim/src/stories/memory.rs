//! Les apprentissages appartiennent au témoin de la décision, même si
//! un autre colon raconte la suite. Aucun rapprochement par prénom.
use super::{Sim, catalog, lesson_key};
use crate::{
    WorkType,
    work::{SKILL_MAX, Skill, xp_to_next},
};
use serde::{Deserialize, Serialize};

const LESSON_XP: u32 = 250;

fn lesson_xp(skill: &Skill) -> u32 {
    match skill.level {
        SKILL_MAX.. => 0,
        level if level + 1 == SKILL_MAX => {
            LESSON_XP.min(xp_to_next(level).saturating_sub(skill.xp))
        }
        _ => LESSON_XP,
    }
}
struct Lesson(WorkType, &'static str, &'static str, &'static str);

fn lesson(next: u8) -> Option<Lesson> {
    use WorkType::*;
    Some(match next {
        1 => Lesson(
            Deliver,
            "Livrer",
            "a appris le nœud des passeurs de Milo",
            "le nœud tient encore la barque au ponton",
        ),
        2 => Lesson(
            Haul,
            "Ranger",
            "a relevé les balises de Milo",
            "les rubans conduisent droit à la caisse",
        ),
        4 => Lesson(
            Build,
            "Construire",
            "a remonté le mur du verger à sec",
            "les pierres jointes retiennent la chaleur du four",
        ),
        5 => Lesson(
            Farm,
            "Cultiver",
            "a repéré les greffons du verger",
            "les greffons portent leurs premiers fruits",
        ),
        7 => Lesson(
            Cook,
            "Cuisiner",
            "a appris la cuisson sur braises en rendant la cloche",
            "les fondeurs ont gardé une place près des braises",
        ),
        8 => Lesson(
            Research,
            "Rechercher",
            "a étudié les scories de la cloche",
            "les éclats bleus ont révélé un filon",
        ),
        28 => Lesson(
            Build,
            "Construire",
            "a extrait les chevilles sans fendre le coffre",
            "les planches sont intactes",
        ),
        29 => Lesson(
            Research,
            "Rechercher",
            "a trié les billes du coffre",
            "deux pépites brillent dans la poussière",
        ),
        30 => Lesson(
            Haul,
            "Ranger",
            "a sauvé le panier des carriers",
            "les sangles tiennent à nouveau",
        ),
        31 => Lesson(
            Build,
            "Construire",
            "a démonté la rigole",
            "les dalles sèchent au bord du champ",
        ),
        32 => Lesson(
            Deliver,
            "Livrer",
            "a suivi la carte cousue",
            "la piste mène à une brassée de bois",
        ),
        33 => Lesson(
            Haul,
            "Ranger",
            "a défait la doublure du lit",
            "les lanières sont roulées et prêtes à servir",
        ),
        _ => return None,
    })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
enum Presence {
    Here,
    Away,
    Dead,
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Witness {
    id: u32,
    name: String,
    presence: Presence,
}

impl Witness {
    fn recall(&self, next: u8) -> String {
        let Some(Lesson(_, _, past, echo)) = lesson(next) else {
            return String::new();
        };
        let name = &self.name;
        match self.presence {
            Presence::Here => format!("{name} {past}. Aujourd’hui, {echo}."),
            Presence::Away => format!("{name} {past}. Depuis son départ en caravane, {echo}."),
            Presence::Dead => format!("En mémoire de {name} qui {past}, nous notons que {echo}."),
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct History {
    contact: Option<Witness>,
    // Une entrée par apprentissage distinct et par colon encore sur la carte.
    learned: Vec<(u32, u8)>,
    // Les lignes sont figées au moment des faits, comme le journal du client.
    notes: Vec<(u32, String)>,
}

impl History {
    pub(super) fn meet(&mut self, id: u32, name: String) {
        self.contact = Some(Witness {
            id,
            name,
            presence: Presence::Here,
        });
    }
    pub(super) fn forget_contact(&mut self) {
        self.contact = None;
    }
    pub(super) fn recall(&self, next: u8) -> String {
        self.contact
            .as_ref()
            .map_or_else(String::new, |w| w.recall(next))
    }
    pub(crate) fn note(&mut self, seq: u32, text: String) {
        if text.is_empty() {
            return;
        }
        self.notes
            .retain(|(n, _)| seq.saturating_sub(*n) < crate::MAX_EVENTS as u32);
        self.notes.push((seq, text));
    }
}

impl Sim {
    pub(crate) fn witness_left(&mut self, id: u32, died: bool) {
        self.bond_left(id, died);
        let h = &mut self.tail.history;
        h.learned.retain(|(pawn, _)| *pawn != id);
        if let Some(w) = &mut h.contact {
            if w.id == id {
                w.presence = if died { Presence::Dead } else { Presence::Away }
            }
        }
    }

    pub(super) fn learn_story(&mut self, next: u8) -> String {
        let Some(Lesson(work, label, past, _)) = lesson(next) else {
            return String::new();
        };
        let h = &mut self.tail.history;
        let Some(w) = &h.contact else {
            return String::new();
        };
        if w.presence != Presence::Here {
            // Le choix reste disponible pour la colonie, sans prêter un acte à un absent.
            h.contact = None;
            return String::new();
        }
        let Some(i) = self
            .pawns
            .iter()
            .position(|p| p.id == w.id && p.is_colonist() && p.is_alive())
        else {
            h.contact = None;
            return String::new();
        };
        let mut line = format!("{} {past}", w.name);
        if !h.learned.contains(&(w.id, next)) {
            h.learned.push((w.id, next));
            let xp = lesson_xp(&self.pawns[i].skills[work as usize]);
            if xp > 0 {
                for _ in 0..xp {
                    self.gain_xp(i, work);
                }
                line.push_str(&format!(" · {label} +{xp} XP"));
            }
        }
        line
    }

    pub(super) fn story_option(&self, page: u8, choice: usize) -> String {
        let offer = &catalog(page).unwrap().3[choice];
        let mut label = offer.label();
        if let (Some(next), Some(w)) = (lesson_key(page, choice as u8), &self.tail.history.contact)
        {
            if let Some(Lesson(work, skill, _, _)) = lesson(next) {
                let xp = self
                    .pawns
                    .iter()
                    .find(|p| p.id == w.id && p.is_colonist() && p.is_alive())
                    .map_or(0, |p| lesson_xp(&p.skills[work as usize]));
                if xp > 0
                    && w.presence == Presence::Here
                    && !self.tail.history.learned.contains(&(w.id, next))
                {
                    label.push_str(&format!(" · {} +{xp} XP ({skill})", w.name));
                }
            }
        }
        label
    }

    /// Paires clé / texte. pN pour la fiche, eN pour la séquence du journal.
    pub fn story_notes(&self) -> Vec<String> {
        let mut lines = Vec::new();
        for &(id, next) in &self.tail.history.learned {
            if let Some(Lesson(_, skill, past, _)) = lesson(next) {
                lines.extend([format!("p{id}"), format!("{skill} · {past}")]);
            }
        }
        self.lesson_notes(&mut lines);
        self.star_notes(&mut lines);
        self.shade_notes(&mut lines);
        self.reunion_notes(&mut lines);
        self.feast_notes(&mut lines);
        self.bond_notes(&mut lines);
        self.crossing_notes(&mut lines);
        self.frost_notes(&mut lines);
        for (seq, text) in &self.tail.history.notes {
            if self.events.first().is_some_and(|e| *seq >= e.seq) {
                lines.extend([format!("e{seq}"), text.clone()]);
            }
        }
        lines
    }
}

#[cfg(test)]
mod tests {
    use super::super::BOOK;
    use super::*;
    use crate::{Biome, Command};

    fn start(seed: u64) -> Sim {
        let mut s = if seed == 42 {
            Sim::new_scaled(seed, 64, 64, Biome::Desert, 4)
        } else {
            Sim::new(seed, 64, 64)
        };
        for _ in 0..if seed == 42 { 28801 } else { 13201 } {
            s.step(&[])
        }
        s
    }

    fn reply(s: &mut Sim, c: u8) {
        let serial = s.tail.stories.as_ref().unwrap().serial;
        s.step(&[Command::ChooseStory { serial, choice: c }])
    }

    fn until_followup(s: &mut Sim, next: u8) {
        let limit = s.tick() + 50000;
        while s.tick() < limit {
            if s.tail
                .stories
                .as_ref()
                .unwrap()
                .scene
                .as_ref()
                .is_some_and(|p| p.page == next)
            {
                return;
            }
            s.step(&[]);
        }
        panic!("suite {next} absente")
    }

    #[test]
    fn each_branch_records_one_personal_lesson_and_a_named_recall() {
        for (seed, root) in [(42, 0), (5, 3), (8, 6)] {
            let source = start(seed);
            assert_eq!(source.story()[1], BOOK[root].0);
            for choice in 0..2 {
                let mut s = Sim::restore(&source.snapshot()).unwrap();
                let w = s.tail.history.contact.clone().unwrap();
                let next = BOOK[root].3[choice].3.unwrap();
                let Lesson(work, _, past, echo) = lesson(next).unwrap();
                assert!(s.story()[3 + choice].contains("250 XP"));
                let i = s.pawns.iter().position(|p| p.id == w.id).unwrap();
                let before = s.pawns[i].skills[work as usize];
                s.choose_story(s.tail.stories.as_ref().unwrap().serial, choice as u8);
                let after = s.pawns[i].skills[work as usize];
                assert!(after.level > before.level || after.xp == before.xp + LESSON_XP);
                assert!(
                    s.story_notes()
                        .iter()
                        .any(|line| line.contains(&w.name) && line.contains(past))
                );
                s.learn_story(next);
                assert_eq!(s.pawns[i].skills[work as usize], after);
                let mut restored = Sim::restore(&s.snapshot()).unwrap();
                until_followup(&mut restored, next);
                until_followup(&mut s, next);
                assert_eq!(s.snapshot(), restored.snapshot());
                assert!(s.story()[2].contains(&w.name));
                assert!(s.story_notes().iter().any(|line| line.contains(echo)));
                reply(&mut s, 0);
                for _ in 0..1200 {
                    s.step(&[])
                }
                assert!(s.story_notes().contains(&format!("p{}", w.id)));
            }
        }
    }

    #[test]
    fn absent_witness_keeps_their_own_past() {
        for died in [true, false] {
            for before in [true, false] {
                let mut s = start(5);
                let w = s.tail.history.contact.clone().unwrap();
                if !before {
                    reply(&mut s, 0)
                }
                if died {
                    s.pawn_mut(w.id).unwrap().hp = 0;
                    s.remove_dead();
                } else {
                    s.form_caravan(&[w.id], &[])
                }
                assert!(!s.pawns.iter().any(|p| p.id == w.id));
                if before {
                    assert!(!s.story()[3].contains("XP"));
                    reply(&mut s, 0);
                }
                let mut s = Sim::restore(&s.snapshot()).unwrap();
                until_followup(&mut s, 4);
                assert!(s.tail.history.learned.is_empty());
                let word = if died { "mémoire de" } else { "en caravane" };
                assert_eq!(s.story()[2].contains(word), !before);
                assert_eq!(
                    s.story_notes()
                        .iter()
                        .any(|t| t.contains(&w.name) && t.contains(word)),
                    !before
                );
            }
        }
    }

    #[test]
    fn v7_scene_does_not_guess_identity_from_a_name() {
        let old = include_bytes!("../../tests/fixtures/story-v7.bin");
        let mut s = Sim::restore(old).unwrap();
        assert_eq!(s.snapshot(), old);
        assert_eq!(s.story()[1], BOOK[3].0);
        reply(&mut s, 1);
        until_followup(&mut s, 5);
        assert!(s.story_notes().is_empty());
    }

    #[test]
    fn training_stops_at_maximum_level() {
        assert_eq!(
            lesson_xp(&Skill {
                level: 19,
                xp: 19995
            }),
            5
        );
        assert_eq!(lesson_xp(&Skill { level: 20, xp: 0 }), 0);
    }
}
