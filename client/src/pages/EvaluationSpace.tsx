import ClientSpaceMore from "@/components/ClientSpaceMore";
import { setPageSeo } from "@/lib/pageSeo";
import ProcedureToConfirmNotice from "@/components/ProcedureToConfirmNotice";
import { isWorkProcedure } from "@shared/procedureVocabulary";
import ClientAgencyEvaluationsCard from "@/components/ClientAgencyEvaluationsCard";
import ClientProcedureCircuitCard from "@/components/ClientProcedureCircuitCard";
import { resolveProcedureKind } from "@shared/procedureKind";
import { scrollBehavior } from "@/lib/motion";
import React, { useState, useEffect, useRef } from "react";
import { useLocation, useSearch } from "wouter";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { agreementSignedCopyText } from "@/lib/agreementSignedCopy";
import { formatDestinationLabel } from "@shared/dossierStages";
import {
  ClipboardList,
  CheckCircle2,
  AlertCircle,
  Clock,
  Download,
  Loader2,
  ChevronRight,
  TrendingUp,
  FileText,
  Plane,
  FolderOpen,
  User,
  MessageSquare,
  ShieldCheck,
  RefreshCw,
  Bell,
  Building2,
  MessageCircle,
  Camera,
} from "lucide-react";
import ClientAdvisorWhatsApp, { clientAdvisorWhatsAppHref } from "@/components/ClientAdvisorWhatsApp";
import { COMPANY_CONTACTS } from "@/lib/companyContacts";
import { INITIAL_AGREEMENT_PROTOCOL } from "@shared/agreementProtocolContent";
import { normalizePublicEvaluationProject } from "@shared/evaluationFormRequirements";
import { useCandidateAuth } from "@/hooks/useCandidateAuth";
import ClientSpaceNavigation from "@/components/ClientSpaceNavigation";
import ClientMessagesPanel from "@/components/ClientMessagesPanel";
import ClientProfilePanel from "@/components/ClientProfilePanel";
import { ProfileCompletionBar } from "@/components/ProfileCompletionBar";
import CandidateAvatar from "@/components/CandidateAvatar";
import DossierProgressTimeline from "@/components/DossierProgressTimeline";
import AgencyDocumentsPanel, { type AgencyDocumentView } from "@/components/AgencyDocumentsPanel";
import { clientStatusLabel, describeDossierProgress, dossierJourneyStepLabels } from "@shared/dossierProgress";
import ClientPhaseGauge from "@/components/ClientPhaseGauge";
import { accountReference, isUnspecifiedDestination } from "@shared/caseReference";
import { CandidateSynthesisCard } from "@/components/CandidateSynthesisCard";
import DossierDocumentChecklist, { buildRequirementOptions, summarizeChecklist } from "@/components/DossierDocumentChecklist";
import { DocumentClarificationHistoryPanel } from "@/components/DocumentClarificationHistoryPanel";
import { DocumentUploader } from "@/components/DocumentUploader";
import { DocumentExplorer } from "@/components/DocumentExplorer";
import { AureolAssistantChat } from "@/components/AureolAssistantChat";
import SavedDestinationComparisonsPanel from "@/components/SavedDestinationComparisonsPanel";
import EvaluationHistoryPanel from "@/components/EvaluationHistoryPanel";
import ClientAppointmentRequest from "@/components/ClientAppointmentRequest";
import SignatureCanvas from "@/components/SignatureCanvas";
import { CandidateCountryJourney } from "@/components/CandidateCountryJourney";
import { ClientProgramPlan } from "@/components/ClientProgramPlan";
import CandidateEvaluationStatus from "@/components/CandidateEvaluationStatus";
import { SignableDocumentsPanel } from "@/components/SignableDocumentsPanel";
import { ClientOpportunities } from "@/components/ClientOpportunities";
import { CandidateStudyApplications } from "@/components/CandidateStudyApplications";
import { ClientRemoteSupport } from "@/components/ClientRemoteSupport";
import { ClientCaseHero } from "@/components/ClientCaseHero";
import { ClientAgenda } from "@/components/ClientAgenda";
import { ClientTimeline } from "@/components/ClientTimeline";
import { ClientAccount } from "@/components/ClientAccount";
import { ClientReceipts } from "@/components/ClientReceipts";
import NextStepCard from "@/components/NextStepCard";
import DossierProcessingCard from "@/components/DossierProcessingCard";
import DossierPaymentCard from "@/components/DossierPaymentCard";
import ClientPaymentStatusTable from "@/components/ClientPaymentStatusTable";
import ClientDossierStepAlert from "@/components/ClientDossierStepAlert";
import ClientUploadedDocumentsStatus from "@/components/ClientUploadedDocumentsStatus";
import ClientPhaseGuide from "@/components/ClientPhaseGuide";
import WelcomeJourneyCard from "@/components/WelcomeJourneyCard";
import MyFlightRequestsCard from "@/components/MyFlightRequestsCard";
import PrivacyDataCard from "@/components/PrivacyDataCard";
import NativePushCard from "@/components/NativePushCard";
import FlightAfterVisaCard from "@/components/FlightAfterVisaCard";
import { ReviewInviteCard } from "@/components/ReviewInviteCard";
import { PlacementConsentCard } from "@/components/PlacementConsentCard";
import { CvthequePresenceCard } from "@/components/CvthequePresenceCard";
import { CandidateOpportunitiesCard } from "@/components/CandidateOpportunitiesCard";
import { SelectableProfileCard } from "@/components/SelectableProfileCard";
import { CandidatePlacementSummaryCard } from "@/components/CandidatePlacementSummaryCard";
import SubmitReview from "@/pages/SubmitReview";
import CaseDocumentsPanel, { agencyDepositedDocuments, allCaseDocuments } from "@/components/CaseDocumentsPanel";
import { downloadHrefFor } from "@shared/storedFileUrl";
import ClientNotificationsInbox from "@/components/ClientNotificationsInbox";
import { checklistLines, pickActiveCaseRequirements } from "@/lib/documentChecklist";
import { EVALUATION_ANCHOR_ID, computeNextStep, type NextStep } from "@/lib/nextStep";
import { SentBilanViewer } from "@/components/SentBilanViewer";
import { CLIENT_SPACE_SUMMARY_POLL_MS, buildClientSpaceSnapshot, clientSpacePolling, diffClientSpace, limitAnnouncements, mergeClientSpaceSnapshots, type ClientSpaceSnapshot } from "@/lib/clientSpaceSync";
import { SECONDARY_PROJECT_OPTIONS, procedureLabelForDossier, secondaryDossierEvaluationPath, type SecondaryProjectType } from "@shared/clientMultiDossier";

import { clientDossierStatusSummary, type ClientDossierStatusSummary } from "@shared/clientDossierSummary";
import { displayPersonName } from "@shared/personName";
import ProcedureMilestoneTrack from "@/components/ProcedureMilestoneTrack";
export { clientDossierStatusSummary, type ClientDossierStatusSummary };

