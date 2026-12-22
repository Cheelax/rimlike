//! Même joueur que campaign, témoin sans ordres et bifurcations depuis la page.
use super::*;

const LIMIT: u64 = 120000;
const FOLLOW: u64 = 72000;

#[derive(Clone, Copy, PartialEq)]
enum Strategy {
    Idle,
    Campaign,
    Hearth,
    Pause,
    Adaptive,
}

fn orders(s: &Sim, strategy: Strategy, enclosure: Option<Enclosure>) -> Vec<Command> {
    let mut cmds = if strategy != Strategy::Idle && s.tick() % PLAN_INTERVAL == 0 {
        plan(s, enclosure)
    } else {
        Vec::new()
    };
    if matches!(
        strategy,
        Strategy::Hearth | Strategy::Pause | Strategy::Adaptive
    ) && s.tick() % (PLAN_INTERVAL * HARVEST_EVERY) == 0
        && s.map().campfire_count() > 0
    {
        let reserve = food_days_tenths(&s.stored_totals(), colonist_ids(s).len() as u32);
        if reserve < TRADE_FOOD_DAYS * 10 {
            return cmds;
        }
        let mode = if strategy == Strategy::Adaptive {
            adaptive(s, reserve)
        } else {
            strategy
        };
        if mode != Strategy::Campaign {
            limit_harvest(&mut cmds, s, mode);
        }
    }
    cmds
}

// Expérience du joueur uniquement. Ne pas étendre le périmètre pendant
// une crise, sauf si le seuil de secours de trois jours est déjà franchi.
fn adaptive(s: &Sim, reserve: u32) -> Strategy {
    if s.map().fire_count() > 0
        || s.raid_status()[1] > 0
        || s.pawns()
            .iter()
            .any(|p| p.is_colonist() && p.is_alive() && (p.is_downed() || p.sick))
    {
        return Strategy::Hearth;
    }
    if reserve < 60
        || s.pawns()
            .iter()
            .any(|p| p.is_colonist() && p.is_alive() && p.is_hungry())
    {
        Strategy::Campaign
    } else {
        Strategy::Hearth
    }
}

fn advance(s: &mut Sim, strategy: Strategy, enclosure: Option<Enclosure>, answer: Option<Command>) {
    let mut cmds = orders(s, strategy, enclosure);
    cmds.extend(answer);
    s.step(&cmds);
}

/// Seul le nouvel ordre de cueillette change. Le joueur laisse finir les
/// travaux déjà lancés. Le témoin Pause omet cet ordre à réserves égales.
fn limit_harvest(cmds: &mut Vec<Command>, s: &Sim, strategy: Strategy) {
    let map = s.map();
    let Some(index) = map
        .features()
        .iter()
        .position(|&v| v == Feature::Campfire as u8)
    else {
        return;
    };
    let x = (index as u32 % map.width()) as i32;
    let y = (index as u32 / map.width()) as i32;
    cmds.retain_mut(|c| {
        let Command::Designate {
            kind: Designation::Harvest,
            x0,
            y0,
            x1,
            y1,
        } = c
        else {
            return true;
        };
        *x0 = (*x0).max(x - 5);
        *x1 = (*x1).min(x + 5);
        *y0 = (*y0).max(y - 5);
        *y1 = (*y1).min(y + 5);
        strategy == Strategy::Hearth && *x0 <= *x1 && *y0 <= *y1
    });
}

