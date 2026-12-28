/** Vrai `Renderer` sans contexte WebGL : les personnages d'un tampon, dessinés comme en jeu. */
import * as THREE from "three";
import { overlaps, type Rect, START_ZOOM } from "../src/framing";
import { NOTE_HEIGHT, NOTE_WIDTH } from "../src/render/annotations";
import { PAWN_FLAGS, Renderer } from "../src/render/Renderer";

export interface Being { readonly id: number; readonly faction: number; readonly species?: number; readonly x?: number; readonly z?: number; readonly flags?: number; readonly mark?: number }
interface View { group: THREE.Group; animal: boolean; hostile: boolean; portraitIndex: number; belt?: THREE.Mesh; baseColor: THREE.Color; bodyMat: THREE.Material; carry: THREE.Mesh; collar: THREE.Mesh; huntMarker: THREE.Mesh; pack: THREE.Mesh; nameSprite: THREE.Sprite; portrait: THREE.Sprite; side?: string }

export const pawns = (all: readonly Being[]) => Int32Array.from(all.flatMap(({ id, faction, x = 60, z = 60, flags = 0 }) => [id, x * 256, z * 256, flags, 500, 500, 500, 0, flags & PAWN_FLAGS.CARRYING ? 0 : -1, 1, faction, 1000]));
export const animals = (all: readonly Being[]) => Int32Array.from(all.flatMap(({ id, species, mark = 0 }) => species === undefined ? [] : [id, species, mark]));

export function open(width = 1440, height = 900, blocked: readonly Rect[] = []) {
  const camera = new THREE.OrthographicCamera(-24 * width / height, 24 * width / height, 24, -24, 0.1, 2000);
  camera.zoom = START_ZOOM;
  camera.updateProjectionMatrix();
  const regions = new Map<string, THREE.Texture>(), crate = new THREE.BoxGeometry(), common = new THREE.MeshLambertMaterial();
  const target = new THREE.Vector3(), root = new THREE.Group(), views = new Map<number, View>(), markers = new Map<number, THREE.Mesh>();
  const color = () => new THREE.MeshBasicMaterial(), markerMaterials = { colony: color(), raider: color(), trader: color(), animal: color() };
  const markerGeometry = new THREE.RingGeometry(), rings: THREE.Mesh[] = [];
  const renderer = Object.assign(Object.create(Renderer.prototype), {
    camera, viewportWidth: width, viewportHeight: height, azimuth: 0, targetAzimuth: 0, controls: { target, update: () => {} }, clearBand: () => null, blocked, observed: null, clock: 0,
    names: {}, nameTexture: () => null, nameTextures: new Map(), notePoint: new THREE.Vector3(), pawns: views, pawnRoot: root, markers, markerGeometry, markerMaterials,
    portraits: { region: (index: number, left = false) => {
      const key = `${index}:${left}`;
      if (!regions.has(key)) regions.set(key, new THREE.Texture());
      return regions.get(key)!;
    } },
    props: { geometry: () => crate, material: common }, sun: { shadow: {} }, starData: [], lesson: [], weaponByPawn: new Map(), apparelByPawn: new Map(), animalByPawn: new Map(), apparelColor: new THREE.Color(),
    scene: new THREE.Scene(), selectedIds: new Set(), selectionRings: rings, selectionRingGeometry: new THREE.RingGeometry(), selectionRingMaterial: color(), workMarks: [], sites: new Set(),
  }) as Renderer;
  renderer.focusOn(60, 60);
  camera.updateMatrixWorld();
  /** Une image, dans l'ordre d'`App.tsx`. */
  const draw = (cur: Int32Array, fauna: Int32Array, prev: Int32Array | null = null, alpha = 1) => {
    const wild = new Set(Array.from(fauna).filter((_, i) => i % 3 === 0));
    renderer.setNames(Object.fromEntries(Array.from(cur).filter((_, i) => i % 12 === 0).map((id) => [id, wild.has(id) ? "" : "N" + id])));
    renderer.setAnimals(fauna);
    (renderer as unknown as { clock: number }).clock += 1 / 60;
    renderer.syncPawns(cur, prev, alpha, 0);
  };
  return { renderer, camera, views, markers, markerMaterials, root, rings, target, crate, common, markerGeometry, draw, show: (...all: Being[]) => draw(pawns(all), animals(all)) };
}

/** Têtes et noms tels que dessinés à l'écran : `names` donne la place de chaque nom, `hidden` les têtes qu'un nom couvre. */
export function read({ renderer, camera, views }: ReturnType<typeof open>) {
  const { viewportWidth: width, viewportHeight: height } = renderer as unknown as { viewportWidth: number; viewportHeight: number }, px = camera.zoom * height / 48;
  const names = new Map<number, string>(), faces: { id: number; box: Rect }[] = [], notes: { id: number; box: Rect }[] = [];
  for (const [id, view] of views) {
    if (view.animal) continue;
    const at = ({ position }: THREE.Object3D) => {
      const p = position.clone().applyEuler(view.group.rotation).add(view.group.position).project(camera);
      return [(1 + p.x) * width / 2, (1 - p.y) * height / 2] as const;
    };
    const [u, v] = at(view.portrait), note = view.nameSprite;
    // L'image d'une tête fait 0,61 case ; son dessin, une demi-case.
    faces.push({ id, box: { x: u - px / 4, y: v - px / 4, width: px / 2, height: px / 2 } });
    if (!note.visible) continue;
    const [x, y] = at(note);
    names.set(id, view.side!);
    // Le cartouche n'occupe que 104 × 40 px de l'image de l'étiquette, comme `paintNote`.
    notes.push({ id, box: { x: x - note.center.x * NOTE_WIDTH + (view.side!.startsWith("left") ? 1 : 37), y: y - (1 - note.center.y) * NOTE_HEIGHT + (view.side!.endsWith("Below") ? 35 : 0), width: 104, height: 40 } });
  }
  return { names, notes, faces, hidden: faces.filter((face) => notes.some((n) => n.id !== face.id && overlaps(n.box, face.box))).map(({ id }) => id) };
}
