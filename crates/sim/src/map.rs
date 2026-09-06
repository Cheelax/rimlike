use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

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
        }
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

    /// Élément dont `Map` tient la **liste** des cases (`Map::feature_tiles`) :
    /// ceux qu'un colon cherche comme destination de travail ou de repos — lit,
    /// feu de camp, poste de fabrication, établi de recherche, forge, piège
    /// déclenché. Tout ce qu'une recherche voulait trouver en parcourant la
    /// carte, et qui ne s'y trouve qu'à quelques exemplaires.
    pub fn is_listed(self) -> bool {
        matches!(
            self,
            Feature::Bed
                | Feature::Campfire
                | Feature::CraftingSpot
                | Feature::ResearchBench
                | Feature::SpikeTrapSprung
                | Feature::Forge
        )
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
    /// **Listes** de cases par élément **recherché** (`Feature::is_listed` :
    /// lit, feu de camp, poste de fabrication, établi, forge, piège
    /// déclenché), indexées par la valeur `u8` de l'élément, chacune triée par
    /// `(x, y)` et tenue à jour par `set_feature`. Même patron que
    /// `stockpile_tiles` et `grave_tiles`, pour la même raison : les compteurs
    /// (`bed_count`, `campfire_count`…) disent s'il y a quelque chose à
    /// trouver, ces listes disent **où**, pour qu'aucune recherche de poste ne
    /// parcoure plus la carte — 4 096 lectures par appel sur 64×64, 16 384 sur
    /// 128×128, à chaque tick et pour chaque colon qui cherchait du travail
    /// (voir `tests/butcher_perf.rs`). Un élément se pose ou se retire à la
    /// commande du joueur ou à la fin d'un chantier, jamais par tick :
    /// l'insertion triée coûte un `memmove` sur une liste courte.
    ///
    /// **Forme canonique** : une liste vidée est **retirée** de l'index, pour
    /// qu'une carte qui a perdu son dernier lit soit égale — et se sérialise
    /// octet pour octet comme — une carte qui n'en a jamais eu. Sans cela deux
    /// sims au même état auraient deux hashes.
    ///
    /// **Sérialisées comme le reste** : elles décident de l'avenir (c'est là
    /// qu'un colon va dépecer, cuire, dormir), donc elles ne peuvent pas être
    /// un cache reconstruit à la relecture. Elles restent une fonction
    /// **canonique** de la couche `features` — même carte, mêmes listes.
    /// **Champ ajouté en fin de structure** : un vieux snapshot est refusé net
    /// plutôt que relu de travers.
    feature_tiles: BTreeMap<u8, Vec<(u32, u32)>>,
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

/// Un rocher sur `ORE_IN_ROCKS` est veiné (`Feature::OreRock`). Le tirage est
/// un bruit par case (`noise::scatter` sur un seed dérivé), donc déterministe
/// et sans rapport avec la dispersion des arbres et des buissons : même
/// graine, mêmes veines, sur toutes les cibles.
pub const ORE_IN_ROCKS: u32 = 8;
/// Seed dérivé pour le tirage des veines : il doit être **différent** de celui
/// des arbres, sinon les veines tomberaient toujours au même endroit du dé.
const ORE_SEED_SALT: u64 = 0x0FE5_1CA1_0FE5_1CA1;

/// Au-delà, la zone est trop vaste pour être une pièce : c'est le dehors.
pub const ROOM_MAX_TILES: usize = 200;
/// Numéro de pièce maximal. Les pièces surnuméraires partagent ce numéro :
/// une carte n'en a jamais autant, et la couche reste un octet par case.
pub const ROOM_ID_MAX: u8 = 255;

impl Map {
    pub fn generate(seed: u64, width: u32, height: u32) -> Map {
        let moisture_seed = seed ^ 0x77AA_1234_5678_9ABC;
        let n = (width * height) as usize;
        let mut tiles = Vec::with_capacity(n);
        let mut features = Vec::with_capacity(n);
        for y in 0..height as i32 {
            for x in 0..width as i32 {
                let elevation = noise::fbm3(seed, x, y, 32);
                let moisture = noise::fbm3(moisture_seed, x, y, 32);
                let dice = noise::scatter(seed, x, y) % 100;
                let (t, f) = if elevation < 92 {
                    (Terrain::DeepWater, Feature::None)
                } else if elevation < 104 {
                    (Terrain::ShallowWater, Feature::None)
                } else if elevation < 114 {
                    (Terrain::Sand, Feature::None)
                } else if elevation < 184 {
                    if moisture > 150 {
                        let f = if dice < 18 {
                            Feature::Tree
                        } else if dice < 21 {
                            Feature::Bush
                        } else {
                            Feature::None
                        };
                        (Terrain::Grass, f)
                    } else if moisture > 96 {
                        let f = if dice < 5 {
                            Feature::Tree
                        } else if dice < 7 {
                            Feature::Bush
                        } else {
                            Feature::None
                        };
                        (Terrain::Grass, f)
                    } else {
                        (
                            Terrain::Dirt,
                            if dice < 1 {
                                Feature::Tree
                            } else {
                                Feature::None
                            },
                        )
                    }
                } else if elevation < 204 {
                    (Terrain::Gravel, Feature::None)
                } else if noise::scatter(seed ^ ORE_SEED_SALT, x, y) % ORE_IN_ROCKS == 0 {
                    // Une veine : un rocher sur huit environ, tiré par un
                    // bruit à part pour ne pas suivre le dé des arbres.
                    (Terrain::Gravel, Feature::OreRock)
                } else {
                    (Terrain::Gravel, Feature::Rock)
                };
                tiles.push(t as u8);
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
        // Un seul passage pour toutes les listes, dans l'ordre `(y, x)` de la
        // couche ; le tri `(x, y)` que `binary_search` attend vient après.
        let mut feature_tiles: BTreeMap<u8, Vec<(u32, u32)>> = BTreeMap::new();
        for (i, &f) in features.iter().enumerate() {
            if Feature::from_u8(f).is_listed() {
                feature_tiles
                    .entry(f)
                    .or_default()
                    .push((i as u32 % width, i as u32 / width));
            }
        }
        for tiles in feature_tiles.values_mut() {
            tiles.sort_unstable();
        }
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
            feature_tiles,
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
            if old.is_listed() {
                self.unlist_tile(old, x, y);
            }
            if f.is_listed() {
                self.list_tile(f, x, y);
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
        if walker.avoids_traps && self.feature(x, y) == Feature::SpikeTrap {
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

    /// Les cases qui portent l'élément `f`, triées par `(x, y)` — vide si
    /// `Map` n'en tient pas la liste (`Feature::is_listed`). C'est le domaine
    /// de toute recherche de poste, de lit ou de piège à réarmer : jamais la
    /// carte entière.
    pub fn feature_tiles(&self, f: Feature) -> &[(u32, u32)] {
        self.feature_tiles
            .get(&(f as u8))
            .map_or(&[], Vec::as_slice)
    }

    fn list_tile(&mut self, f: Feature, x: u32, y: u32) {
        let tiles = self.feature_tiles.entry(f as u8).or_default();
        if let Err(k) = tiles.binary_search(&(x, y)) {
            tiles.insert(k, (x, y));
        }
    }

    /// Retire la case, et la liste elle-même dès qu'elle est vide : c'est ce
    /// qui garde l'index canonique (voir `feature_tiles`).
    fn unlist_tile(&mut self, f: Feature, x: u32, y: u32) {
        let Some(tiles) = self.feature_tiles.get_mut(&(f as u8)) else {
            return;
        };
        if let Ok(k) = tiles.binary_search(&(x, y)) {
            tiles.remove(k);
        }
        if tiles.is_empty() {
            self.feature_tiles.remove(&(f as u8));
        }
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

/// Distance de Tchebychev entre deux cases.
pub fn chebyshev(a: (u32, u32), b: (u32, u32)) -> u32 {
    a.0.abs_diff(b.0).max(a.1.abs_diff(b.1))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn flat(width: u32, height: u32) -> Map {
        let n = (width * height) as usize;
        Map::from_tiles(width, height, vec![Terrain::Dirt as u8; n])
    }

    #[test]
    fn les_listes_suivent_set_feature_et_restent_triees() {
        let mut m = flat(8, 8);
        assert!(m.feature_tiles(Feature::Bed).is_empty());
        // Posés dans le désordre : la liste est triée par `(x, y)`.
        m.set_feature(5, 1, Feature::Bed);
        m.set_feature(2, 6, Feature::Bed);
        m.set_feature(2, 3, Feature::Bed);
        assert_eq!(m.feature_tiles(Feature::Bed), &[(2, 3), (2, 6), (5, 1)]);
        assert_eq!(m.bed_count(), 3);
        // Remplacer un lit par un feu de camp le change de liste.
        m.set_feature(2, 6, Feature::Campfire);
        assert_eq!(m.feature_tiles(Feature::Bed), &[(2, 3), (5, 1)]);
        assert_eq!(m.feature_tiles(Feature::Campfire), &[(2, 6)]);
        // Un élément qui n'est pas listé n'a pas de liste, même présent.
        m.set_feature(0, 0, Feature::Tree);
        assert!(m.feature_tiles(Feature::Tree).is_empty());
    }

    #[test]
    fn from_layers_liste_les_elements_deja_poses() {
        let (w, h) = (6u32, 4u32);
        let mut features = vec![Feature::None as u8; (w * h) as usize];
        // Rangée 3 d'abord dans la couche, colonne 1 d'abord dans la liste.
        features[(3 * w + 4) as usize] = Feature::CraftingSpot as u8;
        features[(w + 1) as usize] = Feature::CraftingSpot as u8;
        features[(2 * w + 5) as usize] = Feature::Forge as u8;
        let m = Map::from_layers(w, h, vec![Terrain::Dirt as u8; (w * h) as usize], features);
        assert_eq!(m.feature_tiles(Feature::CraftingSpot), &[(1, 1), (4, 3)]);
        assert_eq!(m.feature_tiles(Feature::Forge), &[(5, 2)]);
        assert_eq!(m.crafting_spot_count(), 2);
    }

    #[test]
    fn une_carte_qui_a_perdu_ses_lits_egale_une_carte_qui_nen_a_jamais_eu() {
        // La forme canonique : la liste vidée disparaît, et la carte redevient
        // égale — donc de même snapshot — à une carte neuve de même contenu.
        let mut m = flat(8, 8);
        m.set_feature(3, 3, Feature::Bed);
        m.set_feature(3, 3, Feature::None);
        let mut fresh = flat(8, 8);
        // `set_feature` a incrémenté la version : on l'aligne pour ne comparer
        // que ce qui compte.
        fresh.version = m.version;
        assert_eq!(m, fresh);
        assert_eq!(
            postcard::to_allocvec(&m).unwrap(),
            postcard::to_allocvec(&fresh).unwrap()
        );
    }
}
