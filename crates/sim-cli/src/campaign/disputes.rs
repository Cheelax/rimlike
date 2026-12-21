//! Même joueur que campaign, témoin sans ordres et bifurcations depuis la page.
use super::*;

const LIMIT: u64 = 120000;
const FOLLOW: u64 = 72000;

fn advance(s: &mut Sim, managed: bool, enclosure: Option<Enclosure>, answer: Option<Command>) {
    let mut cmds = if managed && s.tick() % PLAN_INTERVAL == 0 {
        plan(s, enclosure)
    } else {
        Vec::new()
    };
    cmds.extend(answer);
    s.step(&cmds);
}

fn follow(s: &Sim, managed: bool, enclosure: Option<Enclosure>, choice: u8) -> String {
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
            managed,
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
            advance(&mut t, managed, enclosure, None);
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

fn play(seed: u64, biome: Biome, managed: bool) {
    let mut s = Sim::new_in_biome(seed, 64, 64, biome);
    let enclosure = starting_center(&s).and_then(|at| choose_enclosure(&s, at));
    let mut first = 0;
    let mut quarrels = 0;
    let mut first_quarrel = 0;
    let mut page = 0;
    let mut branches = String::from(",,,,,,,,,,,,,");
    let mut pair = String::new();
    for _ in 0..LIMIT {
        advance(&mut s, managed, enclosure, None);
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
                    follow(&s, managed, enclosure, 0),
                    follow(&s, managed, enclosure, 1)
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
        "{},{seed},{managed},{live},{stock},{food},{indoors},{first},{first_quarrel},{quarrels},{reasons},{page},{branches},{pair}",
        biome as u8
    );
}

pub fn run() -> u8 {
    println!(
        "biome,seed,managed,live,stock,food10,indoor,first,first_quarrel,quarrels,early,already,story,discarded,crisis,recent,page,letter,chat0,lost0,near0,free0,starts0,later0,peace,chat1,lost1,near1,free1,starts1,later1,pair"
    );
    for biome in [Biome::TemperateForest, Biome::Grassland, Biome::Desert] {
        for seed in 1..=12 {
            for managed in [false, true] {
                play(seed, biome, managed);
            }
        }
    }
    0
}
