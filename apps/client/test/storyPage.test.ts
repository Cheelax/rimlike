import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { HarvestPage } from "../src/HarvestPage";
import { StoryPage } from "../src/StoryPage";

const warning = "Clara refusera sans doute.";
/** Trame `story()` de « Une place à l’ombre », sans les trajets. */
function shade(chosen = ""): string[] {
  const data = Array<string>(20).fill("");
  Object.assign(data, {
    0: "7", 1: "Une place à l’ombre",
    2: `Jules et Clara · 36,0 °C dehors.\nBleu · Jules · trajet 1,7 s.\nOr · Clara · trajet 2,2 s.\n${warning}`,
    3: "Se retrouver", 4: "Continuer les activités", 5: "4200", 6: chosen, 7: "20", 8: "15",
    13: "Voir l’abri (20, 15)", 14: "Encore 70 s à ×1.", 15: "Décaler le départ de Jules",
  });
  return data;
}
const noop = () => {};
const render = (data: string[], props: Partial<Parameters<typeof StoryPage>[0]> = {}) =>
  renderToStaticMarkup(createElement(StoryPage, {
    data, folded: false, fold: noop, tool: noop, contract: false, back: noop, close: noop, choose: noop, focus: noop, ...props,
  }));
const inOrder = (html: string, texts: string[]) => {
  const at = texts.map((text) => html.indexOf(text));
  expect(at.every((i) => i >= 0), `${texts} : ${at}`).toBe(true);
  expect(at).toEqual([...at].sort((a, b) => a - b));
};

describe("carnet sur petit écran", () => {
  it("place « Voir » dans l’en-tête, les choix avant le détail et l’avertissement avant les choix", () => {
    const html = render(shade(), { compact: true });
    inOrder(html, ["Voir l’abri", "Replier", "36,0 °C", warning, "Se retrouver", "Continuer les activités",
      "Décaler le départ", "Décider plus tard", "Bleu · Jules", "Or · Clara"]);
    expect(html.split("Voir l’abri").length).toBe(2);
  });

  it("garde une languette avec le délai et le retour à la décision", () => {
    const html = render(shade(), { compact: true, folded: true });
    expect(html).toContain("70 s à ×1");
    expect(html).toContain("Ouvrir");
    expect(html).not.toContain("Se retrouver");
  });

  it("rouvre aussi un contrat replié derrière une autre page", () => {
    const html = render(shade(), { compact: true, folded: true, contract: true, other: "Un récit" });
    expect(html).toContain("Ouvrir");
    expect(html).not.toContain("Fermer");
    expect(html).not.toContain("Récit en cours");
  });

  it("laisse le détail en place une fois le choix fait", () => {
    const html = render(shade("5 s engagées chacun"), { compact: true });
    inOrder(html, ["36,0 °C", "Bleu · Jules", "Or · Clara", warning, "5 s engagées chacun"]);
  });
});

