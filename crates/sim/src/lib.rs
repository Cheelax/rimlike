//! Simulation déterministe.
//!
//! Règles non négociables (docs/PLAN.md §2.1) :
//! - aucun flottant : `clippy::float_arithmetic` est en `deny` ;
//! - aucune structure à ordre aléatoire (`HashMap`, `HashSet`) : voir `clippy.toml` ;
//! - aucune horloge, aucune entropie : tout vient du seed et des commandes ;
//! - le crate ne connaît ni le rendu ni le réseau.
//!
//! Le même code compile en natif (tests, serveur) et en WASM (navigateur).

#![forbid(unsafe_code)]
#![deny(clippy::float_arithmetic)]
#![deny(clippy::disallowed_types)]
#![deny(clippy::disallowed_methods)]

pub mod animals;
mod beacon;
pub mod biome;
pub mod build;
mod butchery;
pub mod caravan;
pub mod climate;
pub mod combat;
pub mod craft;
pub mod factions;
pub mod farm;
pub mod fastforward;
mod feast;
pub mod fire;
pub mod fixed;
mod frost;
mod gathering;
pub mod hash;
pub mod health;
pub mod items;
pub mod jobs;
mod kitchen;
mod lesson;
pub mod livestock;
pub mod map;
pub mod names;
pub mod noise;
mod passage;
pub mod path;
pub mod pawn;
mod portion;
mod prairie;
mod ration;
pub mod regions;
mod relief;
mod rescue;
pub mod research;
mod retreat;
mod reunion;
pub mod rng;
pub mod scenario;
mod scout;
pub mod social;
mod stars;
mod stories;
pub mod storyteller;
pub mod testmap;
pub mod trade;
pub mod traits;
mod traveler;
pub mod weather;
pub mod work;

use serde::{Deserialize, Serialize};

pub use animals::{MAX_ANIMALS, Species};
pub use biome::{Biome, BiomeTable};
pub use build::{Blueprint, BuildKind, Material};
pub use caravan::{CaravanManifest, MANIFEST_VERSION};
pub use climate::{Climate, Season, YEAR_DAYS};
pub use craft::{CraftStage, RECIPES, Recipe};
pub use factions::{FACTION_COUNT, FactionKind, NpcFaction, Relation};
pub use farm::Crop;
pub use fastforward::MAX_FAST_FORWARD;
pub use fire::Fire;
pub use health::{BodyPart, Injury};
pub use items::{ItemKind, ItemStack};
pub use jobs::{Regrow, Reservation};
pub use livestock::{MAX_LIVESTOCK, TAME_TICKS};
pub use map::{
    Designation, Feature, MIN_ROCKS, MIN_SOIL, MIN_TREES, MIN_WATER, Map, ROOM_MAX_TILES, Rect,
    Terrain, Zone,
};
pub use pawn::{Faction, Job, Pawn};
pub use research::{ResearchState, Tech};
pub use rng::Rng;
pub use social::Opinion;
pub use storyteller::{Difficulty, RaidKind};
pub use trade::{TRADER_STAY, item_value, value_buy, value_sell};
pub use traits::Trait;
pub use weather::Weather;
pub use work::{WORK_TYPES, WorkType};

/// Ticks de simulation par seconde de jeu. **Ne change jamais** : c'est la
/// cadence du lockstep, du client et du serveur. C'est le jour qui s'étire
/// (voir `DayScale`), pas la seconde.
pub const TICKS_PER_SECOND: u32 = 60;
/// Durée d'une journée de jeu **à l'échelle 1** : 4 minutes réelles. Le sim
/// lit `Sim::ticks_per_day()`, qui vaut `TICKS_PER_DAY × day_scale` ; cette
/// constante reste l'unité dans laquelle les durées « en jours » s'écrivent.
pub const TICKS_PER_DAY: u32 = TICKS_PER_SECOND * 60 * 4;
/// Bornes de l'échelle du jour (voir `DayScale`).
pub const DAY_SCALE_MIN: u32 = 1;
pub const DAY_SCALE_MAX: u32 = 120;
/// La partie commence le matin, pas à minuit : trois dixièmes de journée.
const fn day_start_offset(ticks_per_day: u32) -> u32 {
    ticks_per_day / 10 * 3
}
/// Événements gardés pour le client. Au-delà, le plus ancien est oublié.
const MAX_EVENTS: usize = 32;

/// Échelle du jour d'une partie : le facteur `K` de `docs/PLAN.md` §6, fixé à
/// la création comme le biome, dans `DAY_SCALE_MIN..=DAY_SCALE_MAX`. Il
/// multiplie la longueur du jour (`Sim::ticks_per_day`) **et** les durées de
/// travail (`Sim::scaled`) ; il ne touche ni à la marche, ni au combat, ni au
/// feu. Le classement complet est dans `docs/time.md`.
///
/// **Sérialisation.** À `K = 1` elle n'écrit **aucun octet** (postcard
/// n'émet rien pour une unité) : le snapshot d'une partie à l'échelle 1 est
/// donc identique au bit près à ce qu'il était avant l'existence de ce champ,
/// et les empreintes épinglées (`scenario::DEMO_HASH`, `TUNDRA_IDLE_HASH`,
/// `tests/biomes.rs`) ne bougent pas. Au-delà, elle écrit l'entier. À la
/// relecture, un tampon épuisé — un snapshot d'avant cette fiche, ou une
/// partie à l'échelle 1 — vaut `1`, et une valeur hors bornes retombe sur `1`
/// elle aussi, comme un biome inconnu retombe sur le tempéré.
///
/// **Champ en fin de `Sim`** : c'est ce qui rend les deux règles ci-dessus
/// possibles. Rien ne doit être ajouté après lui.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DayScale(u32);

impl DayScale {
    /// Échelle bornée. Hors de `DAY_SCALE_MIN..=DAY_SCALE_MAX`, on retombe
    /// sur 1 : mieux vaut une partie à l'échelle ordinaire qu'une partie dont
    /// le jour dure un an.
    pub const fn new(value: u32) -> DayScale {
        if value >= DAY_SCALE_MIN && value <= DAY_SCALE_MAX {
            DayScale(value)
        } else {
            DayScale(1)
        }
    }

    pub const fn get(self) -> u32 {
        self.0
    }
}

impl Default for DayScale {
    fn default() -> DayScale {
        DayScale(1)
    }
}

impl Serialize for DayScale {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        if self.0 == 1 {
            // Zéro octet en postcard : voir la doc du type.
            serializer.serialize_unit()
        } else {
            serializer.serialize_u32(self.0)
        }
    }
}

impl<'de> Deserialize<'de> for DayScale {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<DayScale, D::Error> {
        // Le champ est le dernier de `Sim` : un tampon épuisé ici veut dire
        // « échelle 1 », et rien d'autre ne peut manquer après lui.
        Ok(u32::deserialize(deserializer).map_or(DayScale(1), DayScale::new))
    }
}

