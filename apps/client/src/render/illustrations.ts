import * as THREE from "three";
import { FEATURE } from "./terrain";
import workshopUrl from "./workshop.webp";
import portraitsUrl from "./portraits.webp";

/** Les humains occupent les deux premiers rangs et le marchand ouvre le dernier. */
export function portraitIndex(id: number, hostile: boolean, trader: boolean, species?: number): number {
  if (species !== undefined) return 9 + species;
  if (hostile) return 6;
  if (trader) return 8;
  return id % 7 === 0 ? 7 : id % 6;
}

export class Portraits {
  private sheet = new THREE.TextureLoader().load(portraitsUrl, () => {
    // Une partie peut démarrer avant la fin du téléchargement de la planche.
    for (const texture of this.regions.values()) texture.needsUpdate = true;
  });
  private regions = new Map<number, THREE.Texture>();

  /** Les deux profils utilisent les mêmes pixels, seul le sens de lecture change. */
  region(index: number, left = false): THREE.Texture {
    const key = index * 2 + Number(left);
    let region = this.regions.get(key);
    if (!region) {
      region = this.sheet.clone();
      region.colorSpace = THREE.SRGBColorSpace;
      region.repeat.set((left ? -1 : 1) / 4, 1 / 3);
      region.offset.set((index % 4 + Number(left)) / 4, (2 - Math.floor(index / 4)) / 3);
      this.regions.set(key, region);
    }
    return region;
  }

  dispose(): void {
    this.sheet.dispose();
    for (const texture of this.regions.values()) texture.dispose();
  }
}

/** Les motifs suivent Feature 5 à 20, sauf le minerai (19, planche du paysage).
 * Conserver le volume des murs et des portes pour leurs ombres et leur orientation. */
export function structureGeometry(feature: number): THREE.BufferGeometry {
  const tile = feature - FEATURE.WallWood;
  const wall = feature === FEATURE.WallWood || feature === FEATURE.WallStone;
  const door = feature === FEATURE.DoorWood || feature === FEATURE.DoorStone;
  const height = wall ? 0.46 : door ? 0.41 : 0.06;
  const geometry = wall || door
    ? new THREE.BoxGeometry(1, height, door ? 0.71 : 1).translate(0, height / 2, 0)
    : new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, height, 0);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (tile % 4 + 0.01 + 0.98 * uv.getX(i)) / 4,
      (3 - Math.floor(tile / 4) + 0.01 + 0.98 * uv.getY(i)) / 4);
  }
  return geometry;
}

export class Structures {
  private sheet = new THREE.TextureLoader().load(workshopUrl);
  private geometries = new Map<string, THREE.BufferGeometry>();
  readonly material = new THREE.MeshLambertMaterial({ map: this.sheet, alphaTest: 0.35 });

  constructor() {
    this.sheet.colorSpace = THREE.SRGBColorSpace;
  }

  geometry(key: string): THREE.BufferGeometry {
    let geometry = this.geometries.get(key);
    if (!geometry) {
      geometry = structureGeometry(Number(key.split(":")[1]));
      this.geometries.set(key, geometry);
    }
    return geometry;
  }

  dispose(): void {
    this.sheet.dispose();
    this.material.dispose();
    for (const g of this.geometries.values()) g.dispose();
  }
}
