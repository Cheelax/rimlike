import * as THREE from "three";

/** Coordonnées en cases. L'ancre 0,5 centre la vignette sur la case. */
export interface Plate {
  x: number;
  z: number;
  index: number;
  size: number;
  anchor?: number;
  /** Rang du chiffre en partant de la droite, absent pour une illustration. */
  digit?: number;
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
        pixel: { value: 0 },
        grid: { value: new THREE.Vector2(columns, rows) },
        light: { value: new THREE.Color() },
      },
      vertexShader: `
        attribute vec4 placement;
        attribute vec2 motif;
        uniform float pixel;
        varying float digit;
        uniform vec2 grid;
        varying vec2 coord;
        void main() {
          vec2 cell = vec2(mod(motif.x, grid.x), grid.y - 1.0 - floor(motif.x / grid.x));
          coord = (cell + uv * 0.99 + 0.005) / grid;
          vec4 foot = modelViewMatrix * vec4(placement.x, 0.04, placement.y, 1.);
          digit = motif.y;
          vec2 offset = vec2(position.x, uv.y - placement.w) * placement.z;
          if (digit >= 0.) {
            // Le chiffre reste lisible au dézoom sans déborder sur la pile voisine.
            float size = clamp(19. * pixel, 0.22 * placement.z, 0.62 * placement.z);
            offset = vec2(0.44, -0.37) * placement.z +
                     (position.xy + vec2(-0.25 - digit * 0.48, 0.33)) * size;
          }
          foot.xy += offset;
          // Le bas s'étend sur le sol vers la caméra (inclinaison de 55°).
          // Sans cette correction, le test de profondeur coupe les racines.
          foot.z += max(-offset.y, 0.) * 0.701;
          gl_Position = projectionMatrix * foot;
        }`,
      fragmentShader: `
        uniform sampler2D sheet;
        uniform vec3 light;
        varying float digit;
        varying vec2 coord;
        void main() {
          vec4 paint = texture2D(sheet, coord);
          if (paint.a < 0.03) discard;
          gl_FragColor = vec4(paint.rgb * (digit < 0. ? light : vec3(1.)), paint.a);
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
      geometry.setAttribute("motif", new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 2), 2));
      this.mesh.geometry.dispose();
      this.mesh.geometry = geometry;
    }
    const { placement, motif } = this.mesh.geometry.attributes;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      placement.setXYZW(i, e.x, e.z, e.size, e.anchor ?? 0.5);
      motif.setXY(i, e.index, e.digit ?? -1);
    }
    placement.needsUpdate = motif.needsUpdate = true;
    this.mesh.geometry.instanceCount = entries.length;
  }

  setPixelSize(units: number): void {
    this.mesh.material.uniforms.pixel.value = units;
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
