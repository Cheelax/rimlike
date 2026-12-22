use sim::{Biome, Command, Sim};
#[test]
#[ignore = "mesure des fondations, commande dans docs/benchmarks/recits/etoiles.md"]
fn star_foundations() {
    println!("k,biome,seed,choice,offer,walk,delay,phase,seen,rest_delta,opinion_delta");
    for k in [1, 30] {
        for b in [Biome::TemperateForest, Biome::Desert] {
            for seed in 1..=12 {
                let mut s = Sim::new_scaled(seed, 48, 48, b, k);
                for _ in 0..=8280 * k {
                    s.step(&[]);
                }
                let v = s.stars();
                if v.is_empty() {
                    println!("{k},{b:?},{seed},-,0,-,-,-,-,-,-");
                    continue;
                }
                let bytes = s.snapshot();

                for choice in 0..=3 {
                    let mut branch = Sim::restore(&bytes).unwrap();
                    let mut control = Sim::restore(&bytes).unwrap();
                    let mut delay = 0;
                    let mut walk = 0;
                    while branch.stars()[0] < 3 && delay < 1800 {
                        let order = [Command::WatchStars { choice }];
                        branch.step(if delay == 0 && choice < 3 {
                            &order
                        } else {
                            &[]
                        });
                        control.step(&[]);
                        delay += 1;
                        if branch.stars()[0] == 1 {
                            walk += 1
                        }
                    }
                    let stats = |sim: &Sim| {
                        let p = sim.pawns().iter().find(|p| p.id == v[1]).unwrap();
                        (p.rest as i32, p.opinion_of(v[2]))
                    };
                    let (r, o) = stats(&branch);
                    let (cr, co) = stats(&control);
                    println!(
                        "{k},{b:?},{seed},{choice},{},{walk},{delay},{},{},{},{}",
                        s.tick(),
                        branch.stars()[0],
                        branch.stars()[6],
                        r - cr,
                        o - co
                    );
                }
            }
        }
    }
}
fn offer() -> Sim {
    let mut sim = Sim::new(3, 48, 48);
    for _ in 0..=8280 {
        sim.step(&[])
    }
    assert_eq!(sim.stars()[0], 0);
    sim
}
const FAR: Command = Command::WatchStars { choice: 2 };
const NO: Command = Command::WatchStars { choice: 0 };
const STOP: Command = Command::WatchStars { choice: 3 };

#[test]
fn first_order_and_real_observation() {
    let mut s = offer();
    let v = s.stars();
    assert!(v[15] > v[10] && v[16] > v[11] && v[17] > v[12]);
    let mut no = Sim::restore(&s.snapshot()).unwrap();
    no.step(&[NO, FAR]);
    assert_eq!(no.stars()[0], 4);
    s.step(&[FAR, NO, STOP]);
    assert_eq!(s.stars()[0], 1);
    assert_eq!(s.stars()[6], 0);
    let mut resumed = Sim::restore(&s.snapshot()).unwrap();
    for _ in 0..1100 {
        if s.stars()[0] == 3 {
            break;
        }
        s.step(&[]);
        resumed.step(&[]);
    }
    assert_eq!(s.snapshot(), resumed.snapshot());
    assert_eq!(s.stars()[0], 3);
    assert_eq!(s.stars()[6], v[16]);
    assert_eq!(
        s.story_notes()
            .iter()
            .filter(|s| s.contains("même vœu"))
            .count(),
        2
    );
}

#[test]
fn interruption_releases_both_and_never_grants_a_memory() {
    let before = offer().snapshot();
    for cause in 0..6 {
        let mut s = Sim::restore(&before).unwrap();
        let v = s.stars();
        s.step(&[FAR]);
        match cause {
            0 => s.force_weather(sim::Weather::Rain, 20000),
            1 => s
                .map_mut()
                .set_feature(v[13], v[14], sim::Feature::WallWood),
            2 => s.step(&[Command::TriggerRaid]),
            3 => s.step(&[Command::MoveTo {
                pawn: v[1],
                x: v[8],
                y: v[9],
            }]),
            4 => {
                s.map_mut().set_feature(1, 1, sim::Feature::Tree);
                s.step(&[Command::Ignite { x: 1, y: 1 }])
            }
            _ => {
                for _ in 0..700 {
                    if s.stars()[6] > 0 {
                        break;
                    }
                    s.step(&[])
                }
                assert_eq!(s.stars()[6], 1);
                s.step(&[STOP]);
            }
        }
        s.step(&[]);
        assert!(s.stars()[0] >= 6, "cause {cause}");
        assert!(s.pawns().iter().all(|p| p.job != sim::Job::Stargaze));
        assert!(!s.story_notes().iter().any(|s| s.contains("même vœu")));
    }
}

#[test]
fn silence_does_not_assign_a_job() {
    let mut s = offer();
    let mut no = Sim::restore(&s.snapshot()).unwrap();
    for t in 0..900 {
        s.step(&[]);
        no.step(if t == 0 { &[NO] } else { &[] });
        assert_eq!(s.pawns(), no.pawns());
    }
    assert_eq!(s.stars()[0], 5);
}
