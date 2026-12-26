import { readFileSync } from "node:fs";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BeaconPage } from "../src/BeaconPage";
import { MissedMeal } from "../src/MissedMeal";
import { awaiting, CHOICE, choiceLeft, choiceWaits, contractDue, ENDED, frontSheet, heldSheet, newsOf, openLeft, rankOf, RUNNING, sentLine, storyRank, type Sheet, type SheetId } from "../src/encounters";
import { leafUnder, TALL } from "../src/ui/compact";

const sheet = (id: SheetId, rank: number, open = true): Sheet => ({ id, rank, open });
/** Tampon de `n` zéros avec quelques valeurs posées. */
function row(n: number, values: Record<number, number>): number[] {
  const data = Array<number>(n).fill(0);
  for (const [i, value] of Object.entries(values)) data[Number(i)] = value;
  return data;
}
const story = (chosen: string) => ["7", "Une place à l’ombre", "", "", "", "4200", chosen];

describe("rang d’une rencontre", () => {
  it("reconnaît un choix ouvert, une rencontre en cours et une page terminée", () => {
    expect([0, 1, 2, 3, 4].map((p) => rankOf("reunion", [p]))).toEqual([CHOICE, RUNNING, RUNNING, ENDED, ENDED]);
    expect([0, 3, 4, 6, 7].map((p) => rankOf("lesson", [p]))).toEqual([CHOICE, RUNNING, ENDED, ENDED, ENDED]);
    expect([0, 1, 3, 7, 8, 9].map((p) => rankOf("basket", [p]))).toEqual([CHOICE, RUNNING, ENDED, ENDED, RUNNING, ENDED]);
    expect([0, 1, 4].map((p) => rankOf("traveler", Uint32Array.of(p)))).toEqual([CHOICE, RUNNING, ENDED]);
    expect([rankOf("meal", row(8, {})), rankOf("meal", row(8, { 7: 3 }))]).toEqual([CHOICE, ENDED]);
    expect([storyRank(story("")), storyRank(story("5 s engagées")), storyRank([])]).toEqual([CHOICE, RUNNING, ENDED]);
  });

  it("suit la piste de la pierre après la nuit, relais compris", () => {
    expect(rankOf("stars", row(18, { 0: 3 }))).toBe(ENDED);
    expect(rankOf("stars", row(37, { 0: 3 }))).toBe(CHOICE);
    expect(rankOf("stars", row(37, { 0: 3, 18: 2 }))).toBe(RUNNING);
    expect(rankOf("stars", row(37, { 0: 3, 18: 12 }))).toBe(ENDED);
    expect(rankOf("stars", row(48, { 0: 3, 18: 10 }))).toBe(CHOICE);
    expect(rankOf("stars", row(48, { 0: 3, 18: 10, 38: 5 }))).toBe(RUNNING);
  });

  it("suit la nuit de gel et les deux temps du col", () => {
    expect(rankOf("frost", row(28, {}))).toBe(CHOICE);
    expect(rankOf("frost", row(28, { 0: 1, 13: 1 }))).toBe(RUNNING);
    expect(rankOf("frost", row(28, { 0: 2, 13: 1 }))).toBe(CHOICE); // ration à apporter
    expect(rankOf("frost", row(28, { 0: 2, 13: 1, 24: 1 }))).toBe(RUNNING);
    expect([row(28, { 0: 3 }), row(28, { 14: 1 })].map((d) => rankOf("frost", d))).toEqual([ENDED, ENDED]);
    expect([0, 1, 2, 4].map((p) => rankOf("beacon", row(6, { 0: p })))).toEqual([CHOICE, RUNNING, CHOICE, ENDED]);
    expect([1, 3, 6, 11].map((p) => rankOf("beacon", row(15, { 0: 4, 6: p })))).toEqual([CHOICE, RUNNING, ENDED, CHOICE]);
  });

  it("ne voit aucun choix dans un tampon vide", () => {
    for (const kind of ["reunion", "stars", "lesson", "meal", "frost", "basket", "beacon", "traveler"] as const) {
      expect(rankOf(kind, [])).toBe(ENDED);
    }
  });
});