/// Fait notable de la partie, poussé au client pour affichage.
/// Les valeurs sont un contrat avec `apps/client/src/render/terrain.ts`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum EventKind {
    Raid = 1,
    ColonistDied = 2,
    RaiderDied = 3,
    RaiderLeft = 4,
    WandererJoined = 5,
    ColonistBreak = 6,
    /// Un colon a gagné un niveau dans une compétence. `arg` : son id ; le
    /// client choisira plus tard comment nommer la compétence concernée.
    LevelUp = 7,
    /// Un colon s'est écroulé (`arg` : son id). Il ne fait plus rien et les
    /// pillards l'ignorent : c'est le moment de venir le chercher.
    ColonistDowned = 8,
    /// Un colon à terre vient d'être déposé dans un lit. `arg` : l'id du blessé.
    ColonistRescued = 9,
    /// Les blessures d'un colon viennent d'être pansées. `arg` : l'id du soigné.
    ColonistTended = 10,
    /// Une caravane a quitté la carte. `arg` : le nombre de colons partis.
    /// Son manifeste attend dans `Sim::departures`.
    CaravanDeparted = 11,
    /// Une caravane vient d'arriver. `arg` : le nombre de colons débarqués
    /// (0 pour un simple envoi de marchandises).
    CaravanArrived = 12,
    /// La carte gelée a rattrapé le temps passé sans joueur
    /// (`Command::FastForward`). `arg` : le nombre de jours entiers écoulés.
    FastForwarded = 13,
    /// Une arme vient de sortir d'un poste de fabrication. `arg` : le genre
    /// fabriqué (`ItemKind`).
    WeaponCrafted = 14,
    /// La saison a changé. `arg` : la nouvelle saison (`climate::Season`).
    SeasonChanged = 15,
    /// Première gelée de l'automne : la première fois de la saison que la
    /// température extérieure passe sous 0 °C. `arg` : le jour de l'année.
    FirstFrost = 16,
    /// Un troupeau vient d'entrer sur la carte. `arg` : le nombre de bêtes.
    AnimalsArrived = 17,
    /// Une bête vient de mourir. `arg` : son espèce (`animals::Species`).
    AnimalHunted = 18,
    /// Un sanglier charge celui qui l'a blessé. `arg` : l'id du sanglier.
    BoarAttacks = 19,
    /// Un objet **qui n'est pas une arme** vient de sortir d'un poste de
    /// fabrication : un vêtement, pour l'instant. `arg` : le genre fabriqué
    /// (`ItemKind`). Les armes gardent `WeaponCrafted = 14`, que le client sait
    /// déjà afficher : un genre d'événement de plus coûte moins cher qu'un
    /// contrat cassé.
    ItemCrafted = 20,
    /// Une bande vient d'entrer sur la carte. `arg` : sa manière d'aborder la
    /// colonie (`storyteller::RaidKind` : 0 charge, 1 archers, 2 siège). Émis
    /// juste avant `Raid`, qui garde le compte des pillards : le client peut
    /// afficher l'un, l'autre, ou les deux.
    RaidIncoming = 21,
    /// Des vivres tombent près de la colonie. `arg` : le nombre de piles.
    SupplyDrop = 22,
    /// Un colon est tombé malade. `arg` : son id.
    Illness = 23,
    /// Vague de froid : une journée plus froide de `arg` dixièmes de degré.
    ColdSnap = 24,
    /// Canicule : une journée plus chaude de `arg` dixièmes de degré.
    Heatwave = 25,
    /// Un marchand itinérant vient d'arriver (voir `trade`). `arg` : son id,
    /// que le client suit pour afficher son étal et son nom.
    TraderVisit = 26,
    /// Un colon a attaqué le marchand : la visite est annulée et il se défend.
    /// `arg` : l'id du marchand.
    TraderAngered = 27,
    /// Un troc vient d'aboutir. `arg` : le genre acheté (`ItemKind`) — c'est
    /// ce qui vient d'arriver au sol, donc ce que le client a à annoncer.
    TradeDone = 28,
    /// Le marchand est mort sur la carte. `arg` : son id. Ses marchandises
    /// tombent au sol, et les visites suivantes se font attendre.
    TraderDied = 29,
    /// Un cadavre humain vient d'être enterré dans une tombe vide (voir
    /// `pawn::Job::Bury`). `arg` : toujours 0 — `ItemKind::Corpse` ne garde
    /// aucune trace de qui c'était.
    Buried = 30,
    /// Une technologie vient d'être acquise (voir `research`). `arg` : la
    /// technologie (`research::Tech`). La colonie ne cherche plus rien tant
    /// que le joueur n'a pas choisi la suivante.
    ResearchDone = 31,
    /// Une conversation a mal tourné (voir `social`) : les deux colons se sont
    /// accrochés. `arg` : l'id du premier des deux, c'est-à-dire le plus petit
    /// — le client va chercher l'autre dans les avis (`pawn_opinions`).
    Quarrel = 32,
    /// La dispute a dégénéré en rixe entre deux colons qui se détestaient déjà :
    /// chacun a pris un coup, jamais mortel, et la vie reprend (personne ne
    /// poursuit l'autre). `arg` : l'id du premier des deux, comme `Quarrel`.
    /// Émis **après** le `Quarrel` de la même dispute.
    Brawl = 33,
    /// Un colon a perdu un ami (voir `social::FRIEND_OPINION`) : son deuil dure
    /// deux fois plus longtemps. `arg` : l'id du **survivant**, pas du mort —
    /// celui-là vient d'être annoncé par `ColonistDied`.
    FriendLost = 34,
    /// Un piège à pointes vient de se refermer sur quelqu'un (voir
    /// `combat::TRAP_SEVERITY`). `arg` : l'id de la **victime** — un pillard,
    /// un marchand devenu hostile ou une bête, jamais un colon. Le piège est
    /// désormais déclenché (`Feature::SpikeTrapSprung`) et attend d'être
    /// réarmé.
    TrapSprung = 35,
    /// Un incendie vient de se déclarer (voir `fire`). `arg` : ce qui l'a
    /// allumé — 0 la foudre, 1 une escarbille de feu de camp, 2 un ordre du
    /// joueur (`Command::Ignite`). La **propagation** n'annonce rien : un
    /// incendie, c'est un `FireStarted` puis un `FireOut`, quelle que soit la
    /// surface parcourue entre les deux.
    FireStarted = 36,
    /// Plus rien ne brûle sur la carte. `arg` : le nombre de cases qui ont
    /// pris feu depuis le `FireStarted` — pas celles qui ont été détruites,
    /// puisqu'un foyer battu par les colons ou noyé par la pluie laisse son
    /// combustible intact.
    FireOut = 37,
    /// Une bête vient d'entrer dans la colonie (voir `livestock`). `arg` : son
    /// espèce (`animals::Species`), comme `AnimalHunted` — le client sait déjà
    /// nommer une espèce. Les tentatives ratées, elles, n'annoncent rien : un
    /// apprivoisement, c'est du travail, pas un fait notable à chaque essai.
    Tamed = 38,
    /// Une bête est née dans la colonie. `arg` : son espèce.
    Born = 39,
    /// Une bête de la colonie vient d'être abattue (`Command::Slaughter`).
    /// `arg` : son espèce. Elle laisse la même dépouille qu'une bête chassée,
    /// mais n'annonce **pas** `AnimalHunted` : ce n'était pas une chasse.
    Slaughtered = 40,
    /// La dernière bande entrée a été repoussée : tous ses pillards sont morts
    /// ou repartis (voir `factions`). `arg` : la tribu qui l'avait menée. La
    /// Guilde et la tribu rivale y gagnent en réputation ; la colonie, une
    /// réputation de place forte.
    RaidRepelled = 41,
    /// Un tribut vient d'être offert (`Command::Gift`). `arg` : la faction qui
    /// l'a reçu. Ce qu'il a rapporté se lit dans `Sim::goodwill`.
    Gift = 42,
    /// La relation avec une faction a changé de nature : elle a franchi
    /// `factions::HOSTILE_GOODWILL` ou `factions::ALLY_GOODWILL`, dans un sens
    /// ou dans l'autre. `arg` : la faction. Le nouveau palier se lit dans
    /// `Sim::goodwill` (voir `factions::Relation`).
    RelationChanged = 43,
    /// Un pillard a quitté la carte avec des ressources. Le ramassage seul
    /// n'est pas une perte définitive : tuer le porteur rend sa charge.
    /// arg = quantité << 8 | ItemKind (8 bits de poids faible).
    LootStolen = 44,
    TravelerSeen = 45,
    TravelerHosted = 46,
    TravelerBandaged = 47,
    TravelerLeft = 48,
    TravelerHelp = 49,
    TravelerInterrupted = 50,
    StoryOpened = 51,
    StoryChosen = 52,
    StorySettled = 53,
    Relief = 54,
    Butchery = 55,
    Portion = 56,
    FirstAid = 57,
    Beacon = 58,
    Frost = 59,
    Stars = 60,
    StoneTrail = 61,
    Reunion = 62,
}

/// `arg` dépend du genre : nombre de pillards pour un raid, id du pawn sinon.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameEvent {
    pub seq: u32,
    pub tick: u64,
    pub kind: EventKind,
    pub arg: u32,
}

