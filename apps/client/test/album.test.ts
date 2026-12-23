import { expect, it } from "vitest";
import { keepsakes, restoreFact, memories, pageOf, type AlbumSource } from "../src/album";

const empty: AlbumSource = {
  lesson: [], basket: [], notes: {}, entries: [], ticksPerDay: 14400, clockOffsetTicks: 0,
};

it("ne garde que le duo réuni et ses portraits, sans identifiant ni texte libre", () => {
  const notes = { patient: ["Victor"], medic: ["Zoe"], reunion: ["privé"] };
  const source = { ...empty, notes, reunion: [3, 123456, 234567] };
  const [pin] = keepsakes(source);
  expect(restoreFact(pin.facts)).toEqual(pin);
  expect(pin.body).toContain("Victor");
  expect(pin.body).toContain("Zoe");
  expect(JSON.stringify(pin)).not.toMatch(/123456|234567|privé/);
  for (const phase of [0, 1, 2, 4, 5, 6, 7, 8]) expect(keepsakes({ ...source, reunion: [phase] })).toEqual([]);
  expect(() => restoreFact([62, 1, 2, 8, 0])).toThrow();
});

function build(status: number) {
  const lesson = Array(26).fill(0);
  lesson[0] = 4;
  lesson[1] = 123456;
  lesson[2] = 234567;
  lesson[15] = status;
  lesson[19] = 7;
  return lesson;
}

it("ne transforme ni proposition ni refus ni travail partagé en ouvrage autonome", () => {
  expect(memories(empty)).toEqual([]);
  expect(memories({ ...empty, lesson: [7], basket: [8], notes: { soloBuild: ["privé"] } })).toEqual([]);
  for (let i = 0; i < 8; i++) expect(memories({ ...empty, lesson: build(i) })).toHaveLength(1);
});

it("relie les deux finitions malgré le départ du guide et indique la disparition", () => {
  const notes = { lesson: ["Premier chantier à deux · mur (19, 20). Marie a guidé Sarah jusqu’au dernier geste (+442 XP en construction)."] };
  const full = memories({ ...empty, lesson: build(9), notes });
  const page = pageOf(full, [1, 0]);
  expect(page.title).toBe("D’un chantier à l’autre");
  expect(page.parts[0].body).toContain("Marie a montré le geste à Sarah");
  expect(page.parts[1].body).toContain("Sarah a réalisé une table de recherche");
  expect(page.text).toContain("disparu");
  expect(page.text).not.toMatch(/123456|234567|442|19, 20/);
  expect(pageOf(full, [1]).text).not.toContain("Marie");
});

it("ignore le texte libre, les identifiants, les liens et les noms hors catalogue", () => {
  const secret = "X".repeat(500);
  const entries = [{ kind: 26, tick: 0, text: "https://example.invalid", arg: 123456, seq: 234567 }];
  const notes = {
    lesson: [`Premier chantier à deux · mur (19, 20). ${secret} a guidé Sarah jusqu’au dernier geste (+442 XP en construction).`],
    basket: ["Pseudo et Marie ont partagé deux légumes de la première récolte."],
    p1: ["secret"], e1: ["secret"],
  };
  const result = memories({ ...empty, lesson: build(8), basket: [3], entries, notes });
  expect(JSON.stringify(result)).not.toMatch(/XXX|Sarah|Marie|Pseudo|secret|https|123456|234567/);
  expect(result[2].body).toContain("Deux convives");
  expect(pageOf(result, [0, 1, 2, 3]).parts).toHaveLength(3);
});

it("conserve l’ordre du journal à tick égal et omet les faits inconnus", () => {
  const entries = [26, 28, 99, 46].map(kind => ({ kind, tick: 14400 }));
  const result = memories({ ...empty, entries });
  expect(pageOf(result, [2, 1, 0, 1]).parts.map(p => p.title)).toEqual(["À l’étal", "Marché conclu", "Le foulard rouge"]);
  expect(result[2].time).toBe("jour 2 00:00");
});
it("ne garde que le duo et les étoiles réellement observées", () => {
  const stars = [3, 1111, 2222, 0, 1, 450, 5];
  const notes = { stars: ["Emma et Lucas"], starsResult: ["secret"] };
  const [item] = keepsakes({ ...empty, stars, notes });
  expect(restoreFact(item.facts)).toEqual(item);
  expect(item.body).toContain("Emma et Lucas ont compté 5");
  expect(JSON.stringify(item)).not.toMatch(/1111|2222|secret/);
  expect(keepsakes({ ...empty, stars, notes: { stars: ["Emma et intrus"] } })).toEqual([]);
  expect(keepsakes({ ...empty, stars: [7, ...stars.slice(1)], notes })).toEqual([]);
  expect(() => restoreFact([3, 1, 2, 8, 1])).toThrow();
});

it("illustre la piste avec un prénom du catalogue et le résultat uniquement", () => {
  const stars = Array(30).fill(987654);
  stars[0] = 3;
  stars[4] = 1;
  for (const leg of [4, 5, 6, 7, 8, 9]) {
    stars[18] = leg;
    const [item] = keepsakes({ ...empty, stars, notes: { seeker: ["Tom"], stone: ["secret"] } });
    expect(item.body.includes("un fragment")).toBe(leg === 4);
    expect(restoreFact(item.facts)).toEqual(item);
    expect(JSON.stringify(item)).not.toMatch(/987654|secret/);
  }
  expect(keepsakes({ ...empty, stars, notes: { seeker: ["intrus"] } })).toEqual([]);
});

it("épingle la pause vécue avec les deux portraits, sans identifiant de colon", () => {
  const [pin] = keepsakes({ ...empty, notes: { shade: ["Lisa Louis 20 15 361 123456 234567"] } });
  expect(restoreFact(pin.facts)).toEqual(pin);
  expect(pin.body).toContain("Lisa et Louis");
  expect(pin.body).toContain("(20, 15)");
  expect(pin.body).toContain("36,1 °C");
  expect(JSON.stringify(pin)).not.toMatch(/123456|234567/);
  expect(keepsakes({ ...empty, notes: { shade: ["texte privé"] } })).toEqual([]);
  expect(() => restoreFact([33, 1, 2, 20, 15, 320, 1, 2])).toThrow();
});
