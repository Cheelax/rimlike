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
