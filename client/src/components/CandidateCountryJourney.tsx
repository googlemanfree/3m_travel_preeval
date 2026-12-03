import type { DossierProgress } from "@shared/dossierProgress";
import { useMemo, useState } from "react";
import { CheckCircle2, Circle, Download, ExternalLink, Eye, FileCheck2, FileDown, MapPinned, ListChecks, Loader2, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DocumentPreviewModal } from "@/components/DocumentPreviewModal";
import { PublishedGuideSummaryPanel } from "@/components/PublishedGuideSummaryPanel";
import { getEnrichedCandidateJourney, journeyStepIndex, type JourneyDocument } from "@shared/candidateJourneyCatalog";
import { buildDossierPhaseTransparency } from "@shared/dossierPhaseTransparency";
import { resourceLibraryPathForCountry } from "@shared/countryResourceCatalog";
import { OFFICIAL_SOURCE_CATALOG } from "@shared/officialSourceCatalog";
import { trpc } from "@/lib/trpc";
import { useToast } from "@/components/ui/use-toast";

type Props = {
  destination?: string | null;
  visaType?: string | null;
  procedureLabel?: string | null;
  dossierStatus?: string | null;
  evaluationStatus?: string | null;
  /** Visa ou programme et domaine choisis dans l'évaluation : les étapes s'y adaptent. */
  programId?: string | null;
  domainId?: string | null;
  evaluationClientConfirmed?: boolean;
  /** Avancement officiel déjà calculé par la page (même chiffre partout dans l'espace client). */
  officialProgress?: DossierProgress;
  /** Bilan PDF disponible (envoyé par l’agence) — active le bouton de confirmation. */
  bilanAvailable?: boolean;
  evaluationReportPdfUrl?: string | null;
  activationRequested?: boolean;
  paymentConfirmed?: boolean;
  documents?: Array<{ documentName?: string | null; documentType?: string | null; documentUrl?: string | null; verificationStatus?: string | null }>;
};

