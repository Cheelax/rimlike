/** Cadrage de départ : pur, lit le tampon `pawns` sans rien décider du jeu. */
import { ANIMAL_STRIDE, FACTION } from "./render/terrain";

/** Contrat `sim-wasm::PAWN_STRIDE`, sans importer le moteur de rendu Three.js. */
const PAWN_STRIDE = 12;
const FX_ONE = 256;

/**
 * Zoom de la caméra à l'ouverture d'une partie : un colon y dépasse largement
 * 16 px de haut en 1440×900 et son nom est affiché (seuil de `Renderer.ts` à 1,6).
 */
export const START_ZOOM = 3;
/** Bornes du zoom de la caméra. */
export const MIN_ZOOM = 0.4, MAX_ZOOM = 8;

/** Élévation de la caméra au-dessus du sol, en radians. */
export const CAMERA_ELEVATION = (55 * Math.PI) / 180;

/** Vue du joueur : point visé, en cases, zoom, et quarts de tour de la boussole. */
export interface View { readonly x: number; readonly z: number; readonly zoom: number; readonly turns: number }

/** Une vue relue d'un stockage, si la caméra peut la reprendre sur une carte de `size` cases de côté. */
export function validView(value: unknown, size: number): View | undefined {
  const { x, z, zoom, turns } = (value ?? {}) as View;
  const within = (n: unknown, min: number, max: number) => typeof n === "number" && n >= min && n <= max;
  return within(x, 0, size) && within(z, 0, size) && within(zoom, MIN_ZOOM, MAX_ZOOM) && Number.isSafeInteger(turns)
    ? { x, z, zoom, turns } : undefined;
}

/** La même vue, au tremblement d'un appui près : le doigt qui se pose traîne la carte de quelques pixels. */
export function sameView(a: View, b: View): boolean {
  return a.zoom === b.zoom && a.turns === b.turns && Math.hypot(a.x - b.x, a.z - b.z) < 0.5;
}

/** Haut et bas, en pixels CSS, de la bande de carte qu'aucun feuillet ne couvre, et sa limite droite si le feuillet est à côté. */
export type ClearBand = readonly [top: number, bottom: number, right?: number];

/** De combien de cases viser plus haut à l'écran pour qu'un point tombe au milieu de la bande. */
export function bandShift(band: ClearBand | null, height: number, pxPerTile: number): number {
  return band ? (band[0] + band[1] - height) / 2 / (pxPerTile * Math.sin(CAMERA_ELEVATION)) : 0;
}

/** De combien de cases viser plus à droite pour qu'un point tombe au milieu de la carte laissée à gauche d'un feuillet. */
export function sideShift(band: ClearBand | null, width: number, pxPerTile: number): number {
  return band?.[2] === undefined ? 0 : (width - band[2]) / 2 / pxPerTile;
}

/** Rectangle écran en pixels CSS ; un `DOMRect` convient. */
export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Cadre de la carte (`.field-frame`) à son plus épais : 5 px d'écart, 4 de trait, 1 d'ombre. */
const FRAME = 10;

/** Place autour d'un point avant l'interface (`blocked`) ou le cadre de la carte, en px ; négative dessous. */
function roomAt(u: number, v: number, width: number, height: number, blocked: readonly Rect[]): number {
  return Math.min(u - FRAME, v - FRAME, width - FRAME - u, height - FRAME - v,
    ...blocked.map((b) => Math.max(b.x - u, u - b.x - b.width, b.y - v, v - b.y - b.height)));
}

/**
 * Point le plus proche de `x`, `y` dont `half` px à la ronde ne touchent ni l'interface (`blocked`) ni le cadre de
 * la carte. Lui-même s'il est libre ; si rien ne l'est assez, le plus dégagé.
 */
export function freeSpot(x: number, y: number, half: number, width: number, height: number, blocked: readonly Rect[]): readonly [x: number, y: number] {
  let best: readonly [number, number] = [x, y], most = -Infinity, near = 0;
  const test = (u: number, v: number) => {
    const room = Math.min(half, roomAt(u, v, width, height, blocked));
    const far = Math.hypot(u - x, v - y);
    if (room > most || room === most && far < near) { best = [u, v]; most = room; near = far; }
  };
  test(x, y);
  if (most === half) return best;
  for (let v = 0; v <= height; v += 4) for (let u = 0; u <= width; u += 4) test(u, v);
  return best;
}

