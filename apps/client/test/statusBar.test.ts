import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AidUnconfirmed } from "../src/AidUnconfirmed";
import { aidPhrase } from "../src/aidTiming";
import { StatusBar } from "../src/ui/StatusBar";

const labels = createElement("button", null, "Nuit des étoiles");
const alarm = createElement("button", { className: "raid-status danger" }, "Tom · Hémorragie fatale");
const render = (urgent?: typeof alarm | false, held?: typeof alarm | false) =>
  renderToStaticMarkup(createElement(StatusBar, { alarm: urgent, held, children: labels }));

describe("ordre de secours non confirmé, sur la fiche du blessé", () => {
  // Deux « Marie » pour Maxime : le numéro vient de `frame.names`, l'identité du moteur.
  const names = { 1: "Maxime", 2: "Marie n°2", 3: "Marie n°3", 4: "Luc" };
  const order = (medic: 2 | 3, more: { patient?: 1 | 4; cancel?: boolean } = {}) => {
    const patient = more.patient ?? 1;
    return { choice: more.cancel ? aidPhrase.cancel(names[medic]) : aidPhrase.treat(names[medic], names[patient]), tick: 0, aid: { order: medic, patient, medic, cancel: more.cancel } };
  };
  const page = (lost: ReturnType<typeof order>[], medic?: number) => {
    const html = renderToStaticMarkup(createElement(AidUnconfirmed, { lost, patient: 1, medic, names }));
    const lines = [...html.matchAll(/<p( class="aid-running")?>(.*?)<\/p>/g)].map(([, running, text]) => ({ running: !!running, text: text.replace(/<[^>]*>/g, "") }));
    return { html, running: lines.filter((l) => l.running).map((l) => l.text), mine: lines.filter((l) => !l.running).map((l) => l.text) };
  };

  it("sépare l’ordre du joueur et le secours en cours, chacun avec le numéro de sa « Marie »", () => {
    for (const [mine, other] of [[3, 2], [2, 3]] as const) {
      const { running, mine: lines } = page([order(mine)], other);
      expect(running).toEqual([`Secours en cours · Marie n°${other} soigne Maxime`]);
      expect(lines[0]).toBe(`Ordre non confirmé · votre ordre : Marie n°${mine} soigne Maxime`);
      expect(lines.join(" ")).not.toContain("n°" + other);
      expect(lines[1]).toContain("peut venir d’un autre ordre");
    }
  });

  it("même colon et même blessé : le secours n’est jamais attribué à l’ordre du joueur", () => {
    expect(page([order(2)], 2).mine[1]).toBe("Rien ne prouve que ce secours vienne de votre ordre.");
    // Une annulation refusée ne revendique pas le secours qu'elle visait.
    expect(page([order(2, { cancel: true })], 2).mine[1]).not.toContain("Rien ne prouve");
  });

  it("sans secours en cours, ou pour un autre blessé, n’en invente aucun", () => {
    for (const { running, mine } of [page([order(2)]), page([order(2, { patient: 4 })], 3)]) {
      expect(running).toEqual([]);
      expect(mine[0]).toContain("Ordre non confirmé");
    }
    expect(page([], 2).html).toBe("");
  });

  it("reste collé au bas de la fiche, une seule fois, et prend une ligne fixe sans fiche", () => {
    const read = (file: string) => readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
    const app = read("App.tsx"), css = read("ui/colony.css");
    expect(css).toMatch(/\.aid-unconfirmed \{ position: sticky; bottom: -1px; z-index: 1; flex: none;/);
    // Dernier élément de la fiche, donc hors de la section Secours qui défile : rien ne bouge au-dessus.
    expect(app).toMatch(/\{patient !== undefined && <AidUnconfirmed [^>]*\/>\}\n            <\/div>/);
    expect(app.match(/<AidUnconfirmed /g)).toHaveLength(1);
    expect(app).toContain("const lostTag = patient === undefined && aidLost.length > 0 &&");
    expect(app).toContain("{compact && !pinnedLost && lostTag}");
    expect(app).toContain("{!compact && lostTag}");
  });
});

describe("étiquettes et alertes du bas", () => {
  it("dernière issue : sa ligne au-dessus de la rangée, sous l’urgence, sans déplacer la faim", () => {
    const risk = createElement("details", { className: "passage-risk danger" }, createElement("summary", null, "Marie n°3 risque de rester enfermé"));
    const html = renderToStaticMarkup(createElement(StatusBar, { alarm, risks: risk, children: labels }));
    const [urgent, line, row, ...rest] = html.split('<div class="colony-status').slice(1);
    expect(rest).toEqual([]);
    expect(urgent).toContain("Hémorragie fatale");
    expect(line).toMatch(/^ status-risks">.*Marie n°3 risque de rester enfermé/);
    expect(row).toContain("Nuit des étoiles");
    expect(row).not.toContain("enfermé");
    // Repliée : les boutons ne coupent pas le nom. Ouverte par le joueur, elle le reste.
    const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    expect(app).toContain('<details key={key} className="passage-risk danger"><summary>{title}</summary>');
    expect(app).toContain("{!compact && riskCards}");
  });

  it("sort l’hémorragie de la rangée qui défile et la place en tête", () => {
    const [first, second, ...rest] = render(alarm).split('<div class="colony-status').slice(1);
    expect(rest).toEqual([]);
    expect(first).toContain("Hémorragie fatale");
    expect(first).not.toContain("Nuit des étoiles");
    expect(second).toContain("Nuit des étoiles");
    expect(second).not.toContain("Hémorragie");
  });

  it("n’ajoute aucune ligne sans urgence", () => {
    for (const none of [undefined, false] as const) {
      expect(render(none).split("colony-status")).toHaveLength(2);
      expect(render(none, none)).not.toContain("status-alarm");
    }
  });

  it("annonce le choix retenu sous l’urgence, hors de la rangée qui défile", () => {
    const held = createElement("button", null, "Premier panier");
    const [first, second, third, ...rest] = render(alarm, held).split('<div class="colony-status').slice(1);
    expect(rest).toEqual([]);
    expect(first).toContain("Hémorragie fatale");
    expect(second).toContain("Premier panier");
    expect(third).toContain("Nuit des étoiles");
    // Le bloc que le téléphone couché déplace porte les deux alertes, pas la rangée.
    const [block, row] = render(alarm, held).split('class="status-alerts">')[1].split("</div></div>");
    expect(block).toMatch(/Hémorragie fatale.*Premier panier/);
    expect(row).toContain("Nuit des étoiles");
  });
});
