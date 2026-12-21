//! Comparaison appariée, mêmes décisions de gestion et mêmes dates de consultation.
use super::*;

pub fn run() -> u8 {
    println!(
        "biome,seed,policy,ms,opened,repeats5,unique,mean_gap,answered,delivered,s1,s2,s4,s5,s7,s8,alive,deaths,person_days10,gift_food10,gift_wood,gift_stone,gift_gear,gift_value,stock_food10,stock_wood,stock_stone,stock_value,hash"
    );
    for seed in 1..=3 {
        for biome in [Biome::TemperateForest, Biome::Desert] {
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

fn play(seed: u64, biome: Biome, policy: &str) {
    let mut s = Sim::new_scaled(seed, 48, 48, biome, 30);
    let enclosure = starting_center(&s).and_then(|at| choose_enclosure(&s, at));
    let day = u64::from(s.ticks_per_day());
    let mut last = None;
    let mut pages = Vec::new();
    let mut hits = [0; 20];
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
            population += u64::from(count) * PLAN_INTERVAL;
            if let (Some(page), Some(number)) = (opened, s.story().first()) {
                let serial = number.parse::<u32>().unwrap();
                if serial != handled {
                    handled = serial;
                    let stock = s.stored_totals();
                    let choice = match policy {
                        "all" => Some(((serial + seed as u32) % 2) as u8),
                        "select" => (0..2).find(|&c| {
                            let (kind, _, _) = Sim::story_offer(page, c).unwrap();
                            (kind.is_food() && food_days_tenths(&stock, count) < 10)
                                || (kind == ItemKind::Wood && stock[0] < 20)
                                || (kind == ItemKind::Stone && stock[1] < 10)
                        }),
                        _ => None,
                    };
                    if let Some(choice) = choice {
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
                EventKind::StoryChosen => replies += 1,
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
        "{biome:?},{seed},{policy},{},{},{repeats},{},{},{replies},{delivered},{},{},{},{},{},{},{},{deaths},{},{},{},{},{gear},{},{},{},{},{},{:016x}",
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
