import { useMemo } from "react";
import { FileCheck2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { summarizeCountryProcedureChecklist } from "@shared/countryProcedureChecklist";
import { CANDIDATE_SYNTHESIS_VALIDATED, buildCandidateSynthesis, candidateViewOf } from "@shared/candidateSynthesis";

type Props = {
  destination?: string | null;
  projectType?: string | null;
  procedureLabel?: string | null;
  projectDetails?: Record<string, unknown> | null;
  columns?: Record<string, string>;
  documents: Array<{ documentType?: string | null; documentName?: string | null; verificationStatus?: string | null; status?: string | null }>;
};

/**
 * « Où en est mon dossier » côté candidat : pièces reçues, à fournir, à mettre à jour, informations à compléter.
 * Reste masqué tant que CANDIDATE_SYNTHESIS_VALIDATED est faux (formulations à valider par la direction avant publication).
 * Aucune appréciation interne ni point de vigilance : seulement l'état des pièces et des informations.
 */
export function CandidateSynthesisCard({ destination, projectType, procedureLabel, projectDetails, columns, documents }: Props) {
  const view = useMemo(() => {
    if (!CANDIDATE_SYNTHESIS_VALIDATED || !destination) return null;
    const checklist = summarizeCountryProcedureChecklist({
      destination,
      procedureType: procedureLabel ?? projectType ?? null,
      documents,
      programId: typeof projectDetails?.programId === "string" ? projectDetails.programId : null,
      domainId: typeof projectDetails?.domainId === "string" ? projectDetails.domainId : null,
    });
    return candidateViewOf(buildCandidateSynthesis({
      now: new Date(), candidate: {}, destination, visaType: null, procedureLabel: procedureLabel ?? null, projectType: projectType ?? null,
      details: projectDetails ?? null, columns: columns ?? {}, checklist, documents, officialSources: [],
    }));
  }, [destination, projectType, procedureLabel, projectDetails, columns, documents]);
  if (!view) return null;
  return (
    <Card className="p-4" data-testid="candidate-synthesis-card">
      <h3 className="flex items-center gap-2 text-base font-bold text-slate-900"><FileCheck2 className="h-4 w-4 text-blue-700" aria-hidden="true" /> {view.headline}</h3>
      <div className="mt-2 space-y-1.5 text-sm text-slate-700">
        {view.received.length > 0 && <p><span className="font-semibold">Pièces reçues :</span> {view.received.join(", ")}.</p>}
        {view.toProvide.length > 0 && <p><span className="font-semibold">Pièces à fournir :</span> {view.toProvide.map((item) => item.label).join(", ")}.</p>}
        {view.toUpdate.length > 0 && <p><span className="font-semibold">À mettre à jour :</span> {view.toUpdate.join(", ")}.</p>}
        {view.infoToComplete.length > 0 && <p><span className="font-semibold">Informations à compléter :</span> {view.infoToComplete.join(", ")}.</p>}
        <p><span className="font-semibold">Prochaine étape :</span> {view.nextStep}</p>
      </div>
      <p className="mt-2 text-xs text-slate-500">{view.disclaimer}</p>
    </Card>
  );
}
