use sim::{Biome, Command, Feature, Job, Sim};

fn raid() -> Sim {
    let mut s = Sim::new_in_biome(30, 64, 64, Biome::Desert);
    s.step(&[Command::TriggerRaid]);
    while s.tick() < 900 {
        s.step(&[])
    }
    s
}
fn order(s: &Sim, cancel: bool) -> Command {
    let a = s.first_aid(1);
    Command::FirstAid {
        serial: a[0],
        seen: a[1],
        patient: 1,
        helper: a[4],
        job: a[5] as u8,
        cancel,
    }
}
#[test]
fn first_wins_and_compresses_on_schedule() {
    let mut s = raid();
    let a = s.first_aid(1);
    assert_eq!((a[2], a[4], a[10]), (1, 3, 157));
    let k = 13 + 2 * a[12] as usize;
    let second = Command::FirstAid {
        serial: 0,
        seen: 900,
        patient: 1,
        helper: a[k],
        job: a[k + 1] as u8,
        cancel: false,
    };
    s.step(&[order(&s, false), second]);
    assert_eq!(s.first_aid(1)[4], 3);
    assert_eq!(
        s.pawns()
            .iter()
            .filter(|p| matches!(p.job, Job::Tend { target: 1, .. }))
            .count(),
        1
    );
    let mut copy = Sim::restore(&s.snapshot()).unwrap();
    for _ in 1..a[11] {
        s.step(&[]);
        copy.step(&[]);
        if s.tick() == 1057 {
            assert!(
                s.story_notes()
                    .join(" ")
                    .contains("saignement arrêté (+157 ticks)")
            )
        }
    }
    assert_eq!(s.state_hash(), copy.state_hash());
    assert!(s.story_notes().join(" ").contains("pansement terminé"));
}
#[test]
fn cancellation_releases_and_old_order_cannot_take_over() {
    let mut s = raid();
    let cmd = order(&s, false);
    s.step(std::slice::from_ref(&cmd));
    s.step(&[order(&s, true), cmd]);
    assert_ne!(s.first_aid(1).get(2), Some(&2));
    assert!(s.story_notes().join(" ").contains("annulé"));
    let mut t = raid();
    let mut expired = order(&t, false);
    if let Command::FirstAid { seen, .. } = &mut expired {
        *seen = 0
    }
    t.step(&[expired]);
    assert!(!t.story_notes().join(" ").contains("ordre reçu"));
}
#[test]
fn emergency_death_or_wall_releases_the_helper() {
    for cause in 0..3 {
        let mut s = raid();
        s.step(&[order(&s, false)]);
        let &(x, y) = s
            .pawns()
            .iter()
            .find(|p| p.id == 3)
            .unwrap()
            .path
            .last()
            .unwrap();
        match cause {
            0 => s
                .map_mut()
                .set_feature(x.into(), y.into(), Feature::WallWood),
            1 => s.pawn_mut(1).unwrap().gone = true,
            _ => s.pawn_mut(3).unwrap().rest = 0,
        };
        s.step(&[]);
        assert!(s.story_notes().join(" ").contains("interrompu"));
    }
}

#[test]
fn follow_from_v15_keeps_one_reservation_and_survives_reload() {
    // Désert 30, Antoine envoyé au tick 900 sous la v15, sauvegarde à 1250.
    let bytes = include_bytes!("fixtures/aid-v15.bin");
    let mut s = Sim::restore(bytes).unwrap();
    assert_eq!(s.snapshot(), bytes);
    while s.tick() < 1266 {
        s.step(&[])
    }
    let row = s.first_aid(1);
    assert_eq!((row[2], row[4]), (2, 2));
    assert_eq!(&row[row.len() - 2..], &[19, 24]);
    let mut copy = Sim::restore(&s.snapshot()).unwrap();
    while s.tick() < 1552 {
        s.step(&[]);
        copy.step(&[]);
        assert!(
            s.pawns()
                .iter()
                .filter(|p| matches!(
                    p.job,
                    Job::Tend { target: 1, .. } | Job::Rescue { target: 1, .. }
                ))
                .count()
                <= 1
        );
    }
    assert_eq!(s.state_hash(), copy.state_hash());
    let notes = s.story_notes().join(" ");
    assert_eq!(notes.matches("trajet recalculé").count(), 2);
    assert!(notes.contains("saignement arrêté (+472 ticks)"));
    assert!(notes.contains("pansement terminé (+652 ticks)"));
}

#[test]
fn forest_rejects_crossfire_and_stops_after_two_detours() {
    for (seed, tick, id, reason, retries) in [
        (2, 528, 1, "plusieurs ennemis", 0),
        (8, 644, 2, "après deux reprises", 2),
    ] {
        let mut s = Sim::new_in_biome(seed, 64, 64, Biome::TemperateForest);
        s.step(&[Command::TriggerRaid]);
        while s.tick() < tick {
            s.step(&[])
        }
        let a = s.first_aid(id);
        s.step(&[Command::FirstAid {
            serial: a[0],
            seen: a[1],
            patient: id,
            helper: a[4],
            job: a[5] as u8,
            cancel: false,
        }]);
        for _ in 1..300 {
            s.step(&[])
        }
        let notes = s.story_notes().join(" ");
        assert!(notes.contains(reason), "{notes}");
        assert_eq!(notes.matches("trajet recalculé").count(), retries);
        assert_ne!(s.first_aid(id).get(2), Some(&2));
    }
}

#[test]
fn emergency_or_cancel_during_follow_releases_order() {
    for cancel in [false, true] {
        let mut s = Sim::restore(include_bytes!("fixtures/aid-v15.bin")).unwrap();
        while s.tick() < 1266 {
            s.step(&[])
        }
        if cancel {
            s.step(&[order(&s, true)])
        } else {
            s.pawn_mut(2).unwrap().rest = 0;
            s.step(&[])
        }
        assert_ne!(s.first_aid(1).get(2), Some(&2));
        assert!(s.story_notes().join(" ").contains(if cancel {
            "annulé"
        } else {
            "besoin vital"
        }));
    }
}

#[test]
fn patient_behind_walls_releases_the_order() {
    let mut s = Sim::restore(include_bytes!("fixtures/aid-v15.bin")).unwrap();
    while s.tick() < 1265 {
        s.step(&[])
    }
    let (x, y) = s.pawn_mut(1).unwrap().tile();
    for a in x - 1..=x + 1 {
        for b in y - 1..=y + 1 {
            if (a, b) != (x, y) {
                s.map_mut().set_feature(a, b, Feature::WallWood);
            }
        }
    }
    s.step(&[]);
    assert!(s.story_notes().join(" ").contains("blessé inaccessible"));
    assert_ne!(s.first_aid(1).get(2), Some(&2));
}

#[test]
fn alert_follows_blood_pulses_and_compression() {
    let mut s = raid();
    let before = s.snapshot();
    assert_eq!(s.urgent_patient(), Some(1));
    let p = s.pawns().iter().find(|p| p.id == 1).unwrap();
    let due = 1 + 100 * (p.blood.div_ceil(p.bleed_rate()) - 1);
    assert_eq!(s.first_aid(1)[3], due);
    assert_eq!(s.snapshot(), before);
    s.step(&[order(&s, false)]);
    assert_eq!(s.first_aid(1)[3], due - 1);
    for _ in 1..157 {
        s.step(&[])
    }
    assert_ne!(s.urgent_patient(), Some(1));
    assert_eq!(s.first_aid(1)[3], u32::MAX);
}
