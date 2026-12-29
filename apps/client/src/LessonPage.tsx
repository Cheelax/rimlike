import { JOB_LABELS } from "./render/terrain";

const kinds = ["Mur", "Porte", "Sol", "Lit", "Feu de camp", "Atelier", "Tombe", "Table de recherche", "Piège", "Forge"];
const titles = ["Premier chantier à deux", "En chemin", "La démonstration", "À ton tour", "Carnet · Premier chantier", "En solo", "Occasion passée", "Leçon interrompue"];

export function LessonPage({ openAlbum, data, names, levels, memory, result, sent, assign, focus, select, answer, fold }: {
  /** Choix déjà parti, en attente du moteur (`encounters.ts::sentLine`). */
  sent?: string;
  openAlbum: () => void;
  data: number[];
  names: Record<number, string>;
  levels: Map<number, number[]>;
  memory?: string;
  result?: string;
  assign: (site?: number) => void;
  focus: (x: number, y: number) => void;
  select: (id: number) => void;
  answer: (teach: boolean) => void;
  fold: () => void;
}) {
  const [phase, a, b, x, y, kind, master, novice, job, shown, cost, xp, progress, total] = data;
  const [, status, site, sx, sy, type, delivered, needed, work, required, material] = data.slice(14);
  const activity = ["temps libre", "déplacement", "coupe de bois", "extraction", "récolte", "transport", "", "", "livraison de matériaux", "construction", "semis"][job]
    || (job === 24 ? "recherche" : JOB_LABELS[job]);
  const current = levels.get(b)?.[0] ?? novice;
  return <aside className="first-steps beacon-page basket-page lesson-page" aria-label="Premier chantier à deux" data-open="true">
    <div className="first-steps-heading">
      <strong>{result ? "Le premier ouvrage" : titles[phase]}</strong>
      <button onClick={fold}>{phase < 4 ? "Replier" : "Fermer"}</button>
    </div>
    <button onClick={() => focus(x, y)}>{kinds[kind]} · {x}, {y} ↗</button>
    {phase === 4 ? <>
      <p>{memory}</p>
      {site !== undefined && <button onClick={() => focus(sx, sy)}>
        {status === 9 ? "Ancien emplacement" : kinds[type]} · {sx}, {sy} ↗
      </button>}
      {result ? <p>{result}</p> : <>
        {site !== undefined && <div className="basket-count">
          <span>{material ? "Pierre" : "Bois"} · {delivered}/{needed} livrés</span>
          {status === 3 && <progress aria-label="Premier ouvrage" value={work} max={required} />}
        </div>}
        {status === 0 ? <>
          {site !== undefined ? <>
            <p>Un seul chantier, sans changer les priorités. Une fois les matériaux livrés, {names[b]} laissera sa tâche en cours.</p>
            {!sent && <button className="beacon-go" onClick={() => assign(site)}>Confier ce chantier à {names[b]}</button>}
          </> : <p>Posez un plan pour proposer un premier ouvrage.</p>}
          {sent ? <p className="sent-choice" role="status">{sent}</p> : <button onClick={() => assign()}>Garder les priorités habituelles</button>}
        </> : <p>{["", "Les priorités habituelles restent en vigueur.", "En attente de la livraison.", "Travail en autonomie.", "Plan annulé.", "Une urgence a interrompu l’ordre.", "Ordre interrompu ou chantier inaccessible.", "Travail partagé. Le premier ouvrage reste à faire."][status]}</p>}
      </>}
    </> : phase > 4 ?
      <p>{phase === 5 ? "Vous avez choisi de continuer sans leçon." : phase === 6 ? "Le chantier ou le duo n’est plus disponible." : "Le chantier ou le duo a été interrompu. Les urgences passent en premier."} Aucun souvenir de leçon.</p> :
      <>
        <p><b>{names[a]}</b> (construction {master}) à <b>{names[b]}</b> (niveau {novice}{current !== novice && " → " + current})</p>
        <p>{["« Tiens le fil ici. Je te montre comment faire ? »", "« Rejoins-moi près du chantier. »", "« Tends le fil, juste assez pour qu’il reste droit. »", "« À toi de finir. Je tiens le fil. »"][phase]}</p>
        <div className="basket-count">
          <strong>Chantier · {Math.floor(progress * 100 / total)} %</strong>
          <progress aria-label="Construction" value={progress} max={total} />
          <span>{phase === 0 ? "À laisser de côté" : "En attente"} · {activity} ({names[b]})</span>
          {phase === 0 ? <span>Trajet + {cost / 60} s de démonstration à ×1. Ensuite, {names[b]} termine à son rythme et gagne l’XP.</span> :
            <><span>Démonstration · {Math.floor(shown * 100 / cost)} %</span>
            <progress aria-label="Démonstration" value={shown} max={cost} /></>}
        </div>
        {phase === 0 && <>
          <p>Sans réponse, {names[a]} continue. À la fin des travaux, il sera trop tard.</p>
          {sent ? <p className="sent-choice" role="status">{sent}</p> : <>
            <button className="beacon-go" onClick={() => answer(true)}>Prendre le temps de transmettre</button>
            <button onClick={() => answer(false)}>Avancer seul</button>
          </>}
        </>}
      </>}
    {xp > 0 && phase !== 4 && <p>{names[b]} · +{xp} XP en construction</p>}
    {phase <= 4 && <div className="lesson-pair">
      {[a, b].filter(id => names[id]).map(id => <button key={id} onClick={() => select(id)}>Fiche · {names[id]}</button>)}
    </div>}
    {phase === 4 && <button onClick={openAlbum}>Illustrer ce souvenir</button>}
  </aside>;
}
