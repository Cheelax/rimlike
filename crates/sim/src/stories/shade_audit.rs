//! Mesures hors jeu. Les trois branches relisent le même snapshot.
use super::*;
use crate::{Command, Pawn, climate::Climate};

pub(super) fn maps(series: &str, biome: Biome) -> Vec<(u64, Climate)> {
    if series == "globe" {
        return include_str!("../../tests/fixtures/shade-climates.csv")
            .lines()
            .skip(1)
            .filter_map(|line| {
                let mut cells = line.split(',');
                if cells.next()?.parse::<u8>().unwrap() != biome as u8 {
                    return None;
                }
                let seed = cells.nth(1)?.parse().unwrap();
                Some((
                    seed,
                    Climate::new(
                        cells.next()?.parse().unwrap(),
                        cells.next()?.parse().unwrap(),
                    ),
                ))
            })
            .collect();
    }
    let climate = if series == "chaud" {
        Climate::new(380, 0)
    } else {
        Climate::default()
    };
    (1..=32).map(|seed| (seed, climate)).collect()
}

#[derive(Default, Copy, Clone, Debug)]
struct Exposure {
    ticks: u32,
    hot: u32,
    excess: i32,
    work: u32,
}
impl Exposure {
    fn add(&mut self, q: &Pawn) {
        self.ticks += 1;
        self.hot += u32::from(q.comfort > HOT_MOOD_TEMP);
        self.excess += (q.comfort - HOT_MOOD_TEMP).max(0);
        self.work += u32::from(matches!(q.job.code(),2..=5|8..=11|18|20|21|24|30));
    }
}

pub(super) fn trace(s: &Sim, k: u32, seed: u64) {
    let p = s.tail.shade.active.as_ref().unwrap();
    let idx = s.shade_pair(p).unwrap();
    let routes = s.shade_paths(p, idx).unwrap();
    let times = [0, 1].map(|j| {
        s.walk_ticks(&mut s.pawns[idx[j]].clone(), &routes[j])
            .unwrap()
    });
    let short = usize::from(times[1] < times[0]);
    let detail = matches!((k, seed), (1, 13) | (30, 16));
    if detail || matches!(seed, 23 | 25 | 30 | 31) {
        if let Ok(dir) = std::env::var("SHADE_DIR") {
            std::fs::write(
                std::path::Path::new(&dir).join(format!("desert{seed}.bin")),
                s.snapshot(),
            )
            .unwrap();
        }
        println!("aperçu {:?}", &s.story()[..10]);
    }
    let serial = s.tail.stories.as_ref().unwrap().serial;
    let mut phases = [[0usize; 900]; 2];
    for branch in 0..if detail { 3 } else { 2 } {
        let mut a = Sim::restore(&s.snapshot()).unwrap();
        let mut metrics = [[Exposure::default(); 5]; 2];
        let mut paused_path = None;
        let mut first_end = true;
        let delay = times[0].abs_diff(times[1]);
        for tick in 0..900 {
            // Variante expérimentale. Le premier marche un tick, puis attend
            // sur place, avec son emploi interruptible. Ne jamais rétablir un trajet
            // après un ordre prioritaire ou une interruption.
            if branch == 2 && delay > 0 && times[short] > 1 {
                if let Some(q) = a
                    .pawns
                    .iter_mut()
                    .find(|q| q.id == p.ids[short] && q.job == Job::Shade)
                {
                    if tick == 1 {
                        paused_path = Some(std::mem::take(&mut q.path));
                    }
                    if tick == delay as usize + 1 {
                        if let Some(path) = paused_path.take() {
                            q.path = path;
                        }
                    }
                }
            }
            let moving = p
                .ids
                .map(|id| a.pawns.iter().any(|q| q.id == id && q.is_moving()));
            if tick == 0 {
                a.step(&[Command::ChooseStory {
                    serial,
                    choice: u8::from(branch == 1),
                }]);
            } else {
                a.step(&[]);
            }
            let active = a.tail.shade.active.as_ref();
            for j in 0..2 {
                let Some(q) = a.pawns.iter().find(|q| q.id == p.ids[j]) else {
                    continue;
                };
                let phase = if branch == 1 {
                    phases[j][tick]
                } else if let Some(scene) = active {
                    if scene.together > 0 {
                        2
                    } else if j == short && paused_path.is_some() {
                        4
                    } else if (moving[j] && tick > 0) || (tick == 0 && times[j] > 0) {
                        0
                    } else {
                        1
                    }
                } else {
                    3
                };
                if branch == 0 {
                    phases[j][tick] = phase;
                }
                metrics[j][phase].add(q);
                if (first_end && active.is_none()) || tick == 899 {
                    println!(
                        "K{k} {seed} b{branch} t{} {} faim {} repos {} avis {} santé {} blessures {} habit {:?} emploi {} humeur {} air {} feu {} raid {}",
                        tick + 1,
                        q.name,
                        q.hunger,
                        q.rest,
                        q.opinion_of(p.ids[1 - j]),
                        q.hp,
                        q.injuries.len(),
                        q.apparel,
                        q.job.code(),
                        q.mood(),
                        a.outdoor_temperature(),
                        a.map.fire_count(),
                        a.raid_status()[1]
                    );
                }
            }
            if first_end && active.is_none() {
                println!(
                    "issue {:?}",
                    a.story_notes()
                        .into_iter()
                        .filter(|line| line.contains("bonus") || line.contains("pause achevée"))
                        .collect::<Vec<_>>()
                );
                first_end = false;
            }
        }
        if detail {
            assert_eq!(a.tail.shade.memory.is_some(), branch != 1);
            for j in [0, 1] {
                println!(
                    "K{k} {seed} b{branch} {} marche, attente, pause, suite, départ décalé {:?}",
                    p.names[j], metrics[j]
                );
            }
        }
    }
}

