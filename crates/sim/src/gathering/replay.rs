//! Témoin expérimental isolé des parties. Deux bandes enregistrées avant
//! correction, rejouées avec ou sans lieu, avec ou sans recalage de l'aléa.
use super::*;
use crate::{Biome, Command, EventKind, path};
use std::collections::BTreeMap;

fn food(s: &Sim, p: &crate::Pawn) -> (u32, u32, u32) {
    let mut all = 0;
    let mut free = 0;
    let mut reachable = 0;
    let at = p.tile();
    let walker = path::Walker {
        confined_room: if s.raid_status()[1] > 0 {
            s.map().room(at.0, at.1)
        } else {
            0
        },
        ..path::Walker::COLONIST
    };
    for stack in s.items().iter().filter(|v| v.kind.is_food()) {
        all += stack.count;
        if stack.reserved_by.is_none() {
            free += stack.count;
            if path::find_path_for(s.map(), at, (stack.x, stack.y), walker).is_some() {
                reachable += stack.count;
            }
        }
    }
    (all, free, reachable)
}

#[derive(Default)]
struct Log {
    previous: BTreeMap<u32, (i32, u32, bool, bool, bool, bool)>,
    meals: BTreeMap<u32, u64>,
}
impl Log {
    fn sample(&mut self, s: &Sim, label: &str) {
        let t = s.tick();
        for p in s.pawns().iter().filter(|p| p.is_colonist()) {
            let steps = s
                .tail
                .gathering
                .as_ref()
                .and_then(|g| g.walks.iter().find(|w| w.id == p.id))
                .map_or(0, |w| w.path.len());
            let key = (
                p.job.code(),
                p.hunger,
                p.is_hungry(),
                p.hunger == 0,
                p.is_tired(),
                steps > 0,
            );
            let old = self.previous.insert(p.id, key).unwrap_or(key);
            if p.hunger > old.1 {
                self.meals.insert(p.id, t);
            }
            if old.1 != 0 && key.3 {
                eprintln!("{label} {t} ventre vide {}", p.id);
            }
            if t % 600 == 0
                || p.hp <= 1
                || (p.is_bleeding() && t % 10 == 0)
                || (81000..85000).contains(&t) && t % 10 == 0
                || [37500, 82870, 83558, 84700, 84215, 50945, 81350].contains(&t)
                || key.0 != old.0
                || key.2 != old.2
                || key.3 != old.3
                || key.4 != old.4
                || key.5 != old.5
                || p.hunger > old.1
            {
                let (all, free, accessible) = food(s, p);
                println!(
                    "{label},{t},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{all},{free},{accessible}",
                    p.id,
                    p.name,
                    p.tile().0,
                    p.tile().1,
                    p.job.code(),
                    p.path.len(),
                    steps,
                    p.hunger,
                    p.rest,
                    p.hp,
                    p.blood,
                    p.sick,
                    self.meals.get(&p.id).unwrap_or(&0),
                    s.raid_status()[1],
                    s.map().fire_count(),
                    s.outdoor_temperature()
                );
            }
        }
        for e in s.events().iter().rev().take_while(|e| e.tick + 1 == t) {
            if matches!(e.kind, EventKind::RaidIncoming | EventKind::AnimalHunted) {
                eprintln!("{label} {t} {:?} {}", e.kind, e.arg);
            } else if matches!(
                e.kind,
                EventKind::ColonistDied
                    | EventKind::ColonistDowned
                    | EventKind::ColonistTended
                    | EventKind::ColonistRescued
            ) {
                eprintln!(
                    "{label} {t} {:?} {} dernier repas {:?}",
                    e.kind,
                    e.arg,
                    self.meals.get(&e.arg)
                );
            }
        }
    }
}

type Tape = Vec<Vec<Command>>;

#[test]
#[ignore = "diagnostic long, imprimer avec --nocapture"]
fn desert_replay() {
    let (a, mut b): (Tape, Tape) =
        postcard::from_bytes(include_bytes!("../../tests/fixtures/desert-12.bin")).unwrap();
    let pose = b
        .iter()
        .position(|v| v.iter().any(|c| matches!(c, Command::SetGathering(_))))
        .unwrap();
    let i = b[pose]
        .iter()
        .position(|c| matches!(c, Command::SetGathering(_)))
        .unwrap();
    let spot = b[pose].remove(i);
    let change = a.iter().zip(&b).position(|(x, y)| x != y).unwrap();
    eprintln!(
        "lieu {spot:?}, premier lot différent {change}, A {:?} B {:?}",
        a[change]
            .iter()
            .filter(|c| !b[change].contains(c))
            .collect::<Vec<_>>(),
        b[change]
            .iter()
            .filter(|c| !a[change].contains(c))
            .collect::<Vec<_>>()
    );
    println!(
        "mode,tick,id,nom,x,y,tache,chemin,lieu,faim,repos,pv,sang,malade,repas,hostiles,feu,temperature,total,libres,accessibles"
    );
    replay(12, "A", a, pose, &spot);
    replay(12, "B", b, pose, &spot);
}

