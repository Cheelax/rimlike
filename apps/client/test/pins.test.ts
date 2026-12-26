import { expect, it } from "vitest";
import { pageOf, restoreFact } from "../src/album";
import { changeRoom, combine, decodePins, dropRescue, LIMIT, loadLocal, readRescue, readRoom, roomKey, saveLocal, savePlayer, saveRescue, saveRescueView, storageAdvice } from "../src/pins";

function storage() {
  const values: Record<string, string> = {};
  return {
    getItem: (key: string) => values[key] ?? null,
    setItem: (key: string, value: string) => { values[key] = value; },
    removeItem: (key: string) => { delete values[key]; },
  } as Storage;
}
const visit = restoreFact([26, 11, 15000, 14400, 0]);
const work = restoreFact([1, 11, 1, 2, 0]);

it("conserve l’ouvrage épinglé malgré sa disparition et mélange le journal sans doublon", () => {
  const fire = restoreFact([36, 12, 15000, 14400, 0]);
  const list = combine([restoreFact([1, 11, 1, 2, 1]), fire], [visit, work]);
  expect(list).toEqual([work, visit, fire]);
  expect(pageOf(list, [0, 1, 2]).text).not.toContain("disparu");
  expect(JSON.stringify(pageOf(list, [0, 1, 2]))).not.toMatch(/facts|key|15000/);
});

it("isole deux sauvegardes identiques et retrouve le point antérieur, sans inclure les faits dans le snapshot", () => {
  const store = storage();
  const pins = [visit];
  saveLocal(store, "save", "AA==", pins);
  const old = store.getItem("save")!;
  pins.push(work);
  expect(loadLocal(store, old).pins).toEqual([visit]);
  expect(old).not.toMatch(/15000|facts|pins/);
  expect(loadLocal(storage(), old).pins).toEqual([]);
  saveLocal(store, "save", "AA==", []);
  expect(store.getItem("save")).not.toBe(old);
  expect(loadLocal(store, store.getItem("save")!).pins).toEqual([]);
  expect(loadLocal(store, old).warning).toBeTruthy();
  expect(loadLocal(store, "AA==")).toEqual({ data: "AA==", pins: [], warning: "" });
});

it("l’épingle des retrouvailles reste privée pour le profil qui la choisit", async () => {
  const pin = restoreFact([62, 36, 35, 1, 3]);
  const store = storage();
  const a = await roomKey("wss://site", "camp", "a", 9);
  const b = await roomKey("wss://site", "camp", "b", 9);
  expect(changeRoom(store, a, 6200, [], [pin])).toBe("");
  expect(readRoom(store.getItem(b), 6300)).toEqual([]);
  expect(store.getItem(a)).not.toMatch(/Victor|Zoe|retrouv/);
  expect(combine([pin], readRoom(store.getItem(a), 6300))).toEqual([pin]);
});

it("préserve le dernier point si le quota bloque la seconde écriture", () => {
  const store = storage();
  saveLocal(store, "save", "AA==", [visit]);
  const put = store.setItem;
  store.setItem = (k, v) => { if (k === "save") throw Error("quota"); put(k, v); };
  expect(() => saveLocal(store, "save", "AQ==", [])).toThrow("quota");
  expect(loadLocal(store, store.getItem("save")!).pins).toEqual([visit]);
});

it("refuse les champs libres, doublons, tableaux excessifs et références hors catalogue", () => {
  for (const raw of ["{", "null", '[{"title":"secret"}]', "[[0,41,2,2,1]]", "[[26,1,1,0,0]]",
    "[[2,0,0,1,2]]", JSON.stringify([visit.facts, visit.facts]), " ".repeat(2049),
    JSON.stringify(Array.from({ length: LIMIT + 1 }, (_, i) => [26, i, 1, 14400, 0]))]) {
    expect(() => decodePins(raw)).toThrow();
  }
});

