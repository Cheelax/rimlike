//! Mesures appariées sans injection de ressources ni de compétences.
//! cargo run --release -p sim --example lesson
use sim::{Biome, BuildKind, Command, Designation, Material, Sim, WorkType};

fn main() {
    println!("biome,k,seed,offer,phase,window,solo,pair,xp,job,plans_solo,plans_pair");
    for biome in [Biome::TemperateForest, Biome::Desert] {
        for k in [1, 30] {
            for seed in 1..=8 {
                let mut s = Sim::new_scaled(seed, 48, 48, biome, k);
                let desert = biome == Biome::Desert;
                let mut orders = vec![
                    Command::Designate {
                        kind: if desert {
                            Designation::Mine
                        } else {
                            Designation::Chop
                        },
                        x0: 4,
                        y0: 4,
                        x1: 43,
                        y1: 43,
                    },
                    Command::Build {
                        kind: BuildKind::Wall,
                        material: if desert {
                            Material::Stone
                        } else {
                            Material::Wood
                        },
                        x0: 19,
                        y0: 20,
                        x1: 29,
                        y1: 20,
                    },
                ];
                let best = s
                    .pawns()
                    .iter()
                    .filter(|p| p.is_colonist())
                    .max_by_key(|p| p.skills[0].level)
                    .unwrap()
                    .id;
                for p in s.pawns().iter().filter(|p| p.is_colonist()) {
                    orders.push(Command::SetPriority {
                        pawn: p.id,
                        work: WorkType::Build,
                        priority: u8::from(p.id == best),
                    });
                }
                s.step(&orders);
                let bound = 3000 * u64::from(k);
                while s.lesson().is_empty() && s.tick() < bound {
                    s.step(&[])
                }
                print!("{biome:?},{k},{seed},");
                let l = s.lesson();
                if l.is_empty() {
                    println!(",,,,,,,,");
                    continue;
                }
                let start = s.tick();
                let snapshot = s.snapshot();
                let mut pair = Sim::restore(&snapshot).unwrap();
                let mut solo = Sim::restore(&snapshot).unwrap();
                pair.step(&[Command::TeachBuild { teach: true }]);
                solo.step(&[Command::TeachBuild { teach: false }]);
                let mut done = [0, 0];
                let mut window = 0;
                for t in 1..=bound {
                    if s.lesson()[0] == 0 {
                        window += 1;
                        s.step(&[])
                    }
                    for (i, sim) in [&mut solo, &mut pair].into_iter().enumerate() {
                        if done[i] == 0 && !sim.blueprints().iter().any(|b| b.id == l[14]) {
                            done[i] = t
                        }
                    }
                    if !done.contains(&0) {
                        break;
                    }
                    solo.step(&[]);
                    pair.step(&[]);
                }
                let lesson = pair.lesson();
                if lesson[0] == 4 && std::env::var_os("LESSON_FIXTURES").is_some() {
                    std::fs::write(
                        std::env::temp_dir().join(format!("lesson-{biome:?}-{k}-{seed}.bin")),
                        snapshot,
                    )
                    .unwrap();
                }
                println!(
                    "{start},{},{window},{},{},{},{},{},{}",
                    lesson[0],
                    done[0],
                    done[1],
                    lesson[11],
                    l[8],
                    solo.blueprints().len(),
                    pair.blueprints().len()
                );
            }
        }
    }
}
