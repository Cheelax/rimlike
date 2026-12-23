//! Le foulard rouge. Rencontre unique, sans tirage sur le flux du monde.
use crate::{DayScale, EventKind, Feature, ItemKind, Job, Pawn, Sim, Trait, map::chebyshev, path};
use serde::{
    Deserialize, Serialize,
    de::{SeqAccess, Visitor},
};

const ARRIVAL: u64 = 19_800;
const END: u64 = ARRIVAL + 7200;
type Point = (u32, u32);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
enum Stage {
    Waiting,
    Fetch,
    Shelter,
    Trail,
    Hosted,
    Treated,
    Gone,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Encounter {
    stage: Stage,
    scout: String,
    lead: Option<u32>,
    helper: Option<u32>,
    healer: String,
    partner: String,
    position: Point,
    camp: Point,
    work: u32,
}

/// Ancienne fin de snapshot (échelle seule, implicite à 1) tant qu'il n'y a
/// aucune rencontre. Le marqueur réserve une suite obligatoire, même à K=1.
/// Le même décodage sert à postcard, au processus natif et au WASM.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct Tail {
    pub past_pages: u64,
    pub shade: crate::stories::Shade,
    pub deferred: Option<crate::stories::Deferred>,
    pub runoff: Option<(u64, u32, u32)>,
    pub reunion: crate::reunion::Reunion,
    pub ration: Option<crate::ration::Policy>,
    pub trail: Option<crate::stars::Trail>,
    pub stars: Option<crate::stars::Night>,
    pub lesson: Option<crate::lesson::Lesson>,
    pub feast: Option<crate::feast::Meal>,
    pub missed: Option<crate::livestock::MissedMeal>,
    pub frost: Option<crate::frost::Night>,
    pub crossing: Option<crate::beacon::Crossing>,
    pub beacon: Option<crate::beacon::Beacon>,
    pub aid: crate::rescue::Orders,
    pub portion: Option<crate::portion::Order>,
    pub butchery: Option<crate::butchery::Order>,
    pub relief: Option<crate::relief::Relief>,
    pub gathering: Option<crate::gathering::Gathering>,
    pub scale: DayScale,
    pub encounter: Option<Encounter>,
    pub receipt: Option<[u8; 14]>,
    pub contract: Option<crate::stories::Contract>,
    pub stories: Option<crate::stories::Stories>,
    pub bond: Option<crate::stories::Bond>,
    pub history: crate::stories::History,
}
const SHADE_MARKER: u32 = 0x5261;
const DEFERRED_MARKER: u32 = 0x5260;
const RUNOFF_MARKER: u32 = 0x525f;
const PAGES_MARKER: u32 = 0x525e;
const REUNION_MARKER: u32 = 0x525d;
const RATION_MARKER: u32 = 0x525c;
const TRAIL_MARKER: u32 = 0x525b;
const STARS_MARKER: u32 = 0x525a;
const LESSON_MARKER: u32 = 0x5259;
const MEAL_MARKER: u32 = 0x5258;
const MISSED_MARKER: u32 = 0x5257;
const FODDER_MARKER: u32 = 0x5256;
const FROST_MARKER: u32 = 0x5255;
const INCIDENT_MARKER: u32 = 0x5254;
const CROSSING_MARKER: u32 = 0x5253;
const BEACON_MARKER: u32 = 0x5252;
const RECEIPT_MARKER: u32 = 0x5251;
const CONTRACT_MARKER: u32 = 0x5250;
const FOLLOW_MARKER: u32 = 0x524f;
const AID_MARKER: u32 = 0x524e;
const PORTION_MARKER: u32 = 0x524d;
const BUTCHERY_MARKER: u32 = 0x524c;
const RELIEF_MARKER: u32 = 0x524b;
const GATHERING_MARKER: u32 = 0x524a;
const BOND_MARKER: u32 = 0x5249;
const HISTORY_MARKER: u32 = 0x5248;
const STORY_MARKER: u32 = 0x5247;
const MARKER: u32 = 0x5246;
impl Serialize for Tail {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        if !self.shade.empty()
            || self.deferred.is_some()
            || self.runoff.is_some()
            || self.past_pages != 0
            || !self.reunion.empty()
            || self.ration.is_some()
            || self.stars.is_some()
            || self.lesson.is_some()
            || self.feast.is_some()
            || self.missed.is_some()
            || self.frost.is_some()
            || self.beacon.is_some()
            || self.receipt.is_some()
            || self.contract.is_some()
            || self.aid.serial != 0
        {
            let data = (
                self.scale.get(),
                &self.encounter,
                &self.stories,
                &self.history,
                &self.bond,
                &self.gathering,
                &self.relief,
                &self.butchery,
                &self.portion,
                &self.aid,
            );
            if !self.shade.empty()
                || self.deferred.is_some()
                || self.runoff.is_some()
                || self.past_pages != 0
                || !self.reunion.empty()
            {
                let rest = (
                    &self.ration,
                    &self.trail,
                    &self.stars,
                    &self.lesson,
                    &self.feast,
                    &self.missed,
                );
                let common = (
                    data,
                    &self.aid.follow,
                    &self.contract,
                    &self.beacon,
                    &self.crossing,
                    self.crossing.as_ref().and_then(|c| c.incident),
                    self.frost.as_ref().map(|n| (n, &n.feed)),
                    &self.receipt,
                );
                return if !self.shade.empty() {
                    (
                        SHADE_MARKER,
                        (
                            &self.shade,
                            &self.deferred,
                            self.runoff,
                            self.past_pages,
                            &self.reunion,
                            rest,
                        ),
                        common,
                    )
                        .serialize(s)
                } else if let Some(d) = &self.deferred {
                    (
                        DEFERRED_MARKER,
                        (d, self.runoff, self.past_pages, &self.reunion, rest),
                        common,
                    )
                        .serialize(s)
                } else if self.runoff.is_some() || self.past_pages > u64::from(u32::MAX) {
                    (
                        RUNOFF_MARKER,
                        (self.runoff, self.past_pages, &self.reunion, rest),
                        common,
                    )
                        .serialize(s)
                } else if self.past_pages == 0 {
                    (REUNION_MARKER, (&self.reunion, rest), common).serialize(s)
                } else {
                    (
                        PAGES_MARKER,
                        (self.past_pages as u32, &self.reunion, rest),
                        common,
                    )
                        .serialize(s)
                };
            }
            if let Some(ration) = &self.ration {
                return (
                    RATION_MARKER,
                    (
                        ration,
                        &self.trail,
                        &self.stars,
                        &self.lesson,
                        &self.feast,
                        &self.missed,
                    ),
                    (
                        data,
                        &self.aid.follow,
                        &self.contract,
                        &self.beacon,
                        &self.crossing,
                        self.crossing.as_ref().and_then(|c| c.incident),
                        self.frost.as_ref().map(|n| (n, &n.feed)),
                        &self.receipt,
                    ),
                )
                    .serialize(s);
            }
            if let (Some(stars), Some(trail)) = (&self.stars, &self.trail) {
                return (
                    TRAIL_MARKER,
                    (trail, stars, &self.lesson, &self.feast, &self.missed),
                    (
                        data,
                        &self.aid.follow,
                        &self.contract,
                        &self.beacon,
                        &self.crossing,
                        self.crossing.as_ref().and_then(|c| c.incident),
                        self.frost.as_ref().map(|n| (n, &n.feed)),
                        &self.receipt,
                    ),
                )
                    .serialize(s);
            }
            if let Some(stars) = &self.stars {
                return (
                    STARS_MARKER,
                    (stars, &self.lesson, &self.feast, &self.missed),
                    (
                        data,
                        &self.aid.follow,
                        &self.contract,
                        &self.beacon,
                        &self.crossing,
                        self.crossing.as_ref().and_then(|c| c.incident),
                        self.frost.as_ref().map(|n| (n, &n.feed)),
                        &self.receipt,
                    ),
                )
                    .serialize(s);
            }
            if let Some(lesson) = &self.lesson {
                return (
                    LESSON_MARKER,
                    (lesson, &self.feast, &self.missed),
                    (
                        data,
                        &self.aid.follow,
                        &self.contract,
                        &self.beacon,
                        &self.crossing,
                        self.crossing.as_ref().and_then(|c| c.incident),
                        self.frost.as_ref().map(|n| (n, &n.feed)),
                        &self.receipt,
                    ),
                )
                    .serialize(s);
            }
            if let Some(f) = &self.feast {
                return (
                    MEAL_MARKER,
                    (f, &self.missed),
                    (
                        data,
                        &self.aid.follow,
                        &self.contract,
                        &self.beacon,
                        &self.crossing,
                        self.crossing.as_ref().and_then(|c| c.incident),
                        self.frost.as_ref().map(|n| (n, &n.feed)),
                        &self.receipt,
                    ),
                )
                    .serialize(s);
            }
            if let Some(m) = &self.missed {
                return (
                    MISSED_MARKER,
                    (
                        data,
                        &self.aid.follow,
                        &self.contract,
                        &self.beacon,
                        &self.crossing,
                        self.crossing.as_ref().and_then(|c| c.incident),
                        self.frost.as_ref().map(|n| (n, &n.feed)),
                        &self.receipt,
                        m,
                    ),
                )
                    .serialize(s);
            }
            if let Some(n) = &self.frost {
                // Un ancien checkpoint vérifie le hash avant même le premier pas.
                if n.feed == Default::default() {
                    return (
                        FROST_MARKER,
                        (
                            data,
                            &self.aid.follow,
                            &self.contract,
                            &self.beacon,
                            &self.crossing,
                            self.crossing.as_ref().and_then(|c| c.incident),
                            n,
                            &self.receipt,
                        ),
                    )
                        .serialize(s);
                }
                return (
                    FODDER_MARKER,
                    (
                        data,
                        &self.aid.follow,
                        &self.contract,
                        &self.beacon,
                        &self.crossing,
                        self.crossing.as_ref().and_then(|c| c.incident),
                        (n, &n.feed),
                        &self.receipt,
                    ),
                )
                    .serialize(s);
            }
            if let Some(b) = &self.beacon {
                if let Some(c) = &self.crossing {
                    if let Some(incident) = c.incident {
                        return (
                            INCIDENT_MARKER,
                            (
                                data,
                                &self.aid.follow,
                                &self.contract,
                                b,
                                c,
                                incident,
                                &self.receipt,
                            ),
                        )
                            .serialize(s);
                    }
                    return (
                        CROSSING_MARKER,
                        (data, &self.aid.follow, &self.contract, b, c, &self.receipt),
                    )
                        .serialize(s);
                }
                return (
                    BEACON_MARKER,
                    // Le serveur lit directement les 14 derniers octets du reçu.
                    (data, &self.aid.follow, &self.contract, b, &self.receipt),
                )
                    .serialize(s);
            }
            if let Some(receipt) = self.receipt {
                return (
                    RECEIPT_MARKER,
                    (data, &self.aid.follow, &self.contract, receipt),
                )
                    .serialize(s);
            }
            if let Some(contract) = &self.contract {
                return (CONTRACT_MARKER, (data, &self.aid.follow, contract)).serialize(s);
            }
            return if self.aid.follow.is_empty() {
                (AID_MARKER, data).serialize(s)
            } else {
                (FOLLOW_MARKER, (data, &self.aid.follow)).serialize(s)
            };
        }
        if let Some(order) = &self.portion {
            return (
                PORTION_MARKER,
                (
                    self.scale.get(),
                    &self.encounter,
                    &self.stories,
                    &self.history,
                    &self.bond,
                    &self.gathering,
                    &self.relief,
                    &self.butchery,
                    order,
                ),
            )
                .serialize(s);
        }
        if let Some(order) = &self.butchery {
            return (
                BUTCHERY_MARKER,
                (
                    self.scale.get(),
                    &self.encounter,
                    &self.stories,
                    &self.history,
                    &self.bond,
                    &self.gathering,
                    &self.relief,
                    order,
                ),
            )
                .serialize(s);
        }
        if let Some(r) = &self.relief {
            return (
                RELIEF_MARKER,
                (
                    self.scale.get(),
                    &self.encounter,
                    &self.stories,
                    &self.history,
                    &self.bond,
                    &self.gathering,
                    Some(r),
                ),
            )
                .serialize(s);
        }
        if let Some(g) = &self.gathering {
            return (
                GATHERING_MARKER,
                (
                    self.scale.get(),
                    &self.encounter,
                    &self.stories,
                    &self.history,
                    &self.bond,
                    g,
                ),
            )
                .serialize(s);
        }
        if let Some(stories) = &self.stories {
            if let Some(bond) = &self.bond {
                return (
                    BOND_MARKER,
                    (
                        self.scale.get(),
                        &self.encounter,
                        stories,
                        &self.history,
                        bond,
                    ),
                )
                    .serialize(s);
            }
            if self.history != Default::default() {
                return (
                    HISTORY_MARKER,
                    (self.scale.get(), &self.encounter, stories, &self.history),
                )
                    .serialize(s);
            }
            return (STORY_MARKER, (self.scale.get(), &self.encounter, stories)).serialize(s);
        }
        match &self.encounter {
            None => self.scale.serialize(s),
            Some(e) => (MARKER, (self.scale.get(), e)).serialize(s),
        }
    }
}
impl<'de> Deserialize<'de> for Tail {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct ReadTail;
        impl<'de> Visitor<'de> for ReadTail {
            type Value = Tail;
            fn expecting(&self, f: &mut core::fmt::Formatter) -> core::fmt::Result {
                f.write_str("échelle et rencontre")
            }
            fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Tail, A::Error> {
                let tag = seq.next_element::<u32>().ok().flatten().unwrap_or(1);
                if matches!(
                    tag,
                    SHADE_MARKER
                        | DEFERRED_MARKER
                        | RUNOFF_MARKER
                        | PAGES_MARKER
                        | REUNION_MARKER
                        | RATION_MARKER
                        | TRAIL_MARKER
                        | STARS_MARKER
                        | LESSON_MARKER
                        | MEAL_MARKER
                        | MISSED_MARKER
                        | CROSSING_MARKER
                        | INCIDENT_MARKER
                        | FROST_MARKER
                        | FODDER_MARKER
                ) || tag == BEACON_MARKER
                    || tag == GATHERING_MARKER
                    || tag == RELIEF_MARKER
                    || tag == BUTCHERY_MARKER
                    || tag == PORTION_MARKER
                    || tag == AID_MARKER
                    || tag == FOLLOW_MARKER
                    || tag == RECEIPT_MARKER
                    || tag == CONTRACT_MARKER
                {
                    let mut shade = crate::stories::Shade::default();
                    let mut deferred = None;
                    let mut runoff = None;
                    let mut past_pages = 0;
                    let mut reunion = crate::reunion::Reunion::default();
                    let mut ration = None;
                    let mut trail = None;
                    let mut stars = None;
                    let mut lesson = None;
                    let mut feast = None;
                    let mut missed = None;
                    let mut frost = None;
                    let mut crossing = None;
                    let mut beacon = None;
                    let mut contract = None;
                    let mut receipt = None;
                    let mut aid = crate::rescue::Orders::default();
                    let mut portion = None;
                    let mut butchery = None;
                    let (k, encounter, stories, history, bond, gathering, relief) = if tag
                        == AID_MARKER
                        || matches!(
                            tag,
                            SHADE_MARKER
                                | DEFERRED_MARKER
                                | RUNOFF_MARKER
                                | PAGES_MARKER
                                | REUNION_MARKER
                                | RATION_MARKER
                                | TRAIL_MARKER
                                | STARS_MARKER
                                | LESSON_MARKER
                                | MEAL_MARKER
                                | MISSED_MARKER
                                | CROSSING_MARKER
                                | INCIDENT_MARKER
                                | FROST_MARKER
                                | FODDER_MARKER
                        )
                        || tag == BEACON_MARKER
                        || tag == FOLLOW_MARKER
                        || tag == RECEIPT_MARKER
                        || tag == CONTRACT_MARKER
                    {
                        let (data, follow) = if matches!(
                            tag,
                            SHADE_MARKER
                                | DEFERRED_MARKER
                                | RUNOFF_MARKER
                                | PAGES_MARKER
                                | REUNION_MARKER
                                | RATION_MARKER
                                | TRAIL_MARKER
                                | STARS_MARKER
                                | LESSON_MARKER
                                | MEAL_MARKER
                                | MISSED_MARKER
                        ) {
                            if tag == SHADE_MARKER {
                                (
                                    shade,
                                    deferred,
                                    runoff,
                                    past_pages,
                                    reunion,
                                    (ration, trail, stars, lesson, feast, missed),
                                ) = seq
                                    .next_element()?
                                    .ok_or_else(|| serde::de::Error::custom("pause absente"))?;
                            } else if tag == DEFERRED_MARKER {
                                let d;
                                (
                                    d,
                                    runoff,
                                    past_pages,
                                    reunion,
                                    (ration, trail, stars, lesson, feast, missed),
                                ) = seq
                                    .next_element()?
                                    .ok_or_else(|| serde::de::Error::custom("report absent"))?;
                                deferred = Some(d);
                            } else if tag == RUNOFF_MARKER {
                                (
                                    runoff,
                                    past_pages,
                                    reunion,
                                    (ration, trail, stars, lesson, feast, missed),
                                ) = seq
                                    .next_element()?
                                    .ok_or_else(|| serde::de::Error::custom("seuil absent"))?;
                            } else if tag == PAGES_MARKER {
                                let pages: u32;
                                (
                                    pages,
                                    reunion,
                                    (ration, trail, stars, lesson, feast, missed),
                                ) = seq
                                    .next_element()?
                                    .ok_or_else(|| serde::de::Error::custom("historique absent"))?;
                                past_pages = u64::from(pages);
                            } else if tag == REUNION_MARKER {
                                (reunion, ration, trail, stars, lesson, feast, missed) =
                                    seq.next_element()?.ok_or_else(|| {
                                        serde::de::Error::custom("retrouvailles absentes")
                                    })?;
                            } else if tag == RATION_MARKER {
                                let (r, t, n, l, f, m) = seq
                                    .next_element()?
                                    .ok_or_else(|| serde::de::Error::custom("ration absente"))?;
                                ration = Some(r);
                                trail = t;
                                stars = n;
                                lesson = l;
                                feast = f;
                                missed = m;
                            } else if tag == TRAIL_MARKER {
                                let (t, n, l, f, m) = seq
                                    .next_element()?
                                    .ok_or_else(|| serde::de::Error::custom("piste absente"))?;
                                trail = Some(t);
                                stars = Some(n);
                                lesson = l;
                                feast = f;
                                missed = m;
                            } else if tag == STARS_MARKER {
                                let (n, l, f, m) = seq
                                    .next_element()?
                                    .ok_or_else(|| serde::de::Error::custom("nuit absente"))?;
                                stars = Some(n);
                                lesson = l;
                                feast = f;
                                missed = m;
                            } else if tag == LESSON_MARKER {
                                let (l, f, m) = seq
                                    .next_element()?
                                    .ok_or_else(|| serde::de::Error::custom("chantier absent"))?;
                                lesson = Some(l);
                                feast = f;
                                missed = m;
                            } else if tag == MEAL_MARKER {
                                let (f, m) = seq
                                    .next_element()?
                                    .ok_or_else(|| serde::de::Error::custom("récolte absente"))?;
                                feast = Some(f);
                                missed = m;
                            }
                            let (data, follow, debt, b, mut c, incident, night, result): (
                                _,
                                _,
                                _,
                                _,
                                Option<crate::beacon::Crossing>,
                                _,
                                Option<(crate::frost::Night, _)>,
                                _,
                            ) = seq
                                .next_element()?
                                .ok_or_else(|| serde::de::Error::custom("repas absent"))?;
                            if let Some(x) = &mut c {
                                x.incident = incident;
                            }
                            contract = debt;
                            beacon = b;
                            crossing = c;
                            frost = night.map(|(mut n, feed)| {
                                n.feed = feed;
                                n
                            });
                            receipt = result;
                            if tag == MISSED_MARKER {
                                missed = Some(
                                    seq.next_element()?
                                        .ok_or_else(|| serde::de::Error::custom("repas absent"))?,
                                );
                            }
                            (data, follow)
                        } else if matches!(tag, FROST_MARKER | FODDER_MARKER) {
                            let fed = tag == FODDER_MARKER;
                            let (data, follow, debt, b, c, incident, n, result) = if fed {
                                let (data, follow, debt, b, c, incident, (mut n, feed), result): (
                                    _,
                                    _,
                                    _,
                                    _,
                                    _,
                                    _,
                                    (crate::frost::Night, _),
                                    _,
                                ) = seq
                                    .next_element()?
                                    .ok_or_else(|| serde::de::Error::custom("ration absente"))?;
                                n.feed = feed;
                                (data, follow, debt, b, c, incident, n, result)
                            } else {
                                seq.next_element()?
                                    .ok_or_else(|| serde::de::Error::custom("gelée absente"))?
                            };
                            let mut c: Option<crate::beacon::Crossing> = c;
                            if let Some(x) = &mut c {
                                x.incident = incident;
                            }
                            contract = debt;
                            beacon = b;
                            crossing = c;
                            frost = Some(n);
                            receipt = result;
                            (data, follow)
                        } else if tag == INCIDENT_MARKER {
                            let (data, follow, debt, b, c, incident, result) = seq
                                .next_element()?
                                .ok_or_else(|| serde::de::Error::custom("incident absent"))?;
                            let mut c: crate::beacon::Crossing = c;
                            c.incident = Some(incident);
                            contract = debt;
                            receipt = result;
                            beacon = Some(b);
                            crossing = Some(c);
                            (data, follow)
                        } else if tag == CROSSING_MARKER {
                            let (data, follow, debt, b, c, result) = seq
                                .next_element()?
                                .ok_or_else(|| serde::de::Error::custom("passage absent"))?;
                            contract = debt;
                            receipt = result;
                            beacon = Some(b);
                            crossing = Some(c);
                            (data, follow)
                        } else if tag == BEACON_MARKER {
                            let (data, follow, debt, b, result) = seq
                                .next_element()?
                                .ok_or_else(|| serde::de::Error::custom("balise absente"))?;
                            contract = debt;
                            receipt = result;
                            beacon = Some(b);
                            (data, follow)
                        } else if tag == RECEIPT_MARKER {
                            let (data, follow, debt, result) = seq
                                .next_element()?
                                .ok_or_else(|| serde::de::Error::custom("reçu absent"))?;
                            contract = debt;
                            receipt = Some(result);
                            (data, follow)
                        } else if tag == CONTRACT_MARKER {
                            let (data, follow, debt): (_, _, crate::stories::Contract) = seq
                                .next_element()?
                                .ok_or_else(|| serde::de::Error::custom("contrat absent"))?;
                            contract = Some(debt);
                            (data, follow)
                        } else if tag == FOLLOW_MARKER {
                            seq.next_element()?
                                .ok_or_else(|| serde::de::Error::custom("suivi absent"))?
                        } else {
                            (
                                seq.next_element()?
                                    .ok_or_else(|| serde::de::Error::custom("secours absent"))?,
                                Vec::new(),
                            )
                        };
                        let (k, e, s, h, b, g, r, cut, food, orders) = data;
                        butchery = cut;
                        portion = food;
                        aid = orders;
                        aid.follow = follow;
                        (k, e, s, h, b, g, r)
                    } else if tag == PORTION_MARKER {
                        let (k, e, s, h, b, g, r, cut, order) = seq
                            .next_element()?
                            .ok_or_else(|| serde::de::Error::custom("portion absente"))?;
                        butchery = cut;
                        portion = Some(order);
                        (k, e, s, h, b, g, r)
                    } else if tag == BUTCHERY_MARKER {
                        let (k, e, s, h, b, g, r, order) = seq
                            .next_element()?
                            .ok_or_else(|| serde::de::Error::custom("dépeçage absent"))?;
                        butchery = Some(order);
                        (k, e, s, h, b, g, r)
                    } else if tag == RELIEF_MARKER {
                        seq.next_element()?
                            .ok_or_else(|| serde::de::Error::custom("relève absente"))?
                    } else {
                        let (k, encounter, stories, history, bond, gathering) = seq
                            .next_element::<(
                                u32,
                                Option<Encounter>,
                                Option<crate::stories::Stories>,
                                crate::stories::History,
                                Option<crate::stories::Bond>,
                                crate::gathering::Gathering,
                            )>()?
                            .ok_or_else(|| serde::de::Error::custom("lieu absent"))?;
                        (k, encounter, stories, history, bond, Some(gathering), None)
                    };
                    if contract
                        .as_ref()
                        .is_some_and(|c| stories.as_ref().is_none_or(|b| !c.valid(b)))
                        || !shade.valid(stories.as_ref())
                        || stories
                            .as_ref()
                            .is_some_and(|s| !s.valid_with_shade(tag == SHADE_MARKER))
                        || bond
                            .as_ref()
                            .is_some_and(|b| stories.as_ref().is_none_or(|s| !b.valid(s)))
                    {
                        return Err(serde::de::Error::custom("récits invalides"));
                    }
                    return Ok(Tail {
                        shade,
                        deferred,
                        runoff,
                        past_pages,
                        reunion,
                        ration,
                        trail,
                        stars,
                        lesson,
                        feast,
                        missed,
                        frost,
                        crossing,
                        beacon,
                        scale: DayScale::new(k),
                        encounter,
                        stories,
                        receipt,
                        contract,
                        history,
                        bond,
                        gathering,
                        butchery,
                        portion,
                        aid,
                        relief,
                    });
                }
                if tag == BOND_MARKER {
                    let (k, encounter, stories, history, bond) = seq
                        .next_element::<(
                            u32,
                            Option<Encounter>,
                            crate::stories::Stories,
                            crate::stories::History,
                            crate::stories::Bond,
                        )>()?
                        .ok_or_else(|| serde::de::Error::custom("lien absent"))?;
                    if !stories.valid() || !bond.valid(&stories) {
                        return Err(serde::de::Error::custom("lien invalide"));
                    }
                    return Ok(Tail {
                        receipt: None,
                        contract: None,
                        butchery: None,
                        shade: Default::default(),
                        deferred: None,
                        runoff: None,
                        past_pages: 0,
                        reunion: Default::default(),
                        ration: None,
                        trail: None,
                        stars: None,
                        lesson: None,
                        feast: None,
                        missed: None,
                        frost: None,
                        crossing: None,
                        beacon: None,
                        portion: None,
                        aid: Default::default(),
                        relief: None,
                        gathering: None,
                        scale: DayScale::new(k),
                        encounter,
                        stories: Some(stories),
                        history,
                        bond: Some(bond),
                    });
                }
                if tag == HISTORY_MARKER {
                    let (k, encounter, stories, history) = seq
                        .next_element::<(
                            u32,
                            Option<Encounter>,
                            crate::stories::Stories,
                            crate::stories::History,
                        )>()?
                        .ok_or_else(|| serde::de::Error::custom("mémoire absente"))?;
                    if !stories.valid() {
                        return Err(serde::de::Error::custom("récits invalides"));
                    }
                    return Ok(Tail {
                        receipt: None,
                        contract: None,
                        butchery: None,
                        shade: Default::default(),
                        deferred: None,
                        runoff: None,
                        past_pages: 0,
                        reunion: Default::default(),
                        ration: None,
                        trail: None,
                        stars: None,
                        lesson: None,
                        feast: None,
                        missed: None,
                        frost: None,
                        crossing: None,
                        beacon: None,
                        portion: None,
                        aid: Default::default(),
                        relief: None,
                        gathering: None,
                        scale: DayScale::new(k),
                        encounter,
                        stories: Some(stories),
                        bond: None,
                        history,
                    });
                }
                if tag == STORY_MARKER {
                    let (k, encounter, stories) = seq
                        .next_element::<(u32, Option<Encounter>, crate::stories::Stories)>()?
                        .ok_or_else(|| serde::de::Error::custom("récits absents"))?;
                    if !stories.valid() {
                        return Err(serde::de::Error::custom("récits invalides"));
                    }
                    return Ok(Tail {
                        receipt: None,
                        contract: None,
                        butchery: None,
                        shade: Default::default(),
                        deferred: None,
                        runoff: None,
                        past_pages: 0,
                        reunion: Default::default(),
                        ration: None,
                        trail: None,
                        stars: None,
                        lesson: None,
                        feast: None,
                        missed: None,
                        frost: None,
                        crossing: None,
                        beacon: None,
                        portion: None,
                        aid: Default::default(),
                        relief: None,
                        gathering: None,
                        scale: DayScale::new(k),
                        encounter,
                        stories: Some(stories),
                        bond: None,
                        history: Default::default(),
                    });
                }
                if tag != MARKER {
                    return Ok(Tail {
                        receipt: None,
                        contract: None,
                        butchery: None,
                        shade: Default::default(),
                        deferred: None,
                        runoff: None,
                        past_pages: 0,
                        reunion: Default::default(),
                        ration: None,
                        trail: None,
                        stars: None,
                        lesson: None,
                        feast: None,
                        missed: None,
                        frost: None,
                        crossing: None,
                        beacon: None,
                        portion: None,
                        aid: Default::default(),
                        relief: None,
                        gathering: None,
                        scale: DayScale::new(tag),
                        encounter: None,
                        stories: None,
                        bond: None,
                        history: Default::default(),
                    });
                }
                let (k, e) = seq
                    .next_element::<(u32, Encounter)>()?
                    .ok_or_else(|| serde::de::Error::custom("rencontre absente"))?;
                Ok(Tail {
                    receipt: None,
                    contract: None,
                    butchery: None,
                    shade: Default::default(),
                    deferred: None,
                    runoff: None,
                    past_pages: 0,
                    reunion: Default::default(),
                    ration: None,
                    trail: None,
                    stars: None,
                    lesson: None,
                    feast: None,
                    missed: None,
                    frost: None,
                    crossing: None,
                    beacon: None,
                    portion: None,
                    aid: Default::default(),
                    relief: None,
                    gathering: None,
                    scale: DayScale::new(k),
                    encounter: Some(e),
                    stories: None,
                    bond: None,
                    history: Default::default(),
                })
            }
        }
        d.deserialize_tuple(3, ReadTail)
    }
}

