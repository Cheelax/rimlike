import { useCallback, useSyncExternalStore } from "react";
import { overlaps, type ClearBand, type Rect } from "../framing";

/** Mêmes seuils que les feuilles de style du HUD : téléphone debout ou tablette étroite, puis téléphone couché. */
export const COMPACT = "(max-width: 760px), (max-height: 500px)";
const SIDEWAYS = "(max-height: 500px) and (min-width: 561px)";
const query = () => window.matchMedia(COMPACT);

function useMedia(text: string): boolean {
  const subscribe = useCallback((change: () => void) => {
    const media = window.matchMedia(text);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [text]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(text).matches);
}

/** Vrai quand la place manque pour plus d'un feuillet ouvert. */
export const useCompact = () => useMedia(COMPACT);

/** Vrai quand le pointeur principal est un doigt : ni clic droit, ni clavier. */
export const useTouch = () => useMedia("(pointer: coarse)");

/** Carte libre entre les feuillets et les étiquettes, ou null si rien ne gêne la vue. */
export function clearBand(): ClearBand | null {
  if (!query().matches) return null;
  const bottom = document.querySelector(".colony-status")?.getBoundingClientRect().top ?? window.innerHeight;
  if (window.matchMedia(SIDEWAYS).matches) {
    // Téléphone couché : le feuillet ouvert occupe la droite, la carte reste à gauche.
    const open = [...document.querySelectorAll('.traveler[data-open="true"], .beacon-page[data-open="true"]')];
    if (!open.length) return null;
    const top = document.querySelector(".resource-strip")?.getBoundingClientRect().bottom ?? 0;
    return bottom > top ? [top, bottom, Math.min(...open.map((s) => s.getBoundingClientRect().left))] : null;
  }
  const sheets = [...document.querySelectorAll(".traveler, .beacon-page")];
  if (!sheets.length) return null;
  const top = Math.max(...sheets.map((s) => s.getBoundingClientRect().bottom));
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
  // Grand écran ou panneau ouvert : les messages gardent leur place, hors du panneau sur petit écran.
  // Téléphone couché, la hauteur manque : un message n'y monte pas non plus sur les colons, les ressources ou l'en-tête.
  const above = window.matchMedia(SIDEWAYS).matches ? rects(".colony-header, .resource-strip, .colonist-bar") : [];
  const covers = compact && !document.querySelector(".has-panel") ? [...sheets, ...above] : [];
  for (const toast of all(".toast")) {
    const box = toast.getBoundingClientRect();
    toast.style.visibility = covers.some((s) => overlaps(s, box)) ? "hidden" : "";
  }
  return [...sheets, ...rects(".toast, .command-dock"),
    ...compact ? rects(".minimap, .colony-status, .colonist-bar, .resource-strip, .colony-header") : []];
}
