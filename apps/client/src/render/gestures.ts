import * as THREE from "three";
import { Model } from "./props";

export const PAWN_FLAGS = { MOVING: 1, SLEEPING: 2, WORKING: 4, STARVING: 8, CARRYING: 16, DOWNED: 32 } as const;

export function gesture(job: number, flags: number, meal: boolean) {
  if (flags & PAWN_FLAGS.DOWNED) return "À terre";
  if (flags & PAWN_FLAGS.SLEEPING) return "Dort";
  if (flags & PAWN_FLAGS.CARRYING) return "Porte";
  if (meal) return "Mange";
  if (flags & PAWN_FLAGS.MOVING) return "Marche";
  switch (job) {
    case 2: return "Coupe";
    case 3: return "Mine";
    case 6: return "Mange";
    case 9: return "Construit";
    case 12: return "Combat";
    case 44: return "Observe";
    case 32: return "Secourt Milo";
    default: return "";
  }
}

type Action = ReturnType<typeof gesture>;

function tool(action: Action) {
  const m = new Model();
  if (action === "Mange") {
    m.stone(0, 0, 0, 0.095, 0.082, 0.11, 0xffb64c);
  } else m.rod(0, 0.14, 0, 0.031, 0.53, 0xe7a757);
  if (action === "Mine") {
    m.add(new THREE.TorusGeometry(0.35, 0.043, 5, 8, 1.65)
      .rotateZ(0.75).rotateY(Math.PI / 2), 0x9dbac9, 0, 0.04, 0);
  } else if (action === "Coupe") {
    m.add(new THREE.CylinderGeometry(0.135, 0.06, 0.2, 4)
      .scale(0.42, 1, 1).rotateX(Math.PI / 2), 0xd7e9ef, 0, 0.32, 0.07);
    m.box(0.07, 0.26, 0.028, 0xffffff, 0, 0.32, 0.17);
  } else if (action === "Construit") {
    m.box(0.14, 0.15, 0.32, 0xc98b47, 0, 0.33, 0);
    m.box(0.15, 0.16, 0.085, 0x495567, 0, 0.33, 0);
  }
  return new THREE.Mesh(m.finish(), new THREE.MeshLambertMaterial({ vertexColors: true }));
}

/** Chaque membre pivote à l'épaule ou à la hanche. Le temps s'arrête en pause. */
export class Gestures {
  private hunger?: number;
  private mealUntil = -1;
  private tools = new Map<Action, THREE.Mesh>();
  private held?: THREE.Mesh;

  constructor(private readonly limbs: THREE.Mesh[], private readonly id: number) {
    for (const [i, limb] of limbs.entries()) {
      const length = i < 2 ? 0.15 : 0.14;
      limb.geometry.translate(0, -length, 0);
      limb.position.y += length;
      // Les petits membres ne doivent pas invalider la carte d'ombres à chaque geste.
      limb.castShadow = false;
    }
  }

  /** Deux parties peuvent réutiliser un identifiant sans partager les repas. */
  resetMeal() {
    this.hunger = undefined;
    this.mealUntil = -1;
  }

  update(time: number, job: number, flags: number, hunger: number, carry: THREE.Mesh, weapon?: THREE.Object3D) {
    // Manger peut commencer et finir entre deux images du Worker.
    if (this.hunger !== undefined && hunger > this.hunger) this.mealUntil = time + 0.85;
    this.hunger = hunger;
    const action = gesture(job, flags, time < this.mealUntil);
    const [left, right, arm, hand] = this.limbs;
    const phase = time * 10 + this.id * 2.4;
    const stride = flags & PAWN_FLAGS.MOVING ? Math.sin(phase) * 0.68 : 0;
    left.rotation.x = stride;
    right.rotation.x = -stride;
    arm.rotation.x = -stride;
    hand.rotation.x = stride;
    const hit = Math.pow(0.5 + 0.5 * Math.sin(phase * 0.8), 3);
    const usingTool = action === "Coupe" || action === "Mine" || action === "Construit";
    if (this.held) this.held.visible = false;
    if (usingTool || action === "Mange") {
      let mesh = this.tools.get(action);
      if (!mesh) {
        mesh = tool(action);
        mesh.userData.pawnId = this.id;
        this.tools.set(action, mesh);
        hand.parent!.add(mesh);
      }
      this.held = mesh;
      mesh.visible = true;
      if (action === "Mange") {
        hand.rotation.x = -2.05 - 0.52 * Math.cos(phase);
        arm.rotation.x = -1.25;
        mesh.position.set(0.13, 0.59 - 0.26 * Math.cos(hand.rotation.x), 0.03 - 0.28 * Math.sin(hand.rotation.x));
      } else {
        const swing = action === "Construit" ? 0.75 : action === "Mine" ? 1.6 : 1.25;
        hand.rotation.x = -1.35 - swing * (1 - hit);
        arm.rotation.x = -0.5 - hit;
        mesh.rotation.x = 2.95 + hand.rotation.x;
        mesh.rotation.z = action === "Coupe" ? -0.78 * (1 - hit) : -0.18;
        mesh.position.set(0.23, 0.59 - 0.28 * Math.cos(hand.rotation.x), 0.03 - 0.28 * Math.sin(hand.rotation.x));
      }
    } else if (action === "Porte") {
      carry.position.y = 0.43 + 0.04 * Math.abs(stride);
      arm.rotation.x = hand.rotation.x = -1.22 - 0.1 * Math.abs(stride);
    } else if (action === "Observe") {
      hand.rotation.x = -2.35 + Math.cos(time * 2 + this.id) * .28;
      arm.rotation.x = -.35;
    } else if (action === "Secourt Milo") {
      const wrap = Math.sin(phase * 0.45) * 0.29;
      arm.rotation.x = -1.12 + wrap;
      hand.rotation.x = -1.12 - wrap;
    } else if (action === "Combat") {
      hand.rotation.x = -0.45 - hit * 1.23;
      arm.rotation.x = -1.15;
    } else if (action === "Dort") {
      arm.rotation.x = hand.rotation.x = -0.68 + Math.sin(phase * 0.28) * 0.12;
    }
    if (weapon) {
      weapon.visible = action !== "Observe" && !usingTool && action !== "Secourt Milo" && action !== "Porte" && action !== "Mange" && action !== "Dort";
      weapon.rotation.x = action === "Combat" ? 1.52 * hit : 0;
      weapon.position.z = action === "Combat" ? 0.12 + hit * 0.24 : 0.06;
    }
    return action;
  }
}
