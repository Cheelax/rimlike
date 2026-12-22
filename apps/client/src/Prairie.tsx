import { useEffect, useState } from "react";
import type { AidOrder, FireSide, PrairieFront } from "@rimlike/protocol";
import type { WorldClientState } from "./net/WorldClient";
import { JOB_LABELS } from "./render/terrain";

const winds = ["→ est", "↓ sud", "← ouest", "↑ nord"];
function story(s: FireSide) {
  const who = s.name ?? "La patrouille";
  const work = !s.action
    ? s.fires !== undefined
      ? "Personne n’est sorti."
      : ""
    : s.work === undefined
      ? "Sortie en cours…"
      : !s.work
        ? who + " n’a pas terminé la sortie."
        : who +
          (s.action === "break"
            ? " a dégagé " + s.work + " cases de coupe-feu."
            : s.action === "herd"
              ? " a mis à l’abri " + s.work + (s.work === 1 ? " bête." : " bêtes.")
              : " a battu les braises à la lisière.");
  const end = s.absent
    ? "Camp indisponible, épargné."
    : s.fires === undefined
      ? ""
      : s.fires
        ? s.fires + (s.fires === 1 ? " foyer a pris." : " foyers ont pris.")
        : "Aucun départ de feu.";
  const recall = s.recall && {
    withdrawn: "Garde rappelée avant la fin. Cette sortie ne réduit pas les volées.",
    returning: "Repli ordonné après impact. Les efforts déjà accomplis restent acquis.",
    blocked: "Retour impossible vers le centre. Le rappel a échoué.",
    late: "Rappel trop tardif ou mission interrompue.",
  }[s.recall];
  return [work, end, recall].filter(Boolean).join(" ") || "En attente.";
}

