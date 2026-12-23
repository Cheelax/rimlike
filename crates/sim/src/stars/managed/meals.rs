//! Rejeu alimentaire indépendant. Le site zéro ne répond à aucune invitation.
use super::*;
use crate::{BuildKind, Faction, Job, Material};

#[derive(Default, Clone)]
struct Trace {
    tape: std::collections::BTreeMap<u64, Vec<Command>>,
    start: [String; 3],
    taken: [String; 3],
    raw_count: u32,
    cooked_count: u32,
    delivery: u64,
    construction: u64,
    overlap: u64,
    spot_result: &'static str,
    peak: u32,
    eligible: u64,
    busy: u64,
    accepted: bool,
    delivered: u64,
    raw: [u64; 3],
    meals: [u32; 3],
    site: u8,
    x: u32,
    y: u32,
    first: [u64; 3],
    kind: [u8; 3],
    stock: [bool; 3],
    window: [u32; 3],
    zero: [u64; 3],
    hunt: u64,
    butcher: u64,
    cook: u64,
    corpse: u64,
    meat: u64,
    wood: u64,
    spot: u64,
    fire: u64,
    meal: u64,
    game: u32,
    armed: u64,
    work: u64,
    action: u64,
    stored: u64,
}
impl Trace {
    fn run(&mut self, s: &mut Sim, end: u64, k: u32, mode: u8) {
        while s.tick() < end {
            let tick = s.tick();
            let mut eating = [false; 3];
            let mut before = [(0, 0, false); 3];
            for p in s.pawns().iter().filter(|p| p.is_colonist() && p.is_alive()) {
                let j = p.id as usize - 1;
                before[j].0 = p.hunger;
                if let Job::Eat { item } = p.job {
                    eating[j] = true;
                    if let Some(q) = s.items().iter().find(|q| q.id == item) {
                        before[j].1 = q.kind as u8;
                        before[j].2 = s.map().zone(q.x, q.y) == Zone::Stockpile;
                    }
                }
                if p.weapon.is_some() && self.armed == 0 {
                    self.armed = tick + 1;
                }
                match p.job.code() {
                    8 => self.delivery += 1,
                    9 => self.construction += 1,
                    20 => self.hunt += 1,
                    21 => self.butcher += 1,
                    11 => self.cook += 1,
                    _ => {}
                }
                if p.job.code() != 0 {
                    self.work += 1
                }
            }
            if tick % (1800 * u64::from(k)) == 0 {
                self.game = self.game.max(
                    s.pawns()
                        .iter()
                        .filter(|p| p.faction == Faction::Animal && p.is_alive())
                        .count() as u32,
                );
            }
            let at = 16080 * u64::from(k) + 1;
            if mode == 2 && self.action > 0 && self.action == tick {
                let (x, y) = (self.x, self.y);
                self.spot_result = if s.blueprints().iter().any(|q| (q.x, q.y) == (x, y)) {
                    "plan"
                } else if s.items().iter().any(|q| (q.x, q.y) == (x, y)) {
                    "pile"
                } else if !crate::build::can_place(s.map(), BuildKind::CraftingSpot, x, y) {
                    "terrain"
                } else {
                    "ok"
                };
            }
            if mode == 2 {
                s.step(self.tape.get(&tick).map_or(&[], Vec::as_slice));
            } else if self.site != 0 && tick == 8280 * u64::from(k) + 1 {
                s.step(&[Command::WatchStars { choice: self.site }]);
            } else if mode > 0
                && self.action == 0
                && self.corpse > 0
                && tick >= self.corpse + 120
                && tick % (1800 * u64::from(k)) != 0
            {
                // Une seule décision, sur une case libre hors zones.
                let (x, y) = (0..48)
                    .flat_map(|x| (0..48).map(move |y| (x, y)))
                    .filter(|&(x, y)| {
                        crate::build::can_place(s.map(), BuildKind::CraftingSpot, x, y)
                            && s.map().zone(x, y) == Zone::None
                            && !s.items().iter().any(|q| (q.x, q.y) == (x, y))
                            && !s.blueprints().iter().any(|q| (q.x, q.y) == (x, y))
                    })
                    .min_by_key(|&(x, y)| (crate::map::chebyshev((20, 24), (x, y)), x, y))
                    .unwrap();
                self.spot_result = "ok";
                self.action = tick;
                self.x = x;
                self.y = y;
                let order = Command::Build {
                    kind: BuildKind::CraftingSpot,
                    material: Material::Wood,
                    x0: x as i32,
                    y0: y as i32,
                    x1: x as i32,
                    y1: y as i32,
                };
                self.tape.insert(tick, vec![order.clone()]);
                s.step(&[order]);
            } else if self.site != 0 && tick == at + 180 {
                s.step(&[YES]);
            } else {
                let orders = orders_for(s, k);
                if mode == 1 && !orders.is_empty() {
                    self.tape.insert(tick, orders.clone());
                }
                s.step(&orders);
            }
            let now = s.tick();
            if self.action > 0 && self.action == tick {
                assert_eq!(
                    self.spot_result == "ok",
                    s.blueprints()
                        .iter()
                        .any(|q| q.kind == BuildKind::CraftingSpot)
                );
            }
            if s.map().campfire_count() > 0 && self.meal == 0 {
                let peak = s
                    .items()
                    .iter()
                    .filter(|q| q.kind.is_raw_food() && q.reserved_by.is_none())
                    .map(|q| q.count)
                    .max()
                    .unwrap_or(0);
                self.peak = self.peak.max(peak);
                if peak >= crate::farm::RAW_PER_MEAL {
                    self.eligible += 1;
                    if !s.pawns().iter().any(|p| {
                        p.is_colonist()
                            && p.is_alive()
                            && !p.is_downed()
                            && p.priorities[crate::WorkType::Cook as usize] > 0
                            && matches!(p.job, Job::Idle)
                            && !p.is_tired()
                            && !p.is_hungry()
                    }) {
                        self.busy += 1;
                    }
                }
            }
            if let Some(b) = s
                .blueprints()
                .iter()
                .find(|q| q.kind == BuildKind::Campfire)
            {
                self.accepted = true;
                if b.ready() && self.delivered == 0 {
                    self.delivered = now;
                }
                if s.blueprints()
                    .iter()
                    .any(|q| q.kind == BuildKind::CraftingSpot)
                {
                    self.overlap += 1;
                }
            }
            for p in s.pawns().iter().filter(|p| p.is_colonist() && p.is_alive()) {
                let j = p.id as usize - 1;
                if self.first[j] == 0 && !eating[j] && matches!(p.job, Job::Eat { .. }) {
                    let d = s.kitchen();
                    let jobs = s
                        .pawns()
                        .iter()
                        .filter(|q| q.is_colonist())
                        .map(|q| q.job.code().to_string())
                        .collect::<Vec<_>>()
                        .join("/");
                    let free = s
                        .items()
                        .iter()
                        .filter(|q| q.kind == ItemKind::Meal && q.reserved_by.is_none())
                        .map(|q| q.count)
                        .sum::<u32>();
                    self.start[j] = format!(
                        "{now}:{}:{}:{}:{}:{free}:{jobs}",
                        p.hunger, d[0], d[9], d[7]
                    );
                }
                if p.hunger == 0 {
                    self.zero[j] += 1;
                }
                if p.hunger > before[j].0 {
                    assert_ne!(before[j].1, 0);
                    self.meals[j] += 1;
                    if before[j].1 == ItemKind::Meal as u8 {
                        self.cooked_count += 1;
                    } else {
                        self.raw_count += 1;
                    }
                    if before[j].1 != ItemKind::Meal as u8 && self.raw[j] == 0 {
                        self.raw[j] = now;
                    }
                    if self.first[j] == 0 {
                        self.taken[j] = self.start[j].clone();
                        self.first[j] = now;
                        self.kind[j] = before[j].1;
                        self.stock[j] = before[j].2;
                    }
                    if now > at {
                        self.window[j] += 1;
                    }
                }
            }
            for q in s.items() {
                if q.kind.is_animal_corpse() && self.corpse == 0 {
                    self.corpse = now;
                }
                if q.kind == ItemKind::Wood && self.wood == 0 {
                    self.wood = now;
                }
                if q.kind == ItemKind::Meat && self.meat == 0 {
                    self.meat = now;
                }
                if q.kind == ItemKind::Meal && self.meal == 0 {
                    self.meal = now;
                }
                if q.kind.is_food() && self.stored == 0 && s.map().zone(q.x, q.y) == Zone::Stockpile
                {
                    self.stored = now;
                }
            }
            if self.spot == 0 && s.map().crafting_spot_count() > 0 {
                self.spot = now;
            }
            if self.fire == 0 && s.map().campfire_count() > 0 {
                self.fire = now;
            }
        }
    }
}

