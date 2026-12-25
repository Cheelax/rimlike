/** Gestes au doigt sur la carte et le globe : logique pure, sans DOM ni sim. */

/** Fenêtre d'une double-touche, et écart toléré entre ses deux appuis. */
const DOUBLE_TAP_MS = 500, DOUBLE_TAP_PX = 24;
/** Un portrait peut se replier jusqu'à 500 ms après l'appui (battement du HUD) : le second appui, parti pour lui, reste le sien un peu plus longtemps. */
const PORTRAIT_MS = 1200;

export interface Tap { readonly x: number; readonly y: number; readonly at: number }

type Finger = Pick<PointerEvent, "pointerId" | "pointerType" | "isPrimary">;

/** Déplacement au-delà duquel un relâchement n'est plus un appui : un doigt tremble plus qu'une souris. */
export const tapSlop = (pointerType: string) => pointerType === "touch" ? 12 : 5;

/** Second appui d'une double-touche dont le premier a refermé le bouton : il ne vise pas la carte. */
export function throughButton(button: Tap | null, tap: Tap, within = DOUBLE_TAP_MS): boolean {
  return button !== null && tap.at - button.at < within
    && Math.hypot(tap.x - button.x, tap.y - button.y) < DOUBLE_TAP_PX;
}

/**
 * Appuis sur l'interface, jugés avant qu'elle ne les reçoive. Un clic suit toujours le sort
 * de l'appui qui le précède ; le clavier ne passe pas par ici.
 */
export class Presses {
  private last: { readonly tap: Tap; readonly still: () => boolean; readonly portrait: boolean } | null = null;
  private held = false;
  private aimed: { readonly id: number; readonly tap: Tap; readonly pawn: number } | null = null;

  /**
   * Vrai si l'appui est à retenir : second doigt d'un geste commencé sur la carte (`drawing`),
   * seconde touche là où le bouton pressé vient de céder la place à une autre commande, ou doigt
   * posé sur un personnage de la carte (`pawn`) que le navigateur a donné au bouton voisin.
   * La souris n'est jamais retenue.
   */
  press(e: Finger, tap: Tap, drawing: boolean, pawn: number | null = null): boolean {
    this.aimed = pawn !== null && e.pointerType === "touch" && e.isPrimary && !this.through(tap) && !this.portrait(tap)
      ? { id: e.pointerId, tap, pawn } : null;
    this.held = this.aimed !== null || e.pointerType === "touch" && !e.isPrimary && drawing
      || e.pointerType !== "mouse" && this.through(tap) && !this.last?.still();
    return this.held;
  }

  /** Vrai si le clic est à retenir. Sinon mémorise le bouton, `still` disant s'il est encore sous le doigt. */
  click(tap: Tap, still: () => boolean, portrait = false): boolean {
    if (!this.held) this.last = { tap, still, portrait };
    return this.held;
  }

  /** Personnage visé par l'appui retenu, si ce doigt se lève sans avoir glissé. Ne répond qu'une fois. */
  release(e: Pick<PointerEvent, "pointerId">, tap: Tap): number | null {
    const aimed = this.aimed;
    this.aimed = null;
    return aimed?.id === e.pointerId && Math.hypot(tap.x - aimed.tap.x, tap.y - aimed.tap.y) <= tapSlop("touch") ? aimed.pawn : null;
  }

  /** Seconde touche au même endroit, quoi qu'il y ait dessous. */
  through(tap: Tap): boolean {
    return throughButton(this.last?.tap ?? null, tap);
  }

  /** Appui sur la carte là où un portrait vient d'être pressé : il s'est replié, et l'appui viderait sa sélection. */
  portrait(tap: Tap): boolean {
    return this.last?.portrait === true && throughButton(this.last.tap, tap, PORTRAIT_MS);
  }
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
