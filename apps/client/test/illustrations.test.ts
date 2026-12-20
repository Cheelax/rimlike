import { expect, it } from "vitest";
import { portraitIndex, structureGeometry } from "../src/render/illustrations";
import { FEATURE } from "../src/render/terrain";

it("conserve le profil des trois espèces y compris pour le bétail", () => {
  expect([0, 1, 2].map(s => portraitIndex(1, false, false, s))).toEqual([9, 10, 11]);
  expect(portraitIndex(1, true, false)).toBe(6);
  expect(portraitIndex(1, false, true)).toBe(8);
  for (let id = 1; id < 25; id++) expect(portraitIndex(id, false, false)).not.toBe(6);
});

it("chaque structure reste dans sa case et dans son motif de la planche", () => {
  for (let f: number = FEATURE.WallWood; f <= FEATURE.Forge; f++) {
    if (f === FEATURE.OreRock) continue;
    const g = structureGeometry(f);
    const uv = g.attributes.uv;
    for (let j = 0; j < uv.count; j++) {
      expect(Math.floor(uv.getX(j) * 4) + 4 * (3 - Math.floor(uv.getY(j) * 4))).toBe(f - FEATURE.WallWood);
    }
    g.computeBoundingBox();
    expect(g.boundingBox!.max.x).toBeLessThanOrEqual(0.5);
    expect(g.boundingBox!.max.z).toBeLessThanOrEqual(0.5);
    g.dispose();
  }
});
