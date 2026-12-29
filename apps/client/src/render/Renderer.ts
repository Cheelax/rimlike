import { Gestures, PAWN_FLAGS } from "./gestures";
import { Plates, type Plate } from "./plates";
import suppliesUrl from "./supplies.webp";
import { stackPlates } from "./stacks";
import groveUrl from "./grove.webp";
import soilUrl from "./soil.webp";
import { Portraits, portraitIndex, Structures } from "./illustrations";
import { bandShift, CAMERA_ELEVATION, drawnBox, freeSpot, MAX_ZOOM, MIN_ZOOM, sharedSpot, sideShift, standsClear, START_ZOOM, zoomAround, type ClearBand, type Group, type Placed, type Rect, type View } from "../framing";
import { hatch, NOTE_HEIGHT, NOTE_WIDTH, noteFoot, paintNote, type Person, placeNote, type Side, SIDES } from "./annotations";
import { Ground } from "./ground";
import * as THREE from "three";
import { MapControls } from "three/addons/controls/MapControls.js";
import {
  ANIMAL_FLAG,
  ANIMAL_STRIDE,
  BLUEPRINT_STRIDE,
  BUILD_KIND,
  DESIGNATION,
  FACTION,
  FEATURE,
  ITEM_COLORS,
  JOB_LABELS,
  ZONE,
} from "./terrain";

import {
  Model,
  PropBatch,
  PropLibrary,
  blueprintKey,
  doorRotation,
  featureVisibleAtDensity,
  placementTexture,
  visualSeed,
  type PropDensity,
  type PropInstance,
} from "./props";
import { disposeTree, type SharedGl } from "./gl";

/** Contrat avec `items::ItemKind` (armes seulement) : gourdin, épieu, arc. */
const WEAPON_KIND = { Club: 6, Spear: 7, Bow: 8 } as const;
/** Position de l'arme tenue, dans le repère local du pawn (main droite). */
const WEAPON_HAND = new THREE.Vector3(0.2, 0.42, 0.06);
/** Contrat avec `items::ItemKind` (habits seulement) : tunique, manteau. */
const APPAREL_KIND = { Tunic: 14, Coat: 15 } as const;
/**
 * Teinte du corps selon l'habit porté : cuir clair pour la tunique (même
 * teinte que la pile `ITEM_COLORS[13]`, le cuir brut), cuir sombre pour le
 * manteau. Absent de la table (un colon en bras de chemise) : la couleur de
 * faction courante, inchangée.
 */
const APPAREL_TINT: Readonly<Record<number, number>> = {
  [APPAREL_KIND.Tunic]: ITEM_COLORS[13],
  [APPAREL_KIND.Coat]: 0x4a3524,
};
/** Couleur du col du manteau : un cuir presque noir, pour qu'il se détache du corps. */
const COAT_COLLAR_COLOR = 0x2a1c12;

const FX_ONE = 256;
export const PAWN_STRIDE = 12;
export { ITEM_STRIDE } from "./stacks";
export { PAWN_FLAGS };
/** Caméra à ce niveau de zoom ou plus : les étiquettes de nom deviennent visibles. */
const NAME_LABEL_MIN_ZOOM = 1;
/** Cases visibles verticalement au zoom 1 (`resize`). */
const VIEW_HEIGHT = 48;
/** Place d'un groupe autour de son milieu, en px, avec une marge. */
const spreadOf = (group: Group, pxPerTile: number) =>
  [(group.halfX + 0.15) * pxPerTile, (group.halfZ * Math.sin(CAMERA_ELEVATION) + 0.15) * pxPerTile] as const;
/**
 * Repère au sol sous chaque pawn, coloré par faction : lecture tactique d'un
 * raid même dézoomé. Le colon sélectionné garde en plus son anneau jaune.
 */
const MARKER_COLORS = { colony: 0xffda8b, raider: 0xe5483c, animal: 0xd9cfae, trader: 0xf0b53c } as const;
const MARKER_RADIUS = 0.3;
/** Rayon à l'écran sous lequel le repère ne descend plus quand on dézoome, en pixels. */
const MARKER_MIN_PX = 6;
/** Contrat avec `sim::Weather` (3 : la pluie qui gèle). */
const WEATHER = { Clear: 0, Rain: 1, Storm: 2, Snow: 3 } as const;
/** Gouttes de pluie instanciées. Purement décoratif : `Math.random` est permis ici. */
const RAIN_DROPS = 600;
/** Demi-largeur de la zone de pluie autour du centre de la vue, en cases. */
const RAIN_SPREAD = 30;
const RAIN_HEIGHT = 12;
const RAIN_SPEED = 14;
const STORM_RAIN_SPEED = 20;
/** Chute de neige : plus lente que la pluie (cases/s). */
const SNOW_SPEED = 4;
/** Couleur des gouttes de pluie, remise en place au dégel. */
const RAIN_COLOR = 0xa8c8ff;
/** Couleur des flocons de neige : blancs plutôt que bleutés. */
const SNOW_COLOR = 0xffffff;
/**
 * Passe le mesh de pluie (une boîte fine 0.02×0.5×0.02) à une taille de
 * flocon ~0.06 par un facteur d'échelle, sans reconstruire la géométrie.
 */
const SNOW_DROP_SCALE = new THREE.Vector3(3, 0.12, 3);
const IDENTITY_QUAT = new THREE.Quaternion();
/** Frames pendant lesquelles un éclair sur-éclaire la scène. */
const FLASH_FRAMES = 2;
/** Teinte vers laquelle le fond tire par mauvais temps. */
const OVERCAST = new THREE.Color(0x2a3038);
/**
 * Bornes d'affichage du mode chaleur, en dixièmes de degré (-30 °C à 40 °C).
 * Exportées pour que la légende du HUD (`App.tsx`) affiche les mêmes bornes
 * que la grille qu'elle légende.
 */
export const HEAT_COLD = -300;
export const HEAT_HOT = 400;

/** Palette par id, indexée `id % PAWN_COLORS.length` : exportée pour que la barre des colons (`App.tsx`) reprenne la même couleur. */
export const PAWN_COLORS = [0xa85340, 0x527f98, 0xb59a4e, 0x8c718b, 0x6f8557, 0xb07845];
/** Contrat avec `pawn::HP_MAX` (colons et pillards ; les bêtes ont leur propre plafond, hors rendu). */
const PAWN_HP_MAX = 1000;
/** Exporté : réutilisé par `Minimap.tsx` pour peindre les pillards de la même couleur qu'en 3D. */
export const RAIDER_COLOR = 0x7a1f1f;
/**
 * Teinte du marchand (`pawn::Faction::Trader`) : ocre/brune, distincte du pillard et des colons.
 * Exporté : réutilisé par `Minimap.tsx`.
 */
export const TRADER_COLOR = 0xb8863a;
/** Couleur du ballot porté sur le dos par un marchand, un cuir plus sombre que sa teinte. */
const TRADER_PACK_COLOR = 0x6b4a26;
/** Marqueur de chasse : petit cône rouge flottant au-dessus d'une bête marquée gibier. */
const HUNT_MARKER_COLOR = 0xff3030;
/**
 * Collier/ruban porté par une bête de la colonie (`pawn::Faction::Colony`
 * avec espèce, `sim::livestock`) : la distingue au premier coup d'œil d'une
 * bête sauvage de la même espèce, sans changer sa silhouette. Exporté :
 * réutilisé par `Minimap.tsx` pour la même distinction.
 */
export const LIVESTOCK_COLLAR_COLOR = 0xd9b23a;
/** Largeur de la barre de vie, en cases. */
const HP_BAR_WIDTH = 0.5;
const HP_BAR_EMPTY = new THREE.Color(0xd94f4f);
const HP_BAR_FULL = new THREE.Color(0x6ab04c);
/** Vers quoi la couleur d'un pawn tire quand il est à terre. */
const WHITE = new THREE.Color(0xffffff);

// --- Feu (`sim::fire`, un octet par case, 0 éteint, 1 à 3 = intensité) ---
/** Décalage (x, z) de chaque flamme d'une case, jusqu'à trois (intensité 1 à 3). */
const FIRE_FLAME_OFFSETS: readonly [number, number][] = [
  [0, 0],
  [-0.16, 0.14],
  [0.17, -0.12],
];
/** Exporté : réutilisé par `Minimap.tsx` pour peindre les cases en feu de la même teinte qu'en 3D. */
export const FIRE_OUTER_COLOR = 0xdb8139;
const FIRE_INNER_COLOR = 0xffc668;
const FIRE_GLOW_COLOR = 0xff7a1f;
const FIRE_OUTER_RADIUS = 0.11;
const FIRE_OUTER_HEIGHT = 0.34;
const FIRE_INNER_RADIUS = 0.06;
const FIRE_INNER_HEIGHT = 0.22;
const FIRE_GLOW_RADIUS = 0.55;
/** Axe de rotation des flammes (autour de la verticale) : jamais recréé par case. */
const FIRE_UP = new THREE.Vector3(0, 1, 0);

/**
 * Coins de l'écran en coordonnées normalisées (NDC), pour `viewBounds` :
 * alloué une fois au chargement du module, jamais par appel.
 */
const VIEW_CORNERS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

/** Délai avant qu'un nom masqué faute de place revienne, en secondes réelles : sinon il clignote dans une foule en marche. */
const NOTE_RETURN = 0.6;
/** Côté de l'image d'une tête, en cases. */
const HEAD_SIZE = 0.61;

/** Nom à placer, son porteur en `x`, `y` à l'écran. `kept` : sa place à l'image d'avant. */
interface Note {
  readonly id: number; readonly view: PawnView; readonly name: string; readonly caption: string; readonly lyingDown: boolean;
  readonly x: number; readonly y: number; readonly kept?: Side; readonly urgent: boolean;
}

interface PawnView {
  gestures?: Gestures;
  action?: string;
  side?: Side;
  /** Instant (`clock`) où son nom a perdu sa place. */
  lostAt?: number;
  group: THREE.Group;
  carry: THREE.Mesh;
  carryMat: THREE.MeshLambertMaterial;
  zz: THREE.Mesh;
  hpBack: THREE.Mesh;
  hpFill: THREE.Mesh;
  hpMat: THREE.MeshBasicMaterial;
  /** Matériau du corps : sa couleur se pâlit quand le pawn est à terre. */
  bodyMat: THREE.MeshLambertMaterial | THREE.SpriteMaterial;
  portrait: THREE.Sprite;
  portraitIndex: number;
  belt?: THREE.Mesh;
  baseColor: THREE.Color;
  hostile: boolean;
  /** Étiquette de nom, cachée sous le seuil de zoom. */
  nameSprite: THREE.Sprite;
  nameMat: THREE.SpriteMaterial;
  /** Dernier nom peint sur la texture de l'étiquette, pour ne la refaire que si besoin. */
  nameShown: string | null;
  /** Armes tenues en main : une seule visible à la fois, selon `weaponByPawn`. */
  club: THREE.Mesh;
  spear: THREE.Group;
  bow: THREE.Mesh;
  /** Vrai pour une bête (`pawn::Faction::Animal`) : pas d'étiquette de nom, pas de barre de vie flottante. */
  animal: boolean;
  /** Marqueur rouge visible quand la bête est marquée gibier (`animals` buffer). */
  huntMarker: THREE.Mesh;
  /**
   * Col du manteau pour un colon (visible seulement quand l'habit porté est
   * un manteau, `frame.apparel`), collier de la colonie pour une bête
   * (visible tant qu'elle est apprivoisée, `pawn::Faction::Colony`) : jamais
   * les deux usages à la fois, `animal` ci-dessous les départage.
   */
  collar: THREE.Mesh;
  /** Ballot sur le dos, visible en permanence pour un marchand (`pawn::Faction::Trader`), jamais pour les autres. */
  pack: THREE.Mesh;
}

export interface TilePos {
  x: number;
  y: number;
}

export interface TileRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Vue du dessus pseudo-3D : caméra orthographique inclinée, soleil qui tourne
 * avec l'heure, ombres. Ne connaît que des tampons plats venant du sim.
 *
 * Le contexte WebGL ne lui appartient pas : il vient de `gl.ts`, partagé avec
 * l'écran Monde (voir l'en-tête de ce module). Cette classe possède sa scène,
 * sa caméra et tout ce qu'elle y met — et c'est tout ce que `dispose` rend.
 */
