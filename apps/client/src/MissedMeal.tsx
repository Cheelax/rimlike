import { SPECIES_LABELS } from "./render/terrain";

interface Props {
  data: number[];
  close(): void;
  focus(x: number, y: number): void;
  tool(name: "stockpile" | "harvest" | "growing"): void;
  store(x: number, y: number): void;
  /** Rangement déjà demandé, en attente du moteur (`encounters.ts::sentLine`). */
  sent?: string;
}

export function MissedMeal({ data, close, focus, tool, store, sent }: Props) {
  const [id, species, x, y, frozen, held, loose, result, delay, reserved, ground, stock, sx, sy, holder] = data;
  const source = ["", "au pâturage", "grâce à la ration portée", "dans le stock"][result];
  const animal = SPECIES_LABELS[species] + " n° " + id;
  return <aside className="first-steps beacon-page meal-page" data-open="true" data-fed={!!source}>
    <div className="first-steps-heading"><strong>Le troupeau</strong>
      <button onClick={close}>{result ? "Fermer" : "Replier"}</button></div>
    <h2>{source ? "Repas pris" : result ? "Bête perdue" : "Repas manqué sous le toit"}</h2>
    {result === 4 ? <p>Le {animal} a disparu avant de manger.</p> : <>
      <button onClick={() => focus(x,y)}>Voir le {animal} · {x}, {y}</button>
      {source ? <p className="meal-now">Il a mangé {source}, {delay} ticks après sa première tentative manquée.</p> : <>
        <p>{frozen ? "Le gel empêchait de paître." : "Ni herbe ni buisson à portée."} Aucune ration utilisable dans la pièce.</p>
        <p>Aucun fourrage libre en stock à la tentative.<br/>
          {held || loose ? <>Réservé · {held} Hors stock libre · {loose}</> : "Ni baies ni légumes au sol."}</p>
        <div className="meal-now">
          {stock ? <>{stock} en stock libre. Le troupeau y puise à distance au prochain essai.</>
            : sx !== undefined && holder === undefined ? <>
              <b>Maintenant · {ground} hors stock</b><br/>
              Une case de stockage permanente rend la pile disponible à distance. Jusqu’à 5 unités par bête.
              <button onClick={() => focus(sx,sy)}>Voir la pile · {sx}, {sy}</button>
              {sent ? <p className="sent-choice" role="status">{sent}</p>
                : <button className="beacon-go" onClick={() => store(sx,sy)}>Stocker sur place · {sx}, {sy}</button>}
            </> : <>
              {ground ? "Fourrage hors stock sur une case à ne pas convertir. Prévoir son transport." :
                reserved ? reserved + " réservés. Attendre la libération ou récolter ailleurs." : "Plus de fourrage au sol. Chercher des buissons mûrs puis ranger les baies."}
              {holder !== undefined && <button onClick={() => focus(sx,sy)}>Voir la pile réservée · {sx}, {sy}</button>}
              {ground ? <button className="beacon-go" onClick={() => tool("stockpile")}>Tracer une réserve à côté</button> : <>
                <button onClick={() => tool("harvest")}>Récolter des baies</button>
                <button onClick={() => tool("growing")}>Préparer une culture pour le dégel</button>
              </>}
            </>}
        </div>
      </>}
    </>}
  </aside>;
}
