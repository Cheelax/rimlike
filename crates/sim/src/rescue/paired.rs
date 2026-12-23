use super::*;
use crate::Biome;

// Geler les entrées sur la référence avant de rejouer sur les deux moteurs.
#[test]
#[ignore]
fn paired_triage() {
    let dir = std::env::var("AID_DIR").unwrap();
    for (tag, biome) in [("F", Biome::TemperateForest), ("D", Biome::Desert)] {
        for seed in 1..=32 {
            let mut s = Sim::new_in_biome(seed, 64, 64, biome);
            s.step(&[Command::TriggerRaid]);
            while s.tick() < 4000 && s.urgent_patient().is_none() {
                s.step(&[]);
            }
            for offset in [30, 60, 300, 750, 1050] {
                let label = format!("{tag}{seed}-{offset}");
                let file = format!("{dir}/{label}.bin");
                if std::env::var_os("AID_FREEZE").is_some() {
                    let mut t = s.clone();
                    for _ in 0..offset {
                        t.step(&[]);
                    }
                    std::fs::write(&file, t.snapshot()).unwrap();
                }
                let t = Sim::restore(&std::fs::read(file).unwrap()).unwrap();
                if let Some(id) = t.urgent_patient() {
                    measure(&label, t, id);
                }
            }
        }
    }
    for offset in [30, 60, 120, 180] {
        let mut t = Sim::restore(include_bytes!(
            "../../../../docs/benchmarks/recits/remplacement-avant.bin"
        ))
        .unwrap();
        for _ in 0..offset {
            t.step(&[]);
        }
        measure(&format!("C2-{offset}"), t, 3);
    }
}

fn measure(label: &str, t: Sim, id: u32) {
    let row = t.first_aid(id);
    if matches!(label, "F2-30" | "F2-60") && row[2] == 1 {
        observe(label, t, id, 2, 2, None);
        return;
    }
    if row[2] != 3 || row.len() < 14 || row[13] != 0 {
        return;
    }
    // Même cohorte sur les deux versions, y compris si un contact
    // anticipé rend désormais un ancien rendez-vous chiffrable.
    let goal = t.medic(id).unwrap().path[0];
    if chebyshev(
        (goal.0.into(), goal.1.into()),
        t.patient(id).unwrap().tile(),
    ) > 1
    {
        return;
    }
    let mut k = 14 + 2 * row[12] as usize;
    while k < row.len() && row[k + 9] != 0 {
        k += 10 + 2 * row[k + 8] as usize;
    }
    let order = (k < row.len()).then(|| Command::ReplaceMedic {
        serial: row[0],
        seen: row[1],
        patient: id,
        owner: row[4],
        helper: row[k],
        job: row[k + 1] as u8,
        delay: row[k + 6],
        danger: row[k + 4],
    });
    observe(
        label,
        t,
        id,
        row[4],
        if order.is_some() { row[k] } else { row[4] },
        order,
    );
}

