import { expect, it } from "vitest";
import { isWellFormedCommand } from "../src/command.js";

it("vérifie l’identité et les coordonnées du poste de montage", () => {
  const valid = (...args: number[]) => isWellFormedCommand(Uint8Array.of(47, 240, 1, 3, ...args), 48, 48);
  expect(valid(0)).toBe(true);
  expect(valid(1, 16, 20)).toBe(true);
  for (const bad of [[], [2], [1, 16], [1, 48, 0], [1, 0, 48], [0, 0]]) expect(valid(...bad)).toBe(false);
});
