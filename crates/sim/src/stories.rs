//! Les feuillets du carnet. Les indices publiés sont stables (journal et sauvegardes).
mod bond;
mod memory;
mod merchant;
mod paving;
mod salvage;
mod shade;
mod supply;
use crate::{Biome, EventKind, ItemKind, Sim};
pub(crate) use bond::Bond;
pub(crate) use memory::History;
pub(crate) use merchant::Contract;
pub(crate) use paving::Deferred;
use paving::PAVING;
use salvage::CACHE;
use serde::{Deserialize, Serialize};
use shade::SHADE;
pub(crate) use shade::Shade;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Theme {
    Road,
    Food,
    Shelter,
    Company,
    Craft,
    Sequel,
}
use ItemKind::*;
use Theme::*;

struct Offer(&'static str, ItemKind, u32, Option<u8>);
struct Page(&'static str, &'static str, Theme, [Offer; 2]);

impl Offer {
    fn label(&self) -> String {
        let noun = match self.1 {
            Wood => "bois",
            Stone => "pierre",
            Berries => "baies",
            Vegetables => "légumes",
            Meal => "repas",
            Leather => "cuir",
            Ore => "minerai",
            Spear => "épieu",
            Tunic => "tunique",
            Bow => "arc",
            _ => unreachable!("ressource hors catalogue"),
        };
        format!("{} · +{} {noun}", self.0, self.2)
    }
}

macro_rules! page {
    ($title:literal,$line:literal,$theme:ident,$a:literal,$ka:ident,$na:literal,$b:literal,$kb:ident,$nb:literal $(,$left:literal,$right:literal)?)=>{
        Page($title,$line,$theme,[Offer($a,$ka,$na,page!(@next $($left)?)),Offer($b,$kb,$nb,page!(@next $($right)?))])
    };
    (@next)=>{None};
    (@next $n:literal)=>{Some($n)};
}

#[rustfmt::skip]
const BOOK:[Page;20]=[
    page!("Le nœud rouge","Deux pistes partent du foulard. Je reconnais le nœud de Milo.",Road,"Rejoindre les passeurs",Leather,2,"Suivre ses balises",Wood,4,1,2),
    page!("Les passeurs","Milo avait laissé notre nom au bac. Une place reste sur le radeau.",Sequel,"Faire venir le cuisinier",Meal,2,"Embarquer les madriers",Wood,9),
    page!("La dernière balise","Sous le dernier ruban de Milo, une caisse porte le dessin du camp.",Sequel,"Prendre le nécessaire de chasse",Spear,1,"Prélever les provisions",Vegetables,5),
    page!("Le verger enfoui","Je sens des pommes sous ces pierres. Quelqu’un cultivait ici.",Food,"Dégager le muret",Stone,6,"Relever le sentier de cueillette",Berries,4,4,5),
    page!("Un four dans le mur","La brèche laisse voir un four. Les voisins veulent le rallumer.",Sequel,"Partager la fournée",Meal,3,"Récupérer la charpente",Wood,8),
    page!("La greffe","Une femme nous attend au bout du sentier avec deux paniers.",Sequel,"Choisir les fruits",Berries,7,"Choisir les racines",Vegetables,6),
    page!("La cloche fendue","Un tintement sous la poussière. Des fondeurs cherchent cette cloche.",Craft,"Rendre la cloche",Leather,3,"Examiner la coulée",Ore,2,7,8),
    page!("L’atelier ambulant","Les fondeurs nous invitent à leur table pour nous remercier.",Sequel,"Rester dîner",Meal,2,"Apprendre à monter un épieu",Spear,1),
    page!("La veine bleue","Les scories nous ont menés à une veine qui affleure à peine.",Sequel,"Tamiser le filon",Ore,5,"Détailler les dalles",Stone,10),
    page!("Les ruches muettes","Les abeilles ont déserté ces coffres. Je vois encore des fruits au fond.",Food,"Vider les rayons",Berries,5,"Démonter les cadres",Wood,6),
    page!("Le théâtre d’ombres","La troupe nous propose de sauver un décor avant son départ.",Company,"Découdre la toile",Leather,4,"Garder les tréteaux",Wood,7),
    page!("Les trois bols","Trois bols retournés, c’est le signe des cuisines de route.",Food,"S’attabler",Meal,2,"Emporter le panier",Vegetables,4),
    page!("La tente sans mât","Le vent a couché la tente. La toile nous abriterait encore.",Shelter,"Tailler une tunique",Tunic,1,"Délier les peaux",Leather,5),
    page!("Les sentinelles de craie","Ces silhouettes blanches sont des cibles. Le tir a cessé.",Craft,"Retendre un arc",Bow,1,"Retailler les cibles",Stone,8),
    page!("La source scellée","Je vois de la buée dans les joints. On pourrait lever une dalle.",Shelter,"Récupérer la margelle",Stone,7,"Récolter le cresson",Vegetables,3),
    page!("Le repas des absents","On pourrait dresser une place pour chaque personne restée là-bas.",Company,"Cuisiner ensemble",Meal,2,"Sculpter des couverts",Wood,5),
    page!("Les bottes du géant","Ces semelles font deux fois ma main. C’était un échassier !",Company,"Découper le cuir",Leather,3,"Défaire les échasses",Wood,6),
    page!("La nasse à poussière","Un filet tendu entre deux rocs a retenu tout ce que le vent portait.",Shelter,"Trier les branches",Wood,8,"Détacher les lanières",Leather,2),
    page!("Le moulin à bras","Une meule tourne encore. Le dernier sac est à nous.",Food,"Finir la mouture",Meal,1,"Emporter les grains",Vegetables,5),
    page!("Les dents du peigne","Ce grand peigne servait à trier les pierres de la piste.",Craft,"Trier les éclats",Ore,3,"Redresser les dents",Spear,1),
];

// 20 est la dispute, 21 à 27 appartiennent au contrat de Basile.
const LOCAL: u8 = 28;
#[rustfmt::skip]
const CAMP: [Page;3] = [
 page!("Le coffre à double fond","En déplaçant un coffre de la réserve, j’ai entendu rouler des billes. Le fond est chevillé. On sauve le bois ou ce qui tinte dedans ?",Craft,"Chasser les chevilles",Wood,5,"Briser le fond pour trier les billes",Ore,2),
 page!("La rigole oubliée","Une rigole traverse notre parcelle. Un panier de carriers est coincé sous la dalle. On garde le panier ou les pierres ?",Food,"Récupérer les sangles du panier",Leather,2,"Démonter le canal",Stone,6),
 page!("La doublure du lit","Quelqu’un a cousu une carte dans la paillasse. Le dessin continue sur les lanières. Si je les découpe, la piste est perdue.",Shelter,"Suivre la carte jusqu’au fagot",Wood,6,"Découdre les lanières",Leather,3),
];

fn catalog(id: u8) -> Option<&'static Page> {
    BOOK.get(id as usize)
        .or_else(|| CAMP.get(id.checked_sub(LOCAL)? as usize))
}