/// Ordre émis par un joueur. Appliqué au début du tick où il est planifié.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Command {
    /// Ne fait rien. Utile pour tester le lockstep sans gameplay.
    Nop,
    /// Envoie un pawn vers une case. Ignoré si la case est inaccessible.
    MoveTo {
        pawn: u32,
        x: u32,
        y: u32,
    },
    /// Pose (ou retire avec `Designation::None`) une désignation sur un rectangle.
    Designate {
        kind: Designation,
        x0: i32,
        y0: i32,
        x1: i32,
        y1: i32,
    },
    /// Pose (ou retire avec `Zone::None`) une zone sur un rectangle.
    SetZone {
        zone: Zone,
        x0: i32,
        y0: i32,
        x1: i32,
        y1: i32,
    },
    /// Pose des plans de construction sur chaque case valide du rectangle.
    Build {
        kind: BuildKind,
        material: Material,
        x0: i32,
        y0: i32,
        x1: i32,
        y1: i32,
    },
    /// Annule les plans du rectangle et rend les matériaux déjà livrés.
    CancelBuild {
        x0: i32,
        y0: i32,
        x1: i32,
        y1: i32,
    },
    /// Envoie un pawn en attaquer un autre, d'un camp différent.
    Attack {
        pawn: u32,
        target: u32,
    },
    /// Règle la priorité d'un type de travail pour un colon.
    /// `priority` : 1 la plus haute, 4 la plus basse, 0 désactivé.
    SetPriority {
        pawn: u32,
        work: WorkType,
        priority: u8,
    },
    /// Fait entrer un raid tout de suite (débogage, tests).
    TriggerRaid,
    /// Fait partir une caravane : les colons quittent la carte avec les
    /// marchandises prélevées en stockage, et le manifeste encodé rejoint
    /// `Sim::departures`. Ignorée si la liste est vide, si un id est inconnu,
    /// répété, désigne un pillard ou un colon à terre. Les quantités
    /// manquantes ne sont pas un refus : on part avec ce qui existe.
    FormCaravan {
        pawns: Vec<u32>,
        items: Vec<(ItemKind, u32)>,
    },
    /// Retire les `count` premiers manifestes de `Sim::departures`. C'est la
    /// seule façon de vider la file en lockstep : l'hôte lit `departures()`,
    /// expédie les octets au serveur monde, puis émet cette commande que tous
    /// les clients appliquent au même tick.
    ClearDepartures {
        count: u32,
    },
    /// Fait entrer un manifeste (octets de `CaravanManifest::encode`) sur
    /// cette carte. Le manifeste voyage **dans** la commande : tous les
    /// clients de la salle l'appliquent au même tick. Illisible : ignoré.
    ArriveCaravan {
        manifest: Vec<u8>,
    },
    /// Rattrape d'un coup le temps passé carte gelée, par des formules et non
    /// par des ticks (voir `fastforward`). Émise par l'hôte à la réouverture
    /// d'une colonie, en première commande, avec le `frozenTicks` que le
    /// serveur monde a calculé (`docs/protocol.md` §11.6). Bornée à
    /// `MAX_FAST_FORWARD` (60 jours) ; 0 ne fait rien.
    FastForward {
        ticks: u32,
    },
    /// Règle le nombre d'exemplaires de `kind` que la colonie doit maintenir :
    /// les colons fabriquent tant que le total en jeu (au sol, en main,
    /// équipé ou porté par un colon) est inférieur à `target`. Un genre sans
    /// recette (`craft::recipe_for`) est ignoré. Tout est à 0 au départ : sans
    /// ordre, ni arme ni vêtement n'est fabriqué.
    SetCraftTarget {
        kind: ItemKind,
        target: u32,
    },
    /// Impose le climat de la carte : moyenne annuelle et écart saisonnier, en
    /// dixièmes de degré. C'est ainsi qu'une salle du globe reçoit le climat de
    /// sa case (`docs/PLAN.md` §3) sans changer la construction de la carte :
    /// l'hôte l'émet en lockstep, tout le monde l'applique au même tick. Les
    /// valeurs sont bornées par `Climate::sanitized`.
    SetClimate {
        base_temperature: i32,
        amplitude: i32,
    },
    /// Marque (`on`) ou démarque un animal comme gibier. La chasse est un
    /// ordre **par bête**, pas par case : `Command::Designate` travaille au
    /// rectangle et ne saurait viser un cerf qui court. Un colon armé et libre
    /// prend le gibier marqué le plus proche (`Job::Hunt`) ; démarquer arrête
    /// les chasseurs en route. Un id qui n'est pas celui d'un animal vivant
    /// est ignoré.
    Hunt {
        animal: u32,
        on: bool,
    },
    /// Règle la dose de menace du storyteller (voir `storyteller::Difficulty`) :
    /// elle multiplie les points de menace d'un raid et espace ou resserre leur
    /// cadence. En `Peaceful`, le storyteller n'envoie plus aucun raid — le
    /// `TriggerRaid` du joueur, lui, reste un outil de débogage et fonctionne
    /// toujours. **Ajoutée en fin d'énumération** : postcard encode l'indice.
    SetDifficulty {
        level: Difficulty,
    },
    /// Décale le calendrier pour que `day_of_year()` vaille `day_of_year`
    /// (modulo `climate::YEAR_DAYS`), **sans toucher au tick ni à
    /// `time_of_day`** : seul `Sim::calendar_offset_days` change, météo et
    /// températures suivant d'elles-mêmes puisqu'elles lisent `day_of_year()`.
    /// C'est ainsi que le serveur monde impose le jour de l'année d'une
    /// colonie neuve, comme il impose son climat (`Command::SetClimate`) :
    /// l'hôte l'émet en lockstep, tout le monde l'applique au même tick.
    /// Émet `EventKind::SeasonChanged` si la saison change de ce fait.
    /// **Ajoutée en fin d'énumération** : postcard encode l'indice.
    SetCalendar {
        day_of_year: u32,
    },
    /// Troque `give_count` unités de `give`, prélevées en **stockage**, contre
    /// `take_count` unités de `take` prises à un marchand présent (voir
    /// `trade`). Acceptée si un marchand est là (ni hostile, ni en partance),
    /// si la colonie a la marchandise en stock, si le marchand a la sienne, et
    /// si ce qu'on donne vaut au moins ce qu'on prend (`value_buy` contre
    /// `value_sell`) : la colonie peut payer plus, jamais moins. Sinon
    /// ignorée, sans plus de manières que `Command::Hunt` sur un id inconnu.
    /// **Ajoutée en fin d'énumération** : postcard encode l'indice.
    Trade {
        give: ItemKind,
        give_count: u32,
        take: ItemKind,
        take_count: u32,
    },
    /// Fait entrer un marchand tout de suite, comme `TriggerRaid` fait entrer un
    /// raid : outil de débogage, passe par le lockstep pour rester partagé. Sans
    /// effet si un marchand est déjà là, si la colonie est éteinte ou si aucun
    /// bord n'est atteignable. **Ajoutée en fin d'énumération.**
    TriggerTraderVisit,
    /// Choisit la technologie que la colonie cherche (`research::Tech`), ou
    /// arrête tout avec `research::NO_TECH` (255). Ignorée si `tech` ne désigne
    /// aucune technologie ou si celle-ci est déjà acquise — sans plus de
    /// manières que `Hunt` sur un id inconnu. Les colons dont la priorité
    /// Recherche est active s'installent alors à un établi
    /// (`BuildKind::ResearchBench`), s'il y en a un.
    /// **Ajoutée en fin d'énumération** : postcard encode l'indice.
    SetResearch {
        tech: u8,
    },
    /// Met le feu à une case (voir `fire`). Outil de débogage aujourd'hui,
    /// futur outil du joueur (torche, brûlis) : la commande passe par le
    /// lockstep comme `TriggerRaid`, donc tous les clients d'une salle
    /// allument le même foyer au même tick. Sans effet si la case est hors
    /// carte, si elle brûle déjà ou si elle ne porte aucun combustible
    /// (`fire::feature_burns`, `fire::terrain_burns`, `fire::item_burns`) —
    /// sans plus de manières que `Hunt` sur un id inconnu.
    /// **Ajoutée en fin d'énumération** : postcard encode l'indice.
    Ignite {
        x: u32,
        y: u32,
    },
    /// Marque (`on`) ou démarque une bête **sauvage** pour l'apprivoisement
    /// (voir `livestock`). Symétrique de `Hunt`, et **exclusive** d'elle :
    /// marquer pour apprivoiser retire le marquage de chasse et inversement.
    /// Un colon libre dont la priorité Agriculture est active apporte
    /// `livestock::TAME_FOOD` baies ou légumes et tente sa chance
    /// (`Job::Tame`) ; démarquer arrête les apprivoiseurs en route. Un id qui
    /// n'est pas celui d'un animal sauvage vivant est ignoré.
    /// **Ajoutée en fin d'énumération** : postcard encode l'indice.
    Tame {
        animal: u32,
        on: bool,
    },
    /// Marque une bête **de la colonie** pour l'abattoir : un colon la rejoint
    /// et l'abat (`Job::Slaughter`), elle laisse sa dépouille et le dépeçage
    /// existant fait le reste. Une bête sauvage est refusée — celle-là se
    /// chasse. Le marquage ne se retire pas : c'est un ordre, pas une zone.
    /// **Ajoutée en fin d'énumération** : postcard encode l'indice.
    Slaughter {
        animal: u32,
    },
    /// Offre un tribut à une faction PNJ (voir `factions`) : `count` unités de
    /// `kind` sont prélevées en **stockage** et quittent la carte, et la
    /// réputation monte de leur valeur divisée par
    /// `factions::GIFT_VALUE_PER_POINT` (au moins un point si la marchandise
    /// vaut quelque chose). C'est la boucle « payer sa paix » : une tribu à
    /// laquelle on offre régulièrement finit alliée, et n'attaque plus.
    /// Refusée — sans un mot, comme `Trade` — si la faction est inconnue, si
    /// la quantité est nulle, si la colonie est éteinte ou si le stock ne
    /// couvre pas la demande.
    /// **Ajoutée en fin d'énumération** : postcard encode l'indice.
    Gift {
        faction: u8,
        kind: ItemKind,
        count: u32,
    },
    /// Impose la réputation de départ envers les trois factions PNJ, dans
    /// l'ordre de `factions::FACTIONS` : chaque valeur est bornée à
    /// `factions::GOODWILL_MIN..=factions::GOODWILL_MAX`, comme
    /// `Sim::set_goodwill`. N'émet aucun `EventKind::RelationChanged` et ne
    /// déclenche aucune représaille — c'est un état de départ, pas une
    /// évolution du jeu — et s'applique quel que soit l'état de la colonie
    /// (elle peut arriver avant le premier tick utile).
    ///
    /// Destinée à la première commande de l'hôte, après `Command::SetClimate`,
    /// `Command::SetCalendar` et `Command::SetDifficulty` : le serveur monde la
    /// remplit à la fondation d'une colonie, comme il impose déjà le climat et
    /// le jour de l'année. En solo, elle n'est jamais émise : la réputation de
    /// départ y reste `factions::START_GOODWILL`.
    /// **Ajoutée en fin d'énumération** : postcard encode l'indice.
    SetGoodwill {
        values: [i32; FACTION_COUNT],
    },
    AidTraveler {
        action: u8,
        pawn: u32,
    },
    HostTraveler {
        pawn: u32,
        x: u32,
        y: u32,
    },
    ChooseStory {
        serial: u32,
        choice: u8,
    },
    SetGathering(Option<(u32, u32)>),
    Relieve {
        pawn: u32,
        helper: u32,
        animal: u32,
        job: u8,
        accept: bool,
    },
    AssignButcher {
        serial: u32,
        item: u32,
        pawn: u32,
        x: u32,
        y: u32,
        job: u8,
        cancel: bool,
    },
    Portion {
        serial: u32,
        pawn: u32,
        item: u32,
        job: u8,
        cancel: bool,
    },
    FirstAid {
        serial: u32,
        seen: u32,
        patient: u32,
        helper: u32,
        job: u8,
        cancel: bool,
    },
    /// Réservée au relais monde.
    MutualAid {
        nonce: [u8; 8],
        action: u8,
        count: u8,
        serial: [u8; 4],
    },
    BringMeal {
        serial: u32,
        pawn: u32,
        item: u32,
        job: u8,
        helper: u32,
        activity: u8,
    },
    Beacon {
        phase: u8,
        pawn: u32,
        job: u8,
        stop: bool,
    },
    Frost {
        action: u8,
        pawn: u32,
        job: u8,
    },
    BringFodder {
        pawn: u32,
        job: u8,
        item: u32,
        count: u32,
    },
    HarvestMeal {
        share: bool,
    },
    TeachBuild {
        teach: bool,
    },
    AssignBuild {
        site: Option<u32>,
    },
    WatchStars {
        choice: u8,
    },
    SeekStone {
        choice: u8,
    },
    Ration {
        enabled: bool,
    },
    ReplaceMedic {
        serial: u32,
        seen: u32,
        patient: u32,
        owner: u32,
        helper: u32,
        job: u8,
        delay: u32,
        danger: u32,
    },
    Reunion {
        patient: u32,
        medic: u32,
        choice: u8,
    },
    SecureBuild {
        plan: u32,
        pawn: u32,
        post: Option<(u32, u32)>,
    },
}

