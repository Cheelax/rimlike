import type { Plate } from "./plates";

export const ITEM_STRIDE = 5;

/** Une case peut accueillir plusieurs piles, y compris du même genre.
 * La planche suit ItemKind (0 à 18), puis les chiffres 0 à 9 à partir de 20. */
export function stackPlates(buf: Int32Array, width: number): Plate[] {
  const cells = new Map<number, number>();
  for (let o = 0; o + ITEM_STRIDE <= buf.length; o += ITEM_STRIDE) {
    const cell = buf[o + 4] * width + buf[o + 3];
    cells.set(cell, (cells.get(cell) ?? 0) + 1);
  }
  const slots = new Map<number, number>();
  const entries: Plate[] = [];
  for (let o = 0; o + ITEM_STRIDE <= buf.length; o += ITEM_STRIDE) {
    const cell = buf[o + 4] * width + buf[o + 3];
    const side = Math.ceil(Math.sqrt(cells.get(cell)!));
    const slot = slots.get(cell) ?? 0;
    slots.set(cell, slot + 1);
    const x = buf[o + 3] + (slot % side + 0.5) / side;
    const z = buf[o + 4] + (Math.floor(slot / side) + 0.5) / side;
    const size = 1 / side;
    entries.push({ index: buf[o + 1], x, z, size });
    let count = buf[o + 2];
    for (let digit = 0; count > 0; digit++) {
      entries.push({ index: 20 + count % 10, x, z, size, digit });
      count = Math.floor(count / 10);
    }
  }
  return entries;
}