/**
 * Personnage dessiné, en cases autour du milieu de son corps : largeur avec l'arme, tête, semelles sous les pieds.
 * Un quarantième de case de moins que le tracé de chaque côté : le contour peut effleurer une étiquette.
 */
const DRAWN = { side: 0.39, top: 0.38, bottom: 0.48 };

/** Tient dans le cadre de la carte, sans toucher `blocked`. */
export function standsClear(box: Rect, width: number, height: number, blocked: readonly Rect[]): boolean {
  return box.x >= FRAME && box.y >= FRAME && box.x + box.width <= width - FRAME && box.y + box.height <= height - FRAME
    && !blocked.some((b) => overlaps(b, box));
}

/** Personnage dessiné, le milieu du corps en `x`, `y`, avec `spread` px de plus autour de lui. */
export function drawnBox(x: number, y: number, pxPerTile: number, spread: readonly [x: number, y: number]): Rect {
  const side = DRAWN.side * pxPerTile + spread[0], top = DRAWN.top * pxPerTile + spread[1];
  return { x: x - side, y: y - top, width: 2 * side, height: top + DRAWN.bottom * pxPerTile + spread[1] };
}

/** Part de `box` hors de l'interface, sur une grille de 8 × 8 points. */
function shown(box: Rect, blocked: readonly Rect[]): number {
  const over = blocked.filter((b) => overlaps(b, box));
  if (!over.length) return 1;
  let seen = 0;
  for (let i = 0; i < 64; i++) {
    const u = box.x + box.width * (i % 8 + 0.5) / 8, v = box.y + box.height * (Math.floor(i / 8) + 0.5) / 8;
    if (!over.some((b) => u >= b.x && u <= b.x + b.width && v >= b.y && v <= b.y + b.height)) seen++;
  }
  return seen / 64;
}

/**
 * Comme `freeSpot`, quand un message couvre une partie de l'écran : parmi les points où le personnage dessiné sera
 * entier une fois le message parti (`after`), celui où il se voit le plus pendant (`during`), puis le plus dégagé,
 * puis le plus proche. Null s'il ne tient entier nulle part, même après. `spread` : place de plus autour de lui, en px.
 */
export function sharedSpot(x: number, y: number, half: number, pxPerTile: number, width: number, height: number,
  during: readonly Rect[], after: readonly Rect[], spread: readonly [x: number, y: number] = [0, 0]): readonly [x: number, y: number] | null {
  const side = DRAWN.side * pxPerTile + spread[0], top = DRAWN.top * pxPerTile + spread[1], bottom = DRAWN.bottom * pxPerTile + spread[1];
  // Au ras de chaque élément aussi : une grille de 4 px manquerait une place juste assez grande.
  const us = [x], vs = [y];
  for (const b of during) {
    us.push(b.x - side - 0.01, b.x + b.width + side + 0.01);
    vs.push(b.y - bottom - 0.01, b.y + b.height + top + 0.01);
  }
  for (let u = 0; u <= width; u += 4) us.push(u);
  for (let v = 0; v <= height; v += 4) vs.push(v);
  let best: readonly [number, number] | null = null, seen = -1, most = 0, near = 0;
  for (const v of vs) for (const u of us) {
    const box = drawnBox(u, v, pxPerTile, spread);
    if (!standsClear(box, width, height, after)) continue;
    const part = shown(box, during);
    if (part < seen) continue;
    const room = Math.min(half, roomAt(u, v, width, height, during)), far = Math.hypot(u - x, v - y);
    if (part > seen || room > most || room === most && far < near) { best = [u, v]; seen = part; most = room; near = far; }
  }
  return best;
}

/** Haut de l'étiquette d'une cible à l'ordonnée `y` : dessous, sinon dessus, hors des rectangles `blocked` ; null sans place. */
export function noteTop(x: number, y: number, width: number, height: number, blocked: readonly Rect[]): number | null {
  return [y + 38, y - 38 - height].find((top) => !blocked.some((b) => overlaps(b, { x, y: top, width, height }))) ?? null;
}

