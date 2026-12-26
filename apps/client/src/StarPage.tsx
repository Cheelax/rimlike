import { useEffect, useRef, useState, type RefObject } from "react";
import type { Renderer } from "./render/Renderer";
import "./stars.css";

const labels = ["Près du camp", "Horizon dégagé"];
const seconds = (ticks: number) => (ticks / 60).toFixed(1).replace(".", ",");

export function Marker({ renderer, x, y, label, active, select, lift = 0 }: {
  renderer: RefObject<Renderer | null>; x: number; y: number; label: string;
  active: boolean; select: () => void; lift?: number;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let frame = 0;
    const project = () => {
      if (button.current && renderer.current) {
        const [u, v] = renderer.current.starPoint(x, y);
        button.current.style.transform = `translate(${u}px,${v - lift}px) translate(-50%,-100%)`;
      }
      frame = requestAnimationFrame(project);
    };
    project();
    return () => cancelAnimationFrame(frame);
  }, [x, y, renderer, lift]);
  return <button className="star-marker" ref={button} aria-pressed={active} onClick={select}>✦ {label}</button>;
}

function Sky({ renderer }: { renderer: RefObject<Renderer | null> }) {
  // La trame du Worker avance plus souvent que le texte du HUD.
  const trail = useRef<HTMLElement>(null);
  useEffect(() => {
    let frame = 0;
    const paint = () => {
      const row = renderer.current?.starObservation;
      if (trail.current && row?.[0] === 2) {
        const progress = row[5] % row[7] / row[7];
        const style = trail.current.style;
        style.left = (55 + row[6] * 13 % 25 - progress * 18) + "%";
        style.top = (31 + progress * 26) + "%";
        style.opacity = String(Math.sin(Math.PI * progress));
      }
      frame = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(frame);
  }, [renderer]);
  return <div className="meteor-sky" aria-hidden="true">
    {Array.from({ length: 74 }, (_, i) => <i key={i} style={{ left: (i * 43 % 99) + "%", top: (i * 71 % 87) + "%", opacity: .3 + (i % 5) / 8 }} />)}
    <b ref={trail} />
  </div>;
}

export function StarPage({ data, names, result, renderer, sent, order, fold, album }: {
  /** Choix déjà parti, en attente du moteur (`encounters.ts::sentLine`). */
  sent?: string;
  data: number[]; names?: string; result?: string; renderer: RefObject<Renderer | null>;
  order: (choice: number) => void; fold: () => void; album: () => void;
}) {
  const [phase, , , left, chosen, elapsed, seen, period] = data;
  const [preview, setPreview] = useState<number>();
  const sites = [data.slice(8, 13), data.slice(13, 18)];
  const pick = (index: number) => {
    const [x, y] = sites[index];
    setPreview(index);
    renderer.current?.frameOn(x + 1, y + .5, phase ? 3 : 1.65);
  };
  return <>
    {phase === 0 && sites.map(([x, y], i) => <Marker key={i} renderer={renderer} x={x} y={y}
      label={labels[i]} active={!sent && preview === i} select={() => pick(i)} />)}
    {phase === 2 && <Sky renderer={renderer} />}
    <aside className="first-steps beacon-page basket-page star-page" data-open="true" aria-label="La nuit des étoiles filantes">
      <div className="first-steps-heading"><strong>La nuit des étoiles filantes</strong>
        <button onClick={fold}>{phase < 3 ? "Replier" : "Fermer"}</button></div>
      {phase === 0 ? <>
        <p>{names} hésitent à veiller. Les étoiles vues ensemble les rapprocheront. La faim peut les obliger à écourter la sortie.</p>
        {sites.map(([x, y, walk, count, fatigue], i) =>
          <button key={i} disabled={!!sent} aria-pressed={!sent && preview === i} onClick={() => pick(i)}>
            <strong>✦ {labels[i]} · {x}, {y} ↗</strong>
            <span>Trajet du duo ≈ {seconds(walk)} s · {count} étoiles visibles</span>
            <span>Veille {seconds(period * count)} s · repos ≈ −{fatigue} pts</span>
          </button>)}
        <small>Durées à ×1. Sans réponse dans {Math.ceil(left / 60)} s, personne ne part.</small>
        {sent ? <p className="sent-choice" role="status">{sent}</p> : <>
          <button className="beacon-go" disabled={preview === undefined} onClick={() => preview !== undefined && order(preview + 1)}>
            {preview === undefined ? "Choisir un point sur la carte" : "Observer · " + labels[preview]}</button>
          <button onClick={() => order(0)}>Préserver leur repos</button>
        </>}
      </> : phase < 3 ? <>
        <p>{names} · {phase === 1 ? "En chemin" : "Les yeux au ciel"}</p>
        <button onClick={() => pick(chosen)}>Suivre le duo · {labels[chosen]} ↗</button>
        <progress value={elapsed} max={period * sites[chosen][3]} />
        <strong>{seen} / {sites[chosen][3]} étoiles vues ensemble</strong>
        {sent ? <p className="sent-choice" role="status">{sent}</p> : <button onClick={() => order(3)}>Écourter la sortie</button>}
        <p>Un ordre de déplacement, une urgence ou les nuages interrompent la sortie.</p>
      </> : <>
        <p>{result}</p>
        {phase === 3 && <p>Un souvenir commun est inscrit dans leurs deux fiches.</p>}
        {phase === 3 && <button className="beacon-go" onClick={album}>Illustrer dans l’album</button>}
      </>}
    </aside>
  </>;
}