describe("feuillet déplié", () => {
  it("ne laisse aucune page terminée masquer l’offre d’ombre sur petit écran", () => {
    // Deux pages closes puis une « Occasion passée » : les scènes où l’offre disparaissait.
    const ended = [sheet("reunion", ENDED), sheet("stars", ENDED), sheet("lesson", ENDED)];
    expect(frontSheet([...ended, sheet("story", CHOICE)], undefined, true)).toBe("story");
  });

  it("garde la carte libre quand le choix est replié, puis rend leur tour aux autres pages", () => {
    const lesson = sheet("lesson", ENDED);
    expect(frontSheet([lesson, sheet("story", CHOICE, false)], undefined, true)).toBeUndefined();
    expect(frontSheet([lesson, sheet("story", RUNNING, false)], undefined, true)).toBe("lesson");
  });

  it("obéit au joueur : page demandée, ou carte seule après « Voir »", () => {
    const sheets = [sheet("reunion", ENDED), sheet("story", CHOICE)];
    expect(frontSheet(sheets, "reunion", true)).toBe("reunion");
    expect(frontSheet(sheets, "map", true)).toBeUndefined();
    expect(frontSheet(sheets, "map")).toBe("story"); // écran agrandi entre-temps
    // Une page demandée puis fermée ne retient plus la place.
    expect(frontSheet([sheet("reunion", ENDED, false), sheet("story", CHOICE)], "reunion", true)).toBe("story");
  });

  it("garde le suivi en cours devant un récit terminé sur petit écran", () => {
    // « Partager le repas » accepté : « Le foulard rouge », clos, est avant le panier dans la liste.
    const basket = sheet("basket", rankOf("basket", [1]));
    const done = sheet("traveler", rankOf("traveler", [6]));
    expect(frontSheet([done, basket], undefined, true)).toBe("basket");
    expect(frontSheet([sheet("lesson", ENDED), done, sheet("frost", ENDED), basket], undefined, true)).toBe("basket");
    expect(frontSheet([done, basket], "traveler", true)).toBe("traveler"); // rouvert par le joueur
    // Suivi replié ou fini : le voyageur reparti ne revient pas de lui-même.
    expect(frontSheet([done, sheet("basket", RUNNING, false)], undefined, true)).toBeUndefined();
    expect(frontSheet([done, sheet("basket", ENDED)], undefined, true)).toBe("basket");
  });

  it("laisse la carte libre à la fin d’un récit quand le voyageur est reparti", () => {
    const gone = rankOf("traveler", [6]);
    const during = newsOf([], "7", gone);
    const after = newsOf([], undefined, gone);
    expect(during).toEqual(["récit 7"]);
    expect(after.filter((n) => !during.includes(n))).toEqual([]); // la demande « carte » tient
    // Récit replié, ouvert ou jamais touché avant sa fin : aucun feuillet ensuite.
    for (const asked of ["map", "story", undefined] as const) {
      expect(frontSheet([sheet("traveler", gone)], asked, true)).toBeUndefined();
    }
    expect(frontSheet([sheet("traveler", gone)], "traveler", true)).toBe("traveler");
  });

  it("laisse un nouveau choix passer devant l’issue du voyageur, qui se rouvre à la demande", () => {
    const gone = sheet("traveler", rankOf("traveler", [6]));
    const lesson = sheet("lesson", CHOICE);
    const before = newsOf([], undefined, ENDED);
    // Le choix du chantier, puis un récit : chacun annule la demande « voyageur ».
    expect(newsOf([lesson], undefined, ENDED).filter((n) => !before.includes(n))).toEqual(["lesson"]);
    expect(newsOf([], "8", ENDED).filter((n) => !before.includes(n))).toEqual(["récit 8"]);
    expect(frontSheet([lesson, gone], undefined, true)).toBe("lesson");
    expect(frontSheet([lesson, gone], "traveler", true)).toBe("traveler");
    // Choix fait ou replié : aucune réouverture automatique.
    expect(frontSheet([gone], undefined, true)).toBeUndefined();
    expect(frontSheet([sheet("lesson", CHOICE, false), gone], undefined, true)).toBeUndefined();
  });

  it("rend la main à un choix, un nouveau récit ou un voyageur présent", () => {
    const sheets = [sheet("basket", CHOICE), sheet("lesson", RUNNING)];
    expect(newsOf(sheets, "8", rankOf("traveler", [0]))).toEqual(["basket", "récit 8", "voyageur"]);
    expect(newsOf(sheets, undefined, rankOf("traveler", []))).toEqual(["basket"]);
    expect(frontSheet([sheet("traveler", RUNNING)], undefined, true)).toBe("traveler");
  });

  it("rend la carte au repli, sauf si un autre choix attend", () => {
    const done = sheet("story", ENDED);
    // Seules restent des pages sans décision : aucune ne se déplie à la place de la carte.
    expect(choiceWaits([sheet("basket", ENDED), done], "basket")).toBe(false);
    expect(choiceWaits([sheet("lesson", RUNNING), sheet("story", CHOICE)], "story")).toBe(false);
    expect(choiceWaits([sheet("frost", CHOICE, false), done], "story")).toBe(false);
    expect(choiceWaits([sheet("basket", ENDED), sheet("story", CHOICE)], "basket")).toBe(true);
  });

  it("passe une gelée terminée derrière le choix du panier, sur tous les écrans", () => {
    const sheets = [sheet("frost", rankOf("frost", row(28, { 14: 1 }))), sheet("basket", rankOf("basket", [0]))];
    expect(frontSheet(sheets)).toBe("basket");
    expect(frontSheet(sheets, undefined, true)).toBe("basket");
  });

  it("garde l’ordre du bureau, sauf devant une page terminée", () => {
    expect(frontSheet([sheet("stars", RUNNING), sheet("meal", CHOICE)])).toBe("stars");
    expect(frontSheet([sheet("reunion", ENDED), sheet("frost", RUNNING)])).toBe("reunion");
    expect(frontSheet([sheet("reunion", ENDED), sheet("stars", CHOICE)])).toBe("stars");
    expect(frontSheet([sheet("reunion", CHOICE), sheet("stars", CHOICE)])).toBe("reunion");
    expect(frontSheet([sheet("reunion", ENDED), sheet("stars", CHOICE, false)])).toBe("reunion");
    expect(frontSheet([])).toBeUndefined();
  });
});

