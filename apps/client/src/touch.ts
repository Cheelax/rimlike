/** Gestes au doigt sur la carte et le globe : logique pure, sans DOM ni sim. */

/** Fenêtre d'une double-touche, et écart toléré entre ses deux appuis. */
const DOUBLE_TAP_MS = 500, DOUBLE_TAP_PX = 24;

export interface Tap { readonly x: number; readonly y: number; readonly at: number }

type Finger = Pick<PointerEvent, "pointerId" | "pointerType" | "isPrimary">;

/** Déplacement au-delà duquel un relâchement n'est plus un appui : un doigt tremble plus qu'une souris. */
export const tapSlop = (pointerType: string) => pointerType === "touch" ? 12 : 5;

/** Second appui d'une double-touche dont le premier a refermé le bouton : il ne vise pas la carte. */
export function throughButton(button: Tap | null, tap: Tap): boolean {
  return button !== null && tap.at - button.at < DOUBLE_TAP_MS
    && Math.hypot(tap.x - button.x, tap.y - button.y) < DOUBLE_TAP_PX;
}

/** Doigts posés : dès le deuxième, le geste zoome ou déplace la vue, il ne trace ni ne choisit rien. */
export class Fingers {
  private readonly down = new Set<number>();

  /** Faux si un autre doigt est déjà posé. Souris et stylet restent toujours seuls. */
  press(e: Finger): boolean {
    if (e.pointerType !== "touch") return true;
    // Premier doigt de l'écran : un relâchement perdu ne doit pas bloquer la suite.
    if (e.isPrimary) this.down.clear();
    this.down.add(e.pointerId);
    return this.down.size === 1;
  }

  release(e: Pick<PointerEvent, "pointerId">): void {
    this.down.delete(e.pointerId);
  }
}