export function Prairie({
  front,
  tile,
  net,
  send,
  focus,
  follow,
  plan,
  watch,
  draw,
  herd,
  fires,
  names,
}: {
  front: PrairieFront;
  tile: number;
  net: WorldClientState;
  send: (o: AidOrder) => void;
  focus: (x: number, y: number) => void;
  follow: (id: number) => void;
  watch: () => Promise<Uint32Array>;
  plan: (id: number) => Promise<Uint32Array>;
  draw: (points: Uint32Array) => void;
  herd: number;
  fires: number;
  names: Readonly<Record<number, string>>;
}) {
  const [open, show] = useState(false);
  const [chosen, choose] = useState<number>();
  const book = net.aid!;
  const { up, down, wind, day } = front;
  const me = up.tile === tile ? up : down;
  const other = me === up ? down : up;
  const owner = (s: FireSide) => net.settlements.find((t) => t.tile === s.tile)?.ownerName;
  const left = Math.max(
    0,
    Math.ceil(((front.deadline - book.hours) * book.hourMs - (performance.now() - book.received)) / 1000),
  );
  const [status, setStatus] = useState(new Uint32Array());
  const [preview, previewRoute] = useState(false);
  const active = open && !me.action && left > 0;
  useEffect(() => {
    if (!active) return;
    let live = true;
    const update = async () => {
      const row = await plan(chosen ?? 0).catch(() => undefined);
      if (live && row) {
        setStatus(new Uint32Array(row));
        if (chosen === undefined) {
          for (let i = 1; i <= row[0] * 3; i += 3)
            if (row[i + 2]) {
              choose(row[i]);
              break;
            }
        }
      }
    };
    void update();
    const timer = setInterval(update, 900);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [active, chosen]);
  const route = status.subarray(1 + 3 * (status[0] ?? 0));
  useEffect(() => {
    if (!active || !preview) return;
    draw(route);
    return () => draw(new Uint32Array());
  }, [active, preview, status]);
  const [watching, track] = useState<number>();
  const [data, updateWatch] = useState(new Uint32Array());
  useEffect(() => {
    if (!open) return;
    let live = true;
    const poll = async () => {
      const row = await watch().catch(() => undefined);
      if (live && row) updateWatch(new Uint32Array(row));
    };
    void poll();
    const timer = setInterval(poll, 350);
    return () => { live = false; clearInterval(timer); };
  }, [open]);
  const guards = [];
  for (let i = 0; i < data.length;) {
    const [id, job, hp, distance, phase, blocked, length] = data.subarray(i, i + 7);
    const path = data.subarray(i + 7, i + 7 + length * 2);
    guards.push({ id, job, hp, distance, phase, blocked, path });
    i += 7 + length * 2;
  }
  const tracked = guards.find(g => g.id === watching);
  useEffect(() => {
    if (!open || !tracked) return;
    draw(tracked.path);
    return () => draw(new Uint32Array());
  }, [open, watching, data]);
  const roster = [];
  for (let i = 1; i <= status[0] * 3; i += 3)
    roster.push({ id: status[i], job: status[i + 1], ready: !!status[i + 2] });
  const pawn = roster.find((p) => p.id === chosen);
  function order(action: AidOrder["action"]) {
    if (!pawn?.ready) return;
    follow(pawn.id);
    send({
      type: "aid_order",
      action,
      serial: day,
      camp: tile,
      donor: other.tile,
      count: 1,
      pawn: pawn.id,
      job: pawn.job,
    });
  }
  const done = [up, down].every((s) => s.absent || s.fires !== undefined);
  const clock = done && fires && me.fires ? "Suivre les pompiers" : done ? "Récit" : left ? Math.floor(left / 60) + " min " + (left % 60) + " s" : "Passage du front";
  return (
    <>
      <button className={done && !fires ? "" : "danger raid-status"} aria-expanded={open} onClick={() => show(!open)}>
        <strong>Feu de prairie · {clock}</strong>
        {!done && (
          <span>
            Vent {winds[wind]} · {me.action ? "Voir les efforts" : "Deux foyers possibles"}
          </span>
        )}
      </button>
      {open && (
        <aside className="first-steps aid-panel prairie" aria-label="Le vent des brandons">
          <button style={{ float: "right" }} onClick={() => show(false)} aria-label="Fermer le récit">
            ×
          </button>
          <h2>Le vent des brandons</h2>
          <b>
            Vent {winds[wind]} · {clock}
          </b>
          <p>
            {done ? "Le front est passé." : "Jusqu’à deux foyers par camp sur sol sec."} {owner(up)} → {owner(down)}
          </p>
          {guards.map(({id, job, hp, distance, phase, blocked, path}) => (
            <section key={id}>
              <strong>{names[id]} · {["En mission", "En repli", "À destination", "Retour bloqué · sur place", "Retour impossible · garde maintenue"][phase]} · {hp} PV</strong>
              {distance === 0xffffffff ? "Aucune flamme" : distance === 0 ? "En feu !" : "Feu à " + distance + (distance === 1 ? " case" : " cases")}
              {blocked ? " · trajet menacé ou impraticable" : ""}
              <button onClick={() => { track(watching === id ? undefined : id); follow(id); }}>
                {watching === id ? "Masquer" : "Suivre"} le trajet · {path.length / 2 - 1} pas
              </button>
              {!phase && (job === 35 || !!me.fires) && <>
                <button onClick={() => {
                  track(id);
                  send({type:"aid_order", action:"recall", serial:day, camp:tile, donor:other.tile, count:1, pawn:id, job});
                }}>Rappeler {names[id]}</button>
                <small>{job === 35 ? "La sortie inachevée ne protège personne." : "Les travaux terminés restent acquis."}</small>
              </>}
            </section>
          ))}
          {[up, down].map((s) => (
            <section key={s.tile}>
              <strong>
                {s === up ? "Amont" : "Aval"} · {owner(s)} · nº {s.tile}
                {me === s && " · ici"}
              </strong>
              {story(s)}
              {me === s && s.spot && <button onClick={() => focus(...s.spot!)}>Voir le travail</button>}
              {me === s && s.origin && <button onClick={() => focus(...s.origin!)}>Voir le départ du feu</button>}
            </section>
          ))}
          {up.action === "break" && up.recall === "withdrawn" && (
            <p>Sans coupe-feu en amont, deux volées peuvent atteindre {owner(down)}.</p>
          )}
          {up.action === "break" && !!up.work && (
            <p>
              Grâce au coupe-feu de {up.name}, une seule volée atteint {owner(down)}.
            </p>
          )}
          {!me.action && left > 0 && !done && (
            <section>
              <strong>Quitter son poste pendant 5 s</strong>
              <select
                aria-label="Colon de garde"
                value={pawn?.id ?? ""}
                onChange={(e) => {
                  setStatus(new Uint32Array());
                  choose(Number(e.target.value));
                }}
              >
                {!pawn && <option value="">Aucun colon disponible</option>}
                {roster.map((p) => (
                  <option key={p.id} disabled={!p.ready} value={p.id}>
                    {names[p.id]} · {JOB_LABELS[p.job]}
                  </option>
                ))}
              </select>
              <div className="prairie-orders">
                {route.length ? (
                  <button
                    aria-pressed={preview}
                    onClick={() => {
                      previewRoute(!preview);
                      if (!preview) focus(route[0], route[1]);
                    }}
                  >
                    {preview ? "Masquer le trajet" : "Voir le trajet"}
                  </button>
                ) : null}
                <button disabled={!pawn?.ready || !route.length} onClick={() => order("break")}>
                  Creuser un coupe-feu
                </button>
              </div>
              {pawn?.ready && !route.length && <small>Aucune bande d’herbe accessible à proximité.</small>}
              −1 foyer possible ici{me === up && " et en aval"}. Sol mis à nu.
              <button disabled={!pawn?.ready} onClick={() => order(herd ? "herd" : "beat")}>
                {herd ? "Rentrer les bêtes" : "Battre les braises"}
              </button>
              {herd ? "Repli vers un abri ou les colons. " : "Sans troupeau, garde à la lisière. "}Protège ce camp
              seul des deux volées.
            </section>
          )}
        </aside>
      )}
    </>
  );
}
