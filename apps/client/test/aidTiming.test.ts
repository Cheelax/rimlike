import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { aidClock, aidComparison, aidLapsed, aidPhrase, aidRows, aidTime, recordSent } from "../src/aidTiming";
import type { AidAim, SentChoice } from "../src/encounters";

test("un ordre de secours sans preuve d'effet se signale, même si un homonyme ou l'autre joueur a obtenu le sien", () => {
  const at = { tick: 500, shown: 0 };
  // Deux « Marie » : seule l'identité du secouriste les sépare, même avec un texte identique.
  const mine = { ...at, choice: "Marie soigne Maxime", aid: { order: 1, patient: 1, medic: 2 } };
  const other = { ...at, choice: "Marie soigne Maxime", aid: { order: 2, patient: 1, medic: 3 } };
  const cancel = { ...at, choice: aidPhrase.cancel("Luc"), aid: { order: 3, patient: 4, medic: 5, cancel: true } };
  const lost = (...sent: Parameters<typeof aidLapsed>[0][string][]) =>
    aidLapsed({ "story 1": { choice: "0", tick: 500 }, ...Object.fromEntries(sent.map((s, i) => ["aid " + i, s])) }, 621).map((s) => s.aid?.order);
  expect(aidLapsed({ a: mine }, 620)).toEqual([]);
  expect(lost(mine, other, cancel)).toEqual([1, 2, 3]);
  expect(lost(mine, { ...other, effective: true }, cancel)).toEqual([1, 3]);
  expect(lost({ ...mine, effective: true }, other, { ...cancel, effective: true })).toEqual([2]);
  // Redonné aux mêmes colons, l'ordre remplace le premier. Une annulation ne remplace pas un envoi.
  expect(lost(mine, { ...mine, aid: { ...mine.aid, order: 9 }, effective: true })).toEqual([]);
  expect(lost(mine, { ...mine, aid: { ...mine.aid, order: 9, cancel: true }, effective: true })).toEqual([1]);
});

/** Partie jouée à l'horloge contrôlée : une lecture du HUD toutes les 500 ms, 60 ticks par seconde réelle et par vitesse. */
function game() {
  const age = aidClock();
  let sent: Readonly<Record<string, SentChoice>> = {}, tick = 1000, now = 0, order = 0;
  const lost = () => aidLapsed(sent, tick).map((s) => s.aid?.order);
  return {
    lost,
    send: (page: string, aid: AidAim) => { sent = recordSent(sent, page, { choice: "", tick, aid: { ...aid, order: ++order } }); },
    prove: (n: number) => { sent = Object.fromEntries(Object.entries(sent).map(([k, s]) => [k, s.aid?.order === n ? { ...s, effective: true } : s])); },
    /** Avis lus à chaque passage du HUD. `speed` 0 : en pause. */
    play: (seconds: number, speed: number) => Array.from({ length: seconds * 2 }, () => {
      now += 500;
      tick += 30 * speed;
      sent = age(sent, tick, now, speed === 0);
      return lost();
    }),
  };
}
const marie = { patient: 1, medic: 2 }, luc = { patient: 1, medic: 3 };
const seen = (reads: unknown[][]) => reads.filter((r) => r.length).length / 2;

test("un refus à ×10 reste lisible dix secondes réelles après un retour à ×1", () => {
  const g = game();
  g.send("aid 5", marie);
  // Paraît à la première lecture (300 ticks), puis trois secondes à ×10.
  expect(g.play(3.5, 10).every((r) => r.length === 1)).toBe(true);
  expect(g.play(6.5, 1).every((r) => r.length === 1)).toBe(true);
  expect(g.play(0.5, 1)).toEqual([[]]);
});

test("un refus expiré ne revient ni en accélérant, ni en ralentissant, ni en pause", () => {
  const g = game();
  g.send("aid 5", marie);
  // 120 ticks : encore en attente du moteur, l'avis ne paraît qu'après.
  expect(seen(g.play(2, 1))).toBe(0);
  expect(seen(g.play(10, 1))).toBe(10);
  for (const speed of [1, 5, 10, 0, 10, 1]) expect(seen(g.play(20, speed))).toBe(0);
});

test("la durée ne dépend d'aucune vitesse, même changée sans arrêt", () => {
  for (const speeds of [[1], [2], [3], [5], [10], [10, 1], [1, 10], [5, 2, 10, 1, 3]]) {
    const g = game();
    g.send("aid 5", marie);
    expect(seen(Array.from({ length: 60 }, (_, i) => g.play(0.5, speeds[i % speeds.length])).flat())).toBe(10);
  }
});

test("la pause suspend l'avis sans rien retirer à ce qu'il lui reste", () => {
  const g = game();
  g.send("aid 5", marie);
  expect(seen(g.play(5, 0))).toBe(0); // ordre donné en pause : il attend la reprise
  g.play(3.5, 10);
  expect(seen(g.play(60, 0))).toBe(60);
  // Trois secondes lues, sept restent. L'intervalle de la reprise n'est pas compté.
  expect(seen(g.play(20, 1))).toBe(7);
  expect(seen(g.play(20, 0))).toBe(0);
});

test("chaque refus a ses dix secondes, même donné depuis la même page", () => {
  const g = game();
  g.send("aid 5", marie);
  g.play(4.5, 10);
  g.send("aid 5", luc);
  expect(g.lost()).toEqual([1]); // le premier reste, le second attend encore le moteur
  const reads = g.play(20, 10);
  expect(reads[0]).toEqual([1, 2]);
  expect(seen(reads.map((r) => r.filter((n) => n === 1)))).toBe(5.5);
  expect(seen(reads.map((r) => r.filter((n) => n === 2)))).toBe(10);
});

test("un ordre redonné remplace le premier, qui ne revient plus", () => {
  const g = game();
  g.send("aid 5", marie);
  g.play(3, 10);
  g.send("aid 5", marie);
  expect(g.lost()).toEqual([]);
  g.prove(2);
  g.send("aid 5", luc); // même page : la preuve du deuxième n'est pas perdue
  g.prove(3);
  expect(seen(g.play(20, 1))).toBe(0);
});

test("onglet masqué : l'avis attend d'être affiché, puis son temps réel court", () => {
  const age = aidClock();
  const sent = { "aid 5": { choice: "", tick: 0, aid: { ...marie, order: 1 } } };
  age(sent, 60, 0, false);
  // Aucune lecture pendant une minute masquée : l'avis naît au retour.
  const back = age(sent, 3660, 60_000, false);
  expect(aidLapsed(back, 3660)).toHaveLength(1);
  expect(aidLapsed(age(back, 4260, 69_999, false), 4260)).toHaveLength(1);
  // Partie quittée ou rechargée : le tick repart de zéro, aucun avis d'avant ne s'affiche.
  expect(aidLapsed(back, 0)).toEqual([]);
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  expect(app).toContain("if (!document.hidden) showSent(sentRef.current = ageAid(sentRef.current, f.tick, now, paused));");
  // Coupure, chargement, nouvelle session : les ordres suivis sont oubliés avec leurs avis.
  expect(app.match(/showSent\(sentRef\.current = \{\}\);/g)).toHaveLength(3);
});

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
  // Une fiche donne l'heure de la partie, pas le numéro du pas.
  expect(app).not.toContain("{e.tick} ·");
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
