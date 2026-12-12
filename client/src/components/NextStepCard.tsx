import React from "react";
import { ArrowRight, CheckCircle2, Clock, Compass, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NextStep } from "@/lib/nextStep";

/** Talon du billet selon l'état : bleu nuit (action), ardoise (attente), vert forêt (terminé). Couleurs pleines, pas de dégradé. */
const TONES: Record<NextStep["tone"], { stub: string; icon: React.ReactNode }> = {
  action: { stub: "bg-[#0a2b5c]", icon: <Compass className="h-7 w-7" aria-hidden="true" /> },
  info: { stub: "bg-[#334155]", icon: <Clock className="h-7 w-7" aria-hidden="true" /> },
  done: { stub: "bg-[#14532d]", icon: <CheckCircle2 className="h-7 w-7" aria-hidden="true" /> },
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
    <div className="px-5 pt-4" data-testid="next-step-progress">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-black text-slate-950">Votre dossier : étape {current} sur {progress.stepCount}{progress.stepLabel ? <span className="font-semibold text-slate-700"> · {progress.stepLabel}</span> : null}</p>
        <p className="text-xs font-bold text-[#0a2b5c]">{progress.percent} % des étapes terminées</p>
      </div>
      <ol className="mt-2 flex gap-1" role="progressbar" aria-label="Avancement de votre dossier" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} aria-valuetext={`Étape ${current} sur ${progress.stepCount}`}>
        {Array.from({ length: progress.stepCount }, (_, index) => {
          const number = index + 1;
          const state = number < current ? "done" : number === current ? "current" : "todo";
          const label = labels?.[index] ?? `Étape ${number}`;
          return (
            <li key={number} className="flex-1" title={`${number}. ${label}`} data-state={state}>
              <span className={`block h-2 rounded-full ${state === "done" ? "bg-emerald-500" : state === "current" ? "bg-[#0a2b5c]" : "bg-slate-200"}`} />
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
  const hasStep = Boolean(progress && progress.stepNumber !== null && progress.stepCount > 0);
  return (
    // Billet « prochaine étape » : talon (titre + numéro d'étape façon code de vol), avancement, perforation, puis l'action.
    <section className="route-ticket" aria-label={`Prochaine étape : ${step.title}`} data-testid="next-step-card" data-step={step.id}>
      <div className={`route-ticket__stub ${tone.stub}`}>
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/75">{/^à faire maintenant/i.test(step.eyebrow) ? step.eyebrow : `À faire maintenant · ${step.eyebrow}`}</p>
          <h2 id="next-step-title" className="mt-1 text-xl text-white sm:text-2xl">{step.title}</h2>
        </div>
        {hasStep && progress ? (
          <span className="route-ticket__code shrink-0 text-white/90" aria-hidden="true">
            {String(progress.stepNumber).padStart(2, "0")}<span className="text-base text-white/60">/{String(progress.stepCount).padStart(2, "0")}</span>
          </span>
        ) : (
          <span className="shrink-0 text-white/85">{tone.icon}</span>
        )}
      </div>
      {progress ? <ProgressStrip progress={progress} /> : null}
      <p className="px-5 pb-4 pt-3 text-sm leading-6 text-slate-700">{step.description}</p>
      {step.actionLabel && (
        <>
          <div className="route-ticket__perforation" aria-hidden="true" />
          <div className="flex p-4 sm:justify-end">
            <Button
              type="button"
              onClick={() => onAct(step)}
              className={`h-12 w-full shrink-0 px-5 text-white sm:w-auto ${isWhatsApp ? "bg-emerald-700 hover:bg-emerald-800" : "bg-[#0a2b5c] hover:bg-[#061a36]"}`}
              data-testid="next-step-action"
            >
              {isWhatsApp ? <MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" /> : null}
              {step.actionLabel}
              {!isWhatsApp ? <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /> : null}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
