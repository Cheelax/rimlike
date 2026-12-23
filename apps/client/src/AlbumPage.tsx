import { useMemo, useEffect, useRef, useState } from "react";
import { pageOf, type Keepsake } from "./album";
import { changeRoom, combine, readRoom, FAILURE, INVALID, LIMIT, roomKey } from "./pins";
import portraits from "./render/portraits.webp?inline";
import workshop from "./render/workshop.webp?inline";
import "./album.css";

function illustrate({ title, parts }: ReturnType<typeof pageOf>, sheet: HTMLImageElement, faces: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  const g = canvas.getContext("2d")!;
  const font = "48px Georgia, serif";
  g.font = font;
  const rows = parts.map(part => {
    const lines: string[] = [];
    let line = "";
    for (const word of part.body.split(" ")) {
      const next = line ? line + " " + word : word;
      if (g.measureText(next).width > 892) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    return { ...part, lines };
  });
  canvas.width = 1080;
  canvas.height = 350 + rows.reduce((h, r) => h + 254 + r.lines.length * 62, 0);
  const paper = g.createLinearGradient(0, 0, canvas.width, canvas.height);
  paper.addColorStop(0, "#fff9e6");
  paper.addColorStop(1, "#ebd9b2");
  g.fillStyle = paper;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.strokeStyle = "#98794c";
  g.lineWidth = 2;
  for (const m of [26, 35]) g.strokeRect(m, m, 1080 - m * 2, canvas.height - m * 2);
  const ink = "#322b1f", red = "#963d28";
  g.fillStyle = red;
  g.font = "bold 30px Georgia, serif";
  g.fillText("R I M L I K E     /     C A R N E T   D E   T E R R A I N", 90, 120);
  g.fillStyle = ink;
  g.font = "bold 78px Georgia, serif";
  g.fillText(title, 86, 222);
  let y = 282;
  for (const { title, art, portrait, time, lines } of rows) {
    const image = portrait ? faces : sheet;
    const w = image.naturalWidth / 4, h = image.naturalHeight / (portrait ? 3 : 4);
    g.fillStyle = "#a58b60";
    g.fillRect(90, y, 900, 2);
    if (art >= 100) {
      const a = Math.floor((art - 100) / 8), b = (art - 100) % 8;
      const fw = faces.naturalWidth / 4, fh = faces.naturalHeight / 3;
      g.drawImage(faces, a % 4 * fw, Math.floor(a / 4) * fh, fw, fh, 68, y + 10, 112, 112);
      g.save();
      g.translate(250, y + 66);
      g.scale(-1, 1);
      g.drawImage(faces, b % 4 * fw, Math.floor(b / 4) * fh, fw, fh, 0, 0, 112, 112);
      g.restore();
    } else if (art === 17 || art === 18) {
      g.save();
      g.translate(75, y + 10);
      g.beginPath(); g.arc(84, 84, 82, 0, 2 * Math.PI); g.clip();
      const dawn = g.createLinearGradient(0, 0, 0, 98);
      dawn.addColorStop(0, "#759aac"); dawn.addColorStop(1, "#ffcb81");
      g.fillStyle = dawn; g.fillRect(0, 0, 168, 168);
      g.fillStyle = "#fff2bc";
      g.beginPath(); g.arc(108, 72, 26, 0, 2 * Math.PI); g.fill();
      g.fillStyle = "#815134";
      g.fill(new Path2D("M0 64 L80 95 L168 72 V168 H0Z"));
      g.fillStyle = "#40362e";
      g.fill(new Path2D("M0 118 L120 91 L168 106 V168 H0Z"));
      if (art === 17) {
        g.fillStyle = "#98adbb"; g.fill(new Path2D("M47 125 L64 95 L99 83 L117 118 L92 135Z"));
        g.fillStyle = "#516779"; g.fill(new Path2D("M64 95 L94 107 L99 83 L117 118 L92 135Z"));
        g.fillStyle = "#ffda88"; g.fill(new Path2D("M76 90 L93 110 L73 101 L58 120Z"));
      }
      g.restore();
    } else if (art === 16) {
      g.save();
      g.translate(75, y + 10);
      const sky = g.createLinearGradient(0, 0, 0, 168);
      sky.addColorStop(0, "#10203e"); sky.addColorStop(1, "#7087a0");
      g.fillStyle = sky;
      g.beginPath(); g.arc(84, 84, 82, 0, 2 * Math.PI); g.clip(); g.fillRect(0, 0, 168, 168);
      g.fillStyle = "#ffedbd";
      for (let i = 1; i < 44; i++) g.fillRect(i * 83 % 155, i * 47 % 119, 2, 2);
      for (const [x, h] of [[43, 74], [88, 85], [78, 46]]) {
        g.beginPath(); g.moveTo(x, h); g.lineTo(x + 61, h - 36); g.lineTo(x + 3, h + 4); g.fill();
      }
      g.fillStyle = "#121e30";
      for (const x of [68, 98]) {
        g.beginPath(); g.arc(x, 109, 11, 0, 2 * Math.PI); g.fill();
        g.fillRect(x - 13, 118, 26, 34);
      }
      g.beginPath(); g.ellipse(84, 161, 95, 25, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    } else g.drawImage(image, art % 4 * w, Math.floor(art / 4) * h, w, h, 75, y + 10, 168, 168);
    g.fillStyle = red;
    g.font = "bold 55px Georgia, serif";
    g.fillText(title, 268, y + (time ? 89 : 112), 720);
    g.fillStyle = "#505939";
    g.font = "italic 40px Georgia, serif";
    if (time) g.fillText(time, 270, y + 145);
    g.fillStyle = ink;
    g.font = font;
    y += 242;
    for (const line of lines) {
      g.fillText(line, 90, y);
      y += 62;
    }
    y += 12;
  }
  return canvas.toDataURL("image/png");
}

function Preview({ page }: { page: ReturnType<typeof pageOf> }) {
  const [png, setPng] = useState("");
  const [status, setStatus] = useState("");
  useEffect(() => {
    let current = true;
    const sheet = new Image();
    sheet.src = workshop;
    const faces = new Image();
    faces.src = portraits;
    Promise.all([sheet.decode(), faces.decode()]).then(() => {
      if (current) setPng(illustrate(page, sheet, faces));
    }).catch(() => { if (current) setStatus("Illustration indisponible."); });
    return () => { current = false; };
  }, [page]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(page.text);
      setStatus("Texte copié.");
    } catch {
      setStatus("Copie refusée. Sélectionnez le texte ci-dessous.");
    }
  }
  return <section>
    <div className="album-actions">
      {png && <a href={png} download="rimlike-carnet.png">Télécharger le PNG</a>}
      <button onClick={copy}>Copier le texte</button>
    </div>
    <div role="status">{status}</div>
    {png && <img src={png} alt={page.text} />}
    <details open={status.startsWith("Copie refusée")}><summary>Texte de la page</summary>{page.text}</details>
  </section>;
}

interface AlbumProps {
  source: Keepsake[];
  initial: Keepsake[];
  warning: string;
  update: (pins: Keepsake[]) => void;
  room?: { server: string; name: string; player: string; tick: number; foundedAt?: number };
  close: () => void;
}

export function AlbumPage({ source: recent, initial, warning, update, room, close }: AlbumProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pins, setPins] = useState(initial);
  const [storageKey, setKey] = useState("");
  const [message, notify] = useState(warning);
  const [chosen, choose] = useState<string[]>([]);
  const source = useMemo(() => combine(recent, pins), [recent, pins]);
  const page = useMemo(() => pageOf(source, chosen.map(key => source.findIndex(p => p.key === key))), [source, chosen]);
  const { server, name, player, foundedAt, tick } = room ?? {};
  useEffect(() => {
    if (!server || !name || !player || tick === undefined) return;
    if (foundedAt === undefined) {
      notify("Ce serveur ne distingue pas les parties. Épinglage indisponible.");
      return;
    }
    let active = true;
    roomKey(server, name, player, foundedAt).then(key => {
      if (!active) return;
      const raw = localStorage.getItem(key);
      try {
        setPins(readRoom(raw, tick));
        setKey(key);
      } catch (error) {
        notify(error instanceof Error && error.message.startsWith("Cette reprise") ? error.message : INVALID);
      }
    }).catch(() => { if (active) notify(FAILURE); });
    return () => { active = false; };
  }, [server, name, player, foundedAt, tick]);

  function toggle(item: Keepsake, pinned: boolean) {
    if (!pinned && pins.length >= LIMIT) return notify("Album plein. Retirez un souvenir avant d’en épingler un autre.");
    const next = pinned ? pins.filter(p => p.key !== item.key) : [...pins, item];
    if (room) {
      try {
        const error = changeRoom(localStorage, storageKey, room.tick, pins, next);
        if (error) return notify(error);
      } catch { return notify(FAILURE); }
    } else update(next);
    if (pinned) choose(chosen.filter(key => key !== item.key));
    setPins(next);
    notify(pinned ? "Souvenir retiré." : "Souvenir épinglé.");
  }
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className="album" aria-label="Carnet illustré"
    onCancel={close} onKeyDown={e => e.stopPropagation()}>
    <div className="panel-title">Mon album · {pins.length}/{LIMIT}<button onClick={close}>Retour au journal</button></div>
    <p>Sur ce navigateur uniquement · {room ? "Enregistrement local automatique pour ce profil et cette colonie."
      : "Sauvegardez la partie après chaque modification pour retrouver cet album à la reprise. Charger rétablit les épingles sauvegardées."}</p>
    <div role="status">{message}</div>
    {!source.length ? <p>Aucun souvenir à illustrer pour l’instant. Revenez après une leçon, un repas partagé ou une visite.</p> :
      <div className="album-columns">
        <div>
          <h3>Choisissez vos souvenirs · {chosen.length}/3</h3>
          <p>Les souvenirs sans date sont regroupés par thème. Seuls les faits datés suivent le calendrier.</p>
          <div className="album-list">
            {source.map(item => {
              const { key, title, time, body } = item;
              const selected = chosen.includes(key);
              const pinned = pins.some(p => p.key === key);
              return <div key={key} className="album-card">
                <button aria-pressed={selected} disabled={chosen.length === 3 && !selected}
                  onClick={() => choose(selected ? chosen.filter(n => n !== key) : [...chosen, key])}>
                  <b>{selected && "✓ "}{title} {time && "· " + time}</b>{body}
                </button>
                <button disabled={!!room && !storageKey} onClick={() => toggle(item, pinned)}>
                  {pinned ? "★ Épinglé · Retirer" : "☆ Épingler"}
                </button>
              </div>;
            })}
          </div>
          <p>Le texte et l’image restent sur cet appareil. Rien n’est publié.</p>
        </div>
        {chosen.length ? <Preview key={page.text} page={page} /> : <p>Sélectionnez un souvenir pour voir la page.</p>}
      </div>}
  </dialog>;
}