// Une leçon par décision, sans réserver une deuxième ouverture du carnet.
fn lesson_key(page: u8, choice: u8) -> Option<u8> {
    let offer = catalog(page)?.3.get(choice as usize)?;
    if page >= LOCAL {
        Some(LOCAL + 2 * (page - LOCAL) + choice)
    } else {
        offer.3
    }
}

const FIRST: u64 = 13200;
const WINDOW: u64 = 4200;
const DELIVERY: u64 = 1200;
const REST: u64 = 3600;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Scene {
    page: u8,
    witness: String,
    site: (u32, u32),
    choice: Option<u8>,
}
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Stories {
    serial: u32,
    due: u64,
    scene: Option<Scene>,
    recent: Vec<u8>,
    sequel: Option<u8>,
    milo: bool,
}

// Les cinq pages récentes ont déjà un poids nul. Seules les sorties
// de cette fenêtre ont besoin de mémoire supplémentaire.
fn favor_new(weights: &mut [u32], past: u64) {
    for (i, weight) in weights.iter_mut().enumerate() {
        if past & (1 << i) == 0 {
            *weight *= 5;
        }
    }
}

const _: () = assert!(LOCAL as usize + CAMP.len() == CACHE as usize && CACHE < u32::BITS as u8);

impl Stories {
    pub(super) fn valid(&self) -> bool {
        self.valid_with_shade(false)
    }
    pub(super) fn valid_with_shade(&self, active: bool) -> bool {
        self.scene.as_ref().is_none_or(|s| {
            (((active && s.page == SHADE)
                || matches!(s.page, CACHE | PAVING)
                || catalog(s.page).is_some())
                && s.choice.is_none_or(|c| c < 2))
                || (merchant::valid(s.page) && s.choice.is_none())
        }) && self.recent.len() <= 5
            && self
                .sequel
                .is_none_or(|n| BOOK.get(n as usize).is_some_and(|p| p.2 == Sequel))
    }
}

impl Sim {
    /// La pièce récupérée fournit la moitié du matériau principal de la
    /// recette, et la pointe de l'épieu. Les cadeaux des suites restent entiers.
    pub fn story_cost(page: u8, choice: u8) -> Option<(ItemKind, u32)> {
        if !matches!((page, choice), (12, 0) | (13, 0) | (19, 1)) {
            return None;
        }
        let (output, _, _) = Self::story_offer(page, choice)?;
        let (material, n) = crate::craft::recipe_for(output)?.inputs[0];
        Some((material, n / 2))
    }

    fn story_terms(&self, page: u8, choice: u8) -> (String, String) {
        let Some((kind, n)) = Self::story_cost(page, choice) else {
            return ("Sans prélèvement".into(), String::new());
        };
        let name = if kind == Wood { "bois" } else { "cuir" };
        let stock = self.stored_totals()[kind as usize];
        if stock < n {
            (
                format!("Il faut {n} {name} · {stock} en stock"),
                "bloqué".into(),
            )
        } else {
            (
                format!("−{n} {name} maintenant · stock {stock} → {}", stock - n),
                String::new(),
            )
        }
    }

