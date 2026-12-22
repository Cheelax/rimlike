import { portraitIndex } from "./render/illustrations";
import { formatEventTime } from "./render/terrain";

export interface Memory {
  title: string;
  body: string;
  art: number;
  portrait?: boolean;
  time?: string;
}

// Liste fermée de names.rs. Même après un départ, seuls les prénoms du duo
// figés par le moteur sont admissibles. Aucun texte de note ne sort tel quel.
const names = new Set((
  "Emma Lucas Chloe Hugo Manon Louis Lea Nathan Camille Thomas Sarah Adam Julie Maxime Ines Antoine Laura Simon Marie Paul " +
  "Anna Leo Clara Gabriel Sophie Noah Alice Tom Lisa Enzo Julia Mathis Eva Arthur Zoe Victor Rose Jules Nora Theo"
).split(" "));
const works = ["un mur", "une porte", "un sol", "un lit", "un feu de camp",
  "un atelier", "une tombe", "une table de recherche", "un piège", "une forge"];

const events = new Map<number, Memory>([
  [5, { title: "Une place de plus", body: "Un voyageur a rejoint la colonie.", art: 4 }],
  [9, { title: "Les secours", body: "Quelqu’un est venu en aide à un colon à terre.", art: 4 }],
  [11, { title: "Sur la route", body: "Une caravane a quitté la colonie.", art: 2 }],
  [12, { title: "À destination", body: "Une caravane est arrivée à la colonie.", art: 2 }],
  [16, { title: "Le froid", body: "Les premières gelées ont touché la colonie.", art: 5 }],
  [17, { title: "La harde", body: "Une harde a fait son apparition sur nos terres.", art: 5 }],
  [26, { title: "À l’étal", body: "Un marchand a fait halte chez nous.", art: 8, portrait: true }],
  [28, { title: "Marché conclu", body: "Nous avons fait du troc avec le marchand.", art: 8, portrait: true }],
  [36, { title: "Les flammes", body: "Un incendie s’est déclaré.", art: 7 }],
  [41, { title: "Après l’assaut", body: "La colonie a repoussé un raid.", art: 12 }],
  [46, { title: "Le foulard rouge", body: "Milo a reçu des soins au camp. Il nous a laissé son arc.", art: 7 }],
  [47, { title: "Le foulard rouge", body: "On a bandé la cheville de Milo. Il a laissé trois repas sur le sentier.", art: 7 }],
  [48, { title: "Le foulard rouge", body: "Milo a repris la route à son rythme.", art: 2 }],
]);

export interface AlbumSource {
  lesson: readonly number[];
  basket: readonly number[];
  notes: Record<string, string[]>;
  entries: readonly { kind: number; tick: number }[];
  ticksPerDay: number;
  clockOffsetTicks: number;
}

export function memories({ lesson, basket, notes, entries, ticksPerDay, clockOffsetTicks }: AlbumSource): Memory[] {
  const result: Memory[] = [];
  if (lesson[0] === 4 && works[lesson[5]]) {
    const pair = notes.lesson?.[0]?.match(/^Premier chantier à deux · [\p{L} ]+ \(\d+, \d+\)\. (\w+) a guidé (\w+) jusqu’au dernier geste \(\+\d+ XP en construction\)\.$/u);
    const known = pair && names.has(pair[1]) && names.has(pair[2]);
    const pupil = known ? pair[2] : "L’apprenti";
    result.push({
      title: "La leçon",
      body: known ? `${pair[1]} a montré le geste à ${pupil}. Le duo a terminé ${works[lesson[5]]}.`
        : `À deux, le guide et l’apprenti ont terminé ${works[lesson[5]]}.`,
      art: portraitIndex(lesson[1], false, false), portrait: true,
    });
    if ((lesson[15] === 8 || lesson[15] === 9) && works[lesson[19]]) {
      result.push({
        title: "Premier ouvrage en autonomie",
        body: `${pupil} a réalisé ${works[lesson[19]]} sans aide, du premier au dernier geste.` +
          (lesson[15] === 9 ? " L’ouvrage a depuis disparu." : ""),
        art: portraitIndex(lesson[2], false, false), portrait: true,
      });
    }
  }
  if (basket[0] === 3) {
    const pair = notes.basket?.[0]?.match(/^(\w+) et (\w+) ont partagé deux légumes (?:de la première récolte|après le report pour faim)\.$/);
    const who = pair && names.has(pair[1]) && names.has(pair[2]) ? pair[1] + " et " + pair[2] : "Deux convives";
    result.push({ title: "Le panier", art: 6, body: basket[10]
      ? `${who} ont partagé deux légumes après un premier report.`
      : `${who} ont partagé deux légumes de la première récolte.` });
  }
  // Aucun tick pour les souvenirs personnels. Les entrées du journal
  // gardent leur propre chronologie, y compris à tick égal.
  for (const { kind, tick } of entries) {
    const memory = events.get(kind);
    if (memory) result.push({ ...memory, time: formatEventTime(tick, ticksPerDay, clockOffsetTicks) });
  }
  return result;
}

export function pageOf(source: readonly Memory[], chosen: readonly number[]) {
  const parts = source.filter((_, i) => chosen.includes(i)).slice(0, 3);
  const title = parts[0]?.title === "La leçon" && parts[1]?.title === "Premier ouvrage en autonomie"
    ? "D’un chantier à l’autre" : "Carnet de colonie";
  const text = [title, ...parts.map(p => [p.title, p.time].filter(Boolean).join(" · ") + "\n" + p.body)].join("\n\n");
  return { title, parts, text };
}
