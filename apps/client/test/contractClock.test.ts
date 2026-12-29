import { expect, it } from "vitest";
import { contractChanged, contractClock, realTime } from "../src/contractClock";

function page(ticks: number, returned = false) {
  return ["7", "La part du marchand", "", returned ? "Honorer la promesse" : "", "", String(ticks)];
}

it.each([
  [28_800, 1, "8 min 0 s"],
  [28_800, 10, "48 s"],
  [864_000, 1, "4 h 0 min 0 s"],
  [864_000, 10, "24 min 0 s"],
] as const)("convertit les %i ticks du retour à ×%i une seule fois", (ticks, speed, time) => {
  expect(contractClock(page(ticks), speed, false)).toBe(`Retour dans ${time} à ×${speed}`);
});

it("donne le délai d'une étiquette en temps réel", () => {
  // 8,6 s de jeu : un peu plus à ×1, le cinquième à ×5.
  expect([1, 2, 5].map((speed) => realTime(516, speed))).toEqual(["9 s", "5 s", "2 s"]);
  expect(realTime(4_200, 1)).toBe("1 min 10 s");
  expect(realTime(0, 1)).toBe("0 s");
});

it("distingue le temps pour répondre et le temps à la reprise", () => {
  const answer = page(4_199, true);
  expect(contractClock(answer, 1, false)).toBe("Répondre sous 1 min 10 s à ×1");
  expect(contractClock(answer, 10, true)).toBe("Répondre sous 7 s à ×10 · Pause");
  expect(contractClock(answer, 10, false)).toBe("Répondre sous 7 s à ×10");
  expect(contractClock(page(1, true), 10, false)).toBe("Répondre sous 1 s à ×10");
  expect(contractClock(page(0, true), 1, false)).toContain("Répondre maintenant");
  expect(contractClock(page(0), 1, true)).toContain("Retour imminent");
});

it("ne devance le HUD que pour un nouveau contrat, un retour ou une disparition", () => {
  const debt = page(28_799);
  const answer = page(4_199, true);
  expect(contractChanged([], [])).toBe(false);
  expect(contractChanged([], debt)).toBe(true);
  expect(contractChanged(debt, page(1))).toBe(false);
  expect(contractChanged(debt, answer)).toBe(true);
  expect(contractChanged(answer, page(1, true))).toBe(false);
  expect(contractChanged(answer, [])).toBe(true);
  expect(contractChanged(debt, ["8", ...debt.slice(1)])).toBe(true);
});
