import { useEffect, useRef } from "react";
import { FIRST_STEPS, SUGGESTED_SPEED, suggestSpeedUp, type FirstStepId } from "./firstSteps";
import { KEY, SHORTCUTS } from "./shortcuts";
import { TOOLS, type Tool } from "./tools";

interface FirstStepsPanelProps {
  readonly plans: boolean;
  readonly emptyFood: boolean;
  readonly shortageShown: boolean;
  readonly hasCrops: boolean;
  readonly onInspect: () => void;
  readonly completed: readonly FirstStepId[];
  readonly onHide: () => void;
  readonly onTool: (tool: Tool) => void;
  readonly onCraft: () => void;
  /** Vitesse courante de la partie solo, pour proposer ×2 après les premiers travaux. */
  readonly speed: number;
  readonly onSpeed: (speed: number) => void;
}

export function FirstStepsPanel({ plans, emptyFood, shortageShown, hasCrops, onInspect, completed, onHide, onTool, onCraft, speed, onSpeed }: FirstStepsPanelProps) {
  const step = FIRST_STEPS.find((entry) => !completed.includes(entry.id));
  const panel = useRef<HTMLElement>(null);
  // Nouvelle étape : sa consigne se lit depuis le titre, même si la précédente avait défilé.
  useEffect(() => { panel.current?.scrollTo(0, 0); }, [step?.id]);
  const craftShortcut = SHORTCUTS.find((entry) => entry.group === "panneaux" && entry.keys === KEY.craft);
  return (
    <aside ref={panel} className="first-steps" aria-label="Premiers pas" onContextMenu={(e) => e.preventDefault()}>
      <div className="first-steps-heading">
        <span>Premiers pas · {completed.length}/{FIRST_STEPS.length}</span>
        <button onClick={onHide}>Masquer</button>
      </div>
      <div className="first-steps-now" aria-live="polite" aria-atomic="true">
        {completed.length > 0 && (
          <p className="first-steps-success">✓ {FIRST_STEPS.find((entry) => entry.id === completed[completed.length - 1])?.title} — Bien joué.</p>
        )}
        {step ? <><h2>{step.title}</h2><p>{step.instruction}</p></> : <p>Les premiers pas sont terminés, bonne continuation dans votre colonie.</p>}
      </div>
      {step?.id === "enclosure" && plans && <p>Plans posés · abri à terminer</p>}
      {step && (
        <div className="first-steps-actions first-steps-do">
          {step.tools.map((id) => {
            const tool = TOOLS.find((entry) => entry.id === id)!;
            return <button key={id} onClick={() => onTool(id)}>{tool.label}{tool.key && <> <kbd>{tool.key}</kbd></>}</button>;
          })}
          {step.craft && craftShortcut && <button onClick={onCraft}>{craftShortcut.action} <kbd>{craftShortcut.keys}</kbd></button>}
        </div>
      )}
      {emptyFood || shortageShown ? (
        <div className="first-steps-food">
          {!shortageShown && <strong role="status">Réserves alimentaires vides</strong>}
          <div className="first-steps-actions">
            <button onClick={() => onTool("harvest")}>Récolter</button>
            {hasCrops
              ? <button onClick={onInspect}>Inspecter les cultures</button>
              : <button onClick={() => onTool("growing")}>Tracer une culture</button>}
          </div>
        </div>
      ) : suggestSpeedUp(completed, speed) && (
        <p className="first-steps-speed">
          Les premiers travaux sont lancés : passez à ×{SUGGESTED_SPEED} pour ne pas attendre.
          <button onClick={() => onSpeed(SUGGESTED_SPEED)}>Vitesse ×{SUGGESTED_SPEED}</button>
        </p>
      )}
      {completed.length > 0 && (
        <details><summary>Étapes franchies ({completed.length})</summary>
          <ul>{FIRST_STEPS.filter((entry) => completed.includes(entry.id)).map((entry) => <li key={entry.id}>✓ {entry.title}</li>)}</ul>
        </details>
      )}
    </aside>
  );
}
