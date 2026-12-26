/** Cadrage de départ : garde les colons à l'écran le temps que l'interface se pose. Sans DOM ni moteur de rendu. */
import { type Group, type Rect, sameView, START_ZOOM, type View } from "./framing";
import { tapSlop } from "./touch";

/** L'interface est en place après deux lectures du HUD, une toutes les 500 ms. */
const OPENING_MS = 1500;

/** La part de `Renderer` qui sert ici. */
interface Camera {
  view(): View;
  shows(group: Group, hud: readonly Rect[]): boolean;
  frameGroup(groups: readonly Group[], during: readonly Rect[], after: readonly Rect[], least: number): void;
}
type Press = Pick<PointerEvent, "pointerId" | "pointerType" | "clientX" | "clientY">;
type Free = { readonly during: readonly Rect[]; readonly after: readonly Rect[] } | null;

export class Opening {
  /** Doigts et boutons posés : leur départ, et si le geste a déplacé la vue plutôt que désigné un point. */
  private readonly pressed = new Map<number, { readonly x: number; readonly y: number; slid: boolean }>();
  /** `group` : où sont les colons montrés. `seen` : l'interface déjà évitée. `back` : partie reprise, colons dispersés. */
  private aim: { group: Group; view: View; seen: string; until: number; readonly back: boolean } | null = null;

  private readonly camera: Camera;

  constructor(camera: Camera) {
    this.camera = camera;
  }

  /** Première image, caméra déjà posée. Un geste en cours garde sa vue, un appui encore posé fait seulement attendre. */
  start(group: Group, back: boolean): void {
    if ([...this.pressed.values()].some((p) => p.slid)) return;
    this.aim = { group, view: this.camera.view(), seen: "", until: Infinity, back };
  }

  end(): void {
    this.aim = null;
  }

  press(e: Press): void {
    this.pressed.delete(e.pointerId);
    const pinch = this.pressed.size > 0;
    if (pinch) this.aim = null;
    for (const p of this.pressed.values()) p.slid = true;
    this.pressed.set(e.pointerId, { x: e.clientX, y: e.clientY, slid: pinch });
  }

  slide(e: Press): void {
    const from = this.pressed.get(e.pointerId);
    if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) <= tapSlop(e.pointerType)) return;
    from.slid = true;
    this.aim = null;
  }

  lift(e: Press): void {
    this.pressed.delete(e.pointerId);
  }

  /** À chaque lecture du HUD. `panel` : fiche ou panneau ouvert ; `rects` : `guideRects` ; `groups` : `colonyGroups` à cet instant. */
  tick(now: number, panel: boolean, rects: (back: boolean) => Free, groups: () => readonly Group[]): void {
    const aim = this.aim;
    if (!aim || this.pressed.size) return; // jamais de saut sous un doigt
    // Portrait, minicarte, boussole, flèches : la vue a changé sans glisser, elle est au joueur.
    if (!sameView(aim.view, this.camera.view())) return this.end();
    const late = now >= aim.until;
    // Fiche ouverte par l'appui : « Premiers pas » revient à sa fermeture, et peut couvrir les colons. Une dernière lecture alors.
    if (late && panel) return;
    const free = rects(aim.back), seen = JSON.stringify(free);
    if (free && seen !== aim.seen) {
      aim.seen = seen;
      // Un message de passage ne déplace plus rien une fois l'interface posée.
      if (!this.camera.shows(aim.group, late ? free.after : free.during)) {
        const all = groups();
        if (all.length) {
          aim.group = all[0];
          this.camera.frameGroup(all, free.during, free.after, aim.back ? 1 : panel ? START_ZOOM : 1.6);
          aim.view = this.camera.view();
        }
      }
    }
    if (late) this.end();
    else aim.until = Math.min(aim.until, now + OPENING_MS);
  }
}
