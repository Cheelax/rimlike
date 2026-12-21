import { useEffect, useState } from "react";
import { downloadLeaf } from "./travelerCard";
import type { ColonistBadge } from "./ColonistBar";
import { TRAIT_LABELS } from "./render/terrain";

interface Props {
  data: Uint32Array;
  witnesses: string[];
  biome: string;
  colonists: ColonistBadge[];
  hidden: boolean;
  resume(): void;
  paused: boolean;
  focus(x: number, y: number): void;
  order(action: number, pawn: number): void;
}

// Le carnet ne prend ni le pseudo du joueur, ni le nom de la salle, ni l'URL.
export function leaf(stage: number, biome: string, [scout, healer, partner]: string[]): string {
  const opening = `Le foulard rouge · ${biome}\n${scout} a repéré un foulard au bout d’une branche. Milo s’était tordu la cheville.`;
  const hands = partner ? `${healer} et ${partner} ont` : `${healer} a`;
  switch (stage) {
    case 4: return `${opening}\nNous lui avons fait une place au camp. ${hands} veillé sur lui. À son départ, son arc était posé sur la couverture.`;
    case 5: return `${opening}\n${hands} serré le bandage sur place. Milo a repris le sentier, le sac plus léger de trois repas laissés pour nous.`;
    case 6: return `${opening}\nMilo a repris la route à petits pas. La branche qui portait le foulard lui servait de canne.`;
    default: return "";
  }
}

export function TravelerPage({ data, witnesses, biome, colonists, paused, hidden, resume, focus, order }: Props) {
  const [stage, x, y, ticks, work, total, helping, cx, cy] = data;
  const [folded, fold] = useState(false);
  const [selected, select] = useState<number>();
  const [copy, setCopy] = useState("");
  const [queued, queue] = useState("");
  useEffect(() => { if (!paused) queue(""); }, [paused]);
  const page = leaf(stage, biome, witnesses);
  const choices = [];
  for (let i = 10; i < data.length; i += 4) {
    const pawn = colonists.find((p) => p.id === data[i]);
    if (pawn) choices.push({ pawn, bonus: data[i + 1], camp: data[i + 2], trail: data[i + 3] });
  }
  const who = choices.find((c) => c.pawn.id === selected) ?? choices[0];
  const send = (action: number) => {
    if (!who) return;
    focus(x, y);
    order(action, who.pawn.id);
    if (paused) queue(`Ordre donné à ${who.pawn.name}`);
  };
  if (hidden) return null;
  return <aside className="first-steps traveler" data-open={!folded} aria-label="Le foulard rouge">
    <div className="first-steps-heading">
      <strong>{page ? "Carnet" : "Rencontre"} · Le foulard rouge</strong>
      <button onClick={() => fold(!folded)}>{folded ? "Ouvrir" : "Replier"}</button>
    </div>
    {!folded && <>
      {page ? <>
        <h2>{biome}</h2>
        <p className="leaf">{page.slice(page.indexOf("\n") + 1)}</p>
        <div className="first-steps-actions">
          {stage !== 6 && <button onClick={() => focus(x, y)}>Voir le lieu du don</button>}
          <button onClick={() => downloadLeaf(page)}>Télécharger la carte</button>
          <button onClick={async () => {
            try {
              await navigator.clipboard.writeText(page);
              setCopy("Page copiée");
            } catch { setCopy("Sélectionnez le texte pour le copier"); }
          }}>Copier la page</button>
        </div>
        <small role="status">{copy}</small>
      </> : <>
        <h2>{stage === 0 ? `${witnesses[0]} a repéré un foulard` : `${witnesses[1]} au secours de Milo`}</h2>
        {stage === 0 ? <>
          <p>« Ma cheville a lâché. Vous pourriez me ramener au camp ? Sinon, un bandage et je repars. »</p>
          <p>Sans réponse, Milo repartira dans {Math.ceil(ticks / 60)} s à ×1.</p>
        </> : <>
          <p>{stage === 1 ? "En route vers le sentier" : stage === 2 ? "Retour et repos au camp" : "Pansement sur le sentier"} · {Math.floor(100 * work / total)} %</p>
          <progress aria-label="Soins de Milo" value={work} max={total} />
          {witnesses[2] && <p>{witnesses[2]} aide {witnesses[1]} à terminer les soins.</p>}
        </>}
        <div className="first-steps-actions">
          <button onClick={() => focus(x, y)}>Voir Milo</button>
          <button onClick={() => focus(cx, cy)}>Voir le camp</button>
        </div>
        {paused && queued ? <p>{queued}</p> : who ? <>
          <label>{stage === 0 ? "Envoyer" : "En renfort"} <select value={who.pawn.id} onChange={(ev) => select(Number(ev.target.value))}>
            {choices.map(({ pawn, bonus }) => <option key={pawn.id} value={pawn.id}>
              {pawn.name}{bonus ? ` · ${TRAIT_LABELS[bonus - 1]} (soins +50 %)` : ""}
            </option>)}
          </select></label>
          {stage === 0 ? <>
            <button className="route" onClick={() => send(0)}><b>Héberger et soigner</b> · {who.camp} s + aller-retour<br/>Milo offre son arc au camp.</button>
            <button className="route" onClick={() => send(1)}><b>Soigner sur place</b> · {who.trail} s + trajet<br/>Il laisse trois repas sur le sentier.</button>
            <p>Durées à ×1. Le colon quitte sa tâche. Aucun stock requis.</p>
          </> : <button className="route" onClick={() => send(2)}>Prêter main-forte pour finir plus vite</button>}
        </> : <p>{helping ? (witnesses[2] ? null : "Un renfort a été envoyé.") : "Aucun autre colon disponible."}</p>}
        {paused && <button className="route" onClick={resume}><b>En pause · Reprendre</b></button>}
      </>}
    </>}
  </aside>;
}
