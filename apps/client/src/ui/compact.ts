import { useSyncExternalStore } from "react";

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
