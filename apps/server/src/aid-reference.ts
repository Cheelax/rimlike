import type { Bundle } from "@rimlike/protocol";
import { NativeSimProcess, type NativeCreate } from "./native-sim.js";
import type { RoomSnapshot } from "./world.js";

// Les ticks réseau ne sautent pas pendant FastForward, ceux du sim oui.
export interface Replay {
  from: number;
  base: string | null;
  commands: [number, string[]][];
}

export class AidReference {
  private replay: Replay | null;
  private bytes = 0;
  private end: number;
  verified: boolean;
  busy = false;

  constructor(snapshot?: RoomSnapshot) {
    this.end = snapshot?.tick ?? 0;
    this.verified = !!snapshot?.verifiedAid;
    // Un ancien fichier local est la seule racine de confiance de migration.
    this.replay = snapshot?.replay === undefined ? {
      from: this.end, base: snapshot ? Buffer.from(snapshot.data).toString("base64") : null, commands: [],
    } : structuredClone(snapshot.replay);
    this.bytes = JSON.stringify(this.replay?.commands ?? []).length;
  }

  record(bundle: Bundle) {
    if (bundle.from !== this.end) this.replay = null;
    this.end = bundle.to + 1;
    if (!this.replay) return;
    for (const t of bundle.ticks) {
      const row: [number, string[]] = [t.tick, t.commands.map(c => Buffer.from(c.payload).toString("base64"))];
      this.bytes += JSON.stringify(row).length + 1;
      if (this.bytes > 4_194_304) {
        this.replay = null;
        return;
      }
      this.replay.commands.push(row);
    }
  }

  at(tick: number): Replay | null {
    if (!this.replay || tick < this.replay.from || tick > this.end) return null;
    return { ...this.replay, commands: this.replay.commands.filter(([t]) => t < tick) };
  }

  compact(tick: number, data: Uint8Array) {
    if (!this.replay) return;
    const commands = this.replay.commands.filter(([t]) => t >= tick);
    this.replay = { from: tick, base: Buffer.from(data).toString("base64"), commands };
    this.bytes = JSON.stringify(commands).length;
  }
}

// Un seul moteur à la demande par serveur, une carte temporaire par comparaison.
export class AidEngine {
  private process?: Promise<NativeSimProcess>;
  private sequence = 0;

  async reproduce(replay: Replay, end: number, create: NativeCreate,
    roster?: (s: import("@rimlike/protocol").Scout[]) => void) {
    const process = this.process ??= NativeSimProcess.start();
    const map = "aid-" + ++this.sequence;
    try {
      const native = await process;
      const state = replay.base === null ? await native.create(map, create)
        : await native.restore(map, Buffer.from(replay.base, "base64"));
      try {
        if (state.width !== create.width || state.height !== create.height) throw Error("Dimensions incompatibles");
        let tick = state.tick;
        let i = 0;
        for (let from = replay.from; from < end; from += 6000) {
          const until = Math.min(end, from + 6000);
          const frames = Array.from({ length: until - from }, (): Uint8Array[] => []);
          while (i < replay.commands.length && replay.commands[i][0] < until) {
            const [t, commands] = replay.commands[i++];
            frames[t - from] = commands.map(c => Buffer.from(c, "base64"));
          }
          tick = await native.step(map, tick, frames);
        }
        if (roster) roster((await native.inspect(map)).scouts ?? []);
        return (await native.snapshot(map)).data;
      } finally {
        await native.remove(map);
      }
    } catch (error) {
      if (this.process === process) {
        this.process = undefined;
        void process.then(p => p.close(), () => {});
      }
      throw error;
    }
  }

  async close() {
    await this.process?.then(p => p.close(), () => {});
  }
}
