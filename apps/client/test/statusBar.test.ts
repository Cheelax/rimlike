import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AidUnconfirmed, crowds, IN_ROW } from "../src/AidUnconfirmed";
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
    return { choice: more.cancel ? aidPhrase.cancel(names[medic]) : aidPhrase.treat(names[medic], names[patient]), tick: 0, aid: { order: medic as number, patient, medic, cancel: more.cancel } };
  };
  const page = (lost: ReturnType<typeof order>[], medic?: number, level = 0) => {
    const html = renderToStaticMarkup(createElement(AidUnconfirmed, { lost, patient: 1, medic, names, level }));
    const lines = [...html.matchAll(/<span( class="aid-running")?>(.*?)<\/span>/g)].map(([, running, text]) => ({ running: !!running, text: text.replace(/<[^>]*>/g, "") }));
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

  it("fiche basse : le refus reste écrit, le reste passe sous « Détails » sans mêler les deux « Marie »", () => {
    const shown = (level: number) => page([order(3)], 2, level).html.replace(/<details>.*?(<summary>.*?<\/summary>).*<\/details>/, "$1").replace(/<[^>]*>/g, "");
    const mine = "Ordre non confirmé · votre ordre : Marie n°3 soigne Maxime", other = "Secours en cours · Marie n°2 soigne Maxime";
    expect(shown(0)).toContain(other + mine + "Un soin annoncé");
    expect(shown(1)).toBe(other + mine + " · Détails");
    for (const level of [2, 3, IN_ROW]) expect(shown(level)).toBe(mine + " · Détails");
    // Rien n'est perdu, rien n'est écrit deux fois.
    for (const level of [0, 1, 2, 3, IN_ROW]) {
      const { running, mine: lines, html } = page([order(3)], 2, level);
      expect(running).toEqual([other]);
      expect(lines).toHaveLength(2);
      expect(html).not.toContain("<details open");
    }
    expect(page([order(3), order(2)], undefined, 2).html.match(/Détails/g)).toHaveLength(1);
  });

  it("trois ordres refusés, fiche basse : le dernier reste écrit, les précédents sont comptés sous « Détails »", () => {
    const lost = [order(2, { cancel: true }), order(2), order(3)].map((o, i) => ({ ...o, aid: { ...o.aid, order: i } }));
    const texts = ["annuler l’ordre donné à Marie n°2", "Marie n°2 soigne Maxime", "Marie n°3 soigne Maxime"].map((t) => "Ordre non confirmé · votre ordre : " + t);
    for (const level of [3, IN_ROW]) {
      const { html, mine } = page(lost, 2, level);
      const [, summary, rest] = html.match(/<summary>(.*)<\/summary>(.*)<\/details>/)!;
      const plain = (part: string) => part.replace(/<[^>]*>/g, "");
      expect(plain(summary)).toBe(texts[2] + " · 2 autres · Détails");
      expect(plain(rest).startsWith(texts[0] + texts[1] + "Secours en cours")).toBe(true);
      expect(mine).toHaveLength(4);
    }
    // Tant que la place suffit, les trois se lisent sans toucher.
    expect(page(lost, 2, 2).html).toMatch(/annuler.*Marie n°2 soigne.*Marie n°3 soigne.*<u>Détails<\/u>.*<\/summary>/);
    expect(page(lost.slice(1), 2, 3).html).toContain("<u>1 autre · Détails</u>");
    // Les autres ont expiré : plus rien à compter.
    expect(page(lost.slice(2), 2, 3).html).toContain("<u>Détails</u>");
  });

  it("fiche basse : l’avis se resserre jusqu’à laisser un bouton, puis quitte la fiche sur grand écran", () => {
    // Place sous le titre, puis hauteur de l'avis à chaque palier.
    const settle = (last: number, free: number, tall: number[]) => {
      let level = 0;
      while (crowds(level, last, free, tall[level])) level++;
      return level;
    };
    // 568 × 320 à deux : 137 px relevés pour 127 libres.
    expect(settle(IN_ROW - 1, 127, [137, 96, 56])).toBe(2);
    // Même fiche, relevés de deux puis trois ordres refusés (79 et 121 px) : à trois, les précédents se replient.
    expect(settle(IN_ROW - 1, 127, [160, 119, 79])).toBe(2);
    expect(settle(IN_ROW - 1, 127, [202, 161, 121, 57])).toBe(3);
    // 761 × 501 : 37 px libres, aucun avis n'y tient.
    expect(settle(IN_ROW, 37, [81, 56, 56, 56])).toBe(IN_ROW);
    // Un petit écran le garde sur la fiche, une fiche haute ne change pas.
    expect(settle(IN_ROW - 1, 37, [81, 56, 56, 56])).toBe(IN_ROW - 1);
    expect(settle(IN_ROW, 300, [105, 70, 44])).toBe(0);
  });

  it("reste collé au bas de la fiche, une seule fois, et prend une ligne fixe sans fiche", () => {
    const read = (file: string) => readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
    const app = read("App.tsx"), css = read("ui/colony.css");
    expect(css).toMatch(/\.aid-unconfirmed \{ position: sticky; bottom: -1px; z-index: 1; flex: none;/);
    // Dernier élément de la fiche, donc hors de la section Secours qui défile : rien ne bouge au-dessus.
    expect(app).toMatch(/\{lostLevel < IN_ROW && lostNotice\}\n            <\/div>/);
    expect(app).toContain("{lostLevel === IN_ROW && lostNotice}");
    expect(app).toContain("last={compact ? IN_ROW - 1 : IN_ROW}");
    expect(app.match(/<AidUnconfirmed /g)).toHaveLength(1);
    expect(app).toContain("const lostTag = patient === undefined && aidLost.length > 0 &&");
    expect(app).toContain("const ahead = compact ? Children.toArray([!pinnedLost && lostTag, ");
    expect(app).toContain("{!compact && lostTag}");
    // Sans fiche, le dernier d'abord : la ligne défile de côté.
    expect(app).toContain("[...aidLost].reverse().map(");
    // Déplié, l'avis laisse encore un bouton au-dessus de lui. Un ordre qui arrive ou expire ne le referme pas.
    expect(css).toContain(".aid-unconfirmed:has(details[open]) { max-height: max(min(44px, var(--free)), var(--free) - 48px); }");
    expect(app).toContain('const lostKey = [patient, window.innerWidth, window.innerHeight].join(" ");');
    expect(app).toContain('if (!aidLost.length && tight.level) setTight({ key: "", level: 0 });');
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
    // Grand écran : une seule zone, qui défile, et `danger` pour que la consigne de l'outil cède toujours sa place.
    expect(app).toContain('{!compact && riskCards.length > 0 && <div className="site-risks danger">{riskCards}</div>}');
    // Le retour d'un ordre est la première étiquette de la rangée, hors de la zone des commandes qu'il couvrait, et opaque.
    const css = readFileSync(new URL("../src/ui/colony.css", import.meta.url), "utf8");
    expect(css).not.toContain(".status-risks > [data-result]");
    expect(css).toContain(".passage-risk > div button { min-height: 44px; }");
    for (const [, color] of css.matchAll(/\[data-result="[a-z]+"\]\)? \{ background: (#[0-9a-f]+);/g)) expect(color).toHaveLength(7);
    expect(app).toContain("risks={compact && riskCards.length > 0 && riskCards} onGuide={foldGuide}>\n            {compact && siteTag}\n");
    expect(app).toContain('siteTagRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });');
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

  it("les alertes qu’un choix pressé couvrirait ont leur ligne sous l’urgence et le choix annoncé, avant les chantiers", () => {
    const line = (text: string) => createElement("button", null, text);
    const html = renderToStaticMarkup(createElement(StatusBar, { alarm, held: line("Premier panier"), lifted: line("Colonie exposée"), risks: line("Mur"), children: labels }));
    const lines = ["Hémorragie fatale", "Premier panier", "Colonie exposée", "Mur", "Nuit des étoiles"].map((text) => html.indexOf(text));
    expect(lines).toEqual([...lines].sort((a, b) => a - b));
    // Comptée avec l'urgence (`.status-alarm`), dans le bloc que la page ouverte pousse au-dessus d'elle.
    expect(html).toContain('<div class="colony-status status-alarm status-lifted">');
    expect(html.indexOf("status-lifted")).toBeLessThan(html.indexOf("status-risks"));
    expect(render(alarm)).not.toContain("status-lifted");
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
