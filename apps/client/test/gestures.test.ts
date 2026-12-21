import { expect, it } from "vitest";
import * as THREE from "three";
import { gesture, Gestures, PAWN_FLAGS as F } from "../src/render/gestures";

it("distingue les déplacements des gestes sur place", () => {
  for (const [job, name] of [[2, "Coupe"], [3, "Mine"], [9, "Construit"], [12, "Combat"], [32, "Secourt Milo"], [6, "Mange"]] as const) {
    expect(gesture(job, F.MOVING, false)).toBe("Marche");
    expect(gesture(job, 0, false)).toBe(name);
  }
  expect(gesture(5, F.MOVING | F.CARRYING, false)).toBe("Porte");
  expect(gesture(7, F.SLEEPING, true)).toBe("Dort");
  expect(gesture(12, F.DOWNED, true)).toBe("À terre");
});

it("anime les membres, réutilise les outils et prolonge le repas entre deux images", () => {
  const group = new THREE.Group();
  const limbs = Array.from({ length: 4 }, () => new THREE.Mesh(new THREE.BoxGeometry()));
  group.add(...limbs);
  const rig = new Gestures(limbs, 1);
  const carry = new THREE.Mesh();
  rig.update(0, 2, F.WORKING, 200, carry);
  const angle = limbs[3].rotation.x;
  rig.update(0.3, 2, F.WORKING, 199, carry);
  expect(limbs[3].rotation.x).not.toBe(angle);
  expect(group.children).toHaveLength(5);
  expect(rig.update(0.4, 0, 0, 900, carry)).toBe("Mange");
  expect(group.children[4].visible).toBe(false);
  expect(rig.update(0.9, 0, 0, 900, carry)).toBe("Mange");
  expect(rig.update(1.3, 0, 0, 899, carry)).toBe("");
  expect(limbs[3].rotation.x).toBe(0);
  expect(group.children[5].visible).toBe(false);
});

it("oublie le repas et la faim du colon précédent au chargement en pause", () => {
  const limbs = Array.from({ length: 4 }, () => new THREE.Mesh(new THREE.BoxGeometry()));
  new THREE.Group().add(...limbs);
  const rig = new Gestures(limbs, 1);
  const carry = new THREE.Mesh();
  rig.update(0, 0, 0, 200, carry);
  expect(rig.update(0, 0, 0, 700, carry)).toBe("Mange");
  rig.resetMeal();
  expect(rig.update(0, 0, 0, 950, carry)).toBe("");
  expect(rig.update(0, 0, 0, 990, carry)).toBe("Mange");
});
