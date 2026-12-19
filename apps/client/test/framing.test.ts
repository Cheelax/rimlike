import { describe, expect, it } from "vitest";
import { colonyCenter, START_ZOOM } from "../src/framing";
import { FACTION } from "../src/render/terrain";
import { PAWN_STRIDE } from "../src/render/Renderer";

function pawn(id: number, x: number, z: number, faction: number = FACTION.Colony): number[] {
  const row = Array<number>(PAWN_STRIDE).fill(0);
  row[0] = id;
  row[1] = x * 256;
  row[2] = z * 256;
  row[10] = faction;
  return row;
}

describe("cadrage de départ", () => {
  it("centre sur les colons, sans pillards, bêtes ni bétail", () => {
    const pawns = Int32Array.from([
      ...pawn(1, 60, 40), ...pawn(2, 64, 44), ...pawn(3, 62, 42),
      ...pawn(4, 0, 0, FACTION.Raider), ...pawn(5, 120, 120, FACTION.Animal),
      ...pawn(6, 100, 100), // bétail : faction colonie, mais dans le tampon `animals`
    ]);
    const animals = Int32Array.from([5, 0, 0, 6, 0, 0]);
    expect(colonyCenter(pawns, animals)).toEqual({ x: 62, z: 42 });
  });

  it("ne cadre rien sans colon", () => {
    expect(colonyCenter(Int32Array.from(pawn(4, 3, 3, FACTION.Raider)), new Int32Array())).toBeNull();
  });

  it("ouvre au-delà du seuil d'affichage des noms", () => {
    // `NAME_LABEL_MIN_ZOOM` de `Renderer.ts` : les noms doivent être lisibles d'emblée.
    expect(START_ZOOM).toBeGreaterThanOrEqual(1.6);
  });
});