fn follow(s: &Sim, strategy: Strategy, enclosure: Option<Enclosure>, choice: u8) -> String {
    let mut t = Sim::restore(&s.snapshot()).unwrap();
    let serial = s.story()[0].parse().unwrap();
    let ids: Vec<u32> = s
        .story_notes()
        .chunks_exact(2)
        .filter_map(|pair| pair[0].strip_prefix('p')?.parse().ok())
        .collect();
    assert_eq!(ids.len(), 2);
    let mut settled = 0;
    let mut chat = 0;
    let mut lost = 0;
    let mut near = 0;
    let mut free = 0;
    let mut starts = 0;
    let mut together = false;
    for dt in 1..=FOLLOW {
        advance(
            &mut t,
            strategy,
            enclosure,
            (dt == 1).then_some(Command::ChooseStory { serial, choice }),
        );
        let get = |id| t.pawns().iter().find(|p| p.id == id && p.is_alive());
        let (Some(a), Some(b)) = (get(ids[0]), get(ids[1])) else {
            lost = dt;
            break;
        };
        if a.last_chat_with(b.id) >= s.tick() && chat == 0 {
            chat = dt;
        }
        let talking = matches!(a.job, sim::Job::Chat { with, .. } if with == b.id)
            && matches!(b.job, sim::Job::Chat { with, .. } if with == a.id);
        if talking && !together && chat == 0 {
            starts += 1;
        }
        together = talking;
        if dt > 2 * u64::from(sim::social::CHAT_COOLDOWN)
            && chebyshev(a.tile(), b.tile()) <= sim::social::CHAT_RADIUS
        {
            near += 1;
            if [a, b].iter().all(|p| matches!(p.job, sim::Job::Idle)) {
                free += 1;
            }
        }
        if settled == 0
            && t.events()
                .iter()
                .rev()
                .take_while(|e| e.tick + 1 == t.tick())
                .any(|e| e.kind == EventKind::StorySettled && e.arg == 20)
        {
            settled = dt;
        }
    }
    // Pour les duos encore présents sans nouvelle conversation, prolonger
    // de cinq jours en gardant la première fenêtre comparable.
    let mut later = 0i64;
    if lost == 0 && chat == 0 {
        for dt in FOLLOW + 1..=FOLLOW * 2 {
            advance(&mut t, strategy, enclosure, None);
            if !ids
                .iter()
                .all(|id| t.pawns().iter().any(|p| p.id == *id && p.is_alive()))
            {
                later = -(dt as i64);
                break;
            }
            if t.pawns()
                .iter()
                .any(|p| p.id == ids[0] && p.last_chat_with(ids[1]) >= s.tick())
            {
                later = dt as i64;
                break;
            }
        }
    }
    format!("{settled},{chat},{lost},{near},{free},{starts},{later}")
}

#[derive(Default)]
struct Meetings {
    guard: u64,
    attempts: Option<u64>,
    harvest: u64,
    jobs: Vec<u64>,
    pairs: u64,
    close: u64,
    idle: u64,
    both: u64,
    needs: u64,
    starts: u64,
    completed: u64,
    by_pair: std::collections::BTreeMap<(u32, u32), (u64, u64)>,
    min_gap: Option<u64>,
    available: u64,
    talking: Vec<(u32, u32)>,
}

impl Meetings {
    fn work(&self) -> u64 {
        self.jobs
            .iter()
            .enumerate()
            .filter(|(i, _)| matches!(i, 2..=5 | 8..=11 | 16..=18 | 20 | 21 | 23 | 24 | 26..=30))
            .map(|(_, n)| n)
            .sum()
    }

