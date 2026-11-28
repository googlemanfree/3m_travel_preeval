import React from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";

const TONE = { high: "border-rose-300 bg-rose-50 text-rose-950", medium: "border-amber-300 bg-amber-50 text-amber-950", low: "border-slate-200 bg-slate-50 text-slate-800" } as const;
const LABEL = { high: "Urgent", medium: "À vérifier", low: "Information" } as const;

/** Contrôle des paiements : écarts entre payé, validé, reçu approuvé, envoyé, numéroté et transactions. Lecture seule. */
export function AdminPaymentReconciliationPanel({ sessionToken, onOpenCandidate }: { sessionToken: string; onOpenCandidate?: (candidateId: string) => void }) {
  const [open, setOpen] = React.useState(false);
  const query = trpc.adminPaymentLedger.reconciliation.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), refetchOnWindowFocus: false, retry: false, staleTime: 60_000 });
  const data = query.data;
  const urgent = data?.summary.high ?? 0;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4" data-testid="reconciliation-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Contrôle des paiements</p>
          {query.isLoading ? <p className="text-sm text-slate-600">Analyse en cours…</p> : query.isError ? <p className="text-sm text-rose-800">{query.error.message}</p> : data && data.summary.total === 0 ? (
            <p className="flex items-center gap-1 text-sm text-emerald-800" data-testid="reconciliation-clear"><CheckCircle2 className="h-4 w-4" />Aucun écart sur {data.scanned.dossiers} dossiers payés et {data.scanned.transactions} transactions.</p>
          ) : data ? (
            <p className="flex items-center gap-1 text-sm text-slate-800" data-testid="reconciliation-count"><AlertTriangle className={`h-4 w-4 ${urgent ? "text-rose-700" : "text-amber-600"}`} />{data.summary.total} écart(s) : {data.summary.high} urgent(s), {data.summary.medium} à vérifier, {data.summary.low} information(s).</p>
          ) : null}
        </div>
        {data && data.summary.total > 0 && <Button type="button" size="sm" variant="outline" onClick={() => setOpen((value) => !value)}>{open ? "Masquer" : "Voir le détail"}</Button>}
      </div>
      {open && data && (
        <ul className="mt-3 space-y-2" data-testid="reconciliation-list">
          {data.anomalies.map((anomaly, index) => (
            <li key={`${anomaly.kind}-${anomaly.id}-${index}`} className={`rounded-lg border p-2 text-sm ${TONE[anomaly.severity]}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span><strong>{LABEL[anomaly.severity]}</strong> · <span className="font-mono text-xs">{anomaly.dossierNumber}</span> · {anomaly.fullName}</span>
                {anomaly.source === "online" && onOpenCandidate && <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onOpenCandidate(`online_${anomaly.id}`)}>Ouvrir la fiche</Button>}
              </div>
              <p className="text-xs">{anomaly.message}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
