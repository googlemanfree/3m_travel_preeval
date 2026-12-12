import { AlertTriangle, CheckCircle2, Circle, Clock3, FileSignature, ListChecks, MapPinned } from "lucide-react";
import type { ProcedureTrack, ProcedureTrackStep, TrackMilestoneState } from "@shared/procedureMilestones";
import {
  STEP_LETTER_REVIEW_NOTE,
  buildStepChecklistMessage,
  buildStepLetterMessage,
  lettersForStep,
  stepChecklistItems,
  type StepMessageContext,
} from "@shared/procedureStepLetters";

/**
 * Étapes officielles du pays pour la procédure choisie (résidence permanente, visiteur, études…), avec l'état que les pièces reçues ou
 * émises leur donnent. Même composant dans l'espace candidat et dans la fiche 360 : les deux côtés lisent exactement la même chose.
 */
const STEP_STYLE: Record<ProcedureTrackStep["state"], { label: string; tone: string }> = {
  done: { label: "Franchie", tone: "border-emerald-200 bg-emerald-50 text-emerald-900" },
  review: { label: "Pièces en vérification", tone: "border-sky-200 bg-sky-50 text-sky-900" },
  to_fix: { label: "Pièce à corriger", tone: "border-rose-200 bg-rose-50 text-rose-900" },
  current: { label: "À mener maintenant", tone: "border-amber-300 bg-amber-50 text-amber-950" },
  todo: { label: "À venir", tone: "border-slate-200 bg-white text-slate-700" },
};

/** Espace candidat : libellé d'état en couleur de texte seule (le cercle d'escale porte l'état), lisible en faible contraste d'écran. */
const STEP_TEXT_TONE: Record<ProcedureTrackStep["state"], string> = {
  done: "text-[#14532d]",
  review: "text-[#0c4a6e]",
  to_fix: "text-[#be123c]",
  current: "text-[#8a5a12]",
  todo: "text-slate-600",
};

const MILESTONE_STYLE: Record<TrackMilestoneState, { label: string; tone: string }> = {
  validated: { label: "validé", tone: "bg-emerald-100 text-emerald-900" },
  received: { label: "en vérification", tone: "bg-sky-100 text-sky-900" },
  to_fix: { label: "à corriger", tone: "bg-rose-100 text-rose-900" },
  missing: { label: "à fournir", tone: "bg-slate-100 text-slate-700" },
};

function StepIcon({ state }: { state: ProcedureTrackStep["state"] }) {
  if (state === "done") return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />;
  if (state === "review") return <Clock3 className="h-4 w-4 shrink-0 text-sky-600" aria-hidden />;
  if (state === "to_fix") return <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden />;
  return <Circle className={`h-4 w-4 shrink-0 ${state === "current" ? "text-amber-600" : "text-slate-400"}`} aria-hidden />;
}

/**
 * Fiche 360 : checklist de l'étape et modèles de lettres (FR / EN), ouverts dans l'éditeur de message pour relecture avant envoi.
 * Un clic prépare le message ; l'envoi reste celui de la fiche (espace candidat + e-mail).
 */
function StepActions({ step, context, onPrepareMessage }: { step: ProcedureTrackStep; context: StepMessageContext; onPrepareMessage: (text: string) => void }) {
  const checklist = buildStepChecklistMessage(step, context);
  const letters = lettersForStep(step);
  if (!checklist && !letters.length) return null;
  return (
    <div className="mt-2 rounded-md border border-dashed border-indigo-200 bg-white/70 px-3 py-2 pl-6" data-testid="procedure-step-actions">
      <div className="flex flex-wrap items-center gap-1.5">
        {checklist ? (
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md border border-indigo-300 bg-white px-2 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-50"
            data-testid="procedure-step-checklist"
            onClick={() => onPrepareMessage(checklist)}
          >
            <ListChecks className="h-3.5 w-3.5" aria-hidden />
            <span>Envoyer la checklist de l’étape</span>
            <span>({stepChecklistItems(step).length})</span>
          </button>
        ) : null}
        {letters.flatMap((letter) =>
          (["fr", "en"] as const).map((language) => (
            <button
              key={`${letter.id}-${language}`}
              type="button"
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
              data-testid={`procedure-step-letter-${letter.id}-${language}`}
              onClick={() => onPrepareMessage(buildStepLetterMessage(letter.id, language, step, context))}
            >
              <FileSignature className="h-3.5 w-3.5" aria-hidden />
              <span>{letter.label}</span>
              <span>{language === "fr" ? "(FR)" : "(EN)"}</span>
            </button>
          )),
        )}
      </div>
      {letters.length ? <p className="mt-1 text-[10px] leading-4 text-amber-800">{STEP_LETTER_REVIEW_NOTE}</p> : null}
    </div>
  );
}