fn available(p: &Pawn) -> bool {
    p.is_colonist()
        && p.is_alive()
        && !p.is_downed()
        && !matches!(p.job, Job::Break { .. } | Job::AidTraveler)
}

fn bonus(p: &Pawn) -> Option<Trait> {
    [Trait::Sociable, Trait::Industrious, Trait::Tough]
        .into_iter()
        .find(|t| p.has_trait(*t))
}

fn rate(p: &Pawn) -> u32 {
    2 + u32::from(bonus(p).is_some())
}

const CAMP: u32 = 3600;
const TRAIL: u32 = 1440;

impl Encounter {
    fn target(&self) -> Point {
        match self.stage {
            Stage::Fetch | Stage::Shelter => self.camp,
            _ => self.position,
        }
    }
    fn total(&self) -> u32 {
        if matches!(self.stage, Stage::Trail | Stage::Treated) {
            TRAIL
        } else {
            CAMP
        }
    }
    fn finished(&self) -> bool {
        matches!(self.stage, Stage::Hosted | Stage::Treated | Stage::Gone)
    }
}

impl Sim {
    fn discover(&mut self) -> Option<Encounter> {
        let center = (self.map.width() / 2, self.map.height() / 2);
        let camp = self.map.nearest_passable(center.0, center.1)?;
        // Anneau borné autour du camp, côté choisi par la composition du groupe.
        let first = self.pawns.iter().find(|p| available(p))?;
        let r = 12
            .min(center.0.saturating_sub(1))
            .min(center.1.saturating_sub(1));
        let (x, y) = center;
        let mut sites = [
            (x - r, y),
            (x + r, y),
            (x, y - r),
            (x, y + r),
            (x - r, y - r),
            (x + r, y + r),
            (x - r, y + r),
            (x + r, y - r),
        ];
        sites.rotate_left(first.name.bytes().map(usize::from).sum::<usize>() % 8);
        let position = sites
            .into_iter()
            .find(|&pt| {
                self.map.feature(pt.0, pt.1) == Feature::None
                    && path::find_path_for(&self.map, camp, pt, path::Walker::COLONIST).is_some()
            })
            .or_else(|| {
                path::find_path_for(&self.map, first.tile(), camp, path::Walker::COLONIST)
                    .map(|_| first.tile())
            })?;
        let mut scouts: Vec<_> = self.pawns.iter().filter(|p| available(p)).collect();
        scouts.sort_by_key(|p| (chebyshev(p.tile(), position), p.tile(), p.id));
        let p = scouts.into_iter().find(|p| {
            path::find_path_for(&self.map, p.tile(), position, path::Walker::COLONIST).is_some()
        })?;
        let scout = p.name.clone();
        self.push_event(EventKind::TravelerSeen, p.id);
        Some(Encounter {
            stage: Stage::Waiting,
            scout,
            lead: None,
            helper: None,
            healer: String::new(),
            partner: String::new(),
            position,
            camp,
            work: 0,
        })
    }

