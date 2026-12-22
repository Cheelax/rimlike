import type { AidOrder, FireSide, PrairieFront } from "@rimlike/protocol";
import { Biome, type World } from "@rimlike/world";
import type { WorldState } from "./world.js";
import type { Room } from "./room.js";

export interface Intervention {
  front: PrairieFront;
  side: FireSide;
  action: number;
  count: number;
  pawn: number;
  helper?: number;
  target?: [number, number];
  name?: string;
}

export const finished = (s: FireSide) => s.absent || s.fires !== undefined;

export function risk(f: PrairieFront, s: FireSide) {
  const local = s.work ? (s.action === "break" ? 1 : 2) : 0;
  return Math.max(0, 2 - local - Number(s === f.down && f.up.action === "break" && !!f.up.work));
}

// Une seule occasion par jour et par paire. La direction est celle du
// transport régional, le vent local reprend la main dès l'allumage.
export function forecast(world: World, a: number, b: number, day: number) {
  const tile = world.tiles[a]!;
  if (tile.biome !== Biome.Grassland && tile.biome !== Biome.Savanna) return;
  const other = world.tiles[b]!;
  const roll = Math.imul(world.seed ^ Math.imul(a, 65537) ^ b ^ Math.imul(day, 2654435761), 1597334677) >>> 0;
  if (roll % 3 !== 0) return;
  const dx = (((other.lon - tile.lon + 540) % 360) - 180) * Math.cos((tile.lat * Math.PI) / 180);
  const dy = tile.lat - other.lat;
  return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3;
}

export class Prairie {
  constructor(
    private state: WorldState,
    private globe: World,
    private rooms: Map<string, Room>,
    private busy: (name: string) => boolean,
    private launch: (op: Intervention) => void,
    private publish: () => Promise<boolean>,
    private present: (tile: number) => boolean = () => true,
  ) {
    for (const f of state.fronts)
      for (const s of [f.up, f.down]) {
        if (s.action && s.work === undefined && !s.until) s.work = 0;
      }
  }

  private ready(tile: number) {
    const room = this.rooms.get(this.state.roomFor(tile));
    return room?.readyForAid && !room.aidBlocked && this.present(tile);
  }

  order(key: string, o: AidOrder, reject: (message: string) => void) {
    const f = this.state.fronts.find(
      (f) =>
        f.day === o.serial &&
        ((f.up.tile === o.camp && f.down.tile === o.donor) || (f.down.tile === o.camp && f.up.tile === o.donor)),
    );
    const s = f && (f.up.tile === o.camp ? f.up : f.down);
    if (
      !f ||
      !s ||
      this.state.settlementAt(o.camp)?.owner !== key ||
      !this.ready(o.camp) ||
      this.busy(this.state.roomFor(o.camp)) ||
      finished(s) ||
      s.action ||
      o.pawn === undefined ||
      this.state.hours >= f.deadline ||
      (o.action !== "break" && o.action !== "herd" && o.action !== "beat")
    )
      return reject("Sortie indisponible ou déjà engagée.");
    s.action = o.action;
    this.launch({
      front: f,
      side: s,
      action: o.action === "break" ? 4 : o.action === "herd" ? 5 : 6,
      pawn: o.pawn,
      count: 0,
    });
    void this.publish();
  }

  tick() {
    const now = this.state.hours;
    const day = Math.floor(now / 24);
    const book = this.state.fronts;
    let changed = false;
    const occupied = new Set<number>();
    for (const f of book) {
      for (const s of [f.up, f.down]) {
        if (finished(s) || this.busy(this.state.roomFor(s.tile))) continue;
        if (s.until && this.ready(s.tile)) {
          this.launch({
            front: f,
            side: s,
            action: s.action === "break" ? 4 : s.action === "herd" ? 5 : 6,
            count: 0,
            pawn: 0,
            name: s.name,
          });
          continue;
        }
        if (now < f.deadline) continue;
        if (!this.ready(s.tile)) {
          if (s.until) {
            delete s.until;
            s.work = 0;
          }
          s.absent = true;
          changed = true;
        } else if (s === f.up || !f.up.action || f.up.work !== undefined) {
          const count = risk(f, s);
          if (count) this.launch({ front: f, side: s, action: 7, count, pawn: 0 });
          else {
            s.fires = 0;
            changed = true;
          }
        }
      }
      if (day - f.day < 6 || !finished(f.up) || !finished(f.down)) {
        occupied.add(f.up.tile);
        occupied.add(f.down.tile);
      }
    }
    for (const a of this.state.list()) {
      if (occupied.has(a.tile) || !this.ready(a.tile) || this.rooms.get(a.room)!.tick < 600) continue;
      for (const b of this.globe.tiles[a.tile]!.neighbors) {
        const other = this.state.settlementAt(b);
        if (!other || other.owner === a.owner || occupied.has(b) || !this.ready(b)) continue;
        const wind = forecast(this.globe, a.tile, b, day);
        if (wind === undefined) continue;
        const old = book.filter((f) => [f.up.tile, f.down.tile].some((t) => t === a.tile || t === b));
        for (const f of old) book.splice(book.indexOf(f), 1);
        book.push({
          day,
          wind,
          up: { tile: a.tile },
          down: { tile: b },
          deadline: now + Math.max(0.5, 45000 / this.state.clock.hourMs),
        });
        occupied.add(a.tile);
        occupied.add(b);
        changed = true;
        break;
      }
    }
    if (changed) void this.publish();
  }
}