    pub(super) fn choose_story(&mut self, serial: u32, choice: u8) {
        if matches!(choice, 4 | 5) {
            self.resume_paving(serial, choice);
            return;
        }
        if choice > 1
            && !(choice == 3 && self.paving_open())
            && !(choice == 2
                && (self.cache_open() || self.paving_open() || self.tail.shade.active.is_some()))
        {
            return;
        }
        if self
            .tail
            .contract
            .as_ref()
            .is_some_and(|c| c.serial == serial)
        {
            if choice < 2 {
                self.answer_contract(choice);
            }
            return;
        }
        let Some(book) = self.tail.stories.as_ref() else {
            return;
        };
        if serial != book.serial || self.tick >= book.due {
            return;
        }
        let Some(scene) = book.scene.as_ref() else {
            self.answer_bond(choice);
            return;
        };
        if scene.choice.is_some() {
            return;
        }
        let page = scene.page;
        if page == SHADE {
            self.choose_shade(choice);
            return;
        }
        if page == PAVING {
            self.choose_paving(choice);
            return;
        }
        if page == CACHE {
            self.choose_cache(choice);
            return;
        }
        if merchant::valid(page) {
            self.answer_merchant(choice);
            return;
        }
        if let Some((kind, n)) = Self::story_cost(page, choice) {
            // Les ordres antérieurs du même bundle peuvent avoir vidé la réserve.
            if self.stored_totals()[kind as usize] < n {
                return;
            }
            let taken = self.take_from_stock(kind, n, scene.site);
            debug_assert_eq!(taken, n);
            let name = if kind == Wood { "bois" } else { "cuir" };
            self.tail
                .history
                .note(self.next_event_seq, format!("−{n} {name} du stock"));
        }
        let book = self.tail.stories.as_mut().unwrap();
        book.scene.as_mut().unwrap().choice = Some(choice);
        book.due = self.tick + DELIVERY;
        let arg = u32::from(page) + 256 * (1 + u32::from(choice));
        let next = lesson_key(page, choice);
        if let Some(next) = next {
            let line = self.learn_story(next);
            self.tail.history.note(self.next_event_seq, line);
        }
        self.push_event(EventKind::StoryChosen, arg);
    }

    pub(super) fn tick_stories(&mut self) {
        self.tick_deferred();
        self.tick_contract();
        self.tick_bond();
        if self.tail.shade.active.is_some() {
            self.tick_shade();
            return;
        }
        if self.paving_open() {
            self.tick_paving();
            return;
        }
        if self.cache_open() {
            self.tick_cache();
            return;
        }
        if self.tick < FIRST
            || self
                .tail
                .stories
                .as_ref()
                .is_some_and(|b| self.tick < b.due)
        {
            return;
        }
        let mut book = self.tail.stories.take().unwrap_or_default();
        if book.scene.as_ref().is_some_and(|s| merchant::valid(s.page)) {
            self.refuse_offer(&mut book, "Basile a passé son chemin, sans engagement");
        } else if let Some(scene) = book.scene.take() {
            let mut arg = u32::from(scene.page);
            if let Some(c) = scene.choice {
                let offer = &catalog(scene.page).unwrap().3[c as usize];
                let (x, y) = scene.site;
                if let Some((x, y)) = self.map.nearest_passable(x, y) {
                    self.spawn_item(offer.1, offer.2, x, y);
                    if scene.page == 0 {
                        let gain = self.milo_gain();
                        self.add_goodwill(2, gain);
                        arg += (gain as u32) << 16;
                    }
                    if scene.page >= LOCAL {
                        let line = self.tail.history.recall(lesson_key(scene.page, c).unwrap());
                        self.tail
                            .history
                            .note(self.next_event_seq, format!("{line} Dépôt en ({x}, {y})."));
                    }
                    book.sequel = offer.3;
                    arg += 256 * (1 + u32::from(c));
                }
            }
            self.push_event(EventKind::StorySettled, arg);
            self.rest_story(&mut book);
        } else {
            self.open_story(&mut book);
        }
        self.tail.stories = Some(book);
    }

    fn rest_story(&mut self, book: &mut Stories) {
        book.due = self.tick + REST + u64::from(self.rng.clone().below(2401));
        if book.sequel.is_none() {
            self.tail.history.forget_contact();
            // Le prologue et les suites gardent leur cadence de dialogue.
            // Ensuite, espacer les trouvailles avec la durée du jour.
            if self.tick >= 28800 {
                book.due += u64::from(self.day_scale() - 1) * u64::from(crate::TICKS_PER_DAY) / 2;
            }
        }
    }

    fn recent_crisis(&self) -> bool {
        self.events
            .iter()
            .rev()
            .take_while(|e| self.tick.saturating_sub(e.tick) < REST)
            .any(|e| {
                matches!(
                    e.kind,
                    EventKind::ColonistDied
                        | EventKind::RaidRepelled
                        | EventKind::FireOut
                        | EventKind::Illness
                        | EventKind::ColdSnap
                        | EventKind::Heatwave
                )
            })
    }