#[test]
#[ignore = "Rejeu depuis la fondation, avec et sans poste"]
fn meals() {
    SUPPLY.set(true);
    println!(
        "food,mode,k,biome,seed,site,offer,w1,w2,game,armed,hunt,corpse,action,x,y,wood,spot,butcher,meat,fire,cook,meal,stored,work,alive,hunger,rest,food,stock,wood_left,first1,kind1,stock1,zero1,window1,raw1,meals1,first2,kind2,stock2,zero2,window2,raw2,meals2,first3,kind3,stock3,zero3,window3,raw3,meals3"
    );
    for mode in 0..2 {
        for k in [1, 30] {
            for b in [Biome::Desert, Biome::TemperateForest] {
                for seed in 1..=12 {
                    let mut s = Sim::new_scaled(seed, 48, 48, b, k);
                    let mut trace = Trace::default();
                    let at = 16080 * u64::from(k) + 1;
                    trace.run(&mut s, 8280 * u64::from(k) + 1, k, mode);
                    for site in if mode == 0 && b == Biome::Desert && !s.stars().is_empty() {
                        0..=2
                    } else {
                        0..=0
                    } {
                        let mut t = s.clone();
                        let mut a = trace.clone();
                        a.site = site;
                        a.run(&mut t, at, k, mode);
                        let r = t.stars();
                        let offer = site != 0 && r.len() > 18;
                        a.run(&mut t, at + u64::from(1800 * k.max(2)) + 2400, k, mode);
                        let [alive, hunger, rest, food, ..] = stats(&t);
                        let stock = t.stored_totals();
                        let mut line = format!(
                            "food,{mode},{k},{b:?},{seed},{site},{offer},{},{}",
                            r.get(1).unwrap_or(&0),
                            r.get(2).unwrap_or(&0)
                        );
                        for v in [
                            u64::from(a.game),
                            a.armed,
                            a.hunt,
                            a.corpse,
                            a.action,
                            u64::from(a.x),
                            u64::from(a.y),
                            a.wood,
                            a.spot,
                            a.butcher,
                            a.meat,
                            a.fire,
                            a.cook,
                            a.meal,
                            a.stored,
                            a.work,
                        ] {
                            line += &format!(",{v}");
                        }
                        line += &format!(
                            ",{alive},{hunger},{rest},{food},{},{}",
                            stock[2] + stock[3] + stock[4] + stock[12],
                            stock[0]
                        );
                        for j in 0..3 {
                            line += &format!(
                                ",{},{},{},{},{},{},{}",
                                a.first[j],
                                a.kind[j],
                                a.stock[j],
                                a.zero[j],
                                a.window[j],
                                a.raw[j],
                                a.meals[j]
                            );
                        }
                        println!("{line}");
                    }
                }
            }
        }
    }
}

