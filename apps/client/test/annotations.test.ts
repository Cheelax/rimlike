import { expect, it } from "vitest";
import { placeNote } from "../src/render/annotations";

it("évite les bords et déplace les étiquettes qui se chevauchent", () => {
  const used: { x: number; y: number }[] = [];
  const place = () => placeNote(320, 300, 800, 600, used);
  expect([place(), place(), place(), place(), place()]).toEqual(["left", "right", "leftBelow", "rightBelow", null]);
  expect(placeNote(17, 211, 800, 600, [])).toBe("right");
  expect(placeNote(740, 211, 800, 600, [])).toBe("left");
  expect(placeNote(320, 90, 800, 600, [])).toBe("leftBelow");
  expect(placeNote(-50, 340, 800, 600, [])).toBeNull();
});
