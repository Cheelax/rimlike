import type { FrameMessage } from "./worker/protocol";

const KEY = "rimlike.storySpeed.v1";

export function loadStorySpeed(): boolean {
  try { return localStorage.getItem(KEY) === "1"; }
  catch { return false; }
}

export function saveStorySpeed(enabled: boolean): void {
  try { localStorage.setItem(KEY, enabled ? "1" : "0"); }
  catch { /* Le réglage reste valable pour cette session. */ }
}

type Pages = { reunion?: number[]; stars?: number[] } & Pick<FrameMessage, "lesson" | "harvestMeal" | "story" | "contract" | "traveler" | "beacon" | "frost">;

// Les compteurs, les motifs d'attente et la disponibilité des boutons
// évoluent sans ouvrir de nouvelle décision.
export function timedChoices({ reunion, stars, lesson, harvestMeal: basket, story, contract, traveler, beacon, frost }: Pages) {
  const choices = new Map<string, string>();
  if (reunion?.[0] === 0) choices.set("reunion", "Après le combat");
  if (stars?.[18] === 10 && stars[38] === 0) choices.set("stoneRelay", "Passer la piste");
  if (stars?.[18] === 0) choices.set("stone", "La pierre du matin");
  if (stars?.[0] === 0) choices.set("stars", "La nuit des étoiles filantes");
  if (lesson[0] === 0) choices.set("lesson", "Premier chantier à deux");
  if (basket[0] === 0 && basket[9] > 0) {
    choices.set("basket:" + basket[10], basket[10] ? "Retour du panier" : "Premier panier");
  }
  if (traveler[0] === 0 && traveler[3] > 0) choices.set("milo", "Le foulard rouge");
  if (Number(story[5]) > 0 && !story[6]) choices.set("story:" + story[0], story[1]);
  if (Number(contract[5]) > 0 && contract[3] && !contract[6]) choices.set("contract:" + contract[0], contract[1]);
  if (frost[0] === 0 && frost[4] > 0 && !frost[14]) choices.set("frost", "La première gelée");
  if (!beacon[6] && (beacon[0] === 0 || beacon[0] === 2) && beacon[3] > 0) {
    choices.set("beacon:" + beacon[0], "La lanterne du col");
  }
  if ((beacon[6] === 1 || beacon[6] === 11) && beacon[9] > 0) {
    choices.set("lise:" + beacon[6], "Le miroir de Lise");
  }
  return choices;
}
