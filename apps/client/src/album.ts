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
  reunion?: readonly number[];
  stars?: readonly number[];
  lesson: readonly number[];
  basket: readonly number[];
  notes: Record<string, string[]>;
  entries: readonly { kind: number; tick: number; seq?: number }[];
  ticksPerDay: number;
  clockOffsetTicks: number;
}

// Seuls ces entiers sont conservés. Les textes et les illustrations sont
// reconstruits par le même catalogue pour les épingles et les faits récents.
export interface Keepsake extends Memory {
  key: string;
  facts: number[];
}
const catalog = [...names];
const person = (name?: string) => name ? catalog.indexOf(name) + 1 : 0;

export function restoreFact(facts: number[]): Keepsake {
  if (!Array.isArray(facts) || facts.some(n => !Number.isSafeInteger(n) || n < 0 || n > 0xffffffff))
    throw Error("Fait invalide");
  const [kind, a, b, c, d] = facts;
  const first = catalog[a - 1], second = catalog[b - 1];
  if (kind === 0 && facts.length === 5 && (first && second || !a && !b) && works[c] && d <= 7) {
    return { facts, key: "lesson", title: "La leçon",
      body: first ? `${first} a montré le geste à ${second}. Le duo a terminé ${works[c]}.`
        : `À deux, le guide et l’apprenti ont terminé ${works[c]}.`,
      art: d, portrait: true };
  }
  if (kind === 1 && facts.length === 5 && (!a || first) && works[b] && c <= 7 && d <= 1) {
    return { facts, key: "work", title: "Premier ouvrage en autonomie",
      body: `${first ?? "L’apprenti"} a réalisé ${works[b]} sans aide, du premier au dernier geste.` +
        (d ? " L’ouvrage a depuis disparu." : ""),
      art: c, portrait: true };
  }
  if (kind === 2 && facts.length === 4 && (first && second || !a && !b) && c <= 1) {
    const who = first ? first + " et " + second : "Deux convives";
    return { facts, key: "basket", title: "Le panier", art: 6, body: c
      ? `${who} ont partagé deux légumes après un premier report.`
      : `${who} ont partagé deux légumes de la première récolte.` };
  }
  if (kind === 3 && facts.length === 5 && first && second && (d === 0 ? c === 2 : d === 1 && (c === 4 || c === 5))) {
    return { facts, key: "stars", title: "La nuit des étoiles filantes", art: 16,
      body: `${first} et ${second} ont compté ${c} étoiles filantes ${d ? "à l’horizon" : "près du camp"}.` };
  }
  if (kind === 4 && facts.length === 4 && first && b >= 4 && b !== 10 && b <= 15 && c <= 1) {
    const ending = ["a rapporté un fragment de minerai.", "a fouillé la terre sans rien rapporter.",
      "a préféré garder ses forces.", "a laissé la piste se perdre.",
      "a interrompu la sortie sans rien rapporter.", "a perdu la piste devant un obstacle.", "",
      "a perdu la piste faute d’avoir assez mangé.", "dormait encore quand la piste a disparu.",
      "était encore occupé à la fin du délai.", "a renoncé avant de partir.", "a renoncé par sécurité."];
    return { facts, key: "stone", title: "La pierre du matin", art: b === 4 ? 17 : 18,
      body: (c ? "Après la veille à l’horizon, " : "Après la veille près du camp, ") + first + " " + ending[b - 4] };
  }
  if (kind === 33 && facts.length === 8 && first && second && c < 65536 && d < 65536
      && facts[5] > 320 && facts[5] <= 2000 && facts[6] <= 7 && facts[7] <= 7) {
    return { facts, key: "shade/" + facts.slice(1).join("/"), title: "Une place à l’ombre",
      art: 100 + 8 * facts[6] + facts[7],
      body: first + " et " + second + " ont soufflé six secondes ensemble dans l’abri (" + c + ", " + d +
        "). À la fin de la pause, il faisait " + (facts[5] / 10).toLocaleString("fr-FR") + " °C dehors." };
  }
  if (kind === 62 && facts.length === 5 && first && second && c <= 7 && d <= 7) {
    return { facts, key: "reunion", title: "Après le combat", art: 100 + 8 * c + d,
      body: first + " a retrouvé " + second + " pour un merci. C’est " + second + " qui avait arrêté le saignement." };
  }
  const memory = events.get(kind);
  if (memory && facts.length === 5 && c > 0 && c <= 1728000 && c % 14400 === 0 && d <= c)
    return { facts, key: `${b}/${a}/${kind}`, ...memory, time: formatEventTime(b, c, d) };
  throw Error("Souvenir inconnu");
}

