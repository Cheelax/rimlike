import { useState } from "react";

export function StoryPage({ data, returning, choose, focus, tool, contract, back, other, aid, requested }: {
  data: string[];
  returning?: boolean;
  aid?: () => void;
  requested?: boolean;
  tool: (name: "mine" | "stockpile" | "select") => void;
  contract: boolean;
  back: () => void;
  other?: string;
  choose: (serial: number, choice: number) => void;
  focus: (x: number, y: number) => void;
}) {
  const [folded, fold] = useState(false);
  const [serial, title, line, left, right, ticks, selected, x, y] = data;
  const person = data[13];
  const deadline = data[14];
  const alternative = data[15];
  const seconds = Math.ceil(Number(ticks) / 60);
  return <aside className="first-steps traveler" data-shade={title === "Une place à l’ombre" || undefined} data-open={!folded} aria-label={contract ? "Contrats" : "Récit"}>
    <div className="first-steps-heading">
      <strong>{contract ? "Contrats" : "Carnet"} · {title}</strong>
      {contract || returning ? <button onClick={back}>Fermer</button> :
        <button onClick={() => fold(!folded)}>{folded ? "Ouvrir" : "Replier"}</button>}
    </div>
    {(contract || returning) && other && <button className="route" onClick={back}>Récit en cours · {other}</button>}
    {!folded && <>
      {title === "Une place à l’ombre" && !selected && <p>« Le sable me brûle les pieds. On souffle un peu ? »</p>}
      <p className="leaf">{line}</p>
      {contract && aid && <button className="route" onClick={aid}>{requested ? "Suivre l’entraide" : "Demander des légumes · Entraide"}</button>}
      {selected ? <p><b>{selected}</b><br />{deadline ?? `Dépôt dans ${seconds} s à ×1.`}</p> : <>
        <span>{deadline ?? (person
          ? `Encore ${seconds} s à ×1. Sans réponse, la vie reprend son cours.`
          : `Dépôt 20 s après le choix à ×1. Sans réponse dans ${seconds} s, vous gardez vos réserves.`)}</span>
        {[left, right].map((label, index) => returning && index === 0 ? null :
          <button key={index} className="route" disabled={!!data[11 + index]} onClick={() => choose(Number(serial), returning ? 4 : index)}>
            <b>{label}</b><br />{data[9 + index]}
            {data[11 + index] && <><br />{data[11 + index]}</>}
          </button>)}
        {data[16] && <div className="stone-supply">
          <b>Préparer le dallage</b> · {data[16]}
          {data[17] && <button className="route" onClick={() => {
            focus(Number(data[17]), Number(data[18]));
            const name = data[19];
            tool(name === "mine" || name === "stockpile" ? name : "select");
          }}>
            {data[19] === "mine" ? "Viser avec Miner" : data[19] === "stockpile" ? "Viser avec Stockage" : "Voir"}
            {" "}({data[17]}, {data[18]}){data[19] && " · confirmer sur la carte"}
          </button>}
        </div>}
        {title === "Les pieds au sec" && <button className="route" onClick={() => choose(Number(serial), 3)}>
          Reporter le dallage · 5 min à ×1<br />Sans réservation · reprise manuelle
        </button>}
        {alternative && <button className="route" onClick={() => choose(Number(serial), returning ? 5 : 2)}>{alternative}</button>}
        <button className="route" onClick={contract || returning ? back : () => fold(true)}>{returning || title === "Les pieds au sec" ? "Replier · le délai continue" : deadline ? "Décider plus tard" : "Laisser passer · replier"}</button>
      </>}
      <button className="route" onClick={() => focus(Number(x), Number(y))}>{person ?? "Voir le lieu du dépôt"}</button>
    </>}
  </aside>;
}
