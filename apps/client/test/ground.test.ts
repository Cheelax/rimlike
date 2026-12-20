import { expect, it } from "vitest";
import { Texture } from "three";
import { Ground, soilRegion } from "../src/render/ground";
import { TERRAIN } from "../src/render/terrain";

it("réserve les motifs aquatiques aux deux profondeurs et réagit aux changements de case", () => {
  const ground = new Ground(2, 1, new Texture());
  const indoor = new Uint8Array(2);
  ground.update(false, indoor, Uint8Array.of(TERRAIN.Grass, TERRAIN.ShallowWater));
  const region = ground.mesh.geometry.attributes.region;
  expect(region.getX(0)).not.toBe(region.getX(1));
  expect(region.getX(1)).toBe(soilRegion(TERRAIN.DeepWater));
  ground.update(false, indoor, Uint8Array.of(TERRAIN.Dirt, TERRAIN.WoodFloor));
  expect(region.getX(0)).toBe(soilRegion(TERRAIN.Dirt));
  expect(region.getX(1)).toBe(soilRegion(TERRAIN.WoodFloor));
});

it("conserve les tampons quand seul le décor change et cumule deux éditions avant le dessin", () => {
  const ground = new Ground(3, 1, new Texture());
  const indoor = new Uint8Array(3);
  const tiles = new Uint8Array(3).fill(TERRAIN.Grass);
  ground.update(false, indoor, tiles);
  const { instanceColor, instanceMatrix } = ground.mesh;
  instanceColor!.clearUpdateRanges();
  instanceMatrix.clearUpdateRanges();
  expect(ground.update(false, indoor, tiles.slice())).toBe(false);
  expect(instanceColor!.updateRanges).toEqual([]);
  const next = tiles.slice();
  next[1] = TERRAIN.WoodFloor;
  ground.update(false, indoor, next);
  expect(ground.details).toHaveLength(1);
  const end = next.slice();
  end[2] = TERRAIN.DeepWater;
  ground.update(false, indoor, end);
  expect(instanceColor!.updateRanges).toEqual([{ start: 3, count: 3 }, { start: 6, count: 3 }]);
  expect(instanceMatrix.updateRanges).toEqual([{ start: 32, count: 16 }]);
  expect(instanceMatrix.array[45]).toBeCloseTo(-0.12);
});

it("retrouve le même rendu après enneigement, modification intérieure et dégel", () => {
  const ground = new Ground(2, 1, new Texture());
  const indoor = Uint8Array.of(0, 1);
  const tiles = Uint8Array.of(TERRAIN.StoneFloor, TERRAIN.StoneFloor);
  ground.update(false, indoor, tiles);
  const colors = ground.mesh.instanceColor!.array.slice();
  ground.update(true, indoor);
  expect(ground.mesh.instanceColor!.array.slice(0, 3)).not.toEqual(colors.slice(0, 3));
  expect(ground.mesh.instanceColor!.array.slice(3)).toEqual(colors.slice(3));
  indoor[0] = 1;
  ground.update(true, indoor);
  expect(ground.mesh.instanceColor!.array).toEqual(colors);
  ground.update(false, indoor);
  expect(ground.mesh.instanceColor!.array).toEqual(colors);
});