#[derive(Debug)]
pub enum SnapshotError {
    Corrupt,
}

impl core::fmt::Display for SnapshotError {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            SnapshotError::Corrupt => f.write_str("snapshot corrompu"),
        }
    }
}

/// État complet d'une carte simulée. Tout ce qui influence le futur est ici,
/// et uniquement ici : c'est ce qui est sérialisé et hashé.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sim {
    tick: u64,
    rng: Rng,
    map: Map,
    /// Triés par id croissant (ordre d'insertion, jamais réordonnés).
    pawns: Vec<Pawn>,
    items: Vec<ItemStack>,
    reservations: Vec<Reservation>,
    regrow: Vec<Regrow>,
    blueprints: Vec<Blueprint>,
    crops: Vec<Crop>,
    /// Faits notables récents, du plus ancien au plus récent.
    events: Vec<GameEvent>,
    next_event_seq: u32,
    /// Tick du prochain raid.
    next_raid_at: u64,
    /// Tick d'arrivée du prochain voyageur.
    next_wanderer_at: u64,
    weather: Weather,
    /// Tick où la météo courante s'arrête.
    weather_until: u64,
    /// Compteur d'ids partagé par tout ce qui a un id.
    next_id: u32,
    /// Manifestes de caravanes parties d'ici, encodés, en attente d'être
    /// expédiés au serveur monde. Ils font partie de l'état (donc du hash)
    /// tant que `Command::ClearDepartures` ne les a pas retirés : sans ça,
    /// deux clients de la même salle divergeraient dès le premier départ.
    departures: Vec<Vec<u8>>,
    /// Objectif de fabrication par genre (`Command::SetCraftTarget`), indexé
    /// par `ItemKind`. Ajouté **en fin de structure** : un vieux snapshot est
    /// alors refusé net (fin de tampon) au lieu d'être relu de travers.
    craft_targets: [u32; ItemKind::COUNT],
    /// Climat de la carte (`Command::SetClimate`), tempéré par défaut.
    climate: Climate,
    /// Bruit de température de la période météo courante, en dixièmes : tiré
    /// à chaque changement de temps pour que deux années ne se superposent pas.
    pub(crate) weather_noise: i32,
    /// Rien à annoncer côté gelée : soit la première de l'automne en cours est
    /// déjà passée, soit ce n'est pas l'automne. Reposé à chaque changement de
    /// saison (voir `Sim::tick_climate`).
    frost_announced: bool,
    /// Tick d'entrée du prochain troupeau (voir `animals`).
    next_herd_at: u64,
    /// Dose de menace (`Command::SetDifficulty`). **Champs ajoutés en fin de
    /// structure** : un vieux snapshot est refusé net (fin de tampon) plutôt
    /// que relu de travers.
    difficulty: Difficulty,
    /// Dernière richesse calculée et tick de ce calcul : le storyteller la
    /// rafraîchit au plus une fois par `storyteller::WEALTH_CACHE_TICKS`.
    /// C'est un cache qui **influence le futur** (les points de menace en
    /// dépendent), donc il fait partie de l'état et du hash.
    wealth_cache: u32,
    wealth_cache_tick: u64,
    /// Tick du prochain largage de vivres.
    next_supply_at: u64,
    /// Tick de la prochaine maladie.
    next_illness_at: u64,
    /// Tick du prochain coup de temps (vague de froid ou canicule).
    next_extreme_at: u64,
    /// Écart de température du coup de temps en cours, en dixièmes de degré,
    /// et tick où il s'arrête.
    temperature_offset: i32,
    offset_until: u64,
    /// Décalage imposé par `Command::SetCalendar`, en jours : `day_of_year()`
    /// et `season()` l'ajoutent au jour brut déduit du tick
    /// (`climate::day_of_tick`). Toujours dans `0..YEAR_DAYS`. **Champ ajouté
    /// en fin de structure** : un vieux snapshot est refusé net plutôt que relu
    /// de travers.
    calendar_offset_days: u32,
    /// Tick d'arrivée du prochain marchand itinérant (voir `trade`).
    /// **Champs ajoutés en fin de structure**, même raison que ci-dessus.
    next_trader_at: u64,
    /// Tick jusqu'auquel la colonie traîne la réputation d'avoir laissé mourir
    /// un marchand : les visites programmées d'ici là attendent
    /// `trade::TRADER_GRUDGE_EXTRA` de plus. 0 quand rien n'est reproché.
    trader_grudge_until: u64,
    /// Ce que la colonie cherche et ce qu'elle a trouvé (voir `research`).
    /// **Champ ajouté en fin de structure** : un vieux snapshot est refusé net
    /// (fin de tampon) plutôt que relu de travers.
    research: ResearchState,
    /// Cases en feu, dans l'ordre où elles se sont enflammées (voir `fire`).
    /// C'est la **seule** chose que l'évaluation du feu parcourt : la couche
    /// `Map::fire` sert au rendu et aux tests d'appartenance, jamais aux
    /// balayages. **Champs ajoutés en fin de structure** : un vieux snapshot
    /// est refusé net (fin de tampon) plutôt que relu de travers.
    burning: Vec<Fire>,
    /// Cases enflammées depuis le début de l'incendie en cours, remis à zéro
    /// par `EventKind::FireOut` qui l'annonce.
    fires_lit: u32,
    /// Tick de la prochaine naissance possible, **par espèce** dans l'ordre de
    /// `Species::ALL` (voir `livestock::tick_breeding`). 0 : la colonie n'a pas
    /// deux bêtes de cette espèce, l'échéance sera posée quand un couple
    /// existera. **Champ ajouté en fin de structure** : un vieux snapshot est
    /// refusé net (fin de tampon) plutôt que relu de travers.
    breed_at: livestock::BreedClock,
    /// Réputation de la colonie auprès des trois factions PNJ, dans l'ordre de
    /// `factions::FACTIONS` (voir `factions`). **Champs ajoutés en fin de
    /// structure** : un vieux snapshot est refusé net (fin de tampon) plutôt
    /// que relu de travers.
    goodwill: [i32; factions::FACTION_COUNT],
    /// Tribu qui a mené la dernière bande entrée, ou un id hors bornes tant
    /// qu'aucune n'est venue (voir `Sim::last_raid_faction`).
    last_raid_faction: u8,
    /// Une bande est entrée et son sort n'est pas encore tranché : dès qu'il
    /// ne reste plus un pillard vivant sur la carte, le storyteller annonce
    /// `EventKind::RaidRepelled` et remet ce drapeau à faux. Un raid qui en
    /// recouvre un autre ne donne qu'une annonce, pour le dernier arrivé.
    raid_unresolved: bool,
    /// Cases d'entrepôt examinées par la recherche de rangement depuis le
    /// début de la partie. **Hors état** (voir `WorkCounter`) : ni snapshot,
    /// ni hash, ni égalité. C'est une mesure, pas une donnée de jeu.
    #[serde(skip)]
    haul_scans: WorkCounter,
    #[serde(skip)]
    pub nutrition_taken: WorkCounter,
    /// Observation du dernier règlement depuis la restauration, pour le relais.
    #[serde(skip)]
    settlement: SettlementObservation,
    /// Tombes examinées par la recherche d'inhumation depuis le début de la
    /// partie. Même facture que `haul_scans` : **hors état**, ni snapshot, ni
    /// hash, ni égalité.
    #[serde(skip)]
    bury_scans: WorkCounter,
    /// A\* lancés par la lutte contre le feu depuis le début de la partie
    /// (`fire::Sim::path_beside_fire`). Même facture que `haul_scans` :
    /// **hors état**, ni snapshot, ni hash, ni égalité.
    #[serde(skip)]
    firefight_paths: WorkCounter,
    /// Impacts et sévérité par rôle, hors état comme firefight_paths.
    #[serde(skip)]
    burns: [[WorkCounter; 2]; 5],
    /// A\* lancés par la **recherche de travail** depuis le début de la partie
    /// (`jobs::Sim::reach_tile` et `reach_adjacent`, les seules recherches de
    /// chemin bornées par un budget). Même facture que `haul_scans` :
    /// **hors état**, ni snapshot, ni hash, ni égalité.
    #[serde(skip)]
    job_paths: WorkCounter,
    #[serde(skip)]
    bond_counts: [WorkCounter; 6],
    /// Recherches ordinaires, recherches vides, chemins et cases de stock
    /// de ces seules recherches vides. Absent des builds de jeu.
    #[cfg(feature = "job-metrics")]
    #[serde(skip)]
    job_metrics: [WorkCounter; 4],
    /// Biome de la case du globe où la colonie est fondée (voir
    /// `crate::biome`), tel que la carte a été bâtie — l'océan et un octet
    /// inconnu y sont déjà retombés sur la forêt tempérée
    /// (`Biome::for_colony`).
    ///
    /// **Rien dans le sim ne le lit** : il a tout dit à `Map::generate`, et
    /// aucune règle ne le consulte ensuite. Il est pourtant **sérialisé**, et à
    /// ce titre il coûte un octet dans le snapshot et entre dans le hash : un
    /// joueur qui rejoint une salle doit voir le même biome que les autres dans
    /// son interface, et une colonie relue d'un snapshot doit se souvenir d'où
    /// elle est. C'est de l'état, pas un cache.
    ///
    /// **Champ ajouté en fin de structure** : un vieux snapshot est refusé net
    /// (fin de tampon) plutôt que relu de travers.
    biome: Biome,
    /// Échelle du jour de cette partie (voir `DayScale`), fixée à la
    /// construction comme le biome : il n'y a pas de `Command::SetDayScale`,
    /// changer la longueur du jour après le premier tick serait une autre
    /// partie.
    ///
    /// **Dernier champ de la structure**. Sans rencontre à l’échelle 1,
    /// il n'écrit aucun octet, ce qui garde le snapshot — et donc le hash —
    /// identique à celui d'avant l'échelle du jour, et un snapshot d'avant se
    /// relit à l'échelle 1 au lieu d'être refusé.
    tail: traveler::Tail,
}