    pub(super) fn aid_path(&self, from: Point, to: Point) -> Option<Vec<path::Tile>> {
        let route = path::find_path_for(&self.map, from, to, path::Walker::COLONIST)?;
        if self.map.fire_count() > 0
            && (self.map.fire_at(to.0, to.1) != 0
                || route
                    .iter()
                    .any(|&(x, y)| self.map.fire_at(x.into(), y.into()) != 0))
        {
            return None;
        }
        Some(route)
    }

    fn send_aid(&mut self, i: usize, to: Point) -> bool {
        let Some(route) = self.aid_path(self.pawns[i].tile(), to) else {
            return false;
        };
        self.abandon_job(i);
        self.pawns[i].set_path(route);
        self.pawns[i].job = Job::AidTraveler;
        true
    }

    fn return_route(&self, e: &Encounter, camp: Point) -> Option<Vec<path::Tile>> {
        let (x, y) = camp;
        if x >= self.map.width()
            || y >= self.map.height()
            || (camp == e.position && camp != e.camp)
            || (camp != e.camp
                && self.map.feature(x, y) != Feature::Bed
                && (chebyshev(camp, (self.map.width() / 2, self.map.height() / 2)) > 10
                    || self.map.feature(x, y) != Feature::None))
        {
            return None;
        }
        self.aid_path(e.position, camp)
    }