/** Abscisse du centre d'une étiquette de demi-largeur `half`, gardée entière à l'écran tant que sa cible `x` y est. */
export function keepInside(x: number, half: number, width: number): number {
  const room = half + 8;
  // Au-delà du bord, l'écart reste constant : l'étiquette sort avec sa cible, sans saut.
  const over = (gap: number) => Math.min(Math.max(gap, 0), room);
  return x + over(room - x) - over(x - (width - room));
}

/** Trait à l'écran, d'un point à un autre. */
export type Line = readonly [x: number, y: number, toX: number, toY: number];

/** Deux traits se coupent. */
export const cross = (a: Line, b: Line): boolean => {
  const turn = ([x, y, toX, toY]: Line, u: number, v: number) => Math.sign((toX - x) * (v - y) - (toY - y) * (u - x));
  return turn(a, b[0], b[1]) !== turn(a, b[2], b[3]) && turn(b, a[0], a[1]) !== turn(b, a[2], a[3]);
};
/** Un trait passe sur un rectangle : il en coupe une diagonale, ou l'un de ses bouts est dedans. */
export const over = (line: Line, { x, y, width, height }: Rect): boolean => {
  const inside = (u: number, v: number) => u > x && u < x + width && v > y && v < y + height;
  return inside(line[0], line[1]) || inside(line[2], line[3]) || cross(line, [x, y, x + width, y + height]) || cross(line, [x, y + height, x + width, y]);
};

/** Un nom ou une étiquette déjà placés : leur cadre et le trait qui les relie à leur porteur. */
export interface Placed { readonly box: Rect; readonly line: Line }

/** Repère d'une rencontre : son point, la taille de son étiquette, et ce qu'elle montre (`shown`), qu'aucune autre ne couvre. */
export interface Tip { readonly u: number; readonly v: number; readonly width: number; readonly height: number; readonly shown: Rect }

/** Haut d'une étiquette posée sous son point : leurs deux pointes ne se couvrent pas. */
export const TIP_DROP = 20;

/**
 * Étiquette posée : son cadre, son point (`at`), son côté, l'écart entre son milieu et sa pointe, ses écarts à sa place
 * habituelle (`dx`, `away`). `line` part de cette pointe : `stem` si elle s'est écartée, le trait va alors jusqu'à ce qu'elle montre.
 */
export interface TipSpot extends Placed { readonly at: readonly [number, number]; readonly aim: number; readonly down: boolean; readonly dx: number; readonly away: number; readonly stem: boolean }

/**
 * Étiquettes d'une page (null : effacée, faute de place). En ms, `since` : depuis quand une meilleure disposition attend ;
 * `moved` et `at` : dernier saut, et où étaient alors les points ; `tried` : dernière recherche complète.
 */
export interface TipSpots { readonly spots: readonly (TipSpot | null)[]; readonly since: number | null; readonly moved: number; readonly at: readonly (readonly [number, number])[]; readonly tried: number }

/** De combien une étiquette de repère peut s'éloigner de sa place, et son point de l'écran, en px : plus loin on ne la rattache plus. */
const TIP_SHIFT = 80;
/** Demi-largeur de la pointe d'une étiquette (`stars.css`). */
const POINTER = 7;
/** Au-delà, en px, une étiquette ne glisse plus, elle saute. C'est aussi ce qu'un doigt qui tremble ne doit pas franchir. */
const JUMP = 8;
/** Une étiquette manque : le temps entre deux recherches parmi toutes les places, en ms. À chaque image, un téléphone ralentirait. */
const TIP_SEARCH = 100;
/** Au-delà, en px, la carte ou le colon a vraiment bougé, ce n'est plus un doigt qui tremble. */
const GLIDE = 16;
/** Marge, en px, d'une place prise tout de suite faute de mieux : un doigt qui tremble la garde. */
const TREMBLE = 4;
/** Une étiquette bien lisible ne saute vers une meilleure place que si celle-ci reste libre ce temps, en ms : pendant une marche, elle se referme. */
const TIP_REST = 600;

/**
 * Étiquette posée à `dx` et `away` de sa place habituelle : au-dessus du point ou dessous, au milieu, sauf au bord de
 * l'écran, où elle reste entière même si son point en sort.
 */