#[test]
#[ignore = "Comparer les mêmes commandes avec un autre emplacement de feu"]
fn kitchens() {
    SUPPLY.set(true);
    println!(
        "hearth,k,biome,seed,mode,feature,terrain,fx,fy,accepted,delivered,fire,overlap,wood,action,x,y,spot,meat,meal,delivery,build,butcher,cook,work,raw,cooked,alive,hunger,food,stock,wood_left,first1,kind1,zero1,start1,first2,kind2,zero2,start2,first3,kind3,zero3,start3,spot_result,peak,eligible,busy"
    );
    for k in [1, 30] {
        for b in [Biome::Desert, Biome::TemperateForest] {
            for seed in 1..=12 {
                let initial = Sim::new_scaled(seed, 48, 48, b, k);
                let mut a = Trace::default();
                let end = 16080 * u64::from(k) + 1 + u64::from(1800 * k.max(2)) + 2400;
                for mode in [1, 2] {
                    let mut s = initial.clone();
                    let (x, y) = if mode == 1 {
                        (21, 24)
                    } else {
                        let at = s.fire_site((21, 24)).unwrap_or_else(|| {
                            // Vérifier exhaustivement une éventuelle absence sur ces petites cartes.
                            let fallback = (0..48)
                                .flat_map(|x| (0..48).map(move |y| (x, y)))
                                .filter(|&(x, y)| {
                                    crate::build::can_place(s.map(), BuildKind::Campfire, x, y)
                                        && !s.items().iter().any(|q| (q.x, q.y) == (x, y))
                                        && !s.pawns().iter().any(|p| p.tile() == (x, y))
                                        && s.pawns().iter().any(|p| {
                                            p.is_colonist()
                                                && s.colonist_adjacent(p.tile(), (x, y)).is_some()
                                        })
                                })
                                .min_by_key(|&at| (crate::map::chebyshev((21, 24), at), at));
                            if fallback.is_none() {
                                eprintln!("Sans case {b:?} K{k} {seed}");
                            }
                            fallback.unwrap_or((21, 24))
                        });
                        let mut tape = std::mem::take(&mut a.tape);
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
                        (*x0, *y0, *x1, *y1) = (at.0 as i32, at.1 as i32, at.0 as i32, at.1 as i32);
                        a = Trace {
                            tape,
                            action: a.action,
                            x: a.x,
                            y: a.y,
                            ..Trace::default()
                        };
                        at
                    };
                    let mut line = format!(
                        "hearth,{k},{b:?},{seed},{mode},{:?},{:?},{x},{y}",
                        s.map().feature(21, 24),
                        s.map().get(21, 24)
                    );
                    a.run(&mut s, end, k, mode);
                    let [alive, hunger, _, food, ..] = stats(&s);
                    let stock = s.stored_totals();
                    for v in [
                        u64::from(a.accepted),
                        a.delivered,
                        a.fire,
                        a.overlap,
                        a.wood,
                        a.action,
                        u64::from(a.x),
                        u64::from(a.y),
                        a.spot,
                        a.meat,
                        a.meal,
                        a.delivery,
                        a.construction,
                        a.butcher,
                        a.cook,
                        a.work,
                        u64::from(a.raw_count),
                        u64::from(a.cooked_count),
                    ] {
                        line += &format!(",{v}");
                    }
                    line += &format!(
                        ",{alive},{hunger},{food},{},{}",
                        stock[2] + stock[3] + stock[4] + stock[12],
                        stock[0]
                    );
                    for j in 0..3 {
                        line +=
                            &format!(",{},{},{},{}", a.first[j], a.kind[j], a.zero[j], a.taken[j]);
                    }
                    println!(
                        "{line},{},{},{},{}",
                        a.spot_result, a.peak, a.eligible, a.busy
                    );
                }
            }
        }
    }
}

