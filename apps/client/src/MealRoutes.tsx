import { JOB_LABELS } from "./render/terrain";

type Point = [number, number];

export function MealRoutes({ row, names, send }: {
  row: number[];
  names: Record<number, string>;
  send: (helper: number, job: number) => void;
}) {
  let index = 11;
  function route(): Point[] {
    const n = row[index++];
    return Array.from({ length: n }, () => [row[index++], row[index++]]);
  }
  const direct = route();
  const reason = row[index++];
  const helper = row[index++];
  const job = row[index++];
  const approach = reason ? [] : route();
  const back = reason ? [] : route();
  const all = [...direct, ...approach, ...back];
  const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  const w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  const scale = Math.min(196 / Math.max(1, w), 62 / Math.max(1, h));
  function screen([a, b]: Point): Point {
    return [108 + (a - x - w / 2) * scale, 41 + (b - y - h / 2) * scale];
  }
  function line(points: Point[], color: string, dash?: string) {
    return <polyline points={points.map(screen).join(" ")} fill="none" stroke={color} strokeWidth="3" strokeDasharray={dash}/>;
  }
  function marker(p: Point, color: string) {
    const [cx, cy] = screen(p);
    return <circle cx={cx} cy={cy} r="5" stroke="#fff4dd" fill={color}/>;
  }
  return <>
    <div>Activité à interrompre · {JOB_LABELS[row[4]]}</div>
    <svg viewBox="0 0 216 82" width="100%" style={{ background: "#faf0d7" }} aria-label="Chemins vers la portion et le bénéficiaire">
      {line(direct, "#963d22")}
      {line(approach, "#186962")}
      {line(back, "#186962", "4 5")}
      {approach.length > 0 && marker(approach[0], "#186962")}
      {marker(direct[0], "#963d22")}
      {marker(direct[direct.length - 1], "#332a22")}
    </svg>
    <div>Brun · aller seul jusqu’à la pile noire</div>
    {reason ? <div>{["", "Urgence au camp · entraide suspendue", "Retour impraticable", "Aucun proche disponible et reposé", "Aucun proche disponible ne peut atteindre la pile"][reason]}</div> : <>
      <div>Vert · {names[helper]} (activité à interrompre · {JOB_LABELS[job]}) · {approach.length - 1} pas puis {back.length - 1} au retour en pointillé. Le bénéficiaire attend ici.</div>
      <button onClick={() => send(helper, job)}>Faire apporter par {names[helper]}</button>
    </>}
  </>;
}