function tipAt(tip: Tip, down: boolean, lift: number, width: number, dx = 0, away = 0): TipSpot {
  const room = tip.width / 2 + 8, x = Math.max(room, Math.min(width - room, tip.u)) + dx, y = down ? tip.v + TIP_DROP + away : tip.v - lift - tip.height - away;
  const reach = Math.max(0, tip.width / 2 - 12), aim = Math.max(-reach, Math.min(reach, tip.u - x)), from = x + aim, off = tip.u - from;
  const edge = down ? y : y + tip.height, { shown } = tip, half = shown.width / 2, stem = Math.abs(off) > 3 || away > 8;
  // Le trait arrive sur la tête, ou sur le côté s'il vient de côté.
  const to = !stem ? [from, edge + (down ? -POINTER : POINTER)] as const
    : Math.abs(off) <= half ? [tip.u, down ? shown.y + shown.height + 4 : shown.y - 4] as const
    : [tip.u - Math.sign(off) * (half + 2), shown.y + shown.height * 0.3] as const;
  return { box: { x: x - tip.width / 2, y, width: tip.width, height: tip.height }, line: [from, edge, ...to], at: [tip.u, tip.v], aim, down, dx, away, stem };
}

const inflate = ({ x, y, width, height }: Rect, by: number): Rect => ({ x: x - by, y: y - by, width: width + 2 * by, height: height + 2 * by });

/** Ni le cadre ni le trait de `spot` ne touchent ce que montrent les autres (`shown`), leurs cadres ou leurs traits. */
const apart = ({ box, line }: Placed, others: readonly Placed[], shown: readonly Rect[], spare: number) =>
  !shown.some((r) => overlaps(r, inflate(box, 2 + spare)) || over(line, inflate(r, spare)))
  && !others.some((o) => overlaps(o.box, inflate(box, 4)) || over(line, inflate(o.box, 2 + spare)) || over(o.line, inflate(box, 2 + spare)) || [-spare, 0, spare].some((by) => cross([line[0], line[1], line[2] + by, line[3]], o.line)));

/** Cadre d'un trait. */
const along = ([x, y, toX, toY]: Line): Rect => ({ x: Math.min(x, toX), y: Math.min(y, toY), width: Math.abs(toX - x), height: Math.abs(toY - y) });

/** Une étiquette saute si elle change de côté, ou bouge à la fois à l'écran et par rapport à son point. */
const jumps = (a: TipSpot, b: TipSpot) => a.down !== b.down || Math.min(Math.hypot(a.box.x - b.box.x, a.box.y - b.box.y),
  Math.hypot(a.box.x - a.at[0] - b.box.x + b.at[0], a.box.y - a.at[1] - b.box.y + b.at[1])) > JUMP;

/**
 * Pose une ou deux étiquettes de repère, entières, sans qu'elles se touchent, hors de l'interface (`blocked`) et des bords de
 * l'écran, même si leur point est caché ou juste hors de la vue. Chaque pointe, prolongée d'un trait si l'étiquette s'est
 * écartée, va à son point sans passer sur l'autre étiquette. De toutes les dispositions, la moins éloignée des places
 * habituelles : au-dessus des points, la plus basse dessous si elles se touchent. Sans place entière, une étiquette s'efface.
 * `last` : places de l'image d'avant. Elles glissent avec la carte et les colons. Elles ne sautent que si elles ne tiennent
 * plus, ou si une meilleure reste libre pendant `TIP_REST`, avec `JUMP` px de marge, ou sans s'il en manque une. `now` : l'heure, en ms.
 */
