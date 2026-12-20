import * as THREE from "three";
import { TERRAIN, TERRAIN_COLORS } from "./terrain";
import { visualSeed, type PropInstance } from "./props";

/** Quatre carrés de huit cases dans la texture. La terre battue représente
 * exclusivement le terrain Dirt, jamais un itinéraire inventé par le client. */
export function soilRegion(tile: number): number {
  if (tile === TERRAIN.Grass) return 0;
  if (tile === TERRAIN.DeepWater || tile === TERRAIN.ShallowWater) return 1;
  if (tile === TERRAIN.Sand || tile === TERRAIN.Dirt || tile === TERRAIN.Gravel) return 2;
  return 3;
}

const WHITE = new THREE.Color(0xffffff);

function elevation(tile: number): number {
  return tile === TERRAIN.DeepWater ? -0.12 : tile === TERRAIN.ShallowWater ? -0.06 : 0;
}

/** Une instance par case, à indice stable tant que les dimensions restent les mêmes. */
export class Ground {
  readonly mesh: THREE.InstancedMesh;
  readonly details: PropInstance[] = [];
  private tiles: Uint8Array = new Uint8Array();
  private readonly matrix = new THREE.Matrix4();
  private readonly color = new THREE.Color();

  constructor(readonly width: number, height: number, texture: THREE.Texture) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ map: texture }), width * height,
    );
    const material = this.mesh.material as THREE.MeshLambertMaterial;
    // Un seul échantillon de texture. La position de la case prolonge le
    // motif sur ses voisines, même après rotation de la caméra.
    this.mesh.geometry.setAttribute("region", new THREE.InstancedBufferAttribute(new Float32Array(width * height), 1));
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = "attribute float region;\n" + shader.vertexShader.replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
         vec2 origin = vec2(mod(region, 2.), 1. - floor(region / 2.));
         vec2 tile = mod(floor(instanceMatrix[3].xz), 8.);
         vMapUv = (origin + (vec2(tile.x, 7. - tile.y) + uv) / 8.) * 0.5;`,
      );
    };
    this.mesh.receiveShadow = true;
    // Englobe aussi les fonds marins. Évite de réunir 16 384 sphères au premier dessin.
    this.mesh.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(width / 2, 0, height / 2), Math.hypot(width / 2, height / 2, 0.12),
    );
  }

  /** Le Worker livre des copies immuables. Sans nouveau terrain, seule la neige change. */
  update(snow: boolean, indoor: Uint8Array, tiles = this.tiles): boolean {
    const recolor = tiles === this.tiles;
    let first = tiles.length, last = -1;
    let moved = false;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i], previous = this.tiles[i];
      if (!recolor && t === previous) continue;
      first = Math.min(first, i);
      last = i;
      const x = i % this.width, z = Math.floor(i / this.width);
      if (previous === undefined || elevation(t) !== elevation(previous)) {
        this.mesh.setMatrixAt(i, this.matrix.makeTranslation(x + 0.5, elevation(t), z + 0.5));
        moved = true;
      }
      if (!recolor) this.mesh.geometry.attributes.region.setX(i, soilRegion(t));
      this.color.setHex(TERRAIN_COLORS[t] ?? 0xff00ff);
      this.color.multiplyScalar(0.985 + visualSeed(x, z) % 4 / 100);
      if (snow && !indoor[i]) this.color.lerp(WHITE, 0.6);
      this.mesh.setColorAt(i, this.color);
    }
    if (last < 0) return false;
    // Une plage par message, même si plusieurs changements précèdent le dessin.
    // Au premier dessin, Three.js transfère déjà tous les tampons.
    if (this.tiles.length) {
      if (!recolor) markRange(this.mesh.geometry.attributes.region as THREE.BufferAttribute, first, last);
      if (moved) markRange(this.mesh.instanceMatrix, first, last);
      markRange(this.mesh.instanceColor!, first, last);
    }
    if (!recolor) {
      this.tiles = tiles;
      this.details.length = 0;
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        if (t === TERRAIN.WoodFloor || t === TERRAIN.StoneFloor) {
          this.details.push({ key: `floor:${t}`, x: i % this.width + 0.5, z: Math.floor(i / this.width) + 0.5 });
        }
      }
    }
    return true;
  }
}

function markRange(attribute: THREE.BufferAttribute, first: number, last: number): void {
  attribute.addUpdateRange(first * attribute.itemSize, (last - first + 1) * attribute.itemSize);
  attribute.needsUpdate = true;
}
