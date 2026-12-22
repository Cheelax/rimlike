//! Contrôle des prises à commandes identiques, y compris les identifiants de chasse.
use sim::{Biome, BuildKind, Command, Designation, Faction, Job, Material, Sim, Zone};

const CSV: &str = include_str!("../../../docs/benchmarks/recits/feu-repas.csv");

#[derive(Default)]
struct Intake {
    zero: u64,
    urgent: u64,
    empty: u64,
    blocked: u64,
    free: u64,
    own: u64,
    cooking: u64,
    hauling: u64,
    first: u64,
    kind: u8,
    count: u32,
    urgent_meals: u32,
}

fn inspect(sim: &Sim) {
    let _ = sim.kitchen();
}

fn mark(s: &Sim) -> String {
    let mut line = String::new();
    for p in s.pawns().iter().filter(|p| p.is_colonist()) {
        match p.job {
            Job::Hunt { target } => line += &format!(" H{}>{target}", p.id),
            Job::Butcher { item, picked, .. } => line += &format!(" B{}>{item}.{picked}", p.id),
            Job::Cook { item, picked, .. } => line += &format!(" C{}>{item}.{picked}", p.id),
            Job::Eat { item } => line += &format!(" E{}>{item}", p.id),
            Job::Build { .. } | Job::Deliver { .. } => {
                line += &format!(" W{}>{}", p.id, p.job.code())
            }
            _ => {}
        }
        if let Some((kind, n)) = p.carrying
            && (kind.is_food() || kind.is_animal_corpse())
        {
            line += &format!(" P{}>{kind:?}x{n}", p.id);
        }
    }
    for q in s
        .items()
        .iter()
        .filter(|q| q.kind.is_food() || q.kind.is_animal_corpse())
    {
        line += &format!(
            " {}:{:?}x{}@{}",
            q.id,
            q.kind,
            q.count,
            q.reserved_by.unwrap_or(0)
        );
    }
    line
}

fn replay(rows: &[&str], k: u32, seed: u64) {
    let end = if k == 1 { 22081 } else { 538801 };
    let mut tape = std::collections::BTreeMap::new();
    for mode in [1, 2] {
        let row: Vec<_> = rows[mode - 1].split(',').collect();
        let col = |i: usize| row[i].parse::<u64>().unwrap();
        assert_eq!((col(0), col(2), col(3)), (u64::from(k), seed, mode as u64));
        let mut s = Sim::new_scaled(seed, 48, 48, Biome::Desert, k);
        let mut observed = s.clone();
        let mut stats: [Intake; 3] = Default::default();
        let mut prev = String::new();
        let detail = matches!((k, seed), (1, 4 | 6 | 8 | 9 | 10) | (30, 6));
        let mut checkpoints = 0;
        for t in 0..end {
            if mode == 1 && t % (1800 * u64::from(k)) == 0 {
                tape.insert(t, orders_for(&s, k));
            }
            if mode == 1 && t > 0 && t == col(13) {
                let (x, y) = (col(14) as i32, col(15) as i32);
                assert!(
                    tape.insert(
                        t,
                        vec![Command::Build {
                            kind: BuildKind::CraftingSpot,
                            material: Material::Wood,
                            x0: x,
                            y0: y,
                            x1: x,
                            y1: y
                        }]
                    )
                    .is_none()
                );
            }
            if mode == 2 && t == 0 {
                let (x, y) = (col(6) as i32, col(7) as i32);
                let Command::Build {
                    kind: BuildKind::Campfire,
                    x0,
                    y0,
                    x1,
                    y1,
                    ..
                } = &mut tape.get_mut(&0).unwrap()[1]
                else {
                    panic!()
                };
                (*x0, *y0, *x1, *y1) = (x, y, x, y);
            }
            let commands: &[Command] = tape.get(&t).map_or(&[], Vec::as_slice);
            if !commands.is_empty() {
                println!(
                    "orders,{k},{seed},{mode},{t},{:?}",
                    postcard::to_allocvec(commands).unwrap()
                );
            }
            let mut before = [(0, 0, false); 3];
            for (j, p) in s.pawns().iter().take(3).enumerate() {
                assert_eq!(p.id as usize, j + 1);
                before[j] = (
                    p.hunger,
                    match p.job {
                        Job::Eat { item } => s
                            .items()
                            .iter()
                            .find(|q| q.id == item)
                            .map_or(0, |q| q.kind as u8),
                        _ => 0,
                    },
                    p.is_starving(),
                );
            }
            // 400 ms de jeu à 60 ticks/s. Aucun ordre supplémentaire.
            if t % 24 == 0 {
                inspect(&observed);
            }
            s.step(commands);
            observed.step(commands);
            assert_eq!(s.pawns(), observed.pawns());
            assert_eq!(s.items(), observed.items());
            let now = s.tick();
            if now % 1800 == 0 || now == end {
                assert_eq!(s.snapshot(), observed.snapshot());
                println!("check,{k},{seed},{mode},{now},{:016x}", s.state_hash());
                checkpoints += 1;
            }
            let mut event = false;
            for (j, p) in s.pawns().iter().take(3).enumerate() {
                let a = &mut stats[j];
                let (h, kind, urgent) = before[j];
                if p.hunger > h {
                    assert_ne!(kind, 0);
                    if a.first == 0 {
                        a.first = now;
                        a.kind = kind;
                    }
                    a.count += 1;
                    a.urgent_meals += u32::from(urgent);
                    println!(
                        "eat,{k},{seed},{mode},{now},{},{kind},{h},{}",
                        p.id, p.hunger
                    );
                    event = true;
                }
                event |= urgent != p.is_starving() || (p.hunger == 0 && h > 0);
                if p.hunger == 0 {
                    a.zero += 1;
                }
                if !p.is_starving() {
                    continue;
                }
                a.urgent += 1;
                // Sur ces graines, vérifier aussi les ingrédients déjà portés.
                // Une cuisson avec charge n’apparaîtrait plus dans les piles au sol.
                assert!(
                    !s.pawns().iter().any(|q| matches!(q.job, Job::Cook { .. })),
                    "Cuisson pendant une urgence K{k} graine {seed} mode {mode} tick {now}"
                );
                let mut food = false;
                let mut free = false;
                let mut own = false;
                let mut cooking = false;
                let mut hauling = false;
                for q in s.items().iter().filter(|q| q.kind.is_food()) {
                    food = true;
                    free |= q.reserved_by.is_none();
                    own |=
                        q.reserved_by == Some(p.id) && matches!(p.job,Job::Eat{item} if item==q.id);
                    if let Some(r) = q
                        .reserved_by
                        .and_then(|id| s.pawns().iter().find(|r| r.id == id))
                    {
                        cooking |= matches!(r.job, Job::Cook { .. });
                        hauling |= matches!(r.job, Job::Haul { .. });
                    }
                }
                if !food {
                    a.empty += 1;
                } else if own {
                    a.own += 1;
                } else if free {
                    a.free += 1;
                } else {
                    a.blocked += 1;
                    a.cooking += u64::from(cooking);
                    a.hauling += u64::from(hauling);
                }
            }
            if detail {
                let line = mark(&s);
                if event || line != prev {
                    let p = s.pawns();
                    println!(
                        "trace,{k},{seed},{mode},{now},{}:{}:{},{}:{}:{},{line}",
                        p[0].hunger,
                        p[1].hunger,
                        p[2].hunger,
                        p[0].job.code(),
                        p[1].job.code(),
                        p[2].job.code()
                    );
                    prev = line;
                }
            }
        }
        for (j, a) in stats.iter().enumerate() {
            let i = 31 + 4 * j;
            assert_eq!(
                (a.first, u64::from(a.kind), a.zero),
                (col(i), col(i + 1), col(i + 2))
            );
            assert_eq!(a.urgent, a.empty + a.free + a.own + a.blocked);
            println!(
                "urgent,{k},{seed},{mode},{},{},{},{},{},{},{},{},{},{},{},{},{},{checkpoints}",
                j + 1,
                a.first,
                a.kind,
                a.count,
                a.urgent_meals,
                a.zero,
                a.urgent,
                a.empty,
                a.own,
                a.free,
                a.blocked,
                a.cooking,
                a.hauling
            );
        }
    }
}

