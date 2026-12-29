const reasons = [
  "Le duo peut partir.",
  "Un convive manque.",
  "Un convive doit d’abord manger.",
  "Un convive doit se reposer.",
  "Un convive est malade.",
  "Priorité aux urgences de la colonie (feu, attaque ou blessure).",
  "Un convive est rassasié.",
  "Un convive termine une tâche ou un transport.",
  "Un autre colon a faim.",
  "Il manque des légumes libres pour préserver la réserve.",
  "Les légumes libres sont répartis en trop petites piles.",
  "Aucun trajet trouvé vers une pile et le lieu du repas.",
];

export function HarvestPage({ openAlbum, data, speed, names, memory, sent, focus, answer, fold }: {
  /** Choix déjà parti, en attente du moteur (`encounters.ts::sentLine`). */
  sent?: string;
  openAlbum: () => void;
  data: number[];
  speed: number;
  names: Record<number, string>;
  memory?: string;
  focus: (x: number, y: number) => void;
  answer: (share: boolean) => void;
  fold: () => void;
}) {
  const [phase, a, b, x, y, free, cost, left, ready, ticks, second, reserve, hungry, reason] = data;
  const seconds = Math.ceil(ticks / (60 * speed));
  const remaining = seconds >= 60 ? Math.floor(seconds / 60) + " min " + seconds % 60 + " s" : seconds + " s";
  return <aside className="first-steps beacon-page basket-page" aria-label="Premier panier" data-open="true">
    <div className="first-steps-heading">
      <strong>{phase === 7 ? "Panier reporté" : second ? "Le retour du panier" : "Carnet · Premier panier"}</strong>
      <button onClick={fold}>{phase === 0 || phase === 8 ? "Replier" : "Fermer"}</button>
    </div>
    {phase === 0 || phase === 8 ? <>
      <p>{phase === 8 ? "Accord donné pour " + names[a] + " et " + names[b] + "." : second ? "La faim avait empêché le premier partage. Nouvelle récolte, dernière occasion !" : names[a] + " vient de rentrer la première récolte."}
        {" "}{phase !== 8 && (second ? names[a] + " invite " + names[b] + " à goûter deux légumes." : "Inviter " + names[b] + " à en goûter une part ?")}</p>
      <div className="basket-count">
        <b>{free} {free === 1 ? "légume disponible" : "légumes disponibles"} au sol</b>
        <span>Coût du partage · {cost} légumes</span>
        <strong>{free >= cost && left >= reserve ? left + " après partage" : "Réserve insuffisante"} · minimum à garder {reserve}</strong>
      </div>
      <p>{reasons[reason]} {phase === 8 ? "Départ automatique si possible." : "Avec votre accord, le duo partira dès que possible."} Rien de réservé avant le départ.</p>
      {sent ? <p className="sent-choice" role="status">{sent}</p> : <>
        {phase === 0 && <button className="beacon-go" onClick={() => answer(true)}>{ready ? "Partager le repas" : "Partager dès que possible"}</button>}
        <button onClick={() => answer(false)}>{phase === 8 ? "Annuler le partage" : "Garder les provisions"}</button>
      </>}
      <p>Temps pour finir le repas · {remaining} à ×{speed}. {hungry ? "Si la faim persiste, une prochaine récolte pourra relancer l’invitation." : "Sans départ, les provisions restent libres."}</p>
    </> : <p>{phase === 7 ? "La faim a empêché le partage jusqu’au bout. Une prochaine récolte pourra donner lieu à une dernière invitation si personne n’a faim et qu’il reste un légume ou un repas libre par colon après partage."
      : phase === 9 ? "Accord annulé. Les provisions restent à la colonie."
      : phase === 5 ? "Invitation expirée. Aucun légume prélevé."
      : phase === 1 ? names[a] + " va chercher les légumes."
      : phase === 2 ? names[a] + " et " + names[b] + " se retrouvent pour manger."
      : phase === 3 ? memory
      : phase === 4 ? "Les provisions restent à la colonie."
      : "Le repas a été interrompu. Personne n’a mangé sa part."}</p>}
    {(phase === 1 || phase === 2) && <small>{cost} légumes réservés · encore {remaining} à ×{speed} pour finir.</small>}
    {(phase <= 3 || phase === 8) && <button onClick={() => focus(x, y)}>Voir le lieu · {x}, {y}</button>}
    {phase === 3 && <button onClick={openAlbum}>Illustrer ce souvenir</button>}
  </aside>;
}
