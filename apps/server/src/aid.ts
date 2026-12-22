import { randomBytes } from "node:crypto";
import { TICK_RATE, MUTUAL_AID_COMMAND, type AidEntry, type AidOrder } from "@rimlike/protocol";
import { findRoute, type World } from "@rimlike/world";
import type { Room, RoomSnapshotReport } from "./room.js";
import { AidEngine, type AidReference } from "./aid-reference.js";
import type { WorldState } from "./world.js";

interface Pending {
  entry: AidEntry;
  action: number;
  count: number;
  nonce: Buffer;
  tick: number;
  bytes: Buffer;
  timer: NodeJS.Timeout;
  reject: (reason: string) => void;
}

const touches = (e: AidEntry, tile: number) => e.camp === tile || e.donor === tile;

/** Une opération par salle. Tant que le reçu manque, le dernier checkpoint
 * précède le mouvement. La perte de la salle annule donc aussi le mouvement. */
export class AidLedger {
  private pending = new Map<string, Pending>();

  private engine = new AidEngine();
  private notices = new Map<number, string>();

  notice(key: string) {
    for (const [tile, message] of this.notices) {
      if (this.state.settlementAt(tile)?.owner === key) return message;
    }
  }

  private notify(e: AidEntry, message?: string) {
    for (const tile of [e.camp, e.donor]) {
      if (message) this.notices.set(tile, "Cases " + e.camp + " et " + e.donor + " · " + message);
      else this.notices.delete(tile);
    }
    this.refresh();
  }

  async close() {
    for (const p of this.pending.values()) clearTimeout(p.timer);
    this.pending.clear();
    await this.engine.close();
  }

  constructor(private state: WorldState, private globe: World, private rooms: Map<string, Room>,
    private changed: () => void, private refresh: () => void) {}

  drop(name: string) {
    const p = this.pending.get(name);
    if (p) {
      clearTimeout(p.timer);
      this.pending.delete(name);
      this.notify(p.entry, "Connexion interrompue. Aucun mouvement confirmé. Rouvrez le camp.");
    }
  }

  canAbandon(tile: number) {
    return ![...this.pending.values()].some(p => touches(p.entry, tile)) &&
      !this.state.aid.some(e => touches(e, tile) && (e.state === "travelling" || e.state === "arrived"));
  }

  forget(tile: number) {
    this.notices.delete(tile);
    const book = this.state.aid;
    book.splice(0, book.length, ...book.filter(e => !touches(e, tile)));
  }

  byCaravan(id: string) {
    return this.state.aid.find(e => e.caravan === id);
  }

  order(key: string, order: AidOrder, reject: Pending["reject"]) {
    const { camp, donor, serial, count, action } = order;
    const a = this.state.settlementAt(camp);
    const b = this.state.settlementAt(donor);
    if (!a || !b || a.owner === b.owner || key !== (action === "ask" ? a.owner : b.owner))
      return reject("Seul le propriétaire du camp peut décider.");
    const existing = this.state.aid.find(e => e.camp === camp && e.serial === serial);
    if ([...this.pending.values()].some(p => p.entry.camp === camp && p.entry.serial === serial))
      return reject("Décision déjà en cours.");
    if (action === "ask") {
      if (existing) return reject("Demande déjà enregistrée.");
      if (!findRoute(this.globe, donor, camp)) return reject("Aucune route terrestre.");
      const entry: AidEntry = { camp, donor, serial, wanted: count, sent: 0, deadline: 0, caravan: "", state: "open" };
      return this.schedule(a.room, entry, 0, count, reject);
    }
    if (!existing || existing.donor !== donor || existing.state !== "open" || count > existing.wanted ||
        this.state.hours >= existing.deadline) return reject("Demande close ou quantité invalide.");
    if (action === "decline") {
      existing.state = "declined";
      return this.changed();
    }
    this.schedule(b.room, existing, 1, count, reject);
  }

  deliver(id: string) {
    const entry = this.byCaravan(id);
    if (!entry || !this.state.caravans.arrivalOf(id)) return;
    if (entry.state === "travelling") {
      entry.state = "arrived";
      this.changed();
    }
    this.schedule("tile-" + entry.camp, entry, 2, entry.sent, () => {});
  }

  private schedule(name: string, entry: AidEntry, action: number, count: number, reject: Pending["reject"]) {
    const room = this.rooms.get(name);
    if (!room?.readyForAid || this.pending.has(name))
      return reject("Camp indisponible ou envoi en cours.");
    if (room.aidBlocked) {
      if (action !== 2) this.notify(entry, "Validation suspendue. Rouvrez le camp " + name.slice(5) + ". Ressources conservées.");
      return;
    }
    const nonce = randomBytes(8);
    const bytes = Buffer.alloc(15);
    bytes[0] = MUTUAL_AID_COMMAND;
    nonce.copy(bytes, 1);
    bytes[9] = action;
    bytes[10] = count;
    bytes.writeUInt32LE(entry.serial, 11);
    const timer = setTimeout(() => this.suspend(name, room, "Référence indisponible"), 15_000);
    this.pending.set(name, { entry, action, count, nonce, tick: Infinity, bytes, timer, reject });
    this.notify(entry, "Vérification en cours. Aucun mouvement confirmé.");
    room.requestKeepSnapshot();
  }

