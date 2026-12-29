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
 * Deux étiquettes qui se toucheraient : indice de celle à poser sous son point, -1 si elles tiennent toutes deux au-dessus.
 * C'est la plus basse, elles ne se croisent donc jamais, même sur un seul point. `before` : réponse précédente, gardée à
 * 8 px près, sinon deux lieux à la même hauteur échangeraient leurs places pendant un glissement.
 */
function tipBelow(a: Tip, b: Tip, before: number): number {
  const spare = before < 0 ? 4 : 12;
  if (Math.abs(a.u - b.u) >= (a.width + b.width) / 2 + spare || Math.abs(a.v - b.v) >= Math.max(a.height, b.height) + spare) return -1;
  if (Math.abs(a.v - b.v) <= 8) return before < 0 ? 1 : before;
  return b.v > a.v ? 1 : 0;
}

/**
 * Étiquette posée : son cadre, son point (`at`), son côté, l'écart entre son milieu et sa pointe, ses écarts à sa place
 * habituelle (`dx`, `away`). `line` part de cette pointe : `stem` si elle s'est écartée, le trait va alors jusqu'à ce qu'elle montre.
 */
export interface TipSpot extends Placed { readonly at: readonly [number, number]; readonly aim: number; readonly down: boolean; readonly dx: number; readonly away: number; readonly stem: boolean }

/**
 * Étiquettes d'une page (null : effacée), la réponse de `tipBelow` dont elles viennent, leur disposition et ce qu'elle
 * coûte. `forced` : celles dont le point est hors de l'écran ou qui n'ont aucune place libre.
 */
export interface TipSpots { readonly below: number; readonly layout: number; readonly cost: number; readonly spots: readonly (TipSpot | null)[]; readonly forced: readonly boolean[] }

/** De combien une étiquette de repère peut s'éloigner de sa place, en px : deux rangées, plus loin on ne la rattache plus. */
const TIP_SHIFT = 80;
/** Demi-largeur de la pointe d'une étiquette (`stars.css`). */
const POINTER = 7;
/** Au-delà, en px, une étiquette ne glisse plus, elle saute. C'est aussi ce qu'un doigt qui tremble ne doit pas franchir. */
const JUMP = 8;