export class Renderer {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.OrthographicCamera;
  private readonly controls: MapControls;
  private readonly sun: THREE.DirectionalLight;
  private readonly sky: THREE.HemisphereLight;
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  /** Réutilisés par `viewBounds` (mini-carte) : aucune allocation par appel. */
  private readonly viewCornerNdc = new THREE.Vector2();
  private readonly viewCornerHit = new THREE.Vector3();
  private readonly hover: THREE.Mesh;
  /** Case inspectée hors pawn (`inspect.ts`), teintée comme une note au crayon rouge. */
  private readonly beaconRoute = new THREE.Line(new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xffdc83, transparent: true, depthTest: false, depthWrite: false }));
  private readonly lise = new THREE.Group();
  private readonly beacon = new THREE.Group();
  private readonly glass = new THREE.Mesh(new THREE.CylinderGeometry(.3,.34,.65,8), new THREE.MeshBasicMaterial());
  private readonly glow = new THREE.Mesh(
    new THREE.CircleGeometry(3.2,40).rotateX(-Math.PI/2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vUv;
        void main(){
          float strength = 1.0 - smoothstep(0.0, 0.5, distance(vUv, vec2(0.5)));
          gl_FragColor = vec4(1.0, 0.68, 0.22, strength * 0.75);
        }`,
    }),
  );
  private readonly gatheringMark = new THREE.Mesh(
    new THREE.RingGeometry(1.13, 1.24, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffdc83, transparent: true, opacity: 0.88, depthWrite: false }),
  );
  private readonly buildMark = new THREE.Mesh(
    new THREE.RingGeometry(.62, .72, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffd25c, depthTest: false, transparent: true, depthWrite: false }),
  );
  private readonly postRoutes = new Map<number, Uint32Array>();
  private readonly postMarks: THREE.Mesh[] = [];
  private readonly riskMarks: THREE.Mesh[] = [];
  private readonly stoneMark = new THREE.Mesh(
    this.buildMark.geometry,
    new THREE.MeshBasicMaterial({ color: 0x70faff, depthTest: false, transparent: true, depthWrite: false }),
  );
  private readonly storyMark = this.buildMark.clone();
  private readonly inspectMark: THREE.Mesh;
  /**
   * Sélection courante (ids), réutilisé (jamais réalloué) par `setSelection` :
   * un colon seul comme plusieurs partagent le même mécanisme. Positionnée en
   * anneaux par `syncPawns`, seul endroit qui connaît la position monde d'un id.
   */
  private readonly selectedIds = new Set<number>();
  /**
   * Anneaux de sélection, un par pawn actuellement sélectionné et vivant : le
   * pool grandit à la demande (`ringAt`) mais ne rétrécit jamais, les entrées
   * en trop d'une frame à l'autre sont juste cachées. Géométrie et matériau
   * partagés entre tous les anneaux : un seul jeu, quel que soit leur nombre.
   */
  private readonly selectionRings: THREE.Mesh[] = [];
  private readonly selectionRingGeometry = new THREE.RingGeometry(0.34, 0.44, 32).rotateX(-Math.PI / 2);
  private readonly selectionRingMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe066,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  /** Repères au sol, un par pawn, hors du groupe du pawn (il bascule quand le pawn se couche). */
  private readonly markers = new Map<number, THREE.Mesh>();
  private readonly markerGeometry = new THREE.RingGeometry(MARKER_RADIUS * 0.79, MARKER_RADIUS, 28).rotateX(-Math.PI / 2);
  private readonly markerMaterials = Object.fromEntries(
    Object.entries(MARKER_COLORS).map(([key, color]) => [
      key,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }),
    ]),
  ) as Record<keyof typeof MARKER_COLORS, THREE.MeshBasicMaterial>;
  /** Hauteur du canevas en pixels CSS, relevée par `resize` : taille minimale des repères. */
  private viewportHeight = 1;
  private viewportWidth = 1;
  private readonly notePoint = new THREE.Vector3();
  private readonly stockHatch = hatch(false);
  private readonly cropHatch = hatch(true);

  get northRotation(): number {
    return this.azimuth;
  }
  private readonly dragRect: THREE.Mesh;
  private readonly placementTexture = placementTexture();
  private readonly placementGrid = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: this.placementTexture, transparent: true, depthWrite: false }),
  );
  private placementActive = false;
  private hoveredTile: TilePos | null = null;
  private readonly pawnRoot = new THREE.Group();
  private readonly pawns = new Map<number, PawnView>();
  private readonly props = new PropLibrary();
  private readonly portraits = new Portraits();
  private readonly structures = new Structures();
  private readonly featureProps = new PropBatch(this.structures);
  private readonly floorProps = new PropBatch(this.props);
  private readonly itemProps = new Plates(suppliesUrl, 5, 6);
  private readonly blueprintProps = new PropBatch(this.props, true);
  private readonly groundTexture = new THREE.TextureLoader().load(soilUrl);
  private readonly grove = new Plates(groveUrl, 3, 3);
  private workMarks: Uint8Array = new Uint8Array();
  private sites = new Set<number>();
  private tileFeatures: Uint8Array = new Uint8Array(0);
  private ground?: Ground;
  private readonly rain: THREE.InstancedMesh;
  private readonly rainPos = new Float32Array(RAIN_DROPS * 3);
  private mapLights: THREE.Object3D[] = [];
  private overlayMeshes: THREE.Object3D[] = [];
  /** Dernière couche « intérieur » reçue (0 dehors, sinon numéro de pièce). */
  private indoorCells: Uint8Array = new Uint8Array(0);
  /** Quads d'assombrissement des pièces, reconstruits quand `indoor_version` change. */
  private indoorMeshes: THREE.Object3D[] = [];
  /** Flammes et lueur au sol, reconstruites seulement quand `fire_version` change. */
  private fireMeshes: THREE.Object3D[] = [];
  /** Vrai tant qu'au moins une case brûle : anime les flammes à chaque frame (voir `render`, `updateFire`). */
  private fireActive = false;
  private fireOuter: THREE.InstancedMesh | null = null;
  private fireInner: THREE.InstancedMesh | null = null;
  private fireGlow: THREE.InstancedMesh | null = null;
  /** Vrai pendant que la météo est Neige : pilote le blanchiment du sol. */
  private snowing = false;
  /** Grille du mode chaleur (touche I), reconstruite à chaque `setHeatData`. */
  private heatMeshes: THREE.Object3D[] = [];
  private heatActive = false;
  private traveler?: THREE.Group;
  private escort: number | null = null;

  private starData: readonly number[] = [];
  setStars(data: readonly number[]) { this.starData = data; }

  get starObservation() { return this.starData; }

  starPoint(x: number, y: number) {
    const p = this.notePoint.set(x + 1, 0.1, y + .5).project(this.camera);
    return [(1 + p.x) * this.viewportWidth / 2, (1 - p.y) * this.viewportHeight / 2];
  }

  /** Comme `starPoint`, là où ce personnage est dessiné ; undefined s'il ne l'est pas. */
  pawnPoint(id: number) {
    const at = this.pawns.get(id)?.group.position;
    return at && this.starPoint(at.x - 1, at.z - .5);
  }

  /** Taille d'une case à l'écran, en pixels CSS. */
  get tilePx(): number {
    return (this.camera.zoom * this.viewportHeight) / VIEW_HEIGHT;
  }

  private lesson: readonly number[] = [];
  /** Nom de chaque pawn vivant, par id (voir `worker/protocol.ts::FrameMessage.names`). */
  private names: Record<number, string> = {};
  /** Arme équipée par id (`frame.weapons`), absent des mains nues. */
  private weaponByPawn = new Map<number, number>();
  /** Habit porté par id (`frame.apparel`), absent du dos nu. */
  private apparelByPawn = new Map<number, number>();
  /** Espèce et marquage gibier par id (`frame.animals`), absent pour un pawn qui n'est pas une bête. */
  private animalByPawn = new Map<number, { species: number; hunted: boolean }>();
  /** Couleur de travail réutilisée pour teinter le corps selon l'habit porté, sans allouer à chaque frame. */
  private readonly apparelColor = new THREE.Color();
  /** Textures d'étiquette de nom, mises en cache par nom : jamais recréées par frame. */
  private readonly nameTextures = new Map<string, THREE.CanvasTexture>();
  private mapW = 0;
  private mapH = 0;
  private framed = false;
  private azimuth = 0;
  private targetAzimuth = 0;
  private clock = 0;
  private weather: number = WEATHER.Clear;
  /** Frames d'éclair restantes, et délai avant le suivant en secondes. */
  private flashFrames = 0;
  private nextFlash = 0;
  /** Désabonnements du contexte partagé, rendus par `dispose`. */
  private readonly offGl: Array<() => void> = [];
  /**
   * Densité des props (menu Options → Graphismes) : `haute` instancie tout,
   * `moyenne` retire les petits détails décoratifs purs (rochers, buissons,
   * joints de sol), `basse` ne garde que les éléments porteurs de sens
   * (arbres, murs, portes, mobilier, constructions, objets, chantiers) — voir
   * `isFeatureVisible`. Change à la volée via `setPropDensity`, sans nouveau
   * tampon depuis le sim : reconstruction depuis `tileFeatures`/`ground.details`
   * déjà en mémoire, le même chemin qu'un changement de `map_version`.
   */
  private propDensity: PropDensity = "haute";

  /**
   * `gl` est le contexte unique de l'onglet (`gl.ts`), `host` le conteneur de
   * cet écran : c'est lui qui reçoit les entrées et porte le canevas tant que
   * la colonie est à l'écran. Brancher les contrôles sur le conteneur plutôt
   * que sur le canevas partagé est ce qui empêche l'écran Monde et celui-ci de
   * se disputer la souris.
   */
  constructor(
    private readonly gl: SharedGl,
    private readonly host: HTMLElement,
  ) {
    // Le fond est porté par la scène : chaque écran garde le sien sans avoir à
    // reposer un réglage global du renderer partagé.
    this.scene.background = new THREE.Color(0x0b0f14);

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
    this.controls = new MapControls(this.camera, host);
    this.controls.enableRotate = false;
    this.controls.screenSpacePanning = false;
    this.controls.minZoom = MIN_ZOOM;
    this.controls.maxZoom = MAX_ZOOM;
    this.controls.zoomToCursor = true;
    this.controls.listenToKeyEvents(window); // flèches : déplacement
    this.controls.keyPanSpeed = 24;
    this.setLeftDragPans(true);

    this.sky = new THREE.HemisphereLight(0xbfd4ff, 0x6b5a3a, 0.6);
    this.sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.autoUpdate = false;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sky, this.sun, this.sun.target, this.pawnRoot);

    const flat = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.hover = new THREE.Mesh(
      flat(),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }),
    );
    this.hover.visible = false;
    this.dragRect = new THREE.Mesh(
      flat(),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false }),
    );
    this.dragRect.visible = false;
    this.placementGrid.visible = false;
    // Les anneaux de sélection eux-mêmes s'ajoutent à la demande (`ringAt`), pas ici.
    this.inspectMark = new THREE.Mesh(
      flat(),
      new THREE.MeshBasicMaterial({ color: 0x893b1c, transparent: true, opacity: 0.35, depthWrite: false }),
    );
    this.gatheringMark.visible = false;
    this.scene.add(this.gatheringMark);
    this.buildMark.visible = false;
    this.stoneMark.visible = false;
    this.scene.add(this.stoneMark);
    this.storyMark.visible = false;
    this.scene.add(this.buildMark, this.storyMark);
    const brass = new THREE.MeshStandardMaterial({ color: 0x86552b });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(.19,.42,1.7,8), brass);
    post.position.y = .85;
    this.glass.position.y = 2;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(.52,.46,8), brass);
    cap.position.y = 2.53;
    this.glow.position.y = .07;
    this.beacon.add(post, this.glass, cap, this.glow);
    this.beacon.visible = false;
    this.beaconRoute.renderOrder = 20;
    this.beaconRoute.visible = false;
    this.lise.visible = false;
    // Manteau de voyage, miroir et anneau visibles même sous la pluie.
    const cloak = new Model();
    for (const x of [-.11, .11]) cloak.box(.15, .26, .21, 0x613719, x, .14, .04);
    cloak.add(new THREE.CylinderGeometry(.17, .29, .46, 8), 0x147e78, 0, .42, 0);
    cloak.box(.14, .38, .14, 0x1d9a95, .25, .48, .05);
    cloak.box(.06, .48, .06, 0xeec673, .33, .71, .05);
    cloak.add(new THREE.OctahedronGeometry(.15), 0xb9ffff, .33, .96, .05);
    const face = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.portraits.region(portraitIndex(8, false, false)), alphaTest: .25 }));
    face.scale.setScalar(.64);
    face.position.y = .87;
    const halo = new THREE.Mesh(new THREE.RingGeometry(.62, .70, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x62fff1, transparent: true, depthTest: false, depthWrite: false }));
    halo.position.y = .09;
    halo.renderOrder = 21;
    this.lise.add(halo, face, new THREE.Mesh(cloak.finish(), new THREE.MeshBasicMaterial({ vertexColors: true })));
    this.scene.add(this.beacon, this.beaconRoute, this.lise);
    this.inspectMark.visible = false;
    this.scene.add(this.hover, this.dragRect, this.placementGrid, this.inspectMark);

    // Les piles restent lisibles sous une couronne ou sur un buisson récolté.
    this.itemProps.mesh.renderOrder = 0.75;
    this.scene.add(this.grove.mesh, this.featureProps.group, this.floorProps.group, this.itemProps.mesh, this.blueprintProps.group);

    this.rain = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.02, 0.5, 0.02),
      new THREE.MeshBasicMaterial({ color: RAIN_COLOR, transparent: true, opacity: 0.5, depthWrite: false }),
      RAIN_DROPS,
    );
    this.rain.castShadow = false;
    this.rain.receiveShadow = false;
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.scene.add(this.rain);
    this.seedRain();

    // Une seule source de redimensionnement pour tout l'onglet (`gl.ts`) : la
    // caméra suit, le tampon de rendu est déjà géré là-bas.
    this.offGl.push(this.gl.onResize((w, h) => this.resize(w, h)));
    this.offGl.push(this.gl.onRestored(() => this.onContextRestored()));
    this.resize();
  }

  /** (Re)construit les instances uniquement quand la carte change. */
  setMap(width: number, height: number, tiles: Uint8Array, features: Uint8Array): void {
    this.clearMeshes(this.indoorMeshes);
    this.clearMeshes(this.heatMeshes);
    this.clearMeshes(this.fireMeshes);
    this.fireActive = false;
    this.fireOuter = null;
    this.fireInner = null;
    this.fireGlow = null;
    if (!this.ground || width !== this.mapW || height !== this.mapH) {
      if (this.ground) this.clearMeshes([this.ground.mesh]);
      this.ground = new Ground(width, height, this.groundTexture);
      this.scene.add(this.ground.mesh);
      this.mapW = width;
      this.mapH = height;
      this.tileFeatures = new Uint8Array();
    }
    if (this.ground.update(this.snowing, this.indoorCells, tiles)) this.syncFloorProps();
    if (features.length === this.tileFeatures.length && features.every((f, i) => f === this.tileFeatures[i])) return;
    this.clearMeshes(this.mapLights);
    this.tileFeatures = features;
    this.syncFeatureProps();
    const lights: THREE.PointLight[] = [];
    for (let z = 0; z < height; z++) for (let x = 0; x < width; x++) {
      const f = features[z * width + x];
      if (f === FEATURE.Campfire && lights.length < 8) {
        const light = new THREE.PointLight(0xff9a40, 6, 9, 2);
        light.position.set(x + 0.5, 1.1, z + 0.5);
        lights.push(light);
      }
    }
    this.mapLights = lights;
    if (lights.length) this.scene.add(...lights);
    if (!this.framed) { this.frame(); this.framed = true; }
  }

  /**
   * Entrée de prop pour la feature en `(x, z)`, ou `null` si la case est vide
   * (`FEATURE.None`) ou masquée par la densité courante (`isFeatureVisible`).
   */
  private featureEntry(
    x: number,
    z: number,
    width: number,
    height: number,
    features: Uint8Array,
    isWall: (i: number) => boolean,
  ): PropInstance | null {
    const f = features[z * width + x];
    if (f === FEATURE.None || !this.isFeatureVisible(f)) return null;
    const seed = visualSeed(x, z);
    const natural = f <= FEATURE.BushUnripe;
    const isDoor = f === FEATURE.DoorWood || f === FEATURE.DoorStone;
    return {
      key: `feature:${f}`, x: x + 0.5, z: z + 0.5,
      rotation: isDoor ? doorRotation(x, z, width, height, isWall) : natural ? seed % 4 * Math.PI / 2 : 0,
      scale: natural ? 0.9 + seed % 10 / 100 : 1,
      tint: natural ? new THREE.Color().setScalar(0.94 + seed % 7 / 100).getHex() : 0xffffff,
    };
  }

  /** Vrai si la feature `f` s'instancie à la densité courante : voir `featureVisibleAtDensity` (`props.ts`). */
  private isFeatureVisible(f: number): boolean {
    return featureVisibleAtDensity(f, this.propDensity);
  }

  /** Reconstruit les props de la carte depuis `tileFeatures` déjà en mémoire, sans tampon neuf du sim. */
  private syncFeatureProps(): void {
    const width = this.mapW, height = this.mapH, features = this.tileFeatures;
    const isWall = (i: number) => features[i] === FEATURE.WallWood || features[i] === FEATURE.WallStone;
    const entries: PropInstance[] = [];
    const plants: Plate[] = [];
    for (let z = 0; z < height; z++) for (let x = 0; x < width; x++) {
      const f = features[z * width + x];
      if (f === FEATURE.Tree || f === FEATURE.Rock || f === FEATURE.OreRock || f === FEATURE.Bush || f === FEATURE.BushUnripe) {
        if (!this.isFeatureVisible(f)) continue;
        const seed = visualSeed(x, z);
        const index = f === FEATURE.Tree ? seed % 5 : f === FEATURE.Rock ? 5 : f === FEATURE.OreRock ? 6 : f === FEATURE.Bush ? 7 : 8;
        plants.push({ x: x + 0.5, z: z + 0.5, index, size: f === FEATURE.Tree ? 1.18 + (seed % 21) / 100 : 1, anchor: f === FEATURE.Tree ? 0.25 : 0.5 });
        continue;
      }
      const entry = this.featureEntry(x, z, width, height, features, isWall);
      if (entry) entries.push(entry);
    }
    this.grove.sync(plants);
    this.featureProps.sync(entries);
    this.sun.shadow.needsUpdate = true;
  }

  /**
   * Densité des props (menu Options → Graphismes), appliquée à la volée :
   * reconstruit les props et les détails de sol depuis les tampons déjà en
   * mémoire (`tileFeatures`, `ground.details`), le même chemin qu'un
   * changement de `map_version` mais sans redemander la carte au sim. Sans
   * effet avant le premier `setMap`, ou si la densité ne change pas.
   */
  setPropDensity(density: PropDensity): void {
    if (this.propDensity === density) return;
    this.propDensity = density;
    if (this.mapW === 0 || this.mapH === 0) return;
    this.syncFeatureProps();
    this.syncFloorProps();
  }

  /** Les géométries de catalogue appartiennent à PropLibrary, les overlays à leur couche. */
  private clearMeshes(meshes: THREE.Object3D[]): void {
    for (const object of meshes) {
      this.scene.remove(object);
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) material.dispose();
        if (object instanceof THREE.InstancedMesh) object.dispose();
      } else if (object instanceof THREE.Light) object.dispose();
    }
    meshes.length = 0;
  }

  /** Zones de stockage et désignations, en quads translucides. */
  setOverlays(zones: Uint8Array, designations: Uint8Array): void {
    this.workMarks = designations;
    this.clearMeshes(this.overlayMeshes);
    const build = (pick: (i: number) => boolean, color: number, opacity: number, y: number, map: THREE.Texture | null = null) => {
      let n = 0;
      for (let i = 0; i < zones.length; i++) if (pick(i)) n++;
      if (n === 0) return;
      const mesh = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity, depthWrite: false }),
        n,
      );
      const mat = new THREE.Matrix4();
      let k = 0;
      for (let i = 0; i < zones.length; i++) {
        if (!pick(i)) continue;
        const x = i % this.mapW;
        const yy = Math.floor(i / this.mapW);
        mesh.setMatrixAt(k++, mat.makeTranslation(x + 0.5, y, yy + 0.5));
      }
      mesh.instanceMatrix.needsUpdate = true;
      this.overlayMeshes.push(mesh);
    };
    build((i) => zones[i] === ZONE.Stockpile, 0xffffff, 1, 0.012, this.stockHatch);
    build((i) => zones[i] === ZONE.Growing, 0xffffff, 1, 0.012, this.cropHatch);
    build((i) => designations[i] !== DESIGNATION.None, 0xff9a2e, 0.45, 0.014);
    if (this.overlayMeshes.length) this.scene.add(...this.overlayMeshes);
  }

  /**
   * Couche « intérieur » (`sim-wasm::indoor`, un octet par case : 0 dehors,
   * sinon le numéro de pièce) : un très léger assombrissement de chaque case
   * intérieure, pour qu'on voie « dedans ». Reconstruit à chaque appel, donc
   * seulement quand `indoor_version` change côté Worker — jamais à chaque frame.
   */
  setIndoor(indoor: Uint8Array): void {
    this.indoorCells = indoor;
    this.clearMeshes(this.indoorMeshes);
    let n = 0;
    for (let i = 0; i < indoor.length; i++) if (indoor[i] !== 0) n++;
    if (n > 0) {
      const mesh = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(0.98, 0.98).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.15, depthWrite: false }),
        n,
      );
      const mat = new THREE.Matrix4();
      let k = 0;
      for (let i = 0; i < indoor.length; i++) {
        if (indoor[i] === 0) continue;
        const x = i % this.mapW;
        const y = Math.floor(i / this.mapW);
        mesh.setMatrixAt(k++, mat.makeTranslation(x + 0.5, 0.01, y + 0.5));
      }
      mesh.instanceMatrix.needsUpdate = true;
      this.indoorMeshes = [mesh];
      this.scene.add(mesh);
    }
    // Une pièce qui se ferme ou s'ouvre change ce qui doit rester blanchi.
    this.updateSnowCover();
  }

  /** Vrai si la case `i` (index à plat) est dans une pièce fermée. */
  private isIndoorAt(i: number): boolean {
    return i < this.indoorCells.length && this.indoorCells[i] !== 0;
  }

  /**
   * Couche « feu » (`sim-wasm::fire`, un octet par case : 0 éteint, sinon
   * l'intensité de 1 à 3) : une à trois petites flammes par case en feu
   * (autant que l'intensité), plus une lueur au sol. Reconstruite
   * **seulement** quand `fire_version` change (voir `Worker/SimRunner`),
   * jamais à chaque frame ; l'animation (vacillement, lueur) est portée par
   * `render` via `updateFire`, sans reparcourir les cases.
   */
  setFire(fire: Uint8Array): void {
    this.clearMeshes(this.fireMeshes);
    this.fireOuter = null;
    this.fireInner = null;
    this.fireGlow = null;
    let flameCount = 0;
    let cellCount = 0;
    for (let i = 0; i < fire.length; i++) {
      const intensity = fire[i];
      if (intensity <= 0) continue;
      cellCount++;
      flameCount += Math.min(intensity, FIRE_FLAME_OFFSETS.length);
    }
    this.fireActive = flameCount > 0;
    if (!this.fireActive) return; // rien à dessiner (`fire_count` à 0, contrat AGENTS.md)

    // Deux tons superposés (comme le feu de camp de `props.ts::fire`), sans
    // ombre : des flammes n'en projettent pas de crédible à ce coût.
    const outer = new THREE.InstancedMesh(
      new THREE.ConeGeometry(FIRE_OUTER_RADIUS, FIRE_OUTER_HEIGHT, 6).translate(0, FIRE_OUTER_HEIGHT / 2, 0),
      new THREE.MeshBasicMaterial({ color: FIRE_OUTER_COLOR, transparent: true, opacity: 0.88, depthWrite: false }),
      flameCount,
    );
    const inner = new THREE.InstancedMesh(
      new THREE.ConeGeometry(FIRE_INNER_RADIUS, FIRE_INNER_HEIGHT, 6).translate(0, FIRE_INNER_HEIGHT / 2, 0),
      new THREE.MeshBasicMaterial({ color: FIRE_INNER_COLOR, transparent: true, opacity: 0.92, depthWrite: false }),
      flameCount,
    );
    const glow = new THREE.InstancedMesh(
      new THREE.CircleGeometry(FIRE_GLOW_RADIUS, 12).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: FIRE_GLOW_COLOR, transparent: true, opacity: 0.3, depthWrite: false }),
      cellCount,
    );
    outer.castShadow = false;
    inner.castShadow = false;

    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    let flameIndex = 0;
    let glowIndex = 0;
    for (let i = 0; i < fire.length; i++) {
      const intensity = fire[i];
      if (intensity <= 0) continue;
      const x = i % this.mapW;
      const z = Math.floor(i / this.mapW);
      const seed = visualSeed(x, z);
      // Base des cônes à `y = 0` en local (géométrie translatée) : leur
      // position au sol ne bouge donc pas quand `updateFire` change l'échelle.
      const n = Math.min(intensity, FIRE_FLAME_OFFSETS.length);
      for (let k = 0; k < n; k++) {
        const [ox, oz] = FIRE_FLAME_OFFSETS[k];
        pos.set(x + 0.5 + ox, 0, z + 0.5 + oz);
        quat.setFromAxisAngle(FIRE_UP, ((seed + k * 37) % 8) * (Math.PI / 4));
        // Un aléa purement visuel (stable, tiré de `visualSeed`), jamais du RNG du sim.
        const s = 0.7 + (intensity - 1) * 0.16 + ((seed + k * 11) % 5) / 40;
        scale.setScalar(s);
        matrix.compose(pos, quat, scale);
        outer.setMatrixAt(flameIndex, matrix);
        inner.setMatrixAt(flameIndex, matrix);
        flameIndex++;
      }
      pos.set(x + 0.5, 0.012, z + 0.5);
      scale.setScalar(0.45 + intensity * 0.22);
      matrix.compose(pos, IDENTITY_QUAT, scale);
      glow.setMatrixAt(glowIndex++, matrix);
    }
    outer.instanceMatrix.needsUpdate = true;
    inner.instanceMatrix.needsUpdate = true;
    glow.instanceMatrix.needsUpdate = true;
    this.fireOuter = outer;
    this.fireInner = inner;
    this.fireGlow = glow;
    this.fireMeshes = [outer, inner, glow];
    this.scene.add(outer, inner, glow);
  }

  /**
   * Anime les flammes et leur lueur sans reparcourir les cases : une seule
   * échelle verticale, partagée par toutes les flammes (leur base est à
   * `y = 0` en repère local, elle ne bouge donc pas — seule la hauteur
   * vacille), et une seule opacité pour la lueur au sol. Coût constant,
   * indépendant du nombre de cases en feu.
   */
  private updateFire(): void {
    const flicker = 1 + Math.sin(this.clock * 9) * 0.12 + Math.sin(this.clock * 5.3 + 1.7) * 0.06;
    if (this.fireOuter) this.fireOuter.scale.y = flicker;
    if (this.fireInner) this.fireInner.scale.y = flicker * 1.08;
    if (this.fireGlow) {
      (this.fireGlow.material as THREE.MeshBasicMaterial).opacity = 0.26 + Math.sin(this.clock * 6) * 0.06;
    }
  }

  /**
   * Recolore le sol instancié : mélangé vers le blanc à 60 % sous la neige,
   * sauf dans les pièces fermées (la neige ne tombe pas dedans). Recolore
   * l'instance existante, ne reconstruit jamais le mesh (`docs` mission climat).
   */
  private updateSnowCover(): void {
    if (this.ground?.update(this.snowing, this.indoorCells)) this.syncFloorProps();
  }

  /**
   * Synchronise `floorProps` (joints de planches/dallage) selon la neige
   * courante et la densité (`propDensity`) : un détail décoratif pur, retiré
   * dès « moyenne » — voir `isFeatureVisible` pour le même principe côté
   * features. Appelé par `updateSnowCover` (dégel/neige) et `setPropDensity`.
   */
  private syncFloorProps(): void {
    this.floorProps.sync(
      this.propDensity === "haute"
        ? (this.ground?.details ?? []).filter((entry) => !this.snowing || this.isIndoorAt(Math.floor(entry.z) * this.mapW + Math.floor(entry.x)))
        : [],
    );
  }

  /**
   * Mode d'affichage des températures (touche I, bouton « Chaleur »). Se
   * contente d'activer/désactiver : les couleurs elles-mêmes arrivent par
   * `setHeatData`, qu'il n'appartient pas au Renderer d'aller chercher (le
   * tampon vient d'un `rpc("tileTemperatures")` côté `App.tsx`).
   */
  setHeatMode(active: boolean): void {
    this.heatActive = active;
    if (!active) {
      this.clearMeshes(this.heatMeshes);
    }
  }

  /**
   * Recolore la grille de chaleur depuis un tampon de températures en
   * dixièmes de degré, une valeur par case dans l'ordre `y * largeur + x`
   * (`SimHandle.tileTemperatures`). Sans effet si le mode n'est pas actif :
   * l'appelant n'a pas à s'en soucier avant d'envoyer les données.
   */
  setHeatData(temperatures: Int32Array): void {
    if (!this.heatActive) return;
    this.clearMeshes(this.heatMeshes);
    const n = Math.min(temperatures.length, this.mapW * this.mapH);
    if (n === 0) return;
    const mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.98, 0.98).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }),
      n,
    );
    const mat = new THREE.Matrix4();
    const color = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const x = i % this.mapW;
      const y = Math.floor(i / this.mapW);
      mesh.setMatrixAt(i, mat.makeTranslation(x + 0.5, 0.02, y + 0.5));
      // Bleu froid → rouge chaud : la teinte HSL décroît de 0.62 (bleu) à 0.
      const t = Math.max(0, Math.min(1, (temperatures[i] - HEAT_COLD) / (HEAT_HOT - HEAT_COLD)));
      mesh.setColorAt(i, color.setHSL(0.62 * (1 - t), 0.85, 0.5));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.heatMeshes = [mesh];
    this.scene.add(mesh);
  }

  syncItems(buf: Int32Array): void {
    this.itemProps.sync(stackPlates(buf, this.mapW));
  }

  /** Même modèle et orientation que l'objet fini ; bleu livré plus tard, ocre prêt. */
  syncBlueprints(buf: Int32Array): void {
    const entries: PropInstance[] = [];
    const plannedWalls = new Set<number>();
    this.sites.clear();
    for (let o = 0; o + BLUEPRINT_STRIDE <= buf.length; o += BLUEPRINT_STRIDE) {
      if (buf[o + 1] === BUILD_KIND.Wall) plannedWalls.add(buf[o + 4] * this.mapW + buf[o + 3]);
    }
    const wallAt = (i: number) => plannedWalls.has(i) || this.tileFeatures[i] === FEATURE.WallWood || this.tileFeatures[i] === FEATURE.WallStone;
    for (let o = 0; o + BLUEPRINT_STRIDE <= buf.length; o += BLUEPRINT_STRIDE) {
      const kind = buf[o + 1], x = buf[o + 3], z = buf[o + 4];
      this.sites.add(z * this.mapW + x);
      entries.push({ key: blueprintKey(kind, buf[o + 2]), x: x + 0.5, z: z + 0.5, y: 0.025,
        rotation: kind === BUILD_KIND.Door ? doorRotation(x, z, this.mapW, this.mapH, wallAt) : 0,
        tint: buf[o + 5] >= buf[o + 6] ? 0xe2bf73 : 0x93bfd0,
      });
    }
    this.blueprintProps.sync(entries);
  }

  private aidRoute?: THREE.InstancedMesh;

  frameAidRoute(points: Uint32Array): void {
    if (!points.length) return;
    const bounds = new THREE.Box3();
    for (let i = 0; i < points.length; i += 2) {
      bounds.expandByPoint(new THREE.Vector3(points[i] + 0.5, 0, points[i + 1] + 0.5));
    }
    const center = bounds.getCenter(new THREE.Vector3());
    // Garder les deux feuillets latéraux et les barres hors du tracé.
    const space = this.bandSpace() ?? Math.max(0.35, Math.min(0.65, (this.viewportWidth - 690) / this.viewportHeight));
    const diameter = bounds.getSize(new THREE.Vector3()).length() + 3;
    this.frameOn(center.x, center.z, Math.min(3, VIEW_HEIGHT * space / diameter));
  }

  /** Pointillés au-dessus des décors. Le dernier disque marque le lieu des soins. */
  setAidRoute(points: Uint32Array, split: number, compact = false): void {
    this.drawRoute("aidRoute", points, split, compact);
  }

  private shadeRoute?: THREE.InstancedMesh;
  setShadeRoute(data: string[]): void {
    if (!data[19] && !this.shadeRoute) return;
    this.drawRoute("shadeRoute", Uint32Array.from(data.slice(20), Number), Number(data[19]), true);
  }

  private drawRoute(layer: "aidRoute" | "shadeRoute", points: Uint32Array, split: number, compact: boolean): void {
    const n = points.length / 2;
    if (this[layer] && this[layer].instanceMatrix.count < n) {
      this.scene.remove(this[layer]);
      this[layer].geometry.dispose();
      (this[layer].material as THREE.Material).dispose();
      this[layer].dispose();
      this[layer] = undefined;
    }
    if (!this[layer] && n) {
      this[layer] = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.15, 0.15, 0.05, 12),
        new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, transparent: true }),
        Math.max(n, 64),
      );
      this[layer].renderOrder = 20;
      this[layer].frustumCulled = false;
      this.scene.add(this[layer]);
    }
    const mesh = this[layer];
    if (!mesh) return;
    mesh.count = n;
    for (let i = 0; i < n; i++) {
      const size = compact ? 0.8 : i === n - 1 ? 2.8 : i === 0 ? 1.7 : i < split ? 1.3 : 0.85;
      mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(size, 1, size)
        .setPosition(points[i * 2] + 0.5, 0.16, points[i * 2 + 1] + 0.5));
      mesh.setColorAt(i, new THREE.Color(i < split ? 0x80efff : 0xffc04b));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  /** Milo reste hors des tampons de combat et de sélection. */
  setTraveler(data: Uint32Array): void {
    this.escort = data[0] === 2 ? data[9] : null;
    if (!data.length || data[0] >= 4) {
      if (this.traveler) this.traveler.visible = false;
      return;
    }
    if (!this.traveler) {
      const group = new THREE.Group();
      const model = new Model();
      // Couverture, bottes, bandage, veste et foulard noué au bâton.
      model.box(1.48, 0.05, 0.86, 0xb58a52, 0, 0.07, 0);
      for (const z of [-0.12, 0.12]) {
        model.box(0.65, 0.18, 0.19, 0x375050, 0.18, 0.19, z);
        model.box(0.16, 0.24, 0.19, 0x4c3021, 0.57, 0.22, z);
      }
      model.box(0.19, 0.25, 0.21, 0xfff0cc, 0.42, 0.21, 0.12);
      model.box(0.42, 0.42, 0.43, 0x965538, -0.29, 0.33, 0);
      model.box(0.11, 0.43, 0.45, 0x603825, -0.10, 0.33, 0);
      model.box(0.1, 0.08, 0.1, 0xf6be5c, -0.1, 0.49, 0.22);
      model.box(0.06, 1.75, 0.06, 0x583a26, -0.6, 0.88, -0.31);
      model.box(0.72, 0.34, 0.07, 0xd3381b, -0.24, 1.55, -0.31);
      model.box(0.42, 0.08, 0.08, 0xffefbf, -0.37, 1.55, -0.31);
      model.box(0.12, 0.22, 0.09, 0xd3381b, -0.68, 1.43, -0.31);
      const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.portraits.region(portraitIndex(0, false, true)) }));
      head.scale.setScalar(0.62);
      head.position.set(-0.31, 0.71, 0);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.91, 0.97, 40),
        new THREE.MeshBasicMaterial({ color: 0xffd06a, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.1;
      group.add(head, ring, new THREE.Mesh(model.finish(), new THREE.MeshBasicMaterial({ vertexColors: true })));
      this.pawnRoot.add(group);
      this.traveler = group;
    }
    this.traveler.visible = true;
    this.traveler.position.set(data[1] + 0.5, 0, data[2] + 0.5);
  }

  /** Autre partie chargée : ni le repas ni la place d'un nom ne passent au personnage qui porte le même numéro. */
  resetMeals(): void {
    for (const view of this.pawns.values()) {
      view.gestures?.resetMeal();
      view.side = view.lostAt = undefined;
    }
  }

  setLesson(data: readonly number[]): void {
    this.lesson = data;
    this.buildMark.visible = data[15] === 8;
    if (this.buildMark.visible) this.buildMark.position.set(data[17] + .5, .08, data[18] + .5);
  }

  /** Nom de chaque pawn vivant, par id. Recopié tel quel : `syncPawns` s'en sert au prochain rendu. */
  setNames(names: Record<number, string>): void {
    this.names = names;
  }

  /** Arme de chaque pawn armé, `[id, genre]×n` (`frame.weapons`). `syncPawns` s'en sert au prochain rendu. */
  setWeapons(buf: Int32Array): void {
    this.weaponByPawn.clear();
    for (let o = 0; o + 2 <= buf.length; o += 2) {
      this.weaponByPawn.set(buf[o], buf[o + 1]);
    }
  }

  /** Habit de chaque pawn habillé, `[id, genre]×n` (`frame.apparel`). `syncPawns` s'en sert au prochain rendu. */
  setApparel(buf: Int32Array): void {
    this.apparelByPawn.clear();
    for (let o = 0; o + 2 <= buf.length; o += 2) {
      this.apparelByPawn.set(buf[o], buf[o + 1]);
    }
  }

  /**
   * Faune vivante, `[id, espèce, drapeaux]×n` (`frame.animals`), sauvage
   * **et** de la colonie — la faction du tampon `pawns` les départage.
   * `syncPawns` et `createPawn` s'en servent : la forme d'une bête dépend de
   * son espèce, son marqueur de chasse du bit `ANIMAL_FLAG.Hunted` (jamais
   * `!== 0` sur le champ entier : la chasse seule n'en vaut plus la valeur).
   * Appelé avant `syncPawns` par `App.tsx`, comme `setWeapons` et `setNames`.
   */
  setAnimals(buf: Int32Array): void {
    this.animalByPawn.clear();
    for (let o = 0; o + ANIMAL_STRIDE <= buf.length; o += ANIMAL_STRIDE) {
      this.animalByPawn.set(buf[o], { species: buf[o + 1], hunted: (buf[o + 2] & ANIMAL_FLAG.Hunted) !== 0 });
    }
  }

  private nameTexture(name: string, hostile: boolean, action: string, side: Side): THREE.CanvasTexture {
    const key = `${hostile}:${name}:${action}:${side}`;
    let texture = this.nameTextures.get(key);
    if (!texture) {
      texture = paintNote(name, action, hostile, side);
      this.nameTextures.set(key, texture);
    }
    return texture;
  }

  /** Météo courante (`sim::Weather`) : pilote la pluie, la neige, les éclairs et la lumière. */
  setWeather(kind: number): void {
    if (kind === this.weather) return;
    // Le premier éclair attend son tour comme les suivants.
    if (kind === WEATHER.Storm) this.nextFlash = 4 + Math.random() * 5;
    const wasSnowing = this.weather === WEATHER.Snow;
    this.weather = kind;
    // Neige : particules blanches, réutilise le système de pluie (couleur et
    // vitesse changées dans `updateWeather`, sans reconstruire le mesh).
    (this.rain.material as THREE.MeshBasicMaterial).color.setHex(kind === WEATHER.Snow ? SNOW_COLOR : RAIN_COLOR);
    this.snowing = kind === WEATHER.Snow;
    if (this.snowing !== wasSnowing) this.updateSnowCover();
  }

  /** Répartit les gouttes autour du centre de la vue, à des hauteurs variées. */
  private seedRain(): void {
    for (let i = 0; i < RAIN_DROPS; i++) this.respawnDrop(i, Math.random() * RAIN_HEIGHT);
  }

  private respawnDrop(i: number, y: number): void {
    const t = this.controls.target;
    this.rainPos[i * 3] = t.x + (Math.random() * 2 - 1) * RAIN_SPREAD;
    this.rainPos[i * 3 + 1] = y;
    this.rainPos[i * 3 + 2] = t.z + (Math.random() * 2 - 1) * RAIN_SPREAD;
  }

  /**
   * Fait tomber la pluie et lâche un éclair de temps en temps sous l'orage.
   * Purement décoratif : l'aléa du rendu n'entre jamais dans le sim.
   */
  private updateWeather(dt: number): void {
    const wet = this.weather !== WEATHER.Clear;
    this.rain.visible = wet;
    if (!wet) {
      this.flashFrames = 0;
      this.nextFlash = 0;
      return;
    }
    const speed = this.weather === WEATHER.Storm ? STORM_RAIN_SPEED : this.weather === WEATHER.Snow ? SNOW_SPEED : RAIN_SPEED;
    const mat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    for (let i = 0; i < RAIN_DROPS; i++) {
      let y = this.rainPos[i * 3 + 1] - speed * dt;
      if (y < 0) {
        // La goutte repart en haut, recentrée sur la vue courante.
        this.respawnDrop(i, RAIN_HEIGHT);
        y = RAIN_HEIGHT;
      } else {
        this.rainPos[i * 3 + 1] = y;
      }
      pos.set(this.rainPos[i * 3], y, this.rainPos[i * 3 + 2]);
      if (this.snowing) {
        // Flocon : la boîte fine de la pluie devient un petit cube ~0.06.
        mat.compose(pos, IDENTITY_QUAT, SNOW_DROP_SCALE);
      } else {
        mat.makeTranslation(pos.x, pos.y, pos.z);
      }
      this.rain.setMatrixAt(i, mat);
    }
    this.rain.instanceMatrix.needsUpdate = true;
    if (this.weather !== WEATHER.Storm) return;
    this.nextFlash -= dt;
    if (this.nextFlash <= 0) {
      this.flashFrames = FLASH_FRAMES;
      this.nextFlash = 4 + Math.random() * 5;
    }
    if (this.flashFrames > 0) {
      this.flashFrames--;
      this.sun.intensity *= 6;
    }
  }

  /** Place la caméra sur la carte et dimensionne la caméra d'ombre. */
  private frame(): void {
    const cx = this.mapW / 2;
    const cz = this.mapH / 2;
    this.controls.target.set(cx, 0, cz);
    this.applyCameraOrbit();
    this.sun.target.position.set(cx, 0, cz);
    const half = Math.max(this.mapW, this.mapH) * 0.8;
    const sc = this.sun.shadow.camera;
    sc.left = -half;
    sc.right = half;
    sc.top = half;
    sc.bottom = -half;
    sc.near = 1;
    sc.far = Math.max(this.mapW, this.mapH) * 4;
    sc.updateProjectionMatrix();
  }

  private applyCameraOrbit(): void {
    const elevation = CAMERA_ELEVATION;
    const dist = 400;
    const t = this.controls.target;
    this.camera.position.set(
      t.x + Math.sin(this.azimuth) * Math.cos(elevation) * dist,
      t.y + Math.sin(elevation) * dist,
      t.z + Math.cos(this.azimuth) * Math.cos(elevation) * dist,
    );
    this.camera.lookAt(t);
    this.controls.update();
  }

  /**
   * Glisser gauche : déplacement de la caméra en mode sélection, tracé de
   * rectangle quand un outil est actif. Le glisser droit déplace toujours.
   * Au doigt, un seul suit la même règle, deux zooment et déplacent.
   */
  setLeftDragPans(pans: boolean): void {
    this.placementActive = !pans;
    this.updatePlacementGrid();
    this.controls.mouseButtons = {
      LEFT: pans ? THREE.MOUSE.PAN : (null as unknown as THREE.MOUSE),
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.controls.touches = { ONE: pans ? THREE.TOUCH.PAN : null, TWO: THREE.TOUCH.DOLLY_PAN };
  }

  /**
   * Suspend (ou restaure) tous les contrôles de caméra, le temps d'un
   * Maj + glisser gauche en mode Sélection (rectangle multi-colons plutôt que
   * panoramique, `App.tsx`) : sans ça, le glisser gauche panoramiquerait la
   * caméra en même temps qu'il trace le rectangle (`setLeftDragPans` ne fait
   * que choisir entre les deux, il ne les cumule pas).
   */
  setPanSuspended(suspended: boolean): void {
    this.controls.enabled = !suspended;
  }

  /** Tourne la vue d'un quart de tour, animé sur quelques frames. */
  rotate(direction: 1 | -1): void {
    this.targetAzimuth += (direction * Math.PI) / 2;
  }

  /**
   * Centre la caméra sur une position du monde (en cases), sans changer le
   * zoom : seul `controls.target` bouge, `applyCameraOrbit` replace la caméra
   * à la même distance et la même orbite. Sert la barre des colons (double
   * clic sur une pastille, `App.tsx`). Sous ou à côté d'un feuillet de petit
   * écran, la position tombe au milieu de la carte restée libre.
   */
  focusOn(x: number, z: number, band = this.clearBand()): void {
    const pxPerTile = (this.camera.zoom * this.viewportHeight) / VIEW_HEIGHT;
    const up = bandShift(band, this.viewportHeight, pxPerTile), side = sideShift(band, this.viewportWidth, pxPerTile);
    const sin = Math.sin(this.targetAzimuth), cos = Math.cos(this.targetAzimuth);
    this.controls.target.set(x - sin * up + cos * side, 0, z - cos * up - sin * side);
    this.applyCameraOrbit();
  }

  /**
   * Comme `focusOn`, pour un personnage que l'interface (`hud`) ne doit pas couvrir : à sa place habituelle si
   * elle est libre, sinon à la plus proche. Le milieu du corps est à 0,4 case au-dessus des pieds, tête comprise.
   * `lasting` : l'interface une fois le message parti. Il y sera entier si possible, et le plus visible d'ici là.
   */
  focusClear(x: number, z: number, hud: readonly Rect[], lasting?: readonly Rect[]): void {
    const pxPerTile = (this.camera.zoom * this.viewportHeight) / VIEW_HEIGHT, body = 0.4 * pxPerTile;
    const band = this.clearBand();
    const middle = (band?.[2] ?? this.viewportWidth) / 2, line = (band ? band[0] + band[1] : this.viewportHeight) / 2 - body, half = 0.6 * pxPerTile;
    const [u, v] = (lasting && sharedSpot(middle, line, half, pxPerTile, this.viewportWidth, this.viewportHeight, hud, lasting))
      ?? freeSpot(middle, line, half, this.viewportWidth, this.viewportHeight, lasting ?? hud);
    // Une bande sans hauteur, dont le milieu est ce point.
    this.focusOn(x, z, [v + body, v + body, 2 * u]);
  }

  /**
   * Le premier de `groups` qui tient entier hors de l'interface, au plus près du milieu de l'écran. `during` et `after` :
   * comme `sharedSpot`. La vue recule si la place manque, jusqu'à `least`. Sans place, elle ne bouge pas.
   */
  frameGroup(groups: readonly Group[], during: readonly Rect[], after: readonly Rect[], least = 1.6): void {
    for (const group of groups) for (const zoom of [START_ZOOM, 2.4, 1.95, 1.6, 1.2, 1]) {
      if (zoom < least) break;
      const pxPerTile = zoom * this.viewportHeight / VIEW_HEIGHT, body = 0.4 * pxPerTile;
      const spot = sharedSpot(this.viewportWidth / 2, this.viewportHeight / 2 - body, 0, pxPerTile, this.viewportWidth, this.viewportHeight, during, after,
        spreadOf(group, pxPerTile));
      if (!spot) continue;
      this.frameOn(group.x, group.z, zoom, [spot[1] + body, spot[1] + body, 2 * spot[0]]);
      return;
    }
  }

  /**
   * Vrai si le groupe est déjà entier à l'écran, au zoom de départ et hors de l'interface : rien à recadrer.
   * `zoomed` : le zoom du joueur convient aussi, tant que `frameGroup` ne reculerait pas moins.
   */
  shows(group: Group, hud: readonly Rect[], zoomed = false): boolean {
    const { zoom } = this.camera;
    if (zoomed ? zoom < 1 : zoom !== START_ZOOM) return false;
    const pxPerTile = zoom * this.viewportHeight / VIEW_HEIGHT;
    // L'inverse de `focusOn`.
    const sin = Math.sin(this.targetAzimuth), cos = Math.cos(this.targetAzimuth);
    const dx = group.x - this.controls.target.x, dz = group.z - this.controls.target.z;
    const u = this.viewportWidth / 2 + (cos * dx - sin * dz) * pxPerTile;
    const v = this.viewportHeight / 2 + (sin * dx + cos * dz) * pxPerTile * Math.sin(CAMERA_ELEVATION);
    return standsClear(drawnBox(u, v - 0.4 * pxPerTile, pxPerTile, spreadOf(group, pxPerTile)), this.viewportWidth, this.viewportHeight, hud);
  }

  /** La vue du joueur, à garder avec sa partie. */
  view(): View {
    const { x, z } = this.controls.target;
    return { x, z, zoom: this.camera.zoom, turns: Math.round(this.targetAzimuth / (Math.PI / 2)) };
  }

  /** Reprend une vue telle quelle, sans tenir compte de l'interface ni tourner à l'écran. */
  setView({ x, z, zoom, turns }: View): void {
    this.azimuth = this.targetAzimuth = turns * Math.PI / 2;
    this.camera.zoom = zoom;
    this.camera.updateProjectionMatrix();
    this.controls.target.set(x, 0, z);
    this.applyCameraOrbit();
  }

  /** Bande de carte libre, fournie par l'interface ; null : tout l'écran. */
  clearBand: () => ClearBand | null = () => null;
  /** Rectangles de l'interface que les noms des colons évitent. */
  blocked: readonly Rect[] = [];
  /** Étiquettes de rencontre (`StarPage.tsx::Markers`), placées sur les personnages de l'image en cours. Les noms les évitent. */
  tips: () => readonly Placed[] = () => [];
  /** Pillard observé : son nom se place en premier, et ceux des autres évitent son corps en toutes circonstances. */
  observed: number | null = null;

  /** Point de la scène, en pixels CSS. */
  private toScreen(point: THREE.Vector3): readonly [x: number, y: number] {
    point.project(this.camera);
    return [(point.x + 1) * this.viewportWidth / 2, (1 - point.y) * this.viewportHeight / 2];
  }

  /** Corps et tête d'un personnage tels que dessinés à l'écran. */
  private personAt(id: number, { group, portrait }: PawnView, colonist: boolean, lyingDown: boolean, pxPerTile: number): Person {
    // Couché, la tête quitte la verticale des pieds.
    const [u, v] = this.toScreen(this.notePoint.copy(portrait.position).applyEuler(group.rotation).add(group.position));
    const size = HEAD_SIZE * pxPerTile, face = { x: u - size / 2, y: v - size / 2, width: size, height: size };
    if (lyingDown) return { id, body: face, face, colonist };
    const [x, feet] = this.toScreen(this.notePoint.copy(group.position));
    return { id, body: drawnBox(x, feet - 0.4 * pxPerTile, pxPerTile, [0, 0]), face, colonist };
  }

  /**
   * Place les noms une fois tous les personnages dessinés : d'abord ceux qui comptent, puis ceux dont la place convient
   * encore, puis les autres. Un nom qui bouge ne prend donc pas la place d'un nom immobile. Un nom resté sans place essaie
   * chaque place avant eux, puis attend `NOTE_RETURN` : ce second placement ne sert que s'il montre plus de noms.
   */
  private placeNotes(notes: readonly Note[], people: readonly Person[], gap: number, pxPerTile: number): void {
    const watched = people.find((p) => p.id === this.observed);
    const beside = watched ? [...this.blocked, watched.body] : this.blocked;
    const tips = this.tips();
    const ready = (n: Note) => n.kept || this.clock - (n.view.lostAt ?? -Infinity) >= NOTE_RETURN;
    const layout = (first?: Note, wished?: Side) => {
      const used: Placed[] = [], sides = new Map<Note, Side>();
      const place = (n: Note, hold: boolean, kept = n.kept) => {
        const side = placeNote(n.x, n.y, this.viewportWidth, this.viewportHeight, used, gap, n.id === this.observed ? this.blocked : beside,
          { people, own: n.id, kept, hold, urgent: n.id === this.observed, tips: n.id === this.observed ? [] : tips });
        if (side) sides.set(n, side);
        return side !== null;
      };
      for (const n of notes) if (n.id === this.observed || n.urgent && ready(n)) place(n, false);
      if (first) place(first, false, wished);
      const rest = notes.filter((n) => n !== first && !n.urgent && !(n.kept && place(n, true)));
      for (const n of rest) if (ready(n)) place(n, false);
      return sides;
    };
    let sides = layout();
    const missing = notes.find((n) => !n.urgent && !n.kept && !sides.has(n) && ready(n));
    if (missing) {
      const before = sides.size;
      for (let i = 0; i < SIDES.length && sides.size === before; i++) {
        const other = layout(missing, SIDES[i]);
        if (other.size > before) sides = other;
      }
      if (sides.size === before) missing.view.lostAt = this.clock;
    }
    for (const n of notes) {
      const side = sides.get(n);
      if (side) this.showNote(n, side, gap, pxPerTile);
      else if (n.kept) n.view.lostAt = this.clock;
    }
  }

  private showNote({ view, name, caption, lyingDown }: Note, side: Side, gap: number, pxPerTile: number): void {
    const note = view.nameSprite;
    note.visible = true;
    note.scale.set(NOTE_WIDTH / pxPerTile, NOTE_HEIGHT / pxPerTile, 1);
    note.center.set(side.startsWith("left") ? 1 + gap / NOTE_WIDTH : -gap / NOTE_WIDTH, noteFoot(side));
    if (lyingDown) note.position.set(0.1, 0, 0);
    else note.position.set(0, 0.6, 0);
    if (view.nameShown !== name || view.action !== caption || view.side !== side) {
      view.action = caption;
      view.side = side;
      view.nameShown = name;
      view.nameMat.map = this.nameTexture(name, view.hostile, caption, side);
      view.nameMat.needsUpdate = true;
    }
  }

  /** Part de la hauteur d'écran offerte à un tracé par la bande libre. */
  private bandSpace(): number | null {
    const band = this.clearBand();
    return band && Math.min(band[1] - band[0], band[2] ?? this.viewportWidth) / this.viewportHeight;
  }

  /** Comme `frameOn`, en reculant si le trajet vers la cible ne tient pas dans la vue. */
  frameSite(x: number, z: number, zoom: number, points: ArrayLike<number>): void {
    const space = this.bandSpace() ?? Math.min(1, this.viewportWidth / this.viewportHeight);
    this.frameOn(x, z, zoomAround(x, z, points, space * VIEW_HEIGHT, zoom));
  }

  /** Comme `focusOn`, en imposant le zoom : cadrage à l'ouverture d'une partie. */
  frameOn(x: number, z: number, zoom: number, band?: ClearBand): void {
    this.camera.zoom = THREE.MathUtils.clamp(zoom, this.controls.minZoom, this.controls.maxZoom);
    this.camera.updateProjectionMatrix();
    this.focusOn(x, z, band);
  }

  /**
   * Synchronise les pawns depuis deux instantanés du tampon sim (tick
   * précédent et courant) interpolés par `alpha` dans `[0, 1]`.
   */
  syncPawns(cur: Int32Array, prev: Int32Array | null, alpha: number, time = this.clock): void {
    // Une colonie prolongée cumule beaucoup de couples nom/activité.
    // Ne jamais évincer une texture utilisée par un personnage de la scène.
    if (this.nameTextures.size > 96) {
      const current = new Set([...this.pawns.values()].map(view => view.nameMat.map));
      for (const [key, texture] of this.nameTextures) {
        if (current.has(texture)) continue;
        texture.dispose();
        this.nameTextures.delete(key);
      }
    }
    const seen = new Set<number>();
    const count = Math.floor(cur.length / PAWN_STRIDE);
    // Un seul calcul par frame : les étiquettes de nom n'encombrent pas la vue large.
    const showNames = this.camera.zoom >= NAME_LABEL_MIN_ZOOM;
    const notes: Note[] = [], people: Person[] = [];
    let attendants = 0;
    // Pixels par case à l'écran : le repère grossit en dézoomant pour rester visible.
    const pxPerTile = (this.camera.zoom * this.viewportHeight) / VIEW_HEIGHT;
    const markerScale = Math.max(1, MARKER_MIN_PX / (MARKER_RADIUS * pxPerTile));
    const gap = Math.min(0.21 * pxPerTile, 26);
    // Anneaux de sélection : un par id de `selectedIds` encore vivant, repris
    // du pool dans l'ordre où on les croise ; le reste du pool est caché à la
    // fin, sans jamais désallouer (voir `ringAt`).
    let ringsUsed = 0;
    for (let i = 0; i < count; i++) {
      const o = i * PAWN_STRIDE;
      const id = cur[o];
      seen.add(id);
      let x = cur[o + 1] / FX_ONE;
      let z = cur[o + 2] / FX_ONE;
      const flags = cur[o + 3];
      const faction = cur[o + 10];
      const p = this.prevOf(prev, id);
      if (p) {
        x = p.x + (x - p.x) * alpha;
        z = p.z + (z - p.z) * alpha;
      }
      let view = this.pawns.get(id);
      // Une autre partie peut donner ce numéro à un autre personnage : l'illustration dit si la silhouette convient encore.
      if (view && view.portraitIndex !== portraitIndex(id, faction === FACTION.Raider, faction === FACTION.Trader,
        this.animalByPawn.get(id)?.species ?? (faction === FACTION.Animal ? 0 : undefined))) {
        this.dropPawn(id, view);
        view = undefined;
      }
      if (!view) {
        view = this.createPawn(id, faction);
        this.pawns.set(id, view);
      }
      const g = view.group;
      const dx = x - g.position.x;
      const dz = z - g.position.z;
      // Entre deux états reçus, les déplacements sont interpolés.
      if (dx !== 0 || dz !== 0) this.sun.shadow.needsUpdate = true;
      if (dx * dx + dz * dz > 1e-6) g.rotation.y = Math.atan2(dx, dz);
      // Le tampon ne donne pas la cible. Orienter uniquement le dessin vers
      // le marquage voisin le plus proche, sans recherche hors des huit cases.
      if (!view.animal && flags & PAWN_FLAGS.WORKING) {
        const job = cur[o + 7];
        const mark = job === 2 ? DESIGNATION.Chop : job === 3 ? DESIGNATION.Mine : DESIGNATION.Harvest;
        let best = 3;
        for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
          const distance = u * u + v * v;
          const tx = Math.floor(x) + u, tz = Math.floor(z) + v;
          if (!distance || distance >= best || tx < 0 || tx >= this.mapW || tz < 0 || tz >= this.mapH) continue;
          const index = tz * this.mapW + tx;
          if (job === 9 ? this.sites.has(index) : this.workMarks[index] === mark) {
            g.rotation.y = Math.atan2(u, v);
            best = distance;
          }
        }
      }
      // Le trajet suit la position interpolée du porteur. Sur place, décaler
      // uniquement le dessin des soignants pour dégager le bandage.
      if (this.traveler?.visible && cur[o + 7] === 32) {
        const moving = flags & PAWN_FLAGS.MOVING;
        if (id === this.escort && moving) {
          this.traveler.position.set(x, 0.26, z + 0.48);
        } else if (!moving) {
          x += attendants++ === 0 ? 0.52 : -0.52;
          z -= 0.48;
          g.rotation.y = x < this.traveler.position.x ? 0.55 : -0.55;
        }
      }
      g.position.set(x, 0, z);
      let marker = this.markers.get(id);
      if (!marker) {
        marker = new THREE.Mesh(this.markerGeometry);
        marker.renderOrder = 1;
        this.markers.set(id, marker);
        this.pawnRoot.add(marker);
      }
      // Recalculé à chaque frame : une bête apprivoisée change de faction sans nouveau `PawnView`.
      marker.material = this.markerMaterials[
        view.animal ? "animal" : faction === FACTION.Raider ? "raider" : faction === FACTION.Trader ? "trader" : "colony"
      ];
      marker.position.set(x, 0.025, z);
      marker.scale.setScalar(markerScale);
      const sleeping = (flags & PAWN_FLAGS.SLEEPING) !== 0;
      const downed = (flags & PAWN_FLAGS.DOWNED) !== 0;
      view.zz.visible = sleeping;
      if (sleeping) view.zz.position.set(0.39 + Math.sin(time * 3) * 0.06, 0.78, 0);
      // À terre comme endormi : couché au sol. Seul le sommeil affiche les « zzz ».
      const lyingDown = sleeping || downed;
      const portrait = view.portrait;
      // Sous 40 px par case, garder les silhouettes et les animations.
      if (view.belt) view.belt.visible = pxPerTile >= 40;
      const [watch, first, second] = this.starData;
      const watching = (watch === 1 || watch === 2) && (id === first || id === second);
      const looking = watching && watch === 2;
      if (looking) g.rotation.y = this.azimuth + (id === first ? .65 : -.65);
      const profileLeft = Math.sin(g.rotation.y - this.azimuth) < 0;
      portrait.material.map = this.portraits.region(view.portraitIndex, profileLeft);
      portrait.material.rotation = lyingDown ? Math.PI / 2 : looking
        ? (profileLeft ? -.28 : .28) + Math.sin(time * 2 + id) * .06 : 0;
      if (view.animal) {
        const bounce = flags & PAWN_FLAGS.MOVING ? Math.abs(Math.sin(time * 8 + id)) * 0.06 : 0;
        portrait.position.y = (view.portraitIndex === 10 ? 0.26 : 0.38) + bounce;
      }
      g.rotation.z = lyingDown ? Math.PI / 2 : 0;
      g.position.y = lyingDown ? 0.25 : 0;
      // Habit porté : teinte le corps (cuir clair/sombre), sinon la couleur de
      // faction d'origine. Teinte plus pâle en plus pour un pawn à terre.
      const apparel = this.apparelByPawn.get(id) ?? -1;
      const tint = APPAREL_TINT[apparel];
      const bodyBase = tint !== undefined ? this.apparelColor.setHex(tint) : view.baseColor;
      view.bodyMat.color.copy(bodyBase).lerp(WHITE, downed ? 0.55 : 0);
      // Le col du manteau (colon) et le collier de la colonie (bête) partagent
      // le même champ `collar` (voir `PawnView`) : jamais les deux à la fois,
      // `view.animal` les départage. Une bête change de faction en s'apprivoisant
      // sans que son `PawnView` soit recréé : recalculé chaque frame, pas figé
      // à la création comme `pack` pour le marchand.
      view.collar.visible = view.animal ? faction === FACTION.Colony : apparel === APPAREL_KIND.Coat;
      const leg = this.starData[19] === id ? this.starData[18] : 0;
      const seeking = leg >= 1 && leg <= 3;
      const fragment = leg === 3 && this.starData[29] === 1;
      const carrying = fragment || (flags & PAWN_FLAGS.CARRYING) !== 0;
      view.carry.visible = carrying;
      if (carrying) {
        view.carry.geometry = this.props.geometry(`item:${fragment ? 16 : cur[o + 8]}`);
        view.carry.material = this.props.material;
        view.carry.scale.setScalar(0.5);
      }
      // Arme équipée : un seul mesh visible à la fois, selon le genre porté.
      const weapon = this.weaponByPawn.get(id) ?? -1;
      view.club.visible = weapon === WEAPON_KIND.Club;
      view.spear.visible = weapon === WEAPON_KIND.Spear;
      view.bow.visible = weapon === WEAPON_KIND.Bow;
      const held = view.club.visible ? view.club : view.spear.visible ? view.spear : view.bow.visible ? view.bow : undefined;
      const [phase, teacher, pupil] = this.lesson;
      const inLesson = phase <= 3 && (teacher === id || pupil === id);
      // Le guide garde le plan, mais le marteau change de main après la démonstration.
      const swinging = (phase === 2 && teacher === id) || (phase === 3 && pupil === id);
      const gestureJob = leg === 2 ? 3 : watching && !looking ? 0 : inLesson && phase > 0 ? (swinging ? 9 : 0) : cur[o + 7];
      const action = view.gestures?.update(time, gestureJob, fragment ? flags | PAWN_FLAGS.CARRYING : flags, cur[o + 4], view.carry, held) ?? "";
      const name = this.names[id], kept = view.nameSprite.visible ? view.side : undefined;
      view.nameSprite.visible = false;
      if (!view.animal) people.push(this.personAt(id, view, faction === FACTION.Colony, lyingDown, pxPerTile));
      if (!view.animal && (showNames || inLesson || watching || seeking) && name) {
        const [u, v] = this.toScreen(this.notePoint.set(x, lyingDown ? 0.35 : 0.6, z));
        const caption = seeking ? ["", "Suit la piste", "Fouille la terre", fragment ? "Rapporte le minerai" : "Rentre à vide"][leg]
          : watching ? (watch === 1 ? "Vers le point de vue" : id === first ? "Scrute le ciel" : "Compte les étoiles") : inLesson && phase > 0
          ? (id === teacher ? ["", "Guide", "Montre le geste", "Conseille"] : ["", "Rejoint le chantier", "Observe", "Construit"])[phase]
          : action || JOB_LABELS[cur[o + 7]] || "Au repos";
        notes.push({ id, view, name, caption, lyingDown, x: u, y: v, kept, urgent: id === this.observed || inLesson || watching || seeking });
      }
      // Barre de vie : visible seulement quand le pawn est blessé. Pas pour
      // une bête, dont le plafond de PV dépend de l'espèce (`Species::max_hp`),
      // pas de `PAWN_HP_MAX` : le panneau de sélection l'affiche autrement.
      const hp = cur[o + 11];
      const wounded = !view.animal && hp < PAWN_HP_MAX;
      view.hpBack.visible = wounded;
      view.hpFill.visible = wounded;
      if (wounded) {
        const ratio = Math.max(0, Math.min(1, hp / PAWN_HP_MAX));
        view.hpFill.scale.x = Math.max(ratio, 0.001);
        // Le remplissage se vide vers la droite : son bord gauche ne bouge pas.
        view.hpFill.position.x = (-HP_BAR_WIDTH * (1 - ratio)) / 2;
        view.hpMat.color.copy(HP_BAR_EMPTY).lerp(HP_BAR_FULL, ratio);
      }
      // Marqueur de chasse : une bête marquée gibier (`animals` buffer), et
      // elle seule (l'id d'un colon n'y figure jamais).
      view.huntMarker.visible = this.animalByPawn.get(id)?.hunted ?? false;
      if (this.selectedIds.has(id)) {
        const ring = this.ringAt(ringsUsed++);
        ring.visible = true;
        ring.position.set(x, 0.03, z);
      }
    }
    this.placeNotes(notes, people, gap, pxPerTile);
    // Le reste du pool (sélection vidée, ou un id sélectionné disparu) : caché,
    // jamais désalloué (voir `ringAt`).
    for (let i = ringsUsed; i < this.selectionRings.length; i++) this.selectionRings[i].visible = false;
    for (const [id, view] of this.pawns) {
      if (!seen.has(id)) this.dropPawn(id, view);
    }
  }

  /** Retire un personnage de la scène et rend ce qui n'est qu'à lui. */
  private dropPawn(id: number, view: PawnView): void {
    this.pawnRoot.remove(view.group);
    // Géométrie et matériaux du repère sont partagés : retiré, jamais libéré ici.
    const marker = this.markers.get(id);
    if (marker) this.pawnRoot.remove(marker);
    this.markers.delete(id);
    // La charge portée est dessinée avec le catalogue commun, que les autres utilisent encore.
    view.carry.removeFromParent();
    // Chaque colon a ses propres géométries et matériaux (seules les
    // textures d'étiquette sont mutualisées, et `disposeTree` n'y touche
    // pas) : sans ce rendu, les compteurs de `renderer.info.memory`
    // montent à chaque mort.
    disposeTree(view.group);
    this.pawns.delete(id);
  }

  /** Anneau n°`index` du pool de sélection, créé à la demande et ajouté à la scène. */
  private ringAt(index: number): THREE.Mesh {
    let ring = this.selectionRings[index];
    if (!ring) {
      ring = new THREE.Mesh(this.selectionRingGeometry, this.selectionRingMaterial);
      this.selectionRings[index] = ring;
      this.scene.add(ring);
    }
    return ring;
  }

  private prevOf(prev: Int32Array | null, id: number): { x: number; z: number } | null {
    if (!prev) return null;
    for (let o = 0; o + PAWN_STRIDE <= prev.length; o += PAWN_STRIDE) {
      if (prev[o] === id) return { x: prev[o + 1] / FX_ONE, z: prev[o + 2] / FX_ONE };
    }
    return null;
  }

  /**
   * `faction` suit `pawn::Faction` (0 colonie, 1 pillard, 2 bête) : décide de
   * la forme dessinée. Une bête de la colonie (`sim::livestock`) garde la
   * faction 0 d'un colon mais une espèce (`animalByPawn`, alimenté par
   * `setAnimals` pour la faune sauvage **et** apprivoisée) : c'est ce qui la
   * distingue d'un colon ici, la faction seule ne suffit plus.
   */
  private createPawn(id: number, faction: number): PawnView {
    if (faction === FACTION.Animal || this.animalByPawn.has(id)) return this.createAnimalPawn(id);
    const group = new THREE.Group();
    const hostile = faction === FACTION.Raider;
    const isTrader = faction === FACTION.Trader;
    const color = hostile ? RAIDER_COLOR : isTrader ? TRADER_COLOR : PAWN_COLORS[id % PAWN_COLORS.length];
    const bodyMat = new THREE.MeshLambertMaterial({ color });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.19, 0.34, 8), bodyMat);
    body.position.y = 0.48;
    // La tête reste lisible dans les quatre directions. La ceinture et la
    // boucle suivent le tronc, tandis que les bras gardent leur articulation.
    const index = portraitIndex(id, hostile, isTrader);
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.portraits.region(index), alphaTest: 0.25 }));
    head.position.y = 0.86;
    head.scale.setScalar(HEAD_SIZE);
    head.renderOrder = 2;
    const leather = new Model();
    leather.rod(0, 0.382, 0, 0.201, 0.067, 0x452817);
    leather.box(0.105, 0.065, 0.035, 0xe7b462, 0, 0.382, 0.184);
    const belt = new THREE.Mesh(leather.finish(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    const limbs: THREE.Mesh[] = [];
    for (const x of [-0.085, 0.085]) {
      const boot = new Model();
      boot.rod(0, 0.04, 0, 0.069, 0.22, 0x453531);
      boot.add(new THREE.SphereGeometry(0.084, 8, 6).scale(0.91, 0.85, 1.28), 0x492b18, 0, -0.084, 0.022);
      const leg = new THREE.Mesh(boot.finish(), new THREE.MeshLambertMaterial({ vertexColors: true }));
      leg.position.set(x, 0.15, 0);
      limbs.push(leg);
    }
    for (const x of [-0.2, 0.2]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.28, 8), bodyMat);
      arm.position.set(x, 0.45, 0.03);
      arm.rotation.z = x > 0 ? 0.12 : -0.12;
      limbs.push(arm);
    }
    const carryMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const carry = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.22), carryMat);
    carry.position.set(0, 0.42, 0.3);
    carry.visible = false;
    const zz = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0x9ad0ff }),
    );
    zz.position.set(0.15, 1.05, 0);
    zz.visible = false;
    const hpBack = new THREE.Mesh(
      new THREE.BoxGeometry(HP_BAR_WIDTH, 0.06, 0.06),
      new THREE.MeshBasicMaterial({ color: 0x14181e }),
    );
    hpBack.position.set(0, 1.02, 0);
    hpBack.visible = false;
    const hpMat = new THREE.MeshBasicMaterial({ color: HP_BAR_FULL.getHex() });
    const hpFill = new THREE.Mesh(new THREE.BoxGeometry(HP_BAR_WIDTH, 0.06, 0.06), hpMat);
    // Un cheveu au-dessus du fond : pas de faces coplanaires qui scintillent.
    hpFill.position.set(0, 1.03, 0);
    hpFill.visible = false;
    // Étiquette de nom : sa texture arrive plus tard, dès que `syncPawns` connaît le nom.
    const nameMat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false });
    const nameSprite = new THREE.Sprite(nameMat);
    nameMat.depthTest = false;
    // Au-dessus des trajets et de leurs repères (20 et 21).
    nameSprite.renderOrder = 22;
    nameSprite.scale.set(1.4, 0.35, 1);
    nameSprite.position.set(0, 1.24, 0);
    nameSprite.visible = false;

    // Armes tenues en main : un mesh par genre, un seul visible à la fois
    // (`syncPawns`). Gourdin : un bâton fin. Épieu : un bâton plus long, avec
    // une pointe. Arc : un tore aplati, tenu de profil.
    const club = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.035, 0.42, 6),
      new THREE.MeshLambertMaterial({ color: ITEM_COLORS[WEAPON_KIND.Club] }),
    );
    club.position.copy(WEAPON_HAND);
    club.rotation.z = Math.PI / 9;
    club.visible = false;

    const spear = new THREE.Group();
    const spearShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.022, 0.62, 6),
      new THREE.MeshLambertMaterial({ color: ITEM_COLORS[WEAPON_KIND.Club] }),
    );
    const spearTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.045, 0.14, 6),
      new THREE.MeshLambertMaterial({ color: ITEM_COLORS[WEAPON_KIND.Spear] }),
    );
    spearTip.position.y = 0.38;
    spear.add(spearShaft, spearTip);
    spear.position.copy(WEAPON_HAND);
    spear.rotation.z = Math.PI / 11;
    spear.visible = false;

    const bow = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.02, 6, 12, Math.PI * 1.4),
      new THREE.MeshLambertMaterial({ color: ITEM_COLORS[WEAPON_KIND.Bow] }),
    );
    bow.scale.z = 0.3;
    bow.position.copy(WEAPON_HAND);
    bow.rotation.y = Math.PI / 2;
    bow.visible = false;

    // Col du manteau : un tore complet autour du cou, visible seulement pour
    // l'habit `APPAREL_KIND.Coat` (`syncPawns`). La tunique, elle, ne teinte
    // que le corps : moins chaude, moins d'apparat.
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.14, 0.035, 6, 12),
      new THREE.MeshLambertMaterial({ color: COAT_COLLAR_COLOR }),
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.62;
    collar.visible = false;

    // Ballot du marchand : une boîte sur le dos, visible en permanence pour ce
    // seul pawn (`isTrader`, figé à la création : la faction ne change jamais
    // en cours de partie). Comme le portage (`carry`), mais fixe et sans genre.
    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.26, 0.16),
      new THREE.MeshLambertMaterial({ color: TRADER_PACK_COLOR }),
    );
    pack.position.set(0, 0.55, -0.22);
    pack.visible = isTrader;

    for (const m of [body, head, belt, ...limbs, carry, club, spearShaft, spearTip, bow, collar, pack]) {
      m.castShadow = true;
      m.userData.pawnId = id;
    }
    // Marqueur de chasse : jamais montré pour un pawn humain (`syncPawns` ne
    // le lit que via `animalByPawn`, toujours vide pour ces id), donc jamais
    // ajouté au groupe — juste un objet détaché pour garder `PawnView` uniforme.
    const huntMarker = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 6), new THREE.MeshBasicMaterial());
    huntMarker.visible = false;
    group.add(body, head, belt, ...limbs, carry, zz, hpBack, hpFill, nameSprite, club, spear, bow, collar, pack);
    this.pawnRoot.add(group);
    return {
      group,
      portrait: head,
      belt,
      portraitIndex: index,
      gestures: new Gestures(limbs, id),
      carry,
      carryMat,
      zz,
      hpBack,
      hpFill,
      hpMat,
      bodyMat,
      baseColor: new THREE.Color(color),
      hostile,
      nameSprite,
      nameMat,
      nameShown: null,
      club,
      spear,
      bow,
      animal: false,
      huntMarker,
      collar,
      pack,
    };
  }

  /**
   * Bête : forme propre à l'espèce (`animals` buffer, `setAnimals`), orientée
   * dans le sens du déplacement comme un colon (géré génériquement par
   * `syncPawns`), sans étiquette de nom ; un marqueur rouge la signale
   * marquée gibier. Les accessoires humains (portage, arme, sommeil, nom)
   * existent pour que `PawnView` reste uniforme, mais ne sont jamais ajoutés
   * au groupe : ils ne peuvent donc jamais s'afficher par erreur.
   */
  private createAnimalPawn(id: number): PawnView {
    const species = this.animalByPawn.get(id)?.species ?? 0;
    const group = new THREE.Group();
    const index = portraitIndex(id, false, false, species);
    const bodyMat = new THREE.SpriteMaterial({ map: this.portraits.region(index), alphaTest: 0.22 });
    const portrait = new THREE.Sprite(bodyMat);
    portrait.scale.setScalar(species === 1 ? 0.71 : 1);
    portrait.position.y = species === 1 ? 0.26 : 0.38;
    portrait.renderOrder = 2;
    portrait.userData.pawnId = id;
    const huntMarker = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.16, 6),
      new THREE.MeshBasicMaterial({ color: HUNT_MARKER_COLOR }),
    );
    huntMarker.position.set(0, 0.85, 0);
    huntMarker.visible = false;
    // Collier/ruban de la colonie : une bête apprivoisée le porte en
    // permanence, une bête sauvage jamais (`syncPawns` pilote sa visibilité
    // sur la faction courante). Une seule taille pour les trois espèces,
    // comme le marqueur de chasse ci-dessus : un simple repère, pas un
    // habillage détaillé.
    const collar = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.07, 0.07),
      new THREE.MeshLambertMaterial({ color: LIVESTOCK_COLLAR_COLOR }),
    );
    collar.position.set(0, 0.2, 0.16);
    collar.renderOrder = 3;
    collar.material.transparent = true;
    collar.material.depthTest = false;
    collar.castShadow = true;
    collar.visible = false;
    huntMarker.userData.pawnId = id;
    collar.userData.pawnId = id;
    group.add(portrait, huntMarker, collar);
    this.pawnRoot.add(group);

    // Accessoires humains : jamais ajoutés au groupe (voir la note ci-dessus).
    const carryMat = new THREE.MeshLambertMaterial();
    const carry = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), carryMat);
    carry.visible = false;
    const zz = new THREE.Mesh(new THREE.SphereGeometry(0.01, 4, 4), new THREE.MeshBasicMaterial());
    zz.visible = false;
    const hpBack = new THREE.Mesh(new THREE.BoxGeometry(HP_BAR_WIDTH, 0.06, 0.06), new THREE.MeshBasicMaterial());
    hpBack.visible = false;
    const hpMat = new THREE.MeshBasicMaterial({ color: HP_BAR_FULL.getHex() });
    const hpFill = new THREE.Mesh(new THREE.BoxGeometry(HP_BAR_WIDTH, 0.06, 0.06), hpMat);
    hpFill.visible = false;
    const nameMat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false });
    const nameSprite = new THREE.Sprite(nameMat);
    nameSprite.visible = false;
    const club = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial());
    club.visible = false;
    const spear = new THREE.Group();
    spear.visible = false;
    const bow = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial());
    bow.visible = false;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial());
    pack.visible = false;

    return {
      group,
      carry,
      carryMat,
      zz,
      hpBack,
      hpFill,
      hpMat,
      bodyMat,
      portrait,
      portraitIndex: index,
      baseColor: new THREE.Color(0xffffff),
      hostile: false,
      nameSprite,
      nameMat,
      nameShown: null,
      club,
      spear,
      bow,
      animal: true,
      huntMarker,
      collar,
      pack,
    };
  }

  /**
   * Sélection multiple : remplace l'ensemble des ids surlignés. Le `Set`
   * interne est réutilisé (vidé puis rerempli), jamais réalloué. Un anneau par
   * id encore vivant apparaît au prochain `syncPawns`, seul endroit qui
   * connaît sa position monde ; une sélection vidée cache tout de suite le
   * pool entier, sans attendre cette frame (Échap ne doit pas laisser un
   * anneau flotter un instant à l'ancienne position).
   */
  setSelection(ids: readonly number[]): void {
    this.selectedIds.clear();
    for (const id of ids) this.selectedIds.add(id);
    if (this.selectedIds.size === 0) {
      for (const ring of this.selectionRings) ring.visible = false;
    }
  }

  /** Sucre pour un seul id (ou aucun) : `setSelection([id])` / `setSelection([])`. */
  setSelected(id: number | null): void {
    this.setSelection(id === null ? [] : [id]);
  }

  setHover(tile: TilePos | null): void {
    this.hoveredTile = tile;
    this.updatePlacementGrid();
    if (!tile) {
      this.hover.visible = false;
      return;
    }
    this.hover.visible = true;
    this.hover.position.set(tile.x + 0.5, 0.02, tile.y + 0.5);
  }

  /** Marque la case de l'élément inspecté, ou l'efface (`null`). */
  setInspected(tile: TilePos | null): void {
    this.inspectMark.visible = tile !== null;
    if (tile) this.inspectMark.position.set(tile.x + 0.5, 0.023, tile.y + 0.5);
  }

  /** Petits anneaux de marche, grand anneau vert sur le poste proposé. */
  setBuildRoute(pawn: number, points?: Uint32Array): void {
    if (points) this.postRoutes.set(pawn, points);
    else if (!this.postRoutes.delete(pawn)) return;
    let count = 0;
    for (const route of this.postRoutes.values()) {
      for (let i = 0; i < route.length; i += 2) {
        if (!this.postMarks[count]) {
          const mark = this.buildMark.clone();
          mark.material = this.buildMark.material.clone();
          mark.material.color.setHex(0x82ffd6);
          mark.renderOrder = 21;
          this.postMarks.push(mark);
          this.scene.add(mark);
        }
        const mark = this.postMarks[count++];
        mark.visible = true;
        mark.scale.setScalar(i + 2 === route.length ? .68 : .24);
        mark.position.set(route[i] + .5, .17, route[i + 1] + .5);
      }
    }
    for (; count < this.postMarks.length; count++) this.postMarks[count].visible = false;
  }

  setPassageRisks(data: Uint32Array): void {
    let count = 0;
    for (let i = 1; i < data.length; i += 5) {
      if (i > 1 && data[i] === data[i - 5]) continue;
      if (!this.riskMarks[count]) {
        const mark = this.buildMark.clone();
        mark.material = this.buildMark.material.clone();
        mark.material.color.setHex(0xff724e);
        mark.renderOrder = 20;
        this.riskMarks.push(mark);
        this.scene.add(mark);
      }
      const mark = this.riskMarks[count++];
      mark.visible = true;
      mark.position.set(data[i + 1] + .5, .15, data[i + 2] + .5);
    }
    for (; count < this.riskMarks.length; count++) this.riskMarks[count].visible = false;
  }

  setStoneSource(tile: TilePos | null): void {
    this.stoneMark.visible = tile !== null;
    if (tile) this.stoneMark.position.set(tile.x + .5, .15, tile.y + .5);
  }

  setStorySite(tile: TilePos | null): void {
    this.storyMark.visible = tile !== null;
    if (tile) this.storyMark.position.set(tile.x + .5, .08, tile.y + .5);
  }

  frameBeaconRoute(): void {
    if (!this.beaconRoute.visible) return;
    const box = new THREE.Box3().setFromObject(this.beaconRoute);
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const space = this.bandSpace();
    this.frameOn(centre.x, centre.z, space ? VIEW_HEIGHT * space / (size + 3) : VIEW_HEIGHT / (size + 16));
  }

  setBeaconRoute(points: Uint32Array): void {
    this.beaconRoute.visible = points.length > 2;
    if (!this.beaconRoute.visible) return;
    const path = [];
    for (let i = 0; i < points.length; i += 2)
      path.push(new THREE.Vector3(points[i] + .5, .15, points[i + 1] + .5));
    this.beaconRoute.geometry.dispose();
    this.beaconRoute.geometry = new THREE.BufferGeometry().setFromPoints(path);
  }

  setBeacon([phase, x, y, , , , stage, u, v]: readonly number[]): void {
    this.lise.visible = (stage > 0 && stage < 6) || stage === 11;
    if (this.lise.visible) this.lise.position.set(u + .5, 0, v + (stage === 5 ? 1.25 : .5));
    this.beacon.visible = phase !== undefined;
    if (!this.beacon.visible) return;
    this.beacon.position.set(x + .5, 0, y + .5);
    this.glass.material.color.setHex(phase === 4 ? 0xfff6a0 : phase < 4 ? 0x94d8e6 : 0x394550);
    this.glow.visible = phase === 4;
  }

  setGathering(point: readonly number[]): void {
    this.gatheringMark.visible = point.length >= 2;
    if (point.length) this.gatheringMark.position.set(point[0] + 0.5, 0.04, point[1] + 0.5);
  }

  private updatePlacementGrid(rect?: TileRect): void {
    const tile = this.hoveredTile;
    this.placementGrid.visible = this.placementActive && (tile !== null || rect !== undefined);
    if (!this.placementGrid.visible) return;
    const x0 = Math.max(0, rect ? Math.min(rect.x0, rect.x1) : tile!.x - 3);
    const z0 = Math.max(0, rect ? Math.min(rect.y0, rect.y1) : tile!.y - 3);
    const x1 = Math.min(this.mapW - 1, rect ? Math.max(rect.x0, rect.x1) : tile!.x + 3);
    const z1 = Math.min(this.mapH - 1, rect ? Math.max(rect.y0, rect.y1) : tile!.y + 3);
    const w = x1 - x0 + 1, h = z1 - z0 + 1;
    this.placementGrid.scale.set(w, 1, h);
    this.placementGrid.position.set((x0 + x1 + 1) / 2, 0.021, (z0 + z1 + 1) / 2);
    this.placementTexture.repeat.set(w, h);
  }

  /** Rectangle de sélection en cours de tracé, ou `null`. */
  setDragRect(rect: TileRect | null, color = 0xffffff): void {
    this.updatePlacementGrid(rect ?? undefined);
    if (!rect) {
      this.dragRect.visible = false;
      return;
    }
    const x0 = Math.min(rect.x0, rect.x1);
    const x1 = Math.max(rect.x0, rect.x1);
    const y0 = Math.min(rect.y0, rect.y1);
    const y1 = Math.max(rect.y0, rect.y1);
    this.dragRect.visible = true;
    (this.dragRect.material as THREE.MeshBasicMaterial).color.setHex(color);
    this.dragRect.scale.set(x1 - x0 + 1, 1, y1 - y0 + 1);
    this.dragRect.position.set((x0 + x1 + 1) / 2, 0.025, (y0 + y1 + 1) / 2);
  }

  /** Case du sol sous le curseur, ou `null` hors carte. */
  pickTile(clientX: number, clientY: number): TilePos | null {
    this.setRayFrom(clientX, clientY);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null;
    const x = Math.floor(hit.x);
    const y = Math.floor(hit.z);
    if (x < 0 || y < 0 || x >= this.mapW || y >= this.mapH) return null;
    return { x, y };
  }

  /** Id du pawn sous le curseur, ou `null`. */
  pickPawn(clientX: number, clientY: number): number | null {
    this.setRayFrom(clientX, clientY);
    const hits = this.raycaster.intersectObjects(this.pawnRoot.children, true);
    for (const h of hits) {
      const id = h.object.userData.pawnId;
      if (typeof id === "number") return id;
    }
    return null;
  }

  private setRayFrom(clientX: number, clientY: number): void {
    const r = this.host.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
  }

  /**
   * Rectangle de la vue caméra projeté sur le sol (case), pour le rectangle
   * de vue de la mini-carte (`Minimap.tsx`) : les quatre coins de l'écran,
   * chacun intersecté avec le plan `y = 0`, puis englobés en un rectangle
   * aligné aux axes. `null` si un coin ne touche pas le sol (caméra
   * quasiment à plat ; ne devrait pas arriver avec l'orbite fixe de ce
   * Renderer, mais on reste défensif). Aucune allocation par appel : coins et
   * vecteurs de calcul sont des constantes de module ou des membres réutilisés.
   */
  viewBounds(): TileRect | null {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [nx, ny] of VIEW_CORNERS) {
      this.viewCornerNdc.set(nx, ny);
      this.raycaster.setFromCamera(this.viewCornerNdc, this.camera);
      if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.viewCornerHit)) return null;
      minX = Math.min(minX, this.viewCornerHit.x);
      maxX = Math.max(maxX, this.viewCornerHit.x);
      minY = Math.min(minY, this.viewCornerHit.z);
      maxY = Math.max(maxY, this.viewCornerHit.z);
    }
    return { x0: minX, y0: minY, x1: maxX, y1: maxY };
  }

  /**
   * Tirages du tout dernier rendu (`renderer.info.render.calls`, partagé
   * entre les deux écrans — `gl.ts`). Compteur du menu Options → Graphismes :
   * l'appelant l'échantillonne à la cadence du HUD, jamais par frame.
   */
  get drawCalls(): number {
    return this.gl.renderer.info.render.calls;
  }

  /** `t` dans `[0, 1)` : 0 minuit, 0.25 lever, 0.5 midi, 0.75 coucher. */
  setTimeOfDay(t: number): void {
    const phi = (t - 0.25) * Math.PI * 2;
    const el = Math.sin(phi);
    const cx = this.mapW / 2;
    const cz = this.mapH / 2;
    const R = Math.max(this.mapW, this.mapH) * 1.5;
    const day = THREE.MathUtils.smoothstep(el, -0.08, 0.3);
    const high = THREE.MathUtils.smoothstep(el, 0.0, 0.6);
    // La nuit, la lumière directionnelle devient une lune haute et bleutée :
    // la scène reste lisible et garde ses ombres.
    const lightEl = THREE.MathUtils.lerp(0.6, Math.max(el, 0.03), day);
    this.sun.shadow.needsUpdate = true;
    this.sun.position.set(cx - Math.cos(phi) * R, lightEl * R, cz + 0.45 * R);
    this.sun.intensity = 0.8 + 1.8 * day;
    this.sun.color
      .setHex(0x7f93c9)
      .lerp(new THREE.Color(0xffa860), day)
      .lerp(new THREE.Color(0xfff4e6), high);

    this.grove.setLight(day);
    this.itemProps.setLight(day);
    this.sky.intensity = 0.72 + 0.61 * day;
    this.sky.color.setHex(0x55679a).lerp(new THREE.Color(0xbfd4ff), day);
    this.sky.groundColor.setHex(0x2b3140).lerp(new THREE.Color(0x6b5a3a), day);
    (this.scene.background as THREE.Color).setHex(0x06080e).lerp(new THREE.Color(0x0b0f14), day);

    // Le mauvais temps assombrit et grise tout, l'orage plus encore.
    if (this.weather !== WEATHER.Clear) {
      const storm = this.weather === WEATHER.Storm;
      this.sun.intensity *= storm ? 0.4 : 0.6;
      this.sky.intensity *= storm ? 0.6 : 0.75;
      (this.scene.background as THREE.Color).lerp(OVERCAST, storm ? 0.5 : 0.35);
    }
  }

  /**
   * Recadre la caméra. Le tampon de rendu, lui, est retaillé par `gl.ts`, qui
   * appelle ensuite cette méthode avec la taille retenue — d'où les arguments
   * optionnels : sans eux, on remesure le conteneur.
   */
  resize(width?: number, height?: number): void {
    const w = width ?? this.host.clientWidth;
    const h = height ?? this.host.clientHeight;
    const aspect = (w || 1) / (h || 1);
    this.viewportWidth = w || 1;
    this.viewportHeight = h || 1;
    this.camera.left = (-VIEW_HEIGHT * aspect) / 2;
    this.camera.right = (VIEW_HEIGHT * aspect) / 2;
    this.camera.top = VIEW_HEIGHT / 2;
    this.camera.bottom = -VIEW_HEIGHT / 2;
    this.camera.updateProjectionMatrix();
  }

  render(dtSeconds: number): void {
    // Le canevas partagé est chez l'écran Monde (visée d'une caravane), ou le
    // contexte est perdu : ni l'un ni l'autre ne se dessinent par-dessus.
    if (this.gl.contextLost || this.gl.container !== this.host) return;
    this.clock += dtSeconds;
    this.updateWeather(dtSeconds);
    if (this.fireActive) this.updateFire();
    if (Math.abs(this.targetAzimuth - this.azimuth) > 1e-4) {
      this.azimuth += (this.targetAzimuth - this.azimuth) * 0.18;
      if (Math.abs(this.targetAzimuth - this.azimuth) < 1e-3) this.azimuth = this.targetAzimuth;
      this.applyCameraOrbit();
    } else {
      this.controls.update();
    }
    this.itemProps.setPixelSize(VIEW_HEIGHT / (this.camera.zoom * this.viewportHeight));
    this.gl.renderer.render(this.scene, this.camera);
  }

  /**
   * Contexte restauré (`gl.ts`) : Three.js réenvoie de lui-même géométries et
   * matériaux, mais les textures qu'on peint à la main (sol, grille de pose,
   * étiquettes de nom) doivent être remarquées comme à recharger.
   */
  private onContextRestored(): void {
    this.groundTexture.needsUpdate = true;
    this.sun.shadow.needsUpdate = true;
    this.placementTexture.needsUpdate = true;
    for (const texture of this.nameTextures.values()) texture.needsUpdate = true;
  }

  /**
   * Rend tout ce que cet écran a mis sur le GPU — et **rien d'autre** : le
   * `WebGLRenderer` et son canevas sont partagés avec l'écran Monde (`gl.ts`),
   * les détruire coûterait le contexte de l'onglet.
   */
  dispose(): void {
    for (const off of this.offGl) off();
    this.offGl.length = 0;
    this.stoneMark.material.dispose();
    this.controls.dispose();
    this.mapLights.length = 0;
    this.overlayMeshes.length = 0;
    this.indoorMeshes.length = 0;
    this.heatMeshes.length = 0;
    this.fireMeshes.length = 0;
    this.selectionRings.length = 0;
    this.selectedIds.clear();
    // Toute la scène d'un coup : colons, pluie, calques, chantiers, lumières.
    disposeTree(this.scene);
    this.scene.clear();
    this.pawns.clear();
    this.markers.clear();
    this.portraits.dispose();
    this.structures.dispose();
    this.grove.dispose();
    this.featureProps.dispose();
    this.floorProps.dispose();
    this.itemProps.dispose();
    this.blueprintProps.dispose();
    this.props.dispose();
    this.stockHatch.dispose();
    this.cropHatch.dispose();
    this.groundTexture.dispose();
    this.placementTexture.dispose();
    for (const texture of this.nameTextures.values()) texture.dispose();
    this.nameTextures.clear();
  }
}
