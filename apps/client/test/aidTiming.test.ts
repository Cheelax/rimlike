import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { aidComparison, aidPhrase, aidRows, aidTime } from "../src/aidTiming";

test("les phrases de secours se lisent avec tout prénom, à voyelle, à accent ou à consonne", () => {
  for (const name of ["Antoine", "Élise", "Inès", "Hugo", "Yann", "Rosa"]) {
    const phrases = [aidPhrase.treat(name, name), aidPhrase.meet(name, name), aidPhrase.replace(name, name, name),
      aidPhrase.cancel(name), aidPhrase.finishing(name), aidPhrase.dropped(name)];
    for (const phrase of phrases) {
      expect(phrase).toContain(name);
      // Aucun mot qui devrait s'élider juste avant le prénom.
      expect(phrase).not.toMatch(new RegExp(`(^|[\\s’])(de|que|jusque|le|la|se|ne) ${name}`, "i"));
    }
  }
  expect(aidPhrase.cancel("Antoine")).toBe("annuler l’ordre donné à Antoine");
  expect(aidPhrase.replace("Rosa", "Luc", "Bo")).toBe("Rosa remplace Luc pour soigner Bo");
  // Fiche, étiquette et urgence n'écrivent plus « de » devant un prénom ; la réservation de vivres n'est pas un secours.
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  expect(app).not.toMatch(/(?<!réservation )\b(de|que) (\$?\{|" \+ )stats\.names\[/);
  // L'annulation et le refus d'annuler lisent la même phrase.
  expect(app).toContain("cancel ? aidPhrase.cancel(stats.names[h.id])");
});

test("la marge suit la vitesse et distingue les égalités", () => {
  expect(aidTime(90, 1)).toBe("1,5 s");
  expect(aidComparison(220, 90, 10)).toContain("0,2 s trop tard");
  expect(aidComparison(90, 90, 1)).toContain("même instant");
  expect(aidComparison(89, 90, 10)).toContain("< 0,1 s de marge");
  expect(aidComparison(undefined, 90, 1)).toContain("Aucun");
  expect(aidComparison(0xffffffff, 90, 1)).toContain("inconnu");
});

test("le titulaire précède les alternatives et chaque motif reste hors du trajet", () => {
  const rows = aidRows(Uint32Array.of(0, 60, 3, 800,
    1, 17, 0, 100, 1, 50, 110, 290, 2, 0, 4, 8, 5, 8,
    2, 0, 7, 100, 2, 0, 60, 240, 1, 4, 6, 8));
  expect(rows.map(h => [h.id, h.reason, ...h.points])).toEqual([[1, 0, 4, 8, 5, 8], [2, 4, 6, 8]]);
  const [chosen] = aidRows(Uint32Array.of(1, 61, 2, 799, 2, 17, 7, 100, 0, 0, 60, 240, 1, 6, 8));
  expect(chosen.reason).toBeUndefined();
  expect([...chosen.points]).toEqual([6, 8]);
});

test("le point de repli distingue la marche du renfort sans masquer un refus", () => {
  const [offer, refused] = aidRows(Uint32Array.of(0, 60, 5, 800, 1, 180,
    2, 12, 0, 100, 1, 50, 110, 290, 3, 1 << 8, 4, 8, 5, 8, 6, 8,
    4, 0, 7, 100, 2, 0, 60, 240, 1, 4, 6, 8));
  expect(offer.reason).toBe(0);
  expect([...offer.points.slice(offer.cover * 2)]).toEqual([5, 8, 6, 8]);
  expect([refused.cover, refused.reason]).toEqual([0, 4]);
});