export function placeTips(tips: readonly Tip[], lift: number, width: number, height: number, blocked: readonly Rect[], last: TipSpots | null, now: number): TipSpots {
  const usual = tips.map((tip) => tipAt(tip, false, lift, width));
  const low = tips.length === 2 && overlaps(inflate(usual[0].box, 4), usual[1].box) ? Number(tips[1].v >= tips[0].v) : -1;
  const outside = ({ u, v }: Tip) => Math.max(-u, u - width, -v, v - height);
  /** Ce que coûte une étiquette : sa distance, le dessous, surtout s'il ne sépare rien, et par-dessus tout son absence. */
  const price = (spot: TipSpot | null, i: number) =>
    !spot ? (outside(tips[i]) > 0 ? 1000 : 2000) : Math.abs(spot.dx) + spot.away + (!spot.down ? 0 : i === low ? 10 : 60);
  const total = (spots: readonly (TipSpot | null)[]) => spots.reduce((sum, spot, i) => sum + price(spot, i), 0);

  /** À 4 px de l'interface et des bords, et `spare` de plus. Un trait trop couché est refusé : on le suivrait mal. */
  const fits = (spot: TipSpot, others: readonly Placed[], shown: readonly Rect[], spare: number) => {
    const { box, line: [x, y, toX, toY], down, stem } = spot, room = inflate(box, 4 + spare);
    return box.x >= 4 && box.x + box.width <= width - 4 && room.y >= 0 && room.y + room.height <= height
      && !(stem && (down ? y - toY : toY - y) < Math.abs(toX - x) + spare)
      && !blocked.some((r) => overlaps(r, room)) && apart(spot, others, shown, spare);
  };
  /**
   * La place libre la plus proche de l'habituelle, de ce côté du point. `before` : sa place d'avant, dont un saut coûte `fee`, ou est interdit.
   */
  const nearest = (i: number, down: boolean, others: readonly Placed[], shown: readonly Rect[], spare: number, before?: TipSpot | null, fee = 0): TipSpot | null => {
    const tip = tips[i], limit = TIP_SHIFT - spare, margin = 1.1 * spare, { box } = tipAt(tip, down, lift, width);
    if (outside(tip) > limit) return null;
    const dxs = [0], aways = [0, 20, 40, 60, limit];
    if (before?.down === down) {
      dxs.push(before.dx, before.box.x - box.x);
      aways.push(before.away, down ? before.box.y - box.y : box.y - before.box.y);
    }
    const walls = [...blocked, ...others.map((o) => o.box)];
    for (const r of [...walls, ...shown, ...others.map((o) => along(o.line))]) {
      const gap = margin + (walls.includes(r) ? 4.01 : 2.01);
      dxs.push(r.x - box.width - gap - box.x, r.x + r.width + gap - box.x);
      aways.push(down ? r.y + r.height + gap - box.y : box.y + box.height + gap - r.y);
    }
    let best: TipSpot | null = null, least = Infinity;
    for (const away of aways) for (const dx of dxs) {
      const far = away + Math.abs(dx);
      if (away < 0 || away > limit || Math.abs(dx) > limit || far >= least) continue;
      const spot = tipAt(tip, down, lift, width, dx, away), cost = far + (before && jumps(spot, before) ? fee : 0);
      if (cost >= least || !fits(spot, others, shown, spare)) continue;
      best = spot;
      least = cost;
    }
    return best;
  };
  const other = (i: number) => tips.filter((_, j) => j !== i).map((tip) => tip.shown);
  const pair = (i: number, one: TipSpot | null, two: TipSpot | null) => tips.length < 2 ? [one] : i ? [two, one] : [one, two];

  /** Toutes les places libres de ce côté du point, tous les 8 px. */
  const every = (i: number, down: boolean) => {
    const spots: TipSpot[] = [], tip = tips[i];
    if (outside(tip) > TIP_SHIFT) return spots;
    for (let away = 0; away <= TIP_SHIFT; away += 8) for (let dx = -TIP_SHIFT; dx <= TIP_SHIFT; dx += 8) {
      const spot = tipAt(tip, down, lift, width, dx, away);
      if (fits(spot, [], other(i), 0)) spots.push(spot);
    }
    return spots;
  };

  /** Les mêmes places, par rapport au point ou à l'écran, ou plus près à `JUMP` px, l'une puis l'autre ; null si l'une ne tient plus. */
  const slide = (from: readonly (TipSpot | null)[]) => {
    let best: (TipSpot | null)[] | null = null;
    const still = tips.map((tip, i) => {
      const was = from[i];
      if (!was) return [null];
      const { box } = tipAt(tip, was.down, lift, width), dx = was.box.x - box.x, away = was.down ? was.box.y - box.y : box.y - was.box.y;
      return [[was.dx, was.away], [dx, away]].filter(([x, y]) => Math.abs(x) <= TIP_SHIFT && y >= 0 && y <= TIP_SHIFT)
        .map(([x, y]) => tipAt(tip, was.down, lift, width, x, y)).filter((spot) => fits(spot, [], other(i), 0));
    });
    for (const one of still[0] ?? []) for (const two of still[1] ?? [null]) {
      const spots = pair(0, one, two);
      if ((!one || !two || apart(two, [one], [], 0)) && (!best || total(spots) < total(best))) best = spots;
    }
    for (const i of tips.keys()) {
      const move = (j: number, others: readonly Placed[]) => { const was = from[j]; return was && nearest(j, was.down, others, other(j), 0, was, Infinity); };
      const one = move(i, []), two = tips.length < 2 ? null : move(1 - i, one ? [one] : []);
      if (from[i] && !one || tips.length > 1 && from[1 - i] && !two) continue;
      const spots = pair(i, one, two);
      if (!best || total(spots) < total(best)) best = spots;
    }
    return best;
  };
  /** La disposition la moins chère, chaque saut depuis `from` coûtant `fee`. `all` : essaie toutes les places de la première. */
  const solve = (spare: number, from: readonly (TipSpot | null)[] | undefined, fee: number, all = false) => {
    let best: (TipSpot | null)[] = tips.map(() => null), least = total(best);
    // Ce que la première laisse libre à l'autre : le trait qu'elle aurait seule, de côté au bord, et la colonne où s'éloigner.
    const lanes = tips.map((_, i): Placed[][] => [[], ...[false, true].flatMap((down) => {
      const alone = nearest(i, down, [], other(i), spare);
      return alone ? [[{ line: alone.line, box: { x: alone.line[0] - 1, y: down ? alone.line[1] : alone.line[1] - height, width: 2, height } }]] : [];
    })]);
    const moved = (spot: TipSpot | null, i: number) => { const was = from?.[i]; return spot && was && jumps(spot, was) ? fee : 0; };
    const firsts = (i: number, down: boolean) => all ? every(i, down) : (lanes[1 - i] ?? [[]]).map((lane) => nearest(i, down, lane, other(i), spare, from?.[i], fee));
    for (const i of tips.keys()) for (const down of [false, true]) for (const one of firsts(i, down)) {
      if (!one) continue;
      for (const side of tips.length > 1 ? [false, true] : [false]) {
        const two = tips.length > 1 ? nearest(1 - i, side, [one], other(1 - i), spare, from?.[1 - i], fee) : null, spots = pair(i, one, two);
        const cost = total(spots) + spots.reduce((sum, spot, j) => sum + moved(spot, j), 0);
        if (cost < least) { best = spots; least = cost; }
        if (least <= 10) return best;
      }
    }
    return best;
  };

  const from = last?.spots.length === tips.length ? last.spots : undefined;
  /** Une étiquette manque à un point de l'écran, ou toutes manquent. */
  const lacks = (spots: readonly (TipSpot | null)[]) => spots.some((spot, i) => !spot && outside(tips[i]) <= 0) || spots.every((spot) => !spot);
  /** De `best` à une disposition qui montre une étiquette de plus, avec `spare` px de marge ; `all` : quitte à tout essayer. */
  const squeeze = (best: (TipSpot | null)[], from: readonly (TipSpot | null)[] | undefined, fee: number, spare: number, all = false) => {
    if (!best.includes(null)) return best;
    const next = solve(spare, from, fee, all);
    return total(next) < total(best) - 500 ? next : best;
  };
  const tightest = (best: (TipSpot | null)[]) => lacks(best) ? squeeze(squeeze(best, undefined, 0, 0), undefined, 0, 0, true) : squeeze(best, undefined, 0, TREMBLE);
  const here = tips.map(({ u, v }) => [u, v] as const);
  if (!last || !from) return { spots: tightest(solve(JUMP, from, 0)), since: null, moved: -Infinity, at: here, tried: now };
  // Juste après un saut, si rien n'a vraiment bougé, ni retour ni place sans marge : une étiquette au bord clignoterait
  // sous un doigt qui tremble.
  const { moved, at } = last, kept = slide(from), calm = now - moved >= TIP_REST || here.some(([u, v], i) => Math.hypot(u - at[i][0], v - at[i][1]) > GLIDE);
  if (!kept) {
    // Une place qui a de la marge tiendra plus longtemps.
    const roomy = solve(JUMP, from, 30);
    return { spots: calm && lacks(roomy) ? squeeze(roomy, from, 30, TREMBLE) : roomy, since: null, moved: now, at: here, tried: last.tried };
  }
  const cost = total(kept);
  if (cost <= 10) return { ...last, spots: kept, since: null };
  const roomy = solve(JUMP, undefined, 0), steady = calm && lacks(kept) ? squeeze(roomy, undefined, 0, TREMBLE) : roomy;
  // Une étiquette qui retrouve une place avec de la marge n'attend pas. Revenir n'est pas sauter : l'autre n'attendra pas plus.
  if (calm && cost - total(steady) > 500) {
    const jumped = kept.some((was, i) => { const spot = steady[i]; return was && !(spot && !jumps(was, spot)); });
    return jumped ? { ...last, spots: steady, moved: now, at: here } : { ...last, spots: steady };
  }
  const missing = kept.includes(null);
  if (missing && now - last.tried < TIP_SEARCH) return { ...last, spots: kept };
  const better = missing ? tightest(steady) : roomy, tried = missing ? now : last.tried;
  if (cost - total(better) <= JUMP) return { spots: kept, since: null, moved, at, tried };
  const since = last.since ?? now;
  return now - since >= TIP_REST ? { spots: better, since: null, moved: now, at: here, tried } : { spots: kept, since, moved, at, tried };
}

