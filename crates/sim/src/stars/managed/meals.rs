//! Rejeu alimentaire indépendant. Le site zéro ne répond à aucune invitation.
use super::*;
use crate::{BuildKind, Faction, Job, Material};

#[derive(Default, Clone)]
struct Trace {
    raw: [u64; 3],
    meals: [u32; 3],
    site: u8,
    x: u32,
    y: u32,
    first: [u64; 3],
    kind: [u8; 3],
    stock: [bool; 3],
    window: [u32; 3],
    zero: [u64; 3],
    hunt: u64,
    butcher: u64,
    cook: u64,
    corpse: u64,
    meat: u64,
    wood: u64,
    spot: u64,
    fire: u64,
    meal: u64,
    game: u32,
    armed: u64,
    work: u64,
    action: u64,
    stored: u64,
}
impl Trace {
    fn run(&mut self, s: &mut Sim, end: u64, k: u32, mode: u8) {
        while s.tick() < end {
            let tick = s.tick();
            let mut before = [(0, 0, false); 3];
            for p in s.pawns().iter().filter(|p| p.is_colonist() && p.is_alive()) {
                let j = p.id as usize - 1;
                before[j].0 = p.hunger;
                if let Job::Eat { item } = p.job {
                    if let Some(q) = s.items().iter().find(|q| q.id == item) {
                        before[j].1 = q.kind as u8;
                        before[j].2 = s.map().zone(q.x, q.y) == Zone::Stockpile;
                    }
                }
                if p.weapon.is_some() && self.armed == 0 {
                    self.armed = tick + 1;
                }
                match p.job.code() {
                    20 => self.hunt += 1,
                    21 => self.butcher += 1,
                    11 => self.cook += 1,
                    _ => {}
                }
                if p.job.code() != 0 {
                    self.work += 1
                }
            }
            if tick % (1800 * u64::from(k)) == 0 {
                self.game = self.game.max(
                    s.pawns()
                        .iter()
                        .filter(|p| p.faction == Faction::Animal && p.is_alive())
                        .count() as u32,
                );
            }
            let at = 16080 * u64::from(k) + 1;
            if self.site != 0 && tick == 8280 * u64::from(k) + 1 {
                s.step(&[Command::WatchStars { choice: self.site }]);
            } else if mode > 0
                && self.action == 0
                && self.corpse > 0
                && tick >= self.corpse + 120
                && tick % (1800 * u64::from(k)) != 0
            {
                // Une seule décision, sur une case libre hors zones.
                let (x, y) = (0..48)
                    .flat_map(|x| (0..48).map(move |y| (x, y)))
                    .filter(|&(x, y)| {
                        crate::build::can_place(s.map(), BuildKind::CraftingSpot, x, y)
                            && s.map().zone(x, y) == Zone::None
                            && !s.items().iter().any(|q| (q.x, q.y) == (x, y))
                            && !s.blueprints().iter().any(|q| (q.x, q.y) == (x, y))
                    })
                    .min_by_key(|&(x, y)| (crate::map::chebyshev((20, 24), (x, y)), x, y))
                    .unwrap();
                self.action = tick;
                self.x = x;
                self.y = y;
                s.step(&[Command::Build {
                    kind: BuildKind::CraftingSpot,
                    material: Material::Wood,
                    x0: x as i32,
                    y0: y as i32,
                    x1: x as i32,
                    y1: y as i32,
                }]);
            } else if self.site != 0 && tick == at + 180 {
                s.step(&[YES]);
            } else {
                manage(s, tick + 1, k);
            }
            let now = s.tick();
            for p in s.pawns().iter().filter(|p| p.is_colonist() && p.is_alive()) {
                let j = p.id as usize - 1;
                if p.hunger == 0 {
                    self.zero[j] += 1;
                }
                if p.hunger > before[j].0 {
                    assert_ne!(before[j].1, 0);
                    self.meals[j] += 1;
                    if before[j].1 != ItemKind::Meal as u8 && self.raw[j] == 0 {
                        self.raw[j] = now;
                    }
                    if self.first[j] == 0 {
                        self.first[j] = now;
                        self.kind[j] = before[j].1;
                        self.stock[j] = before[j].2;
                    }
                    if now > at {
                        self.window[j] += 1;
                    }
                }
            }
            for q in s.items() {
                if q.kind.is_animal_corpse() && self.corpse == 0 {
                    self.corpse = now;
                }
                if q.kind == ItemKind::Wood && self.wood == 0 {
                    self.wood = now;
                }
                if q.kind == ItemKind::Meat && self.meat == 0 {
                    self.meat = now;
                }
                if q.kind == ItemKind::Meal && self.meal == 0 {
                    self.meal = now;
                }
                if q.kind.is_food() && self.stored == 0 && s.map().zone(q.x, q.y) == Zone::Stockpile
                {
                    self.stored = now;
                }
            }
            if self.spot == 0 && s.map().crafting_spot_count() > 0 {
                self.spot = now;
            }
            if self.fire == 0 && s.map().campfire_count() > 0 {
                self.fire = now;
            }
        }
    }
}

