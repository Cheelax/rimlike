use crate::{Biome, Command, Designation, ItemKind, Sim, Zone};
fn manage(s: &mut Sim, end: u64, k: u32) {
    while s.tick() < end {
        let mut orders = vec![];
        if s.tick() % (1800 * u64::from(k)) == 0 && SUPPLY.get() {
            if s.tick() == 0 {
                orders.push(Command::Designate {
                    kind: Designation::Chop,
                    x0: 17,
                    y0: 17,
                    x1: 30,
                    y1: 30,
                });
                orders.push(Command::Build {
                    kind: crate::BuildKind::Campfire,
                    material: crate::Material::Wood,
                    x0: 21,
                    y0: 24,
                    x1: 21,
                    y1: 24,
                });
            }
            for p in s
                .pawns()
                .iter()
                .filter(|p| p.faction == crate::Faction::Animal && p.is_alive())
            {
                orders.push(Command::Hunt {
                    animal: p.id,
                    on: true,
                });
            }
        }
        if s.tick() == 0 {
            orders.push(Command::SetZone {
                zone: Zone::Stockpile,
                x0: 22,
                y0: 22,
                x1: 26,
                y1: 26,
            });
            orders.push(Command::SetZone {
                zone: Zone::Growing,
                x0: 27,
                y0: 22,
                x1: 29,
                y1: 24,
            });
        }
        if s.tick() % (1800 * u64::from(k)) == 0 {
            let r = if s.tick() >= 14400 * u64::from(k) {
                0
            } else {
                14
            };
            orders.push(Command::Designate {
                kind: Designation::Harvest,
                x0: r,
                y0: r,
                x1: 47 - r,
                y1: 47 - r,
            });
        }
        s.step(&orders)
    }
}

