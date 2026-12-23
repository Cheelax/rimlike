import { expect, it } from "vitest";
import { summarizeFood } from "../src/foodAccess";

it("sépare le surplus partageable, les retenues et les unités sans trajet", () => {
  const report = summarizeFood([
    1, 3, 10, 4, 6, 150000, 0xffffffff, 6, 1,
    2, 4, 10, 4, 3, 900000, 8, 2, 1,
    3, 2, 13, 5, 5, 200000, 9, 3, 0,
    4, 4, 13, 6, 1, 900000, 10, 0, 1,
  ]);
  expect(report).toMatchObject({ units: 8, points: 2700000, held: 4, blocked: 3, total: 15 });
  expect(report.units + report.held + report.blocked).toBe(report.total);
  expect(report.rows).toHaveLength(4);
});