    // Rejouer uniquement le mouvement sur une copie, à santé constante.
    pub(super) fn walk_ticks(&self, p: &mut Pawn, route: &[path::Tile]) -> Option<u32> {
        self.walk_until(p, route, None)
    }

    pub(super) fn walk_until(
        &self,
        p: &mut Pawn,
        route: &[path::Tile],
        patient: Option<Point>,
    ) -> Option<u32> {
        p.set_path(route.to_vec());
        let mut ticks = 0;
        while p.is_moving() && patient.is_none_or(|t| crate::map::chebyshev(p.tile(), t) > 1) {
            let before = (p.x, p.y, p.path.len());
            p.advance(&self.map);
            if before == (p.x, p.y, p.path.len()) {
                return None;
            }
            ticks += 1;
        }
        Some(ticks)
    }

    /// Par candidat accessible, trié par durée puis id : id, aller, retour,
    /// soins (ticks), nombre de points aller et retour, puis couples x,y.
    pub fn aid_routes(&self, action: u8, x: u32, y: u32) -> Vec<u32> {
        let Some(e) = &self.tail.encounter else {
            return vec![];
        };
        if action > 2 || e.finished() || e.helper.is_some() || (action == 2) != e.lead.is_some() {
            return vec![];
        }
        let back = if action == 0 {
            let Some(route) = self.return_route(e, (x, y)) else {
                return vec![];
            };
            route
        } else {
            vec![]
        };
        let dest = if action == 2 { e.target() } else { e.position };
        // Le premier soignant continue pendant que le renfort se déplace.
        let (lead_rate, ready) = if let Some(i) = self.aid_index(e.lead) {
            let mut lead = self.pawns[i].clone();
            let mut route = lead.path.clone();
            route.reverse();
            if e.stage == Stage::Fetch {
                let Some(home) = self.return_route(e, e.camp) else {
                    return vec![];
                };
                route.extend(home);
            }
            let Some(ticks) = self.walk_ticks(&mut lead, &route) else {
                return vec![];
            };
            (rate(&lead), ticks)
        } else {
            (0, 0)
        };
        let mut rows = vec![];
        for p in self.pawns.iter().filter(|p| available(p)) {
            let Some(out) = self.aid_path(p.tile(), dest) else {
                continue;
            };
            let mut clone = p.clone();
            let Some(a) = self.walk_ticks(&mut clone, &out) else {
                continue;
            };
            let Some(b) = self.walk_ticks(&mut clone, &back) else {
                continue;
            };
            let work = if action == 1 {
                TRAIL
            } else {
                e.total() - e.work
            };
            let remaining = work.saturating_sub(a.saturating_sub(ready) * lead_rate);
            let care = remaining.div_ceil(rate(p) + lead_rate);
            let finish = if remaining == 0 {
                ready + work.div_ceil(lead_rate)
            } else {
                ready.max(a) + b + care
            };
            let (px, py) = p.tile();
            let mut row = vec![
                p.id,
                a,
                b,
                care,
                out.len() as u32 + 1,
                back.len() as u32,
                px,
                py,
            ];
            for &(tx, ty) in out.iter().chain(&back) {
                row.extend([u32::from(tx), u32::from(ty)])
            }
            rows.push((finish, row));
        }
        rows.sort_by_key(|(finish, r)| (*finish, r[0]));
        rows.into_iter().flat_map(|(_, r)| r).collect()
    }

