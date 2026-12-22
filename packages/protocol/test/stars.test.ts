import { expect, it } from "vitest";
import { isWellFormedCommand } from "../src/command.js";

it("borne les décisions de la nuit sans accepter un octet en trop", () => {
  for (const choice of [0, 1, 2, 3]) expect(isWellFormedCommand(Uint8Array.of(42, choice))).toBe(true);
  for (const data of [[42], [42, 4], [42, 255], [42, 1, 0]]) expect(isWellFormedCommand(Uint8Array.from(data))).toBe(false);
});

it("borne les ordres du lendemain", () => {
  for (const choice of [0, 1, 2, 3]) expect(isWellFormedCommand(Uint8Array.of(43, choice))).toBe(true);
  for (const data of [[43], [43, 4], [43, 255], [43, 1, 0]]) expect(isWellFormedCommand(Uint8Array.from(data))).toBe(false);
});
