import { ITEM_NAMES, ITEM_COLORS } from "../render/terrain";
import { Icon } from "./Icon";
export function StockPanel({ stored, freshness, onClose, children }: { children?: React.ReactNode; stored: readonly number[]; freshness: readonly number[]; onClose(): void }) {
  return <section className="stock-panel" aria-label="Réserves de la colonie">
    <div className="panel-title">Réserves<button className="panel-close" onClick={onClose} aria-label="Fermer les réserves"><Icon name="close" size={18} /></button></div>
    {children}
    <p className="help">Toutes les ressources rangées dans les zones de stockage.</p>
    <ul className="stock-list">{ITEM_NAMES.map((name, kind) => <li key={kind}><span className="resource-dot" style={{ background: `#${(ITEM_COLORS[kind] ?? 0xaaa).toString(16).padStart(6, "0")}` }} /><span className="stock-name">{name}{freshness[kind] >= 0 && <small>Fraîcheur : {Math.round(freshness[kind] / 10)} %</small>}</span><strong>{stored[kind] ?? 0}</strong></li>)}</ul>
  </section>;
}

interface KitchenProps {
  data: number[];
  names: Record<number, string>;
  focus(x: number, y: number): void;
  build(x: number, y: number): void;
  cancel(x: number, y: number): void;
  tool(name: "campfire" | "chop"): void;
}

export function Kitchen({ data, names, focus, build, cancel, tool }: KitchenProps) {
  const [phase, x, y, delivered, cost, worker, progress, meals, wood, pile, other, needed, ...last] = data;
  const status = [
    "Aucun emplacement accessible trouvé à proximité. Vérifiez la priorité Construction.",
    "Case libre accessible à un bâtisseur. À confirmer.",
    "Chantier en attente",
    "Chantier · aucun bâtisseur avec accès",
    "En route vers les ingrédients",
    progress ? "Cuisson" : "Ingrédients en route vers le feu",
    "Objectif de repas atteint",
    "Feu réservé",
    "Il faut une pile libre de " + needed + " aliments crus.",
    "Vérifiez la priorité Cuisine et la santé des colons.",
    "Les cuisiniers ont faim ou sont fatigués.",
    "Les cuisiniers sont occupés.",
    "Aucun trajet vérifié entre cuisinier libre, pile et feu.",
    "En attente du prochain choix de travail.",
    "Chantier · la case doit se libérer.",
    "Livraison en cours",
    "Chantier · aucun bois libre au sol.",
    "Chantier · vérifiez la priorité de livraison.",
    "Chantier · trajet du bois non confirmé.",
  ][phase];
  const plan = phase === 2 || phase === 3 || phase >= 14;
  const eaten = [];
  for (let i = 0; i < last.length; i += 2) {
    if (last[i + 1] !== 1) eaten.push(names[last[i]] + (last[i + 1] ? " · cuit" : " · viande ou légumes crus"));
  }
  return <section className="kitchen" aria-label="Feu et cuisson">
    <strong>Feu de camp{phase > 0 && " · " + x + ", " + y}</strong>
    <div>{phase === 2 && worker ? "Construction" : status}{worker > 0 && " · " + names[worker]}{(plan || phase === 5) && " · " + progress + " %"}</div>
    {(phase <= 1 || plan) && <div>Bois {plan ? "livré " + delivered + "/" : "requis "}{cost} · libre au sol {wood}
      {other > 0 && " · poste à livrer " + other}</div>}
    <div className="kitchen-actions">
      {phase === 1 && <button onClick={() => build(x, y)}>Placer le feu ici</button>}
      {phase > 0 && <button onClick={() => focus(x, y)}>Voir la case</button>}
      {phase <= 1 && <button onClick={() => tool("campfire")}>Choisir sur la carte</button>}
      {plan && <button onClick={() => cancel(x, y)}>Annuler le feu</button>}
      {(phase <= 1 || plan) && phase !== 15 && wood < cost - delivered + other && <button onClick={() => tool("chop")}>Désigner du bois</button>}
    </div>
    <div>Plus grande pile crue libre · {pile} / {needed}<br />Repas cuits au sol · {meals}</div>
    <div>Dernière prise · {eaten.join(" / ") || "aucune prise identifiable"}</div>
    <small>La fiche ne distingue pas les baies d’une absence de prise. Un colon affamé peut manger avant la cuisson.</small>
  </section>;
}
