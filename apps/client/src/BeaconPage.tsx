import { useEffect, useRef, useState } from "react";
import { JOB_LABELS } from "./render/terrain";

function riskText(bits: number) {
  return [
    bits & 1 ? "faim critique, arrêt si repas accessible" : "",
    bits & 2 ? "risque de craquer" : "",
    bits & 4 ? "fatigue" : "",
    bits & 8 ? "feu sur la route, arrêt possible" : "",
  ].filter(Boolean).join(" · ");
}

interface BeaconProps {
  data: number[];
  weather: number;
  names: Record<number, string>;
  read(): Promise<number[]>;
  overview(): void;
  focus(): void;
  close(): void;
  route(id: number): Promise<Uint32Array>;
  draw(points: Uint32Array): void;
  order(id: number, job: number, stop: boolean, phase?: number): void;
}

export function BeaconPage(props: BeaconProps) {
  return props.data[6] ? <CrossingPage {...props} /> : <LanternPage {...props} />;
}

function LanternPage({ data, weather, names, read, focus, order, close, route, draw }: BeaconProps) {
  const [phase, , , left, first, second] = data;
  const [folded, fold] = useState(false);
  const [selected, select] = useState("");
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
    "Le volet claque. Qui le tiendra pendant qu’un autre monte la mèche ?",
    holder + " monte tenir le volet. Préparez la relève.",
    holder + " retient le volet dans le vent. Qui portera la mèche ?",
    carrier + " monte avec la mèche. " + holder + " tient bon.",
    holder + " a tenu le volet. " + carrier + " a rallumé la lampe. Le col brille à nouveau. +8 d’avis mutuel.",
    "Montée interrompue. Le col reste sombre.",
    "La fenêtre de veille est passée. La lampe est restée froide.",
    "On a laissé passer le front au camp.",
  ][phase];
  const rain = weather === 1;
  const options = [];
  if (choose && routes[0] === phase) for (let i = 6; i < routes.length; i += 6) {
    const [id, job, ticks, fed, risks, waiting] = routes.slice(i, i + 6);
    const key = [phase, id, job].join("-");
    const late = ticks >= left;
    const margin = Math.floor((left - ticks) / 60);
    const selectedNow = selected === key && !late;
    options.push(<div key={id}><button aria-pressed={selectedNow}
      onMouseEnter={() => preview(id)} onMouseLeave={() => preview(undefined)}
      onFocus={() => preview(id)} onBlur={() => preview(undefined)}
      disabled={late} onClick={() => select(key)}
      style={{ display: "block", width: "100%", textAlign: "left", marginTop: 6 }}>
      <b>{names[id]}</b> · {ticks === 0xffffffff ? "passage fermé" : Math.ceil(ticks / 60) + " s de marche"}
      <br />{job === 0 ? "Disponible" : "Interrompt son activité · " + JOB_LABELS[job]}
      <br />Satiété {fed} % · {late ? "hors délai" : "marge " + margin + " s"}
      {risks !== 0 && <strong className="beacon-risk">Trajet · {riskText(risks)}</strong>}
      {waiting !== 0 && <strong className="beacon-risk">{phase === 0 ? "Si attente prolongée" : holder + " pendant la marche"} · {riskText(waiting)}</strong>}
    </button>
    {selectedNow && <button className="beacon-go" onClick={() => { order(id, job, false); select(""); }}>
      Envoyer {names[id]} {phase === 0 ? "tenir le volet" : "avec la mèche"}
    </button>}</div>);
  }
  return <aside className="first-steps beacon-page" data-open={!folded} aria-label="La lanterne du col">
    <div className="first-steps-heading"><strong>La lanterne du col{folded && phase < 4 ? " · " + Math.ceil(left / 60) + " s" : ""}</strong>
      <button onClick={() => fold(!folded)}>{folded ? "Ouvrir" : "Replier"}</button></div>
    {!folded && <>
      <h2>{phase < 4 ? Math.ceil(left / 60) + (" s à ×1 " + (rain ? "avant le changement de temps" : "avant le gros de l’orage")) : phase === 4 ? "Un feu au col" : "La lanterne éteinte"}</h2>
      {phase < 4 && <p><b>{rain ? "Pluie · l’orage reste incertain." : "Le tonnerre gronde déjà."}</b></p>}
      <p>{text}</p>
      {choose && <p>Temps estimés. {phase === 0 ? "La marge inclut le temps à réserver à la relève." : "Le volet doit tenir jusqu’à l’arrivée."}</p>}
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

function CrossingPage(props: BeaconProps) {
  const { data, names, order, close, focus } = props;
  const [stage, x, y, left, storm, lead] = data.slice(6);
  const [folded, fold] = useState(false);
  const [rows, update] = useState<number[]>([]);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    if (stage >= 6 || folded) return;
    let active = true;
    const { route, draw } = latest.current;
    void route(0).then(points => { if (active && points) draw(points); }).catch(() => {});
    const refresh = async () => {
      const row = await latest.current.read().catch(() => undefined);
      if (active && row?.[6] === 1) update(row.slice(12));
    };
    if (stage === 1) void refresh();
    const timer = stage === 1 ? setInterval(refresh, 750) : undefined;
    return () => { active = false; clearInterval(timer); draw(new Uint32Array()); };
  }, [stage, folded]);
  const options = [];
  for (let i = 0; i < rows.length; i += 6) {
    const [id, job, rest, lamp, trip, fed] = rows.slice(i, i + 6);
    const time = (ticks: number) => ticks === 0xffffffff ? "inaccessible" : Math.ceil(ticks / 60) + " s";
    options.push(<div key={id} className="crossing-keeper">
      <b>{names[id]}</b> · {job ? "interrompt « " + JOB_LABELS[job] + " »" : "disponible"}
      <br />Repos {rest} % · satiété {fed} %
      <div className="first-steps-actions">
        <button disabled={lamp === 0xffffffff} onClick={() => order(id, job, false, 8)}>
          Signaler · {lamp === 0xffffffff ? "indisponible" : time(lamp)}</button>
        <button disabled={trip === 0xffffffff} onClick={() => order(id, job, false, 9)}>Guider · {time(trip)}</button>
      </div>
    </div>);
  }
  const who = names[lead] ?? "Le guide";
  const line = ["", "", who + " monte au volet.", who + " va à la rencontre de Lise.",
    "Trois éclats. Lise avance seule vers la lampe. Le gardien est libre (−8 points de repos).",
    "Lise suit " + who + " jusqu’au col.", "Lise a reconnu le signal et franchi le col seule.",
    "Lise a franchi le col avec " + who + ".", "On a dit non. Lise fait demi-tour.",
    "Le miroir ne brille plus. Lise est partie sans réponse.", "Le passage s’est interrompu. Lise rebrousse chemin."][stage];
  return <aside className="first-steps beacon-page" data-open={!folded} aria-label="Le miroir de Lise">
    <div className="first-steps-heading"><strong>Le miroir de Lise{stage === 1 && " · " + Math.ceil(left / 60) + " s à ×1"}</strong>
      <button onClick={() => fold(!folded)}>{folded ? "Ouvrir" : "Replier"}</button></div>
    {!folded && <>
      {stage === 1 ? <>
        <h2>Un éclat à la lisière</h2>
        <p>« J’ai vu votre lampe {storm ? "dans l’orage" : "sous la pluie"}. Par où monter ? »</p>
        <p><b>Signaler</b> depuis le col coûte 8 points de repos. Lise marchera seule.
          <br /><b>Guider</b> mobilise un gardien jusqu’au retour. Temps de marche estimés à ×1.</p>
        {options.length ? options : <p>Aucun des deux gardiens disponible pour l’instant.</p>}
      </> : <p>{line}</p>}
      <div className="first-steps-actions">
        {stage < 6 && <button onClick={focus}>Voir Lise ({x}, {y})</button>}
        {stage < 6 && <button onClick={props.overview}>Sentier</button>}
        {stage === 1 && <button onClick={() => order(0, 0, true, 8)}>Refuser</button>}
        {stage >= 6 && <button onClick={close}>Fermer</button>}
      </div>
    </>}
  </aside>;
}
