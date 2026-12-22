export function HarvestPage({ data, names, memory, focus, answer, fold }: {
  data: number[];
  names: Record<number, string>;
  memory?: string;
  focus: (x: number, y: number) => void;
  answer: (share: boolean) => void;
  fold: () => void;
}) {
  const [phase, a, b, x, y, free, cost, left, ready, ticks] = data;
  const seconds = Math.ceil(ticks / 60);
  const remaining = seconds >= 60 ? Math.ceil(seconds / 60) + " min" : seconds + " s";
  return <aside className="first-steps beacon-page basket-page" aria-label="Premier panier" data-open="true">
    <div className="first-steps-heading">
      <strong>Carnet · Premier panier</strong>
      <button onClick={fold}>{phase === 0 ? "Replier" : "Fermer"}</button>
    </div>
    {!phase ? <>
      <p>{names[a]} vient de rentrer la première récolte. Inviter {names[b]} à en goûter une part ?</p>
      <div className="basket-count">
        <b>{free} légumes disponibles</b>
        <span>Coût du partage · {cost} légumes</span>
        <strong>{free >= cost ? left + " après partage" : "Réserve insuffisante"}</strong>
      </div>
      <button className="beacon-go" disabled={!ready} onClick={() => answer(true)}>Partager le repas</button>
      {!ready && <small>Il faut deux colons disponibles et des chemins ouverts vers le lieu et une pile libre de {cost} légumes.</small>}
      <button onClick={() => answer(false)}>Garder les provisions</button>
      <p>Sans réponse dans {remaining} à ×1, les provisions restent libres.</p>
    </> : <p>{phase === 1 ? names[a] + " va chercher les légumes."
      : phase === 2 ? names[a] + " et " + names[b] + " se retrouvent pour manger."
      : phase === 3 ? memory
      : phase === 4 ? "Les provisions restent à la colonie."
      : "Le repas a été interrompu. Personne n’a mangé sa part."}</p>}
    {phase <= 3 && <button onClick={() => focus(x, y)}>Voir le lieu · {x}, {y}</button>}
  </aside>;
}