    // Les paires et métiers sont échantillonnés jusqu’au premier échange inclus.
    // Les débuts et fins couvrent en revanche les 120 000 ticks.
    fn observe(&mut self, s: &Sim, before: bool) {
        let mut current = Vec::new();
        #[cfg(feature = "job-metrics")]
        if before {
            self.attempts = Some(s.job_metrics()[1]);
        }
        let alive = |p: &sim::Pawn| p.is_colonist() && p.is_alive();
        for (i, a) in s.pawns().iter().enumerate() {
            if !alive(a) {
                continue;
            }
            if before {
                self.harvest += u64::from(matches!(
                    a.job,
                    sim::Job::Work {
                        kind: Designation::Harvest,
                        ..
                    }
                ));
                self.jobs[a.job.code() as usize] += 1;
                self.needs += u64::from(a.is_hungry() || a.is_tired());
            }
            for b in s.pawns()[i + 1..].iter().filter(|p| alive(p)) {
                let pair = (a.id, b.id);
                if matches!(a.job, sim::Job::Chat { with, .. } if with == b.id)
                    && matches!(b.job, sim::Job::Chat { with, .. } if with == a.id)
                {
                    self.starts += u64::from(!self.talking.contains(&pair));
                    current.push(pair);
                }
                if s.tick() > 1 && a.last_chat_with(b.id) == s.tick() - 1 {
                    self.completed += 1;
                    let (count, last) = self.by_pair.entry(pair).or_default();
                    if *count > 0 {
                        let gap = s.tick() - *last;
                        self.min_gap = Some(self.min_gap.map_or(gap, |m| m.min(gap)));
                    }
                    *count += 1;
                    *last = s.tick();
                }
                if before {
                    let near = chebyshev(a.tile(), b.tile()) <= sim::social::CHAT_RADIUS;
                    let free = [a, b].iter().all(|p| matches!(p.job, sim::Job::Idle));
                    self.pairs += 1;
                    self.close += u64::from(near);
                    self.idle += u64::from(free);
                    if free && near && s.raid_stance() != sim::combat::Stance::Free {
                        self.guard += 1;
                    }
                    self.both += u64::from(free && near);
                    if free
                        && near
                        && s.map().fire_count() == 0
                        && [a, b].iter().all(|p| {
                            p.idle_ticks > 0
                                && !p.is_hungry()
                                && !p.is_tired()
                                && !p.sick
                                && !p.enemy_present
                        })
                    {
                        self.available += 1;
                    }
                }
            }
        }
        self.talking = current;
    }
}

fn play(seed: u64, biome: Biome, strategy: Strategy) {
    let managed = strategy != Strategy::Idle;
    let mut m = Meetings {
        jobs: vec![0; 39],
        ..Default::default()
    };
    let mut s = Sim::new_in_biome(seed, 64, 64, biome);
    let enclosure = starting_center(&s).and_then(|at| choose_enclosure(&s, at));
    let mut first = 0;
    let mut quarrels = 0;
    let mut first_quarrel = 0;
    let mut page = 0;
    let mut branches = String::from(",,,,,,,,,,,,,");
    let mut pair = String::new();
    for _ in 0..LIMIT {
        advance(&mut s, strategy, enclosure, None);
        m.observe(&s, first == 0);
        if first == 0
            && s.pawns()
                .iter()
                .any(|p| p.opinions.iter().any(|o| o.last_chat > 0))
        {
            first = s.tick();
        }
        for e in s
            .events()
            .iter()
            .rev()
            .take_while(|e| e.tick + 1 == s.tick())
        {
            if e.kind == EventKind::Quarrel {
                if quarrels == 0 {
                    first_quarrel = s.tick();
                }
                quarrels += 1;
            }
            if e.kind == EventKind::StoryOpened && e.arg == 20 {
                page = s.tick();
                pair = s.story()[2].lines().next().unwrap().into();
                branches = format!(
                    "{},{}",
                    follow(&s, strategy, enclosure, 0),
                    follow(&s, strategy, enclosure, 1)
                );
            }
        }
    }
    let live = colonist_ids(&s).len() as u32;
    let food = food_days_tenths(&s.stored_totals(), live);
    let indoors = s.map().indoor_count();
    let stock = s.map().stockpile_count();
    let reasons = s.bond_counts().map(|n| n.to_string()).join(",");
    println!(
        "{},{seed},{managed},{live},{stock},{food},{indoors},{first},{first_quarrel},{quarrels},{reasons},{page},{branches},{pair},{},{},{},{},{},{},{},{},{},{},{},{}",
        biome as u8,
        m.pairs,
        m.close,
        m.idle,
        m.both,
        m.needs,
        m.starts,
        m.completed,
        m.talking.len(),
        m.guard,
        m.attempts.map_or_else(String::new, |n| n.to_string()),
        m.harvest,
        m.jobs
            .iter()
            .map(u64::to_string)
            .collect::<Vec<_>>()
            .join(" ")
    );
}

const MODES: [(&str, Strategy); 4] = [
    ("campagne", Strategy::Campaign),
    ("foyer", Strategy::Hearth),
    ("pause", Strategy::Pause),
    ("souple", Strategy::Adaptive),
];