    pub(super) fn aid_traveler(&mut self, action: u8, id: u32, site: Option<Point>) {
        let Some(e) = &self.tail.encounter else {
            return;
        };
        if e.finished() || action > 2 {
            return;
        }
        let Some(i) = self.pawns.iter().position(|p| p.id == id && available(p)) else {
            return;
        };
        let extra = action == 2;
        if extra {
            if e.lead.is_none() || e.helper.is_some() {
                return;
            }
        } else if e.lead.is_some() || self.tick >= END || !matches!(e.stage, Stage::Waiting) {
            return;
        }
        let dest = if extra { e.target() } else { e.position };
        let camp = site.unwrap_or(e.camp);
        if action == 0 && self.return_route(e, camp).is_none() {
            return;
        }
        if !self.send_aid(i, dest) {
            return;
        }
        let e = self.tail.encounter.as_mut().unwrap();
        if extra {
            e.helper = Some(id);
            self.push_event(EventKind::TravelerHelp, id);
        } else {
            e.camp = camp;
            e.stage = if action == 0 {
                Stage::Fetch
            } else {
                Stage::Trail
            };
            e.lead = Some(id);
            e.healer.clone_from(&self.pawns[i].name);
        }
    }

    fn aid_index(&self, id: Option<u32>) -> Option<usize> {
        self.pawns.iter().position(|p| {
            Some(p.id) == id && p.job == Job::AidTraveler && p.is_alive() && !p.is_downed()
        })
    }

