import type { inferRouterOutputs } from "@trpc/server";
import { ClipboardCheck } from "lucide-react";
import type { AppRouter } from "../../../server/routers";
import { PROGRAM_DOCUMENT_STATE_LABELS, type ProgramDocumentState } from "@shared/studyProgramDocuments";
import { trpc } from "@/lib/trpc";

type Targets = inferRouterOutputs<AppRouter>["studyCatalog"]["adminCandidateProgramDocuments"];

const TONE: Record<ProgramDocumentState, string> = {
  verified: "border-emerald-300 bg-emerald-50 text-emerald-900",
  received: "border-sky-300 bg-sky-50 text-sky-900",
  to_check: "border-slate-300 bg-slate-50 text-slate-800",
  rejected: "border-rose-300 bg-rose-50 text-rose-900",
  missing: "border-amber-300 bg-amber-50 text-amber-950",
};

/**
 * Fiche 360 : pièces exigées par chaque programme demandé (candidature avec compte ou demande d'admission sans compte),
 * comparées aux pièces déposées toutes sources confondues. Les pièces obligatoires manquantes ou refusées sont signalées.
 * Rien n'est affiché quand la personne n'a demandé aucun programme.
 */
export default function AdminCandidateProgramDocuments({ sessionToken, candidateRef, candidateId }: { sessionToken: string; candidateRef: string; candidateId: number }) {
  const enabled = Boolean(sessionToken) && (Boolean(candidateRef) || candidateId > 0);
  const query = trpc.studyCatalog.adminCandidateProgramDocuments.useQuery({ sessionToken, candidateRef: candidateRef || undefined, candidateId: candidateId > 0 ? candidateId : undefined }, { enabled, retry: false, staleTime: 30_000 });
  const targets = (query.data ?? []) as Targets;
  if (!enabled || targets.length === 0) return null;
  return (
    <section className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm" aria-labelledby="candidate360-program-documents-title" data-testid="candidate360-program-documents">
      <h3 id="candidate360-program-documents-title" className="flex items-center gap-2 font-black text-slate-950"><ClipboardCheck className="h-5 w-5 text-indigo-700" aria-hidden="true" />Pièces exigées par les programmes demandés</h3>
      <p className="mt-1 text-xs text-slate-600">Comparaison avec les pièces déposées (espace candidat, dossier, envoi sans compte), d'après le type enregistré ou le nom du fichier. Le contenu des scans n'est pas lu : ouvrez chaque pièce avant le dépôt.</p>
      <div className="mt-3 space-y-3">
        {targets.map((target) => {
          const blocking = target.counts.requiredMissing + target.counts.requiredRejected;
          return (
            <article key={target.key} className="rounded-xl border border-slate-200 p-3" data-testid={`program-documents-${target.key}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0"><p className="text-sm font-black text-slate-900">{target.target}</p><p className="text-xs text-slate-600">{target.source === "application" ? "Candidature depuis l'espace candidat" : "Demande d'admission sans compte"}</p></div>
                {target.hasList ? (
                  <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${blocking ? TONE.missing : TONE.verified}`} role="status">
                    {blocking ? `${blocking} pièce(s) obligatoire(s) à obtenir` : "Toutes les pièces obligatoires sont déposées"}
                  </span>
                ) : null}
              </div>
              {!target.hasList ? (
                <p className="mt-2 text-xs text-amber-900">Aucune liste de pièces n'est saisie pour ce programme : ajoutez-la dans « Catalogue études » (bouton « Modifier » du programme).</p>
              ) : (
                <>
                  <ul className="mt-2 space-y-1">
                    {target.rows.map((row) => (
                      <li key={`${row.kind}-${row.label}`} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 text-slate-800"><strong>{row.label}</strong>{row.required ? "" : " (facultative)"}{row.proofs.length ? <span className="text-slate-500"> · {row.proofs.join(", ")}</span> : null}</span>
                        <span className={`rounded-full border px-2 py-0.5 font-bold ${TONE[row.state]}`}>{PROGRAM_DOCUMENT_STATE_LABELS[row.state]}</span>
                      </li>
                    ))}
                  </ul>
                  {target.missingLabels.length ? <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-950"><strong>À demander au candidat :</strong> {target.missingLabels.join(", ")}.</p> : null}
                </>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