    // Un lieu déjà aménagé près du témoin. Rejeter le candidat le plus
    // proche s’il impose un grand détour, sans enchaîner des recherches.
    fn local_site(&self, page: u8, from: (u32, u32)) -> Option<(u32, u32)> {
        use crate::{
            Feature, Zone,
            path::{Walker, find_path_bounded},
        };
        let (x, y) = from;
        let site = (x.saturating_sub(10)..=(x + 10).min(self.map.width() - 1))
            .flat_map(|i| {
                (y.saturating_sub(10)..=(y + 10).min(self.map.height() - 1)).map(move |j| (i, j))
            })
            .filter(|&(i, j)| {
                self.map.passable(i, j)
                    && match page {
                        28 => self.map.zone(i, j) == Zone::Stockpile,
                        29 => self.map.zone(i, j) == Zone::Growing,
                        30 => self.map.feature(i, j) == Feature::Bed,
                        _ => false,
                    }
            })
            .min_by_key(|&tile| (crate::map::chebyshev(from, tile), tile))?;
        find_path_bounded(&self.map, from, site, Walker::COLONIST, 512).map(|_| site)
    }

    fn open_story(&mut self, b: &mut Stories) {
        b.due = self.tick + 600;
        // Réserver la rencontre et les soins, y compris si le trajet se prolonge.
        if (15000..28800).contains(&self.tick) {
            b.due = 28800;
            return;
        }
        let fate = self.traveler().first().copied();
        if fate.is_some_and(|s| s < 4)
            || self.map.fire_count() > 0
            || self.raid_status()[1..3] != [0, 0]
        {
            return;
        }
        if self.recent_crisis() {
            return;
        }
        let mut people = self
            .pawns
            .iter()
            .filter(|p| p.is_colonist() && p.is_alive() && !p.is_downed());
        let Some(p) = people.next() else { return };
        let uneasy =
            p.mood() < 500_000 || people.any(|q| q.mood() < 500_000 || q.opinion_of(p.id) < 0);
        // À chaque page, donner la parole au colon suivant encore debout.
        let mut available = self
            .pawns
            .iter()
            .filter(|q| q.is_colonist() && q.is_alive() && !q.is_downed());
        let index = b.serial as usize % available.clone().count();
        let speaker = available.nth(index).unwrap_or(p);
        let witness = speaker.name.clone();
        let mut site = speaker.tile();
        let page = if let Some(n) = b.sequel.take() {
            n
        } else if !b.milo && fate.is_some() {
            b.milo = true;
            0
        } else if self.tick >= 28800
            && self.map.growing_count() > 0
            && self.tail.contract.is_none()
            && !b.recent.contains(&merchant::OFFER)
            && self.goodwill()[2] >= -50
        {
            merchant::OFFER
        } else {
            let stock = self.stored_totals();
            let scarce =
                stock[Meal as usize] + stock[Vegetables as usize] + stock[Berries as usize] < 6;
            let harsh = matches!(self.biome(), Biome::Desert | Biome::Tundra | Biome::Ice);
            let mut weights = [0; SHADE as usize + 1];
            for (i, page) in BOOK.iter().enumerate() {
                if b.recent.contains(&(i as u8)) {
                    continue;
                }
                weights[i] = match page.2 {
                    Sequel | Road => 0,
                    Food if scarce => 4,
                    Company if uneasy || self.goodwill()[2] < 0 => 5,
                    Shelter if harsh => 4,
                    Craft if stock[Wood as usize] > 20 => 3,
                    _ => 1,
                };
            }
            let mut sites = [None; CAMP.len()];
            if !self
                .pawns
                .iter()
                .any(|q| q.is_colonist() && q.is_alive() && (q.is_downed() || q.is_starving()))
            {
                let candidates = [
                    (
                        self.map.stockpile_count(),
                        if stock[Wood as usize] < 20 { 5 } else { 2 },
                    ),
                    (self.map.growing_count(), if harsh { 6 } else { 3 }),
                    (self.map.bed_count(), if uneasy || harsh { 5 } else { 2 }),
                ];
                for (i, (count, weight)) in candidates.into_iter().enumerate() {
                    let id = LOCAL + i as u8;
                    if count > 0 && !b.recent.contains(&id) {
                        sites[i] = self.local_site(id, site);
                        if sites[i].is_some() {
                            weights[id as usize] = weight;
                        }
                    }
                }
            }
            let cache = if !b.recent.contains(&CACHE) {
                self.cache_site(site)
            } else {
                None
            };
            if cache.is_some() {
                weights[CACHE as usize] = 4;
            }
            let paving = (!b.recent.contains(&PAVING))
                .then(|| self.paving_site())
                .flatten();
            if paving.is_some() {
                weights[PAVING as usize] = 4;
            }
            let shade = (!b.recent.contains(&SHADE))
                .then(|| self.shade_candidate())
                .flatten();
            #[cfg(test)]
            shade::observe(self, b, shade.as_ref());
            if shade.is_some() {
                weights[SHADE as usize] = 6;
            }
            favor_new(&mut weights, self.tail.past_pages);
            // Lire le flux sans déplacer les tirages du climat, des raids et des secours.
            // Conserver le tirage antérieur si la cache ne gagne pas.
            // Le second tirage de la copie décide uniquement de son insertion.
            let mut rng = self.rng.clone();
            let extra = weights[CACHE as usize];
            let base: u32 = weights[..CACHE as usize].iter().sum();
            let mut roll = rng.below(base);
            if extra > 0 && rng.below(base + extra) < extra {
                roll = base;
            }
            // Même principe pour le seuil, sans décaler le tirage de la cache.
            let repair = weights[PAVING as usize];
            if repair > 0 && rng.below(base + extra + repair) < repair {
                roll = base + extra;
            }
            let pause = weights[SHADE as usize];
            if pause > 0 && rng.below(base + extra + repair + pause) < pause {
                roll = base + extra + repair;
            }
            let id = weights
                .iter()
                .position(|&w| {
                    if roll < w {
                        true
                    } else {
                        roll -= w;
                        false
                    }
                })
                .unwrap() as u8;
            if id == SHADE {
                let pair = shade.unwrap();
                site = pair.seats[0];
                self.tail.shade.active = Some(pair);
            } else if id == PAVING {
                site = paving.unwrap();
            } else if id == CACHE {
                site = cache.unwrap();
            } else if id >= LOCAL {
                site = sites[(id - LOCAL) as usize].unwrap();
            }
            id
        };
        b.serial = b.serial.wrapping_add(1);
        b.recent.push(page);
        if b.recent.len() > 5 {
            let old = b.recent.remove(0);
            if matches!(old, CACHE | PAVING | SHADE) || catalog(old).is_some() {
                self.tail.past_pages |= 1 << old;
            }
        }
        if page == SHADE {
            self.tail
                .history
                .note(self.next_event_seq, self.shade_intro());
        } else if page == PAVING {
            self.tail.runoff = None;
            self.tail.history.note(self.next_event_seq, format!("Seuil exposé en ({}, {}) · 2 bois en 3 s ou 3 pierres en 10 s, plus trajet. Sans réponse, sol inchangé.", site.0, site.1));
        } else if page == CACHE {
            self.tail.history.note(
                self.next_event_seq,
                format!(
                    "Rocher en ({}, {}) · 2 baies ou 15 pierres, un seul bloc.",
                    site.0, site.1
                ),
            );
        } else if page == merchant::OFFER {
            self.tail.history.note(
                self.next_event_seq,
                format!("Basile propose à {witness} deux repas contre six légumes."),
            );
        } else if lesson_key(page, 0).is_some() {
            if page >= LOCAL {
                self.tail.history.note(
                    self.next_event_seq,
                    format!("{witness} en ({}, {}).", site.0, site.1),
                );
            }
            self.tail.history.meet(speaker.id, witness.clone());
        } else if BOOK[page as usize].2 == Sequel {
            let line = self.tail.history.recall(page);
            self.tail.history.note(self.next_event_seq, line);
        }
        b.scene = Some(Scene {
            page,
            witness,
            site,
            choice: None,
        });
        b.due = self.tick + WINDOW;
        self.push_event(EventKind::StoryOpened, u32::from(page));
    }

