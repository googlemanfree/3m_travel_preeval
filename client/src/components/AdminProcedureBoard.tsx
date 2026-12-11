import { useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";

const KINDS = [
  { value: "travail", label: "Travail" }, { value: "etudes", label: "Études" }, { value: "visiteur", label: "Visiteur" },
  { value: "famille", label: "Regroupement familial" }, { value: "residence", label: "Résidence permanente" }, { value: "evisa", label: "e-Visa" },
] as const;
const SEVERITY_TONE: Record<string, string> = { high: "border-rose-200 bg-rose-50 text-rose-900", medium: "border-amber-200 bg-amber-50 text-amber-900", low: "border-slate-200 bg-slate-50 text-slate-700" };

/** Tableau par procédure : une colonne par étape métier (effectif, durée moyenne dans l'étape), filtres pays et procédure, incohérences, échéances. */
export default function AdminProcedureBoard({ sessionToken, onOpenCandidate }: { sessionToken: string; onOpenCandidate?: (dossier: string) => void }) {
  const query = trpc.adminProcedureCircuit.board.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), refetchInterval: 60_000 });
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("etudes");
  const [country, setCountry] = useState("");
  const [openStep, setOpenStep] = useState<string | null>(null);
  const data = query.data;

  const countries = useMemo(() => Array.from(new Set((data?.rows ?? []).filter((row) => row.kind === kind).map((row) => row.country).filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b, "fr")), [data, kind]);
  const rowsOfKind = useMemo(() => (data?.rows ?? []).filter((row) => row.kind === kind && (!country || row.country === country)), [data, kind, country]);
  const columns = useMemo(() => {
    const base = data?.columns[kind] ?? [];
    return base.map((column) => {
      const inStep = rowsOfKind.filter((row) => row.stepKey === column.key);
      return { ...column, count: inStep.length, averageDays: inStep.length ? Math.round(inStep.reduce((sum, row) => sum + row.daysInStep, 0) / inStep.length) : null };
    });
  }, [data, kind, rowsOfKind]);
  const opened = openStep ? rowsOfKind.filter((row) => row.stepKey === openStep) : [];

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5" data-testid="procedure-board" aria-label="Circuit par procédure">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-950">Circuit par procédure</h3>
          <p className="text-sm text-slate-600">Où en sont les dossiers de chaque procédure, étape par étape, avec le temps moyen passé dans l'étape.</p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <select aria-label="Procédure" className="h-9 rounded-md border border-slate-300 bg-white px-2" value={kind} onChange={(event) => { setKind(event.target.value as typeof kind); setCountry(""); setOpenStep(null); }}>
            {KINDS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <select aria-label="Pays" className="h-9 rounded-md border border-slate-300 bg-white px-2" value={country} onChange={(event) => setCountry(event.target.value)}>
            <option value="">Tous les pays</option>
            {countries.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
      </div>
      {query.isLoading ? <p className="text-sm text-slate-500">Chargement…</p> : null}
      {query.error ? <p className="text-sm text-rose-700" role="alert">Tableau indisponible : {query.error.message}</p> : null}

      {data ? (
        <>
          {data.deadlines.length > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3" data-testid="board-deadlines">
              <p className="text-sm font-semibold text-amber-950">Échéances à traiter ({data.deadlines.length})</p>
              <ul className="mt-2 space-y-1 text-sm text-amber-950">
                {data.deadlines.slice(0, 8).map((deadline, index) => (
                  <li key={`${deadline.key}-${index}`} className="flex flex-wrap items-center gap-2">
                    <Badge className={deadline.state === "overdue" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-amber-300 bg-white text-amber-900"}>{deadline.state === "overdue" ? "Dépassée" : "Bientôt"}</Badge>
                    <button type="button" className="font-semibold underline" onClick={() => onOpenCandidate?.(deadline.key.replace(":", "_"))}>{deadline.fullName}</button>
                    {deadline.kind !== "other" ? <Badge className="border-indigo-200 bg-white text-indigo-900">{deadline.kindLabel}</Badge> : null}
                    <span>{deadline.label} · {new Date(`${deadline.dueOn}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })}</span>
                  </li>
                ))}
              </ul>
              {data.deadlines.length > 8 ? <p className="mt-1 text-xs text-amber-900">… et {data.deadlines.length - 8} autre(s), dans la fiche de chaque dossier.</p> : null}
            </div>
          ) : null}

          <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" data-testid="board-columns">
            {columns.map((column, index) => (
              <li key={column.key}>
                <button type="button" onClick={() => setOpenStep(openStep === column.key ? null : column.key)} aria-pressed={openStep === column.key}
                  className={`w-full rounded-xl border p-3 text-left transition ${openStep === column.key ? "border-indigo-400 bg-indigo-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Étape {index + 1}</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{column.label}</p>
                  <p className="mt-2 flex items-baseline justify-between"><strong className="text-2xl text-slate-950">{column.count}</strong><span className="text-xs text-slate-500">{column.averageDays !== null ? `en moyenne ${column.averageDays} j dans l'étape` : "aucun dossier"}</span></p>
                </button>
              </li>
            ))}
          </ol>
          {openStep ? (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200" data-testid="board-step-dossiers">
              {opened.length === 0 ? <li className="p-3 text-sm text-slate-500">Aucun dossier dans cette étape.</li> : opened.map((row) => (
                <li key={row.key} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                  <span><button type="button" className="font-semibold text-blue-800 underline" onClick={() => onOpenCandidate?.(`${row.ref.source}_${row.ref.id}`)}>{row.fullName}</button> <span className="text-xs text-slate-500">· {row.dossierNumber} · {row.procedure}</span></span>
                  <span className="text-xs text-slate-600">{row.daysInStep} j dans l'étape</span>
                </li>
              ))}
            </ul>
          ) : null}

          <div data-testid="board-incoherent">
            <h4 className="text-sm font-bold text-slate-900">Rapport de cohérence ({data.incoherent.length})</h4>
            <p className="text-xs text-slate-500">Dossiers dont le statut, le circuit, le paiement ou le protocole ne racontent pas la même histoire (lecture seule : rien n'est modifié).</p>
            {data.incoherent.length === 0 ? <p className="mt-2 text-sm text-emerald-800">Aucune incohérence détectée.</p> : (
              <ul className="mt-2 space-y-2">
                {data.incoherent.slice(0, 40).map((row) => (
                  <li key={row.key} className="rounded-lg border border-slate-100 p-2 text-sm">
                    <button type="button" className="font-semibold text-blue-800 underline" onClick={() => onOpenCandidate?.(`${row.ref.source}_${row.ref.id}`)}>{row.fullName}</button> <span className="text-xs text-slate-500">· {row.procedure || "procédure non précisée"} · {row.stepLabel}</span>
                    <ul className="mt-1 space-y-1">{row.findings.map((finding) => <li key={finding.code} className={`flex items-start gap-2 rounded border p-1.5 text-xs ${SEVERITY_TONE[finding.severity] ?? SEVERITY_TONE.low}`}><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{finding.message}</li>)}</ul>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}
