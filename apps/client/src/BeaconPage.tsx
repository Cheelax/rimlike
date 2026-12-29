import { useEffect, useRef, useState } from "react";
import { JOB_LABELS } from "./render/terrain";

function riskText(bits: number) {
  return [
    bits & 1 ? "faim critique, arrêt si repas accessible" : "",
    bits & 2 ? "risque de craquer" : "",
    bits & 4 ? "fatigue" : "",
    bits & 8 ? "obstacle ou feu sur la route" : "",
    bits & 16 ? "repos peut-être insuffisant à l’arrivée" : "",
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
  /** Languette repliée par le joueur. */
  shut: boolean;
  fold(shut: boolean): void;
  /** Fenêtre très basse : replier range la page, son étiquette la rouvre. Ailleurs, elle garde une languette. */
  away?: () => void;
  route(id: number): Promise<Uint32Array>;
  draw(points: Uint32Array): void;
  order(id: number, job: number, stop: boolean, phase?: number): void;
  /** Choix déjà parti, en attente du moteur (`encounters.ts::sentLine`). */
  sent?: string;
}

export function BeaconPage(props: BeaconProps) {
  return props.data[6] ? <CrossingPage {...props} /> : <LanternPage {...props} />;
}

function LanternPage({ data, weather, names, sent, read, focus, order, close, shut, fold, away, route, draw }: BeaconProps) {
  const [phase, , , left, first, second] = data;
  const folded = shut && !away;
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
      <button onClick={away ?? (() => fold(!folded))}>{folded ? "Ouvrir" : "Replier"}</button></div>
    {!folded && <>
      <h2>{phase < 4 ? Math.ceil(left / 60) + (" s à ×1 " + (rain ? "avant le changement de temps" : "avant le gros de l’orage")) : phase === 4 ? "Un feu au col" : "La lanterne éteinte"}</h2>
      {phase < 4 && <p><b>{rain ? "Pluie · l’orage reste incertain." : "Le tonnerre gronde déjà."}</b></p>}
      <p>{text}</p>
      {choose && <p>Temps estimés. {phase === 0 ? "La marge inclut le temps à réserver à la relève." : "Le volet doit tenir jusqu’à l’arrivée."}</p>}
      {sent ? <p className="sent-choice" role="status">{sent}</p> : options}
      {choose && !sent && !options.length && <p>En attente d’un colon disponible…</p>}
      <div className="first-steps-actions">
        <button onClick={focus}>Voir la balise</button>
        {phase < 4 ? !sent && <button onClick={() => order(0, 0, true)}>{phase ? "Rappeler" : "Décliner"}</button>
          : <button onClick={close}>Fermer</button>}
      </div>
    </>}
  </aside>;
}

function CrossingPage(props: BeaconProps) {
  const { data, names, sent, order, close, shut, fold, away, focus } = props;
  const [stage, x, y, left, storm, lead, cause, guide, failure] = data.slice(6);
  const relay = stage === 11;
  const choosing = stage === 1 || relay;
  const activeStage = stage < 6 || relay;
  const reasons = ["", "crise de nerfs", "repas urgent", "alerte au camp", "incendie",
    "chemin coupé", "nouvel ordre", "repos insuffisant", "gardien hors de combat", "délai écoulé", "changement de tâche"];
  const folded = shut && !away;
  const [rows, update] = useState<number[]>([]);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    update([]);
    if (!activeStage || folded) return;
    let active = true;
    const { route, draw } = latest.current;
    void route(0).then(points => { if (active && points) draw(points); }).catch(() => {});
    const refresh = async () => {
      const row = await latest.current.read().catch(() => undefined);
      if (active && row?.[6] === stage) update(row.slice(relay ? 15 : 12));
    };
    if (choosing) void refresh();
    const timer = choosing ? setInterval(refresh, 750) : undefined;
    return () => { active = false; clearInterval(timer); draw(new Uint32Array()); };
  }, [stage, folded, relay, choosing, activeStage]);
  const options = [];
  for (let i = 0; i < rows.length; i += 8) {
    const [id, job, rest, lamp, trip, fed, risk, lampRisk] = rows.slice(i, i + 8);
    const time = (ticks: number) => ticks === 0xffffffff ? "inaccessible" : Math.ceil(ticks / 60) + " s";
    options.push(<div key={id} className="crossing-keeper">
      <b>{names[id]}</b> · {job ? JOB_LABELS[job] + " (tâche suspendue au départ)" : "disponible"}
      <br />Repos {rest} % · satiété {fed} %
      {!!risk && risk === lampRisk && <span className="beacon-risk">Guide et volet · {riskText(risk)}</span>}
      {!!risk && risk !== lampRisk && <span className="beacon-risk">Guide · {riskText(risk)}</span>}
      {!!lampRisk && risk !== lampRisk && <span className="beacon-risk">Volet · {riskText(lampRisk)}</span>}
      <div className="first-steps-actions">
        <button disabled={lamp === 0xffffffff} onClick={() => order(id, job, false, relay ? 10 : 8)}>
          {relay ? "Prendre le relais" : "Signaler"} · {lamp === 0xffffffff ? "indisponible" : time(lamp)}</button>
        {!relay && <button disabled={trip === 0xffffffff} onClick={() => order(id, job, false, 9)}>Guider · {time(trip)}</button>}
      </div>
    </div>);
  }
  const who = names[lead] ?? "Le gardien";
  const line = cause && stage === 9 ? "Le délai du relais a expiré. Lise repart."
    : cause && stage === 8 ? "Le camp renonce au relais. Lise repart."
    : ["", "", who + " monte au volet.", who + " va à la rencontre de Lise.",
    "Trois éclats. Lise avance seule vers la lampe. " + who + " reprend ses activités (−8 points de repos).",
    "Lise suit " + who + " jusqu’au col.", "Lise a reconnu le signal de " + who + " et franchi le col seule.",
    "Lise a franchi le col avec " + who + ".", "On a dit non. Lise fait demi-tour.",
    "Le miroir ne brille plus. Lise est partie sans réponse.", "Le passage s’est interrompu. Lise rebrousse chemin."][stage];
  return <aside className="first-steps beacon-page" data-open={!folded} aria-label="Le miroir de Lise">
    <div className="first-steps-heading"><strong>Le miroir de Lise{choosing && " · " + Math.ceil(left / 60) + " s à ×1"}</strong>
      <button onClick={away ?? (() => fold(!folded))}>{folded ? "Ouvrir" : "Replier"}</button></div>
    {!folded && <>
      {!!cause && <p className="beacon-risk">{guide === 0xffffffff ? "Passage interrompu" : (names[guide] ?? "Le guide") + " a dû renoncer"} · {reasons[cause]}
        {!!failure && <><br />Relais interrompu · {reasons[failure]}</>}</p>}
      {relay ? <>
        <h2>Un dernier signal</h2>
        <p>Lise attend sur le sentier. L’autre gardien doit atteindre le volet avant la fin du délai et dépenser 8 points de repos. Lise finira seule.</p>
        {sent ? <p className="sent-choice" role="status">{sent}</p> : options.length ? options : <p>L’autre gardien est indisponible pour le moment.</p>}
      </> : stage === 1 ? <>
        <h2>Un éclat à la lisière</h2>
        <p>« J’ai vu votre lampe {storm ? "dans l’orage" : "sous la pluie"}. Par où monter ? »</p>
        <p><b>Signaler</b> depuis le col coûte 8 points de repos. Lise marchera seule.
          <br /><b>Guider</b> mobilise un gardien jusqu’au retour. Une urgence peut interrompre le trajet. Temps de marche estimés à ×1.</p>
        {sent ? <p className="sent-choice" role="status">{sent}</p> : options.length ? options : <p>Aucun des deux gardiens disponible pour l’instant.</p>}
      </> : <p>{line}</p>}
      <div className="first-steps-actions">
        {activeStage && <button onClick={focus}>Voir Lise ({x}, {y})</button>}
        {activeStage && <button onClick={props.overview}>Sentier</button>}
        {choosing && !sent && <button onClick={() => order(0, 0, true, relay ? 10 : 8)}>{relay ? "Renoncer" : "Refuser"}</button>}
        {!activeStage && <button onClick={close}>Fermer</button>}
      </div>
    </>}
  </aside>;
}
