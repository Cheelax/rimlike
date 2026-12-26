import { sentLine } from "./encounters";

export function StoryPage({ data, folded, fold, compact, returning, sent, paused, choose, focus, tool, contract, back, close, other, aid, requested, cut }: {
  data: string[];
  folded: boolean;
  fold: (folded: boolean) => void;
  /** Petit écran : « Voir » reste dans l'en-tête et les choix passent avant le détail. */
  compact?: boolean;
  returning?: boolean;
  /** Choix déjà parti pour cette page, au format de `choose`. Lui seul reste enfoncé. */
  sent?: number;
  paused?: boolean;
  /** Connexion tombée : rien ne dit que le choix soit parti. */
  cut?: boolean;
  aid?: () => void;
  requested?: boolean;
  tool: (name: "mine" | "stockpile" | "select") => void;
  contract: boolean;
  /** Revient au récit en cours. */
  back: () => void;
  /** Referme les contrats ou le dallage reporté. */
  close: () => void;
  other?: string;
  choose: (serial: number, choice: number) => void;
  focus: (x: number, y: number) => void;
}) {
  const [serial, title, line, left, right, ticks, selected, x, y] = data;
  const person = data[13];
  const deadline = data[14];
  const alternative = data[15];
  const seconds = Math.ceil(Number(ticks) / 60);
  const gone = sent !== undefined;
  /** Tant qu'un choix est parti, aucun autre ne se laisse prendre pour lui. */
  const option = (choice: number, blocked = false) => ({
    className: "route",
    disabled: gone || blocked,
    "aria-pressed": gone ? sent === choice : undefined,
    onClick: () => choose(Number(serial), choice),
  });
  const shade = title === "Une place à l’ombre";
  // Seul le détail par colon peut attendre sous les choix, jamais un avertissement.
  const later = (text: string) => !!compact && shade && !selected && /^(Bleu|Or) · /.test(text);
  const lines = line.split("\n");
  const below = lines.filter(later).join("\n");
  const quote = shade && !selected && <p>« Le sable me brûle les pieds. On souffle un peu ? »</p>;
  const see = <button className={compact ? undefined : "route"} onClick={() => focus(Number(x), Number(y))}>{person ?? "Voir le lieu du dépôt"}</button>;
  return <aside className="first-steps traveler" data-shade={shade || undefined} data-open={!folded} aria-label={contract ? "Contrats" : "Récit"}>
    <div className="first-steps-heading">
      <strong>{contract ? "Contrats" : "Carnet"} · {title}{folded && !selected && seconds > 0 && ` · ${seconds} s à ×1`}</strong>
      {compact && !folded && see}
      {folded ? <button onClick={() => fold(false)}>Ouvrir</button> :
        contract || returning ? <button onClick={close}>Fermer</button> :
        <button onClick={() => fold(true)}>Replier</button>}
    </div>
    {!folded && (contract || returning) && other && <button className="route" onClick={back}>Récit en cours · {other}</button>}
    {!folded && <>
      {!below && quote}
      <p className="leaf">{lines.filter((text) => !later(text)).join("\n")}</p>
      {contract && aid && <button className="route" onClick={aid}>{requested ? "Suivre l’entraide" : "Demander des légumes · Entraide"}</button>}
      {selected ? <p><b>{selected}</b><br />{deadline ?? `Dépôt dans ${seconds} s à ×1.`}</p> : <>
        <span>{deadline ?? (person
          ? `Encore ${seconds} s à ×1. Sans réponse, la vie reprend son cours.`
          : `Dépôt 20 s après le choix à ×1. Sans réponse dans ${seconds} s, vous gardez vos réserves.`)}</span>
        {gone && <p className="sent-choice" role="status">{sentLine(!!paused, undefined, cut)}</p>}
        {[left, right].map((label, index) => returning && index === 0 ? null :
          <button key={index} {...option(returning ? 4 : index, !!data[11 + index])}>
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
        {title === "Les pieds au sec" && <button {...option(3)}>
          Reporter le dallage · 5 min à ×1<br />Sans réservation · reprise manuelle
        </button>}
        {alternative && <button {...option(returning ? 5 : 2)}>{alternative}</button>}
        <button className="route" onClick={contract || returning ? close : () => fold(true)}>{returning || title === "Les pieds au sec" ? "Replier · le délai continue" : deadline ? "Décider plus tard" : "Laisser passer · replier"}</button>
      </>}
      {below && <>{quote}<p className="leaf">{below}</p></>}
      {!compact && see}
    </>}
  </aside>;
}