#[test]
fn raw_meat_is_not_held_for_the_fire() {
    SUPPLY.set(true);
    let mut s = Sim::new_scaled(2, 48, 48, Biome::Desert, 1);
    let mut a = Trace::default();
    a.run(&mut s, 5858, 1, 1);
    let before = s.snapshot();
    let d = s.kitchen();
    assert_eq!(d[0], 8);
    assert_eq!(d[7], 2);
    assert_eq!(d[9], 2);
    assert_eq!(d[17], 1); // Le troisième colon part manger.
    assert_eq!(s.snapshot(), before);
    a.run(&mut s, 5997, 1, 1);
    assert_eq!(a.kind[2], ItemKind::Meat as u8);
    assert_eq!(s.kitchen()[17], 0);
    a.run(&mut s, 6332, 1, 1);
    assert_eq!(a.kind[0], ItemKind::Meal as u8);
    assert_eq!(s.kitchen()[13], 2);
}

#[test]
#[ignore = "Trois jours, trois régimes à ordres identiques"]
fn ration_pairs() {
    SUPPLY.set(true);
    println!(
        "pair,k,biome,seed,policy,tick,alive,ground,stock,energy,wood,eating,cooking,work,first1,first2,first3,zero1,zero2,zero3,urgent,urgent_meals,raw,plates,hunger,limited,left,gain,net1,net2,net3,orders,active_ticks"
    );
    for line in include_str!("../../../../../docs/benchmarks/recits/feu-repas.csv")
        .lines()
        .skip(2)
        .step_by(2)
    {
        let row: Vec<_> = line.split(',').collect();
        let col = |i: usize| row[i].parse::<u64>().unwrap();
        let k = col(0) as u32;
        let seed = col(2);
        let b = if row[1] == "Desert" {
            Biome::Desert
        } else {
            Biome::TemperateForest
        };
        let end = if k == 1 { 22081 } else { 538801 };
        let initial = Sim::new_scaled(seed, 48, 48, b, k);
        let mut fixed = Trace::default();
        fixed.run(&mut initial.clone(), end, k, 1);
        let Command::Build { x0, y0, x1, y1, .. } = &mut fixed.tape.get_mut(&0).unwrap()[1] else {
            panic!()
        };
        (*x0, *y0, *x1, *y1) = (col(6) as i32, col(7) as i32, col(6) as i32, col(7) as i32);
        if k == 1 && seed == 2 && b == Biome::TemperateForest {
            forest_trace(&initial, &fixed);
        }
        for policy in ["normal", "early", "shortage"] {
            let mut s = initial.clone();
            let mut changes = Vec::new();
            let mut active_ticks = 0;
            let mut net = [0u64; 3];
            let mut zero = [0u64; 3];
            let mut first = [0u64; 3];
            let (mut urgent, mut emergency, mut raw, mut plates, mut eat, mut cook, mut work) =
                (0, 0, 0, 0, 0, 0, 0);
            for stop in [end, 3 * u64::from(s.ticks_per_day())] {
                while s.tick() < stop {
                    let mut before = [None; 3];
                    for p in s.pawns().iter().filter(|p| p.is_colonist() && p.is_alive()) {
                        match p.job {
                            Job::Eat { item } => {
                                eat += 1;
                                if let Some(q) = s.items().iter().find(|q| q.id == item) {
                                    before[p.id as usize - 1] = Some((p.hunger, q.kind));
                                }
                            }
                            Job::Cook { .. } => cook += 1,
                            Job::Idle | Job::Sleep { .. } => {}
                            _ => work += 1,
                        }
                    }

                    let t = s.tick();
                    let orders = fixed.tape.get(&t).map_or(&[][..], Vec::as_slice);
                    let active = s.ration_active();
                    let change = if policy == "early" && t == 0 {
                        Some(true)
                    } else if policy == "shortage"
                        && t % 60 == 0
                        && (active || before.iter().any(Option::is_some))
                    {
                        match (active, s.ration_advice()[0]) {
                            (false, 1) => Some(true),
                            (true, 2) => Some(false),
                            _ => None,
                        }
                    } else {
                        None
                    };
                    active_ticks += u32::from(change.unwrap_or(active));
                    if let Some(enabled) = change {
                        changes.push(format!("{}{t}", if enabled { "+" } else { "-" }));
                        if let Ok(dir) = std::env::var("RATIONS_DIR") {
                            let name = format!("{b:?}-{seed}-{k}-{t}.bin");
                            std::fs::write(std::path::Path::new(&dir).join(name), s.snapshot())
                                .unwrap();
                        }
                        let mut batch = orders.to_vec();
                        batch.push(Command::Ration { enabled });
                        s.step(&batch);
                    } else {
                        s.step(orders);
                    }

                    for p in s.pawns().iter().filter(|p| p.is_colonist() && p.is_alive()) {
                        let j = p.id as usize - 1;
                        zero[j] += u64::from(p.hunger == 0);
                        urgent += u32::from(p.is_starving());
                        if let Some((h, kind)) = before[j]
                            && p.hunger > h
                        {
                            net[j] += u64::from(p.hunger - h);
                            if first[j] == 0 {
                                first[j] = s.tick();
                            }
                            if kind == ItemKind::Meal {
                                plates += 1;
                            } else {
                                raw += 1;
                            }
                            if h < crate::pawn::STARVING {
                                emergency += 1;
                            }
                        }
                    }
                }
                if policy == "normal" && stop == end {
                    for j in 0..3 {
                        assert_eq!((first[j], zero[j]), (col(31 + j * 4), col(33 + j * 4)));
                    }
                }
                let [alive, hunger, _, ground, ..] = stats(&s);
                let totals = s.stored_totals();
                let stock = totals[2] + totals[3] + totals[4] + totals[12];
                let energy: u64 = s
                    .items()
                    .iter()
                    .map(|q| u64::from(q.kind.nutrition().unwrap_or(0)) * u64::from(q.count))
                    .sum();
                let d = s.rations();
                // Le relevé du banc concerne les colons encore présents au bilan.
                let sum = |j: usize| {
                    d[2..]
                        .chunks_exact(5)
                        .filter(|a| s.pawns().iter().any(|p| p.is_colonist() && p.id == a[0]))
                        .map(|a| a[j])
                        .sum::<u32>()
                };
                let [a, b1, c] = first;
                let [x, y, z] = zero;
                println!(
                    "pair,{k},{b:?},{seed},{policy},{stop},{alive},{ground},{stock},{energy},{},{eat},{cook},{work},{a},{b1},{c},{x},{y},{z},{urgent},{emergency},{raw},{plates},{hunger},{},{},{},{},{},{},{},{active_ticks}",
                    totals[0],
                    sum(1),
                    sum(4),
                    sum(3),
                    net[0],
                    net[1],
                    net[2],
                    changes.join("|")
                );
            }
        }
    }
}