#[test]
#[ignore = "Rejeu depuis la fondation, avec et sans poste"]
fn meals() {
    SUPPLY.set(true);
    println!(
        "food,mode,k,biome,seed,site,offer,w1,w2,game,armed,hunt,corpse,action,x,y,wood,spot,butcher,meat,fire,cook,meal,stored,work,alive,hunger,rest,food,stock,wood_left,first1,kind1,stock1,zero1,window1,raw1,meals1,first2,kind2,stock2,zero2,window2,raw2,meals2,first3,kind3,stock3,zero3,window3,raw3,meals3"
    );
    for mode in 0..2 {
        for k in [1, 30] {
            for b in [Biome::Desert, Biome::TemperateForest] {
                for seed in 1..=12 {
                    let mut s = Sim::new_scaled(seed, 48, 48, b, k);
                    let mut trace = Trace::default();
                    let at = 16080 * u64::from(k) + 1;
                    trace.run(&mut s, 8280 * u64::from(k) + 1, k, mode);
                    for site in if mode == 0 && b == Biome::Desert && !s.stars().is_empty() {
                        0..=2
                    } else {
                        0..=0
                    } {
                        let mut t = s.clone();
                        let mut a = trace.clone();
                        a.site = site;
                        a.run(&mut t, at, k, mode);
                        let r = t.stars();
                        let offer = site != 0 && r.len() > 18;
                        a.run(&mut t, at + u64::from(1800 * k.max(2)) + 2400, k, mode);
                        let [alive, hunger, rest, food, ..] = stats(&t);
                        let stock = t.stored_totals();
                        let mut line = format!(
                            "food,{mode},{k},{b:?},{seed},{site},{offer},{},{}",
                            r.get(1).unwrap_or(&0),
                            r.get(2).unwrap_or(&0)
                        );
                        for v in [
                            u64::from(a.game),
                            a.armed,
                            a.hunt,
                            a.corpse,
                            a.action,
                            u64::from(a.x),
                            u64::from(a.y),
                            a.wood,
                            a.spot,
                            a.butcher,
                            a.meat,
                            a.fire,
                            a.cook,
                            a.meal,
                            a.stored,
                            a.work,
                        ] {
                            line += &format!(",{v}");
                        }
                        line += &format!(
                            ",{alive},{hunger},{rest},{food},{},{}",
                            stock[2] + stock[3] + stock[4] + stock[12],
                            stock[0]
                        );
                        for j in 0..3 {
                            line += &format!(
                                ",{},{},{},{},{},{},{}",
                                a.first[j],
                                a.kind[j],
                                a.stock[j],
                                a.zero[j],
                                a.window[j],
                                a.raw[j],
                                a.meals[j]
                            );
                        }
                        println!("{line}");
                    }
                }
            }
        }
    }
}
