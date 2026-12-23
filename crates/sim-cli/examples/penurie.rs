//! Rejouer chaque offre, sans autre ordre pendant 80 secondes à ×1.
use sim::{Biome, Command, EventKind, Sim};

fn measure(scene: &Sim, source: &str) {
    let serial = scene.story()[0].parse().unwrap();
    for choice in 0..=3 {
        let mut s = Sim::restore(&scene.snapshot()).unwrap();
        let mut busy = 0;
        let mut hunger = 0;
        let mut outcome = 0;
        for t in 0..4800 {
            let order = Command::ChooseStory { serial, choice };
            s.step(if t == 0 && choice != 3 {
                std::slice::from_ref(&order)
            } else {
                &[]
            });
            if s.pawns().iter().any(|p| p.job.code() == 48) {
                busy += 1;
            }
            if s.pawns()
                .iter()
                .any(|p| p.is_colonist() && p.is_alive() && p.is_starving())
            {
                hunger += 1;
            }
            for e in s
                .events()
                .iter()
                .rev()
                .take_while(|e| e.tick + 1 == s.tick())
            {
                if e.kind == EventKind::StorySettled && e.arg & 255 == 31 {
                    outcome = e.arg >> 8;
                }
            }
        }
        let alive = s
            .pawns()
            .iter()
            .filter(|p| p.is_colonist() && p.is_alive())
            .count();
        println!(
            "{source},{serial},{choice},{busy},{outcome},{hunger},{},{alive}",
            s.nutrition_taken.get()
        );
    }
}
fn main() {
    println!("source,serial,choice,busy,outcome,hungry,intake,alive");
    for path in std::env::args().skip(1) {
        let file = std::path::Path::new(&path);
        let s = Sim::restore(&std::fs::read(file).unwrap()).unwrap();
        measure(&s, file.file_stem().unwrap().to_str().unwrap());
    }
    // Une seule cueillette autour du camp. Réponses alternées, sans bâtir.
    for biome in [Biome::Desert, Biome::TemperateForest] {
        for seed in 1..=32 {
            let mut s = Sim::new_in_biome(seed, 48, 48, biome);
            for t in 0..115200 {
                if t == 0 {
                    s.step(&[Command::Designate {
                        kind: sim::Designation::Harvest,
                        x0: 17,
                        y0: 17,
                        x1: 31,
                        y1: 31,
                    }]);
                } else if t % 600 == 0 && !s.story().is_empty() {
                    let serial: u32 = s.story()[0].parse().unwrap();
                    s.step(&[Command::ChooseStory {
                        serial,
                        choice: ((seed + u64::from(serial)) % 2) as u8,
                    }]);
                } else {
                    s.step(&[]);
                }
                if s.events()
                    .iter()
                    .rev()
                    .take_while(|e| e.tick + 1 == s.tick())
                    .any(|e| {
                        e.tick + 1 == s.tick() && e.kind == EventKind::StoryOpened && e.arg == 31
                    })
                {
                    measure(&s, &format!("libre-{biome:?}-{seed}"));
                    break;
                }
            }
        }
    }
}