export default function EvaluationSpace() {
  const [location, setLocation] = useLocation();
  // Titre de l'onglet : sans cela, « Connexion | … » (page précédente) restait affiché dans Mon espace.
  useEffect(() => {
    setPageSeo({ title: "Mon espace | 3M TRAVEL AGENCY", description: "Espace privé de suivi de votre dossier, de vos pièces, de vos rendez-vous et de vos messages avec 3M TRAVEL AGENCY." });
  }, []);
  // useLocation() de wouter ne renvoie que le chemin : sans useSearch(), les liens « /mon-espace?section=… » (e-mails, cloche) ouvraient toujours la vue d’ensemble.
  const search = useSearch();
  const searchParams = new URLSearchParams(search);
  const section = searchParams.get("section") || "overview";
  const validSections = ["overview", "dossier", "signatures", "documents", "notifications", "profile", "messages"] as const;
  type ClientSection = (typeof validSections)[number];
  const { candidate, isAuthenticated, logout } = useCandidateAuth();
  const trpcUtils = trpc.useUtils();
  const documentMarks = trpc.candidate.getMyDocumentMarks.useQuery(undefined, { staleTime: 60_000 });
  const documentFolders = trpc.candidate.getMyDocumentFolders.useQuery(undefined, { staleTime: 60_000 });
  const moveDocumentFolder = trpc.candidate.setMyDocumentFolder.useMutation({ onSuccess: () => { void trpcUtils.candidate.getMyDocumentFolders.invalidate(); } });
  const [replacing, setReplacing] = useState<{ name: string; comment: string | null } | null>(null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const initialSection = validSections.includes(section as ClientSection) ? (section as ClientSection) : "overview";
  const [activeTab, setActiveTab] = useState<ClientSection>(initialSection);
  const [clarificationDocument, setClarificationDocument] = useState<string | null>(null);
  const [clarificationDetails, setClarificationDetails] = useState("");
  const [uploadClarification, setUploadClarification] = useState<{ id: number; documentLabel: string } | null>(null);
  const [stepAdvanceAlert, setStepAdvanceAlert] = useState<import("@/lib/clientSpaceSync").ClientSpaceChange | null>(null);
  const seenAnsweredClarificationIds = useRef<Set<number> | null>(null);

  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [agreementSignatureName, setAgreementSignatureName] = useState("");
  const [agreementSignatureDataUrl, setAgreementSignatureDataUrl] = useState<string | null>(null);
  const [agreementPreviewOpen, setAgreementPreviewOpen] = useState(false);
  const [agreementPreviewConfirmed, setAgreementPreviewConfirmed] = useState(false);
  const [protocolTwoAccepted, setProtocolTwoAccepted] = useState(false);
  const [protocolTwoSignatureName, setProtocolTwoSignatureName] = useState("");
  const [protocolTwoSignatureDataUrl, setProtocolTwoSignatureDataUrl] = useState<string | null>(null);
  const [protocolTwoFormula, setProtocolTwoFormula] = useState<"integral" | "echelonne" | "garanti" | "">("");

  // Un candidat peut ouvrir plusieurs dossiers en ligne pour des projets différents (ex. Études puis
  // Travail) : ce choix sélectionne lequel afficher. null = comportement par défaut du serveur (le
  // dossier payé, sinon le plus récent).
  const [selectedDossierNumber, setSelectedDossierNumber] = useState<string | null>(null);
  const setActiveDossierMutation = trpc.candidate.setActiveDossier.useMutation({
    onSuccess: async (result) => {
      setSelectedDossierNumber(result.activeDossierNumber);
      await trpcUtils.candidate.getClientDashboardSummary.invalidate();
      toast.success("Dossier actif mis à jour", {
        description: `${result.activeDossierNumber} est maintenant le dossier traité (espace client et administration).`,
      });
    },
    onError: (activateError) => toast.error(activateError.message || "Impossible d’activer ce dossier."),
  });
  const activateDossier = (dossierNumber: string | null | undefined) => {
    if (!dossierNumber) return;
    const current =
      selectedDossierNumber
      || (dashboardData as { activeTreatmentDossierNumber?: string | null } | undefined)?.activeTreatmentDossierNumber
      || null;
    setSelectedDossierNumber(dossierNumber);
    if (current === dossierNumber) return;
    setActiveDossierMutation.mutate({ dossierNumber });
  };
  const [secondaryDossierOpen, setSecondaryDossierOpen] = useState(false);
  const [secondaryProject, setSecondaryProject] = useState<SecondaryProjectType>("etudes");
  const [secondaryDestination, setSecondaryDestination] = useState("");

  // Requête unique pour le résumé complet du tableau de bord client
  // Les données que l'administrateur fait évoluer se rafraîchissent seules (onglet visible) : voir clientSpaceSync.
  const { data: dashboardData, dataUpdatedAt: dashboardUpdatedAt, isLoading, isFetching, isError, error, refetch } = trpc.candidate.getClientDashboardSummary.useQuery(
    selectedDossierNumber ? { selectedDossierNumber } : undefined,
    {
      enabled: isAuthenticated,
      ...clientSpacePolling(CLIENT_SPACE_SUMMARY_POLL_MS),
      retry: 3,
      retryDelay: 1000,
    }
  );
  // Évaluation à validation administrateur : avis d’attente, demandes de complément puis rapport PUBLIÉ (jamais de brouillon).
  const structuredEvaluationQuery = trpc.evaluationValidation.myEvaluation.useQuery(undefined, { enabled: isAuthenticated, ...clientSpacePolling(), retry: 1 });
  const structuredEvaluation = structuredEvaluationQuery.data;
  // Passeport expiré ou trop court (date saisie par l'équipe) : devient la prochaine action affichée.
  const passportValidityQuery = trpc.clientSpace.myPassportValidity.useQuery(undefined, { enabled: isAuthenticated, ...clientSpacePolling(), retry: false });
  // Les hooks doivent rester inconditionnels : la section dossier réutilise ce résultat sans remonter d’erreur de rendu.
  const evisaEmail = dashboardData?.candidate?.email ?? "";
  const { data: evisaReqs } = trpc.evisa.getMyEvisaRequests.useQuery(
    undefined,
    { enabled: isAuthenticated && Boolean(evisaEmail), ...clientSpacePolling(), retry: 1 },
  );
  const { data: caseTrackingData, dataUpdatedAt: caseTrackingUpdatedAt, refetch: refetchCaseTracking } = trpc.caseTracking.getMyCases.useQuery(undefined, {
    enabled: isAuthenticated,
    ...clientSpacePolling(),
    retry: 2,
  });
  const { data: insuranceRequests } = trpc.caseTracking.getMyInsuranceRequests.useQuery(undefined, {
    enabled: isAuthenticated,
    ...clientSpacePolling(),
    retry: false,
  });
  const { data: digitalRequests } = trpc.caseTracking.getMyDigitalRequests.useQuery(undefined, {
    enabled: isAuthenticated,
    ...clientSpacePolling(),
    retry: false,
  });
  const { data: consultationRequests } = trpc.consultationRequest.getMyConsultations.useQuery(undefined, {
    enabled: isAuthenticated,
    ...clientSpacePolling(),
    retry: false,
  });
  const { data: translationRequests } = trpc.translation.getMyRequests.useQuery(undefined, {
    enabled: isAuthenticated,
    ...clientSpacePolling(),
    retry: false,
  });
  const downloadCaseDocument = async (documentId: number) => {
    try {
      const result = await trpcUtils.caseTracking.downloadMyDocument.fetch({ documentId });
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch {
      toast.error("Document indisponible pour le moment.");
    }
  };
  const downloadInsuranceCoupon = async (id: number) => {
    try {
      const result = await trpcUtils.caseTracking.downloadMyInsuranceCoupon.fetch({ insuranceRequestId: id });
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch {
      toast.error("Coupon indisponible pour le moment.");
    }
  };
  const downloadInsuranceAttestation = async (id: number) => {
    try {
      const result = await trpcUtils.caseTracking.downloadMyInsuranceAttestation.fetch({ insuranceRequestId: id });
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch {
      toast.error("Attestation indisponible pour le moment.");
    }
  };
  const { data: documentClarifications = [] } = trpc.candidate.getDocumentClarifications.useQuery(undefined, {
    enabled: isAuthenticated,
    ...clientSpacePolling(),
  });
  const [lastAgreementEmailSent, setLastAgreementEmailSent] = useState<boolean | null>(null);
  const signAgreementMutation = trpc.candidate.signAgreementProtocol.useMutation({
    onSuccess: (result) => {
      setLastAgreementEmailSent(typeof result.emailSent === "boolean" ? result.emailSent : null);
      const successMessage = result.message || (result.emailSent ? "Protocole d’accord signé. Un exemplaire PDF signé vous a été envoyé par e-mail." : "Protocole d’accord signé et archivé.");
      if (result.emailSent === false) toast.warning(successMessage); else toast.success(successMessage);
      void trpcUtils.candidate.getClientDashboardSummary.invalidate();
      setAgreementAccepted(false);
      setAgreementSignatureName("");
      setAgreementSignatureDataUrl(null);
      setAgreementPreviewOpen(false);
      setAgreementPreviewConfirmed(false);
    },
    onError: (signError) => toast.error(signError.message || "La signature n’a pas pu être enregistrée."),
  });
  const signSecondAgreementMutation = trpc.candidate.signSecondAgreementProtocol.useMutation({
    onSuccess: (result) => {
      toast.success(result.message || "Protocole N°02 signé.");
      void trpcUtils.candidate.getClientDashboardSummary.invalidate();
      setProtocolTwoAccepted(false);
      setProtocolTwoSignatureName("");
      setProtocolTwoSignatureDataUrl(null);
      setProtocolTwoFormula("");
    },
    onError: (signError) => toast.error(signError.message || "La signature du Protocole N°02 n’a pas pu être enregistrée."),
  });
  const clarificationMutation = trpc.candidate.requestDocumentClarification.useMutation({
    onSuccess: () => {
      toast.success("Votre demande de clarification a été transmise à l’agence.");
      setClarificationDocument(null);
      setClarificationDetails("");
      void Promise.all([
        trpcUtils.candidate.getClientDashboardSummary.invalidate(),
        trpcUtils.candidate.getDocumentClarifications.invalidate(),
      ]);
    },
    onError: (requestError) => {
      toast.error(requestError.message || "Votre demande n’a pas pu être envoyée. Réessayez dans quelques instants.");
    },
  });
  const sessionConfirmedInvalid = isError && /non authentifi|expir|invalid/i.test(error instanceof Error ? error.message : "");
  const [loadingTimeoutReached, setLoadingTimeoutReached] = useState(false);

  // Mot de passe provisoire donné par l'agence : le candidat choisit le sien avant d'utiliser son espace.
  useEffect(() => {
    try {
      if (localStorage.getItem("3m_candidate_must_change_password") === "1") setLocation("/changer-mot-de-passe");
    } catch { /* stockage indisponible */ }
  }, [setLocation]);

  useEffect(() => {
    const answered = documentClarifications.filter((item) => item.status === "answered" && typeof item.id === "number" && item.documentLabel?.trim());
    const currentIds = new Set(answered.map((item) => item.id as number));
    if (!seenAnsweredClarificationIds.current) {
      seenAnsweredClarificationIds.current = currentIds;
      return;
    }
    const freshAnswer = answered.find((item) => !seenAnsweredClarificationIds.current?.has(item.id as number));
    if (freshAnswer) {
      toast.info("Réponse reçue pour une pièce justificative", {
        description: `Une réponse est disponible pour « ${freshAnswer.documentLabel} » dans votre checklist.`,
        duration: 8_000,
      });
    }
    seenAnsweredClarificationIds.current = currentIds;
  }, [documentClarifications]);

  // Ce que l'équipe change côté back-office (état d'un dossier, pièce validée ou à corriger, évaluation publiée,
  // e-Visa, assurance, message) est annoncé au candidat ; la première lecture sert de référence, sans annonce.
  const previousSpaceSnapshot = useRef<ClientSpaceSnapshot | null>(null);
  useEffect(() => {
    const activeStatus = dashboardData?.candidate?.dossierStatus ?? dashboardData?.activeDossier?.dossierStatus;
    const activeNumber = dashboardData?.activeDossier?.dossierNumber ?? (dashboardData?.candidate as { dossierNumber?: string | null } | undefined)?.dossierNumber ?? null;
    const next = buildClientSpaceSnapshot({
      evaluation: structuredEvaluation,
      cases: caseTrackingData,
      insurance: insuranceRequests,
      evisa: evisaReqs,
      procedure: activeStatus
        ? { status: String(activeStatus), label: clientStatusLabel(String(activeStatus)), number: activeNumber ? String(activeNumber) : null }
        : undefined,
    });
    const changes = diffClientSpace(previousSpaceSnapshot.current, next);
    previousSpaceSnapshot.current = mergeClientSpaceSnapshots(previousSpaceSnapshot.current, next);
    const procedureChange = changes.find((change) => change.id.startsWith("procedure-") || change.id.startsWith("case-"));
    if (procedureChange) setStepAdvanceAlert(procedureChange);
    for (const change of limitAnnouncements(changes)) {
      const options = { id: change.id, description: change.description, duration: 8_000 };
      if (change.tone === "success") toast.success(change.title, options);
      else if (change.tone === "warning") toast.warning(change.title, options);
      else toast.info(change.title, options);
    }
  }, [structuredEvaluation, caseTrackingData, insuranceRequests, evisaReqs, dashboardData]);

  useEffect(() => {
    if (!isLoading) {
      setLoadingTimeoutReached(false);
      return;
    }
    const timeout = window.setTimeout(() => setLoadingTimeoutReached(true), 12_000);
    return () => window.clearTimeout(timeout);
  }, [isLoading]);

  // Aligne l’UI sur le dossier de traitement persisté (sync admin) au premier chargement.
  useEffect(() => {
    const persisted = (dashboardData as { activeTreatmentDossierNumber?: string | null } | undefined)?.activeTreatmentDossierNumber;
    if (!selectedDossierNumber && persisted) setSelectedDossierNumber(persisted);
  }, [dashboardData, selectedDossierNumber]);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    const [result, caseResult] = await Promise.all([refetch(), refetchCaseTracking()]);
    if (!result.error && !caseResult.error) setLastSyncedAt(Date.now());
    setTimeout(() => setIsRefreshing(false), 500);
  };

  // « Mise à jour à » suit la dernière lecture réussie, pas seulement un changement de contenu.
  const lastDataUpdate = Math.max(dashboardUpdatedAt || 0, caseTrackingUpdatedAt || 0);
  useEffect(() => {
    if (lastDataUpdate) setLastSyncedAt(lastDataUpdate);
  }, [lastDataUpdate]);

  useEffect(() => {
    if (searchParams.get("section")) {
      const s = searchParams.get("section") as ClientSection;
      if (validSections.includes(s)) {
        setActiveTab(s);
      }
    }
  }, [location, search]);

  if (!isAuthenticated) {
    return (
      <main className="min-h-screen bg-3m-paper p-4 flex items-center justify-center">
        <Card className="max-w-md w-full p-8 text-center shadow-xl">
          <div className="w-16 h-16 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-4 text-2xl font-bold">
            🔒
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Accès Restreint</h2>
          <p className="text-gray-600 mb-6 text-sm">
            Veuillez vous connecter à votre compte candidat pour accéder à votre tableau de bord unifié.
          </p>
          <div className="space-y-3">
            <Button
              onClick={() => setLocation("/login")}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3"
            >
              Se connecter
            </Button>
            <Button
              onClick={() => setLocation("/")}
              variant="outline"
              className="w-full"
            >
              Retour à l'accueil
            </Button>
          </div>
        </Card>
      </main>
    );
  }

  if (isLoading && !loadingTimeoutReached) {
    return (
      <main className="min-h-screen bg-3m-paper p-4 flex items-center justify-center" aria-busy="true" aria-live="polite">
        <Card className="w-full max-w-md p-8 text-center shadow-xl">
          <p className="carnet-wait__label mb-3">Mon espace · 3M TRAVEL</p>
          <h2 className="mb-1 text-xl font-bold text-gray-900">Chargement de votre tableau de bord...</h2>
          <p className="text-sm text-gray-500">Récupération sécurisée de vos dossiers, documents et messages.</p>
          {/* Série 32 : l'escale avance sur le trajet pointillé ; les lignes du carnet restent fixes (plus de rond bleu ni de pulsation). */}
          <div className="route-loader route-loader--on-light mx-auto mt-6 max-w-[14rem]" role="progressbar" aria-label="Chargement de votre espace" />
          <div className="carnet-wait-lines mt-6 text-left" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <p className="mt-5 text-xs text-slate-500">Si cela dure, un bouton de reprise apparaîtra automatiquement.</p>
        </Card>
      </main>
    );
  }

  if (isError || !dashboardData) {
    const errorMessage = error instanceof Error ? error.message : "La synchronisation de votre dossier n’a pas abouti.";
    return (
      <main className="min-h-screen bg-3m-paper p-4 flex items-center justify-center">
        <Card className="max-w-md w-full p-8 text-center shadow-xl">
          <AlertCircle className="w-12 h-12 text-amber-600 mx-auto mb-4" aria-hidden="true" />
          <h2 className="text-xl font-bold text-gray-900 mb-2">Votre espace ne répond pas encore</h2>
          <p className="text-gray-600 text-sm">Nous n’avons pas pu synchroniser les données de votre dossier. Vos informations restent conservées.</p>
          <p className="mt-3 rounded-lg bg-amber-50 p-3 text-left text-xs text-amber-900">{errorMessage}</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <Button onClick={() => { setLoadingTimeoutReached(false); void refetch(); }} className="bg-blue-600 hover:bg-blue-700"><RefreshCw className="mr-2 h-4 w-4" />Réessayer</Button>
            {sessionConfirmedInvalid ? <Button variant="outline" onClick={() => { logout(); setLocation("/login"); }}>Se reconnecter</Button> : <Button variant="outline" onClick={() => void refetch()}>Conserver ma session</Button>}
          </div>
          <Button variant="link" className="mt-3 text-sm" onClick={() => setLocation(`/mon-espace?section=messages`)}><MessageSquare className="mr-1 h-4 w-4" />Contacter l’agence</Button>
        </Card>
      </main>
    );
  }

  const { candidate: rawCProfile, activeDossier, onlineDossiers, favoriteFlights, evaluations, messages, candidateFiles, agencyDocuments, stats } = dashboardData;
  // Pièces jointes à l'évaluation gratuite : déjà transmises, elles comptent comme dépôts du candidat.
  const evaluationUploads = ((dashboardData as { evaluationUploads?: Array<Record<string, unknown>> }).evaluationUploads ?? []) as any[];
  const activeTreatmentDossierNumber =
    (dashboardData as { activeTreatmentDossierNumber?: string | null }).activeTreatmentDossierNumber
    || activeDossier?.dossierNumber
    || null;
  const activeAgencyDossier = (dashboardData as { activeAgencyDossier?: { dossierNumber?: string | null; paymentStatus?: string | null; initialPaymentStatus?: string | null; destination?: string | null; visaType?: string | null; status?: string | null; agreementSigned?: boolean; agreementSignedAt?: string | null; signedProtocolPdfUrl?: string | null } | null }).activeAgencyDossier ?? null;
  const signedProtocolDocument = (agencyDocuments as any[]).find((document) => /protocole|accord/i.test(`${document.documentName ?? ""} ${document.documentType ?? ""}`) && /sign/i.test(`${document.documentName ?? ""} ${document.uploadedByAdmin ?? ""} ${document.uploadedBy ?? ""}`))
    || (activeAgencyDossier?.signedProtocolPdfUrl
      ? { documentUrl: activeAgencyDossier.signedProtocolPdfUrl, documentName: `Protocole-accord-01-signe-${activeAgencyDossier.dossierNumber}.pdf` }
      : null);
  const officialClientDocuments = (agencyDocuments as any[]).filter((document) => {
    const label = `${document.documentName ?? ""} ${document.documentType ?? ""} ${document.uploadedByAdmin ?? ""} ${document.uploadedBy ?? ""}`;
    const reviewStatus = String(document.reviewStatus ?? document.verificationStatus ?? "").toLowerCase();
    const officiallyValidated = /approved|valid|sign|approuv|validé/.test(reviewStatus) || Boolean(document.receiptApprovedAt || document.signatureLabel || document.signatureHash);
    const isSignedProtocol = /protocole|accord/i.test(label) && /sign|valid|approuv/i.test(label);
    const isSignedReceipt = /reçu|receipt|justificatif_paiement/i.test(label) && officiallyValidated;
    return Boolean(document.documentUrl ?? document.url) && officiallyValidated && (isSignedProtocol || isSignedReceipt);
  });
  const dossierSwitcherLabel = (dossier: { visaType?: string | null; destination?: string | null; dossierNumber?: string | null; projectType?: string | null }) =>
    procedureLabelForDossier(dossier);
  const cProfile = {
    ...rawCProfile,
    dossierNumber: rawCProfile.dossierNumber && rawCProfile.dossierNumber !== "N/A"
      ? rawCProfile.dossierNumber
      : activeDossier?.dossierNumber
        || activeAgencyDossier?.dossierNumber
        || ((rawCProfile.dossierStatus !== "nouveau" || rawCProfile.evaluationDeclarationStatus === "validated")
          ? accountReference(rawCProfile.id)
          : "N/A"),
  };
  // Référence lue par le candidat : « COMPTE-… » avant l'activation, numéro de dossier « 3M-… » après (dossierNumber reste la clé technique).
  const displayReference: string = (rawCProfile as any).reference?.reference ?? cProfile.dossierNumber;
  const formerAccountReference: string | null = (rawCProfile as any).reference?.formerAccountReference ?? null;
  const workflow = dashboardData.workflow;
  /** Dossier signable : en ligne ou agence (walk-in) — le protocole agence vit hors applications. */
  const agreementDossier = activeDossier
    ? {
        dossierNumber: activeDossier.dossierNumber as string,
        agreementSigned: Boolean(activeDossier.agreementSigned || workflow?.agreementSigned),
      }
    : activeAgencyDossier?.dossierNumber
      ? {
          dossierNumber: String(activeAgencyDossier.dossierNumber),
          agreementSigned: Boolean(activeAgencyDossier.agreementSigned || workflow?.agreementSigned),
        }
      : null;
  // Paiement / carte : toujours la procédure sélectionnée (en ligne ou agence), jamais un OR sur les sœurs.
  const paymentDossierNumber = activeDossier?.dossierNumber
    || activeAgencyDossier?.dossierNumber
    || (selectedDossierNumber ?? null)
    || cProfile.dossierNumber;
  const procedurePaymentConfirmed = Boolean(workflow?.paymentConfirmed);
  const hasSiblingUnpaidProcedure = onlineDossiers.length > 1
    && onlineDossiers.some((dossier) => String(dossier.paymentStatus).toUpperCase() === "SUCCESS")
    && onlineDossiers.some((dossier) => String(dossier.paymentStatus).toUpperCase() !== "SUCCESS");
  const portraitIsMissing = !cProfile.avatarUrl;
  const passportPhotoRequired = Boolean(
    (dashboardData as { passportPhotoRequired?: boolean }).passportPhotoRequired
    || (rawCProfile as { passportPhotoRequired?: boolean }).passportPhotoRequired,
  );
  // Pays précis déclarés à l'inscription (jusqu'à 3). Prioritaire sur cProfile.destination, qui ne
  // reste qu'une catégorie large ("europe", "golfe"...) insuffisante pour la checklist et le score.
  const preferredDestinationsList: string[] = (() => {
    try {
      const parsed = JSON.parse((rawCProfile as any).preferredDestinations || "[]");
      return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string" && value.length > 0) : [];
    } catch {
      return [];
    }
  })();
  const primaryDestination =
    String(activeDossier?.destination || "").trim()
    || String(activeAgencyDossier?.destination || "").trim()
    || preferredDestinationsList[0]
    || cProfile.destination;
  // Synchro bidirectionnelle : pièces agence + dépôts candidat + case_documents opérationnels.
  const caseVaultDocuments = allCaseDocuments(caseTrackingData?.cases);
  const checklistDocuments = [
    ...(agencyDocuments ?? []),
    ...(candidateFiles ?? []),
    ...evaluationUploads,
    ...caseVaultDocuments.map((document) => ({
      documentType: document.documentType,
      documentName: document.fileName,
      verificationStatus: document.reviewStatus,
      status: document.reviewStatus,
    })),
  ].map((document: any) => ({
    documentType: document.documentType ?? document.fileType,
    documentName: document.documentName ?? document.fileName,
    verificationStatus: document.verificationStatus,
    status: document.status,
  }));
  // Après l'envoi d'une pièce depuis la checklist : la liste, les compteurs et l'état de chaque pièce se rafraîchissent.
  const refreshDocuments = () => {
    void trpcUtils.candidate.getMyAgencyDocuments.invalidate();
    void refetchCaseTracking();
    void refetch();
  };
  const agencyDocumentCount = (agencyDocuments ?? []).length + agencyDepositedDocuments(caseTrackingData?.cases).length;
  const candidateDocumentCount = (candidateFiles ?? []).length + evaluationUploads.length;
  // Même libellé que les e-mails et les notifications : source unique dans shared/dossierProgress.ts.
  const currentDossierStatusLabel = clientStatusLabel(cProfile.dossierStatus);
  const latestEvaluation = (evaluations[0] as any) ?? (activeDossier?.evaluationDeliveryStatus === "sent" ? {
    id: `application-${activeDossier.id}`,
    referenceCode: activeDossier.dossierNumber,
    destinationCountry: activeDossier.destination,
    projectType: (activeDossier as any).projectType,
    visaType: (activeDossier as any).visaType,
    status: "completed",
    finalResponseSentAt: activeDossier.evaluationCompletedAt,
    reviewDraft: activeDossier.evaluationDeliveryMessage,
    createdAt: activeDossier.evaluationCompletedAt,
  } : null);
  const candidateCase = (caseTrackingData?.cases?.[0] ?? null) as any;
  const validatedSteps = (candidateCase?.history ?? []).filter((entry: any) => entry.changedByRole === "admin" || entry.changedByRole === "system").slice(0, 5);
  const evaluationCaseNumber = latestEvaluation?.referenceCode ? String(latestEvaluation.referenceCode) : latestEvaluation?.id ? `Demande n° ${latestEvaluation.id}` : null;
  // Checklist dynamique du dossier actif (3M-AGN / en ligne), pas seulement l’ancienne EVAL-…
  const customRequirements = pickActiveCaseRequirements(caseTrackingData?.cases as any, [
    selectedDossierNumber,
    activeTreatmentDossierNumber,
    activeDossier?.dossierNumber,
    activeAgencyDossier?.dossierNumber,
    cProfile.dossierNumber,
    evaluationCaseNumber,
  ]);
  const finalReviewPending = Boolean(latestEvaluation?.secondReviewRequired && !latestEvaluation?.secondReviewedAt);
  const evaluationStatusLabel = cProfile.evaluationDeclarationStatus === "validated"
    ? "Évaluation validée"
    : !latestEvaluation
    ? "Aucune évaluation transmise"
    : finalReviewPending
      ? "Seconde validation en cours"
      : latestEvaluation?.finalResponseSentAt
        ? "Évaluation validée par l’agence"
        : cProfile.evaluationReviewedAt
          ? "Évaluation examinée par l’agence"
          : "Évaluation reçue — examen en cours";
  const validatedEvaluationResponse = latestEvaluation?.finalResponseSentAt && latestEvaluation?.reviewDraft ? String(latestEvaluation.reviewDraft) : null;
  const evaluationStatusDetail = cProfile.evaluationDeclarationStatus === "validated"
    ? "Votre évaluation reçue avant la création du compte a été rapprochée de manière sécurisée. Déposez les pièces demandées dans le centre documentaire."
    : !latestEvaluation
    ? "Créez ou poursuivez votre évaluation pour initier le dossier."
    : finalReviewPending
      ? "Une seconde validation humaine est requise avant la diffusion de votre résultat."
      : validatedEvaluationResponse || cProfile.evaluationReviewNote || "Un conseiller vérifie vos éléments et vous contactera si une précision est nécessaire.";
  const reviewDueAt = (latestEvaluation as any)?.reviewDeadline ?? (cProfile as any).dueAt ?? null;
  const reviewDueLabel = reviewDueAt ? new Date(reviewDueAt).toLocaleDateString("fr-FR", { dateStyle: "long" }) : null;
  // Dossier ouvert par l'équipe (dossier agence ou 360) : l'agence instruit déjà la procédure et y dépose des pièces.
  // Les onglets Dossier et Documents ne sont donc jamais fermés par la règle « évaluation d'abord » dans ce cas.
  const teamOpenedDossier = Boolean((workflow as { teamOpenedDossier?: boolean } | undefined)?.teamOpenedDossier);
  const evaluationRequired = !latestEvaluation && !teamOpenedDossier && cProfile.evaluationDeclarationStatus !== "validated" && (Boolean(workflow?.evaluationRequired) || cProfile.evaluationDeclarationStatus === "not_declared" || cProfile.evaluationDeclarationStatus === "refused");
  const agreementAfterPaymentRequired = Boolean(workflow?.showAgreementAfterPayment);
  // Projet d’évaluation d’abord — évite un parcours travail quand le candidat a choisi études / visiteurs.
  const journeyVisaType = String(
    latestEvaluation?.projectType
      ?? (cProfile as any).visaType
      ?? latestEvaluation?.visaType
      ?? "",
  );
  const journeyProcedureLabel = String(
    latestEvaluation?.projectDetails?.selectedProcedure
      ?? latestEvaluation?.projectDetails?.programLabel
      ?? latestEvaluation?.projectDetails?.procedureLabel
      ?? latestEvaluation?.projectDetails?.procedureName
      ?? latestEvaluation?.projectType
      ?? latestEvaluation?.visaType
      ?? "",
  );
  // Procédure du candidat (pays + type de visa) : tout ce qui est propre au travail (employeurs, partenaires, placement) ne s'affiche que pour elle.
  const procedureForUi = [primaryDestination ? formatDestinationLabel(primaryDestination) : "", journeyVisaType || journeyProcedureLabel].filter(Boolean).join(" · ");
  const workProcedure = isWorkProcedure(journeyVisaType || journeyProcedureLabel);
  // Visa ou programme et domaine choisis dans l'évaluation : étapes, pièces et prochaines actions s'y adaptent partout de la même façon.
  const journeyProgramId: string | null = typeof latestEvaluation?.projectDetails?.programId === "string" && latestEvaluation.projectDetails.programId ? latestEvaluation.projectDetails.programId : null;
  const journeyDomainId: string | null = typeof latestEvaluation?.projectDetails?.domainId === "string" && latestEvaluation.projectDetails.domainId ? latestEvaluation.projectDetails.domainId : null;
  const openEvaluation = () => {
    const project =
      normalizePublicEvaluationProject(
        latestEvaluation?.projectType
          ?? (cProfile as any).visaType
          ?? latestEvaluation?.visaType
          ?? journeyProcedureLabel,
      ) ?? "";
    const params = new URLSearchParams({ source: "client-space", destination: primaryDestination || "general" });
    if (project) params.set("project", project);
    setLocation(`/evaluation?${params.toString()}`);
  };
  // Les onglets Documents/Dossier n'ont de sens qu'une fois l'évaluation soumise : avant cela, le
  // candidat n'a ni pays précis validé ni base pour une checklist ou un suivi réels. On bloque
  // réellement l'accès (pas une simple incitation) plutôt que d'afficher un espace vide ou générique.
  const evaluationGateCard = (
    <Card className="border-2 border-[#0a2b5c]/25 bg-[#fffdf7] p-8 text-center shadow-sm" role="region" aria-labelledby="evaluation-gate-title">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0a2b5c] text-white shadow-sm"><ClipboardList className="h-7 w-7" aria-hidden="true" /></span>
      <p className="section-kicker mt-4">Étape obligatoire</p>
      <h3 id="evaluation-gate-title" className="mt-1 text-xl font-black text-slate-950">Terminez d'abord votre évaluation</h3>
      <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-700">Cette section s'ouvre une fois votre évaluation soumise : c'est elle qui précise votre destination et votre projet, et sans laquelle il n'y a ni pièces à demander ni dossier à suivre.</p>
      <Button type="button" onClick={openEvaluation} className="mt-5 h-12 bg-[#0a2b5c] px-6 text-white hover:bg-[#061a36]"><ClipboardList className="mr-2 h-4 w-4" aria-hidden="true" />Faire mon évaluation</Button>
    </Card>
  );
  const switchToSection = (nextSection: typeof activeTab) => {
    setActiveTab(nextSection);
    setLocation(`/mon-espace?section=${nextSection}`);
  };
  /**
   * « Ouvrir le protocole » : ouvre la section Dossier ET amène la carte de signature à l'écran.
   * Sans ce défilement, le client arrivait en haut du dossier sans voir le protocole et croyait que le bouton ne marchait pas.
   */
  const openProtocol = () => {
    switchToSection("dossier");
    const reveal = () => document.getElementById("client-agreement-card")?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
    window.setTimeout(reveal, 120);
    window.setTimeout(reveal, 500);
  };
  // On ne dit « envoyé par e-mail » que si l’envoi est confirmé (résultat de la signature ou trace serveur).
  const agreementEmailSent: boolean | null = lastAgreementEmailSent ?? ((workflow as { agreementSignedEmailSent?: boolean | null } | undefined)?.agreementSignedEmailSent ?? null);
  const agreementProtocolCard = (
              <Card id="client-agreement-card" className="scroll-mt-24 border-amber-200 bg-white shadow-sm" aria-labelledby="client-agreement-title">
                <CardHeader>
                  <CardTitle id="client-agreement-title" className="flex items-center gap-2 text-blue-950"><ShieldCheck className="h-5 w-5 text-amber-600" /> Protocole d’accord obligatoire</CardTitle>
                  <p className="text-sm leading-6 text-slate-600">Ce protocole est requis avant le passage du dossier en traitement. Il reste visible ici jusqu’à sa signature.</p>
                </CardHeader>
                <CardContent>
                  {!agreementDossier ? (
                    <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4" role="status"><Clock className="h-5 w-5 shrink-0 text-slate-500" /><div><p className="font-semibold text-slate-800">Pas encore de dossier actif</p><p className="text-sm text-slate-600">Le protocole devient signable une fois votre dossier officiellement ouvert (après confirmation du paiement). Revenez ici à ce moment-là.</p></div></div>
                  ) : agreementDossier.agreementSigned ? (
                    <div className="motion-safe:animate-in motion-safe:fade-in duration-500 flex flex-col gap-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center" role="status" data-testid="agreement-signature-success" data-email-sent={agreementEmailSent === null ? "unknown" : String(agreementEmailSent)}><CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-700" /><div className="min-w-0 flex-1"><p className="font-semibold text-emerald-900">{agreementEmailSent === false ? "Protocole signé et archivé" : "Protocole signé et transmis"}</p><p className="text-sm text-emerald-800">{agreementSignedCopyText(agreementEmailSent)}</p></div>{signedProtocolDocument?.documentUrl && <Button asChild type="button" className="shrink-0 bg-emerald-700 text-white hover:bg-emerald-800" data-testid="download-signed-agreement"><a href={signedProtocolDocument.documentUrl} target="_blank" rel="noreferrer" download><Download className="mr-2 h-4 w-4" />Télécharger le PDF signé</a></Button>}</div>
                  ) : (
                    <div className="space-y-4" data-testid="agency-agreement-sign-panel">
                      <div className="max-h-64 overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700 sm:max-h-80" tabIndex={0} aria-label="Texte du protocole d’accord"><p className="font-bold text-slate-950">Protocole d’accord — 3M GROUP SARL</p>{INITIAL_AGREEMENT_PROTOCOL.split("\n\n").map((paragraph, index) => <p key={index} className="mt-2 whitespace-pre-line">{paragraph}</p>)}</div>
                      <p className="-mt-2 text-xs text-slate-500">Faites défiler le cadre ci-dessus pour lire l’intégralité du protocole.</p>
                      <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="note"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" /><p><strong>À savoir :</strong> les frais d’ouverture de dossier ne sont pas remboursables une fois le traitement engagé, sauf disposition légale impérative contraire.</p></div>
                      <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><input type="checkbox" className="mt-1 h-4 w-4" checked={agreementAccepted} onChange={(event) => setAgreementAccepted(event.target.checked)} disabled={signAgreementMutation.isPending} /><span>J’ai lu le protocole, compris ses limites et autorise la poursuite de l’instruction humaine de mon dossier.</span></label>
                      <div className="grid gap-4 md:grid-cols-2"><div><label htmlFor="client-agreement-signature" className="text-sm font-semibold text-slate-800">Nom complet du signataire</label><input id="client-agreement-signature" value={agreementSignatureName} onChange={(event) => { setAgreementSignatureName(event.target.value); setAgreementPreviewConfirmed(false); }} maxLength={255} autoComplete="name" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base sm:text-sm" placeholder="Votre nom complet" disabled={signAgreementMutation.isPending} />{!agreementSignatureName.trim() && cProfile.fullName ? <button type="button" className="mt-1 text-xs font-semibold text-blue-800 underline underline-offset-2" onClick={() => { setAgreementSignatureName(String(cProfile.fullName)); setAgreementPreviewConfirmed(false); }}>Utiliser « {String(cProfile.fullName)} »</button> : null}</div><div><p className="text-sm font-semibold text-slate-800">Signature</p><SignatureCanvas onSignatureChange={(value) => { setAgreementSignatureDataUrl(value); setAgreementPreviewConfirmed(false); }} /></div></div>
                      <Button type="button" variant="outline" className="w-full border-indigo-300 text-indigo-800 hover:bg-indigo-50" disabled={!agreementSignatureName.trim() || !agreementSignatureDataUrl || signAgreementMutation.isPending} onClick={() => setAgreementPreviewOpen(true)} data-testid="preview-signed-agreement"><FileText className="mr-2 h-4 w-4" />Prévisualiser le PDF signé</Button>
                      <Button type="button" className="w-full bg-blue-800 text-white hover:bg-blue-900" aria-label="Signer le protocole d’accord" disabled={!agreementAccepted || !agreementSignatureName.trim() || !agreementSignatureDataUrl || !agreementPreviewConfirmed || !agreementDossier.dossierNumber || signAgreementMutation.isPending} onClick={() => agreementDossier.dossierNumber && agreementSignatureDataUrl && signAgreementMutation.mutate({ dossierNumber: agreementDossier.dossierNumber, signatureName: agreementSignatureName.trim(), signatureDataUrl: agreementSignatureDataUrl })}>{signAgreementMutation.isPending ? "Signature et envoi…" : "Signer le protocole d’accord"}</Button>
                      {!signAgreementMutation.isPending && (
                        <ul className="grid gap-1 text-xs sm:grid-cols-2" aria-label="Étapes avant la signature">
                          {[
                            { done: agreementAccepted, label: "Protocole lu et case cochée" },
                            { done: Boolean(agreementSignatureName.trim()), label: "Nom du signataire renseigné" },
                            { done: Boolean(agreementSignatureDataUrl), label: "Signature dessinée" },
                            { done: agreementPreviewConfirmed, label: "PDF signé prévisualisé et vérifié" },
                          ].map((step) => (
                            <li key={step.label} className={`flex items-center gap-1.5 ${step.done ? "text-emerald-700" : "text-slate-500"}`}>
                              {step.done ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-300" aria-hidden="true" />}
                              <span>{step.label}<span className="sr-only">{step.done ? " : fait" : " : à faire"}</span></span>
                            </li>
                          ))}
                          {!agreementDossier.dossierNumber && <li className="text-rose-700 sm:col-span-2">Aucun dossier actif n’est associé à ce compte.</li>}
                        </ul>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
  );
  const structuredStage = structuredEvaluation?.available ? structuredEvaluation.view.stage : undefined;
  // Une seule liste de pièces pour la checklist, le parcours, la prochaine étape et les relances : pays × visa × programme × domaine.
  const checklistScope = { programId: journeyProgramId, domainId: journeyDomainId };
  const checklistSummary = summarizeChecklist(primaryDestination, latestEvaluation?.projectType, checklistDocuments, customRequirements, checklistScope);
  const planDocumentLines = checklistLines(primaryDestination, latestEvaluation?.projectType, checklistDocuments, customRequirements, checklistScope)
    .map((line) => ({ label: line.label, received: line.kind === "received" || line.kind === "verified", replace: line.kind === "replace" }));
  const checklistReceived = Math.max(0, checklistSummary.total - checklistSummary.missing - checklistSummary.replace);
  const documentsActionCount = checklistSummary.missing + checklistSummary.replace;
  const unreadNotificationsCount = Math.max(0, Number(caseTrackingData?.unreadNotifications) || 0);
  const signaturesPendingCount = agreementAfterPaymentRequired ? 1 : 0;
  const agencyProofDocuments = agencyDepositedDocuments(caseTrackingData?.cases);
  const paymentDue = Boolean(paymentDossierNumber) && !procedurePaymentConfirmed && Boolean(workflow?.paymentOpeningRequested || workflow?.activationRequested);
  const paymentHref = paymentDossierNumber
    ? `/paiement?ref=${encodeURIComponent(paymentDossierNumber)}${(activeDossier as any)?.paymentAmount ? `&montant=${encodeURIComponent(String((activeDossier as any).paymentAmount))}` : ""}`
    : null;
  const advisorWhatsAppUrl = clientAdvisorWhatsAppHref(paymentDossierNumber || displayReference, cProfile.fullName);
  // « Étape N sur M » : même calcul (et mêmes jalons) que le parcours affiché plus bas et que les e-mails de l'agence.
  const journeyProgress = describeDossierProgress({
    programId: journeyProgramId,
    domainId: journeyDomainId,
    destination: primaryDestination,
    visaType: journeyVisaType,
    procedureLabel: journeyProcedureLabel,
    dossierStatus: cProfile.dossierStatus,
    evaluationStatus: cProfile.evaluationDeclarationStatus,
    milestones: {
      evaluationClientConfirmed: Boolean(workflow?.evaluationClientConfirmed || (activeDossier as any)?.evaluationClientConfirmedAt),
      activationRequested: Boolean((activeDossier as any)?.activationRequestedAt) || Boolean(workflow?.activationRequested),
      paymentConfirmed: procedurePaymentConfirmed,
    },
    // Chaque pièce validée (attestations d'expérience, examen médical, biométrie…) fait avancer les étapes officielles et la jauge.
    documents: [
      ...checklistDocuments,
      ...(caseTrackingData?.cases ?? []).flatMap((item: any) => item.requirements ?? []).map((requirement: any) => ({ documentType: requirement.documentType, documentName: requirement.documentType, status: requirement.status })),
    ],
  });
  // Pourcentage d'avancement : UN seul calcul (journeyProgress) pour le dossier affiché ; les autres dossiers utilisent le même moteur.
  const summaryFor = (dossier: (typeof onlineDossiers)[number]) => {
    const base = clientDossierStatusSummary(dossier.dossierStatus, dossier.paymentStatus, dossier.agreementSigned);
    if (dossier.dossierNumber && dossier.dossierNumber === cProfile.dossierNumber) return { ...base, progress: journeyProgress.percent };
    const own = describeDossierProgress({
      destination: (dossier as any).destination, visaType: (dossier as any).visaType, procedureLabel: (dossier as any).visaType,
      dossierStatus: dossier.dossierStatus, milestones: { paymentConfirmed: String(dossier.paymentStatus).toUpperCase() === "SUCCESS" },
    });
    return { ...base, progress: own.refused ? base.progress : own.percent };
  };
  const clarificationReadyToUpload = documentClarifications.find(
    (item) => item.canUpload && typeof item.id === "number" && item.documentLabel?.trim(),
  );
  const pendingClarificationCount = documentClarifications.filter((item) => item.status === "pending").length;
  const nextStep = computeNextStep({
    evaluationRequired,
    evaluationStage: structuredStage,
    evaluationReference: evaluationCaseNumber || displayReference || null,
    // CV non obligatoire (études, visite) : pas de relance « Ajoutez votre CV ».
    cvOnFile: structuredEvaluation?.available ? (structuredEvaluation.view.cv.onFile || structuredEvaluation.view.cv.required === false) : undefined,
    paymentDue,
    paymentHref,
    agreementSignatureRequired: agreementAfterPaymentRequired,
    passportPhotoRequired,
    passportRenewal: passportValidityQuery.data ?? null,
    clarificationUpload: clarificationReadyToUpload
      ? { documentLabel: String(clarificationReadyToUpload.documentLabel) }
      : null,
    pendingClarificationCount,
    requirements: (caseTrackingData?.cases ?? []).flatMap((item: any) => item.requirements ?? []),
    checklist: checklistSummary,
    unreadNotifications: unreadNotificationsCount,
    unreadMessages: stats.unreadMessages,
    advisorWhatsAppUrl,
    // Dossier ouvert (frais confirmés) : l'étape officielle en cours devient l'action proposée quand rien d'autre n'est attendu.
    procedureStep: (() => {
      const track = journeyProgress.procedureTrack;
      const current = procedurePaymentConfirmed ? track?.steps.find((item) => item.state !== "done") : undefined;
      if (!track || !current) return null;
      return {
        label: current.label,
        action: track.nextAction ?? current.label,
        state: current.state,
        missingCount: current.milestones.filter((milestone) => milestone.state === "missing" && !milestone.optional).length,
      };
    })(),
  });
  const priorityTone =
    nextStep.tone === "action"
      ? "bg-blue-50 border-blue-200 text-blue-950"
      : nextStep.tone === "info"
        ? "bg-slate-50 border-slate-200 text-slate-950"
        : "bg-emerald-50 border-emerald-200 text-emerald-950";
  const PriorityIcon =
    nextStep.id.includes("message") ? MessageSquare
      : nextStep.id.includes("notification") ? Bell
        : nextStep.id.includes("passport") ? Camera
          : nextStep.id.includes("clarification") || nextStep.id.includes("document") || nextStep.id.includes("checklist") ? FileText
            : nextStep.id.includes("payment") ? FolderOpen
              : nextStep.id.includes("evaluation") || nextStep.id.includes("cv") ? ClipboardList
                : nextStep.id.includes("agreement") ? ShieldCheck
                  : CheckCircle2;
  const actOnNextStep = (step: NextStep) => {
    if (step.action.kind === "evaluation") openEvaluation();
    else if (step.action.kind === "section") { if (step.id === "agreement") openProtocol(); else switchToSection(step.action.section); }
    else if (step.action.kind === "anchor") document.getElementById(step.action.elementId)?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
    else if (step.action.kind === "link") {
      if (/^https?:\/\//i.test(step.action.href)) window.open(step.action.href, "_blank", "noopener,noreferrer");
      else setLocation(step.action.href);
    }
  };
  const openDocumentClarification = (documentLabel: string) => {
    setClarificationDocument(documentLabel);
    setClarificationDetails("");
  };
  const submitDocumentClarification = () => {
    if (!clarificationDocument) return;
    clarificationMutation.mutate({ documentLabel: clarificationDocument, details: clarificationDetails.trim() || undefined });
  };

  return (
    <main className="premium-page-shell min-h-screen pb-28 md:pb-16">
      {/* En-tête du tableau de bord unifié */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 shadow-sm backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-4 sm:px-6 md:flex-row lg:px-8">
          <div className="flex items-center gap-4">
            <div className="relative">
              <CandidateAvatar
                avatarUrl={cProfile.avatarUrl}
                fullName={cProfile.fullName}
                size="lg"
                email={cProfile.email}
                editable={passportPhotoRequired}
                passportPhotoRequired={passportPhotoRequired}
                onUpdated={async () => {
                  await Promise.all([
                    trpcUtils.candidate.getProfile.invalidate(),
                    trpcUtils.candidate.getClientDashboardSummary.invalidate(),
                  ]);
                }}
              />
              <span
                className={`absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-white ${
                  passportPhotoRequired ? "bg-amber-500" : "bg-emerald-500"
                }`}
                title={passportPhotoRequired ? "Photo type passeport à déposer" : "Profil synchronisé"}
              />
            </div>
            <div>
              <p className="section-kicker">Espace client · 3M TRAVEL AGENCY</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h1 className="premium-section-title text-xl sm:text-2xl" data-testid="client-display-name">{displayPersonName(cProfile.fullName)}</h1>
                <span className="rounded-md border border-slate-300 bg-white px-2 py-0.5 font-mono text-xs font-semibold text-slate-800">
                  {formerAccountReference ? "Dossier" : "Compte"} {displayReference}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-600">{cProfile.email} {cProfile.phone ? `• ${cProfile.phone}` : ""}</p>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center justify-center gap-3 sm:w-auto sm:justify-end">
            <Button
              onClick={handleManualRefresh}
              variant="outline"
              size="sm"
              className="h-11 gap-2 border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin text-blue-600" : ""}`} />
              Actualiser
            </Button>
            <Button
              onClick={() => setLocation("/")}
              variant="outline"
              size="sm"
              className="h-11 border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
            >
              Accueil
            </Button>
            <Button
              onClick={() => {
                logout();
                setLocation("/");
              }}
              variant="destructive"
              size="sm"
              className="h-11"
            >
              Déconnexion
            </Button>
          </div>
        </div>
      </header>

      {/* Sélecteur de dossier : les onglets n'apparaissent qu'à partir de 2 dossiers en ligne (ex. Études + Travail),
          mais le lien pour en ouvrir un second reste visible dès le premier dossier. */}
      {onlineDossiers.length >= 1 && (
        <div className="border-b border-slate-200 bg-white/95">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3 sm:px-6 lg:px-8">
            <span className="mr-1 text-xs font-semibold text-slate-600">Mes dossiers ({onlineDossiers.length}/5) :</span>
            {onlineDossiers.map((dossier) => {
              const isSelected = dossier.dossierNumber === (selectedDossierNumber ?? activeTreatmentDossierNumber ?? activeDossier?.dossierNumber ?? activeAgencyDossier?.dossierNumber);
              const status = summaryFor(dossier);
              return (
                <button
                  key={dossier.dossierNumber ?? dossierSwitcherLabel(dossier)}
                  type="button"
                  onClick={() => activateDossier(dossier.dossierNumber)}
                  aria-pressed={isSelected}
                  aria-label={`${dossierSwitcherLabel(dossier)} : ${status.label}${isSelected ? " — dossier actif" : ""}`}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isSelected ? "border-[#0a2b5c] bg-[#0a2b5c] text-white shadow-sm" : "border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                  data-testid={isSelected ? "client-active-dossier-tab" : undefined}
                >
                  {dossierSwitcherLabel(dossier)}
                  <span className="ml-1.5 font-mono opacity-75">{dossier.dossierNumber}</span>
                  {isSelected && <span className="rounded-full bg-white/25 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide">Actif</span>}
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${isSelected ? "bg-white/20 text-white" : status.tone}`}>
                    {status.label}
                  </span>
                  <span className={`text-[10px] font-black ${isSelected ? "text-white/90" : "text-blue-800"}`}>{status.progress}%</span>
                </button>
              );
            })}
            {onlineDossiers.length < 5 ? (
              <button
                type="button"
                onClick={() => {
                  const hasWork = onlineDossiers.some((dossier) => /travail|work/i.test(`${dossier.visaType || ""}`));
                  setSecondaryProject(hasWork ? "etudes" : "travail");
                  setSecondaryDestination(String(primaryDestination || activeDossier?.destination || "").trim());
                  setSecondaryDossierOpen(true);
                }}
                className="ml-1 rounded-full border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                data-testid="add-secondary-dossier"
              >
                + Autre projet (optionnel)
              </button>
            ) : (
              <span className="ml-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600">
                Limite de 5 dossiers atteinte
              </span>
            )}
            {isFetching && selectedDossierNumber && (
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700" role="status" aria-live="polite">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Chargement du dossier sélectionné…
              </span>
            )}
          </div>
        </div>
      )}
      {onlineDossiers.length > 0 && (
        <Card className="premium-surface mt-4 border-slate-200 bg-white p-5" aria-labelledby="global-dossiers-summary-title">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <p className="section-kicker">Vue globale</p>
              <h2 id="global-dossiers-summary-title" className="premium-section-title mt-1 text-lg sm:text-xl">Résumé de vos dossiers ouverts</h2>
              <p className="premium-copy mt-1 text-sm">{onlineDossiers.length} dossier{onlineDossiers.length > 1 ? "s" : ""} suivi{onlineDossiers.length > 1 ? "s" : ""} par 3M TRAVEL AGENCY{onlineDossiers.length > 1 ? " — un dossier = un paiement distinct" : " — votre dossier actif n’est pas modifié par cet écran"}. Prochaine action affichée pour chaque dossier.</p>
            </div>
            <span className="rounded-full bg-white px-3 py-1.5 text-xs font-black text-blue-800 shadow-sm">{Math.round(onlineDossiers.reduce((total, dossier) => total + summaryFor(dossier).progress, 0) / onlineDossiers.length)} % moyen</span>
          </div>
          {hasSiblingUnpaidProcedure && (
            <p className="mt-3 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-950" data-testid="per-dossier-payment-reminder" role="status">
              Chaque dossier a son propre frais d’ouverture. Le paiement d’un dossier ne règle pas les autres : sélectionnez le dossier encore « Paiement à confirmer » pour le régler.
            </p>
          )}
          {stepAdvanceAlert && <div className="mt-3"><ClientDossierStepAlert change={stepAdvanceAlert} onDismiss={() => setStepAdvanceAlert(null)} /></div>}
          <div className="mt-4"><ClientPhaseGuide procedure={procedureForUi} /></div>
          <div className="mt-4"><ClientProcedureCircuitCard /></div>
          <div className="mt-4"><ClientAgencyEvaluationsCard /></div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {onlineDossiers.map((dossier) => {
              const status = summaryFor(dossier);
              return <button key={`summary-${dossier.dossierNumber ?? dossierSwitcherLabel(dossier)}`} type="button" onClick={() => activateDossier(dossier.dossierNumber)} className="rounded-2xl border border-slate-200 bg-[#fffdf7] p-4 text-left shadow-sm transition hover:border-[#0a2b5c]/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
                <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-black text-slate-900">{dossierSwitcherLabel(dossier)}</p><p className="mt-1 font-mono text-[11px] text-slate-500">{dossier.dossierNumber}</p></div><span className={`shrink-0 rounded-full border px-2 py-1 text-[10px] font-black ${status.tone}`}>{status.label}</span></div>
                <div className="mt-3 flex items-center gap-2"><div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#0a2b5c] transition-all duration-300" style={{ width: `${status.progress}%` }} /></div><span className="text-xs font-black text-blue-800">{status.progress}%</span></div>
                <p className="mt-2 text-xs font-semibold text-slate-600">Prochaine action : <span className="text-slate-900">{status.nextAction}</span></p>
              </button>;
            })}
          </div>
          <div className="mt-5">
            <ClientPaymentStatusTable
              dossiers={onlineDossiers}
              selectedDossierNumber={selectedDossierNumber ?? activeDossier?.dossierNumber ?? activeAgencyDossier?.dossierNumber ?? null}
              progressFor={(dossier) => summaryFor(dossier as (typeof onlineDossiers)[number]).progress}
              onSelect={(dossierNumber) => activateDossier(dossierNumber)}
              dossierLabel={dossierSwitcherLabel}
            />
          </div>
        </Card>
      )}

      {/* Barre de navigation principale du tableau de bord */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6">
          <ClientSpaceNavigation compact />
          <div className="mobile-scroll-region -mx-4 mt-4 flex items-center gap-2 overflow-x-auto border-b border-slate-200 px-4 pb-2 sm:mx-0 sm:px-0" role="tablist" aria-label="Sections de l’espace candidat">
          {[
            { id: "overview", label: "Vue d'ensemble", icon: TrendingUp, badge: 0 },
            { id: "dossier", label: "Dossier", icon: FolderOpen, badge: 0 },
            { id: "signatures", label: "Signatures", icon: ShieldCheck, badge: signaturesPendingCount },
            { id: "documents", label: "Documents", icon: FileText, badge: documentsActionCount },
            { id: "notifications", label: "Notifications", icon: Bell, badge: unreadNotificationsCount },
            { id: "profile", label: "Profil", icon: User, badge: 0 },
            { id: "messages", label: "Messages", icon: MessageSquare, badge: stats.unreadMessages },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const badge = Number(tab.badge) || 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id as any);
                  setLocation(`/mon-espace?section=${tab.id}`);
                }}
                role="tab"
                aria-selected={isActive}
                aria-controls="candidate-space-content"
                className={`flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition duration-200 ${
                  isActive
                    ? "premium-action text-white shadow-md"
                    : "border border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50/60"
                }`}
                data-testid={`client-tab-${tab.id}`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
                {badge > 0 ? (
                  <span
                    className={`ml-0.5 inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                      isActive ? "bg-white/25 text-white" : "bg-amber-100 text-amber-900"
                    }`}
                    aria-label={tab.id === "documents" ? `${badge} document${badge > 1 ? "s" : ""} à envoyer` : `${badge} action${badge > 1 ? "s" : ""}`}
                    title={tab.id === "documents" ? `${badge} document${badge > 1 ? "s" : ""} à envoyer` : undefined}
                    data-testid={`client-tab-badge-${tab.id}`}
                  >
                    {tab.id === "documents" ? `${badge} document${badge > 1 ? "s" : ""} à envoyer` : badge > 99 ? "99+" : badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Contenu dynamique par onglet */}
        <div id="candidate-space-content" className="mt-6" role="tabpanel" tabIndex={-1}>
          {activeTab === "overview" && (
            <div className="space-y-6">
              <NextStepCard
                step={nextStep}
                onAct={actOnNextStep}
                progress={evaluationRequired ? null : {
                  ...journeyProgress,
                  stepLabels: dossierJourneyStepLabels({ programId: journeyProgramId, domainId: journeyDomainId, destination: primaryDestination, visaType: journeyVisaType, procedureLabel: journeyProcedureLabel }),
                  checklist: { received: checklistReceived, total: checklistSummary.total },
                }}
              />
              {!evaluationRequired && (procedurePaymentConfirmed || teamOpenedDossier) ? (
                <DossierProcessingCard
                  dossierLabel={[primaryDestination, journeyProcedureLabel || journeyVisaType].filter(Boolean).join(" · ") || "Mon dossier"}
                  received={checklistReceived}
                  total={checklistSummary.total}
                  missing={planDocumentLines.filter((line) => !line.received).map((line) => line.label)}
                  onOpenDocuments={() => switchToSection("documents")}
                />
              ) : null}
              <ClientCaseHero enabled={isAuthenticated} />
              <ProcedureToConfirmNotice destination={primaryDestination} procedure={journeyVisaType || journeyProcedureLabel} whatsappHref={advisorWhatsAppUrl} onEvaluation={() => setLocation("/evaluation?source=client-space")} />
              {evaluationRequired && (
                <Card className="border-2 border-[#0a2b5c]/25 bg-[#fffdf7] p-6 shadow-sm" role="region" aria-labelledby="quick-evaluation-title">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-4">
                      <span className="rounded-2xl bg-[#0a2b5c] p-3 text-white shadow-sm"><ClipboardList className="h-6 w-6" aria-hidden="true" /></span>
                      <div>
                        <p className="section-kicker">Étape obligatoire</p>
                        <h2 id="quick-evaluation-title" className="mt-1 text-xl font-black text-slate-950">Évaluation rapide à compléter</h2>
                        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-700">Votre dossier ne peut pas avancer avant la soumission et la validation humaine de votre évaluation. Commencez maintenant depuis votre espace.</p>
                      </div>
                    </div>
                    <Button type="button" onClick={openEvaluation} className="h-12 shrink-0 bg-[#0a2b5c] px-5 text-white hover:bg-[#061a36]"><ClipboardList className="mr-2 h-4 w-4" aria-hidden="true" />Faire mon évaluation</Button>
                  </div>
                </Card>
              )}
              {agreementAfterPaymentRequired && (
                <Card className="border border-amber-300 bg-gradient-to-r from-amber-50 via-white to-blue-50 p-4 shadow-sm sm:p-5" role="region" aria-labelledby="agreement-after-payment-title">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-4"><span className="rounded-2xl bg-amber-700 p-3 text-white"><ShieldCheck className="h-6 w-6" aria-hidden="true" /></span><div><p className="text-xs font-black uppercase tracking-[0.16em] text-amber-800">Paiement confirmé · action requise</p><h2 id="agreement-after-payment-title" className="mt-1 text-lg font-black text-slate-950">Signez votre protocole d’accord</h2><p className="mt-1 max-w-2xl text-sm leading-6 text-slate-700">Votre paiement est enregistré. Une signature d’environ une minute, puis le traitement de votre dossier peut commencer.</p></div></div>
                    <Button type="button" onClick={openProtocol} className="h-11 w-full shrink-0 bg-amber-700 px-5 text-white hover:bg-amber-800 sm:w-auto"><ShieldCheck className="mr-2 h-4 w-4" />Ouvrir le protocole</Button>
                  </div>
                </Card>
              )}
              {procedurePaymentConfirmed && !(workflow as any)?.paymentReceiptApproved ? (
                <Card className="border-amber-200 bg-amber-50/70 p-4 shadow-sm" data-testid="client-payment-receipt-note" role="status">
                  <p className="text-sm font-semibold text-amber-950">Reçu en cours de validation agence</p>
                  <p className="mt-1 text-xs text-amber-900">Dès signature, le reçu apparaît ici et dans vos notifications. Votre dossier actif n’est pas modifié depuis cet écran.</p>
                </Card>
              ) : null}
              <DossierPaymentCard
                dossierNumber={paymentDossierNumber}
                amount={(activeDossier as any)?.paymentAmount}
                currency={(activeDossier as any)?.paymentCurrency}
                confirmed={procedurePaymentConfirmed}
                requested={Boolean(workflow?.paymentOpeningRequested || workflow?.activationRequested)}
                receiptApproved={Boolean((workflow as any)?.paymentReceiptApproved)}
                receiptApprovedAt={(workflow as any)?.paymentReceiptApprovedAt ?? null}
                receiptAmountLabel={(workflow as any)?.paymentReceiptAmount ?? null}
              />
              {passportPhotoRequired ? (
                <Card className="border-amber-300 bg-amber-50 p-5" data-testid="passport-photo-required-overview" role="region" aria-labelledby="passport-photo-required-title">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p id="passport-photo-required-title" className="font-bold text-amber-950">Photo type passeport obligatoire</p>
                      <p className="mt-1 text-sm text-amber-900">
                        Dossier visa travail actif : déposez une photo type passeport. Elle remplace automatiquement votre photo de profil pour les employeurs et agences de placement.
                      </p>
                    </div>
                    <Button
                      onClick={() => { setActiveTab("profile"); setLocation("/mon-espace?section=profile"); }}
                      className="bg-amber-700 text-white hover:bg-amber-800"
                      data-testid="passport-photo-go-profile"
                    >
                      Déposer ma photo
                    </Button>
                  </div>
                </Card>
              ) : portraitIsMissing ? (
                <Card className="border-amber-200 bg-amber-50 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-amber-950">Complétez votre profil</p>
                      <p className="text-sm text-amber-800">Ajoutez votre portrait pour faciliter l’identification de votre dossier par l’agence.</p>
                    </div>
                    <Button onClick={() => { setActiveTab("profile"); setLocation("/mon-espace?section=profile"); }} className="bg-amber-700 text-white hover:bg-amber-800">Compléter</Button>
                  </div>
                </Card>
              ) : null}
              <ClientAdvisorWhatsApp dossierNumber={paymentDossierNumber || displayReference} fullName={cProfile.fullName} />
              <section className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]" aria-label="Résumé du dossier et documents synchronisés">
                <Card className="border-blue-200 bg-3m-chart p-6 text-white shadow-lg">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="section-kicker on-dark">Statut actuel du dossier</p>
                      <h2 className="mt-2 text-2xl text-white">{currentDossierStatusLabel}</h2>
                      {journeyProgress.stepNumber !== null && (
                        <div className="mt-3" data-testid="journey-progress">
                          <p className="text-sm font-bold text-white">Étape {journeyProgress.stepNumber} sur {journeyProgress.stepCount} : {journeyProgress.stepLabel}</p>
                          <div className="mt-2 h-2 max-w-xs overflow-hidden rounded-full bg-white/20" role="progressbar" aria-label="Avancement de la procédure" aria-valuemin={0} aria-valuemax={100} aria-valuenow={journeyProgress.percent}><div className="h-full rounded-full bg-amber-300" style={{ width: `${journeyProgress.percent}%` }} /></div>
                          {journeyProgress.nextStepLabel && <p className="mt-1.5 text-xs text-blue-200">Étape suivante : {journeyProgress.nextStepLabel}</p>}
                        </div>
                      )}
                      <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100">Votre dossier est suivi par l’agence. Les étapes sont mises à jour après validation humaine de chaque élément.</p>
                    </div>
                    <span className="rounded-2xl bg-white/15 p-3" aria-hidden="true"><TrendingUp className="h-7 w-7 text-amber-300" /></span>
                  </div>
                  <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/15 pt-4 text-sm text-blue-100">
                    <span><strong className="text-white">{formerAccountReference ? "Numéro de dossier :" : "Référence de compte :"}</strong> {displayReference || "En attribution"}{formerAccountReference ? <span className="ml-2 text-xs opacity-70">(ancienne référence de compte : {formerAccountReference})</span> : null}</span>
                    <span><strong className="text-white">Destination{preferredDestinationsList.length > 1 ? "s" : ""} :</strong> {preferredDestinationsList.filter((item) => !isUnspecifiedDestination(item)).length > 0 ? preferredDestinationsList.filter((item) => !isUnspecifiedDestination(item)).map(formatDestinationLabel).join(", ") : (isUnspecifiedDestination(cProfile.destination) ? "À préciser" : formatDestinationLabel(cProfile.destination))}</span>
                  </div>
                  <Button type="button" onClick={() => switchToSection("dossier")} className="mt-5 bg-white text-blue-950 hover:bg-blue-50"><FolderOpen className="mr-2 h-4 w-4" />Voir les étapes</Button>
                  <div className="mt-5 border-t border-white/15 pt-4" aria-label="Historique simplifié des étapes validées"><p className="section-kicker on-dark">Étapes validées récemment</p>{validatedSteps.length === 0 ? <p className="mt-2 text-xs text-blue-100">Aucune étape validée n’est encore enregistrée.</p> : <ol className="mt-3 space-y-2">{validatedSteps.map((entry: any) => <li key={entry.id} className="flex items-start gap-2 text-xs text-blue-50"><span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-400 text-[10px] font-black text-blue-950">✓</span><span><strong className="text-white">{String(entry.newStatus).replaceAll("_", " ")}</strong><span className="ml-2 text-blue-200">{new Date(entry.createdAt).toLocaleDateString("fr-FR")}</span></span></li>)}</ol>}</div>
                </Card>
                <Card className="border-emerald-200 bg-emerald-50/70 p-6 shadow-sm" role="region" aria-labelledby="agency-sync-title">
                  <div className="flex items-start justify-between gap-3">
                    <div><p className="text-xs font-black uppercase tracking-[0.16em] text-emerald-800">Coffre-fort documentaire</p><h2 id="agency-sync-title" className="mt-2 text-xl font-black text-slate-950">Pièces synchronisées et manquantes</h2></div>
                    <span className="rounded-2xl bg-emerald-700 p-3 text-white" aria-hidden="true"><FileText className="h-6 w-6" /></span>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-slate-700">Les pièces publiées depuis l’agence vers votre coffre apparaissent avec leur statut. {documentsActionCount > 0 ? `${documentsActionCount} pièce(s) à compléter ou corriger.` : "Checklist à jour ou en attente d’orientation."} Accès sécurisé · notifications · conservation selon la politique de confidentialité.</p>
                  <div className="mt-4 grid grid-cols-3 gap-3"><div className="rounded-xl bg-white p-3"><p className="text-xs font-semibold text-slate-500">Par l’agence</p><p className="mt-1 text-2xl font-black text-emerald-800">{agencyDocumentCount}</p></div><div className="rounded-xl bg-white p-3"><p className="text-xs font-semibold text-slate-500">Depuis votre espace</p><p className="mt-1 text-2xl font-black text-slate-900">{candidateDocumentCount}</p></div><div className="rounded-xl bg-white p-3"><p className="text-xs font-semibold text-slate-500">À compléter</p><p className="mt-1 text-2xl font-black text-amber-800">{documentsActionCount}</p></div></div>
                  <Button type="button" variant="outline" onClick={() => switchToSection("documents")} className="mt-4 border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100"><FileText className="mr-2 h-4 w-4" />Ouvrir le coffre documentaire</Button>
                </Card>
              </section>
              <section aria-labelledby="client-priority-title">
                <Card className={`border p-5 shadow-sm ${priorityTone}`} data-testid="client-priority-mirror">
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                    <div className="flex min-w-0 gap-3">
                      <span className="shrink-0 rounded-xl bg-white/80 p-3 shadow-sm"><PriorityIcon className="h-5 w-5" aria-hidden="true" /></span>
                      <div>
                        <p className="text-xs font-black uppercase tracking-[0.16em] opacity-75">{nextStep.eyebrow}</p>
                        <h3 id="client-priority-title" className="mt-1 text-lg font-black">{nextStep.title}</h3>
                        <p className="mt-2 max-w-2xl text-sm leading-6 opacity-90">{nextStep.description}</p>
                        <p className="mt-2 text-xs leading-5 opacity-80">Lecture seule des dossiers actifs : les statuts restent ceux validés par l’agence. Aucune réécriture automatique ici.</p>
                      </div>
                    </div>
                    {nextStep.actionLabel ? (
                      <Button type="button" onClick={() => actOnNextStep(nextStep)} className="h-11 shrink-0 bg-slate-950 text-white hover:bg-slate-800">
                        {nextStep.actionLabel}<ChevronRight className="ml-2 h-4 w-4" />
                      </Button>
                    ) : null}
                  </div>
                  <div className="mt-5 grid gap-2 border-t border-current/15 pt-4 sm:grid-cols-2 xl:grid-cols-4">
                    <button type="button" onClick={() => switchToSection("dossier")} className="rounded-xl bg-white/70 p-3 text-left text-sm font-bold hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900">
                      <span className="block text-xs font-semibold opacity-70">{formerAccountReference ? "Référence de dossier" : "Référence de compte"}</span><span className="mt-1 block font-mono">{displayReference || "En cours d’attribution"}</span>{!formerAccountReference && <span className="mt-1 block text-[11px] opacity-70">Votre numéro de dossier « 3M-… » vous sera attribué à l’activation de votre dossier.</span>}
                    </button>
                    <button type="button" onClick={() => switchToSection("documents")} className="rounded-xl bg-white/70 p-3 text-left text-sm font-bold hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900">
                      <span className="block text-xs font-semibold opacity-70">Pièces de la checklist reçues</span><span className="mt-1 block" data-testid="overview-checklist-received">{checklistReceived}/{checklistSummary.total}</span><span className="mt-0.5 block text-[11px] font-medium opacity-70">{stats.totalDocuments} fichier{stats.totalDocuments > 1 ? "s" : ""} dans votre espace (reçus et bilans compris)</span>
                    </button>
                    <button type="button" onClick={() => switchToSection("messages")} className="rounded-xl bg-white/70 p-3 text-left text-sm font-bold hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900">
                      <span className="block text-xs font-semibold opacity-70">Messagerie</span><span className="mt-1 block">{stats.unreadMessages ? `${stats.unreadMessages} non lu${stats.unreadMessages > 1 ? "s" : ""}` : "À jour"}</span>
                    </button>
                    <button type="button" onClick={handleManualRefresh} disabled={isRefreshing} className="rounded-xl bg-white/70 p-3 text-left text-sm font-bold hover:bg-white disabled:cursor-wait focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900">
                      <span className="block text-xs font-semibold opacity-70">Synchronisation</span><span className="mt-1 flex items-center gap-1.5">{isRefreshing ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}{lastSyncedAt ? `Mise à jour à ${new Date(lastSyncedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : "Actualiser"}</span>
                    </button>
                  </div>
                </Card>
              </section>

              <section aria-label="Documents recommandés à compléter">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div><h3 className="text-lg font-bold text-gray-900">Documents à compléter</h3><p className="text-sm text-gray-600">Les pièces complémentaires dépendent de votre destination et restent à confirmer par l’agence.</p></div>
                  <Button type="button" variant="outline" onClick={() => { setActiveTab("documents"); setLocation("/mon-espace?section=documents"); }}><FileText className="mr-2 h-4 w-4" />Ajouter mes documents</Button>
                </div>
                {/* Accueil : résumé compact. La checklist complète (dépôt pièce par pièce) est dans l'onglet Documents. */}
                <div className="rounded-xl border border-indigo-100 bg-white p-4 shadow-sm" data-testid="overview-documents-summary">
                  <p className="text-sm font-semibold text-slate-900"><span className="text-2xl font-black tabular-nums text-indigo-800">{checklistReceived}/{checklistSummary.total}</span> pièces reçues{documentsActionCount > 0 ? ` · ${checklistSummary.missing} à envoyer${checklistSummary.replace > 0 ? `, ${checklistSummary.replace} à corriger` : ""}` : " · toutes les pièces demandées sont reçues"}</p>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-indigo-100" role="progressbar" aria-label="Pièces reçues" aria-valuemin={0} aria-valuemax={checklistSummary.total} aria-valuenow={checklistReceived}><div className="h-full rounded-full bg-indigo-700" style={{ width: `${checklistSummary.total ? Math.round((checklistReceived / checklistSummary.total) * 100) : 0}%` }} /></div>
                  {checklistSummary.firstMissingLabel ? <p className="mt-2 text-sm text-slate-700">Prochaine pièce : <strong>{checklistSummary.firstMissingLabel}</strong></p> : null}
                  <Button type="button" className="mt-3 h-11" onClick={() => switchToSection("documents")} data-testid="overview-open-checklist">Ouvrir ma checklist de pièces</Button>
                </div>
              </section>

              <ClientSpaceMore>
              {agencyProofDocuments.length > 0 ? (
                <Card className="border-emerald-200 bg-emerald-50/60 p-5 shadow-sm" data-testid="client-agency-proofs" role="region" aria-labelledby="client-agency-proofs-title">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 gap-3">
                      <span className="shrink-0 rounded-xl bg-emerald-700 p-3 text-white"><Building2 className="h-5 w-5" aria-hidden="true" /></span>
                      <div>
                        <p className="text-xs font-black uppercase tracking-[0.14em] text-emerald-800">Preuves agence</p>
                        <h3 id="client-agency-proofs-title" className="mt-1 text-lg font-black text-slate-950">{agencyProofDocuments.length} document{agencyProofDocuments.length > 1 ? "s" : ""} remis en agence</h3>
                        <p className="mt-1 text-sm text-slate-700">Visible ici en lecture seule — votre dossier actif n’est pas modifié depuis cet écran.</p>
                        <ul className="mt-2 space-y-1 text-xs text-slate-600">
                          {agencyProofDocuments.slice(0, 3).map((doc) => (
                            <li key={doc.id} className="truncate">• {doc.documentType} — {doc.fileName}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <Button type="button" variant="outline" className="shrink-0 border-emerald-300 bg-white" onClick={() => switchToSection("documents")}>Voir les preuves</Button>
                  </div>
                </Card>
              ) : null}
              <WelcomeJourneyCard evaluationRequired={evaluationRequired} checklistMissing={checklistSummary.missing + checklistSummary.replace} checklistTotal={checklistSummary.total} paymentConfirmed={procedurePaymentConfirmed} agreementSigned={Boolean(workflow?.agreementSigned)} accountAgeDays={cProfile.createdAt ? Math.floor((Date.now() - new Date(cProfile.createdAt as any).getTime()) / 86_400_000) : 0}  procedureKind={resolveProcedureKind(journeyVisaType || journeyProcedureLabel)} onGo={(step) => { if (step === "evaluation") setLocation("/evaluation?source=client-space"); else if (step === "documents") setLocation("/mon-espace?section=documents"); else if (step === "signature") setLocation("/mon-espace?section=signatures"); else setLocation("/mon-espace?section=overview"); }} />
              <ReviewInviteCard approved={["approuve", "visa_approuve"].includes(String(cProfile.dossierStatus))} destination={primaryDestination} visaType={(cProfile as any).visaType} />
              <FlightAfterVisaCard approved={["approuve", "visa_approuve"].includes(String(cProfile.dossierStatus)) || ["approuve", "visa_approuve"].includes(String((activeDossier as any)?.status ?? (activeDossier as any)?.dossierStatus))} destination={primaryDestination} />
              <MyFlightRequestsCard />
              <Card className="border-2 border-blue-200 bg-blue-50/60 p-5 shadow-sm" data-testid="client-appointment-cta">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-black uppercase tracking-[0.14em] text-blue-700">Besoin d’un échange ?</p>
                    <h3 className="mt-1 text-lg font-bold text-slate-950">Prendre rendez-vous avec un conseiller</h3>
                    <p className="mt-1 text-sm text-slate-600">Certains éléments se vérifient mieux de vive voix ou en agence (visa visiteur, pièces originales, questions sur votre dossier). Choisissez un créneau, votre dossier sera préparé pour l’entretien.</p>
                  </div>
                  <a href="/consultation" className="inline-flex h-11 items-center rounded-md bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800">Prendre rendez-vous</a>
                </div>
              </Card>
              <Card className="border-slate-200 bg-white p-5 shadow-sm" data-testid="client-online-services-sync">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.14em] text-blue-700">Services en ligne</p>
                    <h3 className="mt-1 text-lg font-bold text-slate-950">Suivi synchronisé avec le back-office</h3>
                    <p className="mt-1 text-sm text-slate-600">Chaque demande ouverte sur le site apparaît ici dès qu’elle est traitée ou mise à jour par l’équipe.</p>
                  </div>
                  <a href="/services" className="text-sm font-semibold text-blue-800 underline underline-offset-2">Voir tous les services</a>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    { label: "Consultations", count: consultationRequests?.length ?? 0, href: "/consultation", empty: "Réserver" },
                    { label: "Traductions", count: translationRequests?.length ?? 0, href: "/traduction/order", empty: "Commander" },
                    { label: "3M Solutions", count: digitalRequests?.length ?? 0, href: "/3m-solutions", empty: "Demander" },
                    { label: "Assurances", count: insuranceRequests?.length ?? 0, href: "/assurance", empty: "Souscrire" },
                    { label: "e-Visa", count: Array.isArray(evisaReqs?.data) ? evisaReqs.data.length : 0, href: "/evisas", empty: "Explorer" },
                  ].map((item) => (
                    <a key={item.label} href={item.href} className="rounded-xl border border-slate-200 bg-slate-50 p-3 transition hover:border-blue-300 hover:bg-blue-50/50">
                      <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                      <p className="mt-1 text-xs text-slate-600">
                        {item.count > 0 ? `${item.count} demande(s) en cours` : `Aucune demande — ${item.empty}`}
                      </p>
                    </a>
                  ))}
                </div>
              </Card>
              {(consultationRequests?.length || translationRequests?.length) ? (
                <div className="grid gap-4 lg:grid-cols-2">
                  {consultationRequests && consultationRequests.length > 0 && (
                    <Card className="border-indigo-100 bg-white p-5 shadow-sm" data-testid="client-consultation-requests">
                      <h3 className="text-base font-bold text-slate-950">Mes consultations</h3>
                      <div className="mt-3 space-y-2">
                        {consultationRequests.slice(0, 5).map((item) => (
                          <div key={item.id} className="rounded-lg border border-slate-200 p-3">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-semibold text-slate-900">{item.targetCountry || "Consultation"}</p>
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">{item.status}</span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">{item.createdAt ? new Date(item.createdAt).toLocaleDateString("fr-FR") : ""}</p>
                            {item.finalReportContent ? <p className="mt-2 line-clamp-3 text-xs text-emerald-800">Rapport conseiller disponible</p> : null}
                          </div>
                        ))}
                      </div>
                    </Card>
                  )}
                  {translationRequests && translationRequests.length > 0 && (
                    <Card className="border-slate-200 bg-white p-5 shadow-sm" data-testid="client-translation-requests">
                      <h3 className="text-base font-bold text-slate-950">Mes traductions</h3>
                      <div className="mt-3 space-y-2">
                        {translationRequests.slice(0, 5).map((item) => (
                          <div key={item.id} className="rounded-lg border border-slate-200 p-3">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-semibold text-slate-900">{item.sourceDocumentName || item.documentType}</p>
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">{item.status}</span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">{item.sourceLanguageCode} → {item.targetLanguageCode}</p>
                            {item.translatedDocumentUrl ? (
                              <a href={item.translatedDocumentUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs font-semibold text-blue-800 underline">Télécharger</a>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </Card>
                  )}
                </div>
              ) : null}
              <Card className="border-blue-100 bg-white p-5 shadow-sm"><SubmitReview embedded initialFullName={cProfile.fullName} initialEmail={cProfile.email} /></Card>
              {/* Dossier traité par 3M : fiche synthèse validée et présentations aux recruteurs (masqué tant qu'aucune fiche n'existe). */}
              <CandidatePlacementSummaryCard />
              {/* Profil sélectionnable, consentement de placement, CVthèque et offres : outils du placement, réservés à la procédure travail. */}
              {workProcedure && (
                <>
                  <SelectableProfileCard />
                  <PlacementConsentCard />
                  <CvthequePresenceCard />
                  <CandidateOpportunitiesCard />
                </>
              )}
              <ProfileCompletionBar completion={dashboardData.profileCompletion} onEditClick={() => switchToSection("profile")} />
              <NativePushCard />
              <PrivacyDataCard />
              {/* Widgets statistiques et progression */}
              {structuredEvaluation?.available && structuredEvaluation.evaluationId !== null && structuredEvaluation.view.stage !== "not_started" && (
                <div id={EVALUATION_ANCHOR_ID} className="scroll-mt-24">
                  <CandidateEvaluationStatus evaluationId={structuredEvaluation.evaluationId} view={structuredEvaluation.view} onChanged={() => { void structuredEvaluationQuery.refetch(); }} />
                </div>
              )}
              <ClientRemoteSupport enabled={isAuthenticated} />
              <ClientAgenda enabled={isAuthenticated} />
              <ClientReceipts enabled={isAuthenticated} />
              <ClientTimeline enabled={isAuthenticated} />
              <ClientAccount enabled={isAuthenticated} />
              <SentBilanViewer enabled={isAuthenticated} />
              <CandidateStudyApplications enabled={isAuthenticated} />
              <ClientOpportunities destination={primaryDestination} projectType={latestEvaluation?.projectType} visaType={latestEvaluation?.visaType ?? activeDossier?.visaType ?? activeAgencyDossier?.visaType} />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card className="p-5 border-slate-200 bg-white shadow-sm" data-testid="client-evaluation-status-card">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Évaluation</p>
                      <h3 className="mt-1 text-base font-bold text-gray-900">{evaluationStatusLabel}</h3>
                    </div>
                    <div className="rounded-xl bg-[#f3efe4] p-3 text-[#0a2b5c]"><ClipboardList className="h-6 w-6" aria-hidden="true" /></div>
                  </div>
                  <p className="mt-3 text-xs leading-5 text-slate-700">{evaluationStatusDetail}</p>
                  {evaluationCaseNumber ? (
                    <p className="mt-2 font-mono text-xs font-bold text-slate-900">Réf. {evaluationCaseNumber}</p>
                  ) : null}
                  {reviewDueLabel && <p className="mt-2 text-xs font-semibold text-slate-800">Revue estimée au plus tard le {reviewDueLabel}</p>}
                  {validatedEvaluationResponse && <p className="mt-2 text-xs font-semibold text-emerald-800">Réponse validée par l’agence.</p>}
                  {evaluationRequired ? (
                    <Button type="button" onClick={openEvaluation} className="mt-3 h-10 bg-[#0a2b5c] text-white hover:bg-[#061a36]">Faire mon évaluation</Button>
                  ) : latestEvaluation && !validatedEvaluationResponse ? (
                    <p className="mt-3 text-[11px] leading-5 text-slate-600">Suivi actif : e-mail + notifications dans cet espace dès qu’une réponse est publiée.</p>
                  ) : null}
                </Card>
                <Card className="p-5 border-blue-100 bg-white shadow-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Complétion profil</p>
                      <h3 className="text-2xl font-bold text-gray-900 mt-1">{stats.profileCompletionPercent}%</h3>
                    </div>
                    <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
                      <User className="w-6 h-6" />
                    </div>
                  </div>
                  <div className="w-full bg-gray-100 h-2 rounded-full mt-4 overflow-hidden">
                    <div className="bg-blue-600 h-full rounded-full transition-all duration-500" style={{ width: `${stats.profileCompletionPercent}%` }} />
                  </div>
                </Card>

                <Card className="p-5 border-emerald-100 bg-white shadow-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Pièces de votre checklist</p>
                      <h3 className="text-2xl font-bold text-gray-900 mt-1" data-testid="checklist-received">{checklistReceived}/{checklistSummary.total}</h3>
                    </div>
                    <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
                      <FileText className="w-6 h-6" />
                    </div>
                  </div>
                  <p className="text-xs text-emerald-700 mt-4 font-medium">{checklistSummary.missing + checklistSummary.replace > 0 ? `${checklistSummary.missing + checklistSummary.replace} à envoyer ou à corriger` : "Toutes les pièces demandées sont reçues"}</p>
                </Card>

                <Card className="p-5 border-amber-100 bg-white shadow-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Messages non lus</p>
                      <h3 className="text-2xl font-bold text-gray-900 mt-1">{stats.unreadMessages}</h3>
                    </div>
                    <div className="p-3 bg-amber-50 text-amber-600 rounded-xl">
                      <MessageSquare className="w-6 h-6" />
                    </div>
                  </div>
                  <p className="text-xs text-amber-700 mt-4 font-medium">Réponses de l'administrateur</p>
                </Card>
              </div>

              {/* Jauge unique : phase client + prochaine action (sans micro-statuts techniques) */}
              <Card className="border-blue-100 bg-white p-6 shadow-sm">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <h3 className="flex items-center gap-2 text-lg font-bold text-slate-950">
                    <ShieldCheck className="h-5 w-5 text-blue-600" />
                    Avancement de votre procédure
                  </h3>
                  <p className="text-xs font-semibold text-slate-600" aria-live="polite">
                    Sync agence {lastSyncedAt ? `· ${new Date(lastSyncedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : "· en cours"}
                  </p>
                </div>
                <ClientPhaseGauge
                  programId={journeyProgramId}
                  domainId={journeyDomainId}
                  dossierStatus={cProfile.dossierStatus}
                  destination={primaryDestination}
                  visaType={journeyVisaType}
                  procedureLabel={journeyProcedureLabel}
                  evaluationStatus={cProfile.evaluationDeclarationStatus}
                  paymentConfirmed={procedurePaymentConfirmed}
                  progressOverride={journeyProgress}
                />
                <Button type="button" variant="outline" className="mt-4" onClick={() => switchToSection("dossier")}>
                  Voir le parcours détaillé<ChevronRight className="ml-2 h-4 w-4" />
                </Button>
              </Card>

              <CandidateSynthesisCard destination={latestEvaluation?.destinationCountry ?? primaryDestination} projectType={latestEvaluation?.projectType} projectDetails={latestEvaluation?.projectDetails} columns={latestEvaluation?.declaredColumns} documents={checklistDocuments} />
              <ClientProgramPlan projectType={latestEvaluation?.projectType} country={latestEvaluation?.destinationCountry ?? primaryDestination} projectDetails={latestEvaluation?.projectDetails} columns={latestEvaluation?.declaredColumns} uploadedDocuments={checklistDocuments} documentLines={planDocumentLines} onOpenDocuments={() => switchToSection("documents")} onEditEvaluation={openEvaluation} />

              <ClientAppointmentRequest
                dossierNumber={cProfile.dossierNumber === "N/A" ? null : cProfile.dossierNumber}
                messages={messages}
                onRequested={handleManualRefresh}
              />

              {/* Résumé des dernières activités */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Card className="p-6 border-gray-200 bg-white shadow-sm">
                  <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
                    <Plane className="w-5 h-5 text-purple-600" />
                    Derniers vols sauvegardés
                  </h3>
                  {favoriteFlights.length === 0 ? (
                    <p className="text-sm text-gray-500">Aucun vol favori pour l'instant.</p>
                  ) : (
                    <div className="space-y-3">
                      {favoriteFlights.slice(0, 3).map((f: any) => (
                        <div key={f.id} className="p-3 bg-gray-50 rounded-xl border border-gray-100 flex items-center justify-between">
                          <div>
                            <p className="font-semibold text-gray-900">{f.departureCity} ➔ {f.arrivalCity}</p>
                            <p className="text-xs text-gray-500">{f.airline} • {f.price} {f.currency || "XAF"}</p>
                          </div>
                          <Button onClick={() => setLocation("/flights")} size="sm" variant="outline">
                            Voir
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card className="p-6 border-gray-200 bg-white shadow-sm">
                  <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
                    <FileText className="w-5 h-5 text-blue-600" />
                    Derniers documents joints
                  </h3>
                  {agencyDocuments.length === 0 && candidateFiles.length === 0 && evaluationUploads.length === 0 ? (
                    <p className="text-sm text-gray-500">Aucun document téléversé pour le moment.</p>
                  ) : (
                    <div className="space-y-3">
                      {[...agencyDocuments, ...candidateFiles, ...evaluationUploads].slice(0, 3).map((doc: any) => (
                        <div key={`${doc.source ?? "doc"}-${doc.id}`} className="p-3 bg-gray-50 rounded-xl border border-gray-100 flex items-center justify-between">
                          <div className="truncate">
                            <p className="font-semibold text-gray-900 truncate">{doc.documentName || doc.fileName}</p>
                            <p className="text-xs text-gray-500">{doc.documentType || doc.fileType}</p>
                          </div>
                          <span className="text-xs px-2.5 py-1 bg-blue-50 text-blue-700 font-semibold rounded-full">
                            Actif
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
              </ClientSpaceMore>
            </div>
          )}

          {activeTab === "dossier" && (evaluationRequired && !agreementAfterPaymentRequired ? evaluationGateCard : (
            <div className="space-y-6">
              {agreementAfterPaymentRequired ? agreementProtocolCard : null}
              <Card className="p-6 border-blue-100 bg-white shadow-sm">
                <h3 className="text-lg font-bold text-gray-900 mb-4">Dossier d'immigration actif ({displayReference})</h3>
                <DossierProgressTimeline procedure={procedureForUi} dossierStatus={cProfile.dossierStatus} dossierKey={cProfile.dossierNumber} evaluationDeclarationStatus={cProfile.evaluationDeclarationStatus} />
              </Card>
              <CandidateSynthesisCard destination={latestEvaluation?.destinationCountry ?? primaryDestination} projectType={latestEvaluation?.projectType} projectDetails={latestEvaluation?.projectDetails} columns={latestEvaluation?.declaredColumns} documents={checklistDocuments} />
              <ClientProgramPlan projectType={latestEvaluation?.projectType} country={latestEvaluation?.destinationCountry ?? primaryDestination} projectDetails={latestEvaluation?.projectDetails} columns={latestEvaluation?.declaredColumns} uploadedDocuments={checklistDocuments} documentLines={planDocumentLines} onOpenDocuments={() => switchToSection("documents")} onEditEvaluation={openEvaluation} />
              <ProcedureMilestoneTrack track={journeyProgress.procedureTrack} className="mb-4" />
              <CandidateCountryJourney
                officialProgress={journeyProgress}
                programId={journeyProgramId}
                domainId={journeyDomainId}
                destination={primaryDestination}
                visaType={journeyVisaType}
                procedureLabel={journeyProcedureLabel}
                dossierStatus={cProfile.dossierStatus}
                evaluationStatus={cProfile.evaluationDeclarationStatus}
                evaluationClientConfirmed={Boolean(workflow?.evaluationClientConfirmed || (activeDossier as any)?.evaluationClientConfirmedAt)}
                bilanAvailable={Boolean(
                  (activeDossier as any)?.evaluationDeliveryStatus === "sent"
                  || (activeDossier as any)?.evaluationReportPdfUrl
                  || (activeDossier as any)?.evaluationReportPdfKey
                  || latestEvaluation?.finalResponseSentAt,
                )}
                evaluationReportPdfUrl={(activeDossier as any)?.evaluationReportPdfUrl ?? null}
                activationRequested={Boolean((activeDossier as any)?.activationRequestedAt) || Boolean(workflow?.activationRequested)}
                paymentConfirmed={procedurePaymentConfirmed}
                documents={[...(agencyDocuments ?? []), ...(candidateFiles ?? []), ...evaluationUploads].map((document: any) => ({ documentName: document.documentName ?? document.fileName, documentType: document.documentType ?? document.fileType, documentUrl: document.documentUrl ?? document.url, verificationStatus: document.verificationStatus }))}
              />
              {evaluationRequired && (
                <Card className="border-2 border-[#0a2b5c]/25 bg-[#fffdf7] p-6 shadow-sm" role="region" aria-labelledby="dossier-evaluation-title">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div><p className="section-kicker">Prochaine étape</p><h3 id="dossier-evaluation-title" className="mt-1 text-xl font-black text-slate-950">Compléter l’évaluation rapide</h3><p className="mt-2 text-sm leading-6 text-slate-700">Cette étape doit être terminée avant l’examen des documents et la poursuite du dossier.</p></div>
                    <Button type="button" onClick={openEvaluation} className="h-12 shrink-0 bg-[#0a2b5c] text-white hover:bg-[#061a36]"><ClipboardList className="mr-2 h-4 w-4" aria-hidden="true" />Ouvrir l’évaluation</Button>
                  </div>
                </Card>
              )}
              {!agreementAfterPaymentRequired ? agreementProtocolCard : null}

              {officialClientDocuments.length > 0 && (
                <Card className="border-indigo-200 bg-indigo-50/40 shadow-sm" data-testid="client-official-documents">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-indigo-950"><Download className="h-5 w-5 text-indigo-700" />Protocoles et reçus personnalisés</CardTitle>
                    <p className="text-sm leading-6 text-indigo-900">Les documents validés par l’agence restent disponibles ici en téléchargement. Un reçu n’apparaît qu’après validation et signature administrative.</p>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2">
                    {officialClientDocuments.map((document: any) => {
                      const documentUrl = document.documentUrl ?? document.url;
                      const label = `${document.documentName ?? document.fileName ?? "Document officiel"}`;
                      const isReceipt = /reçu|receipt|justificatif_paiement/i.test(`${label} ${document.documentType ?? ""}`);
                      return <div key={document.id ?? documentUrl} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-white p-3">
                        <div className="min-w-0"><p className="truncate text-sm font-bold text-slate-900">{isReceipt ? "Reçu de paiement" : "Protocole d’accord"}</p><p className="truncate text-xs text-slate-500">{label}</p></div>
                        <Button asChild type="button" size="sm" className="shrink-0 bg-indigo-700 text-white hover:bg-indigo-800"><a href={documentUrl} target="_blank" rel="noopener noreferrer" download aria-label={`Télécharger ${label}`}><Download className="mr-1.5 h-4 w-4" />PDF</a></Button>
                      </div>;
                    })}
                  </CardContent>
                </Card>
              )}
              {Boolean(workflow?.showSecondAgreement) && (
                <Card className="border-emerald-200 bg-white shadow-sm" aria-labelledby="client-protocol-two-title" data-testid="client-protocol-two">
                  <CardHeader>
                    <CardTitle id="client-protocol-two-title" className="flex items-center gap-2 text-emerald-950">
                      <ShieldCheck className="h-5 w-5 text-emerald-700" /> Protocole N°02 — post-sélection
                    </CardTitle>
                    <p className="text-sm leading-6 text-slate-600">
                      Votre sélection a été validée
                      {workflow?.secondAgreementEmployer ? ` auprès de ${workflow.secondAgreementEmployer}` : ""}
                      {workflow?.secondAgreementPosition ? ` pour le poste « ${workflow.secondAgreementPosition} »` : ""}.
                      Lisez le second protocole, choisissez la formule si un barème est publié pour votre destination, puis signez.
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 p-3 text-sm text-emerald-950">
                      <p className="font-semibold">Employeur / partenaire : {workflow?.secondAgreementEmployer || "À confirmer"}</p>
                      <p className="mt-1">Poste / projet : {workflow?.secondAgreementPosition || "À confirmer"}</p>
                    </div>
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-slate-800">Formule tarifaire (si proposée pour votre destination)</p>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {([
                          ["integral", "Règlement intégral"],
                          ["echelonne", "Échelonné"],
                          ["garanti", "Sortie visa"],
                        ] as const).map(([value, label]) => (
                          <label key={value} className={`flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm ${protocolTwoFormula === value ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white"}`}>
                            <input type="radio" name="protocol-two-formula" checked={protocolTwoFormula === value} onChange={() => setProtocolTwoFormula(value)} />
                            {label}
                          </label>
                        ))}
                      </div>
                      <p className="text-xs text-slate-500">Pour les destinations sans barème publié, le texte reste générique : aucun montant n’est inventé.</p>
                    </div>
                    <label className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
                      <input type="checkbox" className="mt-1 h-4 w-4" checked={protocolTwoAccepted} onChange={(event) => setProtocolTwoAccepted(event.target.checked)} disabled={signSecondAgreementMutation.isPending} />
                      <span>J’ai lu le Protocole N°02, compris qu’il ne garantit ni visa ni emploi, et j’accepte de poursuivre l’accompagnement post-sélection.</span>
                    </label>
                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <label htmlFor="client-protocol-two-signature" className="text-sm font-semibold text-slate-800">Nom complet du signataire</label>
                        <input id="client-protocol-two-signature" value={protocolTwoSignatureName} onChange={(event) => setProtocolTwoSignatureName(event.target.value)} maxLength={255} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="Votre nom complet" disabled={signSecondAgreementMutation.isPending} />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-800">Signature</p>
                        <SignatureCanvas onSignatureChange={setProtocolTwoSignatureDataUrl} />
                      </div>
                    </div>
                    <Button
                      type="button"
                      className="w-full bg-emerald-800 text-white hover:bg-emerald-900"
                      disabled={!protocolTwoAccepted || !protocolTwoSignatureName.trim() || !protocolTwoSignatureDataUrl || !(activeDossier?.dossierNumber || activeAgencyDossier?.dossierNumber) || signSecondAgreementMutation.isPending}
                      onClick={() => (activeDossier?.dossierNumber || activeAgencyDossier?.dossierNumber) && protocolTwoSignatureDataUrl && signSecondAgreementMutation.mutate({
                        dossierNumber: String(activeDossier?.dossierNumber || activeAgencyDossier?.dossierNumber),
                        signatureName: protocolTwoSignatureName.trim(),
                        signatureDataUrl: protocolTwoSignatureDataUrl,
                        formulaChosen: protocolTwoFormula || undefined,
                      })}
                    >
                      {signSecondAgreementMutation.isPending ? "Signature du Protocole N°02…" : "Signer le Protocole N°02"}
                    </Button>
                  </CardContent>
                </Card>
              )}

              {/* Suivi e-Visa en direct */}
              <Card className="p-6 border-slate-200 bg-white shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-blue-900 flex items-center gap-2">
                    <Plane className="w-5 h-5 text-blue-600" />
                    Suivi de vos demandes e-Visa
                  </h3>
                  <span className="text-xs font-bold bg-blue-700 text-white px-3 py-1 rounded-full uppercase">Temps réel</span>
                </div>
                {(() => {
                  const list = Array.isArray(evisaReqs?.data) ? evisaReqs.data : [];
                  if (list.length === 0) {
                    return (
                      <div className="text-center py-6 text-gray-500 bg-white/60 rounded-xl border border-dashed border-blue-200">
                        <p className="text-sm">Aucune demande d'e-Visa active pour l'e-mail {cProfile.email}.</p>
                        <Button onClick={() => setLocation("/evisas")} className="mt-3 bg-blue-600 hover:bg-blue-700 text-white text-xs">
                          Explorer les destinations e-Visa
                        </Button>
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-4">
                      {list.map((ev: any) => {
                        const stepIndex = ev.status === 'approved' ? 3 : ev.status === 'processing' ? 2 : ev.status === 'rejected' ? 3 : 1;
                        const percent = ev.status === 'approved' ? 100 : ev.status === 'processing' ? 66 : ev.status === 'rejected' ? 100 : 33;
                        return (
                          <div key={ev.id} className="bg-white p-5 rounded-xl border border-blue-100 shadow-sm space-y-4">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-gray-900 text-base">{ev.countryName} ({ev.countryCode.toUpperCase()})</span>
                                  <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold uppercase ${
                                    ev.status === 'approved' ? 'bg-green-100 text-green-800' :
                                    ev.status === 'rejected' ? 'bg-red-100 text-red-800' :
                                    'bg-amber-100 text-amber-800'
                                  }`}>
                                    {ev.status === 'approved' ? 'Approuvé' : ev.status === 'rejected' ? 'Refusé' : 'En attente consulaire'}
                                  </span>
                                </div>
                                <p className="text-xs text-gray-500 mt-1">Soumis le : {new Date(ev.createdAt).toLocaleDateString('fr-FR')} — Frais totaux : {ev.totalCost} {ev.currency}</p>
                              </div>
                              <div className="text-right flex flex-col items-end gap-2">
                                <div>
                                  <span className="text-xs font-mono text-gray-600 block mb-1">ID Demande : #{ev.id}</span>
                                  <span className="text-xs text-blue-600 font-semibold bg-blue-50 px-3 py-1 rounded-lg">
                                    {ev.status === 'approved' ? 'Approuvé' : 'Vérification en cours'}
                                  </span>
                                </div>
                                {ev.issuedPdfUrl && (
                                  <Button
                                    onClick={() => window.open(ev.issuedPdfUrl, '_blank')}
                                    className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs px-3 py-1.5 h-auto flex items-center gap-1.5 shadow-sm"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    Télécharger mon e-Visa
                                  </Button>
                                )}
                              </div>
                            </div>

                            {/* Barre de progression visuelle e-Visa */}
                            <div className="space-y-2 pt-2 border-t border-gray-100">
                              <div className="flex justify-between text-xs font-medium text-gray-600">
                                <span className={stepIndex >= 1 ? 'text-blue-700 font-bold' : ''}>1. Soumission</span>
                                <span className={stepIndex >= 2 ? 'text-blue-700 font-bold' : ''}>2. Vérification pièces</span>
                                <span className={stepIndex >= 3 ? 'text-blue-700 font-bold' : ''}>3. Traitement consulaire & Décision</span>
                              </div>
                              <div className="w-full bg-gray-100 h-2.5 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${
                                    ev.status === 'rejected' ? 'bg-red-500' : ev.status === 'approved' ? 'bg-emerald-600' : 'bg-blue-600'
                                  }`}
                                  style={{ width: `${percent}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </Card>

              {agencyDocuments && agencyDocuments.length > 0 && (
                <AgencyDocumentsPanel documents={agencyDocuments as any[]} candidateName={cProfile.fullName} candidateEmail={cProfile.email} dossierNumber={cProfile.dossierNumber} />
              )}
              {insuranceRequests && insuranceRequests.length > 0 && (
                <Card className="p-6 border-blue-100 bg-white shadow-sm">
                  <h3 className="text-lg font-bold text-gray-900 mb-4">Mes assurances voyage</h3>
                  <div className="grid gap-3 md:grid-cols-2">
                    {insuranceRequests.map((item: any) => (
                      <div key={item.id} className="rounded-xl border border-slate-200 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">{item.reference}</p>
                            <p className="text-xs text-slate-500">{item.destinationCountry} · {item.coveragePlan}</p>
                          </div>
                          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-700">{item.status}</span>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {item.couponFileName && <Button type="button" variant="outline" size="sm" onClick={() => downloadInsuranceCoupon(item.id)}><Download className="mr-2 h-3.5 w-3.5" />Coupon</Button>}
                          {item.attestationFileName ? <Button type="button" size="sm" onClick={() => downloadInsuranceAttestation(item.id)}><Download className="mr-2 h-3.5 w-3.5" />Attestation</Button> : <span className="text-xs text-slate-500">Attestation en attente</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
              {digitalRequests && digitalRequests.length > 0 && (
                <Card className="p-6 border-slate-200 bg-white shadow-sm" data-testid="client-digital-requests">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-bold text-gray-900">Mes demandes 3M Solutions</h3>
                    <a href="/3m-solutions" className="text-sm font-semibold text-blue-800 underline underline-offset-2">Nouvelle demande</a>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {digitalRequests.map((item) => (
                      <div key={item.id} className="rounded-xl border border-slate-200 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">{item.reference}</p>
                            <p className="text-xs text-slate-500">{item.service}{item.organization ? ` · ${item.organization}` : ""}</p>
                          </div>
                          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-700">{item.status}</span>
                        </div>
                        <p className="mt-2 line-clamp-3 text-xs text-slate-600">{item.message}</p>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          ))}

          {activeTab === "signatures" && (
            <SignableDocumentsPanel
              activeDossier={agreementDossier ? {
                dossierNumber: agreementDossier.dossierNumber,
                agreementSigned: agreementDossier.agreementSigned,
                // Même règle que le bandeau « Ouvrir le protocole » : le paiement de la procédure affichée (en ligne ou agence) suffit.
                paymentStatus: agreementAfterPaymentRequired || procedurePaymentConfirmed || String(activeDossier?.paymentStatus ?? activeAgencyDossier?.paymentStatus).toUpperCase() === "SUCCESS"
                  ? "SUCCESS"
                  : (activeDossier?.paymentStatus ?? activeAgencyDossier?.paymentStatus ?? null),
              } : null}
              documents={agencyDocuments as any[]}
              onOpenProtocol={openProtocol}
            />
          )}

          {activeTab === "documents" && (evaluationRequired ? evaluationGateCard : (
            <div className="space-y-6" data-testid="client-document-center">
              {(() => {
                const evaluationFormDocs = [
                  ...(agencyDocuments as any[] ?? []),
                  ...caseVaultDocuments.map((document) => ({
                    documentName: document.fileName,
                    documentType: document.documentType,
                    documentUrl: null as string | null,
                    caseDocumentId: document.id,
                  })),
                ].filter((document) => /formulaire.*évaluation|évaluation préliminaire/i.test(`${document.documentType ?? ""} ${document.documentName ?? ""}`));
                if (!evaluationFormDocs.length) return null;
                const first = evaluationFormDocs[0];
                const destinationLabel = primaryDestination || activeDossier?.destination || "votre destination";
                return (
                  <Card className="field-note p-5 shadow-sm" data-testid="country-evaluation-form-note">
                    <p className="text-xs font-black uppercase tracking-[0.14em] text-teal-800">Formulaire à remplir — {destinationLabel}</p>
                    <h3 className="mt-1 text-lg font-bold text-slate-950">Votre formulaire d’évaluation préliminaire est dans le coffre</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-700">
                      Ce PDF sert à préparer votre orientation {destinationLabel} avec un conseiller 3M (profil, études, expérience, langues, budget, objectif).
                      Ce n’est <strong>pas</strong> une demande de visa ni une garantie d’admission. Remplissez-le, enregistrez-le sous votre nom, puis redéposez-le ici.
                    </p>
                    <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-slate-700">
                      <li>Téléchargez le formulaire ci-dessous (ou celui reçu par e-mail).</li>
                      <li>Complétez tous les champs demandés — sans numéro de passeport ni données bancaires.</li>
                      <li>Enregistrez le fichier, puis déposez-le dans « Déposer vos pièces ».</li>
                    </ol>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {first.documentUrl ? (
                        <Button asChild type="button" className="bg-teal-700 text-white hover:bg-teal-800">
                          <a href={downloadHrefFor(first.documentUrl, first.fileName)} target="_blank" rel="noreferrer" download>
                            <Download className="mr-2 h-4 w-4" />Télécharger le formulaire
                          </a>
                        </Button>
                      ) : first.caseDocumentId ? (
                        <Button type="button" className="bg-teal-700 text-white hover:bg-teal-800" onClick={() => { void downloadCaseDocument(first.caseDocumentId); }}>
                          <Download className="mr-2 h-4 w-4" />Télécharger le formulaire
                        </Button>
                      ) : null}
                      <Button type="button" variant="outline" className="border-teal-300 text-teal-900" onClick={() => document.getElementById("client-document-dropzone")?.scrollIntoView({ behavior: scrollBehavior(), block: "start" })}>
                        Déposer le PDF rempli
                      </Button>
                    </div>
                  </Card>
                );
              })()}
              <Card className="border-blue-200 bg-3m-chart p-6 text-white shadow-md" aria-labelledby="document-center-title" data-testid="client-coffre-hero">
                <p className="section-kicker on-dark">Espace candidat · coffre-fort documentaire</p>
                <h2 id="document-center-title" className="mt-2 text-2xl text-white">Votre coffre : dépôt, manquants et suivi</h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">Jusqu’à 16 documents par dossier. Accès sécurisé (votre compte + équipe 3M). Pièces manquantes visibles ci-dessous ; notifications dans Mon espace quand une pièce est reçue ou à corriger. Lecture seule des dossiers actifs.</p>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl bg-white/10 p-3"><p className="text-[11px] font-semibold text-blue-200">Pièces reçues</p><p className="mt-1 text-xl font-black tabular-nums">{checklistReceived}<span className="text-sm font-semibold text-blue-200">/{checklistSummary.total}</span></p></div>
                  <div className="rounded-xl bg-white/10 p-3"><p className="text-[11px] font-semibold text-blue-200">À compléter</p><p className="mt-1 text-xl font-black tabular-nums">{documentsActionCount}</p></div>
                  <div className="rounded-xl bg-white/10 p-3"><p className="text-[11px] font-semibold text-blue-200">Depuis votre espace</p><p className="mt-1 text-xl font-black tabular-nums">{candidateDocumentCount}</p></div>
                  <div className="rounded-xl bg-white/10 p-3"><p className="text-[11px] font-semibold text-blue-200">Par l’agence</p><p className="mt-1 text-xl font-black tabular-nums">{agencyDocumentCount}</p></div>
                </div>
              </Card>

              <section aria-label="Checklist documentaire à préparer">
                <DossierDocumentChecklist scope={checklistScope} destination={primaryDestination} projectType={latestEvaluation?.projectType} documents={checklistDocuments} customRequirements={customRequirements} clarifications={documentClarifications} onOpenDocuments={() => switchToSection("documents")} onRequestClarification={openDocumentClarification} onUploadClarification={setUploadClarification} onUploaded={refreshDocuments} />
              </section>

              <DocumentExplorer
                audience="candidate"
                title="Mes fichiers"
                zipName="mes-documents-3m"
                rows={[
                  ...((candidateFiles ?? []) as any[]).map((file) => ({ ...file, explorerKey: `cf-${file.id}` })),
                  ...evaluationUploads.map((document) => ({ ...document, explorerKey: `ev-${document.id}` })),
                  ...((agencyDocuments ?? []) as any[]).map((document) => ({ ...document, source: document.source ?? "agency_scan", explorerKey: `ad-${document.id}` })),
                  ...caseVaultDocuments.map((document) => ({ id: document.id, explorerKey: `cv-${document.id}`, fileName: document.fileName, documentType: document.documentType, reviewStatus: document.reviewStatus, uploadedAt: (document as any).uploadedAt ?? (document as any).createdAt })),
                ]}
                marks={documentMarks.data}
                folderOverrides={documentFolders.data?.folders}
                onMove={(key, folder) => moveDocumentFolder.mutate({ fileKey: key, folder })}
                onReplace={(item) => setReplacing({ name: item.name, comment: item.comment })}
              />
              <Dialog open={Boolean(replacing)} onOpenChange={(open) => { if (!open) setReplacing(null); }}>
                <DialogContent className="max-w-2xl">
                  <DialogHeader>
                    <DialogTitle>Remplacer « {replacing?.name} »</DialogTitle>
                    <DialogDescription>{replacing?.comment ? `Motif du refus : ${replacing.comment}. ` : ""}Déposez la version corrigée : elle sera vérifiée par un conseiller.</DialogDescription>
                  </DialogHeader>
                  <DocumentUploader dossierNumber={cProfile.dossierNumber} singleFile onUploadSuccess={() => { setReplacing(null); refreshDocuments(); }} />
                </DialogContent>
              </Dialog>

              <section aria-label="Statut de vos dépôts">
                <ClientUploadedDocumentsStatus documents={[...(candidateFiles ?? []), ...evaluationUploads, ...(agencyDocuments ?? []), ...caseVaultDocuments.map((document) => ({ documentName: document.fileName, documentType: document.documentType, verificationStatus: document.reviewStatus, status: document.reviewStatus }))] as any[]} />
              </section>

              <DocumentClarificationHistoryPanel clarifications={documentClarifications as any[]} onUpload={setUploadClarification} />
              {uploadClarification && <Card className="field-note p-6 shadow-sm"><div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-bold text-slate-950">Déposer la pièce après clarification</h3><p className="mt-1 text-sm text-slate-600">La pièce sera liée à l’échange « {uploadClarification.documentLabel} » et restera en vérification jusqu’au contrôle humain.</p></div><Button type="button" variant="outline" size="sm" onClick={() => setUploadClarification(null)}>Fermer</Button></div><DocumentUploader dossierNumber={cProfile.dossierNumber} clarificationRequestId={uploadClarification.id} clarificationDocumentLabel={uploadClarification.documentLabel} singleFile onUploadSuccess={() => { setUploadClarification(null); void Promise.all([trpcUtils.candidate.getDocumentClarifications.invalidate(), trpcUtils.candidate.getMyAgencyDocuments.invalidate(), refetchCaseTracking(), refetch()]); }} /></Card>}

              <section aria-label="Documents synchronisés agence et client">
                <CaseDocumentsPanel documents={caseVaultDocuments} onDownload={(documentId) => { void downloadCaseDocument(documentId); }} />
              </section>

              {agencyDocuments && agencyDocuments.length > 0 && (
                <AgencyDocumentsPanel documents={agencyDocuments as any[]} candidateName={cProfile.fullName} candidateEmail={cProfile.email} dossierNumber={cProfile.dossierNumber} />
              )}

              <Card className="p-6 border-blue-100 bg-white shadow-sm" data-testid="client-document-dropzone">
                <h3 className="text-lg font-bold text-gray-900 mb-2">Déposer vos pièces dans le coffre</h3>
                <p className="mb-3 text-sm text-slate-600">Choisissez la pièce manquante (jusqu’à 16), puis déposez le fichier. Transmission chiffrée, accès limité à votre compte et à l’équipe 3M, statut contrôlé par l’agence — vous êtes notifié dès qu’une pièce est reçue ou à corriger.</p>
                <p className="mb-4 rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2.5 text-xs leading-5 text-slate-700" data-testid="client-docs-privacy-note">
                  <strong>Qui y a accès :</strong> votre compte candidat et l’équipe 3M affectée à votre dossier.{" "}
                  <strong>Pourquoi :</strong> pour instruire votre procédure et demander des corrections si besoin — jamais pour une publication publique.{" "}
                  <a href="/politique-confidentialite" className="font-bold text-blue-800 underline underline-offset-2 hover:text-blue-950">Politique de confidentialité</a>
                </p>
                <DocumentUploader
                  dossierNumber={cProfile.dossierNumber}
                  requirementOptions={buildRequirementOptions(primaryDestination, latestEvaluation?.projectType, customRequirements, checklistScope)}
                  onUploadSuccess={() => {
                    void trpcUtils.candidate.getMyAgencyDocuments.invalidate();
                    void refetchCaseTracking();
                    void refetch();
                  }}
                />
              </Card>

              <section aria-labelledby="client-history-title">
                <h3 id="client-history-title" className="mb-3 text-base font-bold text-gray-900">Historique des évaluations et comparaisons</h3>
                <div className="space-y-4">
                  <EvaluationHistoryPanel evaluations={evaluations as any[]} candidateName={cProfile.fullName} candidateEmail={cProfile.email} />
                  <SavedDestinationComparisonsPanel />
                </div>
              </section>
            </div>
          ))}

          {activeTab === "notifications" && (
            <div className="space-y-6" data-testid="notifications-section">
              <ClientNotificationsInbox
                notifications={(caseTrackingData?.notifications ?? []) as any[]}
                onChanged={() => { void refetchCaseTracking(); }}
              />
            </div>
          )}

          {activeTab === "profile" && (
            <div className="space-y-6">
              <ClientProfilePanel />
            </div>
          )}

          {activeTab === "messages" && (
            <div className="space-y-6">
              <div className="premium-surface mb-2 flex flex-col gap-4 rounded-2xl border-blue-100/80 bg-blue-50/70 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-700">Espace client</p>
                  <h3 className="premium-section-title mt-1 text-lg sm:text-xl">
                    Messagerie avec votre conseiller 3M TRAVEL AGENCY
                  </h3>
                  <p className="premium-copy mt-1 text-sm">
                    Posez vos questions à l’équipe ou écrivez directement sur WhatsApp ({COMPANY_CONTACTS.yaounde.whatsappNumber}).
                  </p>
                </div>
                <ClientAdvisorWhatsApp dossierNumber={paymentDossierNumber || displayReference} fullName={cProfile.fullName} compact />
              </div>
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div>
                  <h4 className="mb-3 text-sm font-bold text-slate-900">Assistance 3M TRAVEL AGENCY</h4>
                  <AureolAssistantChat />
                </div>
                <div>
                  <h4 className="mb-3 text-sm font-bold text-slate-900">Messages Agence & Conseiller</h4>
                  <ClientMessagesPanel />
                </div>
              </div>
            </div>
          )}
	        </div>
	      </div>
      {nextStep.actionLabel ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(15,23,42,0.12)] backdrop-blur md:hidden" data-testid="client-sticky-next-step">
          <div className="mx-auto flex max-w-7xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-black uppercase tracking-[0.12em] text-blue-700">{nextStep.eyebrow}</p>
              <p className="truncate text-sm font-bold text-slate-950">{nextStep.title}</p>
            </div>
            <Button type="button" onClick={() => actOnNextStep(nextStep)} className="h-11 shrink-0 bg-blue-800 text-white hover:bg-blue-900">
              {nextStep.action.kind === "link" && /wa\.me\//i.test(nextStep.action.href) ? <MessageCircle className="mr-2 h-4 w-4" /> : null}
              {nextStep.actionLabel}
            </Button>
          </div>
        </div>
      ) : null}
      <Dialog open={agreementPreviewOpen} onOpenChange={(open) => { if (!open) setAgreementPreviewOpen(false); }}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-blue-950"><FileText className="h-5 w-5 text-indigo-700" />Aperçu du PDF signé</DialogTitle>
            <DialogDescription>Vérifiez le contenu, votre nom et votre signature avant la validation finale et l’envoi par e-mail.</DialogDescription>
          </DialogHeader>
          <div className="mx-auto w-full max-w-2xl overflow-hidden rounded-xl border border-slate-300 bg-slate-100 p-3" data-testid="signed-agreement-preview">
            <div className="bg-white p-6 shadow-sm">
              <div className="rounded-t-lg bg-[#0f2460] px-5 py-4 text-white"><p className="text-lg font-black tracking-wide">3M TRAVEL AGENCY</p><p className="text-xs text-blue-100">Protocole d’accord N°01 — exemplaire signé</p></div>
              <div className="border-b border-amber-500 px-5 py-4 text-xs text-slate-600"><p>Dossier : <strong>{activeDossier?.dossierNumber ?? "—"}</strong></p><p>Candidat : <strong>{cProfile.fullName}</strong></p></div>
              <div className="max-h-64 overflow-y-auto whitespace-pre-line px-5 py-5 text-sm leading-6 text-slate-700">{INITIAL_AGREEMENT_PROTOCOL}</div>
              <div className="mt-3 border-t border-slate-200 px-5 pt-4"><p className="font-bold text-blue-950">Signature électronique du candidat</p><p className="mt-2 text-sm text-slate-700">Signataire : <strong>{agreementSignatureName || "—"}</strong></p>{agreementSignatureDataUrl && <img src={agreementSignatureDataUrl} alt="Aperçu de votre signature" className="mt-3 h-20 max-w-[220px] rounded border border-slate-200 bg-white object-contain p-2" />}<p className="mt-3 text-xs text-slate-500">La date et l’adresse IP seront ajoutées automatiquement lors de la validation sécurisée.</p></div>
              <div className="mt-5 border-t-2 border-amber-500 px-5 pt-3 text-[11px] text-slate-500">3M TRAVEL AGENCY — RCCM CM-NSI-01-2026-B13-01038 | NIU : M092618996818Q<br />Yaoundé, Cameroun · hello@3mtravelagency.com · +237 694 292 843</div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAgreementPreviewOpen(false)}>Modifier</Button>
            <Button type="button" className="bg-blue-800 text-white hover:bg-blue-900" onClick={() => { setAgreementPreviewConfirmed(true); setAgreementPreviewOpen(false); }}>J’ai vérifié, poursuivre la signature</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(clarificationDocument)} onOpenChange={(open) => { if (!open && !clarificationMutation.isPending) setClarificationDocument(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Demander une clarification</DialogTitle>
            <DialogDescription>
              Votre demande concerne la pièce « {clarificationDocument} ». Elle est transmise à l’équipe en charge de votre dossier.
            </DialogDescription>
          </DialogHeader>
          <label className="grid gap-2 text-sm font-medium text-slate-800" htmlFor="document-clarification-details">
            Votre question <span className="font-normal text-slate-500">(facultatif)</span>
            <Textarea id="document-clarification-details" value={clarificationDetails} onChange={(event) => setClarificationDetails(event.target.value.slice(0, 1500))} placeholder="Ex. Quel format ou quelle période est attendue ?" maxLength={1500} className="min-h-28" />
          </label>
          <p className="text-xs text-slate-500">N’ajoutez ni numéro de passeport, ni mot de passe, ni données bancaires dans cette demande.</p>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={clarificationMutation.isPending} onClick={() => setClarificationDocument(null)}>Annuler</Button>
            <Button type="button" disabled={clarificationMutation.isPending} onClick={submitDocumentClarification}>{clarificationMutation.isPending ? "Envoi…" : "Envoyer ma demande"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={secondaryDossierOpen} onOpenChange={setSecondaryDossierOpen}>
        <DialogContent data-testid="secondary-dossier-dialog">
          <DialogHeader>
            <DialogTitle>Ajouter une seconde opportunité</DialogTitle>
            <DialogDescription>
              Ouvrez un dossier distinct (visa travail et visa études) pour maximiser vos chances. Règle : 1 dossier = 1 paiement d’ouverture — le second dossier exige un second règlement, avec son propre numéro et son propre suivi.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3" role="radiogroup" aria-label="Type de seconde procédure">
            {SECONDARY_PROJECT_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={secondaryProject === option.value}
                onClick={() => setSecondaryProject(option.value)}
                className={`rounded-xl border p-3 text-left transition ${secondaryProject === option.value ? "border-blue-700 bg-blue-50 ring-2 ring-blue-700" : "border-slate-200 bg-white hover:border-blue-300"}`}
              >
                <p className="text-sm font-bold text-slate-950">{option.label}</p>
                <p className="mt-1 text-xs text-slate-600">{option.description}</p>
              </button>
            ))}
          </div>
          <label className="grid gap-2 text-sm font-medium text-slate-800" htmlFor="secondary-dossier-destination">
            Destination souhaitée
            <input
              id="secondary-dossier-destination"
              value={secondaryDestination}
              onChange={(event) => setSecondaryDestination(event.target.value.slice(0, 100))}
              maxLength={100}
              placeholder="Ex. Canada, Luxembourg, France…"
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <p className="text-xs text-slate-500">Vous serez redirigé vers le formulaire d’évaluation prérempli pour cette seconde procédure. L’équipe verra ensuite les deux dossiers côté administration.</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSecondaryDossierOpen(false)}>Annuler</Button>
            <Button
              type="button"
              className="bg-blue-800 text-white hover:bg-blue-900"
              onClick={() => {
                setSecondaryDossierOpen(false);
                setLocation(secondaryDossierEvaluationPath({ project: secondaryProject, destination: secondaryDestination || primaryDestination }));
              }}
            >
              Continuer vers l’évaluation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
