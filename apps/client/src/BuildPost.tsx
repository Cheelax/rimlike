import { useEffect, useState } from "react";
import type { Renderer } from "./render/Renderer";
import type { SimBridge } from "./worker/SimBridge";
import { encodeSecureBuild } from "./sim/commands";

const refusals = [
  "", "Ce colon ne monte pas ce plan.", "Le risque ou le poste a changé.",
  "Impossible de distinguer les deux côtés.", "Un autre colon resterait enfermé.",
  "Aucun poste libre accessible dans la zone examinée.",
];

export function BuildPost({ renderer, bridge, plan, pawn, speed, pending }: {
  pending?: boolean;
  renderer: Renderer | null;
  bridge: SimBridge | null;
  plan: number;
  pawn: number;
  speed: number;
}) {
  const scene = bridge?.scene;
  const [offer, show] = useState<Uint32Array>();
  useEffect(() => {
    if (!bridge) return;
    let stopped = false;
    let timer: number;
    async function refresh() {
      try {
        const data = await bridge!.rpc("buildPost", plan, pawn) as Uint32Array;
        if (!stopped) {
          show(data);
          renderer?.setBuildRoute(pawn, data[0] === 0 ? data.slice(4) : undefined);
        }
      } catch {
        if (!stopped) { show(new Uint32Array([6])); renderer?.setBuildRoute(pawn); }
      }
      if (!stopped) timer = window.setTimeout(refresh, 250);
    }
    void refresh();
    return () => { stopped = true; window.clearTimeout(timer); renderer?.setBuildRoute(pawn); };
  }, [renderer, bridge, plan, pawn]);

  // Relu à chaque rendu : la lecture ci-dessus en provoque un tous les quarts de seconde, même en pause.
  const sent = bridge?.siteOrder(plan), held = pending || sent !== undefined;
  const route = offer && Array.from({ length: (offer.length - 4) / 2 },
    (_, i) => "(" + offer[4 + 2*i] + ", " + offer[5 + 2*i] + ")").join(" → ");
  return <>
    {sent !== undefined && <small role="status">Déjà demandé : {sent}. Si le risque reste au prochain pas de jeu, vous pourrez redonner un ordre.</small>}
    {offer?.[0] === 0 ? <>
      <small>Marche · {route} · {offer[3]} ticks (≈ {(offer[3] / (60 * speed)).toLocaleString("fr", { maximumFractionDigits: 2 })} s à ×{speed})</small>
      <button disabled={held} onClick={() => bridge?.issue(encodeSecureBuild(plan, pawn, offer), plan, scene, `Poste (${offer[1]}, ${offer[2]})`)}>Finir depuis ({offer[1]}, {offer[2]})</button>
    </> : <small>{offer ? refusals[offer[0]] ?? "Lecture indisponible" : "Recherche du côté libre…"}</small>}
    <button disabled={held} onClick={() => bridge?.issue(encodeSecureBuild(plan, pawn), plan, scene, "Annulation")}>Annuler ce chantier</button>
  </>;
}