describe("doigt posé sur la carte", () => {
  const list = [sheet("lesson", CHOICE), sheet("basket", RUNNING), sheet("meal", CHOICE, false)];

  it("n’ouvre pas un nouveau feuillet avant que le doigt se lève", () => {
    expect(heldSheet("lesson", undefined, list, true)).toBeUndefined();
    expect(heldSheet("lesson", "basket", list, true)).toBe("basket");
    expect(heldSheet("lesson", "basket", list, false)).toBe("lesson");
  });

  it("garde la page affichée, sauf si elle s’est fermée", () => {
    expect(heldSheet("lesson", "lesson", list, true)).toBe("lesson");
    expect(heldSheet(undefined, "meal", list, true)).toBeUndefined();
    expect(heldSheet("lesson", "reunion", list, true)).toBeUndefined();
  });

  it("retient aussi Basile, premier de la liste, jusqu’à la demande du joueur", () => {
    // App place le contrat en tête et lève `busy` quand le joueur ouvre l’annonce.
    const back = [sheet("story", CHOICE), ...list];
    const front = frontSheet(back, undefined, true);
    expect(front).toBe("story");
    expect(heldSheet(front, undefined, back, true)).toBeUndefined();
    expect(heldSheet(frontSheet(back, "story", true), undefined, back, false)).toBe("story");
  });

  it("annonce le délai du choix, celui que montre sa page", () => {
    expect(choiceLeft("reunion", row(9, { 3: 900 }))).toBe(900);
    expect(choiceLeft("stars", row(18, { 3: 1200 }))).toBe(1200);
    expect(choiceLeft("stars", row(40, { 3: 1, 24: 600 }))).toBe(600);
    expect(choiceLeft("basket", row(14, { 9: 3600 }))).toBe(3600);
    expect(choiceLeft("beacon", row(6, { 3: 800 }))).toBe(800);
    expect(choiceLeft("beacon", row(15, { 3: 1, 6: 1, 9: 700 }))).toBe(700);
    expect(choiceLeft("traveler", row(9, { 3: 500 }))).toBe(500);
    expect(choiceLeft("frost", row(28, { 4: 300 }))).toBe(300);
    // La garde déjà en poste, la leçon et le repas manqué n’ont pas d’échéance chiffrée.
    expect(choiceLeft("frost", row(28, { 0: 2, 4: 300, 13: 1 }))).toBeUndefined();
    expect(choiceLeft("lesson", row(16, {}))).toBeUndefined();
    expect(choiceLeft("meal", row(8, {}))).toBeUndefined();
  });
});