    fn milo_gain(&self) -> i32 {
        match self.traveler().first() {
            Some(4) => 6,
            Some(5) => 3,
            _ => 0,
        }
    }

    /// Lecture du catalogue pour mesurer les gains bruts des campagnes.
    pub fn story_offer(page: u8, choice: u8) -> Option<(ItemKind, u32, Option<u8>)> {
        let offer = catalog(page)?.3.get(choice as usize)?;
        Some((offer.1, offer.2, offer.3))
    }

    pub fn story_label(kind: u8, arg: u32) -> String {
        if arg as u8 == SHADE {
            return shade::TITLE.into();
        }
        if arg as u8 == PAVING {
            return paving::TITLE.into();
        }
        if arg as u8 == CACHE {
            return salvage::TITLE.into();
        }
        if arg == u32::from(merchant::OFFER) {
            return merchant::TITLE.into();
        }
        if arg == bond::PAGE {
            return bond::TITLE.into();
        }
        let Some(page) = catalog(arg as u8) else {
            return String::new();
        };
        let action = match (kind, (arg >> 8) & 255) {
            (51, _) => "à décider".to_owned(),
            (52, c @ 1..=2) => format!("en cours · {}", page.3[c as usize - 1].0),
            (53, c @ 1..=2) => format!("au camp · {}", page.3[c as usize - 1].label()),
            (53, _) => "occasion passée".to_owned(),
            _ => return String::new(),
        };
        let bonus = arg >> 16;
        if bonus > 0 {
            format!("{} · {action} · Guilde +{bonus}", page.0)
        } else {
            format!("{} · {action}", page.0)
        }
    }

    /// Reste-t-il un colon au camp pour lire le carnet et répondre ?
    fn has_reader(&self) -> bool {
        self.pawns.iter().any(|p| p.is_colonist() && p.is_alive())
    }

    /// Qui parle : le témoin, ou un colon présent s'il n'est plus là. Affichage
    /// seul, la scène et le journal gardent le nom d'origine.
    fn page_voice(&self, witness: &str) -> String {
        let here: Vec<_> = self
            .pawns
            .iter()
            .filter(|p| p.is_colonist() && p.is_alive())
            .collect();
        if here.iter().any(|p| p.name == witness) {
            return witness.into();
        }
        here.iter()
            .find(|p| !p.is_downed())
            .or(here.first())
            .map_or_else(String::new, |p| {
                format!("{} reprend la page de {witness}", p.name)
            })
    }