/** Étiquette posée à `dx` et `away` de sa place habituelle : au-dessus du point ou dessous, au milieu, sauf au bord de l'écran. */
function tipAt(tip: Tip, down: boolean, lift: number, width: number, dx = 0, away = 0): TipSpot {
  const mid = keepInside(tip.u, tip.width / 2, width), x = mid + dx, y = down ? tip.v + TIP_DROP + away : tip.v - lift - tip.height - away;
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
const apart = ({ box, line }: Placed, others: readonly Placed[], shown: readonly Rect[]) =>
  !shown.some((r) => overlaps(r, box) || over(line, r))
  && !others.some((o) => overlaps(o.box, inflate(box, 4)) || over(line, inflate(o.box, 2)) || over(o.line, inflate(box, 2)) || cross(line, o.line));

const farOf = ({ dx, away }: TipSpot) => Math.abs(dx) + away;
/** De combien une étiquette a bougé par rapport à son point. */
const strayed = (a: TipSpot, b: TipSpot) => Math.hypot(a.box.x - a.at[0] - b.box.x + b.at[0], a.box.y - a.at[1] - b.box.y + b.at[1]);

/**
 * Pose une ou deux étiquettes de repère sans qu'elles se touchent, hors de l'interface (`blocked`) et des bords de l'écran.
 * Deux voisines : la plus basse sous son point. Sans place dessous (barre du bas), toutes deux au-dessus, côte à côte ou
 * l'une plus haut ; sans place au-dessus, toutes deux dessous. Chaque pointe, prolongée d'un trait si l'étiquette s'est
 * écartée, va à son point sans passer sur l'autre étiquette. Une étiquette sans place s'efface si elle gêne l'autre.
 * `last` : places de l'image d'avant. Elles glissent avec la carte, et ne sautent que si elles ne tiennent plus ou si une
 * disposition nettement meilleure a `JUMP` px de marge : elles n'alternent donc jamais sous un doigt qui tremble.
 */
export function placeTips(tips: readonly Tip[], lift: number, width: number, height: number, blocked: readonly Rect[], last: TipSpots | null): TipSpots {
  // Au bord de l'écran, elles se rapprochent : leur milieu compte, pas leur point.
  const [a, b] = tips.map((tip) => ({ ...tip, u: keepInside(tip.u, tip.width / 2, width) }));
  const below = b ? tipBelow(a, b, last?.below ?? -1) : -1;
  const seen = ({ u, v }: Tip, by: number) => u >= by && u <= width - by && v >= by && v <= height - by;
  const beside = (i: number) => tips.filter((_, j) => j !== i).map((t) => t.shown);

  /** Entière, à part des autres, à 4 px de l'interface. Un trait trop couché est refusé : on le suivrait mal. */
  const fits = (spot: TipSpot, others: readonly Placed[], shown: readonly Rect[], spare: number) => {
    const { box, line: [x, y, toX, toY], down } = spot, room = inflate(box, 4 + spare);
    return box.x >= 4 && box.x + box.width <= width - 4 && room.y >= 0 && room.y + room.height <= height
      && (!spot.stem || (down ? y - toY : toY - y) >= Math.abs(toX - x) + spare)
      && !blocked.some((r) => overlaps(r, room)) && apart(spot, others, shown);
  };
  /** La place libre la plus proche de l'habituelle, de ce côté du point. De deux aussi proches, celle d'avant. */
  const nearest = (i: number, down: boolean, others: readonly Placed[], shown: readonly Rect[], spare: number, before?: TipSpot | null) => {
    const tip = tips[i], usual = tipAt(tip, down, lift, width), { box } = usual, gap = 4.01 + 1.1 * spare, limit = TIP_SHIFT - spare;
    if (fits(usual, others, shown, spare)) return usual;
    const dxs = [0], aways = [0, 20, 40, 60, limit];
    for (const r of [...blocked, ...shown, ...others.map((o) => o.box)]) {
      dxs.push(r.x - box.width - gap - box.x, r.x + r.width + gap - box.x);
      aways.push(down ? r.y + r.height + gap - box.y : box.y + box.height + gap - r.y);
    }
    let best: TipSpot | null = null, least = Infinity;
    for (const away of aways) for (const dx of dxs) {
      if (away < 0 || away > limit || Math.abs(dx) > limit || away + Math.abs(dx) >= least) continue;
      const spot = tipAt(tip, down, lift, width, dx, away), far = farOf(spot) + (before && strayed(spot, before) > JUMP ? JUMP : 0);
      if (far < least && fits(spot, others, shown, spare)) { best = spot; least = far; }
    }
    return best;
  };
  const settle = (layout: number, spots: (TipSpot | null)[]): TipSpots => {
    const forced = spots.map((spot) => !spot);
    tips.forEach((tip, i) => {
      if (spots[i]) return;
      const usual = tipAt(tip, false, lift, width);
      if (apart(usual, spots.filter((s) => s !== null), beside(i))) spots[i] = usual;
    });
    const cost = 200 * layout + spots.reduce((sum, spot, i) => sum + (forced[i] ? 2000 : farOf(spot!) + (layout < 0 && spot!.down ? 100 : 0)), 0);
    return { below, layout, cost, spots, forced };
  };
  const solve = (spare: number, before: TipSpots | null): TipSpots => {
    const inView = tips.map((tip) => seen(tip, spare));
    if (below >= 0 && inView[0] && inView[1]) {
      const above = 1 - below;
      // Qui se place en premier, de quel côté, puis de quel côté va l'autre.
      const layouts = [[below, true, false], [below, false, false], [above, true, true], [above, false, false], [below, true, true]] as const;
      for (const [layout, [near, down, other]] of layouts.entries()) {
        const far = 1 - near, { u, shown } = tips[far], y = other ? shown.y : -height;
        // La première laisse à l'autre un passage droit vers son point.
        const lane = { x: u - POINTER, y, width: 2 * POINTER, height: other ? 2 * height : shown.y + shown.height - y };
        const first = nearest(near, down, [], [shown, lane], spare, before?.spots[near]);
        const second = first && nearest(far, other, [first], [tips[near].shown], spare, before?.spots[far]);
        if (first && second) return settle(layout, near ? [second, first] : [first, second]);
      }
    }
    const spots: (TipSpot | null)[] = tips.map(() => null);
    // Le point visible passe d'abord.
    for (const i of tips.map((_, i) => i).sort((i, j) => Number(inView[j]) - Number(inView[i]))) {
      if (!inView[i]) continue;
      const others = spots.filter((s) => s !== null), shown = beside(i), was = before?.spots[i];
      // La place habituelle de l'autre lui est gardée : il pourrait n'en avoir aucune.
      const polite = [...others, ...tips.flatMap((t, j) => j === i || spots[j] || !inView[j] ? [] : [tipAt(t, false, lift, width)])];
      spots[i] = nearest(i, false, polite, shown, spare, was) ?? nearest(i, true, polite, shown, spare, was) ?? nearest(i, false, others, shown, spare, was) ?? nearest(i, true, others, shown, spare, was);
    }
    return settle(below < 0 ? -1 : 5, spots);
  };

  const fresh = solve(0, last);
  if (!last || last.spots.length !== tips.length) return fresh;
  const same = fresh.layout === last.layout && fresh.spots.every((spot, i) => {
    const was = last.spots[i];
    return fresh.forced[i] === last.forced[i] && (!spot || !was || spot.down === was.down && strayed(spot, was) <= JUMP);
  });
  if (same) return fresh;
  // Les places d'avant, au même écart de leurs points.
  const kept = last.spots.map((was, i) => was && !last.forced[i] ? tipAt(tips[i], was.down, lift, width, was.dx, was.away) : null);
  if (kept.some((spot, i) => spot && !(seen(tips[i], 0) && fits(spot, kept.filter((s) => s !== null && s !== spot) as TipSpot[], beside(i), 0)))) return fresh;
  const held = settle(last.layout, kept), better = solve(JUMP, null);
  return better.cost < held.cost - JUMP ? better : held;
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
