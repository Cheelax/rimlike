import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { BuildPost, handFocus } from "../src/BuildPost";
import { initSync } from "../src/wasm/sim.js";
import { SimHandle } from "../src/sim/SimHandle";
import { encodeSecureBuild } from "../src/sim/commands";
import { SimBridge } from "../src/worker/SimBridge";
import { queueSiteOrder } from "../src/worker/siteOrder";
import type { SiteResult } from "../src/worker/protocol";

afterEach(() => vi.unstubAllGlobals());

/** Bridge réel devant un Worker muet : les réponses sont données à la main. */
function silent(mode: "solo" | "multi") {
  const sent: { site?: number; bytes: number[] }[] = [];
  let answer: (event: { data: unknown }) => void = () => {};
  vi.stubGlobal("Worker", class {
    addEventListener(type: string, listener: typeof answer) { if (type === "message") answer = listener; }
    postMessage(m: { type: string; site?: number; bytes: Uint8Array }) { if (m.type === "issue") sent.push({ site: m.site, bytes: [...m.bytes] }); }
  });
  const noop = () => {}, results: SiteResult[] = [];
  const bridge = new SimBridge({
    onMap: noop, onOverlays: noop, onIndoor: noop, onFire: noop, onFrame: noop, onNet: noop, onSaved: noop, onLoaded: noop, onError: noop,
    onSiteResult: (_plan, result) => { results.push(result); },
  });
  bridge.start(mode === "solo" ? { mode, seed: 1, width: 32, height: 32, difficulty: 0, biome: 4, dayScale: 1 } : { mode, server: "", room: "", name: "" });
  return {
    bridge, sent, results,
    result: (plan: number, tick: number, result: SiteResult) => answer({ data: { type: "siteResult", plan, tick, result } }),
    frame: (tick: number, ...plans: number[]) => answer({ data: { type: "frame", tick, passageRisks: new Uint32Array([0, ...plans.flatMap((plan) => [plan, 1, 1, 3, 1])]) } }),
    loaded: (error?: string) => answer({ data: { type: "loaded", error } }),
  };
}
const order = () => new Uint8Array([47, 5]);

it("en pause : un seul envoi par chantier, reçu effacé ou non, sans bloquer un autre chantier", () => {
  const { bridge, sent, result, frame } = silent("solo");
  frame(10, 5, 6);
  bridge.issue(order(), 5, bridge.scene, "Poste (26, 26)");
  // Double appui avant même la réponse, puis après, et l'annulation que le moteur refuserait.
  bridge.issue(order(), 5, bridge.scene, "Poste (26, 26)");
  result(5, 10, "queued");
  bridge.issue(order(), 5, bridge.scene, "Poste (26, 26)");
  bridge.issue(order(), 5, bridge.scene, "Annulation");
  // Une image du même tick, partie avant la pause, ne prouve rien.
  frame(10, 5, 6);
  expect(sent.map((s) => s.site)).toEqual([5]);
  expect(bridge.siteOrder(5)).toBe("Poste (26, 26)");
  bridge.issue(order(), 6, bridge.scene, "Annulation");
  bridge.issue(order());
  expect(sent.map((s) => s.site)).toEqual([5, 6, undefined]);
});

it("un ordre refusé peut être redonné, un plan remplacé ou une partie chargée n'est pas bloqué", () => {
  const { bridge, sent, result, frame, loaded } = silent("solo");
  bridge.issue(order(), 5);
  result(5, 10, "queued");
  // Appliqué : le risque a disparu, rien à redonner. Il revient plus tard : l'ordre a de nouveau un sens.
  frame(11, 7);
  expect(bridge.siteOrder(5)).toBe("Ordre");
  expect(bridge.siteOrder(7)).toBeUndefined();
  frame(12, 7, 5);
  expect(bridge.siteOrder(5)).toBeUndefined();
  expect(sent).toHaveLength(1);
  bridge.issue(order(), 5);
  expect(sent).toHaveLength(2);
  // Chargement raté : la partie continue, le verrou aussi. Réussi : le même numéro désigne un autre plan.
  loaded("illisible");
  expect(bridge.siteOrder(5)).toBe("Ordre");
  loaded();
  expect(bridge.siteOrder(5)).toBeUndefined();
  expect(sent).toHaveLength(2);
});

it("à deux : l'attente, puis la coupure, gardent le verrou sans rien renvoyer", () => {
  const { bridge, sent, results, result, frame } = silent("multi");
  bridge.issue(order(), 5);
  result(5, 10, "pending");
  // Le relais n'a pas répondu : les pas qui passent ne disent rien de cet ordre.
  frame(40, 5);
  bridge.issue(order(), 5);
  expect(bridge.siteOrder(5)).toBe("Ordre");
  result(5, 40, "unknown");
  frame(40, 5);
  expect(bridge.siteOrder(5)).toBe("Ordre");
  frame(41, 5);
  expect(bridge.siteOrder(5)).toBeUndefined();
  expect(sent).toHaveLength(1);
  expect(results).toEqual(["pending", "unknown"]);
  bridge.issue(order(), 5);
  expect(sent).toHaveLength(2);
});