/// Compteur d'observation. Il compte du **travail**, jamais de l'état : il
/// n'entre ni dans le snapshot (`#[serde(skip)]`), ni dans l'égalité de deux
/// sims, donc ni dans le hash, et rien dans le sim ne le relit. Il existe
/// parce qu'un test de performance doit mesurer un nombre d'opérations, pas
/// un temps — le temps, en intégration continue, ne veut rien dire.
#[derive(Clone, Copy, Debug, Default, Eq)]
pub struct WorkCounter(u64);

#[derive(Clone, Copy, Debug, Default, Eq)]
struct SettlementObservation(Option<(u32, bool)>);

impl PartialEq for SettlementObservation {
    fn eq(&self, _: &Self) -> bool {
        true
    }
}

impl WorkCounter {
    pub fn get(self) -> u64 {
        self.0
    }

    fn add(&mut self, n: u64) {
        self.0 = self.0.saturating_add(n);
    }
}

/// Deux sims dans le même état sont égales, quel que soit le chemin parcouru
/// pour y arriver : le compteur n'est pas de l'état.
impl PartialEq for WorkCounter {
    fn eq(&self, _: &WorkCounter) -> bool {
        true
    }
}

impl Sim {
    pub fn new(seed: u64, width: u32, height: u32) -> Sim {
        Sim::new_with_climate(seed, width, height, Climate::default())
    }

    /// Même chose, sur un climat imposé : c'est ce que fera le serveur monde
    /// pour une case de globe qui n'est pas tempérée.
    pub fn new_with_climate(seed: u64, width: u32, height: u32, climate: Climate) -> Sim {
        Sim::new_in_biome_with_climate(seed, width, height, Biome::default(), climate)
    }

    /// Carte du **biome** de la case du globe où la colonie est fondée (voir
    /// `crate::biome`) : sols, arbres, buissons, rochers, veines et eau en
    /// suivent. Le climat reste tempéré ; le serveur monde le pose juste après
    /// par `Command::SetClimate`, comme aujourd'hui.
    ///
    /// Il n'y a **pas** de `Command::SetBiome` : la composition d'une carte ne
    /// peut pas changer après le premier tick, ce serait une autre carte. Le
    /// biome se choisit ici, une fois pour toutes.
    pub fn new_in_biome(seed: u64, width: u32, height: u32, biome: Biome) -> Sim {
        Sim::new_in_biome_with_climate(seed, width, height, biome, Climate::default())
    }

    /// Biome **et** climat imposés : ce que fera le serveur monde à la
    /// fondation d'une colonie.
    pub fn new_in_biome_with_climate(
        seed: u64,
        width: u32,
        height: u32,
        biome: Biome,
        climate: Climate,
    ) -> Sim {
        Sim::new_scaled_with_climate(seed, width, height, biome, climate, 1)
    }

    /// Carte d'un biome à une **échelle du jour** imposée (voir `DayScale`) :
    /// `day_scale` multiplie la longueur du jour et les durées de travail.
    /// `1` redonne exactement `Sim::new_in_biome`, au bit près.
    pub fn new_scaled(seed: u64, width: u32, height: u32, biome: Biome, day_scale: u32) -> Sim {
        Sim::new_scaled_with_climate(seed, width, height, biome, Climate::default(), day_scale)
    }

    /// Biome, climat **et** échelle du jour imposés : le constructeur complet,
    /// celui que le serveur monde appellera à la fondation d'une colonie.
    pub fn new_scaled_with_climate(
        seed: u64,
        width: u32,
        height: u32,
        biome: Biome,
        climate: Climate,
        day_scale: u32,
    ) -> Sim {
        let mut rng = Rng::new(seed);
        // Le seed de la carte est dérivé : changer la gen de terrain ne doit pas
        // décaler le flux RNG du gameplay, et inversement.
        let map_seed = rng.next_u64();
        let map = Map::generate(map_seed, width, height, biome);
        Sim::with_map_in_biome(rng, map, climate, biome, DayScale::new(day_scale))
    }

    /// Sim sur une carte fournie (tests, scénarios).
    pub fn from_map(seed: u64, map: Map) -> Sim {
        Sim::from_map_with_climate(seed, map, Climate::default())
    }

    /// Sim sur une carte et un climat fournis (tests, scénarios).
    pub fn from_map_with_climate(seed: u64, map: Map, climate: Climate) -> Sim {
        Sim::with_map(Rng::new(seed), map, climate)
    }

    /// Sim sur une carte fournie, à une échelle du jour imposée (tests de
    /// l'échelle, cartes ASCII de `testmap`).
    pub fn from_map_scaled(seed: u64, map: Map, day_scale: u32) -> Sim {
        Sim::from_map_scaled_with_climate(seed, map, Climate::default(), day_scale)
    }

    /// Sim sur une carte, un climat et une échelle du jour imposés : le banc
    /// du feu compare deux échelles sous le même ciel
    /// (`crates/sim/tests/balance_fire.rs`).
    pub fn from_map_scaled_with_climate(
        seed: u64,
        map: Map,
        climate: Climate,
        day_scale: u32,
    ) -> Sim {
        Sim::with_map_in_biome(
            Rng::new(seed),
            map,
            climate,
            Biome::default(),
            DayScale::new(day_scale),
        )
    }

    fn with_map(rng: Rng, map: Map, climate: Climate) -> Sim {
        Sim::with_map_in_biome(rng, map, climate, Biome::default(), DayScale::default())
    }

    fn with_map_in_biome(
        rng: Rng,
        map: Map,
        climate: Climate,
        biome: Biome,
        day_scale: DayScale,
    ) -> Sim {
        let mut sim = Sim {
            tick: 0,
            rng,
            map,
            pawns: Vec::new(),
            items: Vec::new(),
            reservations: Vec::new(),
            regrow: Vec::new(),
            blueprints: Vec::new(),
            crops: Vec::new(),
            events: Vec::new(),
            next_event_seq: 0,
            next_raid_at: 0,
            next_wanderer_at: 0,
            weather: Weather::Clear,
            weather_until: 0,
            next_id: 1,
            departures: Vec::new(),
            craft_targets: [0; ItemKind::COUNT],
            climate: climate.sanitized(),
            weather_noise: 0,
            // La partie commence au printemps : rien à guetter avant l'automne.
            frost_announced: true,
            next_herd_at: 0,
            difficulty: Difficulty::default(),
            wealth_cache: 0,
            wealth_cache_tick: 0,
            next_supply_at: 0,
            next_illness_at: 0,
            next_extreme_at: 0,
            temperature_offset: 0,
            offset_until: 0,
            calendar_offset_days: 0,
            next_trader_at: 0,
            trader_grudge_until: 0,
            research: ResearchState::default(),
            burning: Vec::new(),
            fires_lit: 0,
            breed_at: [0; animals::SPECIES_COUNT],
            goodwill: factions::START_GOODWILL,
            // Aucune bande n'est encore venue : l'id ne désigne aucune
            // faction, et `last_raid_faction()` renvoie `None`.
            last_raid_faction: u8::MAX,
            raid_unresolved: false,
            haul_scans: WorkCounter::default(),
            nutrition_taken: WorkCounter::default(),
            settlement: SettlementObservation::default(),
            bury_scans: WorkCounter::default(),
            firefight_paths: WorkCounter::default(),
            burns: Default::default(),
            job_paths: WorkCounter::default(),
            bond_counts: Default::default(),
            #[cfg(feature = "job-metrics")]
            job_metrics: Default::default(),
            biome: biome.for_colony(),
            tail: traveler::Tail {
                contract: None,
                receipt: None,
                butchery: None,
                portion: None,
                aid: Default::default(),
                relief: None,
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
                gathering: None,
                scale: day_scale,
                encounter: None,
                stories: None,
                bond: None,
                history: Default::default(),
            },
        };
        // La couche « intérieur » est prête avant le premier tick : lire une
        // température juste après la construction doit donner le bon chiffre.
        sim.map.refresh_indoor();
        // L'index de régions aussi : un chemin demandé avant le premier tick
        // (un test, un scénario) doit pouvoir s'appuyer dessus.
        sim.map.refresh_regions();
        sim.spawn_starting_pawns(3);
        sim.spawn_starting_animals();
        sim.schedule_first_raid();
        sim.schedule_first_herd();
        // La première journée reste claire un moment, le temps de s'installer.
        let day = sim.ticks_per_day();
        sim.weather_until = u64::from(day / 2 + sim.rng.below(day / 2));
        sim.next_wanderer_at = u64::from(4 * day + sim.rng.below(day));
        // En dernier : les échéances des événements ajoutés après coup tirent
        // à la suite, sans décaler ce que les tirages précédents donnaient.
        sim.schedule_first_events();
        sim.schedule_first_trader();
        // Ne consomme aucun hasard : c'est un simple comptage de ce qui existe.
        sim.init_wealth();
        sim
    }