fn forest_trace(initial: &Sim, fixed: &Trace) {
    let mut normal = initial.clone();
    let mut early = initial.clone();
    let mut seen = [false; 4];
    for t in 0..30201 {
        let orders = fixed.tape.get(&t).map_or(&[][..], Vec::as_slice);
        let mut extra = orders.to_vec();
        if t == 0 {
            extra.push(Command::Ration { enabled: true });
        }
        let before = early.clone();
        if t == 5956 {
            println!(
                "trace pile {:?}",
                before.items().iter().find(|q| q.id == 17)
            );
        }
        normal.step(orders);
        early.step(&extra);
        for (j, diff) in [
            normal.items() != early.items(),
            normal.pawns() != early.pawns(),
            normal.rng != early.rng,
            normal
                .pawns()
                .iter()
                .zip(early.pawns())
                .any(|(a, b)| a.job != b.job),
        ]
        .into_iter()
        .enumerate()
        {
            if diff && !seen[j] {
                seen[j] = true;
                println!("trace {} divergence {j}", early.tick());
                if j == 2 {
                    for s in [&normal, &early] {
                        let mut rng = before.rng.clone();
                        let count = (0..100).find(|_| {
                            if rng == s.rng {
                                true
                            } else {
                                rng.next_u32();
                                false
                            }
                        });
                        println!("trace tirages {count:?}");
                    }
                }
                for s in [&before, &normal, &early] {
                    for p in s.pawns().iter().filter(|p| p.is_colonist()) {
                        println!("trace {} {} {} {:?}", s.tick(), p.id, p.hunger, p.job);
                    }
                }
            }
        }
        if [28911, 30201].contains(&early.tick()) {
            for s in [&normal, &before] {
                for p in s.pawns().iter().filter(|p| p.id == 3 || p.id == 55) {
                    println!(
                        "trace {} {} {:?} {:?} {:?} {:?} {}",
                        s.tick(),
                        p.id,
                        p.faction,
                        p.species,
                        p.tile(),
                        p.job,
                        p.blood
                    );
                }
            }
        }
        for p in before.pawns().iter().filter(|p| p.is_colonist()) {
            let q = early.pawns().iter().find(|q| q.id == p.id);
            if q.is_none_or(|q| q.hp < p.hp || q.blood < p.blood) {
                println!(
                    "trace {} id {} hp {} sang {} satiété {} {:?} -> {:?}",
                    early.tick(),
                    p.id,
                    p.hp,
                    p.blood,
                    p.hunger,
                    p.job,
                    q.map(|a| (a.hp, a.blood))
                );
                if q.is_none() {
                    println!("trace {:?}", p.injuries);
                }
            }
        }
    }
}

