import { useState } from "react";

export function StoryPage({ data, choose, focus, contract, back, other, aid, requested }: {
  data: string[];
  aid?: () => void;
  requested?: boolean;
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
  const refusal = data[15];
  const seconds = Math.ceil(Number(ticks) / 60);
  return <aside className="first-steps traveler" data-open={!folded} aria-label={contract ? "Contrats" : "Récit"}>
    <div className="first-steps-heading">
      <strong>{contract ? "Contrats" : "Carnet"} · {title}</strong>
      {contract ? <button onClick={back}>Fermer</button> :
        <button onClick={() => fold(!folded)}>{folded ? "Ouvrir" : "Replier"}</button>}
    </div>
    {contract && other && <button className="route" onClick={back}>Récit en cours · {other}</button>}
    {!folded && <>
      <p className="leaf">{line}</p>
      {contract && aid && <button className="route" onClick={aid}>{requested ? "Suivre l’entraide" : "Demander des légumes · Entraide"}</button>}
      {selected ? <p><b>{selected}</b><br />{deadline ?? `Dépôt dans ${seconds} s à ×1.`}</p> : <>
        <span>{deadline ?? (person
          ? `Encore ${seconds} s à ×1. Sans réponse, la vie reprend son cours.`
          : `Dépôt 20 s après le choix à ×1. Sans réponse dans ${seconds} s, vous gardez vos réserves.`)}</span>
        {[left, right].map((label, index) =>
          <button key={index} className="route" disabled={!!data[11 + index]} onClick={() => choose(Number(serial), index)}>
            <b>{label}</b><br />{data[9 + index]}
            {data[11 + index] && <><br />{data[11 + index]}</>}
          </button>)}
        {refusal && <button className="route" onClick={() => choose(Number(serial), 2)}>{refusal}</button>}
        <button className="route" onClick={contract ? back : () => fold(true)}>{deadline ? "Décider plus tard" : "Laisser passer · replier"}</button>
      </>}
      <button className="route" onClick={() => focus(Number(x), Number(y))}>{person ?? "Voir le lieu du dépôt"}</button>
    </>}
  </aside>;
}