it("distingue serveur, colonie, joueur et refondation sans conserver les noms", async () => {
  const key = (server = "site", room = "colonie", player = "profil", date = 1) =>
    roomKey("wss://" + server, room, player, date);
  const keys = await Promise.all([key(), key("autre"), key("site", "autre"),
    key("site", "colonie", "autre"), key("site", "colonie", "profil", 2)]);
  expect(new Set(keys).size).toBe(5);
  expect(keys.join()).not.toMatch(/site|profil|colonie/);
  expect(await key()).toBe(keys[0]);
});

it("masque les faits futurs, évite l’écrasement périmé et retire la dernière épingle", () => {
  const store = storage();
  expect(changeRoom(store, "k", 30, [], [work])).toBe("");
  expect(() => readRoom(store.getItem("k"), 29)).toThrow(/précède/);
  expect(changeRoom(store, "k", 31, [], [visit])).toMatch(/ailleurs/);
  expect(readRoom(store.getItem("k"), 31)).toEqual([work]);
  expect(changeRoom(store, "k", 31, [work], [])).toBe("");
  expect(store.getItem("k")).toBeNull();
  store.getItem = () => { throw Error("refus"); };
  expect(() => changeRoom(store, "k", 33, [], [work])).toThrow("refus");
});

it("garde la copie de secours à part de la sauvegarde du joueur et de son album", () => {
  const store = storage();
  saveLocal(store, "save", "AA==", [visit], 7);
  const saved = store.getItem("save")!;
  saveRescue(store, { data: "BB==", pins: [work], seed: 9, day: 4 });
  expect(store.getItem("save")).toBe(saved);
  expect(loadLocal(store, saved)).toMatchObject({ data: "AA==", pins: [visit], seed: 7, warning: "" });
  expect(readRescue(store, 128)).toEqual({ data: "BB==", pins: [work], seed: 9, day: 4 });
  // La plus récente remplace la précédente, la sauvegarde du joueur l'efface sans rien perdre d'autre.
  saveRescue(store, { data: "CC==", pins: [], seed: null, day: 5 });
  expect(readRescue(store, 128)).toEqual({ data: "CC==", pins: [], seed: null, day: 5 });
  dropRescue(store);
  expect(readRescue(store, 128)).toBeNull();
  expect(store.getItem("save")).toBe(saved);
});

/** Stockage borné : `setItem` refuse au-delà de `room` caractères, comme un navigateur plein. */
function bounded(room: number) {
  const store = storage(), sizes = new Map<string, number>(), put = store.setItem, drop = store.removeItem;
  store.setItem = (k, v) => {
    const others = [...sizes].reduce((n, [key, size]) => n + (key === k ? 0 : size), 0);
    if (others + v.length > room) throw Object.assign(Error("plein"), { name: "QuotaExceededError" });
    sizes.set(k, v.length); put(k, v);
  };
  store.removeItem = (k) => { sizes.delete(k); drop(k); };
  return store;
}
const interrupted = { data: "B".repeat(600), pins: [work], seed: 9, day: 4 };

it("rend la place de la copie de secours à la sauvegarde, seulement si elle suffit", () => {
  const enough = bounded(1000);
  saveRescue(enough, interrupted);
  savePlayer(enough, "save", "C".repeat(600), [visit], 7);
  expect(loadLocal(enough, enough.getItem("save")!)).toMatchObject({ data: "C".repeat(600), pins: [visit], warning: "" });
  expect(readRescue(enough, 128)).toBeNull();

  const full = bounded(1000);
  savePlayer(full, "save", "AA==", [visit], 7);
  saveRescue(full, interrupted);
  const saved = full.getItem("save")!;
  expect(() => savePlayer(full, "save", "C".repeat(2000), [], 7)).toThrow("plein");
  expect(full.getItem("save")).toBe(saved);
  expect(loadLocal(full, saved)).toMatchObject({ data: "AA==", pins: [visit], warning: "" });
  expect(readRescue(full, 128)).toEqual(interrupted);
});

