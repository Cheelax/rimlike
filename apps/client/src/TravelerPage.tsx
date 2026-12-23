import { useEffect, useState } from "react";
import { downloadLeaf } from "./travelerCard";
import type { ColonistBadge } from "./ColonistBar";
import { TRAIT_LABELS } from "./render/terrain";

type Site = { x: number; y: number };
interface Props {
  data: Uint32Array;
  witnesses: string[];
  biome: string;
  colonists: ColonistBadge[];
  hidden: boolean;
  folded: boolean;
  fold(folded: boolean): void;
  resume(): void;
  paused: boolean;
  focus(x: number, y: number): void;
  routes(action: number, x: number, y: number): Promise<Uint32Array>;
  frameRoute(points: Uint32Array): void;
  draw(points: Uint32Array, split: number): void;
  pick(handler: ((site: Site | null) => void) | null): void;
  order(action: number, pawn: number, site?: Site): void;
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

export function TravelerPage(props: Props) {
  const { data, witnesses, biome, paused, hidden, folded, fold, resume, focus } = props;
  const [stage, x, y, ticks, work, total, helping, cx, cy] = data;
  const [copy, setCopy] = useState("");
  const page = leaf(stage, biome, witnesses);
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
          <p>« Ma cheville a lâché. Ramenez-moi au camp, ou pansez-moi ici et je repars. »</p>
          <p>Départ sans réponse dans {Math.ceil(ticks / 60)} s à ×1.</p>
        </> : <>
          <p>{stage === 1 ? "En route vers le sentier" : stage === 2 ? "Retour et repos au camp" : "Pansement sur le sentier"} · {Math.floor(100 * work / total)} %</p>
          <progress aria-label="Soins de Milo" value={work} max={total} />
          {witnesses[2] && <p>{witnesses[2]} aide {witnesses[1]} à terminer les soins.</p>}
        </>}
        <div className="first-steps-actions">
          <button onClick={() => focus(x, y)}>Voir Milo</button>
          <button onClick={() => focus(cx, cy)}>Voir le camp</button>
        </div>
        {helping ? (!witnesses[2] && <p>Un renfort est en route.</p>)
          : <AidPlanner key={stage === 0 ? "lead" : "help"} {...props} />}
        {paused && <button className="route" onClick={resume}><b>En pause · Reprendre</b></button>}
      </>}
    </>}
  </aside>;
}

interface Route {
  id: number;
  walk: number;
  back: number;
  care: number;
  split: number;
  points: Uint32Array;
}

export function readRoutes(raw: Uint32Array): Route[] {
  const rows: Route[] = [];
  for (let i = 0; i < raw.length;) {
    const [id, walk, back, care, split, count] = raw.subarray(i, i + 6);
    i += 6;
    const end = i + 2 * (split + count);
    rows.push({ id, walk, back, care, split, points: raw.subarray(i, end) });
    i = end;
  }
  return rows;
}

function seconds(ticks: number) {
  return (ticks / 60).toFixed(1).replace(".", ",") + " s";
}

