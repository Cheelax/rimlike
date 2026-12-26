/**
 * `SHORTCUTS` (`src/shortcuts.ts`) : l'aide ne doit jamais diverger de la
 * vraie barre d'outils (`src/tools.ts`) ni s'attribuer deux fois la même
 * touche dans un même contexte. Module pur, sans DOM.
 */

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ColonistBar } from "../src/ColonistBar";
import { type Selected, selectionHelp, SHORTCUTS } from "../src/shortcuts";
import { TOOLS } from "../src/tools";
import { DOCK_GROUPS } from "../src/ui/navigation";

/**
 * Découpe une colonne « touche(s) » en touches atomiques : un « / » entouré
 * d'espaces sépare des touches indépendantes (« Q / E », « 1 / 2 / 3 »),
 * jamais un « / » collé aux lettres (« Ctrl/Cmd + A » reste une seule touche
 * composée) — convention documentée dans `shortcuts.ts`.
 */
function atomicKeys(keys: string): string[] {
  return keys.split(" / ").map((k) => k.trim());
}

describe("SHORTCUTS", () => {
  it("n'a que des touches et des libellés non vides", () => {
    expect(SHORTCUTS.length).toBeGreaterThan(0);
    for (const s of SHORTCUTS) {
      expect(s.keys.trim().length).toBeGreaterThan(0);
      expect(s.action.trim().length).toBeGreaterThan(0);
    }
  });

  it("n'attribue aucune touche deux fois parmi les outils", () => {
    const seen = new Set<string>();
    for (const s of SHORTCUTS.filter((s) => s.group === "outils")) {
      for (const k of atomicKeys(s.keys)) {
        expect(seen.has(k)).toBe(false);
        seen.add(k);
      }
    }
  });

  it("n'attribue aucune touche deux fois parmi les raccourcis globaux (hors outils)", () => {
    const seen = new Set<string>();
    for (const s of SHORTCUTS.filter((s) => s.group !== "outils")) {
      for (const k of atomicKeys(s.keys)) {
        expect(seen.has(k)).toBe(false);
        seen.add(k);
      }
    }
  });

  it("liste chaque outil de la barre qui a une touche", () => {
    const outilsKeys = new Set(
      SHORTCUTS.filter((s) => s.group === "outils").flatMap((s) => atomicKeys(s.keys)),
    );
    for (const tool of TOOLS.filter((t) => t.key !== "")) {
      expect(outilsKeys.has(tool.key)).toBe(true);
    }
  });
});

describe("indications des fiches et des portraits", () => {
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  const all: readonly Selected[] = ["animal", "colonist", "group", "stranger"];

  it("à la souris : textes inchangés", () => {
    expect(all.map((who) => selectionHelp(who, false))).toEqual([
      "touche H : bascule la chasse · clic droit avec un colon sélectionné : attaquer",
      "clic droit : y aller, ou attaquer un ennemi ou un animal",
      "clic droit : y aller tous, ou attaquer un ennemi ou un animal",
      "clic droit : y aller, ou attaquer un ennemi ou un animal",
    ]);
  });

  it("au doigt : ni touche ni clic, et le chemin indiqué existe", () => {
    const [animal, colonist, group, stranger] = all.map((who) => selectionHelp(who, true));
    // « Chasser », « Apprivoiser » et « Troc » ont leur bouton ; un pillard ne reçoit aucun ordre.
    expect([animal, stranger]).toEqual([null, null]);
    for (const text of [colonist, group]) {
      expect(text).not.toMatch(/clic|touche|Maj|·/i);
      expect(text).toMatch(/^Colonie, puis Travail : /);
    }
    expect(DOCK_GROUPS.find((g) => g.id === "colony")?.label).toBe("Colonie");
    expect(app).toContain('{ id: "work", group: "colony", label: "Travail",');
  });

  it("les quatre fiches passent par là, avec le pointeur de l'écran", () => {
    expect(app).toContain("const text = selectionHelp(who, touch);");
    for (const call of ['selectionHelpLine("group")', 'selectionHelpLine("animal")', 'selectionHelpLine(sel.hostile || sel.trader ? "stranger" : "colonist")']) expect(app.split(call)).toHaveLength(2);
    expect(app).not.toMatch(/className="help">[^<]*(?:clic droit|touche [A-Z])/);
  });

  it("portraits : « Priorités » sans sa touche au doigt", () => {
    const badge = { id: 1, name: "Ada", initial: "A", color: "#000000", hp: 100, downed: false, sleeping: false, sick: false, mood: 80, job: "", traits: [] };
    const button = (touch?: boolean) => /<button class="colonist-priorities".*<\/button>/.exec(renderToStaticMarkup(createElement(ColonistBar, {
      colonists: [badge], selection: [], onSelect: () => {}, onFocus: () => {}, onPriorities: () => {}, touch })))![0];
    expect(button()).toContain('title="Priorités de travail de chaque colon · J"');
    expect(button()).toMatch(/>Priorités(?:<!-- -->)? · J</);
    expect(button(true)).not.toContain("· J");
    expect(button(true)).toContain(">Priorités<");
    expect(app).toMatch(/<ColonistBar[^]*?touch=\{touch\}\n\s*\/>/);
  });
});
