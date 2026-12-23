import { expect, it } from "vitest";
import { restoredJournal } from "../src/travelerJournal";
import { leaf, readRoutes } from "../src/TravelerPage";
import { eventLabel } from "../src/render/terrain";

it("raconte uniquement le choix terminé et les personnages qui ont participé", () => {
  const names = ["Emma", "Paul", "Lea"];
  expect(leaf(2, "Désert", names)).toBe("");
  expect(leaf(4, "Désert", names)).toContain("Paul et Lea ont veillé");
  expect(leaf(4, "Désert", names)).not.toContain("repas");
  expect(leaf(5, "Désert", names.slice(0, 2))).toContain("Paul a serré");
  expect(leaf(6, "Désert", names)).not.toContain("Paul");
  expect(leaf(6, "Désert", names)).toContain("Emma");
});

it("nomme la personne et la suite dans le journal", () => {
  expect(eventLabel(45, 2, { 2: "Lea" })).toContain("Lea");
  expect(eventLabel(46, 1, {}, [], { 1: "Emma" })).toMatch(/Emma.*arc/);
  expect(eventLabel(47, 3, { 3: "Paul" })).toMatch(/Paul.*trois repas/);
});

it("remplace le dénouement après rechargement, sans doublon à la reconnexion", () => {
  const events = Int32Array.of(10, 19800, 45, 3, 11, 21900, 47, 1);
  const old = [{ seq: 11, tick: 22000, kind: 46, arg: 1, text: "arc" }];
  const restore = (log: typeof old) => restoredJournal(log, events, {}, ["Paul", "Emma", ""]);
  const journal = restore(old);
  expect(journal.map((e) => e.kind)).toEqual([45, 47]);
  expect(journal[1].text).toContain("Emma");
  expect(restore(journal)).toEqual(journal);
});

it("restitue le témoin par séquence, même absent ou après un choix différent", () => {
  const events = Int32Array.of(7, 13201, 52, 259, 8, 28800, 51, 4);
  const old = [{ seq: 7, tick: 13201, kind: 52, arg: 515, text: "Greffons" }];
  const restore = (log: typeof old) => restoredJournal(log, events, {}, [],
    (kind) => kind === 52 ? "Muret" : "Four",
    { e7: ["Rose · Construire +250 XP"], e8: ["En mémoire de Rose"] });
  const journal = restore(old);
  expect(journal.map((e) => e.text)).toEqual(["Muret · Rose · Construire +250 XP", "Four · En mémoire de Rose"]);
  expect(restore(journal)).toEqual(journal);
});

it("sépare les parcours de longueur variable et les deux tronçons", () => {
  const routes = readRoutes(Uint32Array.of(
    8, 15, 20, 1200, 2, 1, 0, 1, 1, 1, 2, 1,
    9, 0, 0, 1800, 1, 0, 1, 1,
  ));
  expect(routes.map((r) => [r.id, r.split, ...r.points])).toEqual([
    [8, 2, 0, 1, 1, 1, 2, 1], [9, 1, 1, 1],
  ]);
});

it("remplace les retrouvailles à séquence égale lors du chargement", () => {
  const saved = new Int32Array([10, 6200, 62, 3]);
  const first = restoredJournal([], saved, {}, [], undefined, { e10: ["Merci"] });
  saved[3] = 4;
  const next = restoredJournal(first, saved, {}, [], undefined, { e10: ["Repos"] });
  expect(next.map(e => e.text)).toEqual(["Retrouvailles · Repos"]);
});
