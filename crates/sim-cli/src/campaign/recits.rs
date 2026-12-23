//! Comparaison appariée, mêmes décisions de gestion et mêmes dates de consultation.
use super::*;

pub fn run() -> u8 {
    println!(
        "biome,seed,policy,ms,opened,repeats5,unique,mean_gap,answered,delivered,s1,s2,s4,s5,s7,s8,alive,deaths,person_days10,gift_food10,gift_wood,gift_stone,gift_gear,gift_value,stock_food10,stock_wood,stock_stone,stock_value,work_ticks,memories,gear_value,paid_wood,paid_leather,hash"
    );
    for seed in 1..=4 {
        for biome in [Biome::TemperateForest, Biome::Desert, Biome::Tundra] {
            for policy in ["none", "all", "select"] {
                play(seed, biome, policy);
            }
        }
    }
    0
}

fn value(stock: &[u32; ItemKind::COUNT]) -> u32 {
    stock
        .iter()
        .enumerate()
        .map(|(i, n)| n * ItemKind::from_u8(i as u8).wealth_value())
        .sum()
}

// Même classement pour tous. Seul le seuil d'acceptation change.
fn decide(s: &Sim, page: u8, count: u32, policy: &str) -> Option<u8> {
    let stock = s.stored_totals();
    (0..2)
        .filter_map(|c| {
            if Sim::story_cost(page, c).is_some_and(|(k, n)| stock[k as usize] < n) {
                return None;
            }
            let (kind, n, _) = Sim::story_offer(page, c).unwrap();
            let need = if kind.is_food() && food_days_tenths(&stock, count) < 10 {
                4
            } else if kind == ItemKind::Wood && stock[0] < 20 {
                3
            } else if kind == ItemKind::Stone && stock[1] < 10 {
                2
            } else if (kind.is_weapon() || kind.is_apparel())
                && s.pawns().iter().any(|p| {
                    p.is_colonist()
                        && p.is_alive()
                        && if kind.is_weapon() {
                            p.weapon.is_none()
                        } else {
                            p.apparel.is_none()
                        }
                })
            {
                1
            } else {
                0
            };
            (policy == "all" || (policy == "select" && need > 0))
                .then_some(((need, n * kind.wealth_value(), std::cmp::Reverse(c)), c))
        })
        .max()
        .map(|(_, choice)| choice)
}