#[test]
#[ignore = "diagnostic des déserts, imprimer avec --nocapture"]
fn extension_replay() {
    for (seed, bytes) in [
        (
            18,
            &include_bytes!("../../tests/fixtures/desert-18.bin")[..],
        ),
        (
            23,
            &include_bytes!("../../tests/fixtures/desert-23.bin")[..],
        ),
        (
            25,
            &include_bytes!("../../tests/fixtures/desert-25.bin")[..],
        ),
    ] {
        let mut orders: Tape = postcard::from_bytes(bytes).unwrap();
        let pose = orders
            .iter()
            .position(|v| matches!(v.last(), Some(Command::SetGathering(_))))
            .unwrap();
        let spot = orders[pose].pop().unwrap();
        eprintln!("{seed} {} {spot:?}", pose * 600);
        replay(seed, &format!("{seed}-"), orders, pose, &spot);
    }
}
fn replay(seed: u64, name: &str, orders: Tape, pose: usize, spot: &Command) {
    let mut states = vec![Sim::new_in_biome(seed, 64, 64, Biome::Desert); 5];
    let mut logs = [Log::default(), Log::default()];
    let labels = [format!("{name}0"), format!("{name}1")];
    let mut work = [0u64; 5];
    let mut first = [false; 6];
    let mut batches = orders.clone();
    batches[pose].push(spot.clone());
    for tick in 0..orders.len() * 600 {
        // Les témoins 3 et 4 reçoivent le flux de l'autre branche au début
        // du pas. Les tirages au sein d'un même pas peuvent encore différer.
        states[3].rng = states[0].rng.clone();
        states[4].rng = states[1].rng.clone();
        for (i, s) in states.iter_mut().enumerate() {
            let cmds = if tick % 600 != 0 {
                &[][..]
            } else if matches!(i, 0 | 4) {
                &orders[tick / 600]
            } else {
                &batches[tick / 600]
            };
            if i == 2 && cmds.is_empty() {
                // Sim::step à vide, seule différence : réessayer les métiers.
                s.tick_traveler();
                s.update(crate::jobs::JobCheck::EveryTick);
                s.refresh_gathering();
                s.tick += 1;
            } else {
                s.step(cmds);
            }
            work[i] += s
                .pawns()
                .iter()
                .filter(|p| {
                    p.is_colonist()
                        && matches!(p.job.code(), 2..=5 | 8..=11 | 16..=18 | 20 | 21 | 23 | 24 | 26..=30)
                })
                .count() as u64;
            if i < 2 {
                logs[i].sample(s, &labels[i]);
            }
        }
        let a = &states[0];
        let b = &states[1];
        let c = &states[2];
        let diff = |a: &Sim, b: &Sim| {
            a.pawns()
                .iter()
                .filter(|p| p.is_colonist())
                .ne(b.pawns().iter().filter(|p| p.is_colonist()))
        };
        for (index, d) in [
            a.rng != b.rng,
            diff(a, b),
            a.items() != b.items(),
            a.events() != b.events(),
            diff(b, c),
            a.pawns().iter().filter(|p| p.is_colonist()).any(|x| {
                b.pawns()
                    .iter()
                    .any(|y| y.id == x.id && x.hunger != y.hunger)
            }),
        ]
        .into_iter()
        .enumerate()
        {
            if d && !first[index] {
                first[index] = true;
                if index == 1 {
                    for x in a.pawns().iter().filter(|x| x.is_colonist()) {
                        if let Some(y) = b.pawns().iter().find(|y| y.id == x.id && *y != x) {
                            eprintln!(
                                "{name} {} {:?} / {:?}, attente {} / {}",
                                x.name, x.job, y.job, x.idle_ticks, y.idle_ticks
                            );
                        }
                    }
                }
                eprintln!("{name} divergence {index} à {}", tick + 1);
            }
        }
    }
    for (i, s) in states.iter().enumerate() {
        eprintln!(
            "{name}{i} travail {} fin {} {:016x}",
            work[i],
            s.pawns()
                .iter()
                .filter(|p| p.is_colonist() && p.is_alive())
                .count(),
            s.state_hash()
        );
    }
}