#[test]
#[ignore = "Mesure des délais sur les mêmes états de combat"]
fn aid_window() {
    SUPPLY.set(true);
    let mut s = Sim::new_scaled(2, 48, 48, Biome::TemperateForest, 1);
    let mut fixed = Trace::default();
    fixed.run(&mut s.clone(), 22081, 1, 1);
    let start = fixed.tape.get_mut(&0).unwrap();
    let Command::Build { x0, y0, x1, y1, .. } = &mut start[1] else {
        panic!()
    };
    (*x0, *y0, *x1, *y1) = (21, 24, 21, 24);
    start.push(Command::Ration { enabled: true });
    for t in 0..28911 {
        s.step(fixed.tape.get(&t).map_or(&[], Vec::as_slice));
    }
    compare_aid(s, 3, "camp");
    for seed in [2, 3, 30, 4, 5, 6, 7, 8, 9, 10, 11, 12] {
        let mut s = Sim::new_in_biome(
            seed,
            64,
            64,
            if seed == 30 {
                Biome::Desert
            } else {
                Biome::TemperateForest
            },
        );
        s.step(&[Command::TriggerRaid]);
        while s.tick() < 4000 {
            s.step(&[]);
            if let Some(id) = s
                .pawns()
                .iter()
                .find(|p| p.is_colonist() && p.is_bleeding())
                .map(|p| p.id)
            {
                compare_aid(s, id, &seed.to_string());
                break;
            }
        }
    }
}