thread_local! {static SUPPLY:std::cell::Cell<bool>=const {std::cell::Cell::new(false)};pub(super) static ROLL: std::cell::Cell<Option<bool>>=const {std::cell::Cell::new(None)};}
fn stats(s: &Sim) -> [i64; 6] {
    let mut a = [0; 6];
    for p in s.pawns().iter().filter(|p| p.is_colonist() && p.is_alive()) {
        a[0] += 1;
        a[1] += i64::from(p.hunger);
        a[2] += i64::from(p.rest);
    }
    for item in s.items() {
        if item.kind.is_food() {
            a[3] += i64::from(item.count)
        }
        if item.kind == ItemKind::Ore {
            a[4] += i64::from(item.count)
        }
    }
    a[5] = i64::from(s.stored_totals()[16]);
    a
}
#[test]
#[ignore = "48 fondations gérées, deux sites et témoin silencieux"]
fn managed() {
    SUPPLY.set(std::env::var_os("SUPPLY").is_some());
    println!(
        "csv,k,biome,seed,site,stage,danger,roll,food1,rest1,job1,food2,rest2,job2,offer,id,delay,result,control,wait,walk,ate,alive,hunger,rest,food,ore,stored,d_alive,d_hunger,d_rest,d_food,d_ore,d_stored,meals1,meals2,fires,attempt,final_id"
    );
    for k in [1, 30] {
        for b in [Biome::TemperateForest, Biome::Desert] {
            for seed in 1..=12 {
                let mut s = Sim::new_scaled(seed, 48, 48, b, k);
                manage(&mut s, 8280 * u64::from(k) + 1, k);
                if s.stars().is_empty() {
                    println!("csv,{k},{b:?},{seed},0");
                    continue;
                }
                for site in [1, 2] {
                    let mut t = s.clone();
                    t.step(&[Command::WatchStars { choice: site }]);
                    let at = 16080 * u64::from(k) + 1;
                    ROLL.set(None);
                    manage(&mut t, at, k);
                    let row = t.stars();
                    let mut data = format!(
                        "csv,{k},{b:?},{seed},{site},{},{},{}",
                        row[0],
                        t.emergency(),
                        ROLL.get().map_or(-1, i32::from)
                    );
                    for id in &row[1..3] {
                        let p = t.pawns().iter().find(|p| p.id == *id).unwrap();
                        data += &format!(",{},{},{}", p.hunger, p.rest, p.job.code());
                    }
                    let id = row.get(19).copied().unwrap_or(u32::MAX);
                    let mut control = t.clone();
                    let delay = 180;
                    let end = at + u64::from(1800 * k.max(2)) + 2400;
                    manage(&mut control, end, k);
                    let mut wait = 0;
                    let mut walk = 0;
                    let mut ate = false;
                    let mut previous = 0;
                    let mut jobs = [255; 2];
                    let mut meals = [0; 2];
                    let mut food = [0; 2];
                    let mut last_leg = 255;
                    let mut pass = None;
                    let relay = std::env::var_os("RELAY").is_some();
                    while t.tick() < end {
                        if let Some(trail) = &t.tail.trail {
                            let leg = trail.leg as u8;
                            if relay
                                && leg == 10
                                && pass.is_none()
                                && t.tick() % 6 == 0
                                && t.relief(trail).is_ok()
                            {
                                pass = Some(t.tick() + 120);
                            }
                            for (j, id) in row[1..3].iter().enumerate() {
                                let Some(p) = t.pawns().iter().find(|p| p.id == *id) else {
                                    continue;
                                };
                                let ate = t.tick() > at && p.hunger > food[j];
                                meals[j] += u32::from(ate);
                                if ate
                                    || last_leg != leg
                                    || (trail.active() && jobs[j] != p.job.code())
                                {
                                    let pos = p.tile();
                                    let path =
                                        t.colonist_path(pos, trail.target).unwrap_or_default();
                                    let back =
                                        t.colonist_path(trail.target, pos).unwrap_or_default();
                                    let mut walker = p.clone();
                                    let ticks =
                                        t.walk_ticks(&mut walker, &path).unwrap_or_default()
                                            + t.walk_ticks(&mut walker, &back).unwrap_or_default();
                                    println!(
                                        "trace,{k},{b:?},{seed},{site},{},{leg},{id},{pos:?},{:?},{},{ate},{:?},{},{},{ticks}",
                                        t.tick() - at,
                                        p.job,
                                        p.hunger,
                                        trail.target,
                                        path.len(),
                                        back.len()
                                    );
                                }
                                jobs[j] = p.job.code();
                                food[j] = p.hunger;
                            }
                            last_leg = leg;
                        }
                        if let Some(trail) = &t.tail.trail {
                            let leg = trail.leg as u8;
                            if leg == 10 {
                                wait += 1;
                            }
                            if (1..=3).contains(&leg) {
                                walk += 1;
                            }
                            if let Some(p) = t.pawns().iter().find(|p| p.id == id) {
                                if t.tick() != at && p.hunger > previous {
                                    ate = true;
                                }
                                previous = p.hunger;
                            }
                        }
                        if pass == Some(t.tick()) {
                            t.step(&[Command::SeekStone { choice: 3 }]);
                        } else if t.tick() == at + delay {
                            t.step(&[Command::SeekStone { choice: 1 }]);
                        } else {
                            let next = t.tick() + 1;
                            manage(&mut t, next, k);
                        }
                    }
                    let result = |s: &Sim| s.stars().get(18).map_or(-1, |v| *v as i32);
                    data += &format!(
                        ",{},{id},{delay},{},{},{wait},{walk},{ate}",
                        row.len() > 18,
                        result(&t),
                        result(&control)
                    );
                    let a = stats(&t);
                    for v in a {
                        data += &format!(",{v}")
                    }
                    for (v, w) in a.into_iter().zip(stats(&control)) {
                        data += &format!(",{}", v - w)
                    }
                    println!(
                        "{data},{},{},{},{},{}",
                        meals[0],
                        meals[1],
                        t.map().campfire_count(),
                        pass.map_or(0, |v| v - at),
                        t.tail.trail.as_ref().map_or(u32::MAX, |q| q.id)
                    );
                }
            }
        }
    }
}

