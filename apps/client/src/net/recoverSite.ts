import type { Bundle } from "@rimlike/protocol";
import type { RestoreSim, SimLike, SiteEffect } from "./SimLike";

export function equal(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

// Le relais atteste la réception. Seul le pas Rust à ce rang, suivi
// d'une comparaison intégrale avec la reprise, peut attester l'effet.
export async function recoverSite(
  restore: RestoreSim,
  checkpoint: { from: number; data: Uint8Array },
  order: { player: number; receipt: string; bytes: Uint8Array; plan: number },
  history: Bundle,
  snapshot: Uint8Array,
): Promise<{ result: SiteEffect; tick?: number }> {
  if (history.from !== checkpoint.from) return { result: "unknown" };
  const matches = history.ticks.flatMap(row => row.commands.filter(c =>
    c.player === order.player && c.receipt === order.receipt));
  if (matches.length !== 1 || !equal(matches[0]!.payload, order.bytes)) return { result: "unknown" };

  let copy: SimLike | undefined;
  try {
    copy = await restore(checkpoint.data);
    if (copy.tick() !== history.from || !copy.stepWithSite || !copy.pendingLen) return { result: "received" };
    let result: SiteEffect = "unknown";
    let tick: number | undefined;
    for (const row of history.ticks) {
      copy.step(row.tick - copy.tick());
      let rank: number | undefined;
      for (const command of row.commands) {
        if (command === matches[0]) rank = copy.pendingLen();
        copy.applyEncoded(command.payload);
      }
      if (rank === undefined) copy.step(1);
      else {
        result = copy.stepWithSite(rank, order.plan);
        tick = row.tick + 1;
      }
    }
    copy.step(history.to + 1 - copy.tick());
    if (result !== "unknown" && equal(copy.snapshot(), snapshot)) return { result, tick };
  } catch {
    // Une commande illisible ou une restauration impossible laisse le jeu reprendre.
  } finally {
    copy?.dispose?.();
  }
  return { result: "received" };
}
