import { useEffect, useRef, useState } from "react";
import { JOB_LABELS } from "./render/terrain";

export function BeaconPage({ data, names, read, focus, order, close, route, draw }: {
  data: number[];
  names: Record<number, string>;
  read(): Promise<number[]>;
  focus(): void;
  close(): void;
  route(id: number): Promise<Uint32Array>;
  draw(points: Uint32Array): void;
  order(id: number, job: number, stop: boolean): void;
}) {
  const [phase, , , left, first, second] = data;
  const [folded, fold] = useState(false);
  const [hover, preview] = useState<number>();
  const path = useRef({ route, draw });
  path.current = { route, draw };
  const [routes, setRoutes] = useState<number[]>([]);
  const latest = useRef(read);
  latest.current = read;
  const choose = phase === 0 || phase === 2;
  useEffect(() => {
    if (!choose || folded) return;
    let active = true;
    const update = async () => {
      const row = await latest.current().catch(() => undefined);
      if (active && row?.[0] === phase) setRoutes(row);
    };
    void update();
    const timer = setInterval(update, 750);
    return () => { active = false; clearInterval(timer); };
  }, [phase, folded, choose]);
  useEffect(() => {
    if (!choose || folded || hover === undefined) return;
    let active = true;
    const current = path.current;
    void current.route(hover).then(points => {
      if (active && points) current.draw(points);
    }).catch(() => {});
    return () => { active = false; current.draw(new Uint32Array()); };
  }, [hover, folded, choose, routes]);
  const holder = names[first] ?? "Le premier gardien";
  const carrier = names[second] ?? "La relève";
  const text = [
    "Le volet claque contre la roche. Il faut monter le tenir, puis envoyer une seconde personne avec la mèche. Qui reste au camp ?",
    holder + " monte tenir le volet. Préparez la relève.",
    holder + " retient le volet dans le vent. Qui portera la mèche ?",
    carrier + " monte avec la mèche. " + holder + " tient bon.",
    holder + " a tenu le volet. " + carrier + " a rallumé la lampe. Le col brille à nouveau. +8 d’avis mutuel.",
    "Montée interrompue. Le col reste sombre.",
    "Le vent est devenu trop fort. La lampe est restée froide.",
    "On a laissé passer le front au camp.",
  ][phase];
  const options = [];
  if (choose && routes[0] === phase) for (let i = 6; i < routes.length; i += 3) {
    const [id, job, ticks] = routes.slice(i, i + 3);
    options.push(<button key={id}
      onMouseEnter={() => preview(id)} onMouseLeave={() => preview(undefined)}
      onFocus={() => preview(id)} onBlur={() => preview(undefined)}
      disabled={ticks >= left} onClick={() => order(id, job, false)}
      style={{ display: "block", width: "100%", textAlign: "left", marginTop: 6 }}>
      <b>{names[id]}</b> · {ticks === 0xffffffff ? "passage fermé" : Math.ceil(ticks / 60) + " s de marche"}
      <br />{job === 0 ? "Disponible" : "Interrompt son activité · " + JOB_LABELS[job]}
    </button>);
  }
  return <aside className="first-steps beacon-page" data-open={!folded} aria-label="La lanterne du col">
    <div className="first-steps-heading"><strong>La lanterne du col{folded && phase < 4 ? " · " + Math.ceil(left / 60) + " s" : ""}</strong>
      <button onClick={() => fold(!folded)}>{folded ? "Ouvrir" : "Replier"}</button></div>
    {!folded && <>
      <h2>{phase < 4 ? Math.ceil(left / 60) + " s à ×1 avant le gros de l’orage" : phase === 4 ? "Un feu au col" : "La lanterne éteinte"}</h2>
      <p>{text}</p>
      {options}
      {choose && !options.length && <p>En attente d’un colon disponible…</p>}
      <div className="first-steps-actions">
        <button onClick={focus}>Voir la balise</button>
        {phase < 4 ? <button onClick={() => order(0, 0, true)}>{phase ? "Rappeler" : "Décliner"}</button>
          : <button onClick={close}>Fermer</button>}
      </div>
    </>}
  </aside>;
}
