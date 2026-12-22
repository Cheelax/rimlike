import { useMemo, useEffect, useRef, useState } from "react";
import { pageOf, type Memory } from "./album";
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
    g.drawImage(image, art % 4 * w, Math.floor(art / 4) * h, w, h, 75, y + 10, 168, 168);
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

export function AlbumPage({ source, close }: { source: Memory[]; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [chosen, choose] = useState<number[]>([]);
  const page = useMemo(() => pageOf(source, chosen), [source, chosen]);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className="album" aria-label="Carnet illustré"
    onCancel={close} onKeyDown={e => e.stopPropagation()}>
    <div className="panel-title">Carnet illustré<button onClick={close}>Retour au journal</button></div>
    {!source.length ? <p>Aucun souvenir à illustrer pour l’instant. Revenez après une leçon, un repas partagé ou une visite.</p> :
      <div className="album-columns">
        <div>
          <h3>Choisissez vos souvenirs · {chosen.length}/3</h3>
          <p>Les souvenirs sans date sont regroupés par thème. Seuls les faits datés suivent le calendrier.</p>
          <div className="album-list">
            {source.map(({ title, time, body }, i) => <button key={i} aria-pressed={chosen.includes(i)}
              disabled={chosen.length === 3 && !chosen.includes(i)}
              onClick={() => choose(chosen.includes(i) ? chosen.filter(n => n !== i) : [...chosen, i])}>
              <b>{chosen.includes(i) && "✓ "}{title} {time && "· " + time}</b>{body}
            </button>)}
          </div>
          <p>Le texte et l’image restent sur cet appareil. Rien n’est publié.</p>
        </div>
        {chosen.length ? <Preview key={chosen.join()} page={page} /> : <p>Sélectionnez un souvenir pour voir la page.</p>}
      </div>}
  </dialog>;
}