    fn spawn_starting_pawns(&mut self, count: u32) {
        let (cx, cy) = (self.map.width() / 2, self.map.height() / 2);
        let Some(center) = self.map.nearest_passable(cx, cy) else {
            return;
        };
        let mut spawned = 0;
        let mut r: i32 = 0;
        while spawned < count && r < 16 {
            for dy in -r..=r {
                for dx in -r..=r {
                    if spawned >= count || (dx.abs() != r && dy.abs() != r) {
                        continue;
                    }
                    let x = center.0 as i32 + dx;
                    let y = center.1 as i32 + dy;
                    if self.map.in_bounds(x, y) && self.map.passable(x as u32, y as u32) {
                        self.spawn_pawn(x as u32, y as u32, Faction::Colony);
                        spawned += 1;
                    }
                }
            }
            r += 1;
        }
    }

    /// Crée un pawn du camp donné, avec un nom tiré au sort. Les colons
    /// (et voyageurs) reçoivent aussi des niveaux de compétence de départ ;
    /// les pillards restent à 0 partout (valeur par défaut de `Pawn::at_tile`).
    pub fn spawn_pawn(&mut self, x: u32, y: u32, faction: Faction) -> u32 {
        let id = self.next_id;
        self.next_id += 1;
        let name = names::pick(&mut self.rng, faction);
        let mut pawn = Pawn::at_tile(id, x, y, name);
        pawn.faction = faction;
        if faction == Faction::Colony {
            for work in WorkType::ALL {
                pawn.skills[work as usize].level = self.rng.below(9) as u8;
            }
            // Le combat n'est pas un type de travail, mais ses deux
            // compétences se tirent comme les autres.
            pawn.melee.level = self.rng.below(9) as u8;
            pawn.ranged.level = self.rng.below(9) as u8;
            // Deux traits de caractère, jamais contradictoires (voir
            // `traits::roll`). Ni les pillards ni les bêtes n'en ont.
            pawn.traits = traits::roll(&mut self.rng);
        }
        self.pawns.push(pawn);
        id
    }

    /// Avance d'un tick. Les commandes sont appliquées dans l'ordre reçu,
    /// avant la mise à jour du monde. Le lockstep garantit que tous les
    /// clients reçoivent la même liste dans le même ordre pour ce tick.
    pub fn step(&mut self, commands: &[Command]) {
        self.step_with_site(commands, usize::MAX);
    }

    /// Même pas, avec observation du seul ordre de chantier au rang demandé.
    pub fn step_with_site(&mut self, commands: &[Command], rank: usize) -> Option<bool> {
        let mut result = None;
        self.migrate_contract();
        // Un refus concurrent ne peut pas annuler un accord du même tick.
        let mut ration_changed = false;
        let mut star_answered = false;
        let mut answered = false;
        for (index, command) in commands.iter().enumerate() {
            if let Command::Ration { enabled } = command {
                if ration_changed || *enabled == self.ration_active() {
                    continue;
                }
                ration_changed = true;
            }
            if matches!(command, Command::WatchStars { choice: 0..=3 }) {
                if star_answered {
                    continue;
                }
                star_answered = true;
            }
            if matches!(command, Command::HarvestMeal { .. }) {
                if answered {
                    continue;
                }
                answered = true;
            }
            if index == rank {
                if let Command::SecureBuild { plan, pawn, post } = *command {
                    result = Some(self.secure_build(plan, pawn, post));
                    continue;
                }
            }
            self.apply(command);
        }
        self.check_lesson();
        self.tick_traveler();
        let check = if self.tail.gathering.is_some()
            && commands.iter().any(|c| {
                !matches!(
                    c,
                    Command::Nop
                        | Command::SecureBuild { .. }
                        | Command::Reunion { .. }
                        | Command::Ration { .. }
                        | Command::SetGathering(_)
                        | Command::HarvestMeal { .. }
                        | Command::Frost { .. }
                        | Command::BringFodder { .. }
                        | Command::Relieve { .. }
                        | Command::ReplaceMedic { .. }
                        | Command::FirstAid { .. }
                        | Command::Portion { .. }
                        | Command::BringMeal { .. }
                        | Command::AssignButcher { .. }
                )
            }) {
            jobs::JobCheck::Orders
        } else {
            jobs::JobCheck::Timed
        };
        self.update(check);
        self.refresh_gathering();
        self.check_lesson();
        self.tick_feast();
        self.tick_stars();
        self.tick_trail();
        self.check_relief();
        self.check_butchery();
        self.check_beacon();
        self.check_portion();
        self.check_aid();
        self.tick_reunion();
        self.tick += 1;
        result
    }

