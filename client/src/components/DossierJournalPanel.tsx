import { ClipboardList } from "lucide-react";
import { trpc } from "@/lib/trpc";

const formatWhen = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Qui, dans l'équipe, a fait quoi sur ce dossier : lien de suivi, relances, changement de responsable, bilan rouvert… */
export default function DossierJournalPanel({ sessionToken, candidateId }: { sessionToken: string; candidateId: string }) {
  const valid = /^(online|agency|account)_\d+$/.test(candidateId);
  const query = trpc.adminCandidateManagement.dossierJournal.useQuery({ sessionToken, candidateId }, { enabled: Boolean(sessionToken) && valid, staleTime: 30_000, retry: false });
  if (!valid) return null;
  const entries = query.data?.entries ?? [];
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="dossier-journal" aria-label="Journal des interventions de l'équipe">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 font-semibold text-slate-950"><ClipboardList className="h-4 w-4 text-slate-700" aria-hidden="true" />Interventions de l’équipe</h4>
          <p className="mt-1 text-sm text-slate-600">Qui a fait quoi sur ce dossier. Les actions antérieures à ce journal n’y figurent pas ; consultez alors la chronologie ci-dessous.</p>
        </div>
        <span className="rounded-full border border-slate-200 px-2 py-0.5 text-xs text-slate-600" data-testid="dossier-journal-count">{entries.length}</span>
      </div>
      {query.isLoading ? (
        <p className="mt-3 text-sm text-slate-500">Chargement…</p>
      ) : query.isError ? (
        <p className="mt-3 text-sm text-amber-800" role="alert">Le journal n’a pas pu être chargé. Réessayez dans un instant.</p>
      ) : entries.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500" data-testid="dossier-journal-empty">Aucune intervention enregistrée dans ce journal pour le moment.</p>
      ) : (
        <ol className="mt-3 divide-y divide-slate-100">
          {entries.map((entry) => (
            <li key={entry.id} className="py-2 text-sm" data-testid="dossier-journal-entry">
              <p className="font-medium text-slate-900">{entry.label}</p>
              <p className="text-xs text-slate-500">{formatWhen(entry.at)} · {entry.actor}</p>
              {entry.detail && <p className="mt-0.5 text-xs text-slate-700">{entry.detail}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
