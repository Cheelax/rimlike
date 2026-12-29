import { useEffect, useRef, useState } from "react";
import { ITEM_NAMES, JOB_LABELS } from "./render/terrain";

interface Props {
  data: number[];
  names: Record<number, string>;
  read(): Promise<number[]>;
  focus(x: number, y: number): void;
  order(action: number, pawn: number, job: number): void;
  supply(id: number, job: number, item: number, count: number): void;
  close(): void;
  /** Choix déjà parti, en attente du moteur (`encounters.ts::sentLine`). */
  sent?: string;
}

export function FrostPage({ data, names, read, focus, order, supply, close, sent }: Props) {
  const [choice, pawn, x, y, left, dawn, low, plants, herd, cut, lost, inside, work, busy, done] = data;
  const [hungry, losses, stores, eaten, pasture, transport, carrier, units, phase, stock, loose] = data.slice(16);
  const [trips, setTrips] = useState<number[][]>([]);
  const [plans, setPlans] = useState<number[][]>([]);
  const [selected, select] = useState("");
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    if (choice && !(choice === 2 && busy && !phase)) return;
    let active = true;
    const update = async () => {
      const row = await latest.current();
      if (!active || !row || row[0] !== choice) return;
      if (choice === 2) {
        const offers = [];
        for (let i = 27; i < row.length;) {
          const end = i + 10 + row[i + 9] * 2;
          offers.push(row.slice(i, end));
          i = end;
        }
        setTrips(offers);
        return;
      }
      const next = [];
      for (let i = 16; i < row.length; i += 6) next.push(row.slice(i, i + 6));
      setPlans(next);
    };
    void update();
    const timer = setInterval(update, 500);
    return () => { active = false; clearInterval(timer); };
  }, [choice, busy, phase]);
  const name = names[pawn] ?? "Le colon";
  const seconds = (ticks: number) => Math.ceil(ticks / 60) + " s";
  return <aside className="first-steps beacon-page frost-page" data-open="true" aria-label="La première gelée">
    <div className="first-steps-heading"><strong>La première gelée</strong>
      <button onClick={close}>{done ? "Fermer" : "Replier"}</button></div>
    <h2>{done ? "Au petit matin" : choice ? seconds(dawn) + " à ×1 avant l’aube" : seconds(left) + " à ×1 avant minuit"}</h2>
    {!done && <p>Vers 3 h, <b>{((low | 0) / 10).toLocaleString("fr")} °C</b> si le temps tient. {!choice && "Sous −5 °C, les plants peuvent mourir."} Le gel coupe le pâturage, même sous toit.</p>}
    <div className="frost-counts">
      <b>{plants} plants menacés</b><span>{lost} gelés · {cut} légumes coupés</span>
      <b>Troupeau · {herd}</b><span>{inside} sous toit{done ? " à 6 h" : ""}</span>
    </div>
    {herd > 0 && hungry !== 0xffffffff && <>
      <p>Bêtes ayant faim · {hungry} sur {herd} · Pertes · {losses}</p>
      {!done && <p>Bêtes susceptibles de manger avant 6 h · {data[27]}</p>}
      {(!!done || !!stores || !!eaten || !!pasture) && <p>Unités mangées · {stores} du stock + {eaten} de la ration<br/>Repas au pâturage · {pasture}</p>}
      {!done && <p>Baies et légumes libres · {stock} en réserve, {loose} au sol. Les bêtes puisent seules dans le stock, même à distance.</p>}
    </>}
    {!choice ? <>
      <p>Couper tôt rapporte moins. La garde dure jusqu’à l’aube, sauf urgence. Un second colon peut ensuite apporter une ration.</p>
      {sent ? <p className="sent-choice" role="status">{sent}</p> : <>
      {[1, 2].map(action => {
        const options = plans.filter(p => p[0] === action && p[3] < left);
        if (!options.length) return (action === 1 ? plants : herd) ?
          <p key={action}>{action === 1 ? "Aucune coupe accessible à temps." : "Aucune garde possible pour le moment."}</p> : null;
        return <section key={action}>
          <strong>{action === 1 ? "Sauver la récolte" : "Garder le troupeau à l’abri"}</strong>
          {options.map(([, id, job, ticks, tx, ty]) => {
            const key = [action, id, job].join("-");
            return <div key={id}>
              <button aria-pressed={key === selected} onClick={() => { select(key); focus(tx, ty); }}>
                <b>{names[id]}</b> · {job ? "interrompt « " + JOB_LABELS[job] + " »" : "disponible"} · {seconds(ticks)} {action === 1 ? "au 1er plant" : "à l’abri"}
              </button>
              {key === selected && <button className="beacon-go" onClick={() => order(action, id, job)}>Envoyer {names[id]}</button>}
            </div>;
          })}
        </section>;
      })}
      {!plans.length && <p>Aucun trajet disponible pour le moment.</p>}
      <button onClick={() => order(3, 0, 0)}>Laisser la soirée libre</button>
      </>}
    </> : choice <= 2 ? <>
      <p>{name} {choice === 1 ? "a pris la faucille" : "a pris la garde"} · {seconds(work)} de travail à ×1.</p>
      {choice === 2 && phase > 0 && <p>{names[carrier] ?? "Renfort"} · {seconds(transport)} · {units} unités · {["", "en route vers la pile", "en chemin vers l’abri", "déposées, en attente du repas", "mangées à l’abri", "transport interrompu", "dépôt indisponible", "non mangées, libérées"][phase]}</p>}
      {choice === 2 && !!busy && !phase && <section>
        <strong>Apporter une ration</strong>
        <p>Une bête dans cette pièce pourra la manger si elle a faim et ne peut pas paître.</p>
        {sent && <p className="sent-choice" role="status">{sent}</p>}
        {!sent && !trips.length && <p>Aucun porteur avec un trajet possible avant l’aube.</p>}
        {!sent && trips.map(trip => {
          const [id, job, item, count, kind, sx, sy, ticks, stored, length] = trip;
          const key = ["ration", id, job, item, count].join("-");
          return <div key={id}>
            <button aria-pressed={selected === key} onClick={() => { select(key); focus(sx, sy); }}>
              <b>{names[id]}</b> · {job ? "interrompt « " + JOB_LABELS[job] + " »" : "disponible"} · {seconds(ticks)}
              <br/>{count} {ITEM_NAMES[kind]} · {stored ? "réserves −" + count : "au sol, réserves intactes"}
            </button>
            {selected === key && <>
              <Path points={trip.slice(10)} sx={sx} sy={sy}/>
              <div>{length - 1} pas · pile ({sx}, {sy}) → abri ({x}, {y})</div>
              <button className="beacon-go" onClick={() => supply(id, job, item, count)}>Faire apporter par {names[id]}</button>
            </>}
          </div>;
        })}
      </section>}
      {busy ? <button onClick={() => focus(x, y)}>Voir {choice === 1 ? "le champ" : "l’abri"}</button> :
        <p>{done ? "Le carnet garde la trace de cette nuit." : "Mission terminée ou interrompue. Bilan à 6 h."}</p>}
    </> : <p>La soirée est restée libre.</p>}
  </aside>;
}

function Path({ points, sx, sy }: { points: number[]; sx: number; sy: number }) {
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  const left = Math.min(...xs), top = Math.min(...ys);
  const w = Math.max(...xs) - left, h = Math.max(...ys) - top;
  const scale = Math.min(196 / Math.max(1, w), 62 / Math.max(1, h));
  const path = xs.map((x, i) => [108 + (x - left - w / 2) * scale, 41 + (ys[i] - top - h / 2) * scale]);
  const pickup = xs.findIndex((x, i) => x === sx && ys[i] === sy);
  return <svg height="84" viewBox="0 0 216 82" width="100%" aria-label="Départ en vert, pile en brun, abri en noir">
    <polyline points={path.join(" ")} fill="none" stroke="#22645b" strokeWidth="3"/>
    <polyline points={path.slice(pickup).join(" ")} fill="none" stroke="#f8eaca" strokeWidth="3" strokeDasharray="4 4"/>
    {[0, pickup, path.length - 1].map((at, i) =>
      <circle key={i} cx={path[at][0]} cy={path[at][1]} r="5" stroke="white" fill={["#22645b", "#9d481c", "#212725"][i]}/>)}
  </svg>;
}