export default function ProcedureMilestoneTrack({
  track,
  audience = "candidate",
  className,
  onPrepareMessage,
  messageContext,
}: {
  track: ProcedureTrack | null | undefined;
  audience?: "candidate" | "admin";
  className?: string;
  /** Fiche 360 : ouvre l'éditeur de message prérempli (checklist de l'étape ou modèle de lettre). */
  onPrepareMessage?: (text: string) => void;
  messageContext?: StepMessageContext;
}) {
  if (!track || track.total === 0) return null;
  const percent = Math.round((track.done / track.total) * 100);
  // Côté candidat : langage « carnet de voyage » (itinéraire d'escales). La fiche 360 de l'administration garde sa présentation.
  const carnet = audience === "candidate";
  return (
    <section className={`${carnet ? "rounded-2xl border border-slate-200 bg-white p-5" : "rounded-xl border border-indigo-200 bg-indigo-50/40 p-4"} ${className ?? ""}`} data-testid="procedure-milestone-track" aria-label="Étapes officielles de la procédure">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className={carnet ? "section-kicker" : "flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-indigo-700"}>
            <MapPinned className="h-3.5 w-3.5" aria-hidden /> <span>Étapes officielles</span> · <span>{track.kindLabel}</span>
          </p>
          <h4 className={carnet ? "carnet-title mt-1 text-lg text-slate-950" : "mt-1 text-sm font-bold text-slate-950"}>{track.title}</h4>
        </div>
        <span className={carnet ? "rounded-md border border-slate-300 bg-[#fffdf7] px-2.5 py-1 text-xs font-bold text-[#0a2b5c]" : "rounded-full bg-white px-3 py-1 text-xs font-bold text-indigo-800"} data-testid="procedure-milestone-count">
          {track.done}/{track.total} <span>{track.done > 1 ? "franchies" : "franchie"}</span>
        </span>
      </div>
      <div className={carnet ? "mt-3 h-2 overflow-hidden rounded-full bg-[repeating-linear-gradient(90deg,#e2dccd_0_6px,transparent_6px_10px)]" : "mt-3 h-2 overflow-hidden rounded-full bg-indigo-100"} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Étapes officielles franchies">
        <div className={`h-full rounded-full ${carnet ? "bg-[#0a2b5c]" : "bg-indigo-600"}`} style={{ width: `${percent}%` }} />
      </div>
      {track.nextAction ? (
        <p className={carnet ? "field-note mt-3 px-3 py-2 text-sm font-medium text-slate-900" : "mt-3 rounded-lg bg-white px-3 py-2 text-sm font-medium text-slate-900"} data-testid="procedure-milestone-next">
          <span>{audience === "admin" ? "Prochaine étape officielle :" : "Prochaine étape :"}</span> <span>{track.nextAction}</span>
        </p>
      ) : null}
      <ol className={carnet ? "itinerary mt-5" : "mt-3 space-y-2"}>
        {track.steps.map((step, index) => (
          <li key={`${step.id}-${index}`} className={carnet ? "" : `rounded-lg border px-3 py-2 ${STEP_STYLE[step.state].tone}`} data-state={step.state}>
            {carnet ? (
              <>
                <span className="itinerary__stop" aria-hidden>{step.state === "done" ? "✓" : index + 1}</span>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 pt-1">
                  <span className="text-sm font-semibold text-slate-950"><span className="sr-only">{index + 1}. </span><span>{step.label}</span></span>
                  <span className={`itinerary__state ${STEP_TEXT_TONE[step.state]}`}>{STEP_STYLE[step.state].label}</span>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <StepIcon state={step.state} /> {index + 1}. <span>{step.label}</span>
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wide">{STEP_STYLE[step.state].label}</span>
              </div>
            )}
            {step.description ? (
              <p className={carnet ? "mt-1 text-xs leading-5 text-slate-700" : "mt-1 pl-6 text-xs leading-5 opacity-90"} data-testid="procedure-step-description">
                {step.description}
              </p>
            ) : null}
            {step.milestones.length ? (
              <div className={carnet ? "mt-1.5 flex flex-wrap gap-1.5" : "mt-1.5 flex flex-wrap gap-1.5 pl-6"}>
                {step.milestones.map((milestone) => (
                  <span key={milestone.id} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${MILESTONE_STYLE[milestone.state].tone}`}>
                    <span>{milestone.label}</span>
                    {milestone.optional ? <> <span>(si demandé)</span></> : null} · <span>{MILESTONE_STYLE[milestone.state].label}</span>
                  </span>
                ))}
              </div>
            ) : null}
            {audience === "admin" && onPrepareMessage && step.state !== "done" ? (
              <StepActions step={step} context={messageContext ?? {}} onPrepareMessage={onPrepareMessage} />
            ) : null}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[11px] leading-5 text-slate-500">
        Une étape est franchie quand ses pièces sont validées par l’équipe. L’autorité compétente décide seule de l’issue ; aucune obtention n’est garantie.
      </p>
    </section>
  );
}