describe("choix parti, en attente du moteur", () => {
  it("tient toute la pause, puis rend la main si rien n’a été appliqué", () => {
    expect(awaiting(undefined, 500)).toBe(false);
    const sent = { choice: "0", tick: 500 };
    expect([499, 500, 620, 621].map((tick) => awaiting(sent, tick))).toEqual([true, true, true, false]);
    // Trois appuis en pause : le tick n'avance pas, seul le premier passe la garde.
    expect([500, 500].map((tick) => awaiting(sent, tick))).toEqual([true, true]);
  });

  it("ne le dit jamais appliqué", () => {
    expect(sentLine(true, "se retrouver")).toBe("Choix retenu · se retrouver · s’applique à la reprise");
    expect(sentLine(false)).toBe("Choix envoyé · en attente de confirmation");
    // Connexion tombée : ni envoyé, ni retenu.
    expect(sentLine(false, "Rosa remplace Luc", true)).toBe("Connexion coupée · Rosa remplace Luc · à vérifier au retour");
  });
});

describe("fiche d’un colon ouverte sur une page", () => {
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  const formula = (pattern: RegExp) => {
    const found = pattern.exec(app)?.[1];
    if (!found) throw new Error("formule introuvable : " + pattern.source);
    return found;
  };
  const visible = formula(/const pageVisible = (.+);/), clear = formula(/const clear = (.+);/), free = formula(/const free = (.+);/);
  const flags: Record<string, string> = { meal: "mealOpen", frost: "nightOpen", beacon: "stats.beacon.length > 0 && showBeacon" };
  /** Feuillet choisi par les vraies formules d'App, la page étant dépliée ou non. */
  const leaf = (id: SheetId, compact: boolean, selection: number[], { unfolded = true, asked = undefined as "map" | undefined, busy = false } = {}) => {
    const open = formula(new RegExp(`id: "${id}", .*open: (.+) \\},`));
    expect(open).toBe(flags[id] + " && free");
    const shown = new Function("compact", "activePanel", "stats", "aidOpen", "mealOpen", "nightOpen", "showBeacon",
      `const pageVisible = ${visible}; const clear = ${clear}; const free = ${free}; return ${open};`,
    )(compact, null, { inspect: null, selection, beacon: [0] }, false, unfolded, unfolded, unfolded) as boolean;
    const list = [sheet(id, CHOICE, shown)];
    return heldSheet(frontSheet(list, asked, compact), undefined, list, busy);
  };

  it("petit écran : repas, gelée et balise la laissent seule, puis reviennent", () => {
    for (const id of ["meal", "frost", "beacon"] as const) {
      expect([[], [4], [4, 7], []].map((selection) => leaf(id, true, selection)), id).toEqual([id, undefined, undefined, id]);
      // Repliée avant la fiche, la page le reste après.
      expect([[4], []].map((selection) => leaf(id, true, selection, { unfolded: false })), id).toEqual([undefined, undefined]);
      expect([[4], []].map((selection) => leaf(id, true, selection, { asked: "map" })), id).toEqual([undefined, undefined]);
      // Outil de pose en main : au retour elle s'annonce en bas, sans s'ouvrir.
      expect(leaf(id, true, [], { busy: true }), id).toBeUndefined();
    }
  });

  it("grand écran : elles restent à côté de la fiche", () => {
    for (const id of ["meal", "frost", "beacon"] as const) {
      expect([[], [4], []].map((selection) => leaf(id, false, selection)), id).toEqual([id, id, id]);
    }
  });

  it("la languette de la balise survit à la fiche et se déplie à la demande", () => {
    const none = () => {};
    const view = (shut: boolean, stage: number) => renderToStaticMarkup(createElement(BeaconPage, {
      data: row(15, { 0: 4, 6: stage, 9: 4200 }), weather: 1, names: {}, shut, fold: none, read: async () => [], overview: none, focus: none, close: none,
      route: async () => new Uint32Array(), draw: none, order: none,
    } satisfies ComponentProps<typeof BeaconPage>));
    for (const stage of [0, 1]) {
      expect(view(true, stage)).toContain('data-open="false"');
      expect(view(false, stage)).toContain('data-open="true"');
    }
    expect(app).toContain('shut={foldedBeacon === beaconKey} fold={shut => foldBeacon(shut ? beaconKey : "")}');
    expect(app).toContain('if (id === "beacon") foldBeacon("");');
  });
});

