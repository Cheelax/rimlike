// Le surplus partageable ne compte jamais dans les retenues.
export function summarizeFood(data: number[]) {
  const rows: number[][] = [];
  let units = 0, points = 0, held = 0, blocked = 0, total = 0;
  for (let i = 0; i + 9 <= data.length; i += 9) {
    const row = data.slice(i, i + 9);
    rows.push(row);
    const [, , , , count, unit, , free, reachable] = row;
    total += count;
    held += count - free;
    if (reachable) {
      units += free;
      points += free * unit;
    } else {
      blocked += free;
    }
  }
  return { rows, units, points, held, blocked, total };
}
