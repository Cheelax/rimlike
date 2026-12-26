import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AidPanel } from "../src/AidPanel";
import { Prairie } from "../src/Prairie";

const none = () => {};
const net = { settlements: [], caravans: [], aid: { entries: [], hours: 0, hourMs: 1000, received: 0, tickMs: 0, persistence: "disk" } } as unknown as ComponentProps<typeof Prairie>["net"];
const fire = (open: boolean, hidden = false) => renderToStaticMarkup(createElement(Prairie, {
  open, hidden, show: none, net, tile: 1, send: none, focus: none, follow: none, draw: none, herd: 0, fires: 0, names: {},
  front: { up: { tile: 1 }, down: { tile: 2 }, wind: 0, day: 3, deadline: 10 } as unknown as ComponentProps<typeof Prairie>["front"],
  plan: async () => new Uint32Array(), watch: async () => new Uint32Array(), relief: async () => new Uint32Array(),
}));

it("feu de prairie : l'étiquette ne dit « ouvert » que si le suivi est à l'écran", () => {
  expect(fire(false)).toContain('aria-expanded="false"');
  expect(fire(false)).not.toContain("<aside");
  expect(fire(true)).toContain('aria-expanded="true"');
  expect(fire(true)).toContain('class="first-steps aid-panel prairie"');
  // Derrière un panneau : gardé avec ses réglages, sans place ni classe qui en réserverait une.
  expect(fire(true, true)).toContain('aria-expanded="false"');
  expect(fire(true, true)).toMatch(/<aside hidden="" aria-label="Le vent des brandons">/);
});

it("carnet d'entraide : masqué, il garde sa saisie sans réserver de place", () => {
  const book = (hidden: boolean) => renderToStaticMarkup(createElement(AidPanel, {
    hidden, net, tile: 1, globe: {} as ComponentProps<typeof AidPanel>["globe"], contract: [], status: [4, 0], send: none, close: none, compare: none,
  }));
  expect(book(false)).toContain('class="first-steps aid-panel"');
  expect(book(true)).toMatch(/^<aside hidden="" aria-label=/);
});

it("une seule page à la fois : carnet, feu de prairie et pages de gauche s'effacent l'un pour l'autre", () => {
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  // Un seul état pour les deux : ouvrir l'un ferme l'autre.
  expect(app).toContain("const [aidLeaf, setAidLeaf] = useState<string>();");
  expect(app).toContain('const bookOpen = aidLeaf === "book", fireOpen = !!ownCamp && !!front && aidLeaf === fireKey, aidOpen = bookOpen || fireOpen;');
  // La feuille de style cache tout feuillet sous une page de gauche : aucune ne reste ouverte avec le feu de prairie.
  expect(app).toContain("const free = compact ? clear : activePanel === null && !stats.inspect && !aidOpen;");
  expect(app).toContain("const clear = pageVisible && !aidOpen;");
  // Couverts par un panneau, leur étiquette les ramène devant au lieu de les fermer sans rien montrer.
  expect(app).toContain("const aidHidden = !pageVisible && crowded;");
  expect(app).toContain("if (leaf && aidHidden) {\n      closePanel();\n      actionsRef.current?.clearSelection();");
  expect(app).toContain("onClick={() => openBook(!bookOpen || aidHidden)}");
});
