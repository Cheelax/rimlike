import { restoreFact, type Keepsake } from "./album";
import { validView, type View } from "./framing";

export const LIMIT = 24;
const PREFIX = "rimlike.album.v1.";
export const INVALID = "Album illisible. Les données existantes sont conservées.";
export const FAILURE = "Stockage indisponible ou plein. Modification non enregistrée.";

export function decodePins(raw: string | null): Keepsake[] {
  if (raw === null) return [];
  if (raw.length > 2048) throw Error(INVALID);
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows) || rows.length > LIMIT) throw Error(INVALID);
  const pins = rows.map(restoreFact);
  if (new Set(pins.map(p => p.key)).size !== pins.length) throw Error(INVALID);
  return pins;
}

function encode(pins: Keepsake[]) {
  return JSON.stringify(pins.map(p => p.facts));
}

export function combine(recent: Keepsake[], pins: Keepsake[]) {
  const unique = new Map(recent.map(p => [p.key, p]));
  pins.forEach(p => unique.set(p.key, p));
  return [...unique.values()].sort((a, b) => {
    const rank = (p: Keepsake) => p.time ? 3 : p.facts[0];
    return rank(a) - rank(b) || a.facts[2] - b.facts[2] || a.facts[1] - b.facts[1];
  });
}

// L’enveloppe locale ne fait pas partie du snapshot transmissible.
// Deux emplacements alternés : si le quota bloque la sauvegarde, l’ancienne
// référence reste valide. Une nouvelle sauvegarde remplace le point de reprise.
export function saveLocal(store: Storage, key: string, data: string, pins: Keepsake[], seed: number | null = null) {
  const previous = store.getItem(key);
  let slot = 0;
  if (previous?.startsWith("{")) {
    try { if (JSON.parse(previous).slot === 0) slot = 1; }
    catch { /* l’utilisateur remplace une sauvegarde illisible */ }
  }
  const id = crypto.getRandomValues(new Uint32Array(4)).join("-");
  const side = PREFIX + slot;
  const record = JSON.stringify({ id, pins: encode(pins) });
  store.setItem(side, record);
  try {
    store.setItem(key, JSON.stringify({ id, slot, data, seed }));
  } catch (error) {
    store.removeItem(side);
    throw error;
  }
  try { store.removeItem(PREFIX + (1 - slot)); } catch { /* au plus deux emplacements */ }
  return id;
}

export function loadLocal(store: Storage, raw: string) {
  if (!raw.startsWith("{")) return { data: raw, pins: [], warning: "" };
  const { id, data, slot, seed: value } = JSON.parse(raw);
  const seed = Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff ? value as number : null;
  if (typeof data !== "string") throw Error("Sauvegarde illisible");
  try {
    if (typeof id !== "string" || !/^\d{1,10}(-\d{1,10}){3}$/.test(id) || (slot !== 0 && slot !== 1))
      throw Error(INVALID);
    const record = JSON.parse(store.getItem(PREFIX + slot) ?? "null");
    if (record?.id !== id || typeof record.pins !== "string") throw Error(INVALID);
    return { data, id: id as string, seed, pins: decodePins(record.pins), warning: "" };
  } catch {
    return { data, seed, pins: [], warning: INVALID };
  }
}

const RESCUE = "rimlike.rescue.v1";

export interface Rescue {
  readonly data: string;
  readonly pins: Keepsake[];
  readonly seed: number | null;
  readonly day: number;
  /** Vue du joueur sur cette partie. Absente des copies d'avant, ou si elle n'est pas lisible. */
  readonly view?: View;
}

/** Copie automatique d'une partie solo jamais enregistrée : sa clé est à elle, la sauvegarde du joueur n'est pas touchée. */
export function saveRescue(store: Storage, { data, pins, seed, day, view }: Rescue) {
  store.setItem(RESCUE, JSON.stringify({ data, pins: encode(pins), seed, day, view }));
}