/** Zoom qui garde un tracé (couples x, y) autour de sa cible dans `view` cases (vue au zoom 1), sans dépasser `max`. */
export function zoomAround(x: number, z: number, points: ArrayLike<number>, view: number, max: number): number {
  let radius = 0;
  for (let i = 0; i + 1 < points.length; i += 2) {
    radius = Math.max(radius, Math.hypot(points[i] + 0.5 - x, points[i + 1] + 0.5 - z));
  }
  return Math.min(max, view / (2 * radius + 2));
}

/** Places (en cases) des colons d'une colonie, bétail exclu (`faction` 0 mais présent dans `animals`). */
function colonists(pawns: Int32Array, animals: Int32Array): { xs: number[]; zs: number[] } {
  const livestock = new Set<number>();
  for (let o = 0; o + ANIMAL_STRIDE <= animals.length; o += ANIMAL_STRIDE) livestock.add(animals[o]);
  const xs: number[] = [], zs: number[] = [];
  for (let o = 0; o + PAWN_STRIDE <= pawns.length; o += PAWN_STRIDE) {
    if (pawns[o + 10] !== FACTION.Colony || livestock.has(pawns[o])) continue;
    xs.push(pawns[o + 1] / FX_ONE);
    zs.push(pawns[o + 2] / FX_ONE);
  }
  return { xs, zs };
}