  private suspend(name: string, room: Room, reason: string, divergent = false) {
    const p = this.pending.get(name);
    if (!p) return;
    clearTimeout(p.timer);
    this.pending.delete(name);
    room.receivedAid();
    // Après diffusion, la partie locale contient potentiellement un débit
    // ou un crédit provisoire. Ne plus la laisser avancer ni la sauvegarder.
    room.aidBlocked = p.tick === Infinity && !divergent ? "orders" : "room";
    if (room.aidBlocked === "room") room.stop();
    this.notify(p.entry, reason + (p.action === 2 ? ". Caisse en attente." : ". Aucun débit.") +
      " Rouvrez le camp " + name.slice(5) + " depuis la dernière sauvegarde.");
  }

  async checkpoint(name: string, report: RoomSnapshotReport, ref: AidReference, biome: number) {
    const room = this.rooms.get(name);
    if (!room || room.aidBlocked === "room" || ref.busy || report.tick > room.tick ||
        report.tick < (this.state.snapshotFor(name)?.tick ?? 0)) return false;
    const p = this.pending.get(name);
    if (p && p.tick !== Infinity && report.tick <= p.tick) return false;
    const replay = ref.at(report.tick);
    // Hors transfert, garder le journal indépendamment du snapshot du joueur.
    // Les cartes ayant déjà participé ne reviennent jamais à un état non vérifié.
    if (!p && !ref.verified && (!replay || report.tick - replay.from < 36_000))
      return this.state.saveSnapshot(name, { ...report, replay });
    ref.busy = true;
    try {
      if (!replay) throw Error("Journal absent");
      const data = await this.engine.reproduce(replay, report.tick, {
        seed: room.seed!, biome, dayScale: room.dayScale, width: report.width, height: report.height,
      });
      if (this.rooms.get(name) !== room || (p && this.pending.get(name) !== p)) return false;
      if (!Buffer.from(data).equals(report.data)) {
        this.suspend(name, room, "Désaccord avec le moteur du serveur", true);
        return false;
      }
      ref.compact(report.tick, data);
      ref.verified ||= !!p;
      const verified = { ...report, data, verifiedAid: ref.verified };
      if (p && p.tick !== Infinity) return this.commit(name, verified, p);
      if (!this.state.saveSnapshot(name, verified)) return false;
      if (p) {
        if (p.action === 1 && this.state.hours >= p.entry.deadline) {
          this.suspend(name, room, "Demande expirée");
          return true;
        }
        p.tick = room.submitAid(p.bytes);
      }
      return true;
    } catch {
      if (this.rooms.get(name) !== room) return false;
      if (!p && !ref.verified) return this.state.saveSnapshot(name, { ...report, replay });
      if (p && this.pending.get(name) === p) this.suspend(name, room, "Référence native indisponible");
      return false;
    } finally {
      ref.busy = false;
      if (!p && this.pending.has(name) && this.rooms.get(name) === room) room.requestKeepSnapshot();
    }
  }

  private commit(name: string, report: RoomSnapshotReport, p: Pending) {
    const receipt = Buffer.from(report.data.subarray(-14));
    if (receipt.length !== 14 || !receipt.subarray(0, 8).equals(p.nonce) || receipt[8] !== p.action) return false;
    const n = receipt[9]!;
    if (n > p.count || (p.action !== 0 && n !== 0 && n !== p.count)) return false;
    if (!this.state.saveSnapshot(name, report)) return false;
    clearTimeout(p.timer);
    this.pending.delete(name);
    this.rooms.get(name)?.receivedAid();
    if (!n) {
      this.notify(p.entry, "Contrat clos ou stock libre insuffisant. Aucun débit.");
      p.reject("Contrat clos ou stock libre modifié. Vérifiez les réserves.");
      return true;
    }
    const e = p.entry;
    const ticks = receipt.readUInt32LE(10);
    if (p.action === 0) {
      e.wanted = n;
      e.deadline = this.state.hours + ticks * 1000 / (TICK_RATE * this.state.clock.hourMs);
      this.state.aid.push(e);
    } else if (p.action === 1) {
      // Route immuable et deux colonies protégées contre l'abandon depuis schedule.
      const result = this.state.caravans.depart({
        owner: this.state.settlementAt(e.donor)!.owner, fromTile: e.donor, toTile: e.camp,
        manifest: Uint8Array.of(1, 0, 0, 1, 3, n), summary: { pawns: 0, items: [[3, n]] },
      });
      if (!result.ok) throw Error("Route d’entraide disparue");
      e.caravan = result.caravan.id;
      e.sent = n;
      e.state = "travelling";
    } else {
      this.state.caravans.markDelivered(e.caravan);
      e.state = ticks ? "delivered" : "late";
    }
    this.notices.delete(e.camp);
    this.notices.delete(e.donor);
    this.changed();
    return true;
  }
}
