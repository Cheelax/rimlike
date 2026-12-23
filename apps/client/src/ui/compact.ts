import { useSyncExternalStore } from "react";
import { overlaps, type Rect } from "../framing";

/** Même seuil que les feuilles de style du HUD. */
const query = () => window.matchMedia("(max-width: 760px)");

function subscribe(change: () => void) {
  const media = query();
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}

/** Vrai quand un feuillet ouvert occupe la largeur de l'écran. */
export const useCompact = () => useSyncExternalStore(subscribe, () => query().matches);

/** Bande de carte entre le bas des feuillets et les étiquettes, ou null si rien ne gêne la vue. */
export function clearBand(): readonly [number, number] | null {
  if (!query().matches) return null;
  const sheets = [...document.querySelectorAll(".traveler, .beacon-page")];
  if (!sheets.length) return null;
  const top = Math.max(...sheets.map((s) => s.getBoundingClientRect().bottom));
  const bottom = document.querySelector(".colony-status")?.getBoundingClientRect().top ?? window.innerHeight;
  return bottom > top ? [top, bottom] : null;
}

/**
 * Rectangles de l'interface que les étiquettes de la carte évitent : feuillets,
 * messages et commandes, plus tout le reste du HUD sur petit écran, où un message
 * qui déborderait sous un feuillet attend, caché, que la place se libère.
 */
export function hudRects(): Rect[] {
  const compact = query().matches;
  const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
  const rects = (selector: string) => all(selector)
    .filter((e) => getComputedStyle(e).visibility !== "hidden").map((e) => e.getBoundingClientRect());
  const sheets = rects(".first-steps, .relief-panel");
  // Grand écran ou panneau ouvert : les messages gardent leur place, devant tout.
  const covers = compact && !document.querySelector(".has-panel") ? sheets : [];
  for (const toast of all(".toast")) {
    const box = toast.getBoundingClientRect();
    toast.style.visibility = covers.some((s) => overlaps(s, box)) ? "hidden" : "";
  }
  return [...sheets, ...rects(".toast, .command-dock"),
    ...compact ? rects(".minimap, .colony-status, .colonist-bar, .resource-strip, .colony-header") : []];
}