fn compare_aid(mut s: Sim, id: u32, label: &str) {
    replacements(s.clone(), id, label);
    println!("{label} départ {} patient {id}", s.tick());
    let mut last = None;
    for dt in 0..=1800 {
        let Some(p) = s.pawns().iter().find(|p| p.id == id) else {
            println!("{label} mort +{dt}");
            break;
        };
        let row = s.first_aid(id);
        let state = (
            p.blood,
            p.bleed_rate(),
            p.is_downed(),
            row.get(2).copied(),
            row.get(4).copied(),
        );
        let sample = matches!(
            dt,
            0 | 60 | 120 | 180 | 300 | 600 | 653 | 900 | 959 | 960 | 1200
        );
        if sample || last != Some(state) {
            println!("{label} +{dt} {:?} {state:?} {:?}", p.tile(), row.get(3));
            last = Some(state);
        }
        if sample && p.is_bleeding() {
            if let Ok(dir) = std::env::var("AID_DIR") {
                std::fs::write(format!("{dir}/{label}-{dt}.bin"), s.snapshot()).unwrap();
            }
            let mut k = 4;
            while k < row.len() && (row[2] != 3 || k == 4) {
                let mut t = Sim::restore(&s.snapshot()).unwrap();
                let mut stop = None;
                let mut end = None;
                for d in 1..=1800 {
                    if d == 1 && row[2] == 1 {
                        t.step(&[Command::FirstAid {
                            serial: row[0],
                            seen: row[1],
                            patient: id,
                            helper: row[k],
                            job: row[k + 1] as u8,
                            cancel: false,
                        }]);
                    } else {
                        t.step(&[])
                    }
                    if let Some(q) = t.pawns().iter().find(|q| q.id == id) {
                        if !q.is_bleeding() && stop.is_none() {
                            let medic = t
                                .pawns()
                                .iter()
                                .find(|h| matches!(h.job,Job::Tend{target,..} if target==id))
                                .map(|h| h.id);
                            stop = Some((d, medic))
                        }
                    } else {
                        end = Some(d);
                        break;
                    }
                }
                if label == "camp" && row[2] == 1 {
                    println!("{:?}", t.story_notes());
                }
                println!(
                    "{label} +{dt} candidat {:?} arrêt {stop:?} mort {end:?}",
                    &row[k..k + 9]
                );
                k += usize::from(row[2] == 3) + 9 + 2 * row[k + 8] as usize;
            }
        }
        s.step(&[]);
    }
}

// Laisser avancer le triage et ne bifurquer que sur une offre effective.
fn replacements(mut s: Sim, id: u32, label: &str) {
    let mut open = None;
    for dt in 0..=1800 {
        let row = s.first_aid(id);
        let mut k = 4;
        if row.get(2) == Some(&3) && row.len() > 13 {
            k += 10 + 2 * row[12] as usize;
            while k < row.len() && row[k + 9] != 0 {
                k += 10 + 2 * row[k + 8] as usize;
            }
        }
        let offered = k > 4 && k < row.len();
        if offered && open.is_none() {
            open = Some(dt)
        }
        if !offered || dt == 1800 {
            if let Some(start) = open.take() {
                let end = dt + i32::from(offered);
                println!("fenêtre {label} {start}..{end}");
            }
        }
        if offered
            && matches!(
                dt,
                30 | 60 | 120 | 180 | 240 | 300 | 600 | 750 | 1050 | 1200
            )
        {
            let helper = row[k];
            let order = Command::ReplaceMedic {
                serial: row[0],
                seen: row[1],
                patient: id,
                owner: row[4],
                helper,
                job: row[k + 1] as u8,
                delay: row[k + 6],
                danger: row[k + 4],
            };
            for orders in [&[][..], std::slice::from_ref(&order)] {
                let mut t = Sim::restore(&s.snapshot()).unwrap();
                let mut stop = None;
                let mut compression = None;
                let mut cost = 0;
                let mut lost = 0;
                let mut previous = None;
                for d in 1..=1800 {
                    t.step(if d == 1 { orders } else { &[] });
                    let medic = t
                        .pawns()
                        .iter()
                        .find(|h| matches!(h.job,Job::Tend{target,..} if target==id))
                        .map(|h| h.id);
                    if compression.is_none() && t.pawns().iter().any(|h| matches!(h.job, Job::Tend {target, progress} if target == id && progress >= crate::health::HEMOSTASIS_TICKS * 100)) {
                        compression = Some(d);
                    }
                    cost += u32::from(medic.is_some());
                    if let Some(q) = t.pawns().iter().find(|p| p.id == id) {
                        if !q.is_bleeding() && stop.is_none() {
                            stop = Some((d, medic))
                        }
                        if previous.is_some() && previous != medic && q.needs_tending() {
                            lost += 1;
                        }
                    }
                    previous = medic;
                }
                let alive = [id, helper, row[4]]
                    .map(|x| t.pawns().iter().any(|p| p.id == x && p.is_alive()));
                let notes = t
                    .story_notes()
                    .into_iter()
                    .filter(|n| n.contains("interrompu") || n.contains("saignement arrêté"))
                    .collect::<Vec<_>>();
                println!(
                    "paire {label} +{dt} {}>{helper} {}>{} ordre={} arrêt={stop:?} compression={compression:?} ruptures={lost} coût={cost} vie={alive:?} {notes:?}",
                    row[4],
                    row[10],
                    row[k + 6],
                    orders.len()
                );
            }
        }
        s.step(&[]);
    }
}

