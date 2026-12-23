import { expect, it, vi } from "vitest";
import { recoverSite } from "../src/net/recoverSite";

const data = Uint8Array.of(1);
const bytes = Uint8Array.of(47, 5);
const order = { player: 2, receipt: "a".repeat(32), bytes, plan: 5 };
const own = { player: order.player, receipt: order.receipt, payload: bytes };
const other = { ...own, player: 1 };
const checkpoint = { data, from: 4 };
const history = (commands: typeof own[]) => ({ from: 4, to: 7, ticks: [{ tick: 5, commands }] });

it("ne déduit rien d’un état identique sans attribution unique", async () => {
  const restore = vi.fn();
  for (const commands of [[other], [own, own], [{ ...own, payload: data }], [{ ...own, receipt: "x" }]]) {
    expect(await recoverSite(restore, checkpoint, order, history(commands), data)).toEqual({ result: "unknown" });
  }
  expect(restore).not.toHaveBeenCalled();
});

it("observe le rang exact puis exige la même sauvegarde et libère la copie", async () => {
  const dispose = vi.fn();
  const restore = async () => {
    let tick = 4;
    let count = 0;
    return {
      tick: () => tick, step: (n: number) => { tick += n; }, hash: () => "",
      applyEncoded: () => { count++; }, pendingLen: () => count,
      stepWithSite: (rank: number, plan: number) => {
        expect([tick++, rank, plan]).toEqual([5, 1, 5]);
        return "refused" as const;
      },
      snapshot: () => Uint8Array.of(tick), dispose,
    };
  };
  const bundle = history([other, own]);
  expect(await recoverSite(restore, checkpoint, order, bundle, data)).toEqual({ result: "received" });
  expect(await recoverSite(restore, checkpoint, order, bundle, Uint8Array.of(8)))
    .toEqual({ result: "refused", tick: 6 });
  expect(dispose).toHaveBeenCalledTimes(2);
});
