import { useMemo, useState } from "react";
import { ClipboardList } from "lucide-react";
import { JOURNAL_KIND_LABELS, journalKindCounts, type JournalKind } from "@shared/dossierJournal";
import { trpc } from "@/lib/trpc";

const formatWhen = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

const KIND_TONES: Record<JournalKind, string> = {
  validation: "bg-emerald-100 text-emerald-900",
  refus: "bg-rose-100 text-rose-900",
  envoi: "bg-blue-100 text-blue-900",
  statut: "bg-violet-100 text-violet-900",
  piece: "bg-amber-100 text-amber-900",
  autre: "bg-slate-100 text-slate-700",
};
const KIND_ORDER: JournalKind[] = ["validation", "refus", "envoi", "statut", "piece", "autre"];

/** Journal d'activité du dossier : qui a validé, refusé, envoyé quoi, quand (pièces, relances, messages, statuts, bilan…). */
export default function DossierJournalPanel({ sessionToken, candidateId }: { sessionToken: string; candidateId: string }) {
  const valid = /^(online|agency|account)_\d+$/.test(candidateId);
  const [kind, setKind] = useState<"all" | JournalKind>("all");
  const query = trpc.adminCandidateManagement.dossierJournal.useQuery({ sessionToken, candidateId }, { enabled: Boolean(sessionToken) && valid, staleTime: 30_000, retry: false });
  const entries = query.data?.entries ?? [];
  const counts = useMemo(() => journalKindCounts(entries), [entries]);
  const visible = kind === "all" ? entries : entries.filter((entry) => entry.kind === kind);
  if (!valid) return null;
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="dossier-journal" aria-label="Journal d'activité du dossier">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 font-semibold text-slate-950"><ClipboardList className="h-4 w-4 text-slate-700" aria-hidden="true" />Journal d’activité du dossier</h4>
          <p className="mt-1 text-sm text-slate-600">Qui a validé, refusé, envoyé quoi, et quand : pièces, relances, messages, statuts, bilan. Les actions antérieures à ces journaux n’y figurent pas ; consultez alors la chronologie ci-dessous.</p>
        </div>
        <span className="rounded-full border border-slate-200 px-2 py-0.5 text-xs text-slate-600" data-testid="dossier-journal-count">{entries.length}</span>
      </div>
      {entries.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filtrer le journal">
          <button type="button" onClick={() => setKind("all")} aria-pressed={kind === "all"} className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${kind === "all" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>Tout ({entries.length})</button>
          {KIND_ORDER.filter((value) => counts[value] > 0).map((value) => (
            <button key={value} type="button" onClick={() => setKind(value)} aria-pressed={kind === value} data-testid={`dossier-journal-filter-${value}`} className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${kind === value ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
              {JOURNAL_KIND_LABELS[value]} ({counts[value]})
            </button>
          ))}
        </div>
      )}
      {query.isLoading ? (
        <p className="mt-3 text-sm text-slate-500">Chargement…</p>
      ) : query.isError ? (
        <p className="mt-3 text-sm text-amber-800" role="alert">Le journal n’a pas pu être chargé. Réessayez dans un instant.</p>
      ) : entries.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500" data-testid="dossier-journal-empty">Aucune intervention enregistrée dans ce journal pour le moment.</p>
      ) : (
        <ol className="mt-3 max-h-[28rem] divide-y divide-slate-100 overflow-y-auto">
          {visible.map((entry) => (
            <li key={entry.id} className="py-2 text-sm" data-testid="dossier-journal-entry" data-kind={entry.kind}>
              <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${KIND_TONES[entry.kind]}`}>{JOURNAL_KIND_LABELS[entry.kind]}</span>
                {entry.label}
              </p>
              <p className="text-xs text-slate-500">{formatWhen(entry.at)} · {entry.actor}</p>
              {entry.detail && <p className="mt-0.5 text-xs text-slate-700">{entry.detail}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
