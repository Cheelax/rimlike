import { useMemo, useState } from "react";
import { TICK_RATE, type AidOrder } from "@rimlike/protocol";
import { findRoute, type World } from "@rimlike/world";
import type { WorldClientState } from "./net/WorldClient";

function duration(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return [s >= 3600 && Math.floor(s / 3600) + " h", s >= 60 && Math.floor(s / 60) % 60 + " min", s % 60 + " s"].filter(Boolean).join(" ");
}

export function AidPanel({ tile, net, globe, contract, status, send, close }: {
  tile: number; net: WorldClientState; globe: World; contract: string[];
  status: number[]; send: (o: AidOrder) => void; close: () => void;
}) {
  const book = net.aid!;
  const [free = 0, ticks = 0] = status;
  const missing = Math.max(0, 6 - free);
  const [selected, select] = useState<number>();
  const [amount, setAmount] = useState<Record<number, number>>({});
  const others = net.settlements.filter(s => s.owner !== net.playerKey);
  const donor = others.find(s => s.tile === selected)?.tile ?? others[0]?.tile;
  const entries = useMemo(() => book.entries.filter(e => e.camp === tile || e.donor === tile).reverse()
    .map(e => ({ ...e, route: e.state === "open" ? findRoute(globe, e.donor, e.camp) : null })), [book, globe, tile]);
  const route = useMemo(() => donor === undefined ? null : findRoute(globe, donor, tile), [globe, donor, tile]);
  const now = book.hours + (performance.now() - book.received) / book.hourMs;
  const name = (id: number) => net.settlements.find(s => s.tile === id)?.ownerName + " · case " + id;
  function forecast(hours: number, left: number) {
    const ms = hours * book.hourMs;
    return <p>Trajet {duration(ms)} + jusqu’à {duration(book.tickMs)} d’attente au relais.
      <br />Échéance dans {duration(left)} · <b>{ms > left ? "Trop tard" : ms + book.tickMs >= left ? "Délai serré" : "À temps si le camp reste ouvert"}</b></p>;
  }
  return <aside className="first-steps aid-panel" aria-label="Carnet d’entraide">
    <div className="first-steps-heading"><strong>CARNET · ENTRAIDE</strong><button onClick={close}>Fermer</button></div>
    {book.notice && <p role="status"><strong>{book.notice}</strong></p>}
    <h2>{free} légumes libres</h2>
    <p>Les lots réservés sont exclus. Le don voyage sans colon et ne peut pas être rappelé.</p>
    {!!contract.length && !entries.some(e => e.camp === tile && e.serial === Number(contract[0])) &&
      <section><strong>Basile · {missing} sur 6 manquants</strong>
        {!!missing && (donor === undefined ? <p>Aucun autre joueur installé.</p> : <>
          <select aria-label="Colonie partenaire" value={donor} onChange={e => select(Number(e.target.value))}>
            {others.map(s => <option key={s.tile} value={s.tile}>{name(s.tile)}</option>)}
          </select>
          {route ? forecast(route.hours, ticks * 1000 / TICK_RATE) : <p>Aucune route terrestre.</p>}
          <button disabled={!route || !ticks} onClick={() => send({ type: "aid_order", action: "ask", camp: tile,
            donor, serial: Number(contract[0]), count: missing })}>Demander {missing} légumes</button>
        </>)}
      </section>}
    {!entries.length && !contract.length && <p>Aucune demande. Vous pourrez solliciter un voisin depuis un contrat de Basile.</p>}
    {entries.map(e => {
      const giving = e.donor === tile;
      const left = (e.deadline - now) * book.hourMs;
      const max = Math.min(e.wanted, free);
      const n = Math.min(amount[e.camp] ?? max, max);
      const order = (action: "send" | "decline") => send({ type: "aid_order", action,
        camp: e.camp, donor: e.donor, serial: e.serial, count: n || 1 });
      const trip = net.caravans.find(c => c.id === e.caravan);
      return <section key={e.camp + "/" + e.serial}>
        <strong>{giving ? "Pour " + name(e.camp) : "Demande à " + name(e.donor)}</strong>
        <p>Basile · {e.wanted} demandés{e.sent > 0 && " · " + e.sent + " offerts par " + name(e.donor)}</p>
        {e.state === "open" && (left <= 0 ? <p>Demande expirée</p> : <>
          {e.route && forecast(e.route.hours, left)}
          {giving ? <>
            <p>Coût · {n} légumes. Guilde +1 au départ (plafond 100).</p>
            <select aria-label="Quantité à donner" value={n} onChange={event => setAmount({ ...amount, [e.camp]: Number(event.target.value) })}>
              {Array.from({ length: max }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
            <button disabled={!n} onClick={() => order("send")}>Envoyer {n}</button>{" "}
            <button onClick={() => order("decline")}>Refuser</button>
          </> : <p>En attente de réponse</p>}
        </>)}
        {e.state === "declined" && <p>Demande refusée</p>}
        {e.state === "travelling" && <><p>Caravane partie · {e.caravan}</p>
          {trip && forecast(Math.max(0, trip.arrivesAt - now), left)}</>}
        {e.state === "arrived" && <p>Arrivée · déchargement à la réouverture du camp</p>}
        {e.state === "delivered" && <p>Livraison à temps · paiement manuel</p>}
        {e.state === "late" && <p>Contrat clos · livraison tardive conservée au camp</p>}
      </section>;
    })}
    <p>À réception, les légumes vont au dépôt ou, à défaut, au centre de la carte. Le don ne paie jamais Basile automatiquement.</p>
  </aside>;
}
