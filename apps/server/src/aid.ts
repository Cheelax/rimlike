import { randomBytes } from "node:crypto";
import { TICK_RATE, MUTUAL_AID_COMMAND, type AidEntry, type AidOrder, type Scout } from "@rimlike/protocol";
import { findRoute, mountainPass, type World } from "@rimlike/world";
import type { Room, RoomSnapshotReport } from "./room.js";
import { AidEngine, type AidReference } from "./aid-reference.js";
import type { NativeState } from "./native-sim.js";
import type { WorldState } from "./world.js";

import { Prairie, type Intervention } from "./prairie.js";

interface FireTask extends Intervention {
  recalling?: boolean;
  bytes: Buffer;
  tick: number;
  timer: NodeJS.Timeout;
}

interface Pending {
  entry: AidEntry;
  propose?: boolean;
  roster?: Scout[];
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

  readonly prairie: Prairie;
  private fires = new Map<string, FireTask>();

  private launch(op: Intervention) {
    const name = this.state.roomFor(op.side.tile);
    const room = this.rooms.get(name)!;
    const bytes = Buffer.alloc(15);
    bytes[0] = MUTUAL_AID_COMMAND;
    randomBytes(8).copy(bytes, 1);
    bytes[1] = op.front.wind;
    // Lier la décision au foyer affiché, même si le pompier repart entre-temps.
    if (op.helper !== undefined && op.target) {
      bytes.set(op.target, 1);
      bytes.writeUInt32LE(op.helper, 5);
    }
    bytes[9] = op.action;
    bytes[10] = op.count;
    bytes.writeUInt32LE(op.pawn, 11);
    // Une sortie enregistrée reprend au tick du reçu, sans réémettre la commande.
    if (op.side.until) {
      const base = this.state.snapshotFor(name);
      if (base?.verifiedAid) bytes.set(base.data.subarray(-14, -6), 1);
    }
    const timer = setTimeout(() => this.endFire(name), 15000);
    this.fires.set(name, { ...op, bytes, tick: op.side.until ?? Infinity, timer });
    room.prepareAid();
  }