fn play(seed: u64, biome: Biome, policy: &str) {
    let mut s = Sim::new_scaled(seed, 48, 48, biome, 30);
    let enclosure = starting_center(&s).and_then(|at| choose_enclosure(&s, at));
    let day = u64::from(s.ticks_per_day());
    let mut work = 0u64;
    let (mut wood, mut leather) = (0u32, 0u32);
    let mut last = None;
    let mut pages = Vec::new();
    let mut hits = [0; 31];
    let (mut repeats, mut replies, mut delivered, mut deaths, mut population) = (0, 0, 0, 0, 0u64);
    let mut gifts = [0; ItemKind::COUNT];
    let mut opened = None;
    let mut first = 0;
    let mut end = 0;
    let mut handled = 0;
    let now = Instant::now();
    for tick in 0..day * 8 {
        if tick % PLAN_INTERVAL == 0 {
            let mut cmds = plan(&s, enclosure);
            let count = colonist_ids(&s).len() as u32;
            // Temps affecté au transport et à une sélection de travaux, trajets
            // inclus. Hors coupe et extraction (les matériaux sont comptés à part).
            work += s
                .pawns()
                .iter()
                .filter(|p| {
                    p.is_colonist()
                        && p.is_alive()
                        && matches!(p.job.code(), 4 | 5 | 8..=11 | 18 | 20 | 21 | 24 | 28..=30)
                })
                .count() as u64
                * PLAN_INTERVAL;
            population += u64::from(count) * PLAN_INTERVAL;
            if let (Some(page), Some(number)) = (opened, s.story().first()) {
                let serial = number.parse::<u32>().unwrap();
                if serial != handled {
                    handled = serial;

                    if let Some(choice) = decide(&s, page, count, policy) {
                        cmds.push(Command::ChooseStory { serial, choice });
                    }
                }
            }
            s.step(&cmds);
        } else {
            s.step(&[])
        }
        if s.events().last().map(|e| e.seq) == last {
            continue;
        }
        for e in s.events().iter().rev().take_while(|e| e.tick == tick) {
            let id = (e.arg & 255) as u8;
            // La dispute et le contrat ne sont pas des livraisons du catalogue.
            if Sim::story_offer(id, 0).is_none()
                && matches!(
                    e.kind,
                    EventKind::StoryOpened | EventKind::StoryChosen | EventKind::StorySettled
                )
            {
                continue;
            }
            match e.kind {
                EventKind::StoryOpened => {
                    opened = Some(id);
                    if pages.is_empty() {
                        first = tick
                    }
                    end = tick;
                    hits[id as usize] += 1;
                    if pages.iter().rev().take(5).any(|&p| p == id) {
                        repeats += 1
                    }
                    pages.push(id);
                }
                EventKind::StoryChosen => {
                    replies += 1;
                    match Sim::story_cost(id, ((e.arg >> 8) - 1) as u8) {
                        Some((ItemKind::Wood, n)) => wood += n,
                        Some((ItemKind::Leather, n)) => leather += n,
                        _ => {}
                    }
                }
                EventKind::StorySettled => {
                    opened = None;
                    let outcome = ((e.arg >> 8) & 255) as u8;
                    if outcome > 0 {
                        let (kind, n, _) = Sim::story_offer(id, outcome - 1).unwrap();
                        gifts[kind as usize] += n;
                        delivered += 1;
                    }
                }
                EventKind::ColonistDied => deaths += 1,
                _ => {}
            }
        }
        last = s.events().last().map(|e| e.seq);
    }
    let stock = s.stored_totals();
    let memories = s
        .story_notes()
        .chunks_exact(2)
        .filter(|pair| pair[0].starts_with('p'))
        .count();
    let gear_value: u32 = gifts
        .iter()
        .enumerate()
        .map(|(i, n)| {
            let k = ItemKind::from_u8(i as u8);
            if k.is_weapon() || k.is_apparel() {
                n * k.wealth_value()
            } else {
                0
            }
        })
        .sum();
    let gear: u32 = gifts
        .iter()
        .enumerate()
        .filter(|(i, _)| {
            let k = ItemKind::from_u8(*i as u8);
            k.is_weapon() || k.is_apparel()
        })
        .map(|(_, n)| n)
        .sum();
    println!(
        "{biome:?},{seed},{policy},{},{},{repeats},{},{},{replies},{delivered},{},{},{},{},{},{},{},{deaths},{},{},{},{},{gear},{},{},{},{},{},{work},{memories},{gear_value},{wood},{leather},{:016x}",
        now.elapsed().as_millis(),
        pages.len(),
        hits.iter().filter(|&&n| n > 0).count(),
        (end - first) / (pages.len().max(2) as u64 - 1),
        hits[1],
        hits[2],
        hits[4],
        hits[5],
        hits[7],
        hits[8],
        colonist_ids(&s).len(),
        population * 10 / day,
        food_days_tenths(&gifts, 1),
        gifts[0],
        gifts[1],
        value(&gifts),
        food_days_tenths(&stock, 1),
        stock[0],
        stock[1],
        value(&stock),
        s.state_hash()
    );
}

#[test]
fn same_bow_different_priorities() {
    // Même témoin, six bois et deux options accessibles dans les deux cas.
    let mut s = Sim::restore(include_bytes!("../../../sim/tests/fixtures/bow-v8.bin")).unwrap();
    let count = colonist_ids(&s).len() as u32;
    for policy in ["all", "select"] {
        assert_eq!(decide(&s, 13, count, policy), Some(1)); // réserve de pierre vide
    }
    s.spawn_item(ItemKind::Stone, 10, 33, 19);
    for policy in ["all", "select"] {
        assert_eq!(decide(&s, 13, count, policy), Some(0)); // des colons encore désarmés
    }
    assert_eq!(decide(&s, 13, count, "none"), None);
    // Le théâtre propose du cuir ou du bois, deux ressources déjà abondantes.
    s.spawn_item(ItemKind::Wood, 20, 33, 19);
    s.spawn_item(ItemKind::Leather, 20, 33, 19);
    assert_eq!(decide(&s, 10, count, "select"), None);
    assert_eq!(decide(&s, 10, count, "all"), Some(0));
}