    fn apply(&mut self, command: &Command) {
        match *command {
            Command::Nop => {}
            Command::SecureBuild { plan, pawn, post } => {
                self.secure_build(plan, pawn, post);
            }
            Command::Reunion {
                patient,
                medic,
                choice,
            } => self.choose_reunion([patient, medic], choice),
            Command::Ration { enabled } => self.set_ration(enabled),
            Command::SeekStone { choice } => self.seek_stone(choice),
            Command::WatchStars { choice } => self.watch_stars(choice),
            Command::TeachBuild { teach } => self.answer_lesson(teach),
            Command::AssignBuild { site } => self.assign_build(site),
            Command::HarvestMeal { share } => self.answer_feast(share),
            Command::BringFodder {
                pawn,
                job,
                item,
                count,
            } => self.order_fodder(pawn, job, item, count),
            Command::Frost { action, pawn, job } => self.order_frost(action, pawn, job),
            Command::Beacon {
                phase,
                pawn,
                job,
                stop,
            } => self.order_beacon(phase, pawn, job, stop),
            Command::BringMeal {
                serial,
                pawn,
                item,
                job,
                helper,
                activity,
            } => self.bring_meal(serial, pawn, item, job, helper, activity),
            Command::ReplaceMedic { .. } | Command::FirstAid { .. } => self.order_aid(command),
            Command::MutualAid {
                nonce,
                action,
                count,
                serial,
            } => self.mutual_aid(nonce, action, count, u32::from_le_bytes(serial)),
            Command::Portion {
                serial,
                pawn,
                item,
                job,
                cancel,
            } => self.order_portion(serial, pawn, item, job, cancel),
            Command::AssignButcher { .. } => self.assign_butcher(command),
            Command::Relieve {
                pawn,
                helper,
                animal,
                job,
                accept,
            } => self.relieve(pawn, helper, animal, job, accept),
            Command::SetGathering(point) => self.set_gathering(point),
            Command::ChooseStory { serial, choice } => self.choose_story(serial, choice),
            Command::AidTraveler { action, pawn } => self.aid_traveler(action, pawn, None),
            Command::HostTraveler { pawn, x, y } => self.aid_traveler(0, pawn, Some((x, y))),
            Command::MoveTo { pawn, x, y } => {
                if !self.map.in_bounds(x as i32, y as i32) {
                    return;
                }
                let Some(i) = self.pawns.iter().position(|p| p.id == pawn) else {
                    return;
                };
                let from = self.pawns[i].tile();
                // Même un ordre du joueur ne fait pas marcher un colon sur un
                // piège armé : il contourne, ou il n'y va pas.
                let walker = if self.pawns[i].faction == Faction::Colony {
                    path::Walker::COLONIST
                } else {
                    self.walker(i)
                };
                if let Some(path) = path::find_path_for(&self.map, from, (x, y), walker) {
                    self.cancel_waiting_trail(pawn);
                    self.abandon_job(i);
                    self.pawns[i].set_path(path);
                    self.pawns[i].job = Job::Move { manual: true };
                }
            }
            Command::Designate {
                kind,
                x0,
                y0,
                x1,
                y1,
            } => {
                let Some(rect) = self.map.clamp_rect(x0, y0, x1, y1) else {
                    return;
                };
                for (x, y) in rect.tiles() {
                    if kind == Designation::None || kind.applies_to(self.map.feature(x, y)) {
                        self.map.set_designation(x, y, kind);
                    }
                }
            }
            Command::SetZone {
                zone,
                x0,
                y0,
                x1,
                y1,
            } => {
                let Some(rect) = self.map.clamp_rect(x0, y0, x1, y1) else {
                    return;
                };
                for (x, y) in rect.tiles() {
                    if zone == Zone::None || self.map.passable(x, y) {
                        self.map.set_zone(x, y, zone);
                    }
                }
            }
            Command::Build {
                kind,
                material,
                x0,
                y0,
                x1,
                y1,
            } => {
                // La forge est la seule construction verrouillée derrière une
                // technologie : sans métallurgie, l'ordre est ignoré, sans
                // événement ni message — comme un `Hunt` sur un id inconnu.
                if kind == BuildKind::Forge && !self.research.is_done(Tech::Metallurgy) {
                    return;
                }
                let Some(rect) = self.map.clamp_rect(x0, y0, x1, y1) else {
                    return;
                };
                let material = kind.forced_material().unwrap_or(material);
                for (x, y) in rect.tiles() {
                    if !build::can_place(&self.map, kind, x, y)
                        || self.blueprints.iter().any(|b| (b.x, b.y) == (x, y))
                        || (kind != BuildKind::Floor
                            && self.items.iter().any(|s| (s.x, s.y) == (x, y)))
                    {
                        continue;
                    }
                    let id = self.next_id;
                    self.next_id += 1;
                    self.blueprints.push(Blueprint {
                        id,
                        x,
                        y,
                        kind,
                        material,
                        delivered: 0,
                        needed: kind.cost(),
                        progress: 0,
                        reserved_by: None,
                    });
                }
            }
            Command::CancelBuild { x0, y0, x1, y1 } => {
                let Some(rect) = self.map.clamp_rect(x0, y0, x1, y1) else {
                    return;
                };
                let mut k = 0;
                while k < self.blueprints.len() {
                    let b = &self.blueprints[k];
                    if b.x >= rect.x0 && b.x <= rect.x1 && b.y >= rect.y0 && b.y <= rect.y1 {
                        let b = self.blueprints.remove(k);
                        self.spawn_item(b.material.item_kind(), b.delivered, b.x, b.y);
                    } else {
                        k += 1;
                    }
                }
            }
            Command::Attack { pawn, target } => {
                let Some(i) = self.pawns.iter().position(|p| p.id == pawn && p.is_alive()) else {
                    return;
                };
                let Some(k) = self
                    .pawns
                    .iter()
                    .position(|p| p.id == target && p.is_alive())
                else {
                    return;
                };
                // On ne commande pas la faune : un sanglier décide seul de
                // charger (voir `animals`), et un lapin ne charge jamais.
                if self.pawns[i].faction == self.pawns[k].faction || self.pawns[i].species.is_some()
                {
                    return;
                }
                // Lever la main sur un marchand annule la visite : il se
                // défend, et la colonie s'en souviendra (voir `trade`).
                if self.pawns[i].faction == Faction::Colony {
                    self.anger_trader(k);
                }
                self.abandon_job(i);
                self.pawns[i].job = Job::Attack { target };
            }
            Command::SetPriority {
                pawn,
                work,
                priority,
            } => {
                let Some(p) = self.pawns.iter_mut().find(|p| p.id == pawn) else {
                    return;
                };
                // Ni les pillards ni les bêtes n'ont de tableau de travail —
                // apprivoisées comprises (voir `livestock`).
                if !p.is_colonist() {
                    return;
                }
                p.priorities[work as usize] = priority.min(4);
            }
            Command::TriggerRaid => {
                // Outil de débogage : il ignore les alliances (voir
                // `Sim::trigger_raid`), sinon il cesserait d'être un outil dès
                // qu'une tribu devient amie.
                self.trigger_raid();
            }
            Command::FormCaravan {
                ref pawns,
                ref items,
            } => self.form_caravan(pawns, items),
            Command::ClearDepartures { count } => self.clear_departures(count),
            Command::ArriveCaravan { ref manifest } => self.arrive_caravan(manifest),
            Command::FastForward { ticks } => self.fast_forward(ticks),
            Command::SetCraftTarget { kind, target } => {
                if craft::recipe_for(kind).is_some() {
                    self.craft_targets[kind as usize] = target;
                }
            }
            Command::SetClimate {
                base_temperature,
                amplitude,
            } => {
                self.climate = Climate {
                    base_temperature,
                    amplitude,
                }
                .sanitized();
            }
            Command::Hunt { animal, on } => self.set_hunted(animal, on),
            Command::SetDifficulty { level } => self.difficulty = level,
            Command::SetCalendar { day_of_year } => self.set_calendar(day_of_year),
            Command::Trade {
                give,
                give_count,
                take,
                take_count,
            } => self.trade(give, give_count, take, take_count),
            Command::TriggerTraderVisit => {
                self.spawn_trader();
            }
            Command::SetResearch { tech } => self.set_research(tech),
            Command::Ignite { x, y } => self.ignite_command(x, y),
            Command::Tame { animal, on } => self.set_tame_marked(animal, on),
            Command::Slaughter { animal } => self.set_slaughter_marked(animal),
            Command::Gift {
                faction,
                kind,
                count,
            } => self.gift(faction, kind, count),
            Command::SetGoodwill { values } => self.set_goodwill_all(values),
        }
    }

    fn update(&mut self, check: jobs::JobCheck) {
        // La couche « intérieur » d'abord : tout ce qui suit lit des
        // températures. Elle ne coûte que si un mur, une porte ou un feu a
        // bougé depuis le dernier tick.
        self.map.refresh_indoor();
        // Puis l'index de régions, même patron : tout ce qui suit cherche des
        // chemins. Il ne coûte que si la franchissabilité d'une case a changé
        // depuis le dernier tick, et il ne coûte alors qu'un passage sur la
        // carte — là où un seul A\* raté en coûte autant.
        self.map.refresh_regions();
        let wet = self.weather.is_wet();
        self.tick_weather();
        if wet && !self.weather.is_wet() {
            self.record_runoff();
        }
        // La température extérieure est la même pour toute la carte : une
        // seule lecture par tick, partagée par le calendrier, les plants, les
        // buissons et les pawns.
        let outdoor = self.outdoor_temperature();
        self.tick_climate(outdoor);
        self.tick_frost(outdoor);
        self.tick_regrowth(outdoor);
        self.tick_crops(outdoor);
        self.tick_spoilage();
        self.tick_storyteller();
        // L'élevage : un tick sur `livestock::BREED_INTERVAL`, et rien du tout
        // sans deux bêtes d'une même espèce dans la colonie.
        self.tick_breeding();
        // Le feu, avant que les colons ne jouent : ils voient donc la carte
        // telle que l'incendie vient de la laisser, et les brûlures de ce tour
        // comptent dans leur santé. Un tick sur `fire::FIRE_INTERVAL`, et rien
        // du tout sans case en feu, sans orage et sans feu de camp au sec.
        self.tick_fire(outdoor);
        // Un seul comptage par tick, partagé par tous les colons (comme
        // `outdoor`) : voir `Pawn::corpses_on_map`.
        let corpses = self.corpse_count();
        // Aucun pawn n'apparaît ni ne disparaît pendant cette boucle (le
        // ménage se fait après), les indices restent donc valides.
        let trapped = self.map.trap_count() > 0;
        // Ce que la lutte contre le feu apprend pendant ce tick, et rien de
        // plus : un foyer jugé inatteignable par un colon n'est pas retesté
        // par les suivants (voir `fire::Salvo`). Créée ici, jetée en
        // sortant : ce n'est pas de l'état, elle ne va ni au snapshot ni au
        // hash.
        let mut salvo = fire::Salvo::default();
        for i in 0..self.pawns.len() {
            // Case occupée avant son tour : le piège se déclenche à l'entrée,
            // pas au séjour (voir `Sim::spring_trap`). Sans piège sur la
            // carte, on ne relit même pas la case.
            let before = if trapped {
                Some(self.pawns[i].tile())
            } else {
                None
            };
            self.tick_pawn(i, outdoor, corpses, &mut salvo, check);
            if let Some(before) = before {
                self.spring_trap(i, before);
            }
        }
        self.remove_dead();
    }

    /// Cadavres humains au sol, toutes piles confondues (voir
    /// `Pawn::corpses_on_map`).
    fn corpse_count(&self) -> u32 {
        self.items
            .iter()
            .filter(|s| s.kind == ItemKind::Corpse)
            .map(|s| s.count)
            .sum()
    }

    /// Enregistre un fait notable pour le client. La file est bornée : le
    /// client suit les `seq` qu'il a déjà vus.
    fn push_event(&mut self, kind: EventKind, arg: u32) {
        let seq = self.next_event_seq;
        self.next_event_seq += 1;
        self.events.push(GameEvent {
            seq,
            tick: self.tick,
            kind,
            arg,
        });
        if self.events.len() > MAX_EVENTS {
            self.events.remove(0);
        }
    }

    pub fn tick(&self) -> u64 {
        self.tick
    }

    /// Instant dans la journée, dans `0..ticks_per_day()`. 0 = minuit.
    pub fn time_of_day(&self) -> u32 {
        let day = self.ticks_per_day();
        ((self.tick + u64::from(day_start_offset(day))) % u64::from(day)) as u32
    }

    /// Échelle du jour de cette partie (voir `DayScale`). 1 par défaut.
    pub fn day_scale(&self) -> u32 {
        self.tail.scale.get()
    }

    /// Durée d'une journée de jeu, échelle comprise : `TICKS_PER_DAY × K`.
    /// C'est **la** valeur que lit le sim ; la constante, elle, reste celle de
    /// l'échelle 1.
    pub fn ticks_per_day(&self) -> u32 {
        TICKS_PER_DAY.saturating_mul(self.tail.scale.get())
    }

    /// Durée de **travail** mise à l'échelle : le seuil d'un effort, jamais le
    /// pas qui l'alimente (voir `docs/time.md`). À l'échelle 1, l'identité.
    pub(crate) fn scaled(&self, ticks: u32) -> u32 {
        ticks.saturating_mul(self.tail.scale.get())
    }

