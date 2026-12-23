//! Rejouer chaque ouverture avec un report et des décisions toutes les secondes.
use sim::{Command, Designation, ItemKind, Job, Sim, Terrain, Zone};

fn main() {
    println!("source,mine,pile,stock,reprise,pose,reste,autres,cultures");
    for path in std::env::args_os().skip(1) {
        let path = std::path::Path::new(&path);
        let name = path.file_stem().unwrap().to_str().unwrap();
        let mut s = Sim::restore(&std::fs::read(path).unwrap()).unwrap();
        let page = s.story();
        let serial = page[0].parse().unwrap();
        let (x, y) = (page[7].parse().unwrap(), page[8].parse().unwrap());
        let mut mine = None;
        let mut pile = None;
        let mut stock = None;
        let mut reprise = None;
        let mut other = 0;
        let mut designated = false;
        let mut fields = vec![];
        for a in 0..s.map().width() {
            for b in 0..s.map().height() {
                if s.map().zone(a, b) == Zone::Growing {
                    fields.push((a, b))
                }
            }
        }
        for t in 0..=19200 {
            let free = s
                .items()
                .iter()
                .filter(|v| {
                    v.kind == ItemKind::Stone
                        && v.reserved_by.is_none()
                        && s.map().zone(v.x, v.y) == Zone::Stockpile
                })
                .map(|v| v.count)
                .sum::<u32>();
            if free >= 3 {
                stock.get_or_insert(t);
            }
            if s.items().iter().any(|v| v.kind == ItemKind::Stone) {
                pile.get_or_insert(t);
            }
            if s.pawns().iter().any(|p| {
                matches!(
                    p.job,
                    Job::Work {
                        kind: Designation::Mine,
                        ..
                    }
                )
            }) {
                mine.get_or_insert(t);
            }
            let mut orders = vec![];
            if t % 60 == 0 {
                let data = if t == 0 {
                    orders.push(Command::ChooseStory { serial, choice: 3 });
                    page.clone()
                } else {
                    s.deferred_paving()
                };
                if data.is_empty() {
                    eprintln!("{name} {t} {:?}", s.story_notes().last());
                    break;
                }
                if data[6].is_empty() {
                    if data[12].is_empty() && t > 0 {
                        orders.push(Command::ChooseStory { serial, choice: 4 });
                    } else if let Some(tool) = data.get(19) {
                        let a = data[17].parse().unwrap();
                        let b = data[18].parse().unwrap();
                        if tool == "mine" && !designated {
                            orders.push(Command::Designate {
                                kind: Designation::Mine,
                                x0: a,
                                y0: b,
                                x1: a,
                                y1: b,
                            });
                            designated = true;
                        } else if tool == "stockpile" {
                            assert_eq!(s.map().zone(a as u32, b as u32), Zone::None);
                            orders.push(Command::SetZone {
                                zone: Zone::Stockpile,
                                x0: a,
                                y0: b,
                                x1: a,
                                y1: b,
                            });
                        }
                    }
                }
                let current = s.story();
                if t > 0
                    && !current.is_empty()
                    && current[6].is_empty()
                    && current.get(11).is_none_or(String::is_empty)
                {
                    orders.push(Command::ChooseStory {
                        serial: current[0].parse().unwrap(),
                        choice: 0,
                    });
                }
            }
            s.step(&orders);
            if s.pawns().iter().any(|p| matches!(p.job, Job::Pave { .. })) {
                reprise.get_or_insert(t);
            }
            if orders
                .iter()
                .any(|o| matches!(o, Command::ChooseStory { choice: 0, .. }))
                && s.story().get(6).is_some_and(|v| !v.is_empty())
            {
                other += 1;
            }
            if s.map().get(x, y) == Terrain::StoneFloor {
                let left = s.stored_totals()[ItemKind::Stone as usize];
                assert_eq!(free, left + 3);
                assert!(
                    fields
                        .iter()
                        .all(|&(a, b)| s.map().zone(a, b) == Zone::Growing)
                );
                println!(
                    "{name},{},{},{},{},{},{left},{other},{}",
                    mine.unwrap_or(-1),
                    pile.unwrap(),
                    stock.unwrap(),
                    reprise.unwrap(),
                    t + 1,
                    fields.len()
                );
                break;
            }
        }
        assert_eq!(s.map().get(x, y), Terrain::StoneFloor, "{name}");
    }
}
