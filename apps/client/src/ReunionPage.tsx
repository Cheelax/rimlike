import type { RefObject } from "react";
import type { Renderer } from "./render/Renderer";
import { Markers } from "./StarPage";

export function ReunionPage({ data, notes, renderer, sent, order, fold, album }: {
  /** Choix déjà parti, en attente du moteur (`encounters.ts::sentLine`). */
  sent?: string;
  data: number[]; notes: Record<string, string[]>; renderer: RefObject<Renderer | null>;
  order: (choice: number) => void; fold: () => void; album: () => void;
}) {
  const [phase, patientId, medicId, left, elapsed, x, y, mx, my] = data;
  const patient = notes.patient?.[0], medic = notes.medic?.[0];
  const focus = (a: number, b: number) => renderer.current?.frameOn(a + .5, b + .5, 2);
  return <>
    {phase < 2 && data.length === 9 && <Markers renderer={renderer} lift={54} marks={[
      { x: x - .5, y, pawn: patientId, label: patient, active: true, select: () => focus(x, y) },
      { x: mx - .5, y: my, pawn: medicId, label: medic, active: false, select: () => focus(mx, my) },
    ]} />}
    <aside className="first-steps beacon-page basket-page star-page" data-open="true" aria-label="Après le combat">
      <div className="first-steps-heading"><strong>Après le combat</strong>
        <button onClick={fold}>{phase < 3 ? "Replier" : "Fermer"}</button></div>
      {phase < 3 && <p>{patient} a guéri de sa plaie. C’est {medic} qui a arrêté le saignement.</p>}
      {phase < 3 && data.length === 9 && <button onClick={() => renderer.current?.frameAidRoute(new Uint32Array([x, y, mx, my]))}>Voir le duo · {medic} en {mx}, {my} ↗</button>}
      {phase === 0 ? <>
        <p>{patient} voudrait dire merci. Il faut le temps du trajet, puis quatre secondes à deux pour gagner 8 points d’opinion mutuelle. Un refus ou une urgence peut les séparer.</p>
        {sent ? <p className="sent-choice" role="status">{sent}</p> : <>
          <button className="beacon-go" onClick={() => order(1)}>Se retrouver</button>
          <button onClick={() => order(0)}>Laisser {medic} souffler</button>
        </>}
        <small>Sans réponse dans {Math.ceil(left / 60)} s à ×1, chacun poursuit sa journée.</small>
      </> : phase < 3 ? <>
        <strong>{phase === 1 ? patient + " en chemin" : "Un moment côte à côte"}</strong>
        {phase === 1 && <button onClick={() => focus(x, y)}>Centrer sur {patient} ↗</button>}
        <progress value={elapsed} max={240} />
      </> : <>
        <p>{notes.reunion?.[0]}</p>
        {phase === 3 && <button className="beacon-go" onClick={album}>Voir le souvenir dans l’album</button>}
      </>}
    </aside>
  </>;
}
