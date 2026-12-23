import { expect, test } from "vitest";
import { aidComparison, aidTime } from "../src/aidTiming";

test("la marge suit la vitesse et distingue les égalités", () => {
  expect(aidTime(90, 1)).toBe("1,5 s");
  expect(aidComparison(220, 90, 10)).toContain("0,2 s trop tard");
  expect(aidComparison(90, 90, 1)).toContain("même tick");
  expect(aidComparison(89, 90, 10)).toContain("< 0,1 s de marge");
  expect(aidComparison(undefined, 90, 1)).toContain("Aucun");
  expect(aidComparison(0xffffffff, 90, 1)).toContain("inconnu");
});