it("la carte pose la raison de l'attente sur ses boutons cachés, sans dire l'ordre exécuté", () => {
  const { bridge } = silent("solo");
  const card = (plan = 5, pending = false) => renderToStaticMarkup(createElement(BuildPost, { renderer: null, bridge, plan, pawn: 3, speed: 1, pending }));
  const free = /<div class="site-acts"><small tabindex="-1"[^>]*><\/small><div><button>Annuler ce chantier<\/button>/i;
  // Les boutons restent en place, cachés par la feuille de style : ni leur nombre ni leur hauteur ne change.
  const held = /<div class="site-acts" data-waiting="true"><small tabindex="0"[^>]*>[^<]+<\/small><div><button>Annuler ce chantier<\/button>/i;
  expect(card()).not.toContain("Déjà demandé");
  expect(card()).toMatch(free);
  bridge.issue(order(), 5, bridge.scene, "Poste (26, 26)");
  // Reçu effacé ou non : la carte ne dépend que du verrou. Aucun bouton gris sans explication.
  expect(card()).toContain("Déjà demandé : Poste (26, 26). Réessai possible au prochain pas si le risque reste.");
  expect(card()).toMatch(held);
  expect(card()).not.toMatch(/exécuté|réussi/);
  expect(card(5, true)).toContain("Déjà demandé : Poste (26, 26). Réponse attendue, dix secondes au plus.");
  // L'autre chantier : libre en solo, retenu à deux le temps de la réponse, et il le dit.
  expect(card(6)).toMatch(free);
  expect(card(6, true)).toContain("Un autre chantier attend sa réponse, dix secondes au plus. Celui-ci sera libre ensuite.");
  expect(card(6, true)).toMatch(held);
  const source = readFileSync(new URL("../src/BuildPost.tsx", import.meta.url), "utf8");
  expect(source).not.toContain("disabled");
  // Seule la carte touchée défile jusqu'à la raison, une fois. Entrée maintenue ne renvoie rien au retour des boutons.
  expect(source).toContain('else if (press) at.scrollIntoView({ block: "nearest" });');
  expect(source).toContain('if (event.repeat && event.key === "Enter") event.preventDefault();');
  const css = readFileSync(new URL("../src/ui/colony.css", import.meta.url), "utf8");
  expect(css).toContain(".site-acts { display: grid; width: 100%; }");
  expect(css).toContain(".site-acts > * { grid-area: 1 / 1; }");
  expect(css).toContain(".site-acts[data-waiting] > div { visibility: hidden; }");
});

it("le clavier passe à la raison puis revient au bouton, sans suivre un joueur parti ailleurs", () => {
  const go = (waiting: boolean, active: string, keyboard = true) => handFocus(waiting, active, "page", "raison", "bouton", keyboard);
  // Le navigateur a pu retirer le focus du bouton caché avant nous.
  expect(go(true, "bouton")).toBe("raison");
  expect(go(true, "page")).toBe("raison");
  expect(go(false, "raison")).toBe("bouton");
  for (const waiting of [true, false]) expect(go(waiting, "autre bouton")).toBeUndefined();
  expect(go(false, "page")).toBeUndefined();
  // Souris ou doigt : Espace doit rester la pause, donc rien ne prend le focus.
  expect(go(true, "bouton", false)).toBeUndefined();
  expect(go(false, "page", false)).toBeUndefined();
});

it("à deux : pendant l'attente d'un chantier, un autre n'envoie rien, puis se libère", () => {
  const { bridge, sent, result } = silent("multi");
  bridge.issue(order(), 5);
  result(5, 10, "pending");
  bridge.issue(order(), 6);
  expect(sent.map((s) => s.site)).toEqual([5]);
  expect(bridge.siteOrder(6)).toBeUndefined();
  result(5, 40, "unknown");
  bridge.issue(order(), 6);
  expect(sent.map((s) => s.site)).toEqual([5, 6]);
  // La limite annoncée au joueur est celle du Worker.
  const worker = readFileSync(new URL("../src/worker/sim.worker.ts", import.meta.url), "utf8");
  expect(worker).toContain("setTimeout(() => client.forgetSite(), 10000)");
});

beforeAll(() => {
  initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });
});

it.each([
  [380, false, "queued"],
  [381, false, "late"],
  [380, true, "queued"],
  [381, true, "late"],
] as const)("réception après %i ticks, annulation %s", async (ticks, cancel, expected) => {
  const sim = await SimHandle.restore(readFileSync(new URL("../../../crates/sim/tests/fixtures/bench-v48.bin", import.meta.url)));
  try {
    const cmd = encodeSecureBuild(240, 3, cancel ? undefined : sim.buildPost(240, 3));
    sim.step(ticks);
    expect(queueSiteOrder(sim, cmd, 240)).toBe(expected);
    expect(sim.pendingLen()).toBe(1);
    sim.step(1);
    expect(sim.buildPost(240, 3)[0]).toBe(expected === "queued" && !cancel ? 2 : 1);
  } finally {
    sim.dispose();
  }
});
