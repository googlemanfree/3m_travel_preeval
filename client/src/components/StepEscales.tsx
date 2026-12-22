import React from "react";

/** Avancement d'un formulaire en escales numérotées, reliées par un trajet (pointillé à venir, trait doré parcouru). Styles : carnetSerie36.css. */
export function StepEscales({ steps, current, label, className = "", testId }: { steps: readonly string[]; current: number; label: string; className?: string; testId?: string }) {
  return (
    <ol className={`step-escales ${className}`} aria-label={label} data-testid={testId}>
      {steps.map((step, index) => {
        const position = index + 1;
        const state = position < current ? "done" : position === current ? "current" : "todo";
        return (
          <li key={step} data-state={state} aria-current={state === "current" ? "step" : undefined}>
            <span className="step-escales__stop" aria-hidden="true">{position}</span>
            <span>{step}</span>
          </li>
        );
      })}
    </ol>
  );
}