function AidPlanner({ data, colonists, paused, order, routes, draw, pick, frameRoute }: Props) {
  const [stage, , , , , , , cx, cy] = data;
  const [trail, setTrail] = useState(false);
  const [site, setSite] = useState<Site>();
  const [picking, setPicking] = useState(false);
  const [selected, select] = useState<number>();
  const [queued, queue] = useState("");
  const [rows, setRows] = useState<Route[]>();
  const action = stage ? 2 : trail ? 1 : 0;
  const { x, y } = site ?? { x: cx, y: cy };
  const cancel = () => {
    setSite(undefined);
    select(undefined);
    setTrail(false);
    setPicking(false);
  };

  useEffect(() => {
    if (!paused) queue("");
  }, [paused]);

  useEffect(() => {
    if (!picking) return;
    pick((tile) => {
      if (tile) setSite(tile);
      setPicking(false);
    });
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPicking(false);
    };
    window.addEventListener("keydown", escape);
    return () => { pick(null); window.removeEventListener("keydown", escape); };
  }, [picking]);

  // Une seule lecture en vol. Ignorer la réponse si le lieu ou le rôle change.
  useEffect(() => {
    let active = true;
    let timer: number;
    setRows(undefined);
    async function refresh() {
      const result = await routes(action, x, y).catch(() => undefined);
      if (!active) return;
      setRows(result ? readRoutes(result) : []);
      if (!paused || !result) timer = window.setTimeout(refresh, 500);
    }
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [action, x, y, paused]);

  const choices: { pawn: ColonistBadge; bonus: number; route?: Route }[] = [];
  for (let i = 10; i < data.length; i += 4) {
    const pawn = colonists.find((p) => p.id === data[i]);
    if (pawn) choices.push({ pawn, bonus: data[i + 1], route: rows?.find((r) => r.id === pawn.id) });
  }
  const fastest = rows?.find((r) => r.care > 0 && choices.some((c) => c.pawn.id === r.id));
  const who = choices.find((c) => c.pawn.id === (selected ?? fastest?.id));
  const route = who?.route?.care ? who.route : undefined;
  useEffect(() => {
    if (route && !queued) draw(route.points, route.split);
    return () => draw(new Uint32Array(), 0);
  }, [route, queued]);

  if (queued) return <p>{queued}</p>;
  return <>
    {!stage ? <>
      <div className="aid-modes">
        <button aria-pressed={!trail} onClick={() => setTrail(false)}>Au camp · 1 arc</button>
        <button aria-pressed={trail} onClick={() => { setTrail(true); setPicking(false); }}>Sur place · 3 repas</button>
      </div>
      {!trail && <>
        <p>{site ? "Soins" : "Camp auto"} ({x}, {y}) · Lit facultatif</p>
        <button onClick={() => setPicking(!picking)}>{picking ? "Annuler le placement" : "Choisir sur la carte"}</button>
        {picking && <p role="status">Touchez ou cliquez une case libre à 10 cases maximum du centre, ou un lit accessible. « Annuler le placement » ou Échap pour revenir.</p>}
      </>}
    </> : <p><b>Envoyer un renfort</b> · Durée des soins à deux après le trajet</p>}
    <div className="aid-options">
      {choices.map(({ pawn, bonus, route: r }) =>
        <button key={pawn.id} disabled={!r?.care} aria-pressed={who?.pawn.id === pawn.id} onClick={() => select(pawn.id)}>
          <b>{pawn.name}</b> · {pawn.job}{bonus ? " · " + TRAIT_LABELS[bonus - 1] + " (+50 %)" : ""}
          <br/>{r && !r.care ? "Arriverait après les soins" : r ? <>Trajet {seconds(r.walk + r.back)} · Soins {seconds(r.care)}</> : rows ? "Trajet bloqué" : "Calcul du trajet…"}
        </button>)}
    </div>
    {!choices.length ? <p>Aucun colon disponible.</p> : selected !== undefined && !who
      ? <p>Ce colon est indisponible. Choisissez un autre nom.</p>
      : rows && !route && !rows.some((r) => !r.care) ? <p>Chemin ou lieu inaccessible. Modifiez le choix.</p> : null}
    {route && who && <>
      {action !== 2 && <b>Fin estimée dans {seconds(route.walk + route.back + route.care)}</b>}
      <p><button onClick={() => frameRoute(route.points)}>Voir le trajet</button> · ×1 · Aller en bleu {seconds(route.walk)}{action === 0 && <> · Retour en jaune {seconds(route.back)}</>}. {who.pawn.job !== "inactif" && who.pawn.name + " quitte sa tâche."}</p>
      <button className="route aid-send" disabled={picking} onClick={() => {
        order(action, who.pawn.id, action === 0 ? site : undefined);
        if (paused) queue("Ordre donné à " + who.pawn.name);
      }}>Confirmer · {who.pawn.name}{selected === undefined ? " (auto)" : ""}</button>
    </>}
    {(site || selected !== undefined || trail || picking) && <button onClick={cancel}>Annuler les choix</button>}
  </>;
}
