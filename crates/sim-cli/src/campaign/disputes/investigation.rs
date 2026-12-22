//! Rejeux appariés et détail des duos, hors du chronométrage historique.
use super::*;

#[cfg(feature = "job-metrics")]
pub(super) fn prairies() {
    println!(
        "seed,foyer,lieu,vivants,dialogues,duos,intervalle_min,debuts,choix_vides,proches_libres,garde,disponibles,bavardage,travail,transport,recolte,hash"
    );
    for seed in 1..=12 {
        for strategy in [Strategy::Campaign, Strategy::Hearth] {
            for enabled in [false, true] {
                let mut s = Sim::new_in_biome(seed, 64, 64, Biome::Grassland);
                let enclosure = starting_center(&s).and_then(|at| choose_enclosure(&s, at));
                let mut placed = 0;
                let mut m = Meetings {
                    jobs: vec![0; 33],
                    ..Default::default()
                };
                for _ in 0..LIMIT / PLAN_INTERVAL {
                    let mut batch = orders(&s, strategy, enclosure);
                    place(&s, enabled, &mut placed, &mut batch);
                    for dt in 0..PLAN_INTERVAL {
                        s.step(if dt == 0 { &batch } else { &[] });
                        m.observe(&s, true);
                    }
                }
                let duos = m
                    .by_pair
                    .iter()
                    .map(|((a, b), (count, _))| format!("{a}-{b}={count}"))
                    .collect::<Vec<_>>()
                    .join(" ");
                println!(
                    "{seed},{},{enabled},{},{},{duos},{},{},{},{},{},{},{},{},{},{},{:016x}",
                    strategy == Strategy::Hearth,
                    colonist_ids(&s).len(),
                    m.completed,
                    m.min_gap.unwrap_or_default(),
                    m.starts,
                    s.job_metrics()[1],
                    m.both,
                    m.guard,
                    m.available,
                    m.jobs[25],
                    m.work(),
                    m.jobs[5],
                    m.harvest,
                    s.state_hash()
                );
            }
        }
    }
}

#[cfg(not(feature = "job-metrics"))]
pub(super) fn extension() {
    println!("biome,seed,lieu,pose,vivants,adaptatif,extinction,ticks_communs,us1,us2,us3,hash");
    for biome in [Biome::Grassland, Biome::TemperateForest, Biome::Desert] {
        for seed in 13..=36 {
            let fresh = || Sim::new_in_biome(seed, 64, 64, biome);
            let mut games = [fresh(), fresh(), fresh()];
            let enclosure =
                starting_center(&games[0]).and_then(|at| choose_enclosure(&games[0], at));
            let mut placed = 0;
            let mut tape = Vec::new();
            let mut lost = [0; 2];
            for _ in 0..LIMIT / PLAN_INTERVAL {
                let base = orders(&games[0], Strategy::Campaign, enclosure);
                let mut fixed = base.clone();
                let mut adaptive = orders(&games[2], Strategy::Campaign, enclosure);
                place(&games[0], true, &mut placed, &mut fixed);
                adaptive.extend_from_slice(&fixed[base.len()..]);
                for (i, batch) in [&base, &fixed, &adaptive].into_iter().enumerate() {
                    for dt in 0..PLAN_INTERVAL {
                        games[i].step(if dt == 0 { batch } else { &[] });
                        if i < 2
                            && lost[i] == 0
                            && !games[i]
                                .pawns()
                                .iter()
                                .any(|p| p.is_colonist() && p.is_alive())
                        {
                            lost[i] = games[i].tick();
                        }
                    }
                }
                tape.push([base, fixed]);
            }
            // Même préfixe avec au moins un colon vivant de chaque côté.
            let common = lost
                .iter()
                .filter(|&&t| t != 0)
                .min()
                .copied()
                .unwrap_or(LIMIT);
            let mut times = [[0; 3]; 2];
            for pass in 0..3 {
                for i in [pass % 2, 1 - pass % 2] {
                    let mut s = fresh();
                    let start = Instant::now();
                    for t in 0..common {
                        s.step(if t % PLAN_INTERVAL == 0 {
                            &tape[(t / PLAN_INTERVAL) as usize][i]
                        } else {
                            &[]
                        });
                    }
                    times[i][pass] = start.elapsed().as_micros();
                    for t in common..LIMIT {
                        s.step(if t % PLAN_INTERVAL == 0 {
                            &tape[(t / PLAN_INTERVAL) as usize][i]
                        } else {
                            &[]
                        });
                    }
                    assert_eq!(s.snapshot(), games[i].snapshot());
                }
            }
            for i in 0..2 {
                let [a, b, c] = times[i];
                println!(
                    "{},{seed},{},{},{},{},{},{common},{a},{b},{c},{:016x}",
                    biome as u8,
                    i == 1,
                    placed * i as u64,
                    colonist_ids(&games[i]).len(),
                    colonist_ids(&games[i * 2]).len(),
                    lost[i],
                    games[i].state_hash()
                );
            }
        }
    }
}
