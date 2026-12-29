import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { JournalPanel, type JournalPanelProps } from "../src/JournalPanel";
import { addDoubt, describeDoubt, NO_DOUBT, proveOrders } from "../src/net/orderDoubt";
import { MAX_ROOM_FULL } from "../src/net/LockstepClient";
import { addToast, pruneToasts, visibleToasts, type QueuedToast } from "../src/toastQueue";

const cut = (unsent: number, unanswered: number, receipts: string[] = []) => ({ unsent, unanswered, receipts });
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");

describe("ordres sans réponse après une coupure", () => {
  it("survit à la file des messages, repliée par un raid puis échue", () => {
    let toasts: readonly QueuedToast<null>[] = addToast([], { id: -1, text: "Connexion rétablie", target: null }, 0, 6000);
    const doubt = addDoubt(undefined, cut(0, 1));
    for (let id = 0; id < 5; id++) toasts = addToast(toasts, { id, text: "Raid " + id, target: null }, 100 + id, 6000);
    expect(visibleToasts(toasts).shown.map((t) => t.text)).not.toContain("Connexion rétablie");
    expect(pruneToasts(toasts, 7000)).toEqual([]);
    expect(describeDoubt(doubt)?.title).toBe("1 ordre sans réponse");
  });

  it("cumule deux coupures et ne s'efface que sur preuve ou accord", () => {
    const doubt = addDoubt(addDoubt(undefined, cut(0, 2, ["a", "b"])), cut(1, 1, ["c"]));
    expect(describeDoubt(doubt)?.title).toBe("3 ordres sans réponse · 1 ordre non envoyé");
    // Le reçu d'un autre joueur ne prouve rien.
    expect(proveOrders(doubt, ["z"])).toBe(doubt);
    const less = proveOrders(doubt, ["a", "c", "z"]);
    expect(less).toEqual(cut(1, 1, ["b"]));
    // La même preuve relue ne compte pas deux fois.
    expect(proveOrders(less, ["a", "c"])).toBe(less);
    expect(describeDoubt(proveOrders(cut(0, 1, ["b"]), ["b"]))).toBeUndefined();
    expect(describeDoubt(NO_DOUBT)).toBeUndefined();
  });

  it("ne conclut pas à un échec et n'annonce aucun renvoi", () => {
    const { text } = describeDoubt(cut(0, 1))!;
    expect(text).toContain("peut-être appliqué");
    expect(text).toContain("Rien n’est renvoyé automatiquement");
    expect(text).not.toMatch(/perdu|échou|refus/);
    // Rien ne prouve non plus que l'ordre soit arrivé, ni même parti.
    expect(text).toContain("rien ne dit s’il est arrivé");
    expect(text).not.toMatch(/parti /);
  });

  it("reste attaché au serveur, à la salle et au nom, et ne donne aucun ordre", () => {
    expect(app).toContain(`JSON.stringify([session.server, session.room, session.name]) : "";`);
    const tag = app.slice(app.indexOf("const own = doubt"), app.indexOf("const pinned ="));
    expect(tag).not.toMatch(/issue\(|encode|bridgeRef|worldRef|localStorage/);
  });

  it("laisse toujours sortir de la connexion, et ne répète pas « salle pleine » en message", () => {
    const lobby = app.slice(app.indexOf("const leave = <>"));
    expect(lobby.match(/\{leave\}/g)).toHaveLength(2);
    expect(lobby).toContain("{(abandoned || full) && (");
    expect(app).toContain(`if (state.phase === "connecting" || state.phase === "closed")`);
  });

  it("garde le compte sur les cartes de connexion pendant « Réessayer », sans le compter deux fois", () => {
    const kept = addDoubt(undefined, cut(0, 1));
    // Client neuf, refusé d'entrée : il n'a rien à ajouter.
    expect(describeDoubt(addDoubt(kept, NO_DOUBT))?.title).toBe("1 ordre sans réponse");
    const lobby = app.slice(app.indexOf("const leave = <>"));
    expect(lobby).toContain("describeDoubt(addDoubt(kept, net?.atRisk ?? NO_DOUBT))");
    expect(lobby.match(/\{doubtLine\}/g)).toHaveLength(2);
    // Le compte passe d'un côté à l'autre dans le même rendu, et par siège.
    expect(app).toMatch(/keepDoubt\(netState\.atRisk\);[^}]*setNet\(null\);/);
    expect(app).toContain("kept={doubts[seat]}");
  });

  it("annonce une durée d'attente proche de celle qu'imposent les essais", () => {
    const seconds = Number(/nouveaux essais pendant (\d+) secondes environ/.exec(app)?.[1]);
    // Mesuré : 40 à 48 s. Une seconde d'attente par essai est un minimum, la connexion s'y ajoute.
    expect(seconds).toBeGreaterThan(MAX_ROOM_FULL);
    expect(seconds).toBeLessThanOrEqual(48);
  });

  it("s'ouvre dans le Journal, à part des événements de la partie", () => {
    const props: JournalPanelProps = {
      openAlbum: () => {}, entries: [{ seq: 1, tick: 0, kind: 1, arg: 0, text: "Raid repoussé" }], ticksPerDay: 14400, clockOffsetTicks: 0,
      filter: "all", onFilterChange: () => {}, onClose: () => {}, resolveTarget: () => null, onActivate: () => {},
    };
    const html = renderToStaticMarkup(createElement(JournalPanel, { ...props, own: { ...describeDoubt(cut(0, 1))!, onSeen: () => {} } }));
    const [before, list] = html.split('<ul class="journal-list">');
    expect(before).toMatch(/1 ordre sans réponse.*Pour vous seul.*C’est noté/);
    expect(list).toContain("Raid repoussé");
    expect(list).not.toContain("sans réponse");
    expect(renderToStaticMarkup(createElement(JournalPanel, props))).not.toContain("journal-own");
  });
});

describe("sauvegarde refusée", () => {
  it("devient une étiquette durable, pas un message posé sur l'urgence", () => {
    expect(app).not.toMatch(/flash\([^)]*storageAdvice/);
    expect(app.match(/setStorageFailure\(\{ title: [^}]*text: storageAdvice\(e\) \}\)/g)).toHaveLength(2);
    // Seule une écriture réussie l'efface sans l'accord du joueur, avant d'annoncer « Partie sauvegardée ».
    expect(app).toMatch(/setStorageFailure\(undefined\);\s+flash\("Partie sauvegardée"\)/);
  });
});
