import { useEffect, useRef, useState } from "react";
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
  const sent = bridge?.siteOrder(plan);
  // À deux, le suivi d'une reprise réseau ne porte qu'un ordre de chantier (`LockstepClient.issueSite`), dix secondes au plus.
  const wait = sent !== undefined
    ? `Déjà demandé : ${sent}. ${pending ? "Réponse attendue, dix secondes au plus." : "Réessai possible au prochain pas si le risque reste."}`
    : pending ? "Un autre chantier attend sa réponse, dix secondes au plus. Celui-ci sera libre ensuite." : undefined;
  // La raison prend la place exacte des boutons, sous le doigt. Entière, même si la zone coupait le bouton touché, et
  // elle garde le focus du clavier. Les autres cartes ne défilent pas.
  const reason = useRef<HTMLElement>(null), pressed = useRef(false), waiting = wait !== undefined;
  useEffect(() => {
    if (!waiting || !pressed.current) return;
    pressed.current = false;
    reason.current?.scrollIntoView({ block: "nearest" });
    reason.current?.focus({ preventScroll: true });
  }, [waiting]);
  const send = (action: string, post?: Uint32Array) => {
    pressed.current = true;
    bridge?.issue(encodeSecureBuild(plan, pawn, post), plan, scene, action);
  };
  const route = offer && Array.from({ length: (offer.length - 4) / 2 },
    (_, i) => "(" + offer[4 + 2*i] + ", " + offer[5 + 2*i] + ")").join(" → ");
  return <>
    {offer?.[0] === 0 ? <>
      <small>Marche · {route} · {offer[3]} ticks (≈ {(offer[3] / (60 * speed)).toLocaleString("fr", { maximumFractionDigits: 2 })} s à ×{speed})</small>
      {!waiting && <button onClick={() => send(`Poste (${offer[1]}, ${offer[2]})`, offer)}>Finir depuis ({offer[1]}, {offer[2]})</button>}
    </> : <small>{offer ? refusals[offer[0]] ?? "Lecture indisponible" : "Recherche du côté libre…"}</small>}
    {waiting ? <small ref={reason} tabIndex={-1} role="status" className="site-wait">{wait}</small>
      : <button onClick={() => send("Annulation")}>Annuler ce chantier</button>}
  </>;
}
