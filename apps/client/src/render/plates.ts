import * as THREE from "three";

/** Coordonnées en cases. L'ancre 0,5 centre la vignette sur la case. */
export interface Plate {
  x: number;
  z: number;
  index: number;
  size: number;
  anchor?: number;
}

/** Une planche illustrée par couche, une seule passe quel que soit le nombre de motifs.
 * Le sommet suit la caméra, le pied reste au point de contact avec le sol. */
export class Plates {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly texture: THREE.Texture;
  private capacity = 0;

  constructor(url: string, columns: number, rows: number) {
    this.texture = new THREE.TextureLoader().load(url);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.ShaderMaterial({
      uniforms: {
        sheet: { value: this.texture },
        grid: { value: new THREE.Vector2(columns, rows) },
        light: { value: new THREE.Color() },
      },
      vertexShader: `
        attribute vec4 placement;
        attribute float motif;
        uniform vec2 grid;
        varying vec2 coord;
        void main() {
          vec2 cell = vec2(mod(motif, grid.x), grid.y - 1.0 - floor(motif / grid.x));
          coord = (cell + uv * 0.99 + 0.005) / grid;
          vec4 foot = modelViewMatrix * vec4(placement.x, 0.04, placement.y, 1.);
          foot.xy += vec2(position.x, uv.y - placement.w) * placement.z;
          // Le bas s'étend sur le sol vers la caméra (inclinaison de 55°).
          // Sans cette correction, le test de profondeur coupe les racines.
          foot.z += max(placement.w - uv.y, 0.) * placement.z * 0.701;
          gl_Position = projectionMatrix * foot;
        }`,
      fragmentShader: `
        uniform sampler2D sheet;
        uniform vec3 light;
        varying vec2 coord;
        void main() {
          vec4 paint = texture2D(sheet, coord);
          if (paint.a < 0.03) discard;
          gl_FragColor = vec4(paint.rgb * light, paint.a);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 0.5;
    this.mesh.visible = false;
  }

  sync(entries: readonly Plate[]): void {
    this.mesh.visible = entries.length > 0;
    if (!entries.length) return;
    if (this.capacity < entries.length) {
      this.capacity = THREE.MathUtils.ceilPowerOfTwo(entries.length);
      const geometry = new THREE.InstancedBufferGeometry();
      const plane = new THREE.PlaneGeometry(1, 1);
      geometry.setIndex(plane.index);
      geometry.setAttribute("position", plane.attributes.position);
      geometry.setAttribute("uv", plane.attributes.uv);
      geometry.setAttribute("placement", new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 4), 4));
      geometry.setAttribute("motif", new THREE.InstancedBufferAttribute(new Float32Array(this.capacity), 1));
      this.mesh.geometry.dispose();
      this.mesh.geometry = geometry;
    }
    const { placement, motif } = this.mesh.geometry.attributes;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      placement.setXYZW(i, e.x, e.z, e.size, e.anchor ?? 0.5);
      motif.setX(i, e.index);
    }
    placement.needsUpdate = motif.needsUpdate = true;
    this.mesh.geometry.instanceCount = entries.length;
  }

  setLight(day: number): void {
    (this.mesh.material.uniforms.light.value as THREE.Color).setRGB(0.28 + day * 0.72, 0.38 + day * 0.62, 0.61 + day * 0.39);
  }

  dispose(): void {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