#[test]
fn desert_intervention() {
    let orders: Tape =
        postcard::from_bytes(include_bytes!("../../tests/fixtures/desert-25.bin")).unwrap();
    let mut s = Sim::new_in_biome(25, 64, 64, Biome::Desert);
    for tick in 0..31200 {
        s.step(if tick % 600 == 0 {
            &orders[tick / 600]
        } else {
            &[]
        });
    }
    let bytes = s.snapshot();
    // Export facultatif pour reproduire les deux branches dans le navigateur.
    if let Some(path) = std::env::var_os("RIMLIKE_SCENE_25") {
        std::fs::write(path, &bytes).unwrap();
    }
    let (id, _, Some(animal)) = s.food_shortage().unwrap() else {
        panic!("gibier attendu")
    };
    // Sauvegarde v11 créée sur 54b2fba avant la relève. La pluie du
    // tick 24 306 ajoute seulement l'offre et son entrée dans le carnet.
    let old = include_bytes!("../../tests/fixtures/relief-25.bin");
    let mut expected = Sim::restore(old).unwrap();
    assert_eq!(expected.snapshot(), old);
    assert!(expected.beacon(false).is_empty());
    assert_eq!(s.beacon(false), [0, 58, 56, 6100, u32::MAX, u32::MAX]);
    // La faim a reporté le panier sans intervention ni événement.
    assert!(expected.harvest_meal().is_empty());
    assert_eq!(&s.harvest_meal()[..5], &[7, 1, 3, 30, 28]);
    expected.tail.feast = s.tail.feast.clone();
    // Sans réponse, seul le souvenir de la fenêtre fermée s’ajoute.
    assert_eq!(s.lesson()[0], 6);
    expected.tail.lesson = s.tail.lesson.clone();
    expected.tail.beacon = s.tail.beacon;
    let pos = expected.events.iter().position(|e| e.seq == 14).unwrap();
    for event in &mut expected.events[pos..] {
        event.seq += 1;
    }
    expected.events.insert(
        pos,
        crate::GameEvent {
            seq: 14,
            tick: 24306,
            kind: EventKind::Beacon,
            arg: 0,
        },
    );
    expected.next_event_seq += 1;
    expected.tail.history.note(14, "La pluie fouette la pierre. L’orage est possible, sans certitude. Le volet de la vieille balise bat dans le vent (58, 56).".into());
    assert_eq!(bytes, expected.snapshot());
    let offer = s.relief_offer();
    eprintln!("offre {offer:?}");
    assert_eq!(offer.len(), 8);
    assert_ne!(offer[6], u32::MAX);
    for accept in [false, true] {
        let mut game = Sim::restore(&bytes).unwrap();
        let decision = |accept| Command::Relieve {
            pawn: id,
            helper: offer[3],
            animal,
            job: offer[4] as u8,
            accept,
        };
        game.step(&[decision(accept), decision(!accept)]);
        assert_eq!(
            game.events()
                .iter()
                .any(|e| e.kind == crate::EventKind::Relief),
            accept
        );
        let mut restored = Sim::restore(&game.snapshot()).unwrap();
        for tick in 31202..=72000 {
            game.step(&[]);
            restored.step(&[]);
            if [43200, 57600, 72000].contains(&tick) {
                assert_eq!(game.state_hash(), restored.state_hash());
                eprintln!(
                    "relève {accept} {tick} {:016x} {:?} {:?}",
                    game.state_hash(),
                    game.pawns()
                        .iter()
                        .filter(|p| p.is_colonist())
                        .map(|p| (p.id, p.hp, p.hunger, p.opinion_of(offer[3])))
                        .collect::<Vec<_>>(),
                    game.story_notes()
                );
            }
        }
    }
    for hunt in [false, true] {
        let mut game = Sim::restore(&bytes).unwrap();
        let cmd = [Command::Hunt { animal, on: true }];
        let mut meal = None;
        for dt in 0..12000 {
            game.step(if hunt && dt == 0 { &cmd } else { &[] });
            if meal.is_none() && game.pawns().iter().any(|p| p.id == id && p.hunger > 0) {
                meal = Some(game.tick());
            }
        }
        let survivor = game.pawns().iter().find(|p| p.id == id);
        eprintln!(
            "chasse {hunt}, repas {meal:?}, PV {:?}, empreinte {:016x}",
            survivor.map(|p| p.hp),
            game.state_hash()
        );
        assert_eq!(meal.is_some(), hunt);
        assert_eq!(survivor.is_some(), hunt);
        for until in [57600, 72000] {
            while game.tick() < until {
                game.step(&[]);
            }
            eprintln!("chasse {hunt} {until} {:016x}", game.state_hash());
        }
        assert!(!game.pawns().iter().any(|p| p.id == id));
    }
}