fn observe(label: &str, t: Sim, id: u32, owner: u32, candidate: u32, order: Option<Command>) {
    for replace in 0..=u8::from(order.is_some()) {
        let mut s = t.clone();

        let trace = std::env::var_os("AID_TRACE").is_some();
        if trace {
            println!("scene,{label},{replace},{id},{owner},{candidate}");
        }
        let mut last = None;
        let mut exposure = [0u32; 2];
        let (mut stop, mut lost, mut exposed, mut busy) = (0, 0, 0, 0);
        for d in 1..=1800 {
            let decision =
                (trace && label == "F4-60" && replace == 1 && d == 617).then(|| s.clone());
            let bleeding = s.patient(id).is_some_and(Pawn::is_bleeding);
            s.step(if d == 1 && replace == 1 {
                order.as_slice()
            } else {
                &[]
            });
            if let Some(before) = decision {
                before.trace_routes(&s, owner);
            }
            for (counter, who) in exposure.iter_mut().zip([owner, candidate]) {
                if let Some(p) = s.pawns.iter().find(|p| p.id == who) {
                    *counter += u32::from(s.route_danger(&[p.tile()]) > 0);
                }
            }
            let mut helpers = s.pawns.iter().filter(
                |h| matches!(h.job,Job::Tend{target,..}|Job::Rescue{target,..} if target==id),
            );
            let h = helpers.next();
            assert!(helpers.next().is_none());
            let current = h.map(|p| p.id);
            if trace
                && (label == "F4-60" && replace == 1
                    || matches!(label, "F16-30" | "F16-60" | "F16-300" | "D4-30" | "D4-60")
                        && replace == 0)
            {
                for who in [owner, id] {
                    if let Some(p) = s.pawns.iter().find(|p| p.id == who) {
                        let (x, y) = p.tile();
                        println!(
                            "etat,{d},{who},{x},{y},{},{},{},{},{},{},{},{}",
                            p.hp,
                            p.blood,
                            p.bleed_rate(),
                            p.injuries.len(),
                            p.job.code(),
                            s.route_danger(&[p.tile()]),
                            current.unwrap_or(0),
                            h.is_some_and(|q| s.route_danger(&[q.tile()]) > 0) as u8
                        );
                    }
                }
            }
            if last.is_some() && last != current && s.patient(id).is_some() {
                lost += 1;
            }
            last = current;
            if let Some(p) = h {
                busy += 1;
                exposed += u32::from(s.route_danger(&[p.tile()]) > 0);
                if stop == 0
                    && bleeding
                    && matches!(p.job,Job::Tend{progress,..} if progress>=HEMOSTASIS_TICKS*100)
                    && s.pawns
                        .iter()
                        .any(|q| q.id == id && q.is_alive() && !q.is_bleeding())
                {
                    stop = d;
                }
            }
        }
        let [v, a, b] = [id, owner, candidate]
            .map(|x| u8::from(s.pawns.iter().any(|p| p.id == x && p.is_alive())));
        println!(
            "pair,{label},{replace},{stop},{lost},{exposed},{busy},{v},{a},{b},{},{},{},{:016x},{}",
            s.job_paths(),
            exposure[0],
            exposure[1],
            t.state_hash(),
            if replace == 1 {
                postcard::to_allocvec(order.as_ref().unwrap())
                    .unwrap()
                    .iter()
                    .map(|b| format!("{b:02x}"))
                    .collect::<String>()
            } else {
                String::new()
            }
        );
    }
}

impl Sim {
    // Réservé au banc. Une flèche ratée compte comme un tir sans dégâts.
    pub(crate) fn trace_strike(&self, i: usize, k: usize, kind: &str, damage: u32) {
        if self.pawns[k].is_colonist() && std::env::var_os("AID_TRACE").is_some() {
            println!(
                "coup,{},{},{},{kind},{damage},{}",
                self.tick + 1,
                self.pawns[i].id,
                self.pawns[k].id,
                chebyshev(self.pawns[i].tile(), self.pawns[k].tile())
            );
        }
    }

    fn trace_routes(&self, next: &Sim, owner: u32) {
        let p = self.pawns.iter().find(|p| p.id == owner).unwrap();
        let q = next.pawns.iter().find(|p| p.id == owner).unwrap();
        for (label, h) in [("avant", p), ("après", q)] {
            let path: Vec<_> = h.path.iter().rev().copied().collect();
            for e in self
                .pawns
                .iter()
                .filter(|e| e.is_raider_like() && e.is_alive() && !e.is_downed())
            {
                let from = e.tile();
                let mut walker = p.clone();
                walker.set_path(path.clone());
                let mut ticks = 0;
                let mut exposed = 0;
                let mut visible = 0;
                while walker.is_moving() && ticks < 1000 {
                    walker.advance(&self.map);
                    ticks += 1;
                    if chebyshev(from, walker.tile())
                        <= if e.weapon == Some(ItemKind::Bow) {
                            research::bow_range(
                                crate::combat::BOW_RANGE,
                                self.research.is_done(Tech::Archery),
                            )
                        } else {
                            1
                        }
                    {
                        exposed += 1;
                        visible +=
                            u32::from(crate::combat::line_of_sight(&self.map, from, walker.tile()));
                    }
                }
                println!(
                    "trajet,{label},{path:?},{ticks},{},{from:?},{:?},{},{exposed},{visible}",
                    e.id, e.weapon, e.attack_cooldown
                );
            }
        }
    }
}