    /// Page à lire, vide sans colon vivant : personne ne parle ni ne choisit,
    /// et la scène suit son délai.
    pub fn story(&self) -> Vec<String> {
        let Some(b) = &self.tail.stories else {
            return vec![];
        };
        if !self.has_reader() {
            return vec![];
        }
        let Some(s) = &b.scene else {
            return self.bond_page(b.serial);
        };
        if s.page == SHADE {
            return self.shade_page(b);
        }
        if s.page == PAVING {
            return self.paving_page(b.serial, b.due, s, false);
        }
        if s.page == CACHE {
            return self.cache_page(b, s);
        }
        if merchant::valid(s.page) {
            return if s.page == merchant::OFFER {
                self.merchant_page(b.serial, b.due, s)
            } else {
                vec![]
            };
        }
        let p = catalog(s.page).unwrap();
        let recall = if s.page >= LOCAL {
            format!("Case ({}, {})", s.site.0, s.site.1)
        } else {
            self.tail.history.recall(s.page)
        };
        let lead = if s.page == 0 {
            match self.traveler().first() {
                Some(4) => {
                    "Milo revient dormir près du feu où on l’a soigné. Il nous apporte un plan."
                }
                Some(5) => {
                    "Milo revient par le sentier, notre bandage au poignet. Il a tracé deux chemins."
                }
                _ => {
                    "Milo est revenu de nuit. Il n’a pas osé entrer, mais il a noué son foulard à un plan."
                }
            }
        } else {
            &recall
        };
        let [(left, blocked_left), (right, blocked_right)] = [0, 1].map(|c| {
            if s.choice.is_some() {
                Default::default()
            } else {
                self.story_terms(s.page, c)
            }
        });
        vec![
            b.serial.to_string(),
            p.0.into(),
            format!(
                "{}{} — « {} »{}",
                if lead.is_empty() {
                    String::new()
                } else {
                    format!("{lead}\n")
                },
                self.page_voice(&s.witness),
                p.1,
                if s.page == 0 && self.milo_gain() > 0 {
                    format!(
                        "\nMilo témoignera pour nous auprès de la Guilde (+{}).",
                        self.milo_gain()
                    )
                } else {
                    String::new()
                }
            ),
            self.story_option(s.page, 0),
            self.story_option(s.page, 1),
            b.due.saturating_sub(self.tick).to_string(),
            s.choice.map_or(String::new(), |c| p.3[c as usize].label()),
            s.site.0.to_string(),
            s.site.1.to_string(),
            left,
            right,
            blocked_left,
            blocked_right,
        ]
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Command;

    #[test]
    fn catalog_is_reachable_and_all_forty_deliveries_work() {
        let mut incoming = [0; BOOK.len()];
        for (i, p) in BOOK.iter().enumerate() {
            assert!(!p.0.is_empty() && !p.1.is_empty());
            assert!(BOOK[..i].iter().all(|other| other.0 != p.0));
            assert_ne!(p.3[0].label(), p.3[1].label());
            for (choice, offer) in p.3.iter().enumerate() {
                assert!(offer.2 > 0);
                if let Some(next) = offer.3 {
                    assert!(p.2 != Sequel && BOOK[next as usize].2 == Sequel);
                    incoming[next as usize] += 1;
                }
                let mut s = Sim::new(1, 32, 32);
                let site = s.pawns()[0].tile();
                s.tick = FIRST;
                s.tail.stories = Some(Stories {
                    serial: 1,
                    due: FIRST + WINDOW,
                    scene: Some(Scene {
                        page: i as u8,
                        witness: "Rose".into(),
                        site,
                        choice: None,
                    }),
                    ..Stories::default()
                });
                let count = |s: &Sim| {
                    s.items()
                        .iter()
                        .filter(|a| a.kind == offer.1 && (a.x, a.y) == site)
                        .map(|a| a.count)
                        .sum::<u32>()
                };
                if let Some((kind, n)) = Sim::story_cost(i as u8, choice as u8) {
                    s.map.set_zone(site.0, site.1, crate::Zone::Stockpile);
                    s.spawn_item(kind, n, site.0, site.1);
                }
                let before = count(&s);
                s.choose_story(1, choice as u8);
                s.tick += DELIVERY;
                s.tick_stories();
                assert_eq!(count(&s), before + offer.2);
                assert_eq!(s.tail.stories.as_ref().unwrap().sequel, offer.3);
            }
        }
        for (i, p) in BOOK.iter().enumerate() {
            assert_eq!(incoming[i], usize::from(p.2 == Sequel));
        }
    }

    #[test]
    fn camp_choices_are_local_exclusive_and_persistent() {
        use crate::{Feature, Zone};
        for id in 28..=30 {
            let source = (1..=200)
                .find_map(|seed| {
                    let mut s = Sim::new_in_biome(seed, 32, 32, Biome::Desert);
                    let (x, y) = s.pawns[0].tile();
                    assert_eq!(s.local_site(id, (x, y)), None);
                    match id {
                        28 => s.map.set_zone(x, y, Zone::Stockpile),
                        29 => s.map.set_zone(x, y, Zone::Growing),
                        _ => s.map.set_feature(x, y, Feature::Bed),
                    }
                    s.tick = FIRST;
                    s.tick_stories();
                    (s.tail.stories.as_ref()?.scene.as_ref()?.page == id).then_some(s)
                })
                .expect("rencontre en désert sans vivres");
            let (x, y) = source.pawns[0].tile();
            let site = (x, y);
            assert_eq!(
                source
                    .tail
                    .stories
                    .as_ref()
                    .unwrap()
                    .scene
                    .as_ref()
                    .unwrap()
                    .site,
                site
            );
            for c in 0..2 {
                let mut s = Sim::restore(&source.snapshot()).unwrap();
                let (kind, n, _) = Sim::story_offer(id, c).unwrap();
                let count = |s: &Sim| {
                    s.items()
                        .iter()
                        .filter(|a| a.kind == kind && (a.x, a.y) == site)
                        .map(|a| a.count)
                        .sum::<u32>()
                };
                let before = count(&s);
                assert!(s.story()[3 + c as usize].contains("250 XP"));
                s.choose_story(1, c);
                let bytes = s.snapshot();
                s.choose_story(1, 1 - c);
                assert_eq!(s.snapshot(), bytes);
                let mut restored = Sim::restore(&bytes).unwrap();
                for state in [&mut s, &mut restored] {
                    state.tick += DELIVERY;
                    state.tick_stories();
                    state.tick_stories();
                    assert_eq!(count(state), before + n);
                    let notes = state.story_notes().join(" ");
                    assert_eq!(notes.matches("250 XP").count(), 1);
                    assert!(notes.contains("Dépôt en"));
                }
                assert_eq!(s.snapshot(), restored.snapshot());
            }
            let mut expired = source;
            expired.tick += WINDOW;
            expired.tick_stories();
            expired.choose_story(1, 0);
            assert!(!expired.story_notes().join(" ").contains("250 XP"));
        }
    }

    #[test]
    fn the_dead_keep_their_past_but_no_longer_speak() {
        let fall = |s: &mut Sim, all: bool, name: &str| {
            for p in &mut s.pawns {
                if p.is_colonist() && (all || p.name == name) {
                    p.hp = 0;
                }
            }
            s.remove_dead();
        };
        let mut s = Sim::new(1, 32, 32);
        s.tick = 28800;
        let page = BOOK.iter().position(|p| p.0 == "Les passeurs").unwrap();
        let mut book = Stories {
            sequel: Some(page as u8),
            ..Stories::default()
        };
        s.open_story(&mut book);
        let witness = book.scene.as_ref().unwrap().witness.clone();
        s.tail.stories = Some(book);
        assert_eq!(s.story()[1], "Les passeurs");
        assert!(s.story()[2].contains(&format!("{witness} — « Milo")));

        fall(&mut s, false, &witness);
        let next = s.pawns.iter().find(|p| p.is_colonist()).unwrap();
        let voice = format!("{} reprend la page de {witness} — « Milo", next.name);
        assert!(s.story()[2].contains(&voice));

        fall(&mut s, true, "");
        let bytes = s.snapshot();
        assert!(s.story().is_empty());
        assert_eq!(s.snapshot(), bytes);
        let mut resumed = Sim::restore(&bytes).unwrap();
        assert!(resumed.story().is_empty());
        assert_eq!(resumed.story_notes(), s.story_notes());
        let count = |s: &Sim, kind| s.events().iter().filter(|e| e.kind == kind).count();
        for state in [&mut s, &mut resumed] {
            assert_eq!(count(state, EventKind::StoryOpened), 1);
            state.tick += WINDOW;
            state.tick_stories();
            assert_eq!(count(state, EventKind::StorySettled), 1);
            assert!(state.tail.stories.as_ref().unwrap().scene.is_none());
        }
        assert_eq!(s.snapshot(), resumed.snapshot());
    }

    #[test]
    fn recent_crisis_defers_opening_and_the_last_five_pages_cannot_repeat() {
        let mut s = Sim::new(1, 64, 64);
        s.tick = FIRST;
        s.push_event(EventKind::FireOut, 1);
        s.tick_stories();
        assert!(s.story().is_empty());
        s.tick = 28800;
        let mut book = Stories::default();
        for serial in 0..50 {
            let recent = book.recent.clone();
            s.open_story(&mut book);
            let scene = book.scene.take().unwrap();
            assert!(!recent.contains(&scene.page));
            assert_eq!(scene.witness, s.pawns()[serial % 3].name);
        }
    }

    #[test]
    fn novelty_keeps_local_odds_exclusions_and_fallback() {
        let mut weights = [0, 4, 2, 1, 0];
        favor_new(&mut weights, 1 << 2);
        assert_eq!(weights, [0, 20, 2, 5, 0]);
        favor_new(&mut weights, u64::MAX);
        assert_eq!(weights, [0, 20, 2, 5, 0]);
    }

    #[test]
    fn remember_expired_pages_across_saves_without_losing_the_next_choice() {
        let mut s = Sim::new(1, 48, 48);
        s.tick = 28800;
        let mut b = Stories::default();
        for _ in 0..5 {
            s.open_story(&mut b);
            b.scene = None;
        }
        let first = b.recent[0];
        s.tail.stories = Some(b);
        let old = s.snapshot();
        let mut s = Sim::restore(&old).unwrap();
        assert_eq!(s.snapshot(), old);
        assert_eq!(s.tail.past_pages, 0);
        s.tick += WINDOW;
        s.tick_stories();
        assert_eq!(s.tail.past_pages, 1 << first);
        let current = s.snapshot();
        let mut resumed = Sim::restore(&current).unwrap();
        assert_eq!(resumed.tail.past_pages, 1 << first);
        assert_eq!(resumed.snapshot(), current);
        for state in [&mut s, &mut resumed] {
            state.tick += WINDOW;
            state.tick_stories();
            state.tick = state.tail.stories.as_ref().unwrap().due;
            state.tick_stories();
            assert_eq!(state.tail.stories.as_ref().unwrap().serial, 7);
        }
        assert_eq!(s.snapshot(), resumed.snapshot());
    }

    #[test]
    fn repair_is_atomic_and_optional() {
        let bytes = include_bytes!("../tests/fixtures/bow-v8.bin");
        let mut s = Sim::restore(bytes).unwrap();
        assert_eq!(s.snapshot(), bytes);
        assert!(s.story()[9].contains("6 → 0"));
        let order = |choice| Command::ChooseStory { serial: 1, choice };
        let mut paid = Sim::restore(bytes).unwrap();
        paid.step(&[order(0), order(0), order(1)]);
        assert_eq!(paid.stored_totals()[0], 0);
        let mut resumed = Sim::restore(&paid.snapshot()).unwrap();
        for _ in 0..DELIVERY {
            paid.step(&[]);
            resumed.step(&[]);
        }
        assert_eq!(paid.state_hash(), resumed.state_hash());
        assert_eq!(paid.items().iter().filter(|i| i.kind == Bow).count(), 1);
        // Une autre dépense après l'affichage rend le premier ordre caduc.
        s.take_from_stock(Wood, 1, (0, 0));
        assert!(!s.story()[11].is_empty());
        let before = s.snapshot();
        s.choose_story(1, 0);
        assert_eq!(before, s.snapshot());
        s.step(&[order(0), order(1)]);
        assert!(s.story()[6].contains("pierre"));
        assert_eq!(s.stored_totals()[0], 5);
        let mut silent = Sim::restore(bytes).unwrap();
        for _ in 0..WINDOW {
            silent.step(&[]);
        }
        assert!(silent.story().is_empty());
        assert_eq!(silent.stored_totals()[0], 6);
    }

    #[test]
    fn concurrent_answers_resume_and_expire_once() {
        let mut s = Sim::new(1, 64, 64);
        for _ in 0..FIRST {
            s.step(&[])
        }
        assert!(s.story().is_empty());
        s.step(&[]);
        assert!(!s.story().is_empty());
        let mut other = Sim::restore(&s.snapshot()).unwrap();
        let reply = |serial, choice| Command::ChooseStory { serial, choice };
        s.step(&[reply(0, 0), reply(1, 2), reply(1, 1), reply(1, 0)]);
        other.step(&[reply(1, 1)]);
        assert_eq!(s.snapshot(), other.snapshot());
        let mut resumed = Sim::restore(&s.snapshot()).unwrap();
        for _ in 0..DELIVERY {
            resumed.step(&[]);
            s.step(&[])
        }
        assert_eq!(s.snapshot(), resumed.snapshot());
        assert_eq!(
            s.events()
                .iter()
                .filter(|e| e.kind == EventKind::StorySettled)
                .count(),
            1
        );
        for _ in 0..34000 - s.tick {
            s.step(&[])
        }
        assert!(
            s.events()
                .iter()
                .any(|e| e.kind == EventKind::StorySettled && e.arg == 0)
        );
    }

    #[test]
    fn old_traveler_snapshots_keep_the_three_fates_and_both_branches() {
        for action in 0..3 {
            let mut s = Sim::new_scaled(42, 64, 64, Biome::Desert, 4);
            // Recréer la fin 0x5246, avant l'ajout du carnet.
            for _ in 0..19801 {
                s.step(&[])
            }
            s.tail.stories = None;
            let mut s = Sim::restore(&s.snapshot()).unwrap();
            if action < 2 {
                s.step(&[Command::AidTraveler {
                    action,
                    pawn: s.traveler()[10],
                }])
            }
            while s.tick < 28801 {
                s.step(&[])
            }
            assert_eq!(s.traveler()[0], 4 + u32::from(action));
            assert_eq!(s.story()[1], BOOK[0].0);
            let initial = s.goodwill()[2];
            for choice in 0..2 {
                let mut route = Sim::restore(&s.snapshot()).unwrap();
                route.step(&[Command::ChooseStory { serial: 1, choice }]);
                while route.story().get(1).is_none_or(|name| name == BOOK[0].0)
                    && route.tick < 50000
                {
                    route.step(&[])
                }
                assert_eq!(route.story()[1], BOOK[1 + choice as usize].0);
                assert_eq!(route.goodwill()[2], initial + [6, 3, 0][action as usize]);
            }
        }
    }
}