    /// Même chose en 64 bits, pour les cadences comparées au tick
    /// (`self.tick % self.scaled64(HEAL_INTERVAL)`).
    pub(crate) fn scaled64(&self, ticks: u64) -> u64 {
        ticks.saturating_mul(u64::from(self.tail.scale.get()))
    }

    /// Vrai un tick sur `K`. Les besoins (faim, repos, faim du bétail) sont
    /// écrits en points par tick à l'échelle 1 (`NEED_MAX / TICKS_PER_DAY`,
    /// soit 69) : les diviser par K les écraserait (2 au lieu de 2,31 à
    /// K = 30, soit 15 % de jour de trop). On garde donc le montant de
    /// l'échelle 1 et on ne l'applique qu'un tick sur K — même total par jour
    /// de jeu, aucune division entière, et l'identité à K = 1 puisque
    /// `tick % 1 == 0` est toujours vrai. Le compteur est le tick lui-même :
    /// aucun champ nouveau, donc aucun octet de plus dans le snapshot.
    pub(crate) fn needs_step(&self) -> bool {
        self.tick % u64::from(self.tail.scale.get()) == 0
    }

    pub fn map(&self) -> &Map {
        &self.map
    }

    /// Biome dont la carte est bâtie (voir `crate::biome`). Fixé à la
    /// construction, immuable : aucune commande ne le change.
    pub fn biome(&self) -> Biome {
        self.biome
    }

    /// Accès direct à la carte, pour les tests et scénarios. Le jeu passe par
    /// des `Command`.
    pub fn map_mut(&mut self) -> &mut Map {
        &mut self.map
    }

    pub fn blueprints(&self) -> &[Blueprint] {
        &self.blueprints
    }

    pub fn crops(&self) -> &[Crop] {
        &self.crops
    }

    pub fn pawns(&self) -> &[Pawn] {
        &self.pawns
    }

    pub fn pawn_mut(&mut self, id: u32) -> Option<&mut Pawn> {
        self.pawns.iter_mut().find(|p| p.id == id)
    }

    /// Blesse un pawn à l'endroit voulu, comme le ferait un coup : le
    /// saignement vaut `severity / health::BLEED_FRACTION`. Sert aux tests et
    /// au futur mode debug ; le jeu blesse par le combat et la famine. Une
    /// bête réagit comme à un vrai coup, mais sans agresseur à charger : elle
    /// détale, sanglier compris.
    pub fn inflict_injury(&mut self, pawn: u32, part: BodyPart, severity: u32) {
        let Some(k) = self.pawns.iter().position(|p| p.id == pawn) else {
            return;
        };
        self.pawns[k].add_injury(part, severity, severity / health::BLEED_FRACTION);
        self.animal_hit(k, None);
    }

    pub fn items(&self) -> &[ItemStack] {
        &self.items
    }

    /// Faits notables récents, du plus ancien au plus récent.
    pub fn events(&self) -> &[GameEvent] {
        &self.events
    }

    /// Objectifs de fabrication courants, indexés par `ItemKind`.
    pub fn craft_targets(&self) -> &[u32; ItemKind::COUNT] {
        &self.craft_targets
    }

    /// Ce que la colonie cherche et ce qu'elle a trouvé.
    pub fn research(&self) -> &ResearchState {
        &self.research
    }

    /// Accès direct à l'état de la recherche, **pour les tests et les
    /// scénarios** (comme `map_mut`) : c'est ainsi qu'on part d'une colonie
    /// qui sait déjà quelque chose. Le jeu, lui, passe par
    /// `Command::SetResearch` et par le travail des colons.
    pub fn research_mut(&mut self) -> &mut ResearchState {
        &mut self.research
    }

    /// Choisit la technologie cherchée. Un octet qui n'en désigne aucune est
    /// ignoré, une technologie déjà acquise aussi ; `research::NO_TECH` (255)
    /// arrête la recherche en cours.
    fn set_research(&mut self, tech: u8) {
        if tech == research::NO_TECH {
            self.research.current = research::NO_TECH;
            return;
        }
        let Some(t) = Tech::from_u8(tech) else {
            return;
        };
        if self.research.is_done(t) {
            return;
        }
        self.research.current = tech;
    }

    /// Total d'objets rangés en zone de stockage, par genre.
    pub fn stored_totals(&self) -> [u32; ItemKind::COUNT] {
        let mut out = [0; ItemKind::COUNT];
        for s in &self.items {
            if self.map.zone(s.x, s.y) == Zone::Stockpile {
                out[s.kind as usize] += s.count;
            }
        }
        out
    }

    /// Sérialisation binaire compacte de l'état complet.
    pub fn snapshot(&self) -> Vec<u8> {
        postcard::to_allocvec(self).expect("sérialisation en mémoire infaillible")
    }

    /// Relit un snapshot. L'échelle du jour y est bornée à la relecture (voir
    /// `DayScale`) : un tampon d'avant l'échelle du jour, ou une valeur hors
    /// bornes, donnent une partie à l'échelle 1.
    pub fn restore(bytes: &[u8]) -> Result<Sim, SnapshotError> {
        postcard::from_bytes(bytes).map_err(|_| SnapshotError::Corrupt)
    }

    /// Hash de l'état, comparé entre clients pour détecter une désynchronisation.
    /// Phase 0 : hash du snapshot complet. À rendre incrémental quand l'état grossit.
    pub fn state_hash(&self) -> u64 {
        hash::fnv1a64(&self.snapshot())
    }

    /// Cases d'entrepôt examinées depuis le début de la partie par la
    /// recherche d'une destination de rangement. Sert à mesurer le coût du
    /// rangement sans passer par le chronomètre (`tests/hauling_perf.rs`) :
    /// il doit rester borné par tick, quelle que soit la taille de la carte
    /// et le nombre de piles au sol.
    pub fn haul_scans(&self) -> u64 {
        self.haul_scans.get()
    }

    pub(crate) fn count_haul_scan(&mut self, n: u64) {
        self.haul_scans.add(n);
    }

    /// Tombes examinées depuis le début de la partie par la recherche d'une
    /// sépulture. Même usage que `haul_scans` (`tests/burial_perf.rs`) : le
    /// coût de l'inhumation par tick doit rester borné par le nombre de
    /// tombes, jamais par la surface de la carte ni par le nombre de cadavres.
    pub fn bury_scans(&self) -> u64 {
        self.bury_scans.get()
    }

    pub(crate) fn count_bury_scan(&mut self, n: u64) {
        self.bury_scans.add(n);
    }

    /// A\* lancés depuis le début de la partie par la lutte contre le feu.
    /// Même usage que `haul_scans` (`tests/firefight_perf.rs`) : le coût de la
    /// lutte par tick doit rester borné par le nombre de colons, jamais par le
    /// nombre de foyers ni par la surface de la carte.
    pub fn firefight_paths(&self) -> u64 {
        self.firefight_paths.get()
    }

    pub(crate) fn count_firefight_path(&mut self, n: u64) {
        self.firefight_paths.add(n);
    }

    /// A\* lancés depuis le début de la partie par la **recherche de travail**
    /// qui vise un poste ou une cible : dépeçage, fabrication, fonte,
    /// recherche, chasse, réarmement, apprivoisement et abattage. Même usage
    /// que `haul_scans` (`tests/jobs_perf.rs`, `tests/stations_perf.rs`) : le
    /// coût de la recherche par tick doit rester borné par le nombre de colons,
    /// jamais par le nombre de cibles au sol ni par la surface de la carte.
    ///
    /// Ne compte que les recherches passées par un **budget**
    /// (`jobs::Sim::reach_tile`, `reach_adjacent`) : c'est exactement
    /// l'ensemble des recherches corrigées, et c'est ce qui rend le plafond du
    /// test lisible. L'élevage y est entré le 2026-09-06 : ses deux recherches
    /// à cible mouvante (`livestock::Sim::try_start_tame` et
    /// `try_start_slaughter`) étaient les dernières à passer par
    /// `colonist_adjacent` en direct, donc les dernières invisibles au
    /// compteur — et c'est précisément là que se cachait le défaut du §10 du
    /// rapport de campagne.
    ///
    /// Ce sont bien des **A\* lancés**, pas des candidats examinés : depuis
    /// l'index de régions (`crate::regions`), une cible démontrée hors
    /// d'atteinte en O(1) consomme un candidat du budget sans lancer de
    /// recherche, et ne compte donc pas ici. C'est ce qui permet à
    /// `tests/regions.rs` d'attendre **zéro**.
    pub fn job_paths(&self) -> u64 {
        self.job_paths.get()
    }

    pub(crate) fn count_job_path(&mut self, n: u64) {
        self.job_paths.add(n);
    }

    /// Recalculs de l'index de régions (`crate::regions`) depuis le début de
    /// la partie. Compteur d'**observation**, au même titre que `haul_scans` :
    /// il ne vit pas dans un `WorkCounter` parce qu'il n'a rien à compter de
    /// son côté — c'est la version de la couche elle-même, incrémentée à
    /// chaque recalcul effectif, et donc déjà hors snapshot et hors hash.
    ///
    /// Ce qu'il sert à vérifier (`tests/regions.rs`) : l'index se rebâtit
    /// quand la carte change, **pas à chaque tick**.
    pub fn region_rebuilds(&self) -> u64 {
        self.map.region_version()
    }
}