#[cfg(not(feature = "job-metrics"))]
fn performance() {
    println!("mode,seed,orders,hash,us");
    for (mode, strategy) in MODES {
        for seed in 1..=12 {
            let fresh = || Sim::new_in_biome(seed, 64, 64, Biome::Grassland);
            let mut reference = fresh();
            let enclosure =
                starting_center(&reference).and_then(|at| choose_enclosure(&reference, at));
            let mut tape = Vec::new();
            for _ in 0..LIMIT / PLAN_INTERVAL {
                let batch = orders(&reference, strategy, enclosure);
                reference.step(&batch);
                for _ in 1..PLAN_INTERVAL {
                    reference.step(&[]);
                }
                tape.push(batch);
            }
            // Seul le rejeu de commandes déjà préparées est chronométré.
            let mut sim = fresh();
            let start = Instant::now();
            for batch in &tape {
                sim.step(batch);
                for _ in 1..PLAN_INTERVAL {
                    sim.step(&[]);
                }
            }
            let us = start.elapsed().as_micros();
            assert_eq!(sim.snapshot(), reference.snapshot());
            let commands = sim::hash::fnv1a64(format!("{tape:?}").as_bytes());
            println!(
                "{mode},{seed},{commands:016x},{:016x},{us}",
                sim.state_hash()
            );
        }
    }
}

/// Bilan séparé du chronomètre et des suites narratives.
#[cfg(feature = "job-metrics")]
fn audit() {
    println!(
        "mode,seed,hash,initial,joins,deaths,final,searches,empty,empty_paths,empty_slots,paths,slots"
    );
    for (mode, strategy) in MODES {
        for seed in 1..=12 {
            let mut s = Sim::new_in_biome(seed, 64, 64, Biome::Grassland);
            let enclosure = starting_center(&s).and_then(|at| choose_enclosure(&s, at));
            let initial = colonist_ids(&s).len();
            let mut joins = Vec::new();
            let mut deaths = Vec::new();
            for _ in 0..LIMIT {
                advance(&mut s, strategy, enclosure, None);
                for e in s
                    .events()
                    .iter()
                    .rev()
                    .take_while(|e| e.tick + 1 == s.tick())
                {
                    match e.kind {
                        EventKind::WandererJoined => joins.push(format!("{}:{}", s.tick(), e.arg)),
                        EventKind::ColonistDied => deaths.push(format!("{}:{}", s.tick(), e.arg)),
                        _ => {}
                    }
                }
            }
            let live = colonist_ids(&s).len();
            assert_eq!(initial + joins.len(), live + deaths.len());
            let [total, empty, paths, slots] = s.job_metrics();
            println!(
                "{mode},{seed},{:016x},{initial},{},{},{live},{total},{empty},{paths},{slots},{},{}",
                s.state_hash(),
                joins.join(" "),
                deaths.join(" "),
                s.job_paths(),
                s.haul_scans()
            );
        }
    }
}

fn example(guard: bool) -> Option<Sim> {
    let (seed, strategy) = if guard {
        (3, Strategy::Campaign)
    } else {
        (1, Strategy::Hearth)
    };
    let mut s = Sim::new_in_biome(seed, 64, 64, Biome::Grassland);
    let enclosure = starting_center(&s).and_then(|at| choose_enclosure(&s, at));
    for _ in 0..LIMIT {
        advance(&mut s, strategy, enclosure, None);
        if guard {
            if s.raid_stance() != sim::combat::Stance::Free
                && s.pawns()
                    .iter()
                    .filter(|p| p.is_colonist() && p.is_alive() && matches!(p.job, sim::Job::Idle))
                    .count()
                    >= 2
            {
                return Some(s);
            }
        } else if s
            .pawns()
            .iter()
            .any(|a| matches!(a.job, sim::Job::Chat { .. }))
        {
            return Some(s);
        }
    }
    None
}