    fn release_aid(&mut self, e: &Encounter) {
        for id in [e.lead, e.helper].into_iter().flatten() {
            if let Some(i) = self.aid_index(Some(id)) {
                self.abandon_job(i)
            }
        }
    }

    #[inline]
    pub(super) fn tick_traveler(&mut self) {
        if self.tick == ARRIVAL && self.tail.encounter.is_none() {
            self.tail.encounter = self.discover()
        }
        if self.tail.encounter.as_ref().is_none_or(Encounter::finished) {
            return;
        }
        let mut e = self.tail.encounter.take().unwrap();
        self.progress_aid(&mut e);
        self.tail.encounter = Some(e);
    }

    fn progress_aid(&mut self, e: &mut Encounter) {
        if e.lead.is_none() {
            if self.tick >= END {
                e.stage = Stage::Gone;
                self.push_event(EventKind::TravelerLeft, 0);
            }
            return;
        }
        // Si le renfort a été réaffecté avant de contribuer, libérer sa place.
        if e.helper.is_some() && e.partner.is_empty() && self.aid_index(e.helper).is_none() {
            e.helper = None;
        }
        if let Some(i) = self.aid_index(e.lead) {
            let p = &self.pawns[i];
            if e.stage == Stage::Shelter {
                e.position = p.tile()
            }
            if p.is_moving() {
                return;
            }
            if e.stage == Stage::Fetch && p.tile() == e.position && self.send_aid(i, e.camp) {
                e.stage = Stage::Shelter;
                return;
            }
            let p = &self.pawns[i];
            if e.stage != Stage::Fetch
                && p.tile() == e.target()
                && self.map.fire_at(p.tile().0, p.tile().1) == 0
            {
                e.work += rate(p);
                if let Some(j) = self.aid_index(e.helper) {
                    let other = &self.pawns[j];
                    if !other.is_moving() && other.tile() == e.target() {
                        e.work += rate(other);
                        if e.partner.is_empty() {
                            e.partner.clone_from(&other.name)
                        }
                    }
                }
                if e.work >= e.total() {
                    let hosted = e.stage == Stage::Shelter;
                    let (kind, n, event) = if hosted {
                        (ItemKind::Bow, 1, EventKind::TravelerHosted)
                    } else {
                        (ItemKind::Meal, 3, EventKind::TravelerBandaged)
                    };
                    e.stage = if hosted {
                        Stage::Hosted
                    } else {
                        Stage::Treated
                    };
                    self.spawn_item(kind, n, e.position.0, e.position.1);
                    self.push_event(event, e.lead.unwrap());
                    self.release_aid(e);
                }
                return;
            }
        }
        // Un autre ordre, un mur ou une blessure peut interrompre les secours.
        self.release_aid(e);
        self.push_event(EventKind::TravelerInterrupted, e.lead.unwrap());
        e.stage = Stage::Waiting;
        e.lead = None;
        e.helper = None;
        e.work = 0;
        e.partner.clear();
    }

