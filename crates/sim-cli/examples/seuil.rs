//! Rejoue chaque ouverture naturelle depuis son propre snapshot.
use sim::{Command, EventKind, ItemKind, Sim};
fn main() {
    println!(
        "source,choice,wood,stone,blocked,ticks,paid_wood,paid_stone,cost_before,cost_after,fire"
    );
    for path in std::env::args_os().skip(1) {
        let path = std::path::Path::new(&path);
        let source = path.file_stem().unwrap().to_str().unwrap();
        let base = Sim::restore(&std::fs::read(path).unwrap()).unwrap();
        let page = base.story();
        assert_eq!(page[1], "Les pieds au sec");
        let serial = page[0].parse().unwrap();
        let x = page[7].parse().unwrap();
        let y = page[8].parse().unwrap();
        let before = base.map().get(x, y).move_cost().unwrap();
        let stock = base.stored_totals();
        let wood = stock[ItemKind::Wood as usize];
        let stone = stock[ItemKind::Stone as usize];
        for choice in 0..4 {
            let mut s = base.clone();
            let blocked = choice < 2 && !page[11 + choice as usize].is_empty();
            if choice < 3 {
                s.step(&[Command::ChooseStory { serial, choice }]);
            }
            let mut last = stock;
            while !s.story().is_empty() && s.tick() - base.tick() < 4300 {
                last = s.stored_totals();
                s.step(&[]);
            }
            let outcome = s
                .events()
                .iter()
                .rev()
                .find(|e| {
                    e.kind == EventKind::StorySettled && e.arg & 255 == 32 && e.tick >= base.tick()
                })
                .unwrap()
                .arg
                >> 8;
            let after = s.map().get(x, y).move_cost().unwrap();
            let ticks = s.tick() - base.tick();
            let fire = s.ignite(x, y);
            let end = s.stored_totals();
            let delta = |k: ItemKind| i64::from(last[k as usize]) - i64::from(end[k as usize]);
            let paid = format!("{},{}", delta(ItemKind::Wood), delta(ItemKind::Stone));
            assert_eq!(
                paid,
                match outcome {
                    1 => "2,0",
                    2 => "0,3",
                    _ => "0,0",
                }
            );
            println!(
                "{source},{choice},{wood},{stone},{blocked},{ticks},{paid},{before},{after},{fire}"
            );
        }
    }
}