#[test]
#[ignore = "48 trajectoires désertiques doublées avec et sans lecture"]
fn urgent_meals() {
    println!(
        "urgent,k,seed,mode,pawn,first,kind,count,urgent_meals,zero,urgent,empty,own,free,blocked,cooking,hauling,checks"
    );
    let rows: Vec<_> = CSV.lines().filter(|l| l.contains(",Desert,")).collect();
    assert_eq!(rows.len(), 48);
    for pair in rows.chunks_exact(2) {
        let mut fields = pair[0].split(',');
        let k = fields.next().unwrap().parse().unwrap();
        let seed = fields.nth(1).unwrap().parse().unwrap();
        replay(pair, k, seed);
    }
}

// Reproduction autonome des ordres de fondation et de chasse du banc.
// Ce fichier doit aussi fonctionner sur la révision précédant la fiche.
fn orders_for(s: &Sim, k: u32) -> Vec<Command> {
    let mut orders = vec![];
    if s.tick() % (1800 * u64::from(k)) == 0 {
        if s.tick() == 0 {
            orders.push(Command::Designate {
                kind: Designation::Chop,
                x0: 17,
                y0: 17,
                x1: 30,
                y1: 30,
            });
            orders.push(Command::Build {
                kind: BuildKind::Campfire,
                material: Material::Wood,
                x0: 21,
                y0: 24,
                x1: 21,
                y1: 24,
            });
        }
        for p in s
            .pawns()
            .iter()
            .filter(|p| p.faction == Faction::Animal && p.is_alive())
        {
            orders.push(Command::Hunt {
                animal: p.id,
                on: true,
            });
        }
    }
    if s.tick() == 0 {
        orders.push(Command::SetZone {
            zone: Zone::Stockpile,
            x0: 22,
            y0: 22,
            x1: 26,
            y1: 26,
        });
        orders.push(Command::SetZone {
            zone: Zone::Growing,
            x0: 27,
            y0: 22,
            x1: 29,
            y1: 24,
        });
    }
    if s.tick() % (1800 * u64::from(k)) == 0 {
        let r = if s.tick() >= 14400 * u64::from(k) {
            0
        } else {
            14
        };
        orders.push(Command::Designate {
            kind: Designation::Harvest,
            x0: r,
            y0: r,
            x1: 47 - r,
            y1: 47 - r,
        });
    }
    orders
}
