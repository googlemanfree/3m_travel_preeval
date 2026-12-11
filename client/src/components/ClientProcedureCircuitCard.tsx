import { CalendarClock, CheckCircle2, Circle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";

const DEADLINE_TONE: Record<string, string> = { overdue: "text-rose-800", soon: "text-amber-800", later: "text-slate-700" };

/** Avancement de la procédure du candidat : étapes franchies, étapes du pays validées par l'agence (avec leur date), échéances à venir. */
export default function ClientProcedureCircuitCard() {
  const query = trpc.candidateProcedureCircuit.mine.useQuery(undefined, { staleTime: 60_000, retry: false });
  const data = query.data;
  if (!data) return null;
  const doneCountry = data.countrySteps.filter((step) => step.done).length;
  return (
    <Card className="border-indigo-100 bg-white p-5 shadow-sm" data-testid="client-procedure-circuit" role="region" aria-labelledby="client-circuit-title">
      <p className="text-xs font-black uppercase tracking-[0.16em] text-indigo-700">Avancement de votre procédure</p>
      <h2 id="client-circuit-title" className="mt-1 text-lg font-black text-slate-950">{data.procedureLabel}</h2>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={data.percent} aria-valuemin={0} aria-valuemax={100} aria-label={`Avancement : ${data.percent} %`}>
        <div className="h-full rounded-full bg-indigo-600" style={{ width: `${data.percent}%` }} />
      </div>
      <p className="mt-2 text-sm text-slate-700">Étape en cours : <strong>{data.currentLabel}</strong>{data.nextLabel ? <> · ensuite : {data.nextLabel}</> : null}</p>
      <ol className="mt-3 flex flex-wrap gap-1.5" aria-label="Étapes de votre procédure">
        {data.steps.map((step) => (
          <li key={step.key} className={`flex items-center gap-1 rounded-full border px-2 py-1 text-xs ${step.state === "done" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : step.state === "current" ? "border-indigo-300 bg-indigo-50 font-semibold text-indigo-900" : "border-slate-200 text-slate-500"}`} data-state={step.state}>
            {step.state === "done" ? <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> : <Circle className="h-3 w-3" aria-hidden="true" />}{step.label}
          </li>
        ))}
      </ol>
      {data.countrySteps.length > 0 ? (
        <div className="mt-4" data-testid="client-circuit-country">
          <p className="text-sm font-semibold text-slate-900">Étapes de votre destination · {doneCountry} sur {data.countrySteps.length} validées</p>
          <ul className="mt-2 space-y-1 text-sm">
            {data.countrySteps.map((step) => (
              <li key={step.label} className="flex items-start gap-2">
                {step.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />}
                <span className={step.done ? "text-slate-900" : "text-slate-600"}>{step.label}{step.doneAt ? <span className="text-xs text-emerald-800"> · validée le {new Date(step.doneAt).toLocaleDateString("fr-FR")}</span> : null}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {data.deadlines.length > 0 ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3" data-testid="client-circuit-deadlines">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-950"><CalendarClock className="h-4 w-4" aria-hidden="true" />Dates à retenir</p>
          <ul className="mt-1 space-y-1 text-sm">
            {data.deadlines.map((deadline) => (
              <li key={`${deadline.label}-${deadline.dueOn}`} className={DEADLINE_TONE[deadline.state]} data-kind={deadline.kind}>
                {deadline.kindLabel ? <span className="font-semibold">{deadline.kindLabel} · </span> : null}{deadline.label} : {new Date(`${deadline.dueOn}T00:00:00Z`).toLocaleDateString("fr-FR", { dateStyle: "long", timeZone: "UTC" })}
                {deadline.state === "overdue" ? " (dépassée — contactez votre conseiller)" : deadline.daysLeft !== null && deadline.daysLeft <= 60 ? ` (${deadline.daysLeft === 0 ? "aujourd'hui" : deadline.daysLeft === 1 ? "demain" : `dans ${deadline.daysLeft} jours`})` : ""}
                {deadline.action ? <span className="block text-xs text-slate-700">{deadline.action}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
