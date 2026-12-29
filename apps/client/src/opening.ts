/** Cadrage de départ : garde les colons à l'écran le temps que l'interface se pose. Sans DOM ni moteur de rendu. */
import { type Group, type Rect, sameView, START_ZOOM, type View } from "./framing";
import { tapSlop } from "./touch";

/** L'interface est en place après deux lectures du HUD, une toutes les 500 ms. */
const OPENING_MS = 1500;

/** La part de `Renderer` qui sert ici. */
interface Camera {
  view(): View;
  shows(group: Group, hud: readonly Rect[], zoomed?: boolean): boolean;
  frameGroup(groups: readonly Group[], during: readonly Rect[], after: readonly Rect[], least: number): void;
}
type Press = Pick<PointerEvent, "pointerId" | "pointerType" | "clientX" | "clientY">;
type Free = { readonly during: readonly Rect[]; readonly after: readonly Rect[] } | null;

export class Opening {
  /** Doigts et boutons posés : leur départ, et si le geste a déplacé la vue plutôt que désigné un point. */
  private readonly pressed = new Map<number, { readonly x: number; readonly y: number; slid: boolean }>();
  /** `group` : où sont les colons montrés. `seen` : l'interface déjà évitée. `back` : partie reprise ou chargée, colons dispersés. */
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

  /** Même carte rechargée : la vue reste sous un doigt posé, ou si elle montre encore le cœur de la colonie (`groups` : `colonyGroups`). */
  keeps(groups: readonly Group[], rects: (back: boolean) => Free): boolean {
    const hud = rects(true)?.after ?? [];
    return this.pressed.size > 0 || groups.some((group) => this.camera.shows(group, hud, true));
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

  /**
   * À chaque lecture du HUD. `panel` : fiche ou panneau ouvert, « reading » tant que sa hauteur est provisoire ;
   * `rects` : `guideRects` ; `groups` : `colonyGroups` à cet instant.
   */
  tick(now: number, panel: "reading" | "open" | null, rects: (back: boolean) => Free, groups: () => readonly Group[]): void {
    const aim = this.aim;
    if (!aim || this.pressed.size) return; // jamais de saut sous un doigt
    // Portrait, minicarte, boussole, flèches : la vue a changé sans glisser, elle est au joueur.
    if (!sameView(aim.view, this.camera.view())) return this.end();
    const late = now >= aim.until;
    // Une place prise sous une fiche provisoire serait à reprendre une fois la fiche complète.
    if (panel === "reading") {
      if (!late) aim.until = now + OPENING_MS;
      return;
    }
    // Fiche ouverte par l'appui : « Premiers pas » revient à sa fermeture, et peut couvrir les colons. Une dernière lecture alors.
    if (late && panel) return;
    const free = rects(aim.back), seen = JSON.stringify(free);
    if (free && seen !== aim.seen) {
      // Le premier cadrage évite aussi les messages. Ensuite ils ne déplacent plus rien : la place retenue peut en frôler un.
      const hud = aim.seen ? free.after : free.during;
      aim.seen = seen;
      if (!this.camera.shows(aim.group, hud)) {
        const all = groups();
        if (all.length) {
          aim.group = all[0];
          // Sous une fiche, tous ou personne : sa fermeture obligerait à recadrer les autres.
          this.camera.frameGroup(panel && !aim.back ? all.slice(0, 1) : all, free.during, free.after, aim.back ? 1 : panel ? START_ZOOM : 1.6);
          aim.view = this.camera.view();
        }
      }
    }
    if (late) this.end();
    else aim.until = Math.min(aim.until, now + OPENING_MS);
  }
}