/** Centre des colons ; `null` sans colon, la caméra reste où elle est. */
export function colonyCenter(pawns: Int32Array, animals: Int32Array): { x: number; z: number } | null {
  const { xs, zs } = colonists(pawns, animals), mean = (list: number[]) => list.reduce((sum, v) => sum + v, 0) / list.length;
  return xs.length === 0 ? null : { x: mean(xs), z: mean(zs) };
}

/** Un groupe à cadrer entier : son milieu et ses demi-étendues, en cases. */
export interface Group { readonly x: number; readonly z: number; readonly halfX: number; readonly halfZ: number }

/** Tous les colons, puis sans le plus éloigné des autres, jusqu'au dernier : ce qu'il faut essayer de montrer, dans l'ordre. */
export function colonyGroups(pawns: Int32Array, animals: Int32Array): Group[] {
  const { xs, zs } = colonists(pawns, animals), groups: Group[] = [];
  while (xs.length) {
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    groups.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, halfX: (x1 - x0) / 2, halfZ: (z1 - z0) / 2 });
    const x = xs.reduce((sum, v) => sum + v, 0) / xs.length, z = zs.reduce((sum, v) => sum + v, 0) / zs.length;
    const far = xs.map((v, i) => Math.hypot(v - x, zs[i] - z)), last = far.indexOf(Math.max(...far));
    xs.splice(last, 1);
    zs.splice(last, 1);
  }
  return groups;
}