// Toutes les ouvertures du directeur, y compris les disputes et Basile.
// Alterner les côtés par numéro de page, sans optimiser selon le gain.
pub fn director() -> u8 {
    let consult = std::env::var_os("ACCES").is_some();
    println!(
        "biome,k,days,seed,ms,opened,distinct,repeats5,left,right,delivered,alive,food10,wood,stone,value,pages,hash,checkpoints,raids,fires,down,deaths,crises,hungry,free,stored,intake,busy,fast,slow,meals,urgent,delay,max_delay,checks,blocked,weak,reserved,access_us"
    );
    let output = std::env::var_os("CARNET_DIR").map(std::path::PathBuf::from);
    let mut exported = std::collections::BTreeSet::new();
    for (k, days, seeds) in [
        (1, 8, 32),
        (
            30,
            3,
            if std::env::var_os("PENURIE").is_some() {
                4
            } else {
                12
            },
        ),
    ] {
        for biome in [Biome::Desert, Biome::TemperateForest] {
            for seed in 1..=seeds {
                let trace = std::env::var("TRACE_ACCESS").ok();
                if let Some(filter) = &trace {
                    if filter != &format!("{biome:?}-{k}-{seed}") {
                        continue;
                    }
                }
                let mut s = Sim::new_scaled(seed, 48, 48, biome, k);
                let enclosure = starting_center(&s).and_then(|at| choose_enclosure(&s, at));
                let mut pages = Vec::new();
                let mut seen = std::collections::BTreeSet::new();
                let mut replies = [0; 2];
                let mut repeats = 0;
                let mut delivered = 0;
                let mut last = None;
                let mut handled = None;
                let mut checkpoints = Vec::new();
                let (mut hungry, mut free, mut stored, mut busy, mut fast, mut slow) =
                    (0, 0u64, 0u64, 0, 0, 0);
                let mut history = Vec::<(u32, u32, Option<u64>)>::new();
                let (mut meals, mut urgent, mut delay, mut max_delay) = (0, 0, 0, 0);
                let (mut checks, mut blocked, mut weak, mut reserved, mut access_us) =
                    (0, 0, 0, 0, 0);
                let (mut raids, mut fires, mut down, mut deaths, mut crises) = (0, 0, 0, 0, 0);
                let mut audit = std::env::var_os("PASSAGES").map(|_| passage::Audit::default());
                let measure = std::env::var_os("POST_AUDIT").is_some();
                let redirect = std::env::var_os("POST_MOVE").is_some();
                let (start, site, builder) = if biome == Biome::Desert {
                    (94020, 240, 3)
                } else {
                    (10420, 43, 1)
                };
                let mut metrics = passage::Work::default();
                let cancel = std::env::var_os("CANCEL_BENCH").is_some()
                    && trace.as_deref() == Some("Desert-1-28");
                let mut prev = String::new();
                let mut log = trace.map(|_| AccessLog::new());
                let now = Instant::now();
                // Un intervalle supplémentaire en option pour suivre la dernière réservation.
                let extra = if log.is_some() && std::env::var_os("ACCESS_EXTRA").is_some() {
                    PLAN_INTERVAL
                } else {
                    0
                };
                for tick in 0..u64::from(s.ticks_per_day()) * days + extra {
                    if let Some(a) = &mut audit {
                        a.record(&s, tick);
                    }
                    if let Some(log) = &mut log {
                        log.record(&s, tick);
                        if audit.is_some() {
                            passage::trace(&s, tick, &mut prev);
                        }
                    }
                    if measure && tick >= start {
                        metrics.sample(&s, tick, site, builder);
                    }
                    if tick % PLAN_INTERVAL == 0 {
                        if consult {
                            let start = Instant::now();
                            for p in s
                                .pawns()
                                .iter()
                                .filter(|p| p.is_colonist() && p.is_alive() && p.is_hungry())
                            {
                                checks += 1;
                                let mut free = 0u64;
                                let mut available = 0u64;
                                let mut value = 0u64;
                                let mut held = 0u64;
                                for r in s.food_access(p.id).chunks_exact(9) {
                                    if r[6] == u32::MAX {
                                        free += u64::from(r[4])
                                    }
                                    held += u64::from(r[4] - r[7]);
                                    if r[8] == 1 {
                                        available += u64::from(r[7]);
                                        value += u64::from(r[7]) * u64::from(r[5]);
                                    }
                                }
                                blocked += u32::from(free >= 6 && available == 0);
                                weak += u32::from(free >= 6 && available > 0 && value < 900_000);
                                reserved += u32::from(held > 0 && available == 0);
                            }
                            access_us += start.elapsed().as_micros();
                        }
                        hungry += u32::from(
                            s.pawns()
                                .iter()
                                .any(|p| p.is_colonist() && p.is_alive() && p.is_starving()),
                        );
                        free += s
                            .items()
                            .iter()
                            .filter(|v| v.kind.is_food() && v.reserved_by.is_none())
                            .map(|v| u64::from(v.count))
                            .sum::<u64>();
                        stored += u64::from(food_days_tenths(&s.stored_totals(), 1));
                        let mut commands = plan(&s, enclosure);
                        let story = s.story();
                        if let Some(serial) = story.first().and_then(|v| v.parse::<u32>().ok()) {
                            if handled != Some(serial) && story[6].is_empty() {
                                handled = Some(serial);
                                let mut choice = ((seed + u64::from(serial)) % 2) as u8;
                                if story
                                    .get(11 + choice as usize)
                                    .is_some_and(|v| !v.is_empty())
                                {
                                    choice = 1 - choice;
                                }
                                commands.push(Command::ChooseStory { serial, choice });
                            }
                        }
                        if let Some(log) = &log {
                            if tick == log.start {
                                std::fs::write("target/access.bin", s.snapshot()).unwrap();
                                if let Some((x, y)) = log.mine {
                                    commands.push(Command::Designate {
                                        kind: Designation::Mine,
                                        x0: x as i32,
                                        x1: x as i32,
                                        y0: y as i32,
                                        y1: y as i32,
                                    });
                                }
                            }
                        }
                        s.step(&commands);
                    } else if redirect && tick == start + 121 {
                        let data = s.build_post(site, builder);
                        eprintln!("poste {tick} {data:?}");
                        assert_eq!(data[0], 0);
                        s.step(&[Command::SecureBuild {
                            plan: site,
                            pawn: builder,
                            post: Some((data[1], data[2])),
                        }]);
                    } else if cancel && tick == 94020 {
                        s.step(&[Command::SecureBuild {
                            plan: site,
                            pawn: builder,
                            post: None,
                        }]);
                    } else {
                        s.step(&[]);
                    }
                    // Une prise par colon et par tick de hausse réelle, toutes sources.
                    for p in s.pawns().iter().filter(|p| p.is_colonist() && p.is_alive()) {
                        if let Some((_, previous, since)) = history.iter_mut().find(|r| r.0 == p.id)
                        {
                            if p.hunger > *previous {
                                if audit.is_some() && log.is_some() && tick >= 94000 {
                                    eprintln!(
                                        "repas {} {} {:?} {}",
                                        tick + 1,
                                        p.id,
                                        p.tile(),
                                        p.hunger
                                    );
                                }
                                meals += 1;
                                if let Some(t) = since.take() {
                                    urgent += 1;
                                    delay += tick - t;
                                    max_delay = max_delay.max(tick - t);
                                }
                            }
                            if p.is_starving() {
                                since.get_or_insert(tick);
                            }
                            *previous = p.hunger;
                        } else {
                            history.push((p.id, p.hunger, p.is_starving().then_some(tick)));
                        }
                    }
                    busy += u32::from(s.pawns().iter().any(|p| p.job.code() == 48));
                    if last == s.events().last().map(|e| e.seq) {
                        continue;
                    }
                    for e in s.events().iter().filter(|e| e.tick == tick) {
                        let page = (e.arg & 255) as u8;
                        let branch = (e.arg >> 8) & 255;
                        match e.kind {
                            EventKind::StoryOpened => {
                                // Un retour de Basile conserve le numéro 21 dans le journal.
                                let returning = page == 21 && s.contract_serial().is_some();
                                let stock = s.stored_totals();
                                checkpoints.push(format!(
                                    "{tick}:{}:{raids}:{fires}:{down}:{deaths}:{crises}:{}:{}:{}:{}:{}:{}",
                                    u8::from(returning),
                                    colonist_ids(&s).len(),
                                    food_days_tenths(&stock, 1),
                                    stock[0],
                                    stock[1],
                                    value(&stock),
                                    now.elapsed().as_millis()
                                ));
                                if pages.iter().rev().take(5).any(|p| *p == page) {
                                    repeats += 1;
                                }
                                if let Some(dir) = &output {
                                    if k == 1 && seed <= 4 {
                                        std::fs::write(
                                            dir.join(format!(
                                                "{biome:?}-{seed}-{}.bin",
                                                pages.len() + 1
                                            )),
                                            s.snapshot(),
                                        )
                                        .expect("export de la page");
                                    }
                                    if matches!(page, 31 | 32) {
                                        let prefix = if page == 31 { "cache" } else { "reserve" };
                                        std::fs::write(
                                            dir.join(format!(
                                                "{prefix}-{biome:?}-{k}-{seed}-{tick}.bin"
                                            )),
                                            s.snapshot(),
                                        )
                                        .unwrap();
                                    }
                                    if page >= 28 && exported.insert(page) {
                                        std::fs::write(
                                            dir.join(format!("camp-{page}.bin")),
                                            s.snapshot(),
                                        )
                                        .expect("export du carnet");
                                    }
                                }
                                pages.push(page);
                                seen.insert(page);
                            }
                            EventKind::Raid => raids += 1,
                            EventKind::FireStarted => fires += 1,
                            EventKind::ColonistDowned => down += 1,
                            EventKind::ColonistDied => deaths += 1,
                            EventKind::Illness | EventKind::ColdSnap | EventKind::Heatwave => {
                                crises += 1
                            }
                            EventKind::StoryChosen if (1..=2).contains(&branch) => {
                                replies[branch as usize - 1] += 1
                            }
                            EventKind::StorySettled if branch > 0 => {
                                delivered += 1;
                                fast += u32::from(page == 31 && branch == 1);
                                slow += u32::from(page == 31 && branch == 2);
                            }
                            _ => {}
                        }
                    }
                    last = s.events().last().map(|e| e.seq);
                }
                if let Some(a) = audit {
                    a.summary(&format!("{biome:?}-{k}-{seed}"));
                }
                let stock = s.stored_totals();
                println!(
                    "{biome:?},{k},{days},{seed},{},{},{},{repeats},{},{},{delivered},{},{},{},{},{},{},{:016x},{},{raids},{fires},{down},{deaths},{crises},{hungry},{free},{stored},{},{busy},{fast},{slow},{meals},{urgent},{delay},{max_delay},{checks},{blocked},{weak},{reserved},{access_us}",
                    now.elapsed().as_millis(),
                    pages.len(),
                    seen.len(),
                    replies[0],
                    replies[1],
                    colonist_ids(&s).len(),
                    food_days_tenths(&stock, 1),
                    stock[0],
                    stock[1],
                    value(&stock),
                    pages
                        .iter()
                        .map(u8::to_string)
                        .collect::<Vec<_>>()
                        .join("-"),
                    s.state_hash(),
                    checkpoints.join("-"),
                    s.nutrition_taken.get()
                );
            }
        }
    }
    0
}

