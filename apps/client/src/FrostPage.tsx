import { useEffect, useRef, useState } from "react";
import { JOB_LABELS } from "./render/terrain";

interface Props {
  data: number[];
  names: Record<number, string>;
  read(): Promise<number[]>;
  focus(x: number, y: number): void;
  order(action: number, pawn: number, job: number): void;
  close(): void;
}

export function FrostPage({ data, names, read, focus, order, close }: Props) {
  const [choice, pawn, x, y, left, dawn, low, plants, herd, cut, lost, inside, work, busy, done] = data;
  const [plans, setPlans] = useState<number[][]>([]);
  const [selected, select] = useState("");
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    if (choice) return;
    let active = true;
    const update = async () => {
      const row = await latest.current();
      if (!active || !row) return;
      const next = [];
      for (let i = 16; i < row.length; i += 6) next.push(row.slice(i, i + 6));
      setPlans(next);
    };
    void update();
    const timer = setInterval(update, 500);
    return () => { active = false; clearInterval(timer); };
  }, [choice]);
  const name = names[pawn] ?? "Le colon";
  const seconds = (ticks: number) => Math.ceil(ticks / 60) + " s";
  return <aside className="first-steps beacon-page frost-page" aria-label="La première gelée">
    <div className="first-steps-heading"><strong>La première gelée</strong>
      <button onClick={close}>{done ? "Fermer" : "Replier"}</button></div>
    <h2>{done ? "Au petit matin" : choice ? seconds(dawn) + " à ×1 avant l’aube" : seconds(left) + " à ×1 avant minuit"}</h2>
    {!done && <p>Vers 3 h, <b>{((low | 0) / 10).toLocaleString("fr")} °C</b> si le temps tient. Sous −5 °C, les plants peuvent mourir. Le gel coupe le pâturage, même sous toit.</p>}
    <div className="frost-counts">
      <b>{plants} plants menacés</b><span>{lost} gelés · {cut} légumes coupés</span>
      <b>{herd} bêtes exposées</b><span>{inside} sous toit{done ? " à 6 h" : ""}</span>
    </div>
    {!choice ? <>
      <p>Une seule mission. Couper tôt rapporte moins. La garde dure jusqu’à l’aube, sauf urgence.</p>
      {[1, 2].map(action => {
        const options = plans.filter(p => p[0] === action && p[3] < left);
        if (!options.length) return (action === 1 ? plants : herd) ?
          <p key={action}>{action === 1 ? "Aucune coupe accessible à temps." : "Aucune garde possible pour le moment."}</p> : null;
        return <section key={action}>
          <strong>{action === 1 ? "Sauver la récolte" : "Rentrer le troupeau"}</strong>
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
    </> : choice <= 2 ? <>
      <p>{name} {choice === 1 ? "a pris la faucille" : "a pris la garde"} · {seconds(work)} de travail à ×1.</p>
      {busy ? <button onClick={() => focus(x, y)}>Voir {choice === 1 ? "le champ" : "l’abri"}</button> :
        <p>{done ? "Le carnet garde la trace de cette nuit." : "Mission terminée ou interrompue. Bilan à 6 h."}</p>}
    </> : <p>La soirée est restée libre.</p>}
  </aside>;
}
