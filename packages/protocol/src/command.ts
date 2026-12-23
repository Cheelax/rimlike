import {
  CLIMATE_BASE_MIN, CLIMATE_BASE_MAX, CLIMATE_AMPLITUDE_MAX,
  GOODWILL_MIN, GOODWILL_MAX, YEAR_DAYS, DAY_SCALE_MAX, maxFrozenTicks,
} from "./messages.js";

// API commune à Node et aux navigateurs. Le protocole ne charge que les
// types ES2022, donc on déclare ici la seule opération utilisée.
declare const TextDecoder: new (label: "utf-8", options: { fatal: true }) => {
  decode(input: Uint8Array): string;
};

const INVALID = Symbol();
const utf8 = new TextDecoder("utf-8", { fatal: true });

function check(valid: boolean): void {
  if (!valid) throw INVALID;
}

/** Sous-ensemble de postcard utilisé par sim::Command. Pas d'allocation
 * proportionnelle à une longueur déclarée avant vérification des bornes. */
class Reader {
  private offset = 0;
  constructor(private readonly data: Uint8Array) {}

  byte(max = 255): number {
    const b = this.data[this.offset++];
    if (b === undefined || b > max) throw INVALID;
    return b;
  }

  // Varint minimal, dernier octet borné même pour les dates u64 ignorées.
  private integer(wide: boolean): number {
    let n = 0;
    for (let i = 0; ; i++) {
      const b = this.byte(i === (wide ? 9 : 4) ? (wide ? 1 : 15) : 255);
      if (!wide) n += (b & 127) * 2 ** (7 * i);
      if (b < 128) {
        check(i === 0 || b !== 0);
        return n;
      }
    }
  }

  u32(max = 0xffffffff, min = 0): number {
    const n = this.integer(false);
    check(n >= min && n <= max);
    return n;
  }

  signed(min: number, max: number): void {
    const n = this.u32();
    const value = (n >>> 1) ^ -(n & 1);
    check(value >= min && value <= max);
  }

  private vector(max: number): Uint8Array {
    const size = this.u32(max, 1);
    const start = this.offset;
    this.offset += size;
    check(this.offset <= this.data.length);
    return this.data.subarray(start, this.offset);
  }

  end(): void {
    check(this.offset === this.data.length);
  }

  private goods(): void {
    const kinds = new Set<number>();
    for (let i = this.u32(19); i > 0; i--) {
      const kind = this.byte(18);
      check(!kinds.has(kind));
      kinds.add(kind);
      this.u32(0xffffffff, 1);
    }
  }

  caravan(arrival: boolean): void {
    if (arrival) {
      const manifest = new Reader(this.vector(65536));
      check(manifest.byte() === 1);
      manifest.integer(true); // origin_tick
      manifest.members(true);
      manifest.end();
    } else {
      this.members(false);
    }
  }

  private members(arrival: boolean): void {
    const ids = new Set<number>();
    for (let i = this.u32(24, 1); i > 0; i--) {
      const id = this.u32();
      check(!ids.has(id));
      ids.add(id);
      if (arrival) this.colonist();
    }
    this.goods();
  }

  /** Pawn tel que remove_for_caravan le prépare. Les champs remis à zéro
   * au départ excluent notamment un chemin, un job ou une cargaison cachés. */
  private colonist(): void {
    const name = this.vector(96);
    try {
      check([...utf8.decode(name)].length <= 24);
    } catch {
      throw INVALID;
    }
    for (let i = 0; i < 4; i++) this.byte(0); // x, y, chemin, attente
    this.u32(1_000_000);
    this.u32(1_000_000);
    this.byte(0); // Idle
    this.byte(0); // mains libres
    this.byte(1);
    this.byte(); // qualité du repas (i8)
    this.u32(1000);
    for (let i = this.u32(8); i > 0; i--) {
      this.byte(5);
      this.u32(1000);
      this.u32();
      this.byte(1);
      this.u32();
    }
    this.u32(1000, 1);
    this.byte(0); // personne portée
    this.byte(0); // colonie
    this.u32();
    this.u32();
    this.byte(0); // présent
    for (let i = 0; i < 7; i++) this.byte(4);
    for (let i = 0; i < 7; i++) this.skill();
    this.u32();
    this.byte(1);
    if (this.byte(1)) check([6, 7, 8, 18].includes(this.byte()));
    this.skill();
    this.skill();
    this.u32(); // confort i32 en zigzag
    this.byte(1);
    this.byte(0); // sans espèce
    this.integer(true);
    this.byte(1);
    this.integer(true);
    this.byte(1);
    if (this.byte(1)) check([14, 15].includes(this.byte()));
    this.integer(true);
    this.byte(1);
    this.byte(1);
    for (let i = 0; i < 2; i++) if (this.byte(1)) this.byte(11);
    this.byte(1);
    this.byte(1);
    this.u32();
    this.byte(0); // pas d'étal
    this.integer(true);
    this.byte(1);
    this.u32();
    for (let i = this.u32(16); i > 0; i--) {
      this.u32();
      this.signed(-100, 100);
      this.integer(true);
    }
    this.u32();
    this.u32();
    this.byte(1);
    this.integer(true);
    this.byte(1);
    this.u32();
  }

