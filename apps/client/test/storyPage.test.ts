import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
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

it("conserve l’ordre du carnet sur grand écran", () => {
  inOrder(render(shade()), ["Replier", "36,0 °C", "Bleu · Jules", "Or · Clara", warning, "Se retrouver",
    "Continuer les activités", "Décaler le départ", "Décider plus tard", "Voir l’abri"]);
});
