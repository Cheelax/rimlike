import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import type { Renderer } from "./render/Renderer";
import type { SimBridge } from "./worker/SimBridge";
import { encodeSecureBuild } from "./sim/commands";

const refusals = [
  "", "Ce colon ne monte pas ce plan.", "Le risque ou le poste a changé.",
  "Impossible de distinguer les deux côtés.", "Un autre colon resterait enfermé.",
  "Aucun poste libre accessible dans la zone examinée.",
];

/**
 * Où va le clavier quand la raison de l'attente remplace les boutons, puis quand ils reviennent. Rien si le joueur est
 * déjà ailleurs, ni après un clic ou un doigt : Espace doit alors rester la pause.
 */
export function handFocus<T>(waiting: boolean, active: unknown, body: unknown, reason: T, button: T, keyboard: boolean): T | undefined {
  if (!waiting) return active === reason ? button : undefined;
  return keyboard && (active === button || active === body) ? reason : undefined;
}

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
  // La raison se pose sur les boutons, cachés mais en place : la carte garde sa hauteur. Entière, même si la zone coupait
  // le bouton touché. Les autres cartes ne défilent pas.
  const reason = useRef<HTMLElement>(null), waiting = wait !== undefined;
  const pressed = useRef<{ button: HTMLButtonElement; keyboard: boolean } | undefined>(undefined);
  useLayoutEffect(() => {
    const at = reason.current, press = pressed.current;
    if (!at) return;
    if (!waiting) pressed.current = undefined;
    else if (press) at.scrollIntoView({ block: "nearest" });
    // « Finir depuis » a pu disparaître entre-temps : le bouton restant prend le relais.
    const button = press?.button.isConnected ? press.button : at.nextElementSibling?.querySelector("button") ?? null;
    const next = handFocus<HTMLElement | null>(waiting, document.activeElement, document.body, at, button, press?.keyboard === true);
    next?.focus({ preventScroll: true });
    // Le retour de l'ordre a pu couvrir le bouton qui reprend le clavier.
    if (!waiting) next?.scrollIntoView({ block: "nearest" });
  }, [waiting]);
  const send = (event: MouseEvent<HTMLButtonElement>, action: string, post?: Uint32Array) => {
    pressed.current = { button: event.currentTarget, keyboard: event.detail === 0 };
    bridge?.issue(encodeSecureBuild(plan, pawn, post), plan, scene, action);
  };
  const route = offer && Array.from({ length: (offer.length - 4) / 2 },
    (_, i) => "(" + offer[4 + 2*i] + ", " + offer[5 + 2*i] + ")").join(" → ");
  return <>
    {offer?.[0] === 0
      ? <small>Marche · {route} · {offer[3]} ticks (≈ {(offer[3] / (60 * speed)).toLocaleString("fr", { maximumFractionDigits: 2 })} s à ×{speed})</small>
      : <small>{offer ? refusals[offer[0]] ?? "Lecture indisponible" : "Recherche du côté libre…"}</small>}
    <div className="site-acts" data-waiting={waiting || undefined}>
      {/* Étape de tabulation tant qu'elle remplace les boutons : à -1, dernière d'un `details`, Tab repartirait en arrière. */}
      <small ref={reason} tabIndex={waiting ? 0 : -1} role="status" className="site-wait">{wait}</small>
      {/* Entrée maintenue ne redonne pas l'ordre au retour des boutons. */}
      <div onKeyDown={(event) => { if (event.repeat && event.key === "Enter") event.preventDefault(); }}>
        {offer?.[0] === 0 && <button onClick={(event) => send(event, `Poste (${offer[1]}, ${offer[2]})`, offer)}>Finir depuis ({offer[1]}, {offer[2]})</button>}
        <button onClick={(event) => send(event, "Annulation")}>Annuler ce chantier</button>
      </div>
    </div>
  </>;
}
