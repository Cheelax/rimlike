import { expect, it } from "vitest";
import { stackPlates } from "../src/render/stacks";
import { ITEM_NAMES } from "../src/render/terrain";

it("associe chaque genre à sa vignette et dessine la quantité de droite à gauche", () => {
  expect(ITEM_NAMES).toHaveLength(19);
  for (let kind = 0; kind < ITEM_NAMES.length; kind++) {
    const plates = stackPlates(Int32Array.of(42, kind, 70, 5, 9), 128);
    expect(plates.map(p => p.index)).toEqual([kind, 20, 27]);
    expect(plates.map(p => p.digit)).toEqual([undefined, 0, 1]);
    expect(plates.every(p => p.x === 5.5 && p.z === 9.5)).toBe(true);
  }
});

it("sépare même deux piles identiques sans déborder sur leurs voisines", () => {
  const plates = stackPlates(Int32Array.of(0, 1, 1, 0, 0, 1, 1, 1, 0, 0, 2, 1, 1, 1, 0), 2);
  expect(plates.filter(p => p.digit === undefined).map(p => [p.x, p.size])).toEqual([[0.25, 0.5], [0.75, 0.5], [1.5, 1]]);
  expect(stackPlates(new Int32Array(), 2)).toEqual([]);
});