describe("choix retenu en pause", () => {
  const routes = (html: string) => [...html.matchAll(/<button class="route"([^>]*)>(.*?)<\/button>/g)].map(([, attributes, label]) => [label, attributes]);

  it("seul le premier choix reste enfoncé, aucun autre ne se laisse presser", () => {
    const html = render(shade(), { compact: true, sent: 0, paused: true });
    expect(html).toContain("Choix retenu · s’applique à la reprise");
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    const buttons = routes(html);
    expect(buttons.find(([label]) => label.includes("Se retrouver"))![1]).toContain('aria-pressed="true"');
    for (const name of ["Se retrouver", "Continuer les activités", "Décaler le départ"]) {
      expect(buttons.find(([label]) => label.includes(name))![1], name).toContain("disabled");
    }
    // Le feuillet se replie toujours.
    expect(buttons.find(([label]) => label.includes("Décider plus tard"))![1]).not.toContain("disabled");
  });

  it("connexion tombée : le choix n'est dit ni envoyé ni retenu", () => {
    const html = render(shade(), { sent: 0, cut: true });
    expect(html).toContain("Connexion coupée · à vérifier au retour");
    expect(html).not.toMatch(/Choix (envoyé|retenu)/);
  });

  it("n’en montre aucun avant l’appui ni une fois la décision prise", () => {
    for (const html of [render(shade()), render(shade("5 s engagées chacun"), { sent: 0, paused: true })]) {
      expect(html).not.toContain("aria-pressed");
      expect(html).not.toContain("Choix retenu");
    }
  });

  it("le numéro suit le choix : départ décalé, puis reprise du dallage", () => {
    expect(routes(render(shade(), { sent: 2 })).find(([label]) => label.includes("Décaler"))![1]).toContain('aria-pressed="true"');
    expect(routes(render(shade(), { sent: 4, returning: true })).find(([label]) => label.includes("Continuer"))![1]).toContain('aria-pressed="true"');
  });

  it("les autres rencontres remplacent leurs réponses par le choix retenu", () => {
    const basket = [0, 1, 2, 5, 5, 8, 2, 6, 1, 600, 0, 4, 0, 0];
    const page = (sent?: string) => renderToStaticMarkup(createElement(HarvestPage, {
      openAlbum: noop, data: basket, speed: 1, names: { 1: "Ana", 2: "Luc" }, sent, focus: noop, answer: noop, fold: noop,
    }));
    expect(page()).toContain("Garder les provisions");
    const html = page("Choix retenu · partager le repas · s’applique à la reprise");
    expect(html).toContain("Choix retenu · partager le repas");
    expect(html).not.toMatch(/Garder les provisions|<button class="beacon-go"/);
    expect(html).toContain("Replier");
  });

  it("tous les ordres des feuillets et des secours passent par la même garde", () => {
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    expect(app).not.toMatch(/issue\(encode(Reunion|Stone|Stars|TeachBuild|AssignBuild|HarvestMeal|Frost|BringFodder|Beacon|ChooseStory|HostTraveler|AidTraveler|ReplaceMedic|MedicSupport|FirstAid)\(/);
    // La fiche et l'étiquette de grand écran partagent le bouton, qui s'éteint dès le premier appui.
    expect(app.match(/encode(ReplaceMedic|MedicSupport|FirstAid)\(/g)).toHaveLength(3);
    expect(app).toContain("disabled={(sent ?? sentOn(after)) !== undefined} onClick={send}");
    // « Annuler l'ordre » attend aussi l'ordre déjà parti, qui le périmerait, et la fiche dit pourquoi.
    expect(app).toMatch(/cancel \? "Annuler l’ordre" : "Envoyer " \+ stats\.names\[h\.id\], undefined, aidPage\(aid\)\);/);
    expect(app).toContain("{helpers.length > 0 && !net?.atRisk && sentOn(aidPage(aid)) && <div");
    expect(app).toContain("Les autres, annulation comprise, se donnent ensuite");
    // Chacun des trois ordres désigne ses colons par leur identité, et le signalement ne lit pas le Journal.
    expect(app.match(/\{ patient: (id|patient!), medic: h\.id(, cancel)? \}/g)).toHaveLength(3);
    expect(app).toContain("aidLapsed(sentChoices, stats.tick, stats.speed)");
    // Une reconnexion rend la main : rien ne dit que l'ordre d'avant soit parti.
    const back = app.slice(app.indexOf("lastReconnectNotified = state.lastReconnectAt;"), app.indexOf("unsent: state.lastReconnectLostCommands"));
    expect(back).toContain("showSent(sentRef.current = {})");
    // Soutien retenu en pause : son bouton le dit, la fiche n'annonce pas en plus une confirmation à venir.
    expect(app).not.toContain("En attente de confirmation du soutien");
    // Le survol qui colle au doigt ne peut plus passer pour un choix.
    const css = readFileSync(new URL("../src/ui/fieldbook.css", import.meta.url), "utf8");
    expect(css).toContain("@media (hover: hover) {\n  .first-steps button:where(:enabled):hover");
    expect(css.match(/\.first-steps button[^,{]*:hover/g)).toHaveLength(1);
  });
});

it("conserve l’ordre du carnet sur grand écran", () => {
  inOrder(render(shade()), ["Replier", "36,0 °C", "Bleu · Jules", "Or · Clara", warning, "Se retrouver",
    "Continuer les activités", "Décaler le départ", "Décider plus tard", "Voir l’abri"]);
});
