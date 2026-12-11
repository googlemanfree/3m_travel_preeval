import { AlertTriangle, CheckCircle2, Circle, Clock3, MapPinned } from "lucide-react";
import type { ProcedureTrack, ProcedureTrackStep, TrackMilestoneState } from "@shared/procedureMilestones";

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

export default function ProcedureMilestoneTrack({ track, audience = "candidate", className }: { track: ProcedureTrack | null | undefined; audience?: "candidate" | "admin"; className?: string }) {
  if (!track || track.total === 0) return null;
  const percent = Math.round((track.done / track.total) * 100);
  return (
    <section className={`rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 ${className ?? ""}`} data-testid="procedure-milestone-track" aria-label="Étapes officielles de la procédure">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-indigo-700">
            <MapPinned className="h-3.5 w-3.5" aria-hidden /> Étapes officielles · {track.kindLabel}
          </p>
          <h4 className="mt-1 text-sm font-bold text-slate-950">{track.title}</h4>
        </div>
        <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-indigo-800" data-testid="procedure-milestone-count">
          {track.done}/{track.total} franchie{track.done > 1 ? "s" : ""}
        </span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-indigo-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Étapes officielles franchies">
        <div className="h-full rounded-full bg-indigo-600" style={{ width: `${percent}%` }} />
      </div>
      {track.nextAction ? (
        <p className="mt-3 rounded-lg bg-white px-3 py-2 text-sm font-medium text-slate-900" data-testid="procedure-milestone-next">
          {audience === "admin" ? "Prochaine étape officielle : " : "Prochaine étape : "}
          {track.nextAction}
        </p>
      ) : null}
      <ol className="mt-3 space-y-2">
        {track.steps.map((step, index) => (
          <li key={`${step.id}-${index}`} className={`rounded-lg border px-3 py-2 ${STEP_STYLE[step.state].tone}`} data-state={step.state}>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <StepIcon state={step.state} /> {index + 1}. {step.label}
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wide">{STEP_STYLE[step.state].label}</span>
            </div>
            {step.milestones.length ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5 pl-6">
                {step.milestones.map((milestone) => (
                  <span key={milestone.id} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${MILESTONE_STYLE[milestone.state].tone}`}>
                    {milestone.label}
                    {milestone.optional ? " (si demandé)" : ""} · {MILESTONE_STYLE[milestone.state].label}
                  </span>
                ))}
              </div>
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