/** Départ du joueur : sa dernière vue sur la copie `data`, sans attendre le Worker. Celle d'un autre onglet n'est pas touchée. */
export function saveRescueView(store: Storage, data: string, view: View, size: number) {
  const copy = readRescue(store, size);
  if (copy?.data === data) saveRescue(store, { ...copy, view });
}

export function dropRescue(store: Storage) {
  store.removeItem(RESCUE);
}

const full = (error: unknown) =>
  ["QuotaExceededError", "NS_ERROR_DOM_QUOTA_REACHED"].includes((error as Error | null)?.name ?? "");

/**
 * Sauvegarde demandée par le joueur : elle rend la copie de secours inutile. Si la place manque,
 * la copie cède la sienne, et la retrouve telle quelle quand cela ne suffit pas.
 */
export function savePlayer(...save: Parameters<typeof saveLocal>) {
  const [store] = save;
  let id: string;
  try {
    id = saveLocal(...save);
  } catch (error) {
    const copy = store.getItem(RESCUE);
    if (copy === null || !full(error)) throw error;
    dropRescue(store);
    try {
      id = saveLocal(...save);
    } catch (again) {
      store.setItem(RESCUE, copy);
      throw again;
    }
  }
  dropRescue(store);
  return id;
}

/** Ce que le joueur peut faire quand l'écriture locale échoue, sans promettre que cela suffira. */
export function storageAdvice(error: unknown) {
  const keep = "Gardez cet onglet ouvert, la partie s’arrête avec lui. ";
  if (full(error)) return "Stockage du site plein, rien n’est effacé. " + keep + "Libérez de la place sur l’appareil, puis réessayez.";
  if ((error as Error | null)?.name === "SecurityError")
    return "Le navigateur refuse le stockage à ce site. " + keep + "Autorisez-le avant la prochaine partie.";
  return keep + "Réessayez par Menu, puis Sauvegarder.";
}

/** null sans copie, ou si elle est illisible. `size` : côté de la carte, dont une vue ne sort pas. */
export function readRescue(store: Storage, size: number): Rescue | null {
  try {
    const { data, pins, seed, day, view } = JSON.parse(store.getItem(RESCUE) ?? "null");
    if (typeof data !== "string" || !Number.isSafeInteger(day)) return null;
    return { data, pins: decodePins(pins), seed: Number.isSafeInteger(seed) ? seed : null, day, view: validView(view, size) };
  } catch {
    return null;
  }
}

export async function roomKey(server: string, room: string, player: string, foundedAt: number) {
  const url = new URL(server);
  const bytes = new TextEncoder().encode(JSON.stringify([url.origin, url.pathname, room, player, foundedAt]));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return PREFIX + "room." + Array.from(hash, n => n.toString(16).padStart(2, "0")).join("");
}

export function readRoom(raw: string | null, tick: number) {
  if (raw === null) return [];
  if (raw.length > 2200) throw Error(INVALID);
  const record = JSON.parse(raw);
  if (!Number.isSafeInteger(record.tick) || record.tick < 0 || typeof record.pins !== "string") throw Error(INVALID);
  if (record.tick > tick) throw Error("Cette reprise précède la dernière modification de l’album. Épingles masquées.");
  return decodePins(record.pins);
}

export function changeRoom(store: Storage, key: string, tick: number, before: Keepsake[], after: Keepsake[]) {
  const raw = store.getItem(key);
  if (encode(readRoom(raw, tick)) !== encode(before)) return "Album modifié ailleurs. Rouvrez le carnet.";
  if (!after.length) store.removeItem(key);
  else {
    if (raw === null && Object.keys(store).filter(k => k.startsWith(PREFIX + "room.")).length >= 32)
      return "32 albums locaux déjà remplis. Videz un album pour en créer un autre.";
    store.setItem(key, JSON.stringify({ tick, pins: encode(after) }));
  }
  return "";
}
