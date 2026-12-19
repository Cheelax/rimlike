import { PAWN_FLAGS, PAWN_STRIDE, type TileRect } from "../render/Renderer";
import { HEALTH_STRIDE, SKILL_STRIDE } from "../render/terrain";
import type { FrameMessage } from "../worker/protocol";

// Les deux événements de raid arrivent ensemble. Un seul motif de cor.
export const events = {
  21: "raid", 1: "raid", 8: "down", 2: "death", 36: "fire",
  26: "trade", 7: "level", 3: "hit", 41: "safe",
} as const satisfies Record<number, string>;

export type Cue = typeof events[keyof typeof events] | "hurt" | "axe" | "pick" | "hammer";

export class Limiter {
  private next = new Map<Cue, number>();
  private workAt = 0;

  allow(cue: Cue, now: number): boolean {
    const work = cue === "axe" || cue === "pick" || cue === "hammer";
    if ((work && now < this.workAt) || now < (this.next.get(cue) ?? 0)) return false;
    if (cue === "down" || cue === "death") this.next.set("hurt", now + 1.6);
    this.next.set(cue, now + (work ? 0.85 : 1.6));
    this.workAt = now + (work ? 0.4 : 0.8);
    return true;
  }
}

export function workCue(p: Int32Array, i: number, view: TileRect): Cue | undefined {
  if (p[i + 10] !== 0 || !(p[i + 3] & PAWN_FLAGS.WORKING)) return;
  const x = Math.floor(p[i + 1] / 256);
  const y = Math.floor(p[i + 2] / 256);
  if (x < view.x0 || x > view.x1 || y < view.y0 || y > view.y1) return;
  switch (p[i + 7]) {
    case 2: return "axe";
    case 3: return "pick";
    case 9: return "hammer";
  }
}

export function workSounds(p: Int32Array, view: TileRect, play: (cue: Cue) => void) {
  for (let i = 0; i < p.length; i += PAWN_STRIDE) {
    const cue = workCue(p, i, view);
    if (cue) play(cue);
  }
}

// Le tampon des compétences ne contient que les colons. Aucun son à la
// lecture d'une sauvegarde, ni pour un animal ou un nouvel arrivant.
export function newInjury(previous: Int32Array | undefined, f: Pick<FrameMessage, "health" | "skills">): boolean {
  if (!previous) return false;
  const { health, skills } = f;
  for (let h = 0; h < health.length; h += HEALTH_STRIDE) {
    if (!health[h + 3]) continue;
    const id = health[h];
    for (let i = 0; i < skills.length; i += SKILL_STRIDE) {
      if (skills[i] !== id) continue;
      for (let j = 0; j < previous.length; j += HEALTH_STRIDE) {
        if (previous[j] === id && previous[j + 3] < health[h + 3]) return true;
      }
    }
  }
  return false;
}