#[test]
fn harvest_resumes_with_low_reserves_or_hunger_but_waits_in_a_crisis() {
    let mut s = Sim::new_in_biome(1, 64, 64, Biome::Grassland);
    let ids = colonist_ids(&s);
    for id in &ids {
        s.pawn_mut(*id).unwrap().hunger = NEED_MAX;
    }
    assert!(adaptive(&s, 59) == Strategy::Campaign);
    assert!(adaptive(&s, 60) == Strategy::Hearth);
    s.pawn_mut(ids[0]).unwrap().hunger = 0;
    assert!(adaptive(&s, 60) == Strategy::Campaign);
    s.pawn_mut(ids[1]).unwrap().sick = true;
    assert!(adaptive(&s, 59) == Strategy::Hearth);
}

#[test]
fn harvest_is_clipped_without_touching_other_orders() {
    let mut s = Sim::new_in_biome(1, 64, 64, Biome::Grassland);
    s.map_mut().set_feature(20, 30, Feature::Campfire);
    let order = |kind, x0, y0, x1, y1| Command::Designate {
        kind,
        x0,
        y0,
        x1,
        y1,
    };
    let chop = order(Designation::Chop, 0, 0, 50, 50);
    let mut cmds = vec![chop.clone(), order(Designation::Harvest, 0, 27, 24, 50)];
    limit_harvest(&mut cmds, &s, Strategy::Hearth);
    assert_eq!(
        cmds,
        vec![chop.clone(), order(Designation::Harvest, 15, 27, 24, 35)]
    );
    limit_harvest(&mut cmds, &s, Strategy::Pause);
    assert_eq!(cmds, vec![chop]);
}

#[test]
fn prairie_chat_survives_reload() {
    let mut s = example(false).unwrap();
    let mut t = Sim::restore(&s.snapshot()).unwrap();
    for _ in 0..sim::social::CHAT_TICKS {
        s.step(&[]);
        t.step(&[]);
    }
    assert_eq!(s.snapshot(), t.snapshot());
    assert!(
        t.pawns()
            .iter()
            .any(|p| p.opinions.iter().any(|o| o.last_chat > 0))
    );
}

mod investigation;

fn place(s: &Sim, enabled: bool, placed: &mut u64, batch: &mut Vec<Command>) {
    if enabled && *placed == 0 && s.map().campfire_count() > 0 {
        let n = s
            .map()
            .features()
            .iter()
            .position(|&f| f == Feature::Campfire as u8)
            .unwrap() as u32;
        batch.push(Command::SetGathering(Some((n % 64, n / 64))));
        *placed = s.tick();
    } else if enabled && *placed == 0 && s.tick() == 6000 {
        // Sans feu au premier bilan, choisir le sol libre le plus central.
        let (_, x, y) = (0..64)
            .flat_map(|x| (0..64).map(move |y| (x, y)))
            .filter(|&(x, y)| s.can_gather(x, y))
            .map(|p| (chebyshev(p, (32, 32)), p.0, p.1))
            .min()
            .unwrap();
        batch.push(Command::SetGathering(Some((x, y))));
        *placed = s.tick();
    }
}

