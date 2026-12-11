import React from "react";
import { ArrowRight, CheckCircle2, Clock, Compass, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NextStep } from "@/lib/nextStep";

const TONES: Record<NextStep["tone"], { card: string; badge: string; icon: React.ReactNode }> = {
  action: { card: "border-blue-300 bg-gradient-to-r from-blue-50 via-white to-indigo-50", badge: "text-blue-800", icon: <Compass className="h-6 w-6" aria-hidden="true" /> },
  info: { card: "border-slate-200 bg-white", badge: "text-slate-600", icon: <Clock className="h-6 w-6" aria-hidden="true" /> },
  done: { card: "border-emerald-200 bg-emerald-50/60", badge: "text-emerald-800", icon: <CheckCircle2 className="h-6 w-6" aria-hidden="true" /> },
};

/** Avancement du dossier affiché au-dessus de l'action : mêmes étapes et même calcul que « Étape N sur M » (shared/dossierProgress). */
export type NextStepProgress = {
  stepNumber: number | null;
  stepCount: number;
  stepLabel: string | null;
  nextStepLabel: string | null;
  percent: number;
  /** Intitulés de toutes les étapes du parcours, dans l'ordre (barre segmentée). */
  stepLabels?: string[];
  /** Pièces de la checklist reçues / attendues. */
  checklist?: { received: number; total: number } | null;
};

function ProgressStrip({ progress }: { progress: NextStepProgress }) {
  if (progress.stepNumber === null || progress.stepCount <= 0) return null;
  const current = progress.stepNumber;
  const labels = progress.stepLabels && progress.stepLabels.length === progress.stepCount ? progress.stepLabels : null;
  return (
    <div className="mb-4 border-b border-slate-200/80 pb-4" data-testid="next-step-progress">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-black text-slate-950">Votre dossier : étape {current} sur {progress.stepCount}{progress.stepLabel ? <span className="font-semibold text-slate-700"> · {progress.stepLabel}</span> : null}</p>
        <p className="text-xs font-bold text-blue-800">{progress.percent} % des étapes terminées</p>
      </div>
      <ol className="mt-2 flex gap-1" role="progressbar" aria-label="Avancement de votre dossier" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} aria-valuetext={`Étape ${current} sur ${progress.stepCount}`}>
        {Array.from({ length: progress.stepCount }, (_, index) => {
          const number = index + 1;
          const state = number < current ? "done" : number === current ? "current" : "todo";
          const label = labels?.[index] ?? `Étape ${number}`;
          return (
            <li key={number} className="flex-1" title={`${number}. ${label}`} data-state={state}>
              <span className={`block h-2 rounded-full ${state === "done" ? "bg-emerald-500" : state === "current" ? "bg-blue-700" : "bg-slate-200"}`} />
              <span className="sr-only">{`${number}. ${label} — ${state === "done" ? "terminée" : state === "current" ? "en cours" : "à venir"}`}</span>
            </li>
          );
        })}
      </ol>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
        {progress.nextStepLabel ? <span>Ensuite : <strong className="text-slate-800">{progress.nextStepLabel}</strong></span> : null}
        {progress.checklist && progress.checklist.total > 0 ? <span data-testid="next-step-progress-checklist">Pièces reçues : <strong className="text-slate-800">{progress.checklist.received}/{progress.checklist.total}</strong></span> : null}
      </div>
    </div>
  );
}

/** Une seule action claire, en tête de la vue d'ensemble, précédée de l'avancement du dossier. */
export default function NextStepCard({ step, onAct, progress }: { step: NextStep; onAct: (step: NextStep) => void; progress?: NextStepProgress | null }) {
  const tone = TONES[step.tone];
  const isWhatsApp = step.action.kind === "link" && /wa\.me\//i.test(step.action.href);
  return (
    <section className={`rounded-2xl border-2 p-5 shadow-sm ${tone.card}`} aria-label={`Prochaine étape : ${step.title}`} data-testid="next-step-card" data-step={step.id}>
      {progress ? <ProgressStrip progress={progress} /> : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <span className={`rounded-2xl bg-white p-3 shadow-sm ${tone.badge}`}>{tone.icon}</span>
          <div>
            <p className={`text-xs font-black uppercase tracking-[0.16em] ${tone.badge}`}>À faire maintenant · {step.eyebrow}</p>
            <h2 id="next-step-title" className="mt-1 text-xl font-black text-slate-950">{step.title}</h2>
            <p className="mt-1.5 max-w-2xl text-sm leading-6 text-slate-700">{step.description}</p>
          </div>
        </div>
        {step.actionLabel && (
          <Button
            type="button"
            onClick={() => onAct(step)}
            className={`h-12 shrink-0 px-5 text-white ${isWhatsApp ? "bg-emerald-700 hover:bg-emerald-800" : "bg-blue-800 hover:bg-blue-900"}`}
            data-testid="next-step-action"
          >
            {isWhatsApp ? <MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" /> : null}
            {step.actionLabel}
            {!isWhatsApp ? <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /> : null}
          </Button>
        )}
      </div>
    </section>
  );
}
