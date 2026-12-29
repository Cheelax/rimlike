import { useEffect, useRef, useState, type RefObject } from "react";
import type { Renderer } from "./render/Renderer";
import { Markers } from "./StarPage";

const seconds = (ticks: number) => (ticks / 60).toFixed(1).replace(".", ",");
const points = (value: number) => (value / 10000).toFixed(1).replace(".", ",");

export function StonePage({ data, notes, renderer, sent, order, fold, album }: {
  /** Choix déjà parti, en attente du moteur (`encounters.ts::sentLine`). */
  sent?: string;
  data: number[]; notes: Record<string, string[]>; renderer: RefObject<Renderer | null>;
  order: (choice: number) => void; fold: () => void; album: () => void;
}) {
  const [leg, , x, y, hx, hy, left, out, search, back, elapsed, found, food, rest, hunger, fatigue, reason, odds, windowTicks] = data.slice(18);
  const [preview, setPreview] = useState(false);
  const waiting = leg === 10;
  const causes = ["disponible", "sommeil en cours", "repas nécessaire · 24 % de satiété requis", "activité en cours", "santé, repos ou sécurité insuffisants", "trajet impossible ou trop long"];
  const cause = causes[reason];
  const [detour, blocked, , ox, oy, go, home, fed, rested, mealCost, restCost] = data.slice(37);
  const relief = waiting && blocked === 0;
  const [checked, check] = useState(false);
  useEffect(() => { if (!relief) check(false); }, [relief]);
  const other = notes.stoneOther?.[0];
  const route = () => relief ? [ox, oy, ...data.slice(48)] : [hx, hy, ...data.slice(37)];
  const name = notes.seeker?.[0];
  const line = useRef<SVGPolylineElement>(null);
  const focus = () => {
    if (relief) check(true); else setPreview(true);
    renderer.current?.frameAidRoute(Uint32Array.from(route()));
  };
  useEffect(() => {
    if (leg >= 4 && !relief) return;
    let frame = 0;
    const project = () => {
      if (line.current && renderer.current) {
        const points = route();
        const path = [];
        for (let i = 0; i < points.length; i += 2)
          path.push(renderer.current.starPoint(points[i] - .5, points[i + 1]).join(","));
        line.current.setAttribute("points", path.join(" "));
      }
      frame = requestAnimationFrame(project);
    };
    project();
    return () => cancelAnimationFrame(frame);
  }, [renderer, data, hx, hy, leg]);
  return <>
    {(leg < 4 || relief) && <>
      <svg aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
        <polyline ref={line} fill="none" stroke="#ffe59e" strokeWidth="5" strokeDasharray="3 9" strokeLinecap="round" style={{ filter: "drop-shadow(0 1px 2px #312415)" }} />
      </svg>
      {leg !== 2 && <Markers renderer={renderer} marks={[{ x: (leg === 3 ? hx : x) - .5, y: leg === 3 ? hy : y,
        label: leg === 3 ? "Retour" : "Terre remuée", active: relief ? checked : preview, select: focus }]} />}
    </>}
    <aside className="first-steps beacon-page basket-page star-page" data-open="true" aria-label="La pierre du matin">
      <div className="first-steps-heading"><strong>La pierre du matin</strong>
        <button onClick={fold}>{leg < 4 || waiting ? "Replier" : "Fermer"}</button></div>
      {waiting ? <>
        <p><strong>Piste conservée</strong> · {name} · {cause}</p>
        <p>Satiété {points(food)} % · repos {points(rest)} %</p>
        <p>Départ de {name} après réveil, repas et travail si le trajet reste possible. Aucun repas réservé.</p>
        {!!detour && <p>Trajet indisponible depuis la position actuelle. Limites de 32 cases par sens et 18 s de marche à ×1.</p>}
        {relief ? <>
          <button aria-pressed={checked} onClick={focus}>
            <strong>Voir le trajet de {other} · {ox}, {oy} → {x}, {y} ↗</strong>
            <span>Aller {seconds(go)} s · fouille {seconds(search)} s · retour {seconds(home)} s à ×1</span>
            <span>Satiété {points(fed)} % (−{points(mealCost)} pts) · repos {points(rested)} % (−{points(restCost)} pts)</span>
          </button>
          <small>Même piste · {odds} % de chance. Le relais remplace le départ de {name}.</small>
          {!sent && <button className="beacon-go" onClick={() => order(3)}>Passer la piste à {other} maintenant</button>}
        </> : <p>Relais indisponible · {other} · {causes[blocked]}</p>}
        <small>La piste disparaît dans {Math.ceil(left / 60)} s à ×1.</small>
        {sent ? <p className="sent-choice" role="status">{sent}</p> : <button className="beacon-go" onClick={() => order(2)}>Annuler le départ</button>}
      </> : leg === 0 ? <>
        <p>{name} croit avoir vu tomber une pierre. {data[4] ? "Depuis l’horizon, la trajectoire était nette." : "Près du camp, la lueur brouillait la piste."}</p>
        <button aria-pressed={preview} onClick={focus}>
          <strong>Voir la piste · {x}, {y} ↗</strong>
          {data.length === 37 ? <span>Trajet momentanément indisponible</span> : <>
          <span>Aller {seconds(out)} s · fouille {seconds(search)} s · retour {seconds(back)} s</span>
          <span>≈ {seconds(out + search + back)} s sans travailler à ×1</span>
          <span>Satiété {points(food)} % (−{points(hunger)} pts)</span>
          <span>Repos {points(rest)} % (−{points(fatigue)} pts)</span></>}
        </button>
        <p>{odds} % de chances de trouver un minerai. Il faudra rentrer puis le ranger.</p>
        <p>{name} · {cause}. Départ dès que possible, sans réveil ni repas réservé, dans les {Math.ceil(windowTicks / 60)} s à ×1.</p>
        <small>Sans réponse dans {Math.ceil(left / 60)} s à ×1, personne ne part.</small>
        {sent ? <p className="sent-choice" role="status">{sent}</p> : <>
          <button className="beacon-go" disabled={!preview} onClick={() => order(1)}>Conserver la piste et envoyer {name}</button>
          <button onClick={() => order(0)}>Préserver le repos et le travail</button>
        </>}
      </> : leg < 4 ? <>
        <p>{name} · {leg === 1 ? "Vers la terre remuée" : leg === 2 ? "Fouille sur place" : found ? "Un fragment brillant ! Retour avec le minerai." : "Rien sous la terre. Retour les mains vides."}</p>
        <progress value={elapsed} max={search} />
        <button onClick={focus}>Recentrer la carte ↗</button>
        <p>Une urgence ou un autre ordre peut interrompre le trajet. Seul un retour complet rapporte le minerai.</p>
        {sent ? <p className="sent-choice" role="status">{sent}</p> : <button onClick={() => order(2)}>Abandonner la sortie</button>}
      </> : <>
        <p>{notes.stone?.[0]}</p>
        {leg === 9 && <p>La cible doit rester dégagée. Le trajet est limité à 32 cases par sens et 18 s de marche à ×1.</p>}
        {leg === 4 && <p>Un minerai déposé en {hx}, {hy}. Les colons peuvent le ranger.</p>}
        <button className="beacon-go" onClick={album}>Illustrer dans l’album</button>
      </>}
    </aside>
  </>;
}