  private endFire(name: string, receipt?: Buffer) {
    const op = this.fires.get(name);
    if (!op) return;
    clearTimeout(op.timer);
    this.fires.delete(name);
    const room = this.rooms.get(name);
    room?.receivedAid();
    if (!receipt && room && op.tick !== Infinity) {
      room.stop();
      room.aidBlocked = "room";
    }
    const s = op.side;
    delete s.until;
    const spot: [number, number] = receipt ? [receipt.readUInt16LE(10), receipt.readUInt16LE(12)] : [0,0];
    if (op.action === 9) {
      s.recall = receipt?.[9] === 1 ? "relieved" : receipt?.[9] === 2 ? "blocked" :
        receipt?.[9] === 3 ? "unavailable" : "late";
    } else if (op.action === 8) {
      s.recall = receipt?.[9] === 1 ? "returning" : receipt?.[9] === 2 ? "blocked" : "late";
    } else if (op.action === 7) {
      if (!receipt) s.absent = true;
      else {
        s.fires = receipt[9]!;
        if (s.fires) s.origin = spot;
      }
    } else {
      s.name = op.name;
      s.work = receipt?.[9] ?? 0;
      if (s.work) s.spot = spot;
      else if (receipt?.[10]) s.recall = receipt[10] === 1 ? "withdrawn" : "blocked";
    }
    void this.changed();
  }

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
    for (const p of this.fires.values()) clearTimeout(p.timer);
    this.pending.clear();
    await this.engine.close();
  }

  constructor(private state: WorldState, private globe: World, private rooms: Map<string, Room>,
    private changed: () => Promise<boolean>, private refresh: () => void, present: (tile:number) => boolean) {
    this.prairie = new Prairie(state, globe, rooms, name => this.pending.has(name) || this.fires.has(name),
      op => this.launch(op), changed, present);
    for (const e of state.aid) this.interruptStock(e);
    // Le snapshot peut déjà contenir le colon en marche. Ne jamais le renvoyer.
    for (const e of state.aid) if (e.path === "scouting") {
      e.path = "interrupted";
      e.recovery = true;
    }
  }

  private interruptStock(e: AidEntry) {
    if (!e.pendingStock) return;
    e.interruptedStock = e.pendingStock;
    delete e.pendingStock;
  }

  // Ne jamais déduire un paiement du solde, de l'heure du globe ou du clic.
  // Le témoin est produit par le rejeu qui a donné le snapshot accepté.
  private reconcile(tile: number, observation?: NativeState) {
    if (!observation) return false;
    let changed = false;
    for (const e of this.state.aid) {
      if (e.camp !== tile || e.payment === "paid" || e.payment === "closed") continue;
      const result = observation.settlement;
      const payment = result?.[0] === e.serial ? (result[1] ? "paid" : "closed")
        : observation.contract_serial === e.serial ? "due" : undefined;
      if (payment && e.payment !== payment) {
        e.payment = payment;
        changed = true;
      }
    }
    return changed;
  }

  expireOffers() {
    for (const e of this.state.aid) {
      if (e.path === "offered" && this.state.hours >= e.decideBy!) {
        e.path = "expired";
        this.changed();
      }
    }
  }

  drop(name: string) {
    const fire = this.fires.get(name);
    if (fire?.side.until) {
      clearTimeout(fire.timer);
      this.fires.delete(name);
    } else this.endFire(name);
    const p = this.pending.get(name);
    if (p) {
      clearTimeout(p.timer);
      this.pending.delete(name);
      this.interruptStock(p.entry);
      if (p.action === 3) {
        p.entry.path = "interrupted";
        p.entry.recovery = true;
      }
      if (p.action !== 0) void this.changed();
      this.notify(p.entry, p.action === 3 ? "Sortie interrompue. La caisse continue par le détour."
        : "Connexion interrompue. Aucun mouvement confirmé. Rouvrez le camp.");
    }
  }

  canAbandon(tile: number) {
    return ![...this.fires.values()].some(p => p.front.up.tile === tile || p.front.down.tile === tile) &&
      ![...this.pending.values()].some(p => touches(p.entry, tile)) &&
      !this.state.aid.some(e => touches(e, tile) && (e.state === "travelling" || e.state === "arrived"));
  }

  forget(tile: number) {
    const fronts = this.state.fronts;
    fronts.splice(0, fronts.length, ...fronts.filter(f => f.up.tile !== tile && f.down.tile !== tile));
    this.notices.delete(tile);
    const book = this.state.aid;
    book.splice(0, book.length, ...book.filter(e => !touches(e, tile)));
  }

  byCaravan(id: string) {
    return this.state.aid.find(e => e.caravan === id);
  }

  order(key: string, order: AidOrder, reject: Pending["reject"]) {
    const { camp, donor, serial, count, action } = order;
    if (action === "recall" || action === "relief") {
      const front = this.state.fronts.find(f => f.day === serial &&
        ((f.up.tile === camp && f.down.tile === donor) || (f.down.tile === camp && f.up.tile === donor)));
      const side = front && (front.up.tile === camp ? front.up : front.down);
      const name = this.state.roomFor(camp);
      const room = this.rooms.get(name);
      if (!side || !front || this.state.settlementAt(camp)?.owner !== key || order.pawn === undefined ||
          !room?.readyForAid || room.aidBlocked || this.pending.has(name)) return reject("Rappel réservé au propriétaire du camp disponible.");
      const fire = this.fires.get(name);
      if (action === "relief") {
        if (fire || side.until || !side.fires || order.helper === undefined || !order.target || order.job === undefined)
          return reject("Relève impossible ou ordre déjà en cours.");
        this.launch({ front, side, action: 9, count: order.job, pawn: order.pawn, helper: order.helper, target: order.target });
        return;
      }
      if (order.job === 35 && fire && fire.side === side && fire.action >= 4 && fire.action <= 6 &&
          fire.tick !== Infinity && !fire.recalling) {
        const bytes = Buffer.from(fire.bytes);
        bytes[9] = 8;
        bytes[10] = 35;
        bytes.writeUInt32LE(order.pawn, 11);
        if (room.recallGuard(bytes, fire.tick)) {
          fire.recalling = true;
          return;
        }
      }
      if (order.job === 27 && !fire && !side.until && side.fires) {
        this.launch({ front, side, action: 8, count: 27, pawn: order.pawn });
        return;
      }
      return reject("Trop tard ou ordre déjà en cours.");
    }
    if (action === "break" || action === "herd" || action === "beat") return this.prairie.order(key, order, reject);
    const a = this.state.settlementAt(camp);
    const b = this.state.settlementAt(donor);
    if (!a || !b || a.owner === b.owner || key !== (action === "ask" || action === "safe" || action === "scout" ? a.owner : b.owner))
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
    if (action === "safe" || action === "scout") {
      if (!existing || existing.donor !== donor || existing.state !== "travelling" ||
          existing.path !== "offered" || !existing.passage || this.state.hours >= existing.decideBy!)
        return reject("Le passage est déjà décidé ou dépassé.");
      if (action === "safe") {
        existing.path = "refused";
        void this.changed();
        return;
      }
      const candidate = existing.scouts?.find(s => s[0] === order.pawn);
      if (!candidate || order.job === undefined) return reject("Éclaireur inconnu.");
      return this.schedule(a.room, existing, 3, 1, reject, { ...order, pawn: candidate[0] });
    }
    if (!existing || existing.donor !== donor || existing.state !== "open" || count > existing.wanted ||
        this.state.hours >= existing.deadline) return reject("Demande close ou quantité invalide.");
    if (action === "decline") {
      existing.state = "declined";
      void this.changed();
      return;
    }
    if (action === "propose") {
      const now = this.state.hours;
      const route = findRoute(this.globe, donor, camp);
      const pass = route && mountainPass(this.globe, route, now);
      if (!pass || Math.min(pass.forkHours, existing.deadline - now) * this.state.clock.hourMs <= 5000)
        return reject("Aucun col accessible à temps. Choisissez le détour.");
    }
    this.schedule(b.room, existing, 1, count, reject, order);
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

  private schedule(name: string, entry: AidEntry, action: number, count: number, reject: Pending["reject"], order?: AidOrder) {
    const room = this.rooms.get(name);
    const resuming = this.state.fronts.some(f => [f.up, f.down].some(s => s.tile === room?.tileId && s.until));
    if (!room?.readyForAid || this.pending.has(name) || this.fires.has(name) || resuming)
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
    bytes[10] = order?.job ?? count;
    bytes.writeUInt32LE(order?.pawn ?? entry.serial, 11);
    const timer = setTimeout(() => this.suspend(name, room, "Référence indisponible"), 15_000);
    this.pending.set(name, { entry, action, count, nonce, tick: Infinity, bytes, timer, reject,
      propose: order?.action === "propose" });
    if (action === 1 || action === 2) {
      entry.pendingStock = action === 1 ? "debit" : "credit";
      void this.changed();
    }
    if (action === 3) {
      entry.scout = entry.scouts!.find(s => s[0] === order!.pawn)!;
      entry.path = "scouting";
      this.changed();
    }
    this.notify(entry, action === 3 ? "Reconnaissance en cours. Le convoi continue." : "Vérification en cours. Aucun mouvement confirmé.");
    room.prepareAid();
  }

  private suspend(name: string, room: Room, reason: string, divergent = false) {
    const p = this.pending.get(name);
    if (!p) return;
    clearTimeout(p.timer);
    this.pending.delete(name);
    room.receivedAid();
    this.interruptStock(p.entry);
    if (p.action === 3) {
      p.entry.path = "interrupted";
      p.entry.recovery = true;
    }
    if (p.action !== 0) void this.changed();
    // Après diffusion, la partie locale contient potentiellement un débit
    // ou un crédit provisoire. Ne plus la laisser avancer ni la sauvegarder.
    room.aidBlocked = p.tick === Infinity && !divergent ? "orders" : "room";
    if (room.aidBlocked === "room") room.stop();
    this.notify(p.entry, reason + (p.action === 2 ? ". Caisse en attente." : ". Aucun débit.") +
      " Rouvrez le camp " + name.slice(5) + " depuis la dernière sauvegarde.");
  }

  /** Pendant la sortie, le reçu final n’est pas encore disponible. Conserver
   * chaque lot non vide depuis la référence native avant de le diffuser. */
  protectOrders(name: string, tick: number, ref: AidReference, biome: number, receipts: string[], save: () => Promise<boolean>) {
    const p = this.pending.get(name);
    if (p && p.action !== 3 && p.tick !== Infinity) return;
    const room = this.rooms.get(name)!;
    const base = this.state.snapshotFor(name);
    if (!base?.verifiedAid) return;
    const entry = p?.entry ?? this.state.aid.find(e => touches(e, room.tileId!) &&
      (e.state === "travelling" || e.state === "arrived" || (e.camp === room.tileId && e.state !== "declined" && (e.payment === "due" || (!e.payment && this.state.hours < e.deadline)))));
    const fire = this.fires.get(name);
    if (!entry && !fire) return;
    // Le reçu et le bilan de l'impact sont validés ensemble dans checkpoint.
    if (fire && tick > fire.tick) return;
    const replay = ref.at(tick);
    const protect = async () => {
      try {
        if (!replay) throw Error("Journal absent");
        const { width, height } = base;
        let observation: NativeState | undefined;
        const data = await this.engine.reproduce(replay, tick, {
          seed: room.seed!, biome, dayScale: room.dayScale, width, height,
        }, state => { observation = state; });
        if (room !== this.rooms.get(name)) return false;
        if (!this.state.saveSnapshot(name, { width, height, tick, data, verifiedAid: true }))
          throw Error("État déjà dépassé");
        if (p?.action === 3 && entry) entry.savedTick = tick;
        if (fire && fire.tick !== Infinity && fire.action < 7) {
          fire.side.until = fire.tick;
          fire.side.name = fire.name;
          if (receipts.length) fire.side.orders = [...fire.side.orders ?? [], ...receipts].slice(-64);
        }
        if (receipts.length && entry) {
          const field = entry.camp === room.tileId ? "campOrders" : "donorOrders";
          entry[field] = [...entry[field] ?? [], ...receipts].slice(-64);
        }
        const changed = this.reconcile(room.tileId!, observation);
        if (!await (changed || p?.action === 3 || receipts.length ? this.changed() : save())) throw Error("Sauvegarde impossible");
        if (!ref.busy && ref.at(tick)) ref.compact(tick, data);
        return true;
      } catch {
        if (room === this.rooms.get(name)) {
          room.stop();
          room.aidBlocked = "room";
          this.drop(name);
          if (entry) this.notify(entry, "Échec de sauvegarde. Ordres en attente non confirmés. Rouvrez le camp.");
        }
        return false;
      }
    };
    return protect();
  }

  async checkpoint(name: string, report: RoomSnapshotReport, ref: AidReference, biome: number) {
    const room = this.rooms.get(name);
    if (!room || room.aidBlocked === "room" || ref.busy || report.tick > room.tick ||
        report.tick < (this.state.snapshotFor(name)?.tick ?? 0)) return false;
    const p = this.pending.get(name);
    const fire = this.fires.get(name);
    if (fire && fire.tick !== Infinity && report.tick <= fire.tick) return false;
    if (p && p.tick !== Infinity && report.tick <= p.tick) return false;
    const replay = ref.at(report.tick);
    // Hors transfert, garder le journal indépendamment du snapshot du joueur.
    // Les cartes ayant déjà participé ne reviennent jamais à un état non vérifié.
    if (!p && !fire && !ref.verified && (!replay || report.tick - replay.from < 36_000))
      return this.state.saveSnapshot(name, { ...report, replay });
    ref.busy = true;
    try {
      if (!replay) throw Error("Journal absent");
      let observation: NativeState | undefined;
      const data = await this.engine.reproduce(replay, report.tick, {
        seed: room.seed!, biome, dayScale: room.dayScale, width: report.width, height: report.height,
      }, p || fire || ref.verified ? state => {
        observation = state;
        if (p && p.tick === Infinity) p.roster = state.scouts ?? [];
      } : undefined);
      if (this.rooms.get(name) !== room || this.fires.get(name) !== fire || (p && this.pending.get(name) !== p)) return false;
      if (!Buffer.from(data).equals(report.data)) {
        this.endFire(name);
        this.suspend(name, room, "Désaccord avec le moteur du serveur", true);
        return false;
      }
      if (report.tick < (this.state.snapshotFor(name)?.tick ?? 0)) return false;
      ref.compact(report.tick, data);
      ref.verified ||= !!p || !!fire;
      const verified = { ...report, data, verifiedAid: ref.verified };
      if (p && p.tick !== Infinity) return this.commit(name, verified, p, observation);
      if (!this.state.saveSnapshot(name, verified)) return false;
      if (this.reconcile(room.tileId!, observation)) void this.changed();
      if (fire) {
        if (fire.tick === Infinity) {
          if (fire.action < 7) {
            const candidate = observation?.scouts?.find(s => s[0] === fire.pawn);
            fire.name = candidate?.[1];
            if (!candidate?.[3]) {
              this.endFire(name);
              return true;
            }
          }
          // Le nonce ne doit jamais dupliquer celui du dernier reçu vérifié.
          if (fire.action === 9 && fire.bytes.subarray(1,9).equals(data.subarray(-14,-6)))
            fire.bytes[3] = fire.bytes[3]! ^ 1;
          fire.tick = room.submitAid(fire.bytes, fire.action >= 7 ? 1 : 300);
        } else {
          const receipt = Buffer.from(data.subarray(-14));
          this.endFire(name, receipt.subarray(0,9).equals(fire.bytes.subarray(1,10)) ? receipt : undefined);
        }
      }
      if (p) {
        if (p.action === 1 && this.state.hours >= p.entry.deadline) {
          this.suspend(name, room, "Demande expirée");
          return true;
        }
        if (p.action === 3) {
          const candidate = p.roster?.find(s => s[0] === p.entry.scout?.[0]);
          if (candidate) p.entry.scout = candidate;
          if (!candidate?.[3] || candidate[2] !== p.bytes[10] || this.state.hours >= p.entry.decideBy!) {
            clearTimeout(p.timer);
            room.receivedAid();
            this.pending.delete(name);
            p.entry.path = "interrupted";
            this.changed();
            this.notify(p.entry);
            return true;
          }
          this.changed();
        }
        p.tick = room.submitAid(p.bytes, p.action === 3 ? 300 : 1);
      }
      return true;
    } catch {
      if (this.rooms.get(name) !== room) return false;
      if (!p && !fire && !ref.verified) return this.state.saveSnapshot(name, { ...report, replay });
      if (p && this.pending.get(name) === p) this.suspend(name, room, "Référence native indisponible");
      return false;
    } finally {
      ref.busy = false;
      if (!p && !fire && (this.pending.has(name) || this.fires.has(name)) && this.rooms.get(name) === room) room.requestKeepSnapshot();
    }
  }

  private commit(name: string, report: RoomSnapshotReport, p: Pending, observation?: NativeState) {
    const receipt = Buffer.from(report.data.subarray(-14));
    if (receipt.length !== 14 || !receipt.subarray(0, 8).equals(p.nonce) || receipt[8] !== p.action) return false;
    const n = receipt[9]!;
    if (n > p.count || (p.action !== 0 && n !== 0 && n !== p.count)) return false;
    if (!this.state.saveSnapshot(name, report)) return false;
    this.reconcile(this.rooms.get(name)!.tileId!, observation);
    delete p.entry.pendingStock;
    if (n) delete p.entry.interruptedStock;
    clearTimeout(p.timer);
    this.pending.delete(name);
    this.rooms.get(name)?.receivedAid();
    if (p.action === 3) {
      const e = p.entry;
      e.gain = n && e.state === "travelling" && this.state.hours < e.deadline
        ? this.state.caravans.scoutPassage(e.caravan) : 0;
      e.path = e.gain ? "fast" : n ? "expired" : "interrupted";
      this.changed();
      this.notify(e);
      return true;
    }
    if (!n) {
      void this.changed();
      this.notify(p.entry, "Contrat clos ou stock libre insuffisant. Aucun débit.");
      p.reject("Contrat clos ou stock libre modifié. Vérifiez les réserves.");
      return true;
    }
    const e = p.entry;
    const ticks = receipt.readUInt32LE(10);
    if (p.action === 0) {
      e.payment = "due";
      e.scouts = p.roster ?? [];
      e.wanted = n;
      e.deadline = this.state.hours + ticks * 1000 / (TICK_RATE * this.state.clock.hourMs);
      this.state.aid.push(e);
    } else if (p.action === 1) {
      // Route immuable et deux colonies protégées contre l'abandon depuis schedule.
      const result = this.state.caravans.depart({
        timed: true, owner: this.state.settlementAt(e.donor)!.owner, fromTile: e.donor, toTile: e.camp,
        manifest: Uint8Array.of(1, 0, 0, 1, 3, n), summary: { pawns: 0, items: [[3, n]] },
      });
      if (!result.ok) throw Error("Route d’entraide disparue");
      e.caravan = result.caravan.id;
      e.sent = n;
      e.state = "travelling";
      e.safeArrival = result.caravan.arrivesAt;
      const { departedAt } = result.caravan;
      const pass = mountainPass(this.globe, findRoute(this.globe, e.donor, e.camp)!, departedAt);
      if (pass) {
        e.passage = pass;
        e.decideBy = Math.max(departedAt,
          Math.min(e.deadline, departedAt + pass.forkHours) - 5000 / this.state.clock.hourMs);
      }
      const available = pass && e.decideBy! > departedAt;
      e.path = !p.propose ? "safe" : available ? "offered" : "expired";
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
