export function HarvestPage({ data, names, memory, focus, answer, fold }: {
  data: number[];
  names: Record<number, string>;
  memory?: string;
  focus: (x: number, y: number) => void;
  answer: (share: boolean) => void;
  fold: () => void;
}) {
  const [phase, a, b, x, y, free, cost, left, ready, ticks, second, reserve, hungry] = data;
  const seconds = Math.ceil(ticks / 60);
  const remaining = seconds >= 60 ? Math.ceil(seconds / 60) + " min" : seconds + " s";
  return <aside className="first-steps beacon-page basket-page" aria-label="Premier panier" data-open="true">
    <div className="first-steps-heading">
      <strong>{phase === 7 ? "Panier reporté" : second ? "Le retour du panier" : "Carnet · Premier panier"}</strong>
      <button onClick={fold}>{phase === 0 ? "Replier" : "Fermer"}</button>
    </div>
    {!phase ? <>
      <p>{second ? "La faim avait empêché le premier partage. Nouvelle récolte, dernière occasion !" : names[a] + " vient de rentrer la première récolte."}
        {" "}{second ? names[a] + " invite " + names[b] + " à goûter deux légumes." : "Inviter " + names[b] + " à en goûter une part ?"}</p>
      <div className="basket-count">
        <b>{free} {free === 1 ? "légume disponible" : "légumes disponibles"} au sol</b>
        <span>Coût du partage · {cost} légumes</span>
        <strong>{free >= cost && left >= reserve ? left + " après partage" : "Réserve insuffisante"} · minimum à garder {reserve}</strong>
      </div>
      <button className="beacon-go" disabled={!ready && !second} onClick={() => answer(true)}>{second ? "Partager dès que possible" : "Partager le repas"}</button>
      {!!second && <small>Si le surplus revient à temps, le repas commencera automatiquement. Aucune réservation avant le départ.</small>}
      {!ready && !second && <small>{hungry ? "Si la faim persiste jusqu’à la fin du délai, le partage pourra être reporté à une autre récolte." : "Il faut un surplus, deux colons disponibles et des chemins ouverts vers le lieu et une pile libre de " + cost + " légumes."}</small>}
      <button onClick={() => answer(false)}>Garder les provisions</button>
      <p>Sans réponse dans {remaining} à ×1, les provisions restent libres.</p>
    </> : <p>{phase === 7 ? "La faim a empêché le partage jusqu’au bout. Une prochaine récolte pourra donner lieu à une dernière invitation si personne n’a faim et qu’il reste un légume ou un repas libre par colon après partage."
      : phase === 8 ? `Accord donné. On attend deux convives disponibles et un surplus pendant encore ${remaining} à ×1. Aucune provision réservée.`
      : phase === 1 ? names[a] + " va chercher les légumes."
      : phase === 2 ? names[a] + " et " + names[b] + " se retrouvent pour manger."
      : phase === 3 ? memory
      : phase === 4 ? "Les provisions restent à la colonie."
      : "Le repas a été interrompu. Personne n’a mangé sa part."}</p>}
    {phase <= 3 && <button onClick={() => focus(x, y)}>Voir le lieu · {x}, {y}</button>}
  </aside>;
}