#[cfg(not(feature = "job-metrics"))]
fn gathering_trial(relief: bool, butcher: bool, portion: bool) {
    println!(
        "biome,seed,foyer,lieu,pose,vivants,vivres10,premier,dialogues,travail,us1,us2,us3,hash{}",
        if portion {
            ",retraits"
        } else if butcher {
            ",releves,missions"
        } else if relief {
            ",releves"
        } else {
            ""
        }
    );
    for biome in [Biome::Grassland, Biome::TemperateForest, Biome::Desert] {
        for seed in 1..=12 {
            for strategy in [Strategy::Campaign, Strategy::Hearth] {
                for enabled in [false, true] {
                    let fresh = || Sim::new_in_biome(seed, 64, 64, biome);
                    let mut s = fresh();
                    let enclosure = starting_center(&s).and_then(|at| choose_enclosure(&s, at));
                    let mut tape = Vec::new();
                    let mut m = Meetings {
                        jobs: vec![0; 39],
                        ..Default::default()
                    };
                    let mut first = 0;
                    let mut placed = 0;
                    let mut accepted = 0;
                    let mut missions = 0;
                    let audit = std::env::var_os("MEAL_AUDIT").is_some();
                    for _ in 0..LIMIT / PLAN_INTERVAL {
                        let mut batch = orders(&s, strategy, enclosure);
                        if portion {
                            let mut hungry: Vec<_> = s
                                .pawns()
                                .iter()
                                .filter(|p| p.is_colonist() && p.is_alive() && p.is_hungry())
                                .map(|p| (p.hunger, p.id))
                                .collect();
                            hungry.sort_unstable();
                            for (_, id) in hungry {
                                if let [1, serial, pawn, item, job, ..] = s.portion_offer(id)[..] {
                                    if let Some(dir) = std::env::var_os("RIMLIKE_EXPORT") {
                                        let path = std::path::PathBuf::from(dir).join(format!(
                                            "{}-{seed}-{}-{enabled}-{}-{pawn}.bin",
                                            biome as u8,
                                            strategy == Strategy::Hearth,
                                            s.tick()
                                        ));
                                        std::fs::write(path, s.snapshot()).unwrap();
                                    }
                                    batch.insert(
                                        0,
                                        Command::Portion {
                                            serial,
                                            pawn,
                                            item,
                                            job: job as u8,
                                            cancel: false,
                                        },
                                    );
                                    missions += 1;
                                    break;
                                }
                            }
                        }
                        place(&s, enabled, &mut placed, &mut batch);
                        // Décision avant les autres ordres du lot, sur l'état affiché.
                        if butcher {
                            if let [1, serial, item, pawn, x, y, job, ..] = s.butcher_offer()[..] {
                                if let Some(dir) = std::env::var_os("RIMLIKE_EXPORT") {
                                    let path = std::path::PathBuf::from(dir).join(format!(
                                        "{}-{seed}-{}-{enabled}-{}-{job}.bin",
                                        biome as u8,
                                        strategy == Strategy::Hearth,
                                        s.tick()
                                    ));
                                    std::fs::write(path, s.snapshot()).unwrap();
                                }
                                missions += 1;
                                batch.insert(
                                    0,
                                    Command::AssignButcher {
                                        serial,
                                        item,
                                        pawn,
                                        x,
                                        y,
                                        job: job as u8,
                                        cancel: false,
                                    },
                                );
                            }
                        }
                        if relief && !matches!(batch.first(), Some(Command::AssignButcher { .. })) {
                            if let [pawn, animal, _, helper, job, _, distance, _] =
                                s.relief_offer()[..]
                            {
                                if distance != u32::MAX {
                                    accepted += 1;
                                    batch.insert(
                                        0,
                                        Command::Relieve {
                                            pawn,
                                            helper,
                                            animal,
                                            job: job as u8,
                                            accept: true,
                                        },
                                    );
                                }
                            }
                        }
                        for dt in 0..PLAN_INTERVAL {
                            // Relevé avant le pas fatal, uniquement dans le diagnostic désert.
                            let endangered = if audit && biome == Biome::Desert {
                                s.pawns()
                                    .iter()
                                    .filter(|p| p.is_colonist() && p.hunger == 0 && p.hp <= 1)
                                    .map(|p| {
                                        (
                                            p.id,
                                            p.job.code(),
                                            p.path.len(),
                                            s.portion_offer(p.id)[0],
                                            s.items()
                                                .iter()
                                                .filter(|i| i.kind.is_food())
                                                .map(|i| i.count)
                                                .sum::<u32>(),
                                        )
                                    })
                                    .collect::<Vec<_>>()
                            } else {
                                Vec::new()
                            };
                            s.step(if dt == 0 { &batch } else { &[] });
                            for (id, job, steps, state, food) in endangered {
                                if !s.pawns().iter().any(|p| p.id == id && p.is_alive()) {
                                    eprintln!(
                                        "Faim,{seed},{},{enabled},{},{id},{job},{steps},{state},{food}",
                                        strategy == Strategy::Hearth,
                                        s.tick() - 1
                                    );
                                }
                            }
                            m.observe(&s, true);
                            if first == 0 && m.completed > 0 {
                                first = s.tick();
                            }
                        }
                        tape.push(batch);
                    }
                    let mut times = [0; 3];
                    for time in &mut times {
                        let mut replay = fresh();
                        let start = Instant::now();
                        for batch in &tape {
                            replay.step(batch);
                            for _ in 1..PLAN_INTERVAL {
                                replay.step(&[]);
                            }
                        }
                        *time = start.elapsed().as_micros();
                        assert_eq!(s.snapshot(), replay.snapshot());
                    }
                    let live = colonist_ids(&s).len() as u32;
                    let food = food_days_tenths(&s.stored_totals(), live);
                    let work = m.work();
                    println!(
                        "{},{seed},{},{enabled},{placed},{live},{food},{first},{},{work},{},{},{},{:016x}{}",
                        biome as u8,
                        strategy == Strategy::Hearth,
                        m.completed,
                        times[0],
                        times[1],
                        times[2],
                        s.state_hash(),
                        if portion {
                            format!(",{missions}")
                        } else if butcher {
                            format!(",{accepted},{missions}")
                        } else if relief {
                            format!(",{accepted}")
                        } else {
                            String::new()
                        }
                    );
                }
            }
        }
    }
}