    /// Vue de lecture, indépendante des noms encore présents sur la carte.
    pub fn traveler(&self) -> Vec<u32> {
        let Some(e) = &self.tail.encounter else {
            return vec![];
        };
        let mut data = vec![
            e.stage as u32,
            e.position.0,
            e.position.1,
            END.saturating_sub(self.tick) as u32,
            e.work,
            e.total(),
            u32::from(e.helper.is_some()),
            e.camp.0,
            e.camp.1,
            e.lead.unwrap_or(u32::MAX),
        ];
        if !e.finished() && e.helper.is_none() {
            for p in self.pawns.iter().filter(|p| available(p)) {
                let second = 60 * rate(p);
                data.extend([
                    p.id,
                    bonus(p).map_or(0, |t| t as u32 + 1),
                    CAMP / second,
                    TRAIL / second,
                ]);
            }
        }
        data
    }

    pub fn traveler_name(&self, slot: u8) -> &str {
        let Some(e) = &self.tail.encounter else {
            return "";
        };
        match slot {
            0 => &e.scout,
            1 => &e.healer,
            2 => &e.partner,
            _ => "",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Biome, Command};

    fn meet(biome: Biome, k: u32) -> Sim {
        let mut s = Sim::new_scaled(42, 128, 128, biome, k);
        for _ in 0..ARRIVAL {
            s.step(&[])
        }
        assert!(s.traveler().is_empty());
        s.step(&[]);
        assert_eq!(s.traveler()[0], 0);
        s
    }

    #[test]
    fn planned_site_is_checked_before_interrupting_and_wins_once() {
        for biome in [Biome::TemperateForest, Biome::Desert] {
            let mut s = meet(biome, 1);
            let hash = s.state_hash();
            let (x, y, route) = (56..72)
                .find_map(|x| {
                    let r = s.aid_routes(0, x, 64);
                    (!r.is_empty() && x != 64).then_some((x, 64, r))
                })
                .unwrap();
            let pawn = route[0];
            assert_eq!(s.state_hash(), hash);
            s.aid_traveler(0, pawn, Some((u32::MAX, y)));
            s.aid_traveler(0, u32::MAX, Some((x, y)));
            assert_eq!(s.state_hash(), hash);
            s.step(&[
                Command::HostTraveler { pawn, x, y },
                Command::AidTraveler {
                    pawn: s.traveler()[14],
                    action: 1,
                },
            ]);
            assert_eq!(&s.traveler()[7..10], &[x, y, pawn]);
            let elapsed = route[1] + route[2] + route[3];
            for _ in 1..elapsed + 2 {
                s.step(&[])
            }
            assert_eq!(&s.traveler()[..3], &[4, x, y]);
        }
    }

    #[test]
    fn bed_outside_camp_and_late_helper() {
        let mut s = meet(Biome::Desert, 1);
        let d = s.traveler();
        let camp = (d[1], d[2]);
        let bed = (camp.0 + 1, camp.1);
        s.map.set_feature(bed.0, bed.1, Feature::None);
        assert!(s.aid_routes(0, bed.0, bed.1).is_empty());
        s.map.set_feature(bed.0, bed.1, Feature::Bed);
        assert!(!s.aid_routes(0, bed.0, bed.1).is_empty());
        s.aid_traveler(1, d[10], None);
        for _ in 0..2000 {
            s.step(&[]);
            if s.traveler()[4] > 0 {
                break;
            }
        }
        let e = s.tail.encounter.as_mut().unwrap();
        assert_eq!(e.stage, Stage::Trail);
        e.work = TRAIL - 1;
        assert_eq!(s.aid_routes(2, 0, 0)[3], 0);
    }

    #[test]
    fn route_closed_after_departure_releases_both_colonists() {
        let mut s = meet(Biome::TemperateForest, 1);
        let d = s.traveler();
        s.aid_traveler(0, d[10], None);
        s.aid_traveler(2, d[14], None);
        let i = s.aid_index(Some(d[10])).unwrap();
        let &(x, y) = s.pawns[i].path.last().unwrap();
        s.map.set_feature(x.into(), y.into(), Feature::WallStone);
        s.step(&[]);
        s.step(&[]);
        assert_eq!(s.traveler()[0], 0);
        assert!(!s.pawns.iter().any(|p| p.job == Job::AidTraveler));
    }

    #[test]
    fn wall_blocks_camp_but_not_trail() {
        let mut s = meet(Biome::Desert, 1);
        let d = s.traveler();
        s.map.set_fire(d[7], d[8], 1);
        assert!(s.aid_routes(0, d[7], d[8]).is_empty());
        s.map.set_fire(d[7], d[8], 0);
        s.map.set_feature(d[7], d[8], Feature::WallStone);
        assert!(s.aid_routes(0, d[7], d[8]).is_empty());
        s.aid_traveler(0, d[10], None);
        assert_eq!(s.traveler()[0], 0);
        assert!(!s.aid_routes(1, 0, 0).is_empty());
    }

    #[test]
    fn both_routes_resume_once_with_ordered_competition() {
        for biome in [Biome::TemperateForest, Biome::Desert] {
            for action in [0, 1] {
                let mut s = meet(biome, 1);
                let d = s.traveler();
                let pawn = d[10];
                let helper = d[14];
                let order = Command::AidTraveler { action, pawn };
                s.step(&[
                    order.clone(),
                    Command::AidTraveler {
                        action: 1 - action,
                        pawn: helper,
                    },
                    Command::AidTraveler {
                        action: 2,
                        pawn: helper,
                    },
                ]);
                for _ in 0..200 {
                    s.step(&[])
                }
                let bytes = s.snapshot();
                assert!(Sim::restore(&bytes[..bytes.len() - 1]).is_err());
                let mut b = Sim::restore(&bytes).unwrap();
                for _ in 0..5200 {
                    s.step(&[]);
                    b.step(&[])
                }
                assert_eq!(s.state_hash(), b.state_hash());
                assert_eq!(
                    s.traveler()[0],
                    4 + u32::from(action),
                    "{biome:?} {:?}",
                    s.traveler()
                );
                assert!(!s.traveler_name(2).is_empty());
                s.step(&[order]);
                assert_eq!(
                    s.events
                        .iter()
                        .filter(|e| matches!(
                            e.kind,
                            EventKind::TravelerHosted | EventKind::TravelerBandaged
                        ))
                        .count(),
                    1
                );
                assert!(!s.pawns.iter().any(|p| p.job == Job::AidTraveler));
            }
        }
    }

    #[test]
    fn slow_world_expires_without_taking_a_worker() {
        let mut s = meet(Biome::TemperateForest, 30);
        s = Sim::restore(&s.snapshot()).unwrap();
        assert_eq!(s.day_scale(), 30);
        for _ in 0..7200 {
            s.step(&[])
        }
        assert_eq!(s.traveler()[0], 6);
        assert!(s.traveler_name(1).is_empty());
        assert_eq!(s.events.last().unwrap().kind, EventKind::TravelerLeft);
    }

    #[test]
    fn released_helper_can_be_replaced() {
        let mut s = meet(Biome::Desert, 1);
        let d = s.traveler();
        s.step(&[
            Command::AidTraveler {
                action: 0,
                pawn: d[10],
            },
            Command::AidTraveler {
                action: 2,
                pawn: d[14],
            },
        ]);
        assert_eq!(s.traveler()[6], 1);
        let (x, y) = s.pawns.iter().find(|p| p.id == d[14]).unwrap().tile();
        s.step(&[Command::MoveTo { pawn: d[14], x, y }]);
        assert_eq!(s.traveler()[6], 0);
        s.step(&[Command::AidTraveler {
            action: 2,
            pawn: d[18],
        }]);
        assert_eq!(s.traveler()[6], 1);
    }

    #[test]
    fn interruption_and_character() {
        let mut s = meet(Biome::TemperateForest, 1);
        let id = s.traveler()[10];
        let p = s.pawns.iter_mut().find(|p| p.id == id).unwrap();
        p.traits = [Some(Trait::Sociable), None];
        let (x, y) = p.tile();
        assert_eq!(&s.traveler()[12..14], &[20, 8]);
        s.step(&[Command::AidTraveler {
            action: 1,
            pawn: id,
        }]);
        s.step(&[Command::MoveTo { pawn: id, x, y }]);
        assert_eq!(s.traveler()[0], 0);
    }
}