#[test]
#[ignore = "mesure des choix sur sauvegardes exportées et témoins préparés"]
fn shade_replay() {
    let dir = std::env::var("SHADE_DIR").unwrap();
    let mut files = std::fs::read_dir(dir)
        .unwrap()
        .flatten()
        .map(|f| f.path())
        .filter(|p| {
            p.file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("offre-")
                && p.extension().is_some_and(|e| e == "bin")
        })
        .collect::<Vec<_>>();
    files.sort();
    for k in [1, 30] {
        files.push(
            std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join(format!("tests/fixtures/shade{k}.bin")),
        );
    }
    for path in files {
        let bytes = std::fs::read(&path).unwrap();
        let initial = Sim::restore(&bytes).unwrap();
        let pair = initial.tail.shade.active.as_ref().unwrap();
        let serial = initial.tail.stories.as_ref().unwrap().serial;
        println!(
            "rejeu {:?} {}",
            path.file_name().unwrap(),
            initial.story()[2].replace('\n', " ")
        );
        for choice in [1, 0, 2] {
            if choice == 2 && initial.story()[15].is_empty() {
                continue;
            }
            let mut s = Sim::restore(&bytes).unwrap();
            let mut totals = [Exposure::default(); 2];
            let mut phases = [[0; 4]; 2];
            let mut distance = [0; 2];
            let mut pos = pair
                .ids
                .map(|id| s.pawns.iter().find(|q| q.id == id).unwrap().tile());
            for t in 0..900 {
                let moving = pair
                    .ids
                    .map(|id| s.pawns.iter().any(|q| q.id == id && q.is_moving()));
                if t == 0 {
                    s.step(&[Command::ChooseStory { serial, choice }]);
                } else {
                    s.step(&[]);
                }
                for j in 0..2 {
                    let Some(q) = s.pawns.iter().find(|q| q.id == pair.ids[j]) else {
                        continue;
                    };
                    distance[j] += u32::from(pos[j] != q.tile());
                    pos[j] = q.tile();
                    totals[j].add(q);
                    if let Some(p) = &s.tail.shade.active {
                        let phase = if p.together > 0 {
                            3
                        } else if matches!(q.job, Job::ShadeWait { .. }) {
                            0
                        } else if (t == 0 && q.is_moving()) || (t > 0 && moving[j]) {
                            1
                        } else {
                            2
                        };
                        phases[j][phase] += 1;
                    }
                }
            }
            for j in 0..2 {
                let id = pair.ids[j];
                let other = pair.ids[1 - j];
                let before = initial.pawns.iter().find(|q| q.id == id).unwrap();
                if let Some(q) = s.pawns.iter().find(|q| q.id == id) {
                    println!(
                        "mesure {choice} {} cases {} phases {:?} {:?} repos {} {} avis {} {} faim {} {} souvenir {}",
                        q.name,
                        distance[j],
                        phases[j],
                        totals[j],
                        before.rest,
                        q.rest,
                        before.opinion_of(other),
                        q.opinion_of(other),
                        before.hunger,
                        q.hunger,
                        s.tail.shade.memory != initial.tail.shade.memory
                    );
                }
            }
            println!(
                "journal {:?}",
                s.story_notes()
                    .iter()
                    .filter(|n| n.contains("bonus") || n.contains("pause achevée"))
                    .collect::<Vec<_>>()
            );
        }
    }
}
