//! Mesures appariées sans injection de ressources ni de compétences.
//! cargo run --release -p sim --example lesson
use sim::{Biome, BuildKind, Command, Designation, Material, Sim, WorkType};

fn compare(mut s: Sim, k: u32, seed: u64, biome: Biome) {
    print!("{biome:?},{k},{seed},");
    if s.lesson().is_empty() {
        println!(",,,,,,,,,,,,");
        return;
    }
    let start = s.tick();
    s.step(&[Command::TeachBuild { teach: true }]);
    while s.lesson()[0] < 4 && s.tick() - start < 3000 * u64::from(k) {
        s.step(&[])
    }
    let l = s.lesson();
    print!("{start},{},", s.tick());
    let Some(&site) = l.get(16) else {
        println!(",,,,,,,,,,");
        return;
    };
    let mut ordinary = Sim::restore(&s.snapshot()).unwrap();
    let mut delays = [0; 2];
    let mut gestures = [0; 2];
    for t in 1..=1000 * k {
        for (i, sim) in [&mut s, &mut ordinary].into_iter().enumerate() {
            if t == 1 {
                sim.step(&[Command::AssignBuild {
                    site: (i == 0).then_some(site),
                }])
            } else {
                sim.step(&[])
            }
            let data = sim.lesson();
            if delays[i] == 0 && data[15] == 8 {
                delays[i] = t;
                gestures[i] = data[25];
            }
        }
    }
    println!(
        "{site},{},{},{},{},{},{},{},{},{},{}",
        l[20],
        l[21],
        s.lesson()[15],
        ordinary.lesson()[15],
        delays[0],
        gestures[0],
        delays[1],
        gestures[1],
        s.blueprints().len(),
        ordinary.blueprints().len()
    );
}
fn main() {
    let follow = std::env::var_os("BUILD_FOLLOW").is_some();
    let free = std::env::var_os("BUILD_FREE").is_some();
    if follow {
        println!(
            "biome,k,seed,offer,end,site,delivered,cost,assigned,ordinary,delay,gestures,ordinary_delay,ordinary_gestures,plans_assigned,plans_ordinary"
        )
    } else {
        println!("biome,k,seed,offer,phase,window,solo,pair,xp,job,plans_solo,plans_pair");
    }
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
                if free {
                    orders.truncate(2)
                }
                s.step(&orders);
                let bound = 3000 * u64::from(k);
                while s.lesson().is_empty() && s.tick() < bound {
                    if follow
                        && s.tick() == 450
                        && k == 1
                        && seed == 1
                        && biome == Biome::TemperateForest
                    {
                        std::fs::write(std::env::temp_dir().join("build450.bin"), s.snapshot())
                            .unwrap();
                    }
                    s.step(&[])
                }
                if follow {
                    compare(s, k, seed, biome);
                    continue;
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
