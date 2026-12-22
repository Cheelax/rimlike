import { randomBytes } from "node:crypto";
import { TICK_RATE, MUTUAL_AID_COMMAND, type AidEntry, type AidOrder } from "@rimlike/protocol";
import { findRoute, type World } from "@rimlike/world";
import type { Room, RoomSnapshotReport } from "./room.js";
import type { WorldState } from "./world.js";

interface Pending {
  entry: AidEntry;
  action: number;
  count: number;
  nonce: Buffer;
  tick: number;
  reject: (reason: string) => void;
}

const touches = (e: AidEntry, tile: number) => e.camp === tile || e.donor === tile;

/** Une opération par salle. Tant que le reçu manque, le dernier checkpoint
 * précède le mouvement. La perte de la salle annule donc aussi le mouvement. */
export class AidLedger {
  private pending = new Map<string, Pending>();

  constructor(private state: WorldState, private globe: World, private rooms: Map<string, Room>,
    private changed: () => void) {}

  drop(name: string) {
    this.pending.delete(name);
  }

  canAbandon(tile: number) {
    return ![...this.pending.values()].some(p => touches(p.entry, tile)) &&
      !this.state.aid.some(e => touches(e, tile) && (e.state === "travelling" || e.state === "arrived"));
  }

  forget(tile: number) {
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
    const nonce = randomBytes(8);
    const bytes = Buffer.alloc(15);
    bytes[0] = MUTUAL_AID_COMMAND;
    nonce.copy(bytes, 1);
    bytes[9] = action;
    bytes[10] = count;
    bytes.writeUInt32LE(entry.serial, 11);
    const tick = room.submitAid(bytes);
    this.pending.set(name, { entry, action, count, nonce, tick, reject });
  }

  checkpoint(name: string, report: RoomSnapshotReport) {
    const p = this.pending.get(name);
    if (!p || report.tick <= p.tick) return this.state.saveSnapshot(name, report);
    const receipt = Buffer.from(report.data.subarray(-14));
    if (receipt.length !== 14 || !receipt.subarray(0, 8).equals(p.nonce) || receipt[8] !== p.action) return false;
    const n = receipt[9]!;
    if (n > p.count || (p.action !== 0 && n !== 0 && n !== p.count)) return false;
    if (!this.state.saveSnapshot(name, report)) return false;
    this.drop(name);
    this.rooms.get(name)?.receivedAid();
    if (!n) {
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
    this.changed();
    return true;
  }
}