#[test]
#[ignore = "Comparer pas à pas les quatre branches du raid en forêt 4"]
fn forest_four() {
    let mut scene = Sim::new_in_biome(4, 64, 64, Biome::TemperateForest);
    scene.step(&[Command::TriggerRaid]);
    for reaction in [30, 60] {
        while scene.tick() < 1125 + reaction {
            scene.step(&[]);
        }
        let bytes = scene.snapshot();
        if let Ok(dir) = std::env::var("AID_DIR") {
            std::fs::write(format!("{dir}/forest4-{reaction}.bin"), &bytes).unwrap();
        }
        let r = scene.first_aid(1);
        let k = 14 + 2 * r[12] as usize;
        assert_eq!((r[4], r[k], r[k + 9]), (3, 2, 0));
        println!(
            "+{reaction} titulaire {:?}, candidat {:?}, perte {}",
            &r[4..14],
            &r[k..k + 10],
            r[3]
        );
        let order = Command::ReplaceMedic {
            serial: r[0],
            seen: r[1],
            patient: 1,
            owner: 3,
            helper: 2,
            job: r[k + 1] as u8,
            delay: r[k + 6],
            danger: r[k + 4],
        };
        for orders in [&[][..], std::slice::from_ref(&order)] {
            let mut s = Sim::restore(&bytes).unwrap();
            let mut last = None;
            let mut stop = None;
            let resume = if reaction == 30 { 258 } else { 337 };
            for d in 0..=1800 {
                let v = s.pawns().iter().find(|p| p.id == 1).expect("Victor vivant");
                let helpers = s
                    .pawns()
                    .iter()
                    .filter(|p| {
                        matches!(
                            p.job,
                            Job::Tend { target: 1, .. } | Job::Rescue { target: 1, .. }
                        )
                    })
                    .collect::<Vec<_>>();
                assert!(helpers.len() <= 1);
                let medic = helpers.first().map(|p| p.id);
                if d == 1 {
                    assert_eq!(medic, Some(if orders.is_empty() { 3 } else { 2 }));
                }
                if !orders.is_empty() {
                    if d > 0 && d < resume {
                        assert_eq!(medic, Some(2));
                    } else if d == resume {
                        assert_eq!(medic, Some(3));
                    }
                    if reaction == 60 && d == 780 {
                        assert_eq!((s.tick(), v.blood, v.bleed_rate()), (1965, 146, 0));
                        assert_eq!(medic, Some(3));
                    }
                }
                let row = s.first_aid(1);
                let state = (
                    v.hp,
                    v.blood,
                    v.bleed_rate(),
                    v.is_downed(),
                    medic,
                    row.get(2).copied(),
                );
                if last != Some(state) || matches!(d, 1 | 617 | 780) {
                    let actors = s
                        .pawns()
                        .iter()
                        .filter(|p| p.is_colonist() || p.is_raider_like())
                        .map(|p| (p.id, p.tile(), p.job.code()))
                        .collect::<Vec<_>>();
                    println!(
                        "trace +{reaction}/{} {d} {state:?} {actors:?}",
                        orders.len()
                    );
                    last = Some(state);
                }
                if !v.is_bleeding() {
                    stop = Some(d);
                    break;
                }
                s.step(if d == 0 { orders } else { &[] });
            }
            assert_eq!(
                stop,
                Some(match (reaction, orders.is_empty()) {
                    (30, true) => 838,
                    (30, false) => 836,
                    (60, true) => 808,
                    (60, false) => 780,
                    _ => unreachable!(),
                })
            );
            println!(
                "bilan +{reaction}/{} {stop:?} {:?}",
                orders.len(),
                s.story_notes()
            );
        }
    }
}