export function CandidateCountryJourney({ officialProgress, destination, visaType, procedureLabel, programId, domainId, dossierStatus, evaluationStatus, evaluationClientConfirmed, bilanAvailable = false, evaluationReportPdfUrl = null, activationRequested, paymentConfirmed, documents = [] }: Props) {
  const [previewDocument, setPreviewDocument] = useState<{ title: string; url: string; fileType: string } | null>(null);
  const [isPdfExporting, setIsPdfExporting] = useState(false);
  const { toast } = useToast();
  const checklistQuery = trpc.candidate.getProcedureChecklist.useQuery(undefined, { retry: false });
  const dossierQuery = trpc.candidate.getMyDossierData.useQuery(undefined, { retry: false });
  const trpcUtils = trpc.useUtils();
  const checklistMutation = trpc.candidate.updateProcedureChecklist.useMutation({
    onSuccess: async (result) => {
      toast({ title: "Checklist sauvegardée", description: result.message });
      await checklistQuery.refetch();
      await trpcUtils.candidate.getMyDossierData.invalidate();
    },
    onError: (error) => toast({ title: "Checklist non sauvegardée", description: error.message, variant: "destructive" }),
  });
  const confirmBilanMutation = trpc.candidate.confirmEvaluationReceipt.useMutation({
    onSuccess: async (result) => {
      toast({ title: "Bilan confirmé", description: result.message });
      await checklistQuery.refetch();
      await trpcUtils.candidate.getMyDossierData.invalidate();
      await trpcUtils.candidate.getClientDashboardSummary.invalidate();
    },
    onError: (error) => toast({ title: "Confirmation impossible", description: error.message, variant: "destructive" }),
  });
  const journey = getEnrichedCandidateJourney(destination, visaType, procedureLabel, programId, domainId);
  const signedBilanUrl = evaluationReportPdfUrl || dossierQuery.data?.data?.evaluationReportPdfUrl || null;
  const bilanReady = Boolean(
    bilanAvailable
    || dossierQuery.data?.data?.application?.evaluationDeliveryStatus === "sent"
    || signedBilanUrl,
  );
  const normalize = (value: string | null | undefined) => (value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const destinationKey = normalize(destination);
  const officialRecord = OFFICIAL_SOURCE_CATALOG[destinationKey];
  const currentIndex = journeyStepIndex(journey, dossierStatus, evaluationStatus, { evaluationClientConfirmed, activationRequested, paymentConfirmed });
  const normalizedDocument = (value: string | null | undefined) => normalize(value).replace(/document|piece|justificatif/g, "").trim();
  const documentsForStep = (stepDocuments: JourneyDocument[]) => documents.filter((document) => stepDocuments.some((expected) => {
    const expectedKey = normalizedDocument(expected.label);
    const actualKey = normalizedDocument(`${document.documentName || ""} ${document.documentType || ""}`);
    return expectedKey && (actualKey.includes(expectedKey) || expectedKey.includes(actualKey));
  }));
  const persistedStepIds = useMemo(() => new Set(checklistQuery.data?.data?.completedStepIds ?? []), [checklistQuery.data?.data?.completedStepIds]);
  const checklistCurrentIndex = checklistQuery.data?.data?.currentIndex ?? currentIndex;
  const completedIndex = Math.max(-1, currentIndex - 1);
  const checklistCompletedCount = Array.from(persistedStepIds).filter((stepId) => /^checklist-\d+$/.test(stepId)).length;
  const officialCompletedCount = Math.max(0, currentIndex);
  const completedStepCount = Math.min(journey.steps.length, Math.max(officialCompletedCount, checklistCompletedCount));
  // Un seul pourcentage pour tout l'espace client : l'avancement officiel (étapes validées par l'agence). Les cases cochées de la checklist personnelle ne le modifient pas.
  const progress = officialProgress && !officialProgress.refused ? officialProgress.percent : journey.steps.length ? Math.round((completedStepCount / journey.steps.length) * 100) : 0;
  const shownStepCount = officialProgress && !officialProgress.refused && officialProgress.stepNumber !== null ? Math.max(0, officialProgress.stepNumber - 1) : completedStepCount;
  const shownStepTotal = officialProgress && !officialProgress.refused ? officialProgress.stepCount : journey.steps.length;
  const phase = buildDossierPhaseTransparency({ journey, completedStepCount });

  const downloadChecklistPdf = async () => {
    setIsPdfExporting(true);
    try {
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ unit: "mm", format: "a4" });
      const margin = 16;
      const contentWidth = 210 - margin * 2;
      let cursorY = 18;
      const safeText = (value: string | null | undefined, fallback = "Non renseigné") => value?.trim() || fallback;
      const addWrapped = (text: string, x: number, y: number, size = 10, color: [number, number, number] = [35, 45, 60]) => {
        pdf.setFontSize(size);
        pdf.setTextColor(...color);
        const lines = pdf.splitTextToSize(text, contentWidth - (x - margin));
        pdf.text(lines, x, y);
        return lines.length * (size * 0.45 + 1.5);
      };
      const ensureSpace = (height: number) => {
        if (cursorY + height > 278) {
          pdf.addPage();
          cursorY = 18;
        }
      };

      pdf.setFillColor(9, 42, 83);
      pdf.rect(0, 0, 210, 38, "F");
      pdf.setFontSize(18);
      pdf.setTextColor(255, 255, 255);
      pdf.text("3M TRAVEL AGENCY", margin, 17);
      pdf.setFontSize(10);
      pdf.text("Checklist et avancement de votre procédure", margin, 26);
      cursorY = 50;
      pdf.setFontSize(15);
      pdf.setTextColor(9, 42, 83);
      pdf.text(safeText(journey.title, "Parcours synchronisé"), margin, cursorY);
      cursorY += 9;
      cursorY += addWrapped(`Destination : ${safeText(destination)} · Procédure : ${safeText(visaType || procedureLabel)}`, margin, cursorY, 10);
      cursorY += 3;
      pdf.setFillColor(226, 232, 240);
      pdf.roundedRect(margin, cursorY, contentWidth, 8, 2, 2, "F");
      pdf.setFillColor(29, 78, 216);
      pdf.roundedRect(margin, cursorY, contentWidth * (progress / 100), 8, 2, 2, "F");
      cursorY += 15;
      pdf.setFontSize(11);
      pdf.setTextColor(9, 42, 83);
      pdf.text(`Avancement global : ${progress}% (${shownStepCount}/${shownStepTotal} étapes terminées)`, margin, cursorY);
      cursorY += 10;

      journey.steps.forEach((item, index) => {
        const isComplete = index < completedIndex || persistedStepIds.has(`checklist-${index}`);
        const isCurrent = index === currentIndex;
        const status = isComplete ? "Validée" : isCurrent ? "En cours" : "À venir";
        const statusColor: [number, number, number] = isComplete ? [22, 101, 52] : isCurrent ? [146, 64, 14] : [71, 85, 105];
        const descriptionLines = pdf.splitTextToSize(`${index + 1}. ${item.label} — ${item.description}`, contentWidth - 8);
        const required = item.requiredInputs.length ? `À prévoir : ${item.requiredInputs.join(", ")}` : "Aucun élément complémentaire indiqué";
        const requiredLines = pdf.splitTextToSize(required, contentWidth - 8);
        const blockHeight = 12 + (descriptionLines.length + requiredLines.length) * 5;
        ensureSpace(blockHeight);
        pdf.setDrawColor(203, 213, 225);
        pdf.setFillColor(isComplete ? 240 : isCurrent ? 255 : 248, isComplete ? 253 : isCurrent ? 247 : 250, isComplete ? 244 : isCurrent ? 237 : 252);
        pdf.roundedRect(margin, cursorY, contentWidth, blockHeight - 2, 2, 2, "FD");
        pdf.setFontSize(10);
        pdf.setTextColor(...statusColor);
        pdf.text(status, 210 - margin - pdf.getTextWidth(status), cursorY + 7);
        pdf.setFontSize(10);
        pdf.setTextColor(25, 35, 50);
        pdf.text(descriptionLines, margin + 4, cursorY + 7);
        pdf.setFontSize(8.5);
        pdf.setTextColor(71, 85, 105);
        pdf.text(requiredLines, margin + 4, cursorY + 7 + descriptionLines.length * 5);
        cursorY += blockHeight + 4;
      });

      ensureSpace(20);
      pdf.setDrawColor(226, 232, 240);
      pdf.line(margin, cursorY, 210 - margin, cursorY);
      cursorY += 7;
      addWrapped("Ce document est un récapitulatif de suivi. Les exigences et décisions officielles doivent toujours être vérifiées auprès des autorités compétentes.", margin, cursorY, 8, [71, 85, 105]);
      const filename = `checklist-${safeText(destination, "procedure").toLowerCase().replace(/[^a-z0-9]+/gi, "-")}.pdf`;
      pdf.save(filename);
      toast({ title: "Checklist téléchargée", description: "Votre checklist et son avancement ont été exportés au format PDF." });
    } catch (error) {
      console.error("Erreur lors de l’export PDF de la checklist", error);
      toast({ title: "Export PDF indisponible", description: "La checklist n’a pas pu être téléchargée. Réessayez dans quelques instants.", variant: "destructive" });
    } finally {
      setIsPdfExporting(false);
    }
  };

  return (
    <Card className="border-blue-100 bg-white shadow-sm" aria-labelledby="candidate-country-journey-title">
      <DocumentPreviewModal
        isOpen={Boolean(previewDocument)}
        onClose={() => setPreviewDocument(null)}
        documentTitle={previewDocument?.title || ""}
        documentUrl={previewDocument?.url || ""}
        fileType={previewDocument?.fileType || ""}
      />
      <CardHeader className="border-b border-blue-50 bg-gradient-to-r from-blue-950 to-blue-800 text-white">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-blue-200"><MapPinned className="h-4 w-4" aria-hidden="true" />Parcours synchronisé</p>
            <CardTitle id="candidate-country-journey-title" className="mt-2 text-xl text-white">{journey.title}</CardTitle>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">
              Affichage propre à <strong className="text-white">{phase.country}</strong> ·{" "}
              <strong className="text-white">{phase.visaLabel}</strong> — même parcours que celui suivi par l’administration, avec transparence sur l’étape en cours.
            </p>
            <div className="mt-3 flex flex-wrap gap-2" data-testid="client-phase-badges">
              <Badge className="bg-amber-400 text-slate-950 hover:bg-amber-400">{phase.phaseLabel}</Badge>
              {phase.currentStepLabel ? (
                <Badge className="bg-white/15 text-white hover:bg-white/15">En cours : {phase.currentStepLabel}</Badge>
              ) : null}
            </div>
          </div>
          <Badge className="bg-white/15 text-white hover:bg-white/15">{progress}% d’avancement</Badge>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-label="Avancement du parcours" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><div className="h-full rounded-full bg-amber-300" style={{ width: `${progress}%` }} /></div>
        {(journey.publishedGuide?.summaryOverview || journey.publishedGuide?.pdfUrl || resourceLibraryPathForCountry(destination || phase.country)) ? (
          <div className="mt-4" data-testid="client-published-guide">
            <PublishedGuideSummaryPanel
              tone="client"
              headline={journey.publishedGuide?.summaryHeadline || journey.publishedGuide?.programLabel}
              overview={journey.publishedGuide?.summaryOverview}
              stepHighlights={journey.publishedGuide?.summaryStepHighlights}
              programLabel={journey.publishedGuide?.programLabel}
              pdfUrl={journey.publishedGuide?.pdfUrl}
              pdfTitle={journey.publishedGuide?.title}
              officialPortalUrl={journey.publishedGuide?.officialPortalUrl}
              officialPortalLabel={journey.publishedGuide?.officialPortalLabel}
              resourceLibraryHref={resourceLibraryPathForCountry(destination || phase.country)}
              resourceLibraryLabel={`Guides ${phase.country || destination || "pays"}`}
            />
          </div>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4 p-5">
        {journey.steps[currentIndex]?.id === "candidate_confirmation" && !evaluationClientConfirmed ? (
          <section
            className="rounded-xl border border-amber-300 bg-amber-50 p-4"
            aria-labelledby="confirm-bilan-title"
            data-testid="candidate-confirm-bilan"
          >
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h3 id="confirm-bilan-title" className="font-bold text-amber-950">Confirmez la réception du bilan</h3>
                <p className="mt-1 text-sm leading-6 text-amber-900">
                  Après lecture du bilan d’évaluation, confirmez que vous l’avez reçu et compris. C’est une étape réservée au candidat — elle débloque ensuite le paiement des frais d’ouverture.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {signedBilanUrl ? (
                    <Button asChild type="button" variant="outline" className="border-amber-300 bg-white text-amber-950 hover:bg-amber-100">
                      <a href={signedBilanUrl} target="_blank" rel="noreferrer">
                        <FileDown className="mr-2 h-4 w-4" aria-hidden="true" />
                        Ouvrir le bilan PDF
                      </a>
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    className="bg-amber-700 text-white hover:bg-amber-800"
                    disabled={!bilanReady || confirmBilanMutation.isPending}
                    onClick={() => confirmBilanMutation.mutate()}
                    data-testid="confirm-bilan-button"
                  >
                    {confirmBilanMutation.isPending ? (
                      <><Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />Confirmation…</>
                    ) : (
                      <><ShieldCheck className="mr-2 h-4 w-4" aria-hidden="true" />Je confirme avoir reçu et compris le bilan</>
                    )}
                  </Button>
                </div>
                {!bilanReady ? (
                  <p className="mt-2 text-xs font-medium text-amber-800">Le bilan PDF n’est pas encore disponible. Dès que l’agence l’envoie, ce bouton s’active.</p>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}
        {evaluationClientConfirmed ? (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" data-testid="candidate-bilan-confirmed">
            Bilan confirmé. Vous pouvez poursuivre vers le paiement des frais d’ouverture lorsque l’agence le demande.
          </p>
        ) : null}
        <section className="rounded-xl border border-blue-100 bg-blue-50/60 p-4" aria-labelledby="procedure-checklist-title">
          <div className="mb-4 rounded-lg border border-blue-200 bg-white/80 p-3" aria-labelledby="checklist-progress-title" data-testid="client-phase-meters">
            <div className="flex flex-wrap items-center justify-between gap-2"><p id="checklist-progress-title" className="text-xs font-black uppercase tracking-[0.12em] text-blue-950">Progression du parcours</p><p className="text-sm font-black text-blue-900">{progress}% <span className="font-medium text-slate-600">({shownStepCount}/{shownStepTotal} étapes terminées)</span></p></div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-blue-100" role="progressbar" aria-label={`Pourcentage d’accomplissement du parcours : ${progress}%`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><div className="h-full rounded-full bg-blue-700 transition-[width] duration-300" style={{ width: `${progress}%` }} /></div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">Phase agence 3M : {phase.agencyDone}/{phase.agencyTotal}</p>
              <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-900">Phase {phase.country} / {phase.visaLabel} : {phase.countryDone}/{phase.countryTotal}</p>
            </div>
            {phase.nextStepLabel ? (
              <p className="mt-2 text-xs leading-5 text-slate-600">Prochaine étape : <strong className="text-slate-900">{phase.nextStepLabel}</strong>. Le pourcentage combine l’avancement officiel et votre checklist.</p>
            ) : (
              <p className="mt-2 text-xs leading-5 text-slate-600">Le pourcentage combine l’avancement officiel du dossier et les étapes que vous avez cochées dans votre checklist.</p>
            )}
          </div>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2"><ListChecks className="mt-0.5 h-5 w-5 shrink-0 text-blue-800" aria-hidden="true" /><div><h3 id="procedure-checklist-title" className="font-bold text-blue-950">Ma checklist de procédure</h3><p className="mt-1 text-sm leading-5 text-blue-900">Cochez uniquement les actions que vous avez personnellement vérifiées. Les étapes à venir restent verrouillées jusqu’à la validation du dossier.</p></div></div>
            <button type="button" onClick={downloadChecklistPdf} disabled={isPdfExporting || !journey.steps.length} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-bold text-blue-800 shadow-sm transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto" aria-label="Télécharger ma checklist et l’avancement au format PDF">
              {isPdfExporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileDown className="h-4 w-4" aria-hidden="true" />}
              {isPdfExporting ? "Préparation du PDF…" : "Télécharger en PDF"}
            </button>
            {checklistQuery.isFetching && <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-label="Mise à jour de la checklist" />}
          </div>
          {checklistQuery.isError && <p className="mt-3 text-xs font-semibold text-amber-800">Le suivi personnel n’est pas disponible pour le moment ; la progression officielle du dossier reste affichée.</p>}
        </section>
        <ol className="space-y-3" aria-label={`Étapes ${journey.title}`}>
          {journey.steps.map((item, index) => {
            const isComplete = index < completedIndex;
            const isCurrent = index === currentIndex;
            const checklistStepId = `checklist-${index}`;
            const isChecklistComplete = persistedStepIds.has(checklistStepId);
            const canCheck = index <= checklistCurrentIndex;
            return <li key={item.id} title={isComplete ? "Cette étape est validée." : isCurrent ? "Cette étape est en cours : suivez l’action et les documents indiqués." : "Cette étape sera disponible après validation des étapes précédentes."} aria-label={`${index + 1}. ${item.label}. ${isComplete ? "Étape validée" : isCurrent ? "Action à réaliser maintenant" : "Étape à venir"}`} className={`rounded-xl border p-4 ${isCurrent ? "border-amber-300 bg-amber-50" : isComplete ? "border-emerald-200 bg-emerald-50/60" : "border-slate-200 bg-slate-50/60"}`}>
              <div className="flex items-start gap-3">
                {isComplete ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-label="Étape validée" /> : isCurrent ? <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-label="Étape en cours" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" aria-label="Étape à venir" />}
                <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-slate-950">{index + 1}. {item.label}</h3><div className="flex flex-wrap items-center gap-2">{isCurrent && <Badge className="bg-amber-700 text-white">Étape actuelle</Badge>}{isComplete && <Badge className="bg-emerald-700 text-white">Validée</Badge>}{canCheck && <label className="inline-flex min-h-8 items-center gap-2 rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-blue-900 ring-1 ring-blue-200"><input type="checkbox" checked={isChecklistComplete} disabled={checklistMutation.isPending || checklistQuery.isError} onChange={(event) => checklistMutation.mutate({ stepId: checklistStepId, checked: event.target.checked })} className="h-4 w-4 rounded border-blue-300 text-blue-700 focus:ring-blue-500" aria-label={`${isChecklistComplete ? "Retirer" : "Cocher"} ${item.label} dans ma checklist`} />{isChecklistComplete ? "Fait" : "Je l’ai vérifiée"}</label>}</div></div><p className="mt-1 text-sm leading-6 text-slate-700">{item.description}</p><div className="mt-2 flex flex-wrap gap-1.5">{item.requiredInputs.map((input) => <span key={input} className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200">{input}</span>)}</div><div className="mt-3 rounded-lg border border-slate-200 bg-white/80 p-3"><p className="text-xs font-bold uppercase tracking-wide text-slate-600">Documents de cette étape</p><div className="mt-2 space-y-1.5">{item.documents.map((document) => { const uploaded = documentsForStep(item.documents).find((candidate) => normalizedDocument(`${candidate.documentName || ""} ${candidate.documentType || ""}`).includes(normalizedDocument(document.label))); return <div key={document.id} className="flex items-center justify-between gap-2 text-xs"><span className="font-medium text-slate-700">{document.label}</span>{uploaded?.documentUrl ? <span className="inline-flex items-center gap-1"><button type="button" onClick={() => setPreviewDocument({ title: uploaded.documentName || document.label, url: uploaded.documentUrl!, fileType: uploaded.documentType || "" })} className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 py-1 font-semibold text-blue-700 underline underline-offset-2 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" title={`Prévisualiser ${uploaded.documentName || document.label}`} aria-label={`Prévisualiser ${uploaded.documentName || document.label}`}><Eye className="h-3.5 w-3.5" aria-hidden="true" />Aperçu</button><a href={uploaded.documentUrl} download={uploaded.documentName || document.label} target="_blank" rel="noreferrer" className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 py-1 font-semibold text-emerald-700 underline underline-offset-2 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500" title={`Télécharger ${uploaded.documentName || document.label}`} aria-label={`Télécharger ${uploaded.documentName || document.label}`}><Download className="h-3.5 w-3.5" aria-hidden="true" />Télécharger</a></span> : <span className="text-amber-700" title={`Document requis : ${document.label}. À préparer avant cette étape.`}>À préparer</span>}</div>; })}</div></div>{officialRecord?.sources.length ? <div className="mt-3 space-y-1.5"><p className="text-xs font-semibold text-slate-600">Sources institutionnelles ({officialRecord?.verificationStatus === "verified" ? "vérifiées" : "à contrôler"})</p>{officialRecord.sources.slice(0, 4).map((source) => <a key={source.url} className="flex items-start gap-1.5 text-xs font-semibold text-blue-700 underline underline-offset-2" href={source.url} target="_blank" rel="noreferrer"><span className="min-w-0 flex-1">{source.label}</span><ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /></a>)}</div> : item.sourceUrl ? <a className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 underline underline-offset-2" href={item.sourceUrl} target="_blank" rel="noreferrer">Source officielle à consulter <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a> : <p className="mt-3 text-xs font-semibold text-amber-800">Source institutionnelle à vérifier avant toute démarche.</p>}</div>
              </div>
            </li>;
          })}
        </ol>
        <p className="border-t border-slate-200 pt-4 text-xs leading-5 text-slate-600">{journey.disclaimer}</p>
      </CardContent>
    </Card>
  );
}
