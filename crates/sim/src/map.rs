use serde::{Deserialize, Serialize};

use crate::biome::{Biome, BiomeTable, ORE_DIE};
use crate::noise;
use crate::regions::Regions;

/// Sol d'une case. Stocké en `u8`, lu en zéro-copie par le client. Les valeurs
/// sont un contrat avec `apps/client/src/render/terrain.ts`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum Terrain {
    DeepWater = 0,
    ShallowWater = 1,
    Sand = 2,
    Grass = 3,
    Dirt = 4,
    Gravel = 5,
    WoodFloor = 6,
    StoneFloor = 7,
    /// Sol enneigé des cartes froides (voir `biome::BiomeTable::snow`). Il ne
    /// fond pas et n'apparaît jamais en cours de partie : c'est la couverture
    /// de départ d'une toundra ou d'une calotte, pas un état météo (la neige
    /// qui **tombe** est `weather::Weather::Snow`). On y marche moins vite que
    /// sur l'herbe, rien n'y pousse (voir `Map::is_soil`) et rien n'y brûle.
    /// **Ajouté en fin d'énumération** : les valeurs sont un contrat.
    Snow = 8,
}

impl Terrain {
    pub fn from_u8(v: u8) -> Terrain {
        match v {
            0 => Terrain::DeepWater,
            1 => Terrain::ShallowWater,
            2 => Terrain::Sand,
            3 => Terrain::Grass,
            4 => Terrain::Dirt,
            6 => Terrain::WoodFloor,
            7 => Terrain::StoneFloor,
            8 => Terrain::Snow,
            _ => Terrain::Gravel,
        }
    }

    /// Coût de traversée en centièmes : 100 = vitesse nominale. `None` = infranchissable.
    pub fn move_cost(self) -> Option<u32> {
        match self {
            Terrain::DeepWater => None,
            Terrain::ShallowWater => Some(300),
            Terrain::Sand => Some(130),
            Terrain::Grass => Some(100),
            Terrain::Dirt => Some(105),
            Terrain::Gravel => Some(115),
            Terrain::WoodFloor | Terrain::StoneFloor => Some(90),
            // On s'enfonce : plus cher que le gravier, moins que l'eau.
            Terrain::Snow => Some(140),
        }
    }

    /// Le sol est-il de l'eau ? Profonde ou basse : c'est ce qui compte pour le
    /// point d'eau garanti d'une carte (`Map::ensure_resources`).
    pub fn is_water(self) -> bool {
        matches!(self, Terrain::DeepWater | Terrain::ShallowWater)
    }

    pub fn walkable(self) -> bool {
        self.move_cost().is_some()
    }
}

/// Ce qui est posé sur une case. Même contrat client que `Terrain`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum Feature {
    None = 0,
    Tree = 1,
    Rock = 2,
    /// Buisson à baies mûr, récoltable.
    Bush = 3,
    /// Buisson récolté, repousse au bout d'un jour.
    BushUnripe = 4,
    WallWood = 5,
    WallStone = 6,
    DoorWood = 7,
    DoorStone = 8,
    Bed = 9,
    /// Plant en croissance (voir `Sim::crops`).
    Crop = 10,
    /// Plant mûr, à récolter.
    CropRipe = 11,
    Campfire = 12,
    /// Poste de fabrication : on y taille les armes (voir `craft`).
    /// Infranchissable comme le feu de camp : on travaille à côté.
    CraftingSpot = 13,
    /// Tombe vide : un colon peut y porter un cadavre humain (voir
    /// `pawn::Job::Bury`). Franchissable, contrairement au feu et au poste de
    /// fabrication : on marche dessus pour y déposer le mort.
    Grave = 14,
    /// Tombe occupée : plus rien à y faire, on ne la recreuse pas.
    GraveFilled = 15,
    /// Établi de recherche : on y accumule les points de `research`.
    /// Infranchissable comme le poste de fabrication : on travaille à côté.
    ResearchBench = 16,
    /// Piège à pointes armé, caché dans le sol (voir `build::BuildKind::SpikeTrap`).
    /// **Franchissable** : c'est tout l'intérêt, un ennemi marche dessus sans
    /// le voir. Les colons, eux, savent où il est et ne le traversent jamais —
    /// c'est le chemin qui l'interdit (`path::Walker`), pas la carte.
    SpikeTrap = 17,
    /// Piège déclenché : inoffensif jusqu'à ce qu'un colon le réarme
    /// (`pawn::Job::RearmTrap`). Franchissable par tout le monde, colons
    /// compris.
    SpikeTrapSprung = 18,
    /// Rocher veiné : un rocher comme un autre — infranchissable, il ferme une
    /// pièce et se mine avec `Designation::Mine` — mais il rend du minerai
    /// (`items::ItemKind::Ore`) au lieu de la pierre. Semé à la génération,
    /// environ un rocher sur `ORE_IN_ROCKS` (voir `Map::generate`).
    /// **Ajouté en fin d'énumération** : postcard encode l'indice.
    OreRock = 19,
    /// Forge : on y fond le minerai en lingots (voir `craft`). Infranchissable
    /// comme le poste de fabrication, et bâtie en pierre
    /// (`build::BuildKind::Forge`), donc elle ne brûle pas.
    /// **Ajouté en fin d'énumération** : postcard encode l'indice.
    Forge = 20,
}

impl Feature {
    pub fn from_u8(v: u8) -> Feature {
        match v {
            1 => Feature::Tree,
            2 => Feature::Rock,
            3 => Feature::Bush,
            4 => Feature::BushUnripe,
            5 => Feature::WallWood,
            6 => Feature::WallStone,
            7 => Feature::DoorWood,
            8 => Feature::DoorStone,
            9 => Feature::Bed,
            10 => Feature::Crop,
            11 => Feature::CropRipe,
            12 => Feature::Campfire,
            13 => Feature::CraftingSpot,
            14 => Feature::Grave,
            15 => Feature::GraveFilled,
            16 => Feature::ResearchBench,
            17 => Feature::SpikeTrap,
            18 => Feature::SpikeTrapSprung,
            19 => Feature::OreRock,
            20 => Feature::Forge,
            _ => Feature::None,
        }
    }

    /// Rocher, veiné ou non : ce qui se mine et ce qui ferme une pièce comme
    /// de la pierre.
    pub fn is_rock(self) -> bool {
        matches!(self, Feature::Rock | Feature::OreRock)
    }

    /// Franchissable par n'importe qui. Les pièges à pointes le sont : ce
    /// qu'un colon en sait relève du chemin (`path::Walker`), pas de la case.
    pub fn passable(self) -> bool {
        !matches!(
            self,
            Feature::Tree
                | Feature::Rock
                | Feature::OreRock
                | Feature::WallWood
                | Feature::WallStone
                | Feature::Campfire
                | Feature::CraftingSpot
                | Feature::ResearchBench
                | Feature::Forge
        )
    }

    pub fn is_wall(self) -> bool {
        matches!(self, Feature::WallWood | Feature::WallStone)
    }

    /// L'élément ferme-t-il une pièce ? Les murs, les portes (qu'on traverse,
    /// mais qui ferment) et la roche, pas les arbres ni les buissons : une
    /// futaie n'est pas un abri, et surtout couper un arbre ne doit pas faire
    /// recalculer la couche « intérieur » toutes les quatre secondes.
    pub fn blocks_room(self) -> bool {
        self.is_wall() || self.is_door() || self.is_rock()
    }

    /// Ce que l'élément change pour la couche « intérieur » : le fait de
    /// fermer une pièce, et celui d'être un feu (il chauffe la sienne). Deux
    /// éléments de même clé sont interchangeables pour `refresh_indoor` :
    /// c'est ce qui évite de tout recalculer quand un buisson est cueilli.
    fn room_key(self) -> u8 {
        u8::from(self.blocks_room()) | (u8::from(self == Feature::Campfire) << 1)
    }

    pub fn is_door(self) -> bool {
        matches!(self, Feature::DoorWood | Feature::DoorStone)
    }

