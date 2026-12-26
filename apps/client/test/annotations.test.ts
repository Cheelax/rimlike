import { expect, it } from "vitest";
import { placeNote } from "../src/render/annotations";

it("évite les bords et déplace les étiquettes qui se chevauchent", () => {
  const used: { x: number; y: number }[] = [];
  const place = () => placeNote(320, 300, 800, 600, used);
  expect([place(), place(), place(), place(), place()]).toEqual(["left", "right", "leftBelow", "rightBelow", null]);
  expect(placeNote(17, 211, 800, 600, [])).toBe("right");
  expect(placeNote(740, 211, 800, 600, [])).toBe("left");
  expect(placeNote(320, 90, 800, 600, [])).toBe("leftBelow");
  // Étiquette de l'abri, 244 × 50, sous le colon ou à sa place habituelle.
  const note = (x: number, y: number) => [{ x, y, width: 244, height: 50 }];
  expect(placeNote(320, 300, 800, 600, [], 0, note(198, 338))).toBe("left");
  expect(placeNote(320, 300, 800, 600, [], 0, note(100, 230))).toBe("right");
  expect(placeNote(320, 300, 800, 600, [], 0, note(198, 230))).toBe("leftBelow");
  expect(placeNote(320, 300, 800, 600, [], 0, [{ x: 0, y: 0, width: 800, height: 600 }])).toBeNull();
  // Bureau : message à gauche du carnet, sur la place habituelle du nom de Julie.
  expect(placeNote(846, 120, 1440, 900, [])).toBe("rightBelow");
  expect(placeNote(846, 120, 1440, 900, [], 0, [{ x: 872, y: 147, width: 178, height: 36 }])).toBe("leftBelow");
  expect(placeNote(-50, 340, 800, 600, [])).toBeNull();
});