  private skill(): void {
    this.byte(20);
    this.u32();
  }
}

/** Validation du format et des domaines statiques. Le sim reste seul juge
 * de l'existence des entités et de la faisabilité d'un ordre. */
export function isWellFormedCommand(
  payload: Uint8Array, width = 4096, height = 4096, dayScale = DAY_SCALE_MAX,
): boolean {
  if (payload.length > 65536) return false;
  const r = new Reader(payload);
  const rectangle = () => {
    for (let i = 0; i < 2; i++) {
      r.signed(0, width - 1);
      r.signed(0, height - 1);
    }
  };
  try {
    switch (r.byte()) {
      case 0: case 8: case 19: break; // Nop, raid, visite
      case 1: case 27: r.u32(); r.u32(width - 1); r.u32(height - 1); break;
      case 2: r.byte(3); rectangle(); break;
      case 3: r.byte(2); rectangle(); break;
      case 4: r.byte(9); r.byte(1); rectangle(); break;
      case 5: rectangle(); break;
      case 6: r.u32(); r.u32(); break;
      case 7: r.u32(); r.byte(6); r.byte(4); break;
      case 9: r.caravan(false); break;
      case 10: r.u32(0xffffffff, 1); break;
      case 11: r.caravan(true); break;
      case 12: r.u32(maxFrozenTicks(dayScale)); break;
      case 13: r.byte(18); r.u32(); break;
      case 14: r.signed(CLIMATE_BASE_MIN, CLIMATE_BASE_MAX); r.signed(0, CLIMATE_AMPLITUDE_MAX); break;
      case 15: case 22: r.u32(); r.byte(1); break;
      case 16: r.byte(3); break;
      case 17: r.u32(YEAR_DAYS - 1); break;
      case 18: r.byte(18); r.u32(0xffffffff, 1); r.byte(18); r.u32(0xffffffff, 1); break;
      case 20: {
        const tech = r.byte();
        check(tech <= 5 || tech === 255);
        break;
      }
      case 21: r.u32(width - 1); r.u32(height - 1); break;
      case 23: r.u32(); break;
      case 24: r.byte(2); r.byte(18); r.u32(0xffffffff, 1); break;
      case 33: r.u32(); r.u32(); r.u32(); r.u32(); r.byte(33); r.byte(1); break;
      case 42: r.byte(3); break;
      case 47: r.u32(); r.u32(); if (r.byte(1)) { r.u32(width - 1); r.u32(height - 1); } break;
      case 46: r.u32(); r.u32(); r.byte(1); break;
      case 45: r.u32(); r.u32(); r.u32(); r.u32(); r.u32(); r.byte(33); r.u32(); r.u32(); break;
      case 44: r.byte(1); break;
      case 43: r.byte(3); break;
      case 41: if (r.byte(1)) r.u32(); break;
      case 40:
      case 39: r.byte(1); break;
      case 38: r.u32(); r.byte(39); r.u32(); r.u32(5, 1); break;
      case 37: check([1, 2, 3].includes(r.byte())); r.u32(); r.byte(39); break;
      case 36: check([0, 1, 2, 3, 8, 9, 10].includes(r.byte())); r.u32(); r.byte(39); r.byte(1); break;
      case 35: r.u32(); r.u32(); r.u32(); r.byte(33); r.u32(); r.byte(33); break;
      case 32: r.u32(); r.u32(); r.u32(); r.byte(37); r.byte(1); break;
      case 31: r.u32(); r.u32(); r.u32(); r.u32(width - 1); r.u32(height - 1); r.byte(24); r.byte(1); break;
      case 30: r.u32(); r.u32(); r.u32(); r.byte(24); r.byte(1); break;
      case 29: if (r.byte(1)) { r.u32(width - 1); r.u32(height - 1); } break;
      case 28: r.u32(); r.byte(2); break;
      case 26: r.byte(2); r.u32(); break;
      case 25:
        for (let i = 0; i < 3; i++) r.signed(GOODWILL_MIN, GOODWILL_MAX);
        break;
      default: return false;
    }
    r.end();
    return true;
  } catch (error) {
    if (error === INVALID) return false;
    throw error;
  }
}
