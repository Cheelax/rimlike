//! Rejeu de décisions manuelles à intervalles fixes, sans toucher à la campagne.
use sim::{Command, Designation, EventKind, ItemKind, Job, Sim, Terrain, Zone};
#[allow(clippy::disallowed_types)] // Chronomètre du banc CLI, hors simulation.
fn read_micros(base: &Sim) -> u128 {
    let start = std::time::Instant::now();
    for _ in 0..1000 {
        std::hint::black_box(base.story());
    }
    start.elapsed().as_micros() / 1000
}

fn main() {
    println!(
        "source,mode,tick,libre,reserve,sol,porte,minage,transport,pose,vides,action,sol_final"
    );
    for file in std::env::args_os().skip(1) {
        let path = std::path::Path::new(&file);
        let name = path.file_stem().unwrap().to_str().unwrap();
        let base = Sim::restore(&std::fs::read(path).unwrap()).unwrap();
        let page = base.story();
        assert_eq!(page[1], "Les pieds au sec");
        let serial = page[0].parse().unwrap();
        let x = page[7].parse().unwrap();
        let y = page[8].parse().unwrap();
        eprintln!("{name} {} µs/lecture {:?}", read_micros(&base), &page[16..]);
        for mode in ["attente", "transport", "extension", "local"] {
            let mut s = base.clone();
            let mut previous = String::new();
            let mut mined = false;
            let mut extended = false;
            let mut working = false;
            for t in 0..=5500 {
                let mut free = 0;
                let mut held = 0;
                let mut outside = 0;
                let mut carried = 0;
                let mut mine = 0;
                let mut haul = 0;
                let mut pave = 0;
                for v in s.items().iter().filter(|v| v.kind == ItemKind::Stone) {
                    if v.reserved_by.is_some() {
                        held += v.count
                    } else if s.map().zone(v.x, v.y) == Zone::Stockpile {
                        free += v.count
                    } else {
                        outside += v.count
                    }
                }
                for p in s.pawns() {
                    if let Some((ItemKind::Stone, n)) = p.carrying {
                        carried += n
                    }
                    match p.job {
                        Job::Work {
                            kind: Designation::Mine,
                            ..
                        } => mine = p.id,
                        Job::Haul { item, .. }
                            if p.carrying.is_some_and(|(k, _)| k == ItemKind::Stone)
                                || s.items()
                                    .iter()
                                    .any(|v| v.id == item && v.kind == ItemKind::Stone) =>
                        {
                            haul = p.id
                        }
                        Job::Pave { .. } => pave = p.id,
                        _ => (),
                    }
                }
                let empty = s
                    .map()
                    .stockpile_tiles()
                    .iter()
                    .filter(|&&(i, j)| {
                        s.map().passable(i, j) && !s.items().iter().any(|v| (v.x, v.y) == (i, j))
                    })
                    .count();
                let state =
                    format!("{free},{held},{outside},{carried},{mine},{haul},{pave},{empty}");
                let done = s.events().iter().any(|e| {
                    e.kind == EventKind::StorySettled && e.arg & 255 == 32 && e.tick >= base.tick()
                });
                let mut action = String::new();
                let mut commands = vec![];
                if !done && !working && t % 60 == 0 {
                    let data = s.story();
                    if data[12].is_empty() {
                        commands.push(Command::ChooseStory { serial, choice: 1 });
                        action = "daller".into();
                        working = true;
                    } else if let Some(tool) = data.get(19) {
                        let a = data[17].parse().unwrap();
                        let b = data[18].parse().unwrap();
                        if tool == "mine" && mode != "attente" && !mined {
                            mined = true;
                            action = format!("miner {a} {b}");
                            commands.push(Command::Designate {
                                kind: Designation::Mine,
                                x0: a,
                                y0: b,
                                x1: a,
                                y1: b,
                            });
                        } else if tool == "stockpile" && mode == "extension" && !extended {
                            // Ajouter une place vide voisine, sans toucher à la pile.
                            let dest = (a - 1..=a + 1)
                                .flat_map(|i| (b - 1..=b + 1).map(move |j| (i as u32, j as u32)))
                                .find(|&(i, j)| {
                                    i < s.map().width()
                                        && j < s.map().height()
                                        && s.map().passable(i, j)
                                        && s.map().zone(i, j) == Zone::None
                                        && !s.items().iter().any(|v| (v.x, v.y) == (i, j))
                                });
                            if let Some((i, j)) = dest {
                                extended = true;
                                action = format!("agrandir {i} {j}");
                                commands.push(Command::SetZone {
                                    zone: Zone::Stockpile,
                                    x0: i as i32,
                                    y0: j as i32,
                                    x1: i as i32,
                                    y1: j as i32,
                                });
                            }
                        } else if tool == "stockpile" && mode == "local" {
                            action = format!("stocker {a} {b}");
                            commands.push(Command::SetZone {
                                zone: Zone::Stockpile,
                                x0: a,
                                y0: b,
                                x1: a,
                                y1: b,
                            });
                        }
                    }
                }
                let floor = s.map().get(x, y);
                if state != previous || !action.is_empty() || done {
                    println!("{name},{mode},{t},{state},{action},{floor:?}");
                    previous = state;
                }
                if done {
                    eprintln!("{name} {mode} {t} {:?}", s.story_notes().last());
                    break;
                }
                s.step(&commands);
                if s.map().get(x, y) == Terrain::StoneFloor {
                    assert_eq!(free - s.stored_totals()[ItemKind::Stone as usize], 3);
                }
            }
        }
    }
}