it("ne touche pas à la copie de secours quand le stockage est refusé", () => {
  const store = storage();
  saveRescue(store, interrupted);
  store.setItem = () => { throw Object.assign(Error("non"), { name: "SecurityError" }); };
  expect(() => savePlayer(store, "save", "AA==", [])).toThrow("non");
  expect(readRescue(store, 128)).toEqual(interrupted);
});

it("dit quoi faire selon la cause, sans renvoyer vers une sauvegarde qui échouera", () => {
  const advice = (name: string) => storageAdvice(Object.assign(Error("x"), { name }));
  for (const name of ["QuotaExceededError", "NS_ERROR_DOM_QUOTA_REACHED"]) expect(advice(name)).toMatch(/plein.*onglet ouvert.*Libérez/);
  expect(advice("SecurityError")).toMatch(/refuse.*onglet ouvert.*prochaine partie/);
  for (const name of ["QuotaExceededError", "SecurityError"]) expect(advice(name)).not.toMatch(/Sauvegarder|Error/);
  expect(storageAdvice(undefined)).toMatch(/onglet ouvert/);
});

it("rend au joueur la vue de sa partie interrompue, et la refuse si la caméra ne peut pas la reprendre", () => {
  const store = storage(), view = { x: 67.25, z: 40.5, zoom: 2.4, turns: -1 };
  saveRescue(store, { ...interrupted, view });
  expect(readRescue(store, 128)).toEqual({ ...interrupted, view });
  // Hors de la carte, au-delà du zoom, incomplète ou d'un autre type : la partie se reprend, sans cette vue.
  for (const wrong of [null, 3, "x", {}, { ...view, x: -1 }, { ...view, z: 129 }, { ...view, zoom: 0 }, { ...view, zoom: 9 }, { ...view, x: "67" }, { ...view, x: null }, { ...view, turns: 0.5 }]) {
    store.setItem("rimlike.rescue.v1", JSON.stringify({ data: "AA==", pins: "[]", seed: 9, day: 4, view: wrong }));
    const copy = readRescue(store, 128)!;
    expect(copy, JSON.stringify(wrong)).toMatchObject({ data: "AA==", seed: 9, day: 4 });
    expect(copy.view, JSON.stringify(wrong)).toBeUndefined();
  }
  // Copie écrite avant cette version.
  store.setItem("rimlike.rescue.v1", '{"data":"AA==","pins":"[]","seed":9,"day":4}');
  expect(readRescue(store, 128)).toEqual({ data: "AA==", pins: [], seed: 9, day: 4 });
});

it("au départ, met à jour la vue de sa copie sans toucher à la partie ni à celle d'un autre onglet", () => {
  const store = storage(), view = { x: 10, z: 20, zoom: 3, turns: 0 }, later = { ...view, x: 12 };
  saveRescueView(store, interrupted.data, view, 128); // aucune copie : rien n'est créé
  expect(readRescue(store, 128)).toBeNull();
  saveRescue(store, { ...interrupted, view });
  saveRescueView(store, interrupted.data, later, 128);
  expect(readRescue(store, 128)).toEqual({ ...interrupted, view: later });
  saveRescueView(store, "CC==", view, 128);
  expect(readRescue(store, 128)).toEqual({ ...interrupted, view: later });
  // Écriture refusée : la copie d'avant reste entière.
  store.setItem = () => { throw Error("plein"); };
  expect(() => saveRescueView(store, interrupted.data, view, 128)).toThrow("plein");
  expect(readRescue(store, 128)).toEqual({ ...interrupted, view: later });
});

it("ne propose jamais une copie de secours illisible", () => {
  for (const raw of ["", "{", "null", "3", '{"data":1,"pins":"[]","seed":1,"day":1}', '{"data":"AA==","seed":1,"day":1}', '{"data":"AA==","pins":"[]","seed":1}']) {
    const store = storage();
    store.setItem("rimlike.rescue.v1", raw);
    expect(readRescue(store, 128), raw).toBeNull();
  }
});
