import { describe, expect, it } from "vitest";
import { addToast, MAX_VISIBLE_TOASTS, pruneToasts, toastLabel, visibleToasts, withoutPage, type QueuedToast } from "../src/toastQueue";

const TTL = 6000;
function push(list: QueuedToast<null>[], id: number, text: string, now: number): QueuedToast<null>[] {
  return addToast(list, { id, text, target: null }, now, TTL);
}

describe("file des notifications", () => {
  it("fusionne deux notifications identiques rapprochées avec un compteur", () => {
    let list = push([], 1, "Un pillard est mort", 0);
    list = push(list, 2, "Raid repoussé", 100);
    list = push(list, 3, "Un pillard est mort", 200);
    expect(list.map((t) => [t.id, t.count])).toEqual([[2, 1], [1, 2]]);
    expect(toastLabel(list[1])).toBe("Un pillard est mort ×2");
    expect(toastLabel(list[0])).toBe("Raid repoussé");
    // La fusion relance la durée de vie.
    expect(list[1].expires).toBe(200 + TTL);
  });

  it("ne fusionne pas avec une notification déjà échue", () => {
    let list = push([], 1, "Un pillard est mort", 0);
    list = push(list, 2, "Un pillard est mort", TTL + 1);
    expect(list.map((t) => t.count)).toEqual([1, 1]);
    expect(pruneToasts(list, TTL + 1).map((t) => t.id)).toEqual([2]);
  });

  it("montre au plus quatre notifications, les plus récentes d'abord, et compte les repliées", () => {
    let list: QueuedToast<null>[] = [];
    for (let i = 1; i <= 7; i++) list = push(list, i, `événement ${i}`, i);
    const { shown, folded } = visibleToasts(list);
    expect(MAX_VISIBLE_TOASTS).toBe(4);
    expect(shown.map((t) => t.id)).toEqual([7, 6, 5, 4]);
    expect(folded).toBe(3);
  });

  it("ne répète pas la page déjà affichée, garde tout le reste", () => {
    let list = push([], 1, "Une place à l’ombre · Jules et Clara · 36,0 °C dehors.", 0);
    list = push(list, 2, "Raid repoussé", 1);
    expect(withoutPage(list, "Une place à l’ombre").map((t) => t.id)).toEqual([2]);
    expect(withoutPage(list, "Les pieds au sec")).toHaveLength(2);
    expect(withoutPage(list, undefined)).toBe(list);
    // Le dallage reporté s'ouvre sous un autre titre que ses messages.
    list = push(list, 3, "Les pieds au sec · Lea · (26, 30) · Report de 5 min · rien réservé", 2);
    expect(withoutPage(list, "Reprendre le seuil").map((t) => t.id)).toEqual([1, 2]);
    expect(withoutPage(list, "Les pieds au sec").map((t) => t.id)).toEqual([1, 2]);
  });

  it("tait le partage déjà lu dans la page du panier, pas les autres repas", () => {
    let list = push([], 1, "Repas · Première récolte · Louis et Marie ont partagé deux légumes.", 0);
    list = push(list, 2, "Repas · Marie · repas livré par Louis", 1);
    list = push(list, 3, "Première récolte", 2);
    expect(withoutPage(list, "Repas · Première récolte").map((t) => t.id)).toEqual([2, 3]);
    expect(withoutPage(list, "Repas · Panier reporté")).toHaveLength(3);
  });

  it("rend la même liste quand rien n'est échu", () => {
    const list = push([], 1, "a", 0);
    expect(pruneToasts(list, 10)).toBe(list);
  });
});