pub fn run(args: &[String]) -> u8 {
    let strategy = match args {
        [] => Strategy::Campaign,
        #[cfg(not(feature = "job-metrics"))]
        [arg] if arg == "--extension" => {
            investigation::extension();
            return 0;
        }
        #[cfg(feature = "job-metrics")]
        [arg] if arg == "--prairies" => {
            investigation::prairies();
            return 0;
        }

        #[cfg(not(feature = "job-metrics"))]
        [arg]
            if arg == "--lieu"
                || arg == "--releve"
                || arg == "--depecage"
                || arg == "--portion" =>
        {
            gathering_trial(
                arg == "--releve" || arg == "--depecage",
                arg == "--depecage",
                arg == "--portion",
            );
            return 0;
        }
        #[cfg(feature = "job-metrics")]
        [arg] if arg == "--bilan" => {
            audit();
            return 0;
        }
        [arg] if arg == "--pause" => Strategy::Pause,
        [arg] if arg == "--souple" => Strategy::Adaptive,
        #[cfg(feature = "job-metrics")]
        [arg] if arg == "--perf" => {
            eprintln!("Recompiler sans job-metrics pour chronométrer");
            return 2;
        }
        #[cfg(not(feature = "job-metrics"))]
        [arg] if arg == "--perf" => {
            performance();
            return 0;
        }
        [arg] if arg == "--foyer" => Strategy::Hearth,
        [arg, path] if arg == "--exemple" || arg == "--garde" => {
            let Some(mut s) = example(arg == "--garde") else {
                eprintln!("Scène absente");
                return 1;
            };
            if let Err(e) = std::fs::write(path, s.snapshot()) {
                eprintln!("{path} : {e}");
                return 1;
            }
            println!("Début {} {:016x}", s.tick(), s.state_hash());
            if arg == "--garde" {
                return 0;
            }
            for _ in 0..sim::social::CHAT_TICKS {
                s.step(&[]);
            }
            println!("Après {} {:016x}", s.tick(), s.state_hash());
            return 0;
        }
        _ => {
            eprintln!(
                "disputes [--foyer | --pause | --souple | --bilan | --perf | --lieu | --releve | --depecage | --portion | --extension | --prairies | --exemple FICHIER | --garde FICHIER]"
            );
            return 2;
        }
    };
    println!(
        "biome,seed,managed,live,stock,food10,indoor,first,first_quarrel,quarrels,early,already,story,discarded,crisis,recent,page,letter,chat0,lost0,near0,free0,starts0,later0,peace,chat1,lost1,near1,free1,starts1,later1,pair,pairs,close,idle,both,needs,starts,completed,ongoing,guard,attempts,harvest,jobs"
    );
    for biome in [Biome::TemperateForest, Biome::Grassland, Biome::Desert] {
        for seed in 1..=12 {
            for mode in [Strategy::Idle, strategy] {
                play(seed, biome, mode);
            }
        }
    }
    0
}