fn hungry(seed: u64, b: Biome) -> Sim {
    let mut s = Sim::new_scaled(seed, 48, 48, b, 1);
    manage(&mut s, 8281, 1);
    s.step(&[Command::WatchStars { choice: 1 }]);
    manage(&mut s, 16081, 1);
    assert_eq!(s.stars()[34], 2);
    s
}
const YES: Command = Command::SeekStone { choice: 1 };
const NO: Command = Command::SeekStone { choice: 0 };
const STOP: Command = Command::SeekStone { choice: 2 };
#[test]
fn wait_for_food_without_reserving() {
    let mut s = hungry(4, Biome::TemperateForest);
    let mut control = s.clone();
    let id = s.stars()[19];
    let witness = |s: &Sim| s.pawns().iter().find(|p| p.id == id).unwrap().hunger;
    assert_eq!(witness(&s), 0);
    s.step(&[YES, NO, STOP]);
    control.step(&[]);
    assert_eq!(s.stars()[18], 10);
    let mut resumed = Sim::restore(&s.snapshot()).unwrap();
    while s.stars()[18] == 10 && s.tick() < 19700 {
        assert_eq!(s.pawns(), control.pawns());
        assert_eq!(s.items(), control.items());
        let next = s.tick() + 1;
        manage(&mut s, next, 1);
        manage(&mut control, next, 1);
        manage(&mut resumed, next, 1);
    }
    assert_eq!(s.stars()[18], 1);
    assert!(witness(&s) >= 240_000);
    assert_eq!(s.items(), control.items());
    assert_eq!(s.snapshot(), resumed.snapshot());
}
#[test]
fn pending_is_revocable_and_finite() {
    for cause in 0..5 {
        let mut s = hungry(6, Biome::Desert);
        let v = s.stars();
        s.step(&[YES, YES, STOP]);
        assert_eq!(s.stars()[18], 10);
        match cause {
            0 => s.step(&[STOP, YES]),
            1 => s.step(&[Command::TriggerRaid]),
            2 => s.step(&[Command::MoveTo {
                pawn: v[19],
                x: v[22],
                y: v[23],
            }]),
            3 => s
                .map_mut()
                .set_feature(v[20], v[21], crate::Feature::WallWood),
            _ => {}
        }
        manage(&mut s, 19681, 1);
        assert_eq!(s.stars()[18], [14, 15, 14, 9, 11][cause]);
        s.step(&[YES]);
        assert_eq!(s.stars()[18], [14, 15, 14, 9, 11][cause]);
        assert_eq!(stats(&s)[4], 0);
    }
}

#[test]
fn desert_relief() {
    let mut s = Sim::new_scaled(11, 48, 48, Biome::Desert, 1);
    manage(&mut s, 8281, 1);
    s.step(&[Command::WatchStars { choice: 2 }]);
    manage(&mut s, 16261, 1);
    s.step(&[YES]);
    manage(&mut s, 18611, 1);
    let initial = s.stars();
    assert_eq!(initial[18], 10);
    assert_eq!(initial[38], 0);
    let mut restored = Sim::restore(&s.snapshot()).unwrap();
    const PASS: Command = Command::SeekStone { choice: 3 };
    restored.step(&[STOP, PASS]);
    assert_eq!(restored.stars()[18], 14);
    s.step(&[PASS, PASS, STOP]);
    assert_eq!(s.stars()[18], 1);
    assert_eq!(s.stars()[19], initial[39]);
    assert_eq!(s.stars()[20..22], initial[20..22]);
    manage(&mut s, 22081, 1);
    assert!(matches!(s.stars()[18], 4 | 5));
    assert_eq!(stats(&s)[4], i64::from(s.stars()[18] == 4));
}
mod meals;