// Instrumentation facultative de carnet. Le point de départ est un tour
// de planification. La case supplémentaire est choisie par l'expérimentateur.
struct AccessLog {
    pawn: u32,
    start: u64,
    mine: Option<(u32, u32)>,
    previous: String,
    hunger: u32,
    file: std::fs::File,
}

impl AccessLog {
    fn new() -> Self {
        let start = std::env::var("ACCESS_TICK").unwrap().parse().unwrap();
        assert_eq!(start % PLAN_INTERVAL, 0);
        Self {
            pawn: std::env::var("ACCESS_PAWN").unwrap().parse().unwrap(),
            start,
            mine: std::env::var("ACCESS_MINE").ok().map(|s| {
                let (x, y) = s.split_once(',').unwrap();
                (x.parse().unwrap(), y.parse().unwrap())
            }),
            previous: String::new(),
            hunger: u32::MAX,
            file: std::fs::File::create("target/access.log").unwrap(),
        }
    }
    fn record(&mut self, s: &Sim, t: u64) {
        use std::io::Write;
        if t + PLAN_INTERVAL < self.start {
            return;
        }
        let Some(p) = s.pawns().iter().find(|p| p.id == self.pawn) else {
            return;
        };
        let plan = s.meal_plan(p.id);
        let access = s.food_access(p.id);
        let reachable = access.chunks_exact(9).any(|r| r[7] > 0 && r[8] == 1);
        let worker = self.mine.and_then(|(u, v)| {
            s.pawns().iter().find_map(|q| match q.job {
                sim::Job::Work { x, y, .. } if (x, y) == (u, v) => Some(q.id),
                _ => None,
            })
        });
        let line = format!(
            "{} {:?} {} {} {} {} {} {:?}",
            p.id,
            p.tile(),
            p.job.code(),
            p.is_hungry(),
            p.is_starving(),
            p.hunger == 0,
            reachable,
            worker
        );
        if self.previous != line || t % PLAN_INTERVAL == 0 || p.hunger > self.hunger {
            writeln!(
                self.file,
                "{t} {} {line} {:?} {plan:?} {access:?}",
                p.hunger, p.job
            )
            .unwrap();
            self.previous = line;
        }
        self.hunger = p.hunger;
    }
}