function printable({ title, body, art, portrait, time }: Memory): Memory {
  return { title, body, art, portrait, time };
}

export function memories(source: AlbumSource): Memory[] {
  return keepsakes(source).map(printable);
}

export function keepsakes({ reunion, stars, lesson, basket, notes, entries, ticksPerDay, clockOffsetTicks }: AlbumSource): Keepsake[] {
  const result: Keepsake[] = [];
  const shade = notes.shade?.[0]?.match(/^(\w+) (\w+) (\d+) (\d+) (\d+) (\d+) (\d+)$/);
  if (shade && names.has(shade[1]) && names.has(shade[2])) {
    const [x, y, temp, a, b] = shade.slice(3).map(Number);
    if (a <= 0xffffffff && b <= 0xffffffff && x < 65536 && y < 65536 && temp > 320 && temp <= 2000) {
      result.push(restoreFact([33, person(shade[1]), person(shade[2]), x, y, temp,
        portraitIndex(a, false, false), portraitIndex(b, false, false)]));
    }
  }
  if (reunion?.[0] === 3) {
    const a = person(notes.patient?.[0]), b = person(notes.medic?.[0]);
    if (a && b) result.push(restoreFact([62, a, b, portraitIndex(reunion[1], false, false), portraitIndex(reunion[2], false, false)]));
  }
  if (stars?.[0] === 3) {
    const seeker = person(notes.seeker?.[0]);
    if (seeker && stars[18] >= 4 && stars[18] !== 10 && stars[18] <= 15)
      result.push(restoreFact([4, seeker, stars[18], stars[4]]));
    const pair = notes.stars?.[0]?.match(/^(\w+) et (\w+)$/);
    if (pair && names.has(pair[1]) && names.has(pair[2])) {
      result.push(restoreFact([3, person(pair[1]), person(pair[2]), stars[6], stars[4]]));
    }
  }
  if (lesson[0] === 4 && works[lesson[5]]) {
    const pair = notes.lesson?.[0]?.match(/^Premier chantier à deux · [\p{L} ]+ \(\d+, \d+\)\. (\w+) a guidé (\w+) jusqu’au dernier geste \(\+\d+ XP en construction\)\.$/u);
    const known = pair && names.has(pair[1]) && names.has(pair[2]);
    const pupil = known ? person(pair[2]) : 0;
    result.push(restoreFact([0, known ? person(pair[1]) : 0, pupil, lesson[5], portraitIndex(lesson[1], false, false)]));
    if ((lesson[15] === 8 || lesson[15] === 9) && works[lesson[19]]) {
      result.push(restoreFact([1, pupil, lesson[19], portraitIndex(lesson[2], false, false), Number(lesson[15] === 9)]));
    }
  }
  if (basket[0] === 3) {
    const pair = notes.basket?.[0]?.match(/^(\w+) et (\w+) ont partagé deux légumes (?:de la première récolte|après le report pour faim)\.$/);
    const known = pair && names.has(pair[1]) && names.has(pair[2]);
    result.push(restoreFact([2, known ? person(pair[1]) : 0, known ? person(pair[2]) : 0, Number(!!basket[10])]));
  }
  // Aucun tick pour les souvenirs personnels. Les entrées du journal
  // gardent leur propre chronologie, y compris à tick égal.
  entries.forEach(({ kind, tick, seq }, index) => {
    if (events.has(kind)) result.push(restoreFact([kind, seq ?? index, tick, ticksPerDay, clockOffsetTicks]));
  });
  return result;
}

export function pageOf(source: readonly Memory[], chosen: readonly number[]) {
  const parts = source.filter((_, i) => chosen.includes(i)).slice(0, 3)
    .map(printable);
  const title = parts[0]?.title === "La leçon" && parts[1]?.title === "Premier ouvrage en autonomie"
    ? "D’un chantier à l’autre" : "Carnet de colonie";
  const text = [title, ...parts.map(p => [p.title, p.time].filter(Boolean).join(" · ") + "\n" + p.body)].join("\n\n");
  return { title, parts, text };
}
