use sim::{Command, Job, Sim};

#[test]
fn portion_delay() {
    for (scene, expected, bytes) in [
        (
            "prairie",
            [107543, 107462],
            include_bytes!("fixtures/butcher-2.bin").as_slice(),
        ),
        (
            "désert 3",
            [22268, 21602],
            include_bytes!("fixtures/portion-3.bin").as_slice(),
        ),
        (
            "désert 25",
            [37328, 36513],
            include_bytes!("fixtures/relief-25.bin").as_slice(),
        ),
    ] {
        let mut s = Sim::restore(bytes).unwrap();
        assert_eq!(s.snapshot(), bytes);
        if scene == "désert 25" {
            s.step(&[Command::Hunt {
                animal: 90,
                on: true,
            }]);
        }
        if scene == "prairie" {
            let [1, serial, item, pawn, x, y, job, ..] = s.butcher_offer()[..] else {
                panic!()
            };
            s.step(&[Command::AssignButcher {
                serial,
                item,
                pawn,
                x,
                y,
                job: job as u8,
                cancel: false,
            }]);
            while s.tick() < 104222 {
                s.step(&[])
            }
        }
        let start = s.tick();
        let offer = loop {
            if let Some(row) = s
                .pawns()
                .iter()
                .filter(|p| {
                    p.is_colonist()
                        && p.is_hungry()
                        && (scene != "désert 25" || p.name == "Gabriel")
                })
                .map(|p| s.portion_offer(p.id))
                .find(|r| r[0] == 1)
            {
                break row;
            }
            s.step(&[]);
            assert!(s.tick() < start + 30000, "{scene}");
        };
        let [1, serial, pawn, item, job, ..] = offer[..] else {
            panic!()
        };
        eprintln!("{scene} {} {:016x} {offer:?}", s.tick(), s.state_hash());
        for intervene in [false, true] {
            let mut r = Sim::restore(&s.snapshot()).unwrap();
            let cmd = Command::Portion {
                serial,
                pawn,
                item,
                job: job as u8,
                cancel: false,
            };
            let mut ate = None;
            let mut reserved = None;
            let mut arrived = None;
            for step in 0..14400 {
                let Some(p) = r.pawns().iter().find(|p| p.id == pawn) else {
                    panic!("mort {}", r.tick());
                };
                let hunger = p.hunger;
                if let Job::Eat { item } = p.job {
                    reserved.get_or_insert((r.tick(), item));
                    if !p.is_moving() {
                        arrived.get_or_insert(r.tick());
                    }
                }
                r.step(if step == 0 && intervene {
                    std::slice::from_ref(&cmd)
                } else {
                    &[]
                });
                if let Some(p) = r.pawns().iter().find(|p| p.id == pawn && p.hunger > hunger) {
                    ate = Some(r.tick());
                    eprintln!(
                        "{} {intervene} {reserved:?} {arrived:?} repas {} {:016x} {:?}",
                        p.name,
                        r.tick(),
                        r.state_hash(),
                        r.story_notes()
                    );
                    break;
                }
            }
            assert_eq!(ate, Some(expected[usize::from(intervene)]));
            assert!(reserved.is_some() && arrived.is_some());
            if scene == "désert 25" {
                while r.tick() < 72000 {
                    r.step(&[])
                }
                eprintln!(
                    "72 000 {intervene} {:016x} {:?}",
                    r.state_hash(),
                    r.pawns()
                        .iter()
                        .filter(|p| p.is_colonist())
                        .map(|p| (&p.name, p.hp))
                        .collect::<Vec<_>>()
                );
            }
        }
    }
}
