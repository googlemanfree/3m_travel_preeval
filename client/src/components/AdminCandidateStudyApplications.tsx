import type { inferRouterOutputs } from "@trpc/server";
import { GraduationCap } from "lucide-react";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { ApplicationRow } from "@/components/AdminStudyCatalog";

type Rows = inferRouterOutputs<AppRouter>["studyCatalog"]["adminCandidateApplications"];

/**
 * Fiche 360 : candidatures études du candidat (vœux, étape, référence chez l'établissement), avec la même action que la
 * file globale (« Enregistrer et prévenir le candidat »). Rien n'est affiché quand le candidat n'a aucune candidature.
 */
export default function AdminCandidateStudyApplications({ sessionToken, candidateId }: { sessionToken: string; candidateId: number }) {
  const utils = trpc.useUtils();
  const enabled = Boolean(sessionToken) && candidateId > 0;
  const query = trpc.studyCatalog.adminCandidateApplications.useQuery({ sessionToken, candidateId }, { enabled, retry: false });
  const rows = (query.data ?? []) as Rows;
  if (!enabled || rows.length === 0) return null;
  const refresh = () => { void utils.studyCatalog.adminCandidateApplications.invalidate({ sessionToken, candidateId }); void utils.studyCatalog.adminApplications.invalidate(); };
  return (
    <section className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 shadow-sm" aria-labelledby="candidate360-study-title" data-testid="candidate360-study-applications">
      <h3 id="candidate360-study-title" className="flex items-center gap-2 font-black text-slate-950"><GraduationCap className="h-5 w-5 text-indigo-700" aria-hidden="true" />Candidatures études ({rows.length})</h3>
      <p className="mt-1 text-xs text-slate-600">Vérifiez les pièces avant le dépôt auprès de l'établissement. Chaque changement d'étape prévient le candidat dans son espace.</p>
      <ul className="mt-3 space-y-2">
        {rows.map((row) => <ApplicationRow key={row.id} sessionToken={sessionToken} row={row} onChanged={refresh} />)}
      </ul>
    </section>
  );
}
