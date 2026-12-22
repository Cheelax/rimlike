use sim::{Biome, Command, ItemKind, Sim};
const YES: Command = Command::SeekStone { choice: 1 };
const NO: Command = Command::SeekStone { choice: 0 };
const STOP: Command = Command::SeekStone { choice: 2 };
fn ore(s: &Sim) -> u32 {
    s.items()
        .iter()
        .filter(|i| i.kind == ItemKind::Ore)
        .map(|i| i.count)
        .sum()
}
#[test]
#[ignore = "mesures comparées du lendemain"]
fn foundations() {
    println!("k,biome,seed,site,fed,offer,result,ticks,hunger,rest,ore,stored_ore,meals");
    for k in [1, 30] {
        for b in [Biome::TemperateForest, Biome::Desert] {
            for seed in 1..=12 {
                let mut s = Sim::new_scaled(seed, 48, 48, b, k);
                for _ in 0..=8280 * k {
                    s.step(&[])
                }
                if s.stars().is_empty() {
                    continue;
                }
                for c in [1, 2] {
                    let mut t = Sim::restore(&s.snapshot()).unwrap();
                    t.step(&[Command::WatchStars { choice: c }]);
                    while t.stars()[0] < 3 {
                        t.step(&[])
                    }
                    assert_eq!(t.stars()[0], 3);
                    for fed in [0, 1] {
                        let mut a = Sim::restore(&t.snapshot()).unwrap();
                        if fed == 1 {
                            for p in a.pawns().to_vec() {
                                if p.is_colonist() {
                                    let (x, y) = p.tile();
                                    a.spawn_item(ItemKind::Meal, 1, x, y)
                                }
                            }
                        }
                        while a.tick() <= 16080 * u64::from(k) {
                            a.step(&[])
                        }
                        let row = a.stars();
                        if row.len() == 18 {
                            println!("{k},{b:?},{seed},{c},{fed},0,-,-,-,-,-,-,-");
                            continue;
                        }
                        let mut control = Sim::restore(&a.snapshot()).unwrap();
                        let id = row[19];
                        let start = a.tick();
                        a.step(&[YES]);
                        control.step(&[]);
                        while matches!(a.stars()[18], 0..=3 | 10)
                            && a.tick() - start < 6000 * u64::from(k)
                        {
                            a.step(&[]);
                            control.step(&[])
                        }
                        let stats = |s: &Sim| {
                            let p = s.pawns().iter().find(|p| p.id == id).unwrap();
                            [
                                p.hunger,
                                p.rest,
                                ore(s),
                                s.stored_totals()[16],
                                s.items()
                                    .iter()
                                    .filter(|i| i.kind == ItemKind::Meal)
                                    .map(|i| i.count)
                                    .sum(),
                            ]
                        };
                        let before = stats(&control);
                        print!(
                            "{k},{b:?},{seed},{c},{fed},1,{},{}",
                            a.stars()[18],
                            a.tick() - start
                        );
                        for (v, w) in stats(&a).into_iter().zip(before) {
                            print!(",{}", v as i32 - w as i32)
                        }
                        println!();
                    }
                }
            }
        }
    }
}

fn morning() -> Sim {
    let bytes = include_bytes!("fixtures/stone-v36.bin");
    let mut s = Sim::restore(bytes).unwrap();
    assert_eq!(s.snapshot(), bytes);
    s.step(&[]);
    assert_eq!(s.stars()[18], 0);
    s
}
#[test]
fn round_trip() {
    let mut s = morning();
    let v = s.stars();
    let before = ore(&s);
    s.step(&[YES, NO, STOP]);
    assert_eq!(s.stars()[18], 10);
    let mut resumed = Sim::restore(&s.snapshot()).unwrap();
    while s.stars()[18] == 10 && s.tick() < 20000 {
        s.step(&[]);
        resumed.step(&[]);
    }
    assert_eq!(s.snapshot(), resumed.snapshot());
    assert_eq!(s.stars()[18], 1);
    for phase in 1..=3 {
        assert_eq!(s.stars()[18], phase);
        let mut copy = Sim::restore(&s.snapshot()).unwrap();
        while s.stars()[18] == phase && s.tick() < 22000 {
            assert_eq!(ore(&s), before);
            s.step(&[]);
            copy.step(&[]);
        }
        assert_eq!(s.snapshot(), copy.snapshot());
    }
    assert_eq!(s.stars()[18], 4);
    assert_eq!(
        s.pawns().iter().find(|p| p.id == v[19]).unwrap().tile(),
        (v[22], v[23])
    );
    for _ in 0..100 {
        s.step(&[YES, NO, STOP])
    }
    assert_eq!(ore(&s), before + 1);
}
#[test]
fn keep_sleeping() {
    let mut s = morning();
    let mut silent = morning();
    s.step(&[NO, YES]);
    silent.step(&[]);
    for _ in 0..1800 {
        s.step(&[]);
        silent.step(&[])
    }
    assert_eq!(s.stars()[18], 6);
    assert_eq!(silent.stars()[18], 7);
    assert_eq!(s.pawns(), silent.pawns());
    assert_eq!(s.items(), silent.items());
}
#[test]
fn interruption() {
    for cause in 0..5 {
        let mut s = morning();
        let v = s.stars();
        let before = ore(&s);
        s.step(&[YES]);
        while s.stars()[18] == 10 && s.tick() < 20000 {
            s.step(&[])
        }
        assert_eq!(s.stars()[18], 1);
        match cause {
            0 => s
                .map_mut()
                .set_feature(v[20], v[21], sim::Feature::WallWood),
            1 => s.step(&[Command::TriggerRaid]),
            2 => s.step(&[Command::MoveTo {
                pawn: v[19],
                x: v[22],
                y: v[23],
            }]),
            3 => {
                s.map_mut().set_feature(1, 1, sim::Feature::Tree);
                s.step(&[Command::Ignite { x: 1, y: 1 }])
            }
            _ => {
                while s.stars()[18] < 3 && s.tick() < 22000 {
                    s.step(&[])
                }
                assert_eq!(s.stars()[29], 1);
                s.step(&[STOP])
            }
        }
        s.step(&[]);
        assert!(s.stars()[18] >= 8, "{cause}");
        assert_eq!(ore(&s), before);
        assert!(s.pawns().iter().all(|p| p.job != sim::Job::SeekStone));
    }
}