    /// Multiplicateur de coût en centièmes.
    pub fn cost_mult(self) -> u32 {
        match self {
            Feature::Bush | Feature::BushUnripe => 150,
            Feature::DoorWood | Feature::DoorStone => 150,
            Feature::Bed => 200,
            Feature::Crop | Feature::CropRipe => 120,
            _ => 100,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum Zone {
    None = 0,
    Stockpile = 1,
    Growing = 2,
}

impl Zone {
    pub fn from_u8(v: u8) -> Zone {
        match v {
            1 => Zone::Stockpile,
            2 => Zone::Growing,
            _ => Zone::None,
        }
    }
}

/// Ordre de travail posé par le joueur sur une case.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum Designation {
    None = 0,
    Chop = 1,
    Mine = 2,
    Harvest = 3,
}

impl Designation {
    pub fn from_u8(v: u8) -> Designation {
        match v {
            1 => Designation::Chop,
            2 => Designation::Mine,
            3 => Designation::Harvest,
            _ => Designation::None,
        }
    }

    /// La désignation a-t-elle un sens sur cet élément ?
    pub fn applies_to(self, f: Feature) -> bool {
        match self {
            Designation::Chop => f == Feature::Tree,
            // Veiné ou non, un rocher se mine pareil : seul ce qu'il rend
            // change (voir `jobs::yield_of`).
            Designation::Mine => f.is_rock(),
            Designation::Harvest => f == Feature::Bush,
            Designation::None => false,
        }
    }

    /// Durée du travail en ticks.
    pub fn work_ticks(self) -> u32 {
        match self {
            Designation::Chop => 240,
            Designation::Mine => 360,
            Designation::Harvest => 120,
            Designation::None => 0,
        }
    }
}

/// Rectangle inclusif, normalisé et borné à la carte.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Rect {
    pub x0: u32,
    pub y0: u32,
    pub x1: u32,
    pub y1: u32,
}

impl Rect {
    pub fn tiles(self) -> impl Iterator<Item = (u32, u32)> {
        (self.y0..=self.y1).flat_map(move |y| (self.x0..=self.x1).map(move |x| (x, y)))
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Map {
    width: u32,
    height: u32,
    tiles: Vec<u8>,
    features: Vec<u8>,
    zones: Vec<u8>,
    designations: Vec<u8>,
    /// Incrémenté à chaque changement de sol ou d'élément : le client rebâtit ses meshes.
    version: u32,
    /// Incrémenté à chaque changement de zone ou de désignation.
    overlay_version: u32,
    designation_count: u32,
    stockpile_count: u32,
    growing_count: u32,
    /// Compteurs d'éléments recherchés par les colons, pour court-circuiter les
    /// balayages de carte quand il n'y a rien à trouver.
    bed_count: u32,
    campfire_count: u32,
    crafting_spot_count: u32,
    /// Couche « intérieur », une valeur par case : 0 dehors, sinon le numéro
    /// de la pièce (1..=`ROOM_ID_MAX`). Lue en zéro-copie par le client, qui
    /// n'a qu'à tester le zéro. Recalculée paresseusement (`refresh_indoor`).
    /// **Champs ajoutés en fin de structure** : un vieux snapshot est refusé
    /// net plutôt que relu de travers.
    indoor: Vec<u8>,
    /// La couche est périmée : un mur, une porte, une roche ou un feu a changé
    /// depuis le dernier calcul.
    indoor_dirty: bool,
    /// Nombre de cases intérieures, pour court-circuiter les lectures.
    indoor_count: u32,
    /// Incrémenté à chaque recalcul effectif de la couche.
    indoor_version: u32,
    /// Feux de camp par pièce, indexé par le numéro de pièce (l'entrée 0,
    /// « dehors », reste à zéro).
    room_campfires: Vec<u32>,
    /// Tombes **vides** (`Feature::Grave`) : une tombe occupée
    /// (`Feature::GraveFilled`) ne compte plus, un colon n'a plus rien à y
    /// porter. **Champ ajouté en fin de structure** : un vieux snapshot est
    /// refusé net plutôt que relu de travers.
    grave_count: u32,
    /// Établis de recherche (`Feature::ResearchBench`), pour court-circuiter
    /// la recherche d'un poste libre. **Champ ajouté en fin de structure** :
    /// un vieux snapshot est refusé net plutôt que relu de travers.
    research_bench_count: u32,
    /// Pièges à pointes **armés** (`Feature::SpikeTrap`). Lu à chaque tick par
    /// le déclenchement et par la recherche de chemin des colons : sans piège
    /// sur la carte, ni l'un ni l'autre ne coûte quoi que ce soit. **Champs
    /// ajoutés en fin de structure** : un vieux snapshot est refusé net plutôt
    /// que relu de travers.
    trap_count: u32,
    /// Pièges déclenchés (`Feature::SpikeTrapSprung`), à réarmer : court-circuit
    /// de `Job::RearmTrap`, sur le modèle de `grave_count`.
    sprung_trap_count: u32,
    /// Couche « feu », une valeur par case : 0 éteint, sinon l'intensité
    /// (1 à `fire::FIRE_MAX`). Lue en zéro-copie par le client, comme `zones`
    /// et `indoor`. La **liste** des cases en feu vit dans `Sim::burning` :
    /// cette couche est là pour le rendu et pour les tests d'appartenance en
    /// temps constant, jamais pour être balayée. **Champs ajoutés en fin de
    /// structure** : un vieux snapshot est refusé net plutôt que relu de
    /// travers.
    fire: Vec<u8>,
    /// Cases en feu. Court-circuit de tout ce qui touche au feu : sans
    /// incendie, ni l'évaluation, ni la lutte, ni la recherche de chemin ne
    /// coûtent quoi que ce soit.
    fire_count: u32,
    /// Incrémenté à chaque changement d'intensité, comme `overlay_version` :
    /// le client rebâtit son rendu du feu quand il bouge.
    fire_version: u32,
    /// **Liste** des cases d'entrepôt, triée par `(x, y)`, tenue à jour par
    /// `set_zone`. `stockpile_count` dit s'il y a un entrepôt ; cette liste dit
    /// **où**, pour que la recherche d'une case de rangement ne balaie plus la
    /// carte (voir `Sim::find_stockpile_dest`). Une zone ne change qu'à la
    /// commande du joueur : l'insertion triée coûte un `memmove` sur une liste
    /// courte, une fois par case peinte, jamais par tick.
    ///
    /// **Sérialisée comme le reste.** Elle décide de l'avenir (c'est elle qui
    /// dit où un colon porte sa charge) : la laisser hors du snapshot en la
    /// reconstruisant à la relecture en ferait un cache non sérialisé qui
    /// influence le futur, ce que l'invariant interdit. Le prix est de deux
    /// octets par case d'entrepôt dans le snapshot, et un vieux snapshot qui
    /// n'est plus relisible. Elle reste une fonction **canonique** de la
    /// couche `zones` — même carte, même liste, toujours triée — donc elle ne
    /// peut pas désynchroniser deux clients arrivés au même état.
    /// **Champ ajouté en fin de structure** : un vieux snapshot est refusé net
    /// plutôt que relu de travers.
    stockpile_tiles: Vec<(u32, u32)>,
    /// **Liste** des tombes **vides** (`Feature::Grave`), triée par `(x, y)`,
    /// tenue à jour par `set_feature`. Même patron que `stockpile_tiles`, et
    /// pour la même raison : `grave_count` dit s'il reste une tombe, cette
    /// liste dit **où**, pour que la recherche d'une sépulture ne balaie plus
    /// la carte (voir `Sim::try_start_bury`). Une tombe se creuse ou se remplit
    /// à la commande du joueur ou à la fin d'un job, jamais par tick :
    /// l'insertion triée coûte un `memmove` sur une liste courte.
    ///
    /// **Sérialisée comme le reste** : elle décide de l'avenir (c'est elle qui
    /// dit où un colon porte un cadavre), donc elle ne peut pas être un cache
    /// reconstruit à la relecture. Elle reste une fonction **canonique** de la
    /// couche `features` — même carte, même liste, toujours triée.
    /// **Champ ajouté en fin de structure** : un vieux snapshot est refusé net
    /// plutôt que relu de travers.
    grave_tiles: Vec<(u32, u32)>,
    /// Forges (`Feature::Forge`), pour court-circuiter la recherche d'un poste
    /// de fonte, sur le modèle de `crafting_spot_count`. **Champ ajouté en fin
    /// de structure** : un vieux snapshot est refusé net plutôt que relu de
    /// travers.
    forge_count: u32,
    /// Index des composantes connexes de cases franchissables (voir
    /// `crate::regions`). Il ne sert qu'à **démontrer qu'un A\* échouerait**,
    /// donc à ne pas le lancer.
    ///
    /// **Hors snapshot, contrairement à `stockpile_tiles` et `grave_tiles`.**
    /// Ces deux listes-là décident de l'avenir — où un colon porte sa charge,
    /// où il porte un mort — et doivent voyager avec l'état. Celle-ci ne
    /// décide de rien : elle répond à une question dont la réponse est déjà
    /// entièrement contenue dans `tiles` et `features`, et une carte relue la
    /// recalcule avant d'y répondre. Tant qu'elle est périmée, elle se tait et
    /// l'A\* tranche comme avant. Elle n'entre donc ni dans le snapshot, ni
    /// dans le hash, ni dans l'égalité de deux cartes.
    ///
    /// **Champ ajouté en fin de structure**, comme les autres — et sans effet
    /// sur le format : `#[serde(skip)]` ne pose pas un octet sur le fil, un
    /// snapshot d'avant cette tranche reste relisible.
    #[serde(skip)]
    regions: Regions,
}

/// Un rocher sur `ORE_IN_ROCKS` est veiné (`Feature::OreRock`) sur une carte
/// tempérée. Le tirage est un bruit par case (`noise::scatter` sur un seed
/// dérivé), donc déterministe et sans rapport avec la dispersion des arbres et
/// des buissons : même graine, mêmes veines, sur toutes les cibles. La part
/// exacte vient désormais du biome (`biome::BiomeTable::ore_share`) ; cette
/// constante reste la valeur tempérée, celle que `tests/metal.rs` mesure.
pub const ORE_IN_ROCKS: u32 = ORE_DIE;
/// Seed dérivé pour le tirage des veines : il doit être **différent** de celui
/// des arbres, sinon les veines tomberaient toujours au même endroit du dé.
const ORE_SEED_SALT: u64 = 0x0FE5_1CA1_0FE5_1CA1;

/// Arbres atteignables depuis le centre qu'une carte de colonie doit porter
/// coûte que coûte : un arbre rend 20 bois (`jobs::yield_of`), donc 20 arbres
/// font 400 bois — de quoi une enceinte d'une quarantaine de cases (5 bois la
/// case), un poste de fabrication (10), un établi de recherche (15) et des
/// lits. C'est le seul plancher que la génération impose au bruit.
pub const MIN_TREES: u32 = 20;
/// Rochers **ordinaires** atteignables garantis, même raisonnement : un rocher
/// rend 15 pierre, donc 10 rochers font 150 pierre — la forge en coûte 20, une
/// tombe 5. Les veines (`Feature::OreRock`) ne comptent pas : elles ne rendent
/// que du minerai (`jobs::yield_of`), et une colonie assise sur quatre veines
/// sans un rocher ordinaire n'a toujours pas de quoi bâtir sa forge.
///
/// **Mesuré avant d'être réglé** (40 graines × 7 tailles, cartes tempérées) :
/// le bruit seul laisse *zéro* rocher atteignable au pire cas à **toutes** les
/// tailles, jusqu'à 128×128 — les rochers naissent en massifs, et le massif
/// tombe souvent hors de la région du centre. Une colonie sans pierre ne peut
/// ni forger ni enterrer ses morts : c'est exactement ce que ce plancher
/// corrige, et c'est pourquoi il change quelques cartes tempérées (voir
/// `Map::ensure_resources`).
pub const MIN_ROCKS: u32 = 10;
/// Cases d'eau garanties sur la carte (la mare de l'oasis). Décor pour
/// l'instant : rien ne se boit ni ne se pêche.
pub const MIN_WATER: u32 = 8;
/// Cases de **sol libre** (semables tout de suite) atteignables garanties : le
/// potager de l'oasis.
///
/// **Mesuré avant d'être réglé** (20 graines × 64×64, relevé
/// `crates/sim/tests/balance_biomes.rs::measure_larder`) : une carte de désert
/// en offrait **zéro** — `BiomeTable::sand_share` y prend toute la bande de
/// sol, et les seules cases d'herbe étaient les vingt du bosquet forcé, toutes
/// occupées par un arbre. Une colonie sans un carré de terre ne peut rien
/// semer : 30 campagnes sur 30 s'éteignaient par famine (voir
/// `crates/sim-cli/CAMPAIGN-FINDINGS.md` §13).
///
/// **Le chiffre ne vient pas de la ration**, et c'est la surprise de la
/// mesure. La ration donnerait vingt-cinq : un colon mange à peu près un repas
/// par jour (`pawn::HUNGER_DECAY`), un repas vaut `farm::RAW_PER_MEAL` unités
/// crues, une case de culture rend `farm::CROP_YIELD` légumes par
/// `farm::GROW_TICKS` — quatre légumes par jour à plein régime, donc un peu
/// moins d'un colon nourri par case. Vingt-cinq cases nourrissent largement une
/// colonie de trois qui grandit.
///
/// Vingt-cinq cases ne l'ont pas sauvée : **1 colonie sur 20**, contre 0 sans
/// rien. Parce qu'un joueur ne sème pas des cases, il pose un **rectangle**, à
/// côté de sa colonie — et un potager de vingt-cinq cases déposé en spirale
/// depuis le centre n'en met que quatre dans ce rectangle. Ce qu'il faut
/// garantir n'est donc pas une ration mais la **largeur d'une tache** : 49
/// cases, soit le disque de rayon 3 autour du centre, mettent neuf plants en
/// terre et font passer la survie à 8/20 (relevé complet et paliers dans
/// `CAMPAIGN-FINDINGS.md` §13.4 — au-delà de 36 le chiffre plafonne).
pub const MIN_SOIL: u32 = 49;
/// En dessous de tant de cases de **terre atteignable** (l'eau ne compte pas :
/// on ne plante rien dans un lac), la carte ne promet **rien** : la colonie
/// tient sur un îlot ou dans une poche de roche, et il n'y a matériellement pas
/// la place d'y poser un bosquet. Au serveur monde de ne pas proposer une telle
/// case ; à la génération de ne pas mentir.
const MIN_OPEN: u32 = 64;
/// Cases de terre atteignable par arbre garanti : la garantie est **bornée par
/// la place**. 960 cases de terre ouvrent droit aux vingt arbres, 64 à un seul.
///
/// **Mesuré** : le facteur tient compte de ce qui est réellement plantable — ni
/// l'eau, ni les cases déjà prises, ni les goulets d'une jungle où presque tout
/// est arbre. Une clairière de jungle bordée d'un lac (1 746 cases
/// atteignables, dont l'essentiel en eau) ne trouve la place que de sept
/// rochers : c'est le nombre que la carte promet alors, et pas dix.
const OPEN_PER_TREE: u32 = 48;
/// Cases de terre atteignable par rocher garanti, même raisonnement.
const OPEN_PER_ROCK: u32 = 96;
/// Cases de terre atteignable par case de sol garantie, même raisonnement : la
/// promesse du potager est bornée par la place, comme celle du bosquet. 392
/// cases de terre ouvrent droit aux 49, 64 à huit.
const OPEN_PER_SOIL: u32 = 8;
/// Rayon (Tchebychev) laissé libre autour du centre : c'est la place des trois
/// colons du départ (`Sim::spawn_starting_pawns`). Rien de forcé n'y tombe.
///
/// Ce dégagement ne prouve **rien** sur l'enfermement, contrairement à ce qui
/// était écrit ici : le bosquet forcé n'est pas un disque, c'est une poignée de
/// cases prises en spirale là où elles sont libres, et une seule d'entre elles
/// posée dans un couloir suffit à couper la carte. Ce qui le garantit est le
/// test d'articulation locale de `Map::cuts_a_passage`.
const CENTER_KEEPOUT: u32 = 2;
/// Distance à laquelle le bosquet, l'affleurement et la mare sont ancrés.
const FORCED_ANCHOR: i32 = 5;

/// Au-delà, la zone est trop vaste pour être une pièce : c'est le dehors.
pub const ROOM_MAX_TILES: usize = 200;
/// Numéro de pièce maximal. Les pièces surnuméraires partagent ce numéro :
/// une carte n'en a jamais autant, et la couche reste un octet par case.
pub const ROOM_ID_MAX: u8 = 255;

impl Map {
    /// Carte de colonie du biome donné (voir `crate::biome`) : la composition
    /// tirée du bruit, puis le plancher de jouabilité
    /// (`Map::ensure_resources`). C'est par là que passe le jeu.
    pub fn generate(seed: u64, width: u32, height: u32, biome: Biome) -> Map {
        let mut map = Map::generate_bare(seed, width, height, biome);
        map.ensure_resources(biome.table());
        map
    }

    /// La **composition seule**, sans le plancher de ressources.
    ///
    /// Trois champs de bruit par case — élévation, humidité, et un dé de cent
    /// faces pour la dispersion —, tirés exactement comme avant l'arrivée des
    /// biomes ; seuls les **seuils** viennent de la table. Sur
    /// `Biome::TemperateForest`, tous ces seuils retombent sur les nombres
    /// écrits en dur autrefois (92, 104, 114, 184, 204, humidité 96 et 150,
    /// dés 18/21, 5/7, 1, un rocher sur huit) : la carte tempérée est donc
    /// bit-à-bit celle d'avant. C'est ce que vérifie
    /// `tests/biomes.rs::temperate_generation_is_bit_identical_to_before`, en
    /// comparant à une recopie de l'ancien code — et c'est pour cette
    /// comparaison que cette fonction est publique. Le plancher, lui, est une
    /// règle neuve : il a le droit de compléter une carte pauvre, tempérée
    /// comprise.
    ///
    /// L'ordre des tests place la roche **avant** le sable : un piton reste un
    /// piton en plein désert, où le sable couvre tout le reste du sol. Sur une
    /// carte tempérée les bandes sont disjointes, l'ordre n'y change rien.
    pub fn generate_bare(seed: u64, width: u32, height: u32, biome: Biome) -> Map {
        let t = biome.table();
        let (deep, water) = (t.deep_noise(), t.water_noise());
        let (sand_top, gravel_base, rock_base) = (t.sand_noise(), t.gravel_noise(), t.rock_noise());
        let moisture_seed = seed ^ 0x77AA_1234_5678_9ABC;
        let n = (width * height) as usize;
        let mut tiles = Vec::with_capacity(n);
        let mut features = Vec::with_capacity(n);
        for y in 0..height as i32 {
            for x in 0..width as i32 {
                let elevation = noise::fbm3(seed, x, y, 32);
                let moisture = noise::fbm3(moisture_seed, x, y, 32);
                let dice = noise::scatter(seed, x, y) % 100;
                let (terrain, f) = if elevation < deep {
                    (Terrain::DeepWater, Feature::None)
                } else if elevation < water {
                    (Terrain::ShallowWater, Feature::None)
                } else if elevation >= rock_base {
                    // Une veine, tirée par un bruit à part pour ne pas suivre
                    // le dé des arbres.
                    let die = noise::scatter(seed ^ ORE_SEED_SALT, x, y) % ORE_DIE;
                    let f = if t.veined(die) {
                        Feature::OreRock
                    } else {
                        Feature::Rock
                    };
                    (Terrain::Gravel, f)
                } else if elevation >= gravel_base {
                    // Le piémont : du gravier nu, blanchi si le biome est
                    // enneigé.
                    (snow_or(t.snow, Terrain::Gravel), Feature::None)
                } else if elevation < sand_top {
                    (snow_or(t.snow, Terrain::Sand), Feature::None)
                } else {
                    let ground = if t.snow {
                        Terrain::Snow
                    } else if moisture > t.grass_moisture() {
                        Terrain::Grass
                    } else {
                        Terrain::Dirt
                    };
                    // Le dé a cent faces, les densités sont en pour mille.
                    let roll = dice * 10;
                    let (trees, plants) = t.plant_odds(moisture);
                    let f = if roll < trees {
                        Feature::Tree
                    } else if roll < plants {
                        Feature::Bush
                    } else {
                        Feature::None
                    };
                    (ground, f)
                };
                tiles.push(terrain as u8);
                features.push(f as u8);
            }
        }
        Map::from_layers(width, height, tiles, features)
    }

    /// Carte explicite (sol seul), pour les tests.
    pub fn from_tiles(width: u32, height: u32, tiles: Vec<u8>) -> Map {
        let n = tiles.len();
        Map::from_layers(width, height, tiles, vec![Feature::None as u8; n])
    }

    /// Carte explicite (sol + éléments), pour les tests.
    pub fn from_layers(width: u32, height: u32, tiles: Vec<u8>, features: Vec<u8>) -> Map {
        let n = (width * height) as usize;
        assert_eq!(tiles.len(), n);
        assert_eq!(features.len(), n);
        let bed_count = features
            .iter()
            .filter(|&&f| f == Feature::Bed as u8)
            .count() as u32;
        let campfire_count = features
            .iter()
            .filter(|&&f| f == Feature::Campfire as u8)
            .count() as u32;
        let crafting_spot_count = features
            .iter()
            .filter(|&&f| f == Feature::CraftingSpot as u8)
            .count() as u32;
        let grave_count = features
            .iter()
            .filter(|&&f| f == Feature::Grave as u8)
            .count() as u32;
        // Un seul passage sur les éléments, à la construction : ensuite la
        // liste ne bouge plus qu'à `set_feature`. Le tri est explicite : la
        // couche est parcourue par rangée, donc en ordre `(y, x)`, quand
        // `binary_search` attend l'ordre `(x, y)` du tuple.
        let mut grave_tiles: Vec<(u32, u32)> = features
            .iter()
            .enumerate()
            .filter(|&(_, &f)| f == Feature::Grave as u8)
            .map(|(i, _)| (i as u32 % width, i as u32 / width))
            .collect();
        grave_tiles.sort_unstable();
        let research_bench_count = features
            .iter()
            .filter(|&&f| f == Feature::ResearchBench as u8)
            .count() as u32;
        let forge_count = features
            .iter()
            .filter(|&&f| f == Feature::Forge as u8)
            .count() as u32;
        let trap_count = features
            .iter()
            .filter(|&&f| f == Feature::SpikeTrap as u8)
            .count() as u32;
        let sprung_trap_count = features
            .iter()
            .filter(|&&f| f == Feature::SpikeTrapSprung as u8)
            .count() as u32;
        Map {
            width,
            height,
            tiles,
            features,
            zones: vec![0; n],
            designations: vec![0; n],
            version: 0,
            overlay_version: 0,
            designation_count: 0,
            stockpile_count: 0,
            growing_count: 0,
            bed_count,
            campfire_count,
            crafting_spot_count,
            indoor: vec![0; n],
            indoor_dirty: true,
            indoor_count: 0,
            indoor_version: 0,
            room_campfires: Vec::new(),
            grave_count,
            research_bench_count,
            trap_count,
            sprung_trap_count,
            fire: vec![0; n],
            fire_count: 0,
            fire_version: 0,
            stockpile_tiles: Vec::new(),
            grave_tiles,
            forge_count,
            // Périmé par défaut : la première question le fera calculer.
            regions: Regions::default(),
        }
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn height(&self) -> u32 {
        self.height
    }

    pub fn in_bounds(&self, x: i32, y: i32) -> bool {
        x >= 0 && y >= 0 && (x as u32) < self.width && (y as u32) < self.height
    }

    pub fn index(&self, x: u32, y: u32) -> usize {
        debug_assert!(x < self.width && y < self.height);
        (y * self.width + x) as usize
    }

    pub fn get(&self, x: u32, y: u32) -> Terrain {
        Terrain::from_u8(self.tiles[self.index(x, y)])
    }

    pub fn feature(&self, x: u32, y: u32) -> Feature {
        Feature::from_u8(self.features[self.index(x, y)])
    }

    pub fn zone(&self, x: u32, y: u32) -> Zone {
        Zone::from_u8(self.zones[self.index(x, y)])
    }

    pub fn designation(&self, x: u32, y: u32) -> Designation {
        Designation::from_u8(self.designations[self.index(x, y)])
    }

    pub fn set_terrain(&mut self, x: u32, y: u32, t: Terrain) {
        let i = self.index(x, y);
        if self.tiles[i] != t as u8 {
            // L'index de régions ne suit que la franchissabilité : poser un
            // sol de bois sur de l'herbe ne le périme pas, assécher de l'eau
            // profonde si.
            if Terrain::from_u8(self.tiles[i]).walkable() != t.walkable() {
                self.regions.mark_dirty();
            }
            self.tiles[i] = t as u8;
            self.version += 1;
        }
    }

    pub fn set_feature(&mut self, x: u32, y: u32, f: Feature) {
        let i = self.index(x, y);
        let old = Feature::from_u8(self.features[i]);
        if old != f {
            match old {
                Feature::Bed => self.bed_count -= 1,
                Feature::Campfire => self.campfire_count -= 1,
                Feature::CraftingSpot => self.crafting_spot_count -= 1,
                Feature::Grave => {
                    self.grave_count -= 1;
                    if let Ok(k) = self.grave_tiles.binary_search(&(x, y)) {
                        self.grave_tiles.remove(k);
                    }
                }
                Feature::ResearchBench => self.research_bench_count -= 1,
                Feature::SpikeTrap => self.trap_count -= 1,
                Feature::SpikeTrapSprung => self.sprung_trap_count -= 1,
                Feature::Forge => self.forge_count -= 1,
                _ => {}
            }
            match f {
                Feature::Bed => self.bed_count += 1,
                Feature::Campfire => self.campfire_count += 1,
                Feature::CraftingSpot => self.crafting_spot_count += 1,
                Feature::Grave => {
                    self.grave_count += 1;
                    if let Err(k) = self.grave_tiles.binary_search(&(x, y)) {
                        self.grave_tiles.insert(k, (x, y));
                    }
                }
                Feature::ResearchBench => self.research_bench_count += 1,
                Feature::SpikeTrap => self.trap_count += 1,
                Feature::SpikeTrapSprung => self.sprung_trap_count += 1,
                Feature::Forge => self.forge_count += 1,
                _ => {}
            }
            if old.room_key() != f.room_key() {
                self.indoor_dirty = true;
            }
            // Même patron que `room_key`, sur un autre critère : seul ce qui
            // ouvre ou ferme le passage périme l'index de régions. Un mur
            // bâti, une porte percée, un rocher miné, un arbre abattu comptent ;
            // un buisson cueilli, un plant semé, un lit posé ne comptent pas.
            //
            // Le piège **armé** compte aussi, alors qu'il ne ferme rien pour
            // la carte : il ferme pour la colonie, qui ne marche jamais
            // dessus, et c'est la seconde couche de l'index (voir
            // `crate::regions`).
            let trap = |g: Feature| g == Feature::SpikeTrap;
            if old.passable() != f.passable() || trap(old) != trap(f) {
                self.regions.mark_dirty();
            }
            self.features[i] = f as u8;
            self.version += 1;
        }
    }

    pub fn set_zone(&mut self, x: u32, y: u32, z: Zone) {
        let i = self.index(x, y);
        let old = Zone::from_u8(self.zones[i]);
        if old != z {
            match old {
                Zone::Stockpile => {
                    self.stockpile_count -= 1;
                    if let Ok(k) = self.stockpile_tiles.binary_search(&(x, y)) {
                        self.stockpile_tiles.remove(k);
                    }
                }
                Zone::Growing => self.growing_count -= 1,
                Zone::None => {}
            }
            match z {
                Zone::Stockpile => {
                    self.stockpile_count += 1;
                    if let Err(k) = self.stockpile_tiles.binary_search(&(x, y)) {
                        self.stockpile_tiles.insert(k, (x, y));
                    }
                }
                Zone::Growing => self.growing_count += 1,
                Zone::None => {}
            }
            self.zones[i] = z as u8;
            self.overlay_version += 1;
        }
    }

    pub fn set_designation(&mut self, x: u32, y: u32, d: Designation) {
        let i = self.index(x, y);
        let old = Designation::from_u8(self.designations[i]);
        if old != d {
            if old != Designation::None {
                self.designation_count -= 1;
            }
            if d != Designation::None {
                self.designation_count += 1;
            }
            self.designations[i] = d as u8;
            self.overlay_version += 1;
        }
    }

    /// Coût de traversée combiné sol + élément. `None` = infranchissable.
    pub fn move_cost(&self, x: u32, y: u32) -> Option<u32> {
        let f = self.feature(x, y);
        if !f.passable() {
            return None;
        }
        self.get(x, y).move_cost().map(|c| c * f.cost_mult() / 100)
    }

    pub fn passable(&self, x: u32, y: u32) -> bool {
        self.move_cost(x, y).is_some()
    }

    /// Même chose, mais pour un marcheur donné : un colon connaît les pièges à
    /// pointes de la colonie et ne pose jamais le pied sur un piège **armé**
    /// (voir `path::Walker`). Un pillard, une bête ou un marchand ne savent
    /// rien : pour eux, le coût est celui de la case nue.
    ///
    /// Le feu, lui, se voit : **tout le monde** l'évite (voir
    /// `path::Walker::avoids_fire`), et il coûte cher sans être un mur — un
    /// colon cerné par les flammes traverse plutôt que de rester planté.
    pub fn move_cost_for(&self, x: u32, y: u32, walker: crate::path::Walker) -> Option<u32> {
        if (walker.blocks_fire && self.fire_at(x, y) != 0)
            || (walker.avoids_traps && self.feature(x, y) == Feature::SpikeTrap)
            || (walker.avoids_doors && self.feature(x, y).is_door())
            || (walker.confined_room != 0 && self.room(x, y) != walker.confined_room)
        {
            return None;
        }
        let cost = self.move_cost(x, y)?;
        if walker.avoids_fire && self.fire[self.index(x, y)] != 0 {
            return Some(cost.saturating_mul(crate::fire::FIRE_PATH_COST_MULT));
        }
        Some(cost)
    }

    pub fn passable_for(&self, x: u32, y: u32, walker: crate::path::Walker) -> bool {
        self.move_cost_for(x, y, walker).is_some()
    }

    pub fn tiles(&self) -> &[u8] {
        &self.tiles
    }

    pub fn features(&self) -> &[u8] {
        &self.features
    }

    pub fn zones(&self) -> &[u8] {
        &self.zones
    }

    pub fn designations(&self) -> &[u8] {
        &self.designations
    }

    pub fn version(&self) -> u32 {
        self.version
    }

    pub fn overlay_version(&self) -> u32 {
        self.overlay_version
    }

    pub fn designation_count(&self) -> u32 {
        self.designation_count
    }

    pub fn stockpile_count(&self) -> u32 {
        self.stockpile_count
    }

    /// Les cases d'entrepôt, triées par `(x, y)`. C'est le domaine de toute
    /// recherche de rangement : jamais la carte entière.
    pub fn stockpile_tiles(&self) -> &[(u32, u32)] {
        &self.stockpile_tiles
    }

    pub fn growing_count(&self) -> u32 {
        self.growing_count
    }

    pub fn bed_count(&self) -> u32 {
        self.bed_count
    }

    pub fn campfire_count(&self) -> u32 {
        self.campfire_count
    }

    pub fn crafting_spot_count(&self) -> u32 {
        self.crafting_spot_count
    }

    /// Établis de recherche posés sur la carte (voir `research`).
    pub fn research_bench_count(&self) -> u32 {
        self.research_bench_count
    }

    /// Forges posées sur la carte (voir `craft`).
    pub fn forge_count(&self) -> u32 {
        self.forge_count
    }

    /// Postes où la recette `station` peut se travailler : le poste de
    /// fabrication ou la forge. Court-circuit de `Sim::try_start_craft`, qui
    /// n'a ainsi qu'un compteur à lire quel que soit l'atelier.
    pub fn station_count(&self, station: Feature) -> u32 {
        match station {
            Feature::Forge => self.forge_count,
            _ => self.crafting_spot_count,
        }
    }

    /// Tombes vides, prêtes à recevoir un cadavre (voir `pawn::Job::Bury`).
    pub fn grave_count(&self) -> u32 {
        self.grave_count
    }

    /// Les tombes vides, triées par `(x, y)`. C'est le domaine de toute
    /// recherche de sépulture : jamais la carte entière.
    pub fn grave_tiles(&self) -> &[(u32, u32)] {
        &self.grave_tiles
    }

    /// Pièges à pointes armés (`Feature::SpikeTrap`).
    pub fn trap_count(&self) -> u32 {
        self.trap_count
    }

    /// Pièges déclenchés en attente de réarmement (`Feature::SpikeTrapSprung`).
    pub fn sprung_trap_count(&self) -> u32 {
        self.sprung_trap_count
    }

    /// Couche « feu », une valeur par case : 0 éteint, sinon l'intensité
    /// (1 à `fire::FIRE_MAX`). Vue plate, comme `zones`.
    pub fn fire(&self) -> &[u8] {
        &self.fire
    }

    /// Intensité du feu sur une case, 0 si elle ne brûle pas.
    pub fn fire_at(&self, x: u32, y: u32) -> u8 {
        self.fire[self.index(x, y)]
    }

    /// Cases en feu. Court-circuit de tout ce qui touche au feu.
    pub fn fire_count(&self) -> u32 {
        self.fire_count
    }

    /// Change à chaque changement d'intensité : le client rebâtit son rendu.
    pub fn fire_version(&self) -> u32 {
        self.fire_version
    }

    /// Pose (ou retire, avec 0) le feu sur une case. La liste des foyers vit
    /// dans `Sim::burning` : c'est elle qui décide, celle-ci ne fait
    /// qu'enregistrer. Une intensité au-delà de `fire::FIRE_MAX` est bornée.
    pub fn set_fire(&mut self, x: u32, y: u32, level: u8) {
        let level = level.min(crate::fire::FIRE_MAX);
        let i = self.index(x, y);
        let old = self.fire[i];
        if old == level {
            return;
        }
        if old == 0 {
            self.fire_count += 1;
        } else if level == 0 {
            self.fire_count -= 1;
        }
        self.fire[i] = level;
        self.fire_version += 1;
    }

    /// Couche « intérieur », une valeur par case : 0 dehors, sinon le numéro
    /// de la pièce. Vue plate, comme `zones`.
    pub fn indoor(&self) -> &[u8] {
        &self.indoor
    }

    /// Numéro de la pièce d'une case, 0 si elle est dehors.
    pub fn room(&self, x: u32, y: u32) -> u8 {
        self.indoor[self.index(x, y)]
    }

    pub fn is_indoor(&self, x: u32, y: u32) -> bool {
        self.room(x, y) != 0
    }

    pub fn indoor_count(&self) -> u32 {
        self.indoor_count
    }

    /// Change à chaque recalcul effectif de la couche « intérieur ».
    pub fn indoor_version(&self) -> u32 {
        self.indoor_version
    }

    /// Feux de camp de la pièce `room` (0 pour le dehors, qui n'en a jamais).
    pub fn room_campfires(&self, room: u8) -> u32 {
        self.room_campfires
            .get(room as usize)
            .copied()
            .unwrap_or_default()
    }

    /// La couche « intérieur » attend un recalcul.
    pub fn indoor_dirty(&self) -> bool {
        self.indoor_dirty
    }

    /// Une case ouverte au sens des pièces : ni mur, ni porte, ni roche. Le
    /// sol ne compte pas — un arbre, un feu de camp ou un étang n'arrêtent pas
    /// le remplissage, faute de quoi une île serait « à l'intérieur ».
    fn room_open(&self, i: usize) -> bool {
        !Feature::from_u8(self.features[i]).blocks_room()
    }

    /// Recalcule la couche « intérieur » si elle est périmée, sinon ne fait
    /// rien. Un remplissage par pile explicite (jamais de récursion) : chaque
    /// composante connexe de cases ouvertes est une pièce si elle ne touche
    /// pas le bord de la carte (le bord compte comme ouvert : une zone qui
    /// l'atteint est dehors) et si elle tient en `ROOM_MAX_TILES` cases.
    ///
    /// Coût : O(cases), payé au plus une fois par tick et seulement après un
    /// changement qui compte (mur, porte, roche, feu) — couper un arbre,
    /// cueillir un buisson, semer un plant ou poser un sol ne salit rien.
    pub fn refresh_indoor(&mut self) {
        if !self.indoor_dirty {
            return;
        }
        self.indoor_dirty = false;
        self.indoor_version += 1;
        self.indoor_count = 0;
        let n = (self.width * self.height) as usize;
        self.indoor.clear();
        self.indoor.resize(n, 0);
        let mut visited = vec![false; n];
        let mut stack: Vec<u32> = Vec::new();
        let mut members: Vec<u32> = Vec::new();
        let mut next_room: u32 = 1;
        for start in 0..n {
            if visited[start] || !self.room_open(start) {
                continue;
            }
            members.clear();
            stack.clear();
            stack.push(start as u32);
            visited[start] = true;
            let mut open = false;
            while let Some(t) = stack.pop() {
                members.push(t);
                let (x, y) = (t % self.width, t / self.width);
                if x == 0 || y == 0 || x + 1 == self.width || y + 1 == self.height {
                    open = true;
                }
                for (dx, dy) in [(0i32, -1i32), (0, 1), (-1, 0), (1, 0)] {
                    let (nx, ny) = (x as i32 + dx, y as i32 + dy);
                    if !self.in_bounds(nx, ny) {
                        continue;
                    }
                    let j = (ny as u32 * self.width + nx as u32) as usize;
                    if visited[j] || !self.room_open(j) {
                        continue;
                    }
                    visited[j] = true;
                    stack.push(j as u32);
                }
            }
            if open || members.len() > ROOM_MAX_TILES {
                continue;
            }
            let id = if next_room < u32::from(ROOM_ID_MAX) {
                let id = next_room as u8;
                next_room += 1;
                id
            } else {
                ROOM_ID_MAX
            };
            for &t in &members {
                self.indoor[t as usize] = id;
            }
            self.indoor_count += members.len() as u32;
        }
        self.refresh_room_campfires(next_room);
    }

    /// Compte les feux de camp de chaque pièce. Un feu ne délimite rien : sa
    /// case porte donc elle-même le numéro de sa pièce.
    fn refresh_room_campfires(&mut self, next_room: u32) {
        let rooms = next_room.min(u32::from(ROOM_ID_MAX)) as usize + 1;
        self.room_campfires.clear();
        self.room_campfires.resize(rooms, 0);
        if self.campfire_count == 0 || self.indoor_count == 0 {
            return;
        }
        for i in 0..self.indoor.len() {
            let room = self.indoor[i];
            if room != 0 && self.features[i] == Feature::Campfire as u8 {
                self.room_campfires[room as usize] += 1;
            }
        }
    }

    // ------------------------------------------------------------------
    // Index de régions (voir `crate::regions`)
    // ------------------------------------------------------------------

    /// Recalcule l'index de régions s'il est périmé, sinon ne fait rien.
    ///
    /// Appelé au début de `Sim::update`, juste après `refresh_indoor` et pour
    /// la même raison : la carte y est celle que le tick précédent a laissée,
    /// et tout ce qui suit l'interroge. Une carte qui change **pendant** un
    /// tick — un rocher miné, un mur bâti, un arbre consumé — périme l'index
    /// pour le reste de ce tick : les questions suivantes rendent « je ne sais
    /// pas » et l'A\* tranche, comme avant l'index. C'est ce qui garantit
    /// qu'aucune décision ne change.
    pub fn refresh_regions(&mut self) {
        self.regions.refresh(
            self.width,
            self.height,
            &self.tiles,
            &self.features,
            self.trap_count,
        );
    }

    /// Numéro de la région d'une case pour un marcheur qui ne sait rien
    /// (pillard, bête, marchand) : `None` si elle est infranchissable, ou si
    /// l'index est périmé (voir `Regions::id`).
    pub fn region_of(&self, x: u32, y: u32) -> Option<u16> {
        self.regions.id(self.index(x, y), false)
    }

    /// Même chose pour un marcheur donné : un membre de la colonie ne traverse
    /// jamais un piège armé, il a donc son propre découpage (voir
    /// `crate::regions`).
    pub fn region_of_for(&self, x: u32, y: u32, walker: crate::path::Walker) -> Option<u16> {
        self.regions.id(self.index(x, y), walker.avoids_traps)
    }

    /// Les deux cases communiquent-elles, pour qui ne sait rien de la carte ?
    /// `None` si l'une d'elles est infranchissable ou si l'index est périmé —
    /// dans ce cas on ne sait rien et il faut chercher un chemin pour de bon.
    pub fn same_region(&self, a: (u32, u32), b: (u32, u32)) -> Option<bool> {
        self.same_region_for(a, b, crate::path::Walker::ANYONE)
    }

    /// Même chose pour un marcheur donné.
    ///
    /// **`Some(false)` est une preuve d'échec**, et c'est le seul usage : ce
    /// marcheur-là ne peut pas passer d'une composante à l'autre. `Some(true)`
    /// ne promet rien — le feu renchérit la route sans la fermer, l'A\* dira
    /// le reste.
    pub fn same_region_for(
        &self,
        a: (u32, u32),
        b: (u32, u32),
        walker: crate::path::Walker,
    ) -> Option<bool> {
        // La couche des pièces exclut déjà les portes : deux pièces
        // distinctes (ou dedans/dehors) ne communiquent pas quand elles
        // sont fermées. C'est une preuve gratuite avant l'A*, sans nouvelle
        // couche ni balayage. Une case de départ interdite peut s'échapper ;
        // comme pour Regions, elle n'autorise donc pas ce raccourci.
        if walker.avoids_doors
            && !self.indoor_dirty
            && self.passable_for(a.0, a.1, walker)
            && self.room(a.0, a.1) != self.room(b.0, b.1)
        {
            return Some(false);
        }
        let ra = self.region_of_for(a.0, a.1, walker)?;
        let rb = self.region_of_for(b.0, b.1, walker)?;
        Some(ra == rb)
    }

    /// Version de l'index de régions : elle change à chaque recalcul effectif,
    /// jamais autrement (voir `Sim::region_rebuilds`).
    pub fn region_version(&self) -> u64 {
        self.regions.version()
    }

    /// Régions du dernier calcul, telles que les voit un marcheur ordinaire.
    /// 0 tant que l'index n'a jamais été bâti.
    pub fn region_count(&self) -> u32 {
        self.regions.counts().0
    }

    /// Régions du dernier calcul telles que les voit la colonie, pièges armés
    /// compris. Égale à `region_count` tant qu'aucun piège n'est armé.
    pub fn colonist_region_count(&self) -> u32 {
        self.regions.counts().1
    }

    /// L'index de régions attend un recalcul.
    pub fn regions_dirty(&self) -> bool {
        self.regions.dirty()
    }

    /// Sol cultivable.
    pub fn is_soil(&self, x: u32, y: u32) -> bool {
        matches!(self.get(x, y), Terrain::Grass | Terrain::Dirt)
    }

    /// Rectangle normalisé et borné à la carte, `None` s'il est entièrement dehors.
    pub fn clamp_rect(&self, x0: i32, y0: i32, x1: i32, y1: i32) -> Option<Rect> {
        let (x0, x1) = (x0.min(x1), x0.max(x1));
        let (y0, y1) = (y0.min(y1), y0.max(y1));
        if x1 < 0 || y1 < 0 || x0 >= self.width as i32 || y0 >= self.height as i32 {
            return None;
        }
        Some(Rect {
            x0: x0.max(0) as u32,
            y0: y0.max(0) as u32,
            x1: x1.min(self.width as i32 - 1) as u32,
            y1: y1.min(self.height as i32 - 1) as u32,
        })
    }

    // ------------------------------------------------------------------
    // Ressources garanties (voir `MIN_TREES`, `MIN_ROCKS`, `MIN_WATER`)
    // ------------------------------------------------------------------

    /// Complète la carte pour qu'une colonie y soit jouable, quelle que soit la
    /// table du biome et quelle que soit la graine : au moins `MIN_TREES`
    /// arbres et `MIN_ROCKS` rochers **ordinaires atteignables depuis le
    /// centre**, `MIN_WATER` cases d'eau sur la carte, et `MIN_SOIL` cases de
    /// sol libre atteignables — le potager.
    ///
    /// **Ce qu'il ajoute n'enferme jamais personne** : chaque obstacle est posé
    /// sur une case dont `Map::cuts_a_passage` démontre qu'elle n'est pas un
    /// passage, donc l'atteignable final est exactement l'atteignable de départ
    /// moins les cases posées. La mare et le potager, eux, ne touchent pas à la
    /// franchissabilité. Voir `tests/playability.rs`.
    ///
    /// Entièrement déterministe et sans hasard : un remplissage depuis le
    /// centre, puis des spirales d'ordre fixe. La génération n'a pas de `Rng`
    /// et n'en prend pas ici.
    ///
    /// **Sur une carte tempérée, ce complément ne fait presque rien** : le
    /// bruit y donne des centaines d'arbres, des dizaines de rochers et
    /// plusieurs centaines de cases d'eau dès 16×16. Il n'entre en jeu que sur
    /// les biomes extrêmes (le désert n'a pas un arbre naturel, la calotte pas
    /// un seul) et sur les cartes minuscules, où la garantie est de toute façon
    /// bornée par la place disponible.
    ///
    /// Le potager, lui, ne touche **jamais** une carte tempérée : il ne se
    /// déclenche pas sur le compte du sol trouvé mais sur la **table** du biome
    /// (`BiomeTable::has_no_soil`), donc seulement là où la composition
    /// interdit par règle toute case cultivable. Une carte tempérée que le
    /// bruit aurait laissée sans un carré de terre est un autre problème, et
    /// celui-là reste ouvert (mesuré : une carte sur quarante en 24×24). Voir
    /// `tests/balance_biomes.rs::the_soil_floor_never_greens_a_temperate_map`.
    fn ensure_resources(&mut self, t: BiomeTable) {
        let (cx, cy) = (self.width / 2, self.height / 2);
        let Some(center) = self.nearest_passable(cx, cy) else {
            return;
        };
        // `seen` est calculé une fois et reste exact jusqu'au bout : chaque
        // pose ne retire de l'atteignable que sa propre case
        // (`Map::cuts_a_passage`), et une case posée porte un élément, donc les
        // spirales qui suivent l'écartent déjà. Ce qui reste marqué est encore
        // atteignable.
        let seen = self.reachable_from(center);
        let open = self.open_land(&seen);
        if open < MIN_OPEN {
            return;
        }
        let want_trees = MIN_TREES.min(open / OPEN_PER_TREE);
        let want_rocks = MIN_ROCKS.min(open / OPEN_PER_ROCK);
        let (trees, rocks) = self.reachable_resources(&seen);
        if trees < want_trees {
            self.force_blockers(center, &seen, Feature::Tree, want_trees - trees);
        }
        if rocks < want_rocks {
            self.force_blockers(center, &seen, Feature::Rock, want_rocks - rocks);
        }
        let water = self.water_count();
        if water < MIN_WATER {
            self.force_water(center, &seen, MIN_WATER - water);
        }
        // En dernier, et **seulement là où la table du biome n'autorise aucune
        // case cultivable** (`BiomeTable::has_no_soil`) : le potager de
        // l'oasis. Le compte porte sur le sol **libre**, et le bosquet vient
        // d'en occuper une partie (un arbre forcé sur du sable laisse de
        // l'herbe sous lui, mais on n'y sème pas avant de l'avoir coupé).
        if t.has_no_soil() {
            let want_soil = MIN_SOIL.min(open / OPEN_PER_SOIL);
            let soil = self.free_soil_count(&seen);
            if soil < want_soil {
                self.force_soil(center, &seen, want_soil - soil);
            }
        }
    }

    /// Cases de sol semables tout de suite et atteignables : du sol
    /// (`Map::is_soil`), sans élément dessus. C'est la mesure de ce qu'une
    /// colonie peut mettre en culture le premier jour, donc le déclencheur du
    /// potager garanti (`MIN_SOIL`).
    fn free_soil_count(&self, seen: &[bool]) -> u32 {
        (0..seen.len())
            .filter(|&i| {
                seen[i]
                    && Feature::from_u8(self.features[i]) == Feature::None
                    && matches!(
                        Terrain::from_u8(self.tiles[i]),
                        Terrain::Grass | Terrain::Dirt
                    )
            })
            .count() as u32
    }

    /// Fait verdir `count` cases de **sable** autour du centre : la source de
    /// l'oasis.
    ///
    /// Seul le sable verdit. Ce n'est pas une commodité, c'est ce qui borne la
    /// règle à ce qu'elle prétend corriger : une oasis est une source dans le
    /// sable, et rien ne doit pouvoir dégeler une calotte ni changer le gravier
    /// d'un piémont de montagne en champ. Une carte sans sable près du centre
    /// ne reçoit donc rien — la carte ne mentira pas plus qu'elle ne promet.
    ///
    /// Le sol change, jamais la franchissabilité : contrairement au bosquet
    /// (`Map::force_blockers`), rien ici ne peut enfermer une colonie, et
    /// l'ordre de la spirale suffit à rendre le résultat déterministe.
    fn force_soil(&mut self, center: (u32, u32), seen: &[bool], count: u32) {
        let mut left = count;
        for (x, y) in spiral(self.width, self.height, center.0, center.1) {
            if left == 0 {
                break;
            }
            if self.get(x, y) != Terrain::Sand
                || self.feature(x, y) != Feature::None
                || !seen[self.index(x, y)]
            {
                continue;
            }
            self.set_terrain(x, y, Terrain::Grass);
            left -= 1;
        }
    }

    /// Cases franchissables atteignables depuis `from`, une valeur par case.
    /// Mêmes règles que l'A\* (`path::find_path`) : huit directions, jamais de
    /// coupe de coin. Un remplissage par pile explicite, jamais de récursion.
    fn reachable_from(&self, from: (u32, u32)) -> Vec<bool> {
        let n = (self.width * self.height) as usize;
        let mut seen = vec![false; n];
        if !self.passable(from.0, from.1) {
            return seen;
        }
        seen[self.index(from.0, from.1)] = true;
        let mut stack = vec![from];
        while let Some((x, y)) = stack.pop() {
            for (dx, dy) in NEIGHBORS {
                let (nx, ny) = (x as i32 + dx, y as i32 + dy);
                if !self.in_bounds(nx, ny) {
                    continue;
                }
                let (nx, ny) = (nx as u32, ny as u32);
                let j = self.index(nx, ny);
                if seen[j] || !self.passable(nx, ny) {
                    continue;
                }
                if dx != 0 && dy != 0 && (!self.passable(x, ny) || !self.passable(nx, y)) {
                    continue;
                }
                seen[j] = true;
                stack.push((nx, ny));
            }
        }
        seen
    }

    /// Cases de **terre** atteignables : les cases marquées, l'eau retirée.
    /// C'est la mesure de ce qu'une colonie peut planter et miner, donc la
    /// borne de tout ce que `ensure_resources` promet.
    fn open_land(&self, seen: &[bool]) -> u32 {
        (0..seen.len())
            .filter(|&i| seen[i] && !Terrain::from_u8(self.tiles[i]).is_water())
            .count() as u32
    }

    /// Arbres et rochers **ordinaires** bordés par au moins une case
    /// atteignable : c'est là qu'un colon se poste pour couper ou miner.
    ///
    /// Les veines (`Feature::OreRock`) ne comptent pas, et c'est tout l'objet
    /// du plancher : `jobs::yield_of` ne leur fait rendre que du minerai. Une
    /// carte de montagne peut donc avoir quatre rochers autour de la colonie et
    /// pas un gramme de pierre — ni forge (20 pierre) ni tombe (5). Ce que
    /// `MIN_ROCKS` promet est de la pierre ; les veines gardent leur propre
    /// part (`BiomeTable::ore_share`), qui ne se substitue pas à elle.
    fn reachable_resources(&self, seen: &[bool]) -> (u32, u32) {
        let mut trees = 0;
        let mut rocks = 0;
        for i in 0..self.features.len() {
            let f = Feature::from_u8(self.features[i]);
            if f != Feature::Tree && f != Feature::Rock {
                continue;
            }
            let (x, y) = (i as u32 % self.width, i as u32 / self.width);
            if self.touches(seen, x, y) {
                if f == Feature::Tree {
                    trees += 1;
                } else {
                    rocks += 1;
                }
            }
        }
        (trees, rocks)
    }

    /// La case touche-t-elle (huit voisins) une case marquée ?
    fn touches(&self, seen: &[bool], x: u32, y: u32) -> bool {
        NEIGHBORS.iter().any(|&(dx, dy)| {
            let (nx, ny) = (x as i32 + dx, y as i32 + dy);
            self.in_bounds(nx, ny) && seen[self.index(nx as u32, ny as u32)]
        })
    }

    /// Cases d'eau de la carte, profonde ou basse.
    fn water_count(&self) -> u32 {
        self.tiles
            .iter()
            .filter(|&&t| Terrain::from_u8(t).is_water())
            .count() as u32
    }

    /// Pose `count` arbres (ou rochers) autour d'un point ancré à
    /// `FORCED_ANCHOR` du centre — les arbres d'un côté, les rochers de
    /// l'autre, pour ne pas mêler le bosquet à l'affleurement.
    ///
    /// **Jamais côte à côte** : deux éléments forcés gardent au moins une case
    /// d'écart, pour que le bosquet reste aéré — un bosquet compact aurait un
    /// cœur inaccessible.
    ///
    /// **Et jamais dans un passage** : `Map::cuts_a_passage` refuse toute case
    /// dont le blocage pourrait séparer la carte. C'était le défaut : deux
    /// voisins libres ne disent rien, un couloir d'une case de large en a
    /// deux — et avec `Sim::new_in_biome(77, 48, 48, Biome::BorealForest)`
    /// l'affleurement forcé faisait tomber la terre atteignable depuis le
    /// centre de 1 547 cases à 10. Les colons étaient murés dans leur
    /// clairière. Voir `tests/playability.rs`.
    fn force_blockers(&mut self, center: (u32, u32), seen: &[bool], f: Feature, count: u32) {
        let toward: i32 = if f == Feature::Tree { 1 } else { -1 };
        let ax = (center.0 as i32 + toward * FORCED_ANCHOR).clamp(0, self.width as i32 - 1) as u32;
        let mut placed: Vec<(u32, u32)> = Vec::new();
        let mut left = count;
        for (x, y) in spiral(self.width, self.height, ax, center.1) {
            if left == 0 {
                break;
            }
            if chebyshev((x, y), center) <= CENTER_KEEPOUT
                || self.feature(x, y) != Feature::None
                || self.get(x, y).is_water()
                || !seen[self.index(x, y)]
                || placed.iter().any(|&p| chebyshev(p, (x, y)) < 2)
                || self.cuts_a_passage(x, y)
            {
                continue;
            }
            if f == Feature::Tree {
                // Un arbre planté sur du sable, c'est l'oasis : le sol devient
                // herbe, donc cultivable. Ailleurs le sol ne change pas — un
                // conifère de toundra reste sur la neige.
                if self.get(x, y) == Terrain::Sand {
                    self.set_terrain(x, y, Terrain::Grass);
                }
            } else {
                // Un rocher affleure : il découvre le gravier sous le sol.
                self.set_terrain(x, y, Terrain::Gravel);
            }
            self.set_feature(x, y, f);
            placed.push((x, y));
            left -= 1;
        }
    }

    /// Boucher cette case risquerait-il de séparer la carte ?
    ///
    /// **Test local, et démontré suffisant** — c'est pour cela qu'il vaut mieux
    /// qu'un remplissage complet par obstacle posé. On regarde le tour de la
    /// case (`RING`, deux voisines consécutives sont orthogonales) : si les
    /// voisines franchissables y forment **un seul arc**, tout chemin qui
    /// passait par la case se recoud le long de cet arc, et boucher la case ne
    /// retire qu'elle.
    ///
    /// La preuve tient en deux points. D'abord, rendre `(x, y)` infranchissable
    /// ne supprime que des liens dont les **deux** bouts sont dans son
    /// voisinage : ceux qui la touchent, et les diagonales entre deux voisines
    /// orthogonales perpendiculaires (nord↔est, par exemple), dont elle est
    /// l'une des deux cases de coin que `path::find_path` exige. Un pas entre
    /// une voisine et le dehors ne peut pas l'avoir pour coin : il faudrait
    /// qu'elle touche les deux bouts. Ensuite, un chemin qui empruntait un de
    /// ces liens entre et ressort du voisinage par des voisines
    /// franchissables ; un seul arc les relie donc toutes par des pas
    /// **orthogonaux** entre voisines consécutives, qui n'exigent aucun coin et
    /// survivent au blocage.
    ///
    /// Le test se trompe donc toujours du côté sûr : il peut refuser une case
    /// inoffensive (deux arcs qui communiquent en réalité par un grand détour),
    /// jamais accepter une case qui coupe. Zéro voisine franchissable rend
    /// `false` : la case est déjà isolée, personne ne la traverse.
    fn cuts_a_passage(&self, x: u32, y: u32) -> bool {
        let mut open = [false; 8];
        for (i, &(dx, dy)) in RING.iter().enumerate() {
            let (nx, ny) = (x as i32 + dx, y as i32 + dy);
            // Le dehors de la carte est infranchissable : rien n'en sort.
            open[i] = self.in_bounds(nx, ny) && self.passable(nx as u32, ny as u32);
        }
        let arcs = (0..8).filter(|&i| open[i] && !open[(i + 7) % 8]).count();
        arcs > 1
    }

    /// Creuse une mare d'eau basse (franchissable, donc elle ne coupe rien)
    /// près du centre : le point d'eau de l'oasis.
    fn force_water(&mut self, center: (u32, u32), seen: &[bool], count: u32) {
        let ay = (center.1 as i32 + FORCED_ANCHOR).clamp(0, self.height as i32 - 1) as u32;
        let mut left = count;
        for (x, y) in spiral(self.width, self.height, center.0, ay) {
            if left == 0 {
                break;
            }
            if chebyshev((x, y), center) <= CENTER_KEEPOUT
                || self.feature(x, y) != Feature::None
                || self.get(x, y).is_water()
                || !seen[self.index(x, y)]
            {
                continue;
            }
            self.set_terrain(x, y, Terrain::ShallowWater);
            left -= 1;
        }
    }

    /// Case franchissable la plus proche de `(cx, cy)`, par anneaux croissants.
    /// L'ordre de parcours est fixe, donc le résultat est déterministe.
    pub fn nearest_passable(&self, cx: u32, cy: u32) -> Option<(u32, u32)> {
        let max_r = self.width.max(self.height) as i32;
        for r in 0..max_r {
            for dy in -r..=r {
                for dx in -r..=r {
                    if dx.abs() != r && dy.abs() != r {
                        continue;
                    }
                    let x = cx as i32 + dx;
                    let y = cy as i32 + dy;
                    if self.in_bounds(x, y) && self.passable(x as u32, y as u32) {
                        return Some((x as u32, y as u32));
                    }
                }
            }
        }
        None
    }
}

/// Les huit voisins d'une case, dans l'ordre fixe utilisé par tout ce qui
/// balaie un voisinage dans ce module.
const NEIGHBORS: [(i32, i32); 8] = [
    (1, 0),
    (-1, 0),
    (0, 1),
    (0, -1),
    (1, 1),
    (1, -1),
    (-1, 1),
    (-1, -1),
];

/// Les huit voisines d'une case **dans l'ordre du tour** : deux voisines
/// consécutives (la dernière et la première comprises) sont orthogonales l'une
/// à l'autre. C'est cette propriété qui rend `Map::cuts_a_passage` valide, et
/// c'est pourquoi cet ordre ne se confond pas avec `NEIGHBORS` : celui-là est
/// l'ordre de l'A\*, il saute d'un côté à l'autre.
const RING: [(i32, i32); 8] = [
    (0, -1),
    (1, -1),
    (1, 0),
    (1, 1),
    (0, 1),
    (-1, 1),
    (-1, 0),
    (-1, -1),
];

/// Cases d'une carte `width × height` par anneaux croissants autour de
/// `(cx, cy)`, dans un ordre fixe : c'est celui de `Map::nearest_passable`, et
/// donc celui de tout ce que la génération ajoute (voir
/// `Map::ensure_resources`).
fn spiral(width: u32, height: u32, cx: u32, cy: u32) -> impl Iterator<Item = (u32, u32)> {
    let max_r = width.max(height) as i32;
    (0..max_r).flat_map(move |r| {
        (-r..=r).flat_map(move |dy| {
            (-r..=r).filter_map(move |dx| {
                if dx.abs() != r && dy.abs() != r {
                    return None;
                }
                let (x, y) = (cx as i32 + dx, cy as i32 + dy);
                if x < 0 || y < 0 || x as u32 >= width || y as u32 >= height {
                    return None;
                }
                Some((x as u32, y as u32))
            })
        })
    })
}

/// Le sol du biome, blanchi s'il est enneigé.
fn snow_or(snow: bool, plain: Terrain) -> Terrain {
    if snow { Terrain::Snow } else { plain }
}

/// Distance de Tchebychev entre deux cases.
pub fn chebyshev(a: (u32, u32), b: (u32, u32)) -> u32 {
    a.0.abs_diff(b.0).max(a.1.abs_diff(b.1))
}
