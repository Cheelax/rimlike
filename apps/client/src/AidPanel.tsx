import { JOB_LABELS } from "./render/terrain";
import { useMemo, useState } from "react";
import { TICK_RATE, type AidOrder } from "@rimlike/protocol";
import { findRoute, mountainPass, type Passage, type World } from "@rimlike/world";
import type { LockstepState } from "./net/LockstepClient";
import type { WorldClientState } from "./net/WorldClient";

function duration(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return [s >= 3600 && Math.floor(s / 3600) + " h", s >= 60 && Math.floor(s / 60) % 60 + " min", s % 60 + " s"].filter(Boolean).join(" ");
}

export function AidPanel({ tile, net, session, globe, contract, status, send, close, compare }: {
  session: LockstepState | null;
  compare: (pass: Passage) => void;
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
  const pending = session?.lastReconnectUnconfirmed ?? 0;
  const found = session?.missingReceipts?.filter(id => entries.some(e =>
    (e.camp === tile ? e.campOrders : e.donorOrders)?.includes(id))).length ?? 0;
  const route = useMemo(() => donor === undefined ? null : findRoute(globe, donor, tile), [globe, donor, tile]);
  const now = book.hours + (performance.now() - book.received) / book.hourMs;
  const name = (id: number) => net.settlements.find(s => s.tile === id)?.ownerName + " · case " + id;
  function forecast(hours: number, left: number) {
    const ms = hours * book.hourMs;
    return <p>Trajet {duration(ms)} + jusqu’à {duration(book.tickMs)} d’attente au relais.
      <br />Échéance dans {duration(left)} · <b>{ms > left ? "Trop tard" : ms + book.tickMs >= left ? "Délai serré" : "À temps si le camp reste ouvert"}</b></p>;
  }
  function routes(hours: number, left: number, pass?: Passage | null) {
    const safe = Math.max(0, hours * book.hourMs);
    if (pass && Math.min(left, pass.forkHours * book.hourMs) <= 5000) pass = null;
    const fast = pass && safe - (pass.safeHours - pass.guidedHours) * book.hourMs;
    function row(title: string, ms: number) {
      return <div><span>{title}</span><b>{duration(ms)}</b>
        <span>{ms >= left ? "Trop tard" : ms + book.tickMs >= left ? "Serré" : "À temps"}</span></div>;
    }
    return <div className="aid-routes">
      <strong>Basile · échéance dans {duration(left)}</strong>
      {row("Détour sûr", safe)}
      {pass && fast != null ? <>
        {row("Col nº " + pass.pass, fast)}
        <button onClick={() => compare(pass)}>Comparer sur le globe</button>
      </> : <small>Aucun col plus rapide accessible à temps.</small>}
      <small>Relais +{duration(book.tickMs)} max · hors validation et fermeture du camp.</small>
    </div>;
  }
  return <aside className="first-steps aid-panel" aria-label="Carnet d’entraide">
    <div className="first-steps-heading"><strong>CARNET · ENTRAIDE</strong><button onClick={close}>Fermer</button></div>
    {net.reconnecting || book.persistence === "uncertain" ? <p role="alert">
      Décision incertaine · reprise en attente. Ne répétez pas vos ordres.
    </p> : <>
    {book.persistence === "disk" ? <small>Carnet sauvegardé sur le serveur</small>
      : <small>{book.persistence === "memory" ? "En mémoire seulement · perdu au redémarrage" : "Sauvegarde non vérifiée"}</small>}
    {pending > 0 && <p role="status">Après la coupure · {found} sur {pending} {pending === 1 ? "ordre retrouvé" : "ordres retrouvés"} dans le journal.
      {found < pending && " Résultat incertain pour le reste."} Aucun renvoi automatique.</p>}
    {book.notice && <p role="status"><strong>{book.notice}</strong></p>}
    <h2>{free} légumes libres</h2>
    <p>Hors réservations · la caisse part sans colon, sans rappel possible.</p>
    {!!contract.length && !entries.some(e => e.camp === tile && e.serial === Number(contract[0])) &&
      <section><strong>Basile · {missing} sur 6 manquants</strong>
        {!!missing && (donor === undefined ? <p>Aucun autre joueur installé.</p> : <>
          <select aria-label="Colonie partenaire" value={donor} onChange={e => select(Number(e.target.value))}>
            {others.map(s => <option key={s.tile} value={s.tile}>{name(s.tile)}</option>)}
          </select>
          {route ? routes(route.hours, ticks * 1000 / TICK_RATE, mountainPass(globe, route, now)) : <p>Aucune route terrestre.</p>}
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
      const order = (action: AidOrder["action"], pawn?: number, job?: number) => send({ type: "aid_order", action,
        ...(pawn === undefined ? {} : { pawn, job }),
        camp: e.camp, donor: e.donor, serial: e.serial, count: n || 1 });
      const trip = net.caravans.find(c => c.id === e.caravan);
      const pass = e.route ? mountainPass(globe, e.route, now) : e.passage;
      const option = pass && (!e.route || Math.min(left, pass.forkHours * book.hourMs) > 5000) ? pass : null;
      const choosing = !!option && e.path === "offered" && now < (e.decideBy ?? 0);
      const roster = e.scouts?.map(([id, label, job, ready]) => {
        if (!giving) {
          ready = false;
          for (let i = 2; i < status.length; i += 3) {
            if (status[i] === id) { job = status[i + 1]!; ready = !!status[i + 2]; break; }
          }
        }
        return <div key={id} className="aid-scout">
          <span>{label} nº {id} · {JOB_LABELS[job]}</span>
          {!giving && choosing
            ? <button disabled={!ready} onClick={() => order("scout", id, job)}>{ready ? "Mobiliser" : "Indisponible"}</button>
            : <b>{ready ? "Disponible" : "Indisponible"}</b>}
        </div>;
      });
      return <section key={e.camp + "/" + e.serial}>
        <strong>{giving ? "Pour " + name(e.camp) : "Demande à " + name(e.donor)}</strong>
        <p>Basile · {e.wanted} demandés{e.sent > 0 && " · " + e.sent + " offerts par " + name(e.donor)}</p>
        {(choosing || (e.state === "open" && left > 0 && e.route)) && <>
          {routes(choosing ? e.safeArrival! - now : e.route!.hours, left, option)}
          {option && <>
          <p>Case {e.camp} · l’éclaireur quitte son travail 5 s. Son retour doit être confirmé avant la bifurcation nº {option.fork}.</p>
          {giving && <small>Activité et disponibilité à la demande. Le destinataire vérifie et choisit sur place.</small>}
          {roster?.length ? roster : <p>Aucun éclaireur connu.</p>}
          </>}
        </>}
        {choosing && <>
          <p>Passage proposé · réponse sous {duration((e.decideBy! - now) * book.hourMs)}. Sans accord, le convoi garde le détour.</p>
          {!giving && <button onClick={() => order("safe")}>Refuser le passage</button>}
        </>}
        {e.pendingStock && <p role="status">{e.pendingStock === "debit" ? "Envoi" : "Déchargement"} en vérification · mouvement non confirmé.</p>}
        {e.interruptedStock && <p role="status">{e.interruptedStock === "debit"
          ? "Envoi interrompu · aucun débit enregistré." : "Déchargement interrompu · caisse en attente."}</p>}
        {e.sent > 0 && <p>{e.sent} légumes débités · {e.state === "delivered" || e.state === "late"
          ? e.sent + " reçus au camp" : "caisse en transit"}</p>}
        {e.recovery && <p role="status">Reprise après coupure{e.savedTick !== undefined && " · état au tick " + e.savedTick}.
          Le passage reste fermé. Aucune seconde sortie.</p>}
        {e.path && !choosing && <p><strong>{({
          safe: "Détour sûr · aucun colon mobilisé", refused: "Passage refusé · détour sûr",
          offered: "Sans réponse · détour sûr", expired: "Délai dépassé · détour sûr",
          scouting: "Reconnaissance en cours", interrupted: "Sortie interrompue ou impossible · détour sûr",
          fast: "Passage guidé · retour confirmé",
        })[e.path]}</strong>
          {e.scout && <><br />{e.scout[1]} nº {e.scout[0]} · activité au choix · {JOB_LABELS[e.scout[2]]}</>}
          {e.passage && <><br /><button onClick={() => compare(e.passage!)}>Revoir les tracés</button></>}
          {!!e.gain && <><br />Temps gagné · {duration(e.gain * book.hourMs)}</>}
        </p>}
        {e.state === "open" && !e.pendingStock && (left <= 0 ? <p>Demande expirée</p> : <>
          {giving ? <>
            <p>Coût · {n} légumes. Guilde +1 au départ (plafond 100).</p>
            <select aria-label="Quantité à donner" value={n} onChange={event => setAmount({ ...amount, [e.camp]: Number(event.target.value) })}>
              {Array.from({ length: max }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
            <button disabled={!n} onClick={() => order("send")}>Envoyer {n} · détour sûr</button>{" "}
            {option && <button disabled={!n || !roster?.length} onClick={() => order("propose")}>Envoyer {n} et proposer le passage</button>}{" "}
            <button onClick={() => order("decline")}>Refuser</button>
          </> : <p>En attente de réponse</p>}
        </>)}
        {e.state === "declined" && <p>Demande refusée</p>}
        {e.state === "travelling" && <><p>Caravane partie · {e.caravan}</p>
          {trip && !choosing && forecast(Math.max(0, trip.arrivesAt - now), left)}</>}
        {e.state === "arrived" && <p>Arrivée · déchargement à la réouverture du camp</p>}
        {e.state === "delivered" && <p>Livraison à temps</p>}
        {e.payment === "paid" && <p><strong>Basile payé · 6 légumes remis</strong></p>}
        {e.payment === "closed" && <p>Contrat clos sans paiement</p>}
        {e.state === "delivered" && e.payment !== "paid" && e.payment !== "closed" &&
          <p>{e.payment === "due" ? "Paiement manuel en attente" : "Paiement incertain · vérifiez le contrat avant tout ordre."}</p>}
        {e.state === "late" && <p>Contrat clos · livraison tardive conservée au camp</p>}
      </section>;
    })}
    <small>Livraison au dépôt ou au centre du camp.</small>
    </>}
  </aside>;
}
