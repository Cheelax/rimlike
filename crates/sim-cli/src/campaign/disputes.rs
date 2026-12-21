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
}

fn advance(s: &mut Sim, strategy: Strategy, enclosure: Option<Enclosure>, answer: Option<Command>) {
    let mut cmds = if strategy != Strategy::Idle && s.tick() % PLAN_INTERVAL == 0 {
        plan(s, enclosure)
    } else {
        Vec::new()
    };
    if matches!(strategy, Strategy::Hearth | Strategy::Pause)
        && s.tick() % (PLAN_INTERVAL * HARVEST_EVERY) == 0
        && s.map().campfire_count() > 0
        && food_days_tenths(&s.stored_totals(), colonist_ids(s).len() as u32)
            >= TRADE_FOOD_DAYS * 10
    {
        limit_harvest(&mut cmds, s, strategy);
    }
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
    attempts: u64,
    harvest: u64,
    jobs: Vec<u64>,
    pairs: u64,
    close: u64,
    idle: u64,
    both: u64,
    needs: u64,
    starts: u64,
    completed: u64,
    talking: Vec<(u32, u32)>,
}

impl Meetings {
    // Les paires et métiers sont échantillonnés jusqu’au premier échange inclus.
    // Les débuts et fins couvrent en revanche les 120 000 ticks.
    fn observe(&mut self, s: &Sim, before: bool) {
        let mut current = Vec::new();
        if before {
            self.attempts = s.chat_attempts();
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
                }
            }
        }
        self.talking = current;
    }
}

fn play(seed: u64, biome: Biome, strategy: Strategy) {
    let managed = strategy != Strategy::Idle;
    let mut m = Meetings {
        jobs: vec![0; 33],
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
        m.attempts,
        m.harvest,
        m.jobs
            .iter()
            .map(u64::to_string)
            .collect::<Vec<_>>()
            .join(" ")
    );
}

/// Même nombre de pas, sans bifurcation, observation par paire ni sortie CSV.
fn performance() {
    for strategy in [Strategy::Campaign, Strategy::Hearth] {
        let start = Instant::now();
        for seed in 1..=12 {
            let mut s = Sim::new_in_biome(seed, 64, 64, Biome::Grassland);
            let enclosure = starting_center(&s).and_then(|at| choose_enclosure(&s, at));
            for _ in 0..LIMIT {
                advance(&mut s, strategy, enclosure, None);
            }
            std::hint::black_box(s);
        }
        let label = if strategy == Strategy::Campaign {
            "campagne"
        } else {
            "foyer"
        };
        println!("{label} {} ms", start.elapsed().as_millis());
    }
}

fn example() -> Option<Sim> {
    let mut s = Sim::new_in_biome(1, 64, 64, Biome::Grassland);
    let enclosure = starting_center(&s).and_then(|at| choose_enclosure(&s, at));
    for _ in 0..LIMIT {
        advance(&mut s, Strategy::Hearth, enclosure, None);
        if s.pawns()
            .iter()
            .any(|a| matches!(a.job, sim::Job::Chat { .. }))
        {
            return Some(s);
        }
    }
    None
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
    let mut s = example().unwrap();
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

pub fn run(args: &[String]) -> u8 {
    let strategy = match args {
        [] => Strategy::Campaign,
        [arg] if arg == "--pause" => Strategy::Pause,
        [arg] if arg == "--perf" => {
            performance();
            return 0;
        }
        [arg] if arg == "--foyer" => Strategy::Hearth,
        [arg, path] if arg == "--exemple" => {
            let Some(mut s) = example() else {
                eprintln!("Aucun dialogue observé");
                return 1;
            };
            if let Err(e) = std::fs::write(path, s.snapshot()) {
                eprintln!("{path} : {e}");
                return 1;
            }
            println!("Début {} {:016x}", s.tick(), s.state_hash());
            for _ in 0..sim::social::CHAT_TICKS {
                s.step(&[]);
            }
            println!("Après {} {:016x}", s.tick(), s.state_hash());
            return 0;
        }
        _ => {
            eprintln!("disputes [--foyer | --pause | --perf | --exemple FICHIER]");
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