describe("choix passé derrière un autre", () => {
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");

  it("garde son délai tant qu'il est jouable, jamais ensuite", () => {
    const lise = (stage: number) => row(15, { 0: 4, 6: stage, 9: 516 });
    expect([1, 11, 2, 8].map((stage) => openLeft("beacon", lise(stage)))).toEqual([516, 516, undefined, undefined]);
    expect([0, 1, 4].map((phase) => openLeft("traveler", [phase, 0, 0, 900]))).toEqual([900, undefined, undefined]);
    // Sans échéance ou sans rencontre : l'étiquette garde son seul titre.
    expect([openLeft("lesson", [0]), openLeft("meal", row(8, {})), openLeft("beacon", [])]).toEqual([undefined, undefined, undefined]);
  });

  it("passe devant dans la rangée d'un petit écran, le plus pressé d'abord, une seule fois", () => {
    expect(app).toContain("const pressing = compact ? encounterTags.filter((t) => t.left !== undefined).sort((a, b) => a.left! - b.left!) : [];");
    expect(app).toContain("encounterTags.filter((t) => !pressing.includes(t) && ");
    expect(app.match(/pressing\.map/g)).toHaveLength(1);
    expect(app.match(/\{shelfTags\((true|false)\)\}/g)).toEqual(["{shelfTags(false)}", "{shelfTags(true)}"]);
  });

  it("reste entier au bord de la rangée derrière la faim, sans bouger quand le délai change", () => {
    const css = readFileSync(new URL("../src/ui/fieldbook.css", import.meta.url), "utf8");
    const start = css.indexOf(".colony-status > .pressing"), media = css.lastIndexOf("\n@media", start);
    // Petit écran seulement : le bureau garde ses étiquettes sur une ligne.
    expect(css.slice(media).split("{")[0].trim()).toBe("@media (max-width: 760px), (max-height: 500px)");
    expect(css.slice(0, media)).not.toContain(".pressing");
    expect(app).toContain("const urgent = compact && left !== undefined;");
    // Une largeur fixe et une ligne à lui : « 1 min 0 s », « 59 s » et « 9 s » tiennent la même place.
    const width = Number(/\.colony-status > \.pressing \{ width: (\d+)px;/.exec(css)![1]);
    expect(css).toContain(".pressing > .tag-left { display: block; }");
    expect(css).toMatch(/\.pressing:not\(\.row-tab, \.pressing:not\(\.row-tab\) ~ \.pressing\),\n[^{]*\{ position: sticky; left: 0; right: 0; z-index: 1; \}/);
    // Ce qui est devant s'arrête avant lui, 5 px d'écart compris, et passe à la ligne : 390 × 844, rangée de 286 px.
    const [, kept] = /:is\(\.raid-status, \.contract-clock, \[data-result\]\) \{ max-width: calc\(100% - (\d+)px\); white-space: normal; \}/.exec(css)!;
    expect(286 - Number(kept) + 5 + width).toBe(286);
  });

  it("ne couvre jamais une alerte : une seule à côté de lui, les autres au-dessus ou à sa suite", () => {
    // Le partage même de l'application, joué sur des noms.
    const lines = /const lifted = [^\n]*\n  const inRow = [^\n]*/.exec(app)![0];
    const share = new Function("ahead", "pressing", "tall", "panelOpen", "siteNotice",
      lines + "\nreturn { lifted, row: [...inRow.slice(0, beforeChoice), ...pressing, ...inRow.slice(beforeChoice)] };") as
      (ahead: string[], pressing: string[], tall: boolean, panel: boolean, site: boolean) => { lifted: string[]; row: string[] };
    const [raid, contract, hunger, lise] = ["raid", "contrat", "faim", "Lise"];
    // 390 × 844 : le raid a sa ligne, la faim entière à côté du délai. Son arrivée ne les déplace pas.
    expect(share([hunger], [lise], true, false, false)).toEqual({ lifted: [], row: [hunger, lise] });
    expect(share([raid, hunger], [lise], true, false, false)).toEqual({ lifted: [raid], row: [hunger, lise] });
    expect(share([raid, contract, hunger], [lise], true, false, false)).toEqual({ lifted: [raid, contract], row: [hunger, lise] });
    // Écran bas ou panneau ouvert : pas de ligne en plus, la suite se lit en défilant.
    for (const [tall, panel] of [[false, false], [true, true]] as const)
      expect(share([raid, hunger], [lise], tall, panel, false)).toEqual({ lifted: [], row: [raid, lise, hunger] });
    // Le retour d'un chantier prend la première place de la rangée : la faim attend derrière le délai.
    expect(share([raid, hunger], [lise], true, false, true)).toEqual({ lifted: [raid], row: [lise, hunger] });
    // Sans choix pressé, rien ne change.
    expect(share([raid, contract, hunger], [], true, false, false)).toEqual({ lifted: [], row: [raid, contract, hunger] });
    expect(app).toMatch(/\{compact && siteTag\}\n\s*\{inRow\.slice\(0, beforeChoice\)\}\n\s*\{pressing\.map\(\(t\) => t\.tag\)\}\n\s*\{inRow\.slice\(beforeChoice\)\}/);
  });

  it("n'ajoute cette ligne que si la page ouverte garde sa place", () => {
    const css = readFileSync(new URL("../src/ui/fieldbook.css", import.meta.url), "utf8");
    const least = Number(/min-height: (\d+)px/.exec(TALL)![1]);
    const [, floor, taken] = /\.status-lifted \{[^}]*max-height: max\((\d+)px, 100dvh - (\d+)px\); overflow-y: auto; \}/.exec(css)!.map(Number);
    // Rangée de trois lignes de texte, 62 px : la page n'est pas chassée de sa place habituelle.
    for (const width of [360, 390, 560, 561, 760]) for (let height = least; height <= 1000; height += 4)
      expect(leafUnder(width, height, Math.max(floor, height - taken) + 5 + 62, "leaf"), `${width} × ${height}`).toBe(false);
    // Tiroir de commandes : la rangée se cache, cette ligne aussi, au lieu de passer sur l'en-tête.
    expect(css).toContain("body:has(.command-dock > .command-drawer) .status-lifted { display: none; }");
  });
});

describe("rangement du fourrage sur place", () => {
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8"), none = () => {};
  const page = (data: Record<number, number>, sent?: string) => renderToStaticMarkup(createElement(MissedMeal, {
    data: row(13, { 0: 8, 6: 93, 10: 93, 11: 0, 12: 24, ...data }).concat(18), close: none, focus: none, tool: none, store: none, sent,
  }));

  it("remplace son seul bouton par l'état de l'ordre, et le rend sans lui", () => {
    expect(page({})).toContain("Stocker sur place · 24, 18</button>");
    const waiting = page({}, sentLine(true, "stocker en 24, 18"));
    expect(waiting).toContain('role="status">Choix retenu · stocker en 24, 18 · s’applique à la reprise</p>');
    expect(waiting).not.toContain("Stocker sur place");
    // Les autres gestes de la page restent possibles.
    for (const label of ["Replier", "Voir le ", "Voir la pile · 24, 18"]) expect(waiting).toContain(label);
    // Appliqué, par ce joueur ou par l'autre : la pile est en stock, plus rien à attendre.
    const done = page({ 10: 0, 11: 93 }, "Choix envoyé");
    expect(done).toContain("93 en stock libre");
    expect(done).not.toContain("Choix envoyé");
  });

  it("passe par la règle d'un seul envoi, gardée hors de la page et par bête", () => {
    expect(app).toContain('const mealPage = "meal " + meal[0];');
    expect(app).toContain("sent={sentOn(mealPage)}");
    expect(app).toMatch(/store=\{\(x,y\) => decide\(mealPage, .*encodeSetZone\(ZONE\.Stockpile,x,y,x,y\)\)\} \/>/);
  });
});

describe("retour chronométré du marchand", () => {
  const contract = (back: string, chosen = "") => ["7", "La part du marchand", "", back, "", "4200", chosen];

  it("n’attend une réponse qu’entre son retour et le choix", () => {
    expect(contractDue([])).toBeUndefined();
    expect(contractDue(contract(""))).toBeUndefined(); // dette en cours
    expect(contractDue(contract("Honorer la promesse"))).toBe("7");
    expect(contractDue(contract("Honorer la promesse", "Promesse tenue"))).toBeUndefined();
  });

  it("reprend la main une seule fois, au retour", () => {
    const before = newsOf([], undefined, ENDED, contractDue(contract("")));
    const back = newsOf([], undefined, ENDED, contractDue(contract("Honorer la promesse")));
    expect(back.filter((n) => !before.includes(n))).toEqual(["contrat 7"]);
  });

  it("passe devant une page terminée et un autre choix, qui reste ouvert et se rouvre à la demande", () => {
    // App place le contrat rouvert en tête de liste tant que Basile attend.
    const list = [sheet("story", CHOICE), sheet("reunion", ENDED), sheet("lesson", CHOICE)];
    expect(frontSheet(list, undefined, true)).toBe("story");
    expect(choiceWaits(list, "story")).toBe(true);
    expect(frontSheet(list, "lesson", true)).toBe("lesson");
  });
});
