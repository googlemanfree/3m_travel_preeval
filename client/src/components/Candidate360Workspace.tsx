import TwoFactorInlineNotice from "@/components/TwoFactorInlineNotice";
import { auditActionLabel, auditAmountLabel, paymentStatusPresentation } from "@shared/paymentAuditLabels";
import { cvExpectationFor, isWorkProcedure } from "@shared/procedureVocabulary";
import { buildMessageVariables, buildMissingDocumentsMessage, unresolvedVariables } from "@shared/messageVariables";
import { resolveProcedureKind, type ProcedureKind } from "@shared/procedureKind";
import AdminCandidatePasswordReset from "@/components/AdminCandidatePasswordReset";
import AdminAccountEmailAssist from "@/components/AdminAccountEmailAssist";
import AdminProcedureCircuitPanel from "@/components/AdminProcedureCircuitPanel";
import AdminAgencyEvaluationsPanel from "@/components/AdminAgencyEvaluationsPanel";
import { scrollBehavior } from "@/lib/motion";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  Bell, Briefcase, Building2, CalendarClock, CheckCircle2, ClipboardCheck, CreditCard, ExternalLink, Eye, FileCheck2, FileText,
  FolderKanban, History, ImagePlus, KeyRound, Mail, MessageSquare, Plus, Printer, Save, Send, ShieldAlert, UserCheck, Loader2,
  ArrowRight, CircleAlert, Gauge, LockKeyhole, RefreshCw, Sparkles, TimerReset, Trash2, UserRoundCheck, Zap, Download, FileSpreadsheet, X,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { isEvalAgencyShell } from "@shared/evalAgencyShell";
import { Badge } from "@/components/ui/badge";
import { AdminDeclaredAnswersPanel } from "@/components/AdminDeclaredAnswersPanel";
import { CandidateSynthesisPanel } from "@/components/CandidateSynthesisPanel";
import { candidate360WorkflowLabel, toCandidate360WorkflowStatus } from "@shared/candidate360Workflow";
import { dossierStatusLabel } from "@shared/dossierStages";
import { CountrySelect } from "@/components/CountryPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import CandidateBilanAutoCard from "@/components/CandidateBilanAutoCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
const EvaluationDeliveryEditor = lazy(() => import("@/components/EvaluationDeliveryEditor").then(({ EvaluationDeliveryEditor: Editor }) => ({ default: Editor })));
import { CommunicationHistoryPdfButton } from "@/components/CommunicationHistoryPdfButton";
import { DocumentPreviewModal } from "@/components/DocumentPreviewModal";
import CandidateDocumentsCrm from "@/components/CandidateDocumentsCrm";
import DocumentTranslationsPanel from "@/components/DocumentTranslationsPanel";
import { DocumentExplorer } from "@/components/DocumentExplorer";
import { DocumentMarkControl, useDocumentMarks } from "@/components/DocumentMarkControl";
import AdminPassportIdentityCard from "@/components/AdminPassportIdentityCard";
import DossierJournalPanel from "@/components/DossierJournalPanel";
import PartnerMessageDialog from "@/components/PartnerMessageDialog";
import { AdminPaymentLedgerPanel } from "@/components/AdminPaymentLedgerPanel";
import { AdminDuplicateFilesNotice } from "@/components/AdminDocumentInsights";
import AdminCandidateSummaryCard from "@/components/AdminCandidateSummaryCard";
import AdminCandidateStudyApplications from "@/components/AdminCandidateStudyApplications";
import AdminCandidateProgramDocuments from "@/components/AdminCandidateProgramDocuments";
import AdminCandidateCockpitStrip, { type CockpitTreatTarget } from "@/components/AdminCandidateCockpitStrip";
import AdminClientSpacePreview from "@/components/AdminClientSpacePreview";
import AdminEmployerSelectionPanel from "@/components/AdminEmployerSelectionPanel";
import { cockpitTabLabel } from "@shared/candidateCockpit";
import AdminSimultaneousProceduresBoard from "@/components/AdminSimultaneousProceduresBoard";
import ProcedureStepper from "@/components/ProcedureStepper";
import { RichTextEditor } from "@/components/RichTextEditor";
import { evisasDatabaseComplete } from "@/data/evisasDatabaseComplete";
import { buildEvisaMessageSnapshot, buildEvisaMessageTemplate, type EvisaMessageSnapshot } from "@/lib/evisaMessageTemplate";
import { mergeEvisaCatalogue } from "@/lib/evisaCatalogueMerge";
import { buildAgreementProtocolText, buildSecondAgreementProtocolText, AGREEMENT_PROTOCOL_VERSION } from "@shared/agreementProtocolContent";
import { ADMIN_DOSSIER_POLL_MS, adminDossierPolling, formatAdminSyncTime } from "@shared/adminSync";
import PanelErrorBoundary from "@/components/PanelErrorBoundary";

const DOSSIER_360_POLL_MS = ADMIN_DOSSIER_POLL_MS * 2;
import { ADMIN_MESSAGE_TEMPLATES, fillAdminTemplate, templateForStage } from "@shared/adminOpsToolkit";
import { resolveEvaluationProjectKind } from "@shared/evaluationVisaCv";
import { whatsappLink } from "@shared/remoteSupport";
import { normalizeWhatsAppPhone } from "@shared/whatsappPhone";
import {
  buildUnifiedCommunicationsTimeline,
  candidateIdFromActiveReference,
  channelLabel,
  suggestDuplicateMerges,
} from "@shared/adminUnifiedTimeline";
import {
  LUXEMBOURG_JOB_PLATFORMS,
  isLuxembourgDestination,
  luxembourgApplicationTaskDescription,
  luxembourgApplicationTaskTitle,
  luxembourgProgressTaskPresets,
} from "@shared/luxembourgJobPlatforms";
import { PASSPORT_PHOTO_ADMIN_STATUS_LABEL, passportPhotoAdminStatus } from "@shared/passportPhotoRequirement";
import { evaluationSourceTypeOf } from "@/lib/evaluationSourceType";
import { downloadHrefFor } from "@shared/storedFileUrl";
import ProcedureMilestoneTrack from "@/components/ProcedureMilestoneTrack";

/** Même clé que l'espace candidat (ev- dépôts de l'évaluation, ad- pièces d'agence, cv- coffre du dossier) pour que le rangement soit partagé. */
const explorerKeyForAdminDocument = (document: any): string => {
  const prefix = document.documentSource === "agency" ? "ad" : document.documentSource === "case" ? "cv" : document.documentSource === "client" ? "ev" : "a";
  return `${prefix}-${String(document.rawId ?? document.id).replace(/[^A-Za-z0-9:_.-]/g, "_").slice(0, 80)}`;
};

type CandidateSummary = {
  id: string;
  internalId: number;
  fullName: string;
  folderCode: string;
  formerAccountReference?: string | null;
  referenceKind?: "account" | "active_dossier" | "unknown";
  email: string;
  destinationCountry: string;
  projectType: string;
  scoringTotal: number | null;
  source: string;
  emailHistory?: Array<{ id: number; emailType: string; language: "fr" | "en"; status: string; sentAt: Date | string | null; openedAt: Date | string | null; clickedAt: Date | string | null; failureReason: string | null; sentVia: string | null; visaType?: string | null; createdAt: Date | string }>;
  evaluationDeclarationStatus?: string | null;
  evaluationReviewedAt?: Date | string | null;
  evaluationReviewedBy?: string | null;
  evaluationValidatedAt?: Date | string | null;
  evaluationValidatedBy?: string | null;
  passportPhotoAwaiting?: boolean | null;
  passportPhotoStatus?: "awaiting" | "deposited" | "none" | null;
  avatarVerificationReason?: string | null;
};

type SiblingProcedureTab = {
  id: string;
  folderCode: string;
  formerAccountReference?: string | null;
  referenceKind?: "account" | "active_dossier" | "unknown";
  projectType?: string | null;
  destinationCountry?: string | null;
  status?: string | null;
  paymentStatus?: string | null;
  procedureLabel?: string | null;
};

type Props = {
  sessionToken: string;
  candidate: CandidateSummary;
  onRefresh: () => void;
  initialTab?: "overview" | "evaluation" | "documents" | "payments" | "messages" | "history";
  /** Prévient le parent quand l'onglet change depuis la fiche : sans cela, un bouton du panneau latéral qui vise l'onglet déjà mémorisé n'a aucun effet. */
  onTabChange?: (tab: NonNullable<Props["initialTab"]>) => void;
  /** Procédures liées (même client) pour bascule multi-dossiers dans le 360°. */
  siblingProcedures?: SiblingProcedureTab[];
  onSelectSibling?: (siblingId: string) => void;
  /** Avancement calculé par le cockpit du dossier actif affiché au-dessus : la fiche reprend le même chiffre au lieu d'un second calcul. */
  progressOverride?: { percent: number; done: number; total: number } | null;
};

const STATUS_LABELS: Record<string, string> = {
  new: "Nouveau", qualifying: "À qualifier", waiting_customer: "En attente du client",
  documents_review: "Documents à vérifier", payment_review: "Paiement à valider",
  processing: "En traitement", submitted: "Soumis", completed: "Terminé",
  closed: "Clôturé", rejected: "Refusé",
};

const PRIORITY_LABELS: Record<string, string> = {
  low: "Faible", normal: "Normale", high: "Haute", urgent: "Urgente",
};

function procedureFromEvaluationContext(context?: { projectType?: string | null; procedureLabel?: string | null; procedureCode?: string | null } | null) {
  const value = [context?.procedureCode, context?.procedureLabel, context?.projectType]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  if (value.includes("e-visa") || value.includes("evisa") || value.includes("électron")) return "evisa";
  const kind = resolveEvaluationProjectKind(context?.projectType, context?.procedureLabel, context?.procedureCode);
  if (kind === "etudes") return "study_permit";
  if (kind === "travail") return "work_permit";
  if (kind === "tourisme") return "visitor_visa";
  if (value.includes("famill") || value.includes("regroupement")) return "family_reunification";
  if (value.includes("permanent") || value.includes("residence") || value.includes("installation")) return "permanent_residence";
  // Inconnu : ne pas forcer résidence permanente / travail.
  return "visitor_visa";
}

function formatDate(value?: Date | string | null) {
  if (!value) return "Non définie";
  return new Date(value).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
}

/** Statuts des pièces, exigences et tâches (distincts des étapes de pilotage). */
const ITEM_STATUS_LABELS: Record<string, string> = {
  approved: "Validée", verified: "Validée", validated: "Validée", pending: "À vérifier", received: "Reçue",
  rejected: "Refusée", waived: "Dispensée", open: "À faire", in_progress: "En cours", completed: "Terminée", done: "Terminée", cancelled: "Annulée",
};

function StateBadge({ status, kind = "item" }: { status: string; kind?: "item" | "workflow" }) {
  const styles: Record<string, string> = {
    approved: "bg-emerald-50 text-emerald-800 border-emerald-200",
    rejected: "bg-rose-50 text-rose-800 border-rose-200",
    pending: "bg-amber-50 text-amber-800 border-amber-200",
    received: "bg-blue-50 text-blue-800 border-blue-200",
    completed: "bg-emerald-50 text-emerald-800 border-emerald-200",
    open: "bg-amber-50 text-amber-800 border-amber-200",
    in_progress: "bg-sky-50 text-sky-800 border-sky-200",
    verified: "bg-emerald-50 text-emerald-800 border-emerald-200",
    validated: "bg-emerald-50 text-emerald-800 border-emerald-200",
    waived: "bg-slate-50 text-slate-700 border-slate-200",
  };
  // Pièces, tâches et étapes partagent ce badge : avant, « approved », « pending » ou « verified » s'affichaient en anglais brut.
  return <Badge className={styles[status] ?? "bg-slate-50 text-slate-700 border-slate-200"}>{kind === "workflow" ? candidate360WorkflowLabel(status) : ITEM_STATUS_LABELS[status] ?? STATUS_LABELS[status] ?? dossierStatusLabel(status)}</Badge>;
}

function PaymentStatePill({ status }: { status: unknown }) {
  const { label, tone } = paymentStatusPresentation(status);
  const styles = { ok: "border-emerald-200 bg-emerald-50 text-emerald-800", wait: "border-amber-200 bg-amber-50 text-amber-800", bad: "border-rose-200 bg-rose-50 text-rose-800", neutral: "border-slate-200 bg-slate-50 text-slate-700" } as const;
  return <Badge className={styles[tone]} data-testid="payment-state-pill">{label}</Badge>;
}

function PaymentHistoryStatusBadge({ status }: { status: string }) {
  const normalized = status.trim().toLowerCase();
  if (["pending", "waiting", "en_attente", "en attente"].includes(normalized)) {
    return <Badge className="border-amber-200 bg-amber-50 text-amber-800"><TimerReset className="mr-1 h-3 w-3" />En attente</Badge>;
  }
  if (["rejected", "refused", "declined", "failed", "rejeté", "rejete"].includes(normalized)) {
    return <Badge className="border-rose-200 bg-rose-50 text-rose-800"><CircleAlert className="mr-1 h-3 w-3" />Rejeté</Badge>;
  }
  return <Badge className="border-emerald-200 bg-emerald-50 text-emerald-800"><CheckCircle2 className="mr-1 h-3 w-3" />Validé</Badge>;
}

/** Libellés lisibles des champs proposés par la lecture du CV (la clé technique ne doit pas s'afficher). */
const CV_FIELD_LABELS: Record<string, string> = {
  educationLevel: "Niveau d’études",
  diplomaTitle: "Diplôme",
  graduationYear: "Année d’obtention",
  fieldOfStudy: "Domaine d’études",
  employmentStatus: "Situation professionnelle",
  currentJobTitle: "Poste actuel",
  yearsOfExperience: "Années d’expérience",
  industrySector: "Secteur d’activité",
  mainTasks: "Principales missions",
  frenchLevel: "Niveau de français",
  englishLevel: "Niveau d’anglais",
  languageTestsTaken: "Tests de langue passés",
};

export function Candidate360Workspace({ sessionToken, candidate, onRefresh, initialTab = "overview", onTabChange, siblingProcedures = [], onSelectSibling, progressOverride = null }: Props) {
  const utils = trpc.useUtils();
  const [evaluationOpen, setEvaluationOpen] = useState(false);
  const [protocolTwoEmployer, setProtocolTwoEmployer] = useState("");
  const [protocolTwoPosition, setProtocolTwoPosition] = useState("");

  const [workflowStatus, setWorkflowStatus] = useState("new");
  const [priority, setPriority] = useState("normal");
  const [advisorId, setAdvisorId] = useState("unassigned");
  const [dueAt, setDueAt] = useState("");
  const [labels, setLabels] = useState("");
  const [comment, setComment] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDueAt, setTaskDueAt] = useState("");
  const [checklistCountry, setChecklistCountry] = useState(candidate.destinationCountry || "");
  const [destinationDraft, setDestinationDraft] = useState(candidate.destinationCountry || "");
  const [visaTypeDraft, setVisaTypeDraft] = useState(candidate.projectType || "");
  const [forceStepDialog, setForceStepDialog] = useState<{ stepIndex: number; checked: boolean; label: string; confirmOnBehalf?: boolean } | null>(null);
  const [forceStepReason, setForceStepReason] = useState("");
  const [bilanConfirmDialogOpen, setBilanConfirmDialogOpen] = useState(false);
  const [bilanConfirmReason, setBilanConfirmReason] = useState("");
  const [cancelPaymentDialogOpen, setCancelPaymentDialogOpen] = useState(false);
  const [cancelPaymentReason, setCancelPaymentReason] = useState("");
  // Annulation d'un paiement : l'argent a-t-il été restitué ? (montant, mode) — décide du traitement en caisse.
  const [cancelRefunded, setCancelRefunded] = useState(false);
  const [cancelRefundAmount, setCancelRefundAmount] = useState("");
  const [cancelRefundMethod, setCancelRefundMethod] = useState("");
  const [correctPaymentOpen, setCorrectPaymentOpen] = useState(false);
  const [correctPaymentAmount, setCorrectPaymentAmount] = useState("");
  const [correctPaymentReference, setCorrectPaymentReference] = useState("");
  const [correctPaymentReason, setCorrectPaymentReason] = useState("");
  const [checklistProcedure, setChecklistProcedure] = useState(() => procedureFromEvaluationContext({ projectType: candidate.projectType }));
  const [customChecklistDocuments, setCustomChecklistDocuments] = useState("");
  const [outboundMessage, setOutboundMessage] = useState("");
  const [quickMessageOpen, setQuickMessageOpen] = useState(false);
  const [partnerMessageOpen, setPartnerMessageOpen] = useState(false);
  const [quickMessageText, setQuickMessageText] = useState("");
  const [quickMessageEvisaId, setQuickMessageEvisaId] = useState("");
  const [quickMessageEvisaSnapshots, setQuickMessageEvisaSnapshots] = useState<EvisaMessageSnapshot[]>([]);
  const [quickAttachment, setQuickAttachment] = useState<{ name: string; url: string; size?: number; type?: string } | null>(null);
  const [resendDialogOpen, setResendDialogOpen] = useState(false);
  const [offlineEvaluationOpen, setOfflineEvaluationOpen] = useState(false);
  const [offlineEvaluationChannel, setOfflineEvaluationChannel] = useState<"appel" | "agence" | "email">("appel");
  const [offlineEvaluationNote, setOfflineEvaluationNote] = useState("");
  const [agreementSubject, setAgreementSubject] = useState(`Protocole d’accord de service — ${AGREEMENT_PROTOCOL_VERSION}`);
  const [agreementContent, setAgreementContent] = useState(() => buildAgreementProtocolText(candidate.destinationCountry, candidate.projectType));
  const [agreementPreviewOpen, setAgreementPreviewOpen] = useState(false);
  const [resendMessage, setResendMessage] = useState("Bonjour,\n\nNous vous renvoyons votre bilan d’évaluation. Nous restons disponibles si vous avez besoin d’une précision.\n\nCordialement,\n3M TRAVEL AGENCY");
  const [selectedClarification, setSelectedClarification] = useState<{ id: number; documentLabel: string; requestMessage: string } | null>(null);
  const [clarificationDeadlineDrafts, setClarificationDeadlineDrafts] = useState<Record<number, string>>({});
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [previewDocument, setPreviewDocument] = useState<{ documentTitle: string; documentUrl: string; fileType?: string } | null>(null);
  const [actionLocks, setActionLocks] = useState<Record<string, boolean>>({});
  const [activeTab, setActiveTab] = useState<Props["initialTab"]>(initialTab);
  const [lockedTaskId, setLockedTaskId] = useState<number | null>(null);
  const [referenceDraft, setReferenceDraft] = useState(candidate.folderCode || "");
  const [referenceEditorOpen, setReferenceEditorOpen] = useState(false);
  const lockAction = (key: string) => setActionLocks((current) => ({ ...current, [key]: true }));
  const unlockAction = (key: string) => setActionLocks((current) => ({ ...current, [key]: false }));
  const { data: managedEvisaOverrides } = trpc.evisaCatalogue.getPublicOverrides.useQuery();
  const availableEvisas = mergeEvisaCatalogue(evisasDatabaseComplete, managedEvisaOverrides);

  const { data, isLoading, error, dataUpdatedAt, isFetching } = trpc.admin.getCandidate360.useQuery(
    { sessionToken, candidateId: candidate.id },
    {
      enabled: Boolean(sessionToken && candidate.id),
      placeholderData: (previous) => previous,
      retry: 2,
      // Fiche lourde : rafraîchie une fois par minute (la liste reste à 30 s) ; les actions de l'administrateur la rafraîchissent aussitôt.
      ...adminDossierPolling(DOSSIER_360_POLL_MS),
    },
  );
  // Procédure du dossier : les outils d'employeurs, de partenaires et d'offres ne concernent que le travail.
  // Tant que la fiche n'est pas chargée, rien de spécifique au travail ne s'affiche ; ensuite c'est la procédure calculée côté serveur qui décide
  // (évaluation, choix à l'inscription, dossier), pas un type de dossier hérité.
  const serverProcedureKind = (data as { procedureKind?: string } | undefined)?.procedureKind;
  const workProcedure = serverProcedureKind
    ? serverProcedureKind === "travail"
    : data ? isWorkProcedure(visaTypeDraft || candidate.projectType || (candidate as { visaType?: string }).visaType) : false;
  const canonicalizeDossierMutation = trpc.admin.canonicalizeActiveDossier.useMutation({
    onSuccess: (result) => {
      toast.success(result.message);
      if (result.redirectToCandidateId && result.redirectToCandidateId !== candidate.id) {
        onSelectSibling?.(result.redirectToCandidateId);
      } else {
        void refresh();
        onRefresh?.();
      }
    },
    onError: (err) => toast.error(err.message),
  });
  const updateReferenceMutation = trpc.admin.updateActiveDossierReference.useMutation({
    onSuccess: (result) => {
      toast.success(result.message);
      setReferenceEditorOpen(false);
      void refresh();
      onRefresh?.();
    },
    onError: (err) => toast.error(err.message),
  });
  const requestPassportPhotoMutation = trpc.adminCandidateManagement.reviewPortrait.useMutation({
    onSuccess: (result) => {
      toast.success((result as { message?: string }).message || "Demande de photo type passeport envoyée.");
      void refresh();
      onRefresh?.();
    },
    onError: (err) => toast.error(err.message),
  });
  const { data: openingPaymentHistory, isLoading: openingPaymentHistoryLoading } = trpc.adminCandidateManagement.getOpeningPaymentHistory.useQuery(
    { sessionToken, candidateId: candidate.id },
    { enabled: Boolean(sessionToken && /^(online|agency)_\d+$/.test(candidate.id)), retry: false },
  );
  const redundantQuery = trpc.adminCandidateManagement.listRedundantPreAccounts.useQuery(
    { sessionToken },
    { enabled: Boolean(sessionToken), retry: false, staleTime: 60_000 },
  );
  const archiveRedundantMutation = trpc.adminCandidateManagement.archiveRedundantPreAccounts.useMutation({
    onSuccess: (result) => {
      toast.success(`${result.archivedCount} pré-compte(s) placé(s) en corbeille`, {
        description: result.message,
      });
      void redundantQuery.refetch();
      onRefresh();
    },
    onError: (err) => toast.error(err.message),
  });
  const duplicateSuggestions = useMemo(
    () =>
      suggestDuplicateMerges({
        currentFolderCode: (data as { canonicalFolderCode?: string | null } | undefined)?.canonicalFolderCode || candidate.folderCode,
        currentCandidateId: candidate.id,
        items: (redundantQuery.data?.items ?? []) as Array<{
          kind: "agency_pre_dossier" | "account";
          id: number;
          reference: string;
          fullName: string;
          confidence: "certain" | "probable";
          reason: string;
          activeDossierReference: string;
        }>,
      }),
    [redundantQuery.data, candidate.folderCode, candidate.id, data],
  );
  // Réponse directe : dernier message du candidat (contexte) et lien WhatsApp prêt à envoyer.
  const lastCandidateMessage = useMemo(() => {
    const messages = (data?.communications?.messages ?? []) as Array<{ senderRole?: string; content?: string; createdAt?: string | Date }>;
    return [...messages].reverse().find((message) => message.senderRole === "candidate" && message.content) ?? null;
  }, [data]);
  const candidateWhatsAppNumber = String((candidate as { whatsapp?: string | null }).whatsapp || (candidate as { phone?: string | null }).phone || (data as { candidate?: { whatsapp?: string | null; phone?: string | null } } | undefined)?.candidate?.whatsapp || (data as { candidate?: { phone?: string | null } } | undefined)?.candidate?.phone || "");
  const whatsappReplyLink = (text: string): string | null => whatsappLink(normalizeWhatsAppPhone(candidateWhatsAppNumber) ?? candidateWhatsAppNumber, text);
  const unifiedTimeline = useMemo(() => {
    if (!data) return [];
    return buildUnifiedCommunicationsTimeline({
      messages: data.communications?.messages ?? [],
      notifications: data.communications?.notifications ?? [],
      clarifications: data.communications?.documentClarifications ?? [],
      emails: candidate.emailHistory ?? [],
      operational: (data.timeline ?? []).reduce<Array<{
        id: string;
        kind?: string | null;
        label?: string | null;
        comment?: string | null;
        actor?: string | null;
        status?: string | null;
        createdAt: Date | string;
      }>>((entries, entry) => {
        if (!entry.id || !entry.createdAt) return entries;
        entries.push({
          id: entry.id,
          kind: entry.kind,
          label: entry.label,
          comment: entry.comment,
          actor: entry.actor,
          status: entry.status,
          createdAt: entry.createdAt,
        });
        return entries;
      }, []),
      limit: 100,
    });
  }, [data, candidate.emailHistory]);

  const dossierProgress = useMemo(() => {
    if (!data) return { value: 0, currentLabel: "Chargement du dossier", documentsLabel: "" };
    const stageValues: Record<string, number> = { new: 8, qualifying: 18, waiting_customer: 30, documents_review: 45, payment_review: 55, processing: 68, submitted: 82, completed: 100, closed: 100, rejected: 35 };
    const totalRequirements = data.requirements.length;
    const completedRequirements = data.requirements.filter((item: any) => ["received", "approved", "completed"].includes(item.status)).length;
    const documentsPercent = totalRequirements ? Math.round((completedRequirements / totalRequirements) * 100) : 0;
    const currentWorkflow = toCandidate360WorkflowStatus(data.operationalCase.currentStatus);
    const stageValue = stageValues[currentWorkflow] ?? 8;
    const value = totalRequirements ? Math.max(stageValue, Math.min(95, Math.round((stageValue * 0.7) + (documentsPercent * 0.3)))) : stageValue;
    // Dossier actif : un seul chiffre d'avancement à l'écran, celui du cockpit (avant, deux pourcentages différents se côtoyaient).
    if (progressOverride) return { value: progressOverride.percent, currentLabel: `${candidate360WorkflowLabel(currentWorkflow)} · ${progressOverride.done}/${progressOverride.total} étapes du cockpit`, documentsLabel: totalRequirements ? `${completedRequirements}/${totalRequirements} pièce(s) validée(s)` : "Checklist à créer" };
    return { value, currentLabel: candidate360WorkflowLabel(currentWorkflow), documentsLabel: totalRequirements ? `${completedRequirements}/${totalRequirements} pièce(s) validée(s)` : "Checklist à créer" };
  }, [data, progressOverride]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const canonical = (data as { canonicalFolderCode?: string | null } | undefined)?.canonicalFolderCode
      || candidate.folderCode
      || "";
    setReferenceDraft(canonical);
  }, [data, candidate.folderCode, candidate.id]);

  useEffect(() => {
    const redirectId = (data as { redirectToCanonicalAgencyId?: string | null } | undefined)?.redirectToCanonicalAgencyId;
    if (!redirectId || redirectId === candidate.id || !onSelectSibling) return;
    const purged = (data as { evalShellPurged?: boolean } | undefined)?.evalShellPurged;
    toast.info(
      purged
        ? "Miroir EVAL-AG supprimé. Ouverture du dossier actif 3M-AGN."
        : "Ouverture du dossier actif 3M (le code EVAL-AG est un miroir de préparation).",
    );
    onSelectSibling(redirectId);
  }, [data, candidate.id, onSelectSibling]);

  useEffect(() => {
    if (!data?.operationalCase) return;
    // Statut brut hérité du dossier source (ex. « en_attente_documents ») : ramené à l'étape de pilotage équivalente.
    setWorkflowStatus(toCandidate360WorkflowStatus(data.operationalCase.currentStatus));
    setPriority(data.operationalCase.priority);
    setAdvisorId(data.operationalCase.assignedAdminId ? String(data.operationalCase.assignedAdminId) : "unassigned");
    setLabels((data.operationalCase.labels ?? []).join(", "));
    setDueAt(data.operationalCase.dueAt ? new Date(data.operationalCase.dueAt).toISOString().slice(0, 16) : "");
    setDestinationDraft(data.operationalCase.countryTarget || data.evaluationContext?.destinationCountry || candidate.destinationCountry || "");
    const syncedVisa =
      (data as { dynamicPilotage?: { visaType?: string } } | undefined)?.dynamicPilotage?.visaType
      || data.evaluationContext?.projectType
      || data.evaluationContext?.visaType
      || data.evaluationContext?.procedureLabel
      || candidate.projectType
      || "";
    setVisaTypeDraft(syncedVisa);
  }, [data, candidate.destinationCountry, candidate.projectType]);

  useEffect(() => {
    const context = data?.evaluationContext;
    const pilotage = (data as any)?.dynamicPilotage as { country?: string; checklistKey?: string | null } | undefined;
    if (pilotage?.country?.trim()) setChecklistCountry(pilotage.country.trim());
    else if (context?.destinationCountry?.trim()) setChecklistCountry(context.destinationCountry.trim());
    else if (candidate.destinationCountry?.trim()) setChecklistCountry(candidate.destinationCountry.trim());
    if (pilotage?.checklistKey) setChecklistProcedure(pilotage.checklistKey);
    else if (context) setChecklistProcedure(procedureFromEvaluationContext(context));
  }, [data?.evaluationContext, (data as any)?.dynamicPilotage, candidate.destinationCountry]);

  const evaluationAlreadyValidated = data?.evaluationDeclarationStatus === "validated" || Boolean(data?.evaluationReviewedAt || data?.evaluationValidatedAt) || candidate.evaluationDeclarationStatus === "validated" || Boolean(candidate.evaluationReviewedAt || candidate.evaluationValidatedAt);
  const evaluationValidatedBy = data?.evaluationReviewedBy || data?.evaluationValidatedBy || candidate.evaluationReviewedBy || candidate.evaluationValidatedBy || "un conseiller";
  const evaluationValidatedAt = data?.evaluationReviewedAt || data?.evaluationValidatedAt || candidate.evaluationReviewedAt || candidate.evaluationValidatedAt;
  const refresh = async () => {
    await utils.admin.getCandidate360.invalidate({ sessionToken, candidateId: candidate.id });
    onRefresh();
  };

  const exportPaymentHistoryCsv = () => {
    if (!openingPaymentHistory) return;
    const rows = [["Type", "Référence", "Montant", "Preuve", "Validé par", "Date"], ...openingPaymentHistory.payments.map((payment: any) => [payment.label, payment.reference || "", payment.amount ? `${payment.amount} XAF` : "", payment.proofFileUrl || "", payment.validatedBy || "", formatDate(payment.validatedAt)]), ...openingPaymentHistory.auditRows.map((entry: any) => [`Journal: ${entry.action}`, "", entry.amount || "", "", entry.adminEmail || entry.adminName || "", formatDate(entry.createdAt)])];
    const csv = rows.map((row) => row.map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `historique-paiements-${candidate.folderCode || candidate.id}.csv`; link.click(); URL.revokeObjectURL(url);
  };

  const exportPaymentHistoryPdf = async () => {
    if (!openingPaymentHistory) return;
    const { default: JsPDF } = await import("jspdf");
    const pdf = new JsPDF({ unit: "mm", format: "a4" });
    pdf.setTextColor(15, 55, 105); pdf.setFontSize(18); pdf.text("3M TRAVEL AGENCY", 18, 20);
    pdf.setTextColor(40, 40, 40); pdf.setFontSize(11); pdf.text("Historique des paiements d’ouverture", 18, 30); pdf.text(`${openingPaymentHistory.fullName} · ${openingPaymentHistory.email}`, 18, 37);
    let y = 50; pdf.setFontSize(10);
    for (const payment of openingPaymentHistory.payments) { if (y > 270) { pdf.addPage(); y = 20; } pdf.setFont("helvetica", "bold"); pdf.text(payment.label, 18, y); pdf.setFont("helvetica", "normal"); y += 6; pdf.text(`Référence : ${payment.reference || "Non renseignée"}`, 22, y); y += 5; pdf.text(`Montant : ${payment.amount ? `${payment.amount} XAF` : "Non renseigné"} · Validé par : ${payment.validatedBy || "Administrateur"}`, 22, y); y += 5; pdf.text(`Date : ${formatDate(payment.validatedAt)}${payment.proofFileUrl ? " · Preuve jointe" : ""}`, 22, y + 1); y += 12; }
    if (openingPaymentHistory.pendingProof) { if (y > 260) { pdf.addPage(); y = 20; } pdf.setTextColor(170, 90, 0); pdf.setFont("helvetica", "bold"); pdf.text("Preuve en attente de validation", 18, y); pdf.setFont("helvetica", "normal"); pdf.text(`Déposée par ${openingPaymentHistory.pendingProof.uploadedBy} le ${formatDate(openingPaymentHistory.pendingProof.uploadedAt)}`, 18, y + 6); }
    pdf.setTextColor(40, 40, 40); pdf.setFontSize(8); pdf.text(`Généré le ${formatDate(new Date())} · Document interne 3M TRAVEL AGENCY`, 18, 285); pdf.save(`historique-paiements-${candidate.folderCode || candidate.id}.pdf`);
  };

  const updateMutation = trpc.admin.updateCandidate360Workflow.useMutation({
    onSuccess: async (result) => {
      toast.success("Dossier mis à jour", { description: `L’étape « ${result.clientStatusLabel ?? "mise à jour"} » est maintenant visible dans l’espace client.` });
      setComment("");
      unlockAction("workflow");
      await refresh();
    },
    onError: (mutationError) => { unlockAction("workflow"); toast.error("Mise à jour impossible", { description: mutationError.message }); },
  });
  const destinationMutation = trpc.admin.updateCandidateDestination.useMutation({
    onSuccess: async (result) => { unlockAction("destination"); toast.success(result.changed ? "Destination et procédure synchronisées" : "Déjà à jour", { description: result.changed ? `« ${result.destination} · ${result.visaType || "procédure non précisée"} » est maintenant visible dans le dossier candidat et dans le parcours synchronisé.` : "Aucune modification nécessaire." }); await refresh(); },
    onError: (mutationError) => { unlockAction("destination"); toast.error("Synchronisation impossible", { description: mutationError.message }); },
  });
  const journeyStepMutation = trpc.admin.updateCandidateJourneyStep.useMutation({
    onSuccess: async (result) => { unlockAction("journeyStep"); toast.success(result.message, { description: "La progression est synchronisée avec l’espace candidat." }); await refresh(); },
    onError: (mutationError) => {
      unlockAction("journeyStep");
      const message = mutationError.message || "";
      if (/confirmation du bilan|Valider à la place du candidat/i.test(message)) {
        const confirmationStep = (data?.candidateJourney?.steps ?? []).find((step: any) => step.id === "candidate_confirmation");
        setForceStepReason("Confirmation reçue hors ligne (téléphone / WhatsApp / agence) — validation admin à la place du candidat.");
        setForceStepDialog({
          stepIndex: confirmationStep?.index ?? 4,
          checked: true,
          label: confirmationStep?.label || "Confirmation du bilan par le candidat",
          confirmOnBehalf: true,
        });
        toast.message("Confirmation du bilan requise", {
          description: "Indiquez le motif puis validez à la place du candidat pour débloquer la procédure.",
        });
        return;
      }
      toast.error("Validation de l’étape impossible", { description: message });
    },
  });
  const confirmBilanOnBehalfMutation = trpc.admin.confirmBilanOnBehalfOfCandidate.useMutation({
    onSuccess: async (result) => {
      unlockAction("journeyStep");
      setBilanConfirmDialogOpen(false);
      setBilanConfirmReason("");
      toast.success(result.message);
      await refresh();
    },
    onError: (mutationError) => {
      unlockAction("journeyStep");
      toast.error("Confirmation impossible", { description: mutationError.message });
    },
  });
  const updateDeadlineMutation = trpc.admin.updateCandidate360Deadline.useMutation({
    onSuccess: async () => {
      toast.success("Échéance enregistrée", { description: "La date métier est persistée et ajoutée à la timeline du dossier." });
      unlockAction("deadline");
      await refresh();
    },
    onError: (mutationError) => { unlockAction("deadline"); toast.error("Échéance impossible à enregistrer", { description: mutationError.message }); },
  });
  const createTaskMutation = trpc.admin.addCandidate360Task.useMutation({
    onSuccess: async () => {
      toast.success("Action ajoutée", { description: "La tâche est visible dans le dossier et la vue quotidienne." });
      setTaskTitle("");
      setTaskDueAt("");
      unlockAction("addTask");
      await refresh();
    },
    onError: (mutationError) => {
      unlockAction("addTask");
      toast.error("Création impossible", { description: mutationError.message });
    },
  });
  const completeTaskMutation = trpc.admin.completeCandidate360Task.useMutation({
    onSuccess: async () => { setLockedTaskId(null); await refresh(); },
    onError: (mutationError) => { setLockedTaskId(null); toast.error("Action impossible", { description: mutationError.message }); },
  });
  const countryChecklistMutation = trpc.admin.createCountryDocumentChecklist.useMutation({
    onSuccess: async (result) => {
      unlockAction("checklist");
      toast.success("Checklist créée", { description: `${result.added} pièce(s) ajoutée(s) · ${result.procedure} · ${result.country}.` });
      await refresh();
    },
    onError: (mutationError) => { unlockAction("checklist"); toast.error("Checklist impossible", { description: mutationError.message }); },
  });
  const evaluationReminderMutation = trpc.unifiedRequests.sendEvaluationReminder.useMutation({
    onSuccess: async (result) => { unlockAction("evaluationReminder"); toast.success("Relance envoyée", { description: result.message }); await refresh(); },
    onError: (mutationError) => { unlockAction("evaluationReminder"); toast.error("Relance impossible", { description: mutationError.message }); },
  });
  const offlineEvaluationMutation = trpc.adminCandidateManagement.validateOfflineEvaluation.useMutation({
    onSuccess: async () => { toast.success("Évaluation hors ligne validée", { description: "Le canal, le conseiller et la date sont enregistrés dans le dossier." }); setOfflineEvaluationOpen(false); await refresh(); },
    onError: (mutationError) => { unlockAction("offlineEvaluation"); toast.error("Validation hors ligne impossible", { description: mutationError.message }); },
  });
  const agreementProtocolMutation = trpc.adminCandidateManagement.sendAgreementProtocol.useMutation({
    onSuccess: async (result) => { unlockAction("agreementProtocol"); toast.success("Protocole envoyé", { description: `Déposé dans l’espace client et envoyé par e-mail pour ${result.dossierNumber}.` }); await refresh(); },
    onError: (mutationError) => { unlockAction("agreementProtocol"); toast.error("Envoi du protocole impossible", { description: mutationError.message }); },
  });
  const activateSecondProtocolMutation = trpc.adminCandidateManagement.activateSecondAgreementProtocol.useMutation({
    onSuccess: async (result) => {
      unlockAction("protocolTwo");
      toast.success("Protocole N°02 activé", {
        description: result.dualOpportunityHandoff
          ? `${result.dossierNumber} · ${result.dualOpportunityHandoff}`
          : `Sélection validée pour ${result.dossierNumber}. Le candidat peut signer dans mon-espace.`,
      });
      setProtocolTwoEmployer("");
      setProtocolTwoPosition("");
      await refresh();
    },
    onError: (mutationError) => { unlockAction("protocolTwo"); toast.error("Activation Protocole N°02 impossible", { description: mutationError.message }); },
  });
  const approvePaymentReceiptMutation = trpc.adminCandidateManagement.approvePaymentReceipt.useMutation({
    onSuccess: async (result) => { unlockAction("approveReceipt"); toast.success("Reçu validé et signé", { description: `Validation électronique enregistrée pour ${result.dossierNumber}.` }); await refresh(); },
    onError: (mutationError) => { unlockAction("approveReceipt"); toast.error("Validation du reçu impossible", { description: mutationError.message }); },
  });
  const paymentReceiptMutation = trpc.adminCandidateManagement.sendPaymentReceiptForCandidate.useMutation({
    onSuccess: async (result) => { unlockAction("paymentReceipt"); toast.success("Reçu PDF envoyé", { description: `Le reçu signé avec le logo et les mentions de frais a été envoyé à ${result.email}.` }); await refresh(); },
    onError: (mutationError) => { unlockAction("paymentReceipt"); toast.error("Envoi du reçu impossible", { description: mutationError.message }); },
  });
  const correctPaymentDetailsMutation = trpc.application.adminCorrectPaymentDetails.useMutation({
    onSuccess: async (result) => {
      toast.success(result.changed ? "Reçu mis à jour (montant / référence)." : "Aucune modification détectée.");
      setCorrectPaymentOpen(false);
      setCorrectPaymentReason("");
      await refresh();
      onRefresh?.();
    },
    onError: (mutationError) => toast.error(mutationError.message || "Correction du reçu impossible."),
  });
  const cancelValidatedPaymentMutation = trpc.admin.cancelValidatedDossierPayment.useMutation({
    onSuccess: async (result) => { setCancelPaymentDialogOpen(false); setCancelPaymentReason(""); setCancelRefunded(false); setCancelRefundAmount(""); setCancelRefundMethod(""); toast.success("Paiement annulé", { description: `${result.dossierNumber} est remis en attente de règlement.` }); await refresh(); },
    onError: (mutationError) => toast.error("Annulation du paiement impossible", { description: mutationError.message }),
  });
  const documentReminderMutation = trpc.admin.sendCandidate360DocumentReminder.useMutation({
    onSuccess: async (result) => { unlockAction("documentReminder"); toast.success("Relance envoyée", { description: `Le candidat a été relancé pour ${result.count} pièce(s).` }); await refresh(); },
    onError: (mutationError) => { unlockAction("documentReminder"); toast.error("Relance impossible", { description: mutationError.message }); },
  });
  const syncCandidateFilesMutation = trpc.admin.syncCandidateFilesToCase.useMutation({
    onSuccess: async (result) => {
      unlockAction("syncCandidateFiles");
      toast.success("Synchronisation documentaire terminée", { description: result.message });
      await refresh();
    },
    onError: (mutationError) => {
      unlockAction("syncCandidateFiles");
      toast.error("Synchronisation documentaire impossible", { description: mutationError.message });
    },
  });
  const resendAccessMutation = trpc.adminCandidateManagement.resendClientAccessLink.useMutation({
    onSuccess: async (result) => {
      unlockAction("resendAccess");
      const wa = result.whatsappSent
        ? " WhatsApp envoyé."
        : result.whatsappSkippedReason
          ? ` WhatsApp non envoyé (${result.whatsappSkippedReason}).`
          : "";
      toast.success("Lien d’accès renvoyé", { description: `Envoyé à ${result.email}.${wa}` });
      await refresh();
    },
    onError: (mutationError) => { unlockAction("resendAccess"); toast.error("Renvoi d’accès impossible", { description: mutationError.message }); },
  });
  const archiveDuplicateMutation = trpc.admin.archiveDuplicateRecord.useMutation({
    onSuccess: async (result) => {
      unlockAction("archiveDuplicate");
      toast.success("Dossier placé en corbeille", {
        description: `${result.reference || candidate.folderCode} — ${result.message || "Archivage réversible."}`,
      });
      await refresh();
    },
    onError: (mutationError) => {
      unlockAction("archiveDuplicate");
      toast.error("Archivage impossible", { description: mutationError.message });
    },
  });
  const protocolRemindMutation = trpc.adminCandidateManagement.resendAgreementSignatureReminder.useMutation({
    onSuccess: async (result) => {
      unlockAction("protocolRemind");
      const wa = result.whatsappSent
        ? " WhatsApp envoyé."
        : result.whatsappSkippedReason
          ? ` WhatsApp non envoyé (${result.whatsappSkippedReason}).`
          : "";
      toast.success("Relance protocole envoyée", { description: `${result.dossierNumber} → ${result.email}.${wa}` });
      await refresh();
    },
    onError: (mutationError) => { unlockAction("protocolRemind"); toast.error("Relance protocole impossible", { description: mutationError.message }); },
  });
  const clarificationDeadlineMutation = trpc.admin.updateDocumentClarificationDeadline.useMutation({
    onSuccess: async () => { unlockAction("clarificationDeadline"); toast.success("Échéance interne enregistrée"); await refresh(); },
    onError: (mutationError) => { unlockAction("clarificationDeadline"); toast.error("Échéance impossible à enregistrer", { description: mutationError.message }); },
  });
  const currentAdminQuery = trpc.adminAuth.me.useQuery({ sessionToken }, { enabled: !!sessionToken });
  const currentAdminEmail = currentAdminQuery.data?.authenticated ? currentAdminQuery.data.admin.email : null;
  const [reassignEmailInput, setReassignEmailInput] = useState("");
  const assignAdvisorMutation = trpc.admin.assignDossierAdvisor.useMutation({
    onSuccess: async () => { unlockAction("assignAdvisor"); toast.success("Conseiller mis à jour"); await refresh(); },
    onError: (mutationError) => { unlockAction("assignAdvisor"); toast.error("Assignation impossible", { description: mutationError.message }); },
  });
  const [validatingDocumentId, setValidatingDocumentId] = useState<string | null>(null);
  // Même rangement que celui du candidat quand le dossier est rattaché à un compte.
  const foldersAccountId = Number((data as any)?.candidateAccountId) || (candidate.id.startsWith("account_") ? candidate.internalId : 0);
  const foldersScope = (foldersAccountId > 0 ? `account_${foldersAccountId}` : candidate.id).replace(/[^A-Za-z0-9_:-]/g, "_").slice(0, 60);
  const documentFoldersQuery = trpc.adminDocumentFolders.get.useQuery({ sessionToken, scope: foldersScope }, { enabled: Boolean(sessionToken && foldersScope), staleTime: 30_000 });
  const documentMarks = useDocumentMarks(((data?.documents ?? []) as any[]).map(explorerKeyForAdminDocument));
  const moveDocumentFolderMutation = trpc.adminDocumentFolders.set.useMutation({
    onSuccess: () => { void documentFoldersQuery.refetch(); },
    onError: (mutationError) => toast.error("Rangement impossible", { description: mutationError.message }),
  });
  const updateDocumentStatusMutation = trpc.admin.updateDocumentStatus.useMutation({
    onSuccess: async () => { setValidatingDocumentId(null); toast.success("Document validé", { description: "Le candidat voit désormais ce document comme validé dans son espace, avec notification par e-mail." }); await refresh(); },
    onError: (mutationError) => { setValidatingDocumentId(null); toast.error("Validation impossible", { description: mutationError.message }); },
  });
  const sendMessageMutation = trpc.admin.sendCandidate360Message.useMutation({
    onSuccess: async (result, variables) => {
      unlockAction("message");
      const viaWhatsApp = Boolean(variables && typeof variables === "object" && variables.channel === "whatsapp");
      const withDocument = result.attachmentSent ? " Le document joint est téléchargeable." : "";
      if (!result.deliveredToClientSpace) {
        // Dossier sans compte candidat : rien n'arrive dans un espace client, le conseiller doit le savoir.
        if (result.emailSent) toast.warning("Envoyé par e-mail uniquement", { description: `Ce dossier n’a pas de compte candidat : le message n’apparaît dans aucun espace client.${withDocument}` });
        else toast.error("Message non remis au candidat", { description: viaWhatsApp ? "Ce dossier n’a pas de compte candidat : envoyez le message vous-même par WhatsApp. Il reste consigné dans l’historique." : "Aucun compte candidat et l’e-mail n’a pas pu partir. Le message reste consigné dans l’historique : réessayez ou contactez le candidat." });
      } else {
        toast.success(selectedClarification ? "Réponse de clarification envoyée" : viaWhatsApp ? "Réponse consignée" : "Message enregistré", { description: (viaWhatsApp ? "Le message est consigné dans l’espace candidat et l’historique (envoi par WhatsApp, sans e-mail)." : result.emailSent ? "Le candidat a été notifié dans son espace et par e-mail." : "Le message est visible dans l’espace candidat. L’e-mail n’a pas pu être envoyé.") + withDocument });
      }
      setOutboundMessage("");
      setSelectedClarification(null);
      await refresh();
    },
    onError: (mutationError) => { unlockAction("message"); toast.error("Envoi impossible", { description: mutationError.message }); },
  });

  const pendingRequirements = useMemo(() => (data?.requirements ?? []).filter((item: any) => item.status !== "approved" && item.status !== "waived"), [data]);
  const [cvAiFields, setCvAiFields] = useState<Record<string, string | null> | null>(null);
  // Le serveur lit lui-même le CV enregistré : le navigateur ne pouvait pas le télécharger (redirection vers un lien signé d'un autre domaine).
  const cvExtractionMutation = trpc.evaluation.extractFromStoredCV.useMutation({
    onSuccess: (result) => {
      if (!result.success) {
        setCvAiFields(null);
        toast.error("Extraction CV incomplète", { description: ("message" in result ? result.message : undefined) || "Vérifiez le CV manuellement avant toute décision." });
        return;
      }
      const proposed = result.fields as Record<string, string | null>;
      setCvAiFields(proposed);
      if (result.prefilledCount === 0) {
        const aiDown = (result as { aiAvailable?: boolean }).aiAvailable === false;
        toast.warning("Aucune information reconnue dans ce CV", { description: aiDown
          ? "L’analyse automatique est indisponible en ce moment et la lecture directe du texte n’a trouvé ni diplôme, ni langue, ni ancienneté. Complétez à partir du CV affiché."
          : "Le texte du CV a été lu, mais aucun diplôme, niveau de langue ou ancienneté n’y est écrit clairement. Complétez à partir du CV affiché." });
        return;
      }
      toast.success("Informations CV extraites", { description: `${result.prefilledCount} champ(s) proposé(s) pour vérification humaine.${(result as { aiAvailable?: boolean }).aiAvailable === false ? " Analyse automatique indisponible : lecture directe du texte uniquement." : ""}` });
    },
    onError: (mutationError) => toast.error("Lecture du CV impossible", { description: mutationError.message }),
  });
  const candidateCv: any = useMemo(() => {
    if (data?.cvDocument?.documentUrl) return data.cvDocument;
    const documents = data?.documents ?? [];
    const fromDocs = documents.find((document: any) => {
      const type = String(document.documentType ?? document.fileType ?? "").toLowerCase();
      const name = String(document.fileName ?? "").toLowerCase();
      return type === "cv" || name.includes("cv");
    });
    if (fromDocs) {
      return {
        ...fromDocs,
        documentUrl: fromDocs.documentUrl || (fromDocs as any).fileUrl || null,
        fileName: fromDocs.fileName || "CV du candidat",
        documentType: fromDocs.documentType || (fromDocs as any).fileType || "cv",
      };
    }
    const evalCvUrl = data?.evaluationContext?.cvFileUrl;
    if (evalCvUrl) {
      return {
        documentType: "cv",
        fileName: data.evaluationContext?.cvFileName || "CV soumis à l’évaluation",
        documentUrl: evalCvUrl,
        source: "evaluation",
        reviewStatus: "pending",
      };
    }
    return null;
  }, [data]);

  if (isLoading && !data) return <div className="py-12 text-center text-sm text-slate-500">Chargement du centre de gestion…</div>;
  if (!data) return (
    <div className="py-10 text-center text-sm text-rose-700">
      <p>La fiche 360° n’a pas pu être chargée.</p>
      <p className="mt-1 text-xs text-rose-600">{error?.message ?? "Réessayez depuis la liste des candidats."}</p>
      <button type="button" className="mt-3 rounded-md border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800" onClick={() => void refresh()}>
        Réessayer la fiche
      </button>
    </div>
  );

  const operationalCase: any = data.operationalCase ?? {
    currentStatus: "qualifying",
    priority: "normal",
    assignedAdminId: null,
    dueAt: null,
    labels: [],
  };
  const nextAction = data.nextAction ?? {
    label: "Définir la prochaine action",
    description: "Aucune action n’est encore planifiée pour ce dossier. Ajoutez une étape de traitement ou une échéance.",
  };
  const paymentSnapshot: any = data.payments?.[0] ?? null;
  const agreementState: any = (data as any).agreement ?? (data as any).protocol ?? null;
  const normalizedPaymentStatus = String(paymentSnapshot?.status ?? "").trim().toUpperCase();
  const normalizedPaymentMethod = String(paymentSnapshot?.method ?? "").trim().toUpperCase();
  const paymentConfirmed = ["SUCCESS", "PAID", "CONFIRMED", "CONFIRMÉ", "CONFIRMED_BY_ADVISER", "COMPLETED", "PAYE"].includes(normalizedPaymentStatus)
    || (normalizedPaymentMethod === "AGENCE" && Boolean(paymentSnapshot?.paidAt))
    || Boolean(openingPaymentHistory?.payments?.length);
  const receiptApproved = Boolean(paymentSnapshot?.receiptApproval);
  const protocolSigned = Boolean(agreementState?.signed || agreementState?.agreementSigned || agreementState?.signedAt || agreementState?.agreementSignedAt);
  const summaryCandidateId = Number((data as any)?.candidateAccountId)
    || (candidate.id.startsWith("account_") ? candidate.internalId : 0);
  const messageVariables = buildMessageVariables({
    fullName: candidate.fullName,
    dossier: String(candidate.folderCode || ""),
    destination: String((candidate as { destinationCountry?: string | null }).destinationCountry ?? ""),
    missingDocuments: (((data as { countryProcedureChecklist?: { lines?: Array<{ documentType: string; state: string }> } }).countryProcedureChecklist?.lines) ?? [])
      .filter((line) => line.state === "missing" || line.state === "replace").map((line) => line.documentType),
  });
  const printReceiptA5 = async () => {
    try {
      const result = await utils.adminCandidateManagement.getPaymentReceiptA5Html.fetch({ sessionToken, candidateId: candidate.id });
      // Sans noopener : window.open(..., "noopener") renvoie null et bloquait l’impression A5.
      const blob = new Blob([result.html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const printWindow = window.open(url, "_blank", "width=900,height=700");
      if (!printWindow) {
        URL.revokeObjectURL(url);
        toast.error("Autorisez les pop-ups pour imprimer le reçu A5.");
        return;
      }
      printWindow.focus();
      const triggerPrint = () => {
        try { printWindow.print(); } catch { /* ignore */ }
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      };
      printWindow.addEventListener?.("load", triggerPrint);
      window.setTimeout(triggerPrint, 400);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Reçu A5 indisponible.");
    }
  };
  // Prérequis déjà validés = verts (plus de faux bouchons paiement / protocole / évaluation).
  // Le CV n'est exigé que pour le travail : pour une résidence ou des études il est recommandé, sinon non demandé (jamais un faux point bloquant).
  const cvExpectation = cvExpectationFor(workProcedure ? "travail" : ((data as { procedureKind?: ProcedureKind } | undefined)?.procedureKind ?? resolveProcedureKind(visaTypeDraft || candidate.projectType)));
  const cvCheck = {
    label: cvExpectation === "required" ? "CV exploitable" : cvExpectation === "recommended" ? "CV (recommandé)" : "CV (facultatif)",
    ok: Boolean(candidateCv?.documentUrl) || cvExpectation !== "required",
    detail: candidateCv?.fileName || (cvExpectation === "required" ? "Aucun CV rattaché" : cvExpectation === "recommended" ? "Non joint — utile, non bloquant" : "Non exigé pour cette procédure"),
  };
  const coherenceChecks = [
    cvCheck,
    { label: "Évaluation validée", ok: evaluationAlreadyValidated, detail: evaluationAlreadyValidated ? `Validée par ${evaluationValidatedBy}` : "Validation conseiller requise" },
    { label: "Paiement confirmé", ok: paymentConfirmed, detail: paymentConfirmed ? `Confirmé (${paymentSnapshot?.status})` : (paymentSnapshot?.status ? `État : ${paymentSnapshot.status}` : "Aucun paiement confirmé") },
    { label: "Protocole", ok: protocolSigned, detail: protocolSigned ? "Signé" : "À signer dans l’espace client après paiement" },
    { label: "Pièces requises", ok: pendingRequirements.length === 0, detail: pendingRequirements.length ? `${pendingRequirements.length} pièce(s) à compléter` : "Checklist complète" },
  ];
  const dueState = operationalCase.dueAt ? (new Date(operationalCase.dueAt).getTime() < Date.now() ? "overdue" : new Date(operationalCase.dueAt).getTime() - Date.now() <= 24 * 60 * 60 * 1000 ? "soon" : "scheduled") : "unset";
  const nextActionTarget: Props["initialTab"] = /document|pièce/i.test(`${nextAction.label} ${nextAction.description}`) ? "documents" : /paiement|protocole/i.test(`${nextAction.label} ${nextAction.description}`) ? "payments" : /bilan|évaluation/i.test(`${nextAction.label} ${nextAction.description}`) ? "evaluation" : /message|relance|échange/i.test(`${nextAction.label} ${nextAction.description}`) ? "messages" : "overview";
  const labelsList = labels.split(",").map((value) => value.trim()).filter(Boolean);
  // Tout candidat affiché dans le centre 360° peut recevoir une première évaluation ;
  // l’identifiant interne est la seule condition nécessaire côté UI.
  const canPrepareEvaluation = Number.isInteger(candidate.internalId) && candidate.internalId > 0;
  const extractCandidateCv = () => {
    if (cvExtractionMutation.isPending) return;
    if (!candidateCv?.documentUrl) {
      toast.error("CV introuvable", { description: "Aucun CV exploitable n’est rattaché à ce dossier." });
      return;
    }
    cvExtractionMutation.mutate({ sessionToken, documentUrl: String(candidateCv.documentUrl) });
  };

  const saveOperationalState = () => {
    if (!/^(online|agency)_\d+$/.test(String(candidate.id))) {
      toast.error("Mise à jour impossible", {
        description: "Le pilotage synchronisé s’applique aux dossiers online_… ou agency_…. Activez d’abord le pré-compte en dossier.",
      });
      unlockAction("workflow");
      return;
    }
    const oversizedLabel = labelsList.find((label) => label.length > 32);
    if (oversizedLabel) {
      toast.error("Mise à jour impossible", {
        description: `Étiquette trop longue (32 caractères max) : « ${oversizedLabel.slice(0, 40)}… ». Séparez-les par des virgules.`,
      });
      unlockAction("workflow");
      return;
    }
    if (labelsList.length > 12) {
      toast.error("Mise à jour impossible", { description: "12 étiquettes maximum." });
      unlockAction("workflow");
      return;
    }
    const parsedDue = dueAt ? new Date(dueAt) : null;
    if (parsedDue && Number.isNaN(parsedDue.getTime())) {
      toast.error("Mise à jour impossible", { description: "Échéance métier invalide. Corrigez la date ou laissez le champ vide." });
      unlockAction("workflow");
      return;
    }
    const assignedAdminId = advisorId === "unassigned" ? null : Number(advisorId);
    if (assignedAdminId !== null && (!Number.isFinite(assignedAdminId) || assignedAdminId <= 0)) {
      toast.error("Mise à jour impossible", { description: "Conseiller attribué invalide." });
      unlockAction("workflow");
      return;
    }
    // Synchronise aussi destination / type de visa si l’admin les a corrigés avant d’enregistrer.
    const destinationTrimmed = destinationDraft.trim();
    const visaTrimmed = visaTypeDraft.trim();
    if (destinationTrimmed.length >= 2) {
      destinationMutation.mutate({
        sessionToken,
        candidateId: candidate.id,
        destination: destinationTrimmed,
        visaType: visaTrimmed.length >= 2 ? visaTrimmed : undefined,
        comment: comment.trim() || undefined,
      });
    }
    updateMutation.mutate({
      sessionToken,
      candidateId: candidate.id,
      workflowStatus: workflowStatus as any,
      priority: priority as any,
      assignedAdminId,
      dueAt: parsedDue,
      labels: labelsList,
      comment: comment.trim() || undefined,
    });
  };

  const setDueShortcut = (hours: number) => {
    const target = new Date(Date.now() + hours * 60 * 60 * 1000);
    setDueAt(target.toISOString().slice(0, 16));
  };

  const saveDeadline = () => updateDeadlineMutation.mutate({
    sessionToken,
    candidateId: candidate.id,
    dueAt: dueAt ? new Date(dueAt) : null,
    reason: "Échéance métier modifiée depuis la fiche 360°.",
  });

  const quickWorkflowOptions = [
    { value: "qualifying", label: "Qualifier", description: "Vérifier le projet", icon: Sparkles, tone: "border-violet-200 bg-violet-50 text-violet-800" },
    { value: "waiting_customer", label: "Relancer client", description: "Attendre les pièces", icon: Bell, tone: "border-amber-200 bg-amber-50 text-amber-800" },
    { value: "documents_review", label: "Vérifier pièces", description: "Contrôle documentaire", icon: FileCheck2, tone: "border-sky-200 bg-sky-50 text-sky-800" },
    { value: "processing", label: "Traiter", description: "Dossier en cours", icon: Gauge, tone: "border-blue-200 bg-blue-50 text-blue-800" },
    { value: "submitted", label: "Soumettre", description: "Envoyé au partenaire", icon: ArrowRight, tone: "border-indigo-200 bg-indigo-50 text-indigo-800" },
    { value: "completed", label: "Finaliser", description: "Étape terminée", icon: CheckCircle2, tone: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  ];

  return (
    <div className="space-y-6">
      {error && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Synchronisation en cours : les dernières données connues restent affichées pendant la nouvelle tentative.</div>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50 p-4 shadow-sm">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-800">Action rapide</p>
          <p className="text-sm font-medium text-slate-900">Contrôler la vue candidat, puis envoyer une notification ou un message urgent</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <AdminClientSpacePreview sessionToken={sessionToken} candidateId={candidate.id} candidateName={candidate.fullName} />
          <Button className="bg-blue-700 hover:bg-blue-800 text-white shadow" onClick={() => setQuickMessageOpen(true)}>
            <Mail className="mr-2 h-4 w-4" /> Message & Notification instantanée
          </Button>
          <Button variant="outline" className="border-blue-300 bg-white text-blue-900" onClick={() => setPartnerMessageOpen(true)} data-testid="open-partner-message">
            <Building2 className="mr-2 h-4 w-4" /> Réponse employeur / université
          </Button>
        </div>
      </div>

      <PartnerMessageDialog open={partnerMessageOpen} onOpenChange={setPartnerMessageOpen} sessionToken={sessionToken} variables={messageVariables} />

      <Dialog open={quickMessageOpen} onOpenChange={setQuickMessageOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selectedClarification ? `Répondre : ${selectedClarification.documentLabel}` : "Envoyer un message personnalisé"}</DialogTitle>
            <DialogDescription>
              Le message sera envoyé instantanément dans l’espace personnel du candidat (notification push) et par e-mail.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>Modèle rapide</Label>
              <div className="mt-1 flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setQuickMessageText("Bonjour, votre dossier avance bien. Veuillez vérifier vos pièces justificatives dans votre espace.")}>
                  Relance pièces
                </Button>
                <Button variant="outline" size="sm" onClick={() => setQuickMessageText("Bonjour, votre bilan d'évaluation est disponible dans votre espace client. Consultez-le dès à présent.")}>
                  Disponibilité bilan
                </Button>
                <Button variant="outline" size="sm" data-testid="quick-missing-documents" disabled={!messageVariables.pieces_manquantes} title={messageVariables.pieces_manquantes ? undefined : "Aucune pièce manquante pour ce dossier"} onClick={() => setQuickMessageText(buildMissingDocumentsMessage(messageVariables) ?? "")}>
                  Pièces manquantes
                </Button>
                <Button variant="outline" size="sm" onClick={() => setQuickMessageText("Bonjour, nous avons besoin d'une précision concernant votre dossier. Merci de nous répondre ici.")}>
                  Demande précision
                </Button>
              </div>
            </div>
            <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3">
              <Label htmlFor="quick-message-evisa" className="text-cyan-950">Insérer les informations e‑Visa officielles</Label>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <Select value={quickMessageEvisaId} onValueChange={setQuickMessageEvisaId}>
                  <SelectTrigger id="quick-message-evisa" className="bg-white sm:flex-1"><SelectValue placeholder="Sélectionner une destination e‑Visa" /></SelectTrigger>
                  <SelectContent>
                    {evisasDatabaseComplete.map((destination) => <SelectItem key={destination.id} value={destination.id}>{destination.flag} {destination.country}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  className="border-cyan-300 bg-white text-cyan-950"
                  disabled={!quickMessageEvisaId}
                  onClick={() => {
                    const destination = availableEvisas.find((item) => item.id === quickMessageEvisaId);
                    if (!destination) return;
                    const template = buildEvisaMessageTemplate(destination, window.location.origin);
                    const snapshot = buildEvisaMessageSnapshot(destination, window.location.origin);
                    setQuickMessageText((current) => current.trim() ? `${current.trim()}\n\n${template}` : template);
                    setQuickMessageEvisaSnapshots((current) => [...current.filter((item) => item.destinationId !== snapshot.destinationId), snapshot]);
                    toast.success("Informations e‑Visa insérées", { description: `Le contenu officiel de ${destination.country} peut encore être personnalisé avant envoi.` });
                  }}
                >
                  Insérer dans le message
                </Button>
              </div>
              <p className="mt-2 text-xs text-cyan-900">Le message contient le portail officiel, la date de vérification, les exigences principales et le lien vers la procédure. Relisez-le avant envoi.</p>
            </div>
            <RichTextEditor
              label="Message personnalisé"
              value={quickMessageText}
              onChange={setQuickMessageText}
              placeholder="Rédigez votre message avec la mise en forme souhaitée…"
              minHeight="10rem"
              maxCharacters={8000}
              sessionToken={sessionToken}
              templateScope="candidate_message"
              variables={messageVariables}
            />
            {unresolvedVariables(quickMessageText).length > 0 && (
              <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" role="alert" data-testid="quick-message-unresolved">
                Complétez ou retirez {unresolvedVariables(quickMessageText).join(", ")} avant l’envoi : cette information n’existe pas pour ce dossier.
              </p>
            )}
            <div>
              <Label>Pièce jointe (facultatif)</Label>
              <p className="mt-1 text-xs text-slate-600">PDF, JPEG ou PNG, 15 Mo maximum. Le candidat la télécharge depuis sa messagerie et la reçoit aussi par e-mail.</p>
              {data && !(data as { clientAccountId?: number | null }).clientAccountId && (
                <p className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" role="alert" data-testid="quick-message-no-account">
                  Ce dossier n’a pas encore de compte candidat : le message et le document partiront uniquement par e-mail, rien n’apparaîtra dans un espace client. Avec le canal WhatsApp, rien n’est envoyé automatiquement.
                </p>
              )}
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="file"
                  id="admin-quick-attachment-file"
                  className="hidden"
                  accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    if (file.size > 15 * 1024 * 1024) {
                      toast.error("Fichier trop volumineux (max 15 Mo)");
                      return;
                    }
                    setUploadingAttachment(true);
                    try {
                      const formData = new FormData();
                      formData.append("sessionToken", sessionToken);
                      formData.append("file", file);
                      // Route admin dédiée (« /api/upload » n'existait pas : le dépôt échouait toujours).
                      const res = await fetch("/api/admin/candidate-message-attachment", { method: "POST", body: formData, credentials: "include" });
                      const data = await res.json().catch(() => ({ error: `Erreur serveur (${res.status})` }));
                      if (res.ok && data.url) {
                        setQuickAttachment({
                          name: data.name || file.name,
                          url: data.url,
                          size: data.size ?? file.size,
                          type: data.mimeType || file.type,
                        });
                        toast.success("Pièce jointe ajoutée avec succès");
                      } else {
                        throw new Error(data.error || "Échec du téléversement");
                      }
                    } catch (err: any) {
                      toast.error("Échec du téléversement du fichier", { description: err.message });
                    } finally {
                      setUploadingAttachment(false);
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingAttachment}
                  onClick={() => document.getElementById("admin-quick-attachment-file")?.click()}
                >
                  {uploadingAttachment ? "Téléversement..." : "📎 Joindre un document (PDF, image)"}
                </Button>
                {quickAttachment && (
                  <div className="flex items-center gap-2 rounded bg-slate-100 px-2 py-1 text-xs text-slate-700">
                    <span className="max-w-[150px] truncate font-medium">{quickAttachment.name}</span>
                    <button
                      type="button"
                      className="text-rose-600 hover:text-rose-800"
                      onClick={() => setQuickAttachment(null)}
                    >
                      ✕
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setQuickMessageOpen(false)}>Annuler</Button>
            <Button
              className="bg-blue-700 hover:bg-blue-800 text-white"
              disabled={quickMessageText.replace(/<[^>]+>/g, "").trim().length < 3 || sendMessageMutation.isPending || unresolvedVariables(quickMessageText).length > 0}
              onClick={() => {
                sendMessageMutation.mutate(
                  {
                    sessionToken,
                    candidateId: candidate.id,
                    content: quickMessageText.trim(),
                    attachmentUrl: quickAttachment?.url,
                    attachmentName: quickAttachment?.name,
                    attachmentMimeType: quickAttachment?.type,
                    attachmentSizeBytes: quickAttachment?.size,
                    evisaSnapshots: quickMessageEvisaSnapshots,
                    clarificationRequestId: selectedClarification?.id,
                  },
                  {
                    onSuccess: () => {
                      setQuickMessageOpen(false);
                      setQuickMessageText("");
                      setQuickAttachment(null);
                      setQuickMessageEvisaSnapshots([]);
                      setSelectedClarification(null);
                    },
                  }
                );
              }}
            >
              <Send className="mr-2 h-4 w-4" />
              {sendMessageMutation.isPending ? "Envoi en cours..." : "Envoyer maintenant"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {duplicateSuggestions.length > 0 ? (
        <div
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
          data-testid="candidate360-duplicate-merge"
          role="status"
        >
          <p className="text-xs font-bold uppercase tracking-wide text-amber-800">Doublons intelligents</p>
          <p className="mt-1 text-sm text-amber-900">
            {duplicateSuggestions[0]?.viewingRedundant
              ? `Ce pré-compte semble déjà couvert par le dossier actif ${duplicateSuggestions[0].activeDossierReference}.`
              : `${duplicateSuggestions.length} pré-compte(s) redondant(s) pointent vers ce dossier actif.`}
          </p>
          <ul className="mt-3 space-y-2">
            {duplicateSuggestions.map((item) => {
              const openId = candidateIdFromActiveReference(item.activeDossierReference);
              return (
                <li
                  key={`${item.kind}-${item.id}`}
                  className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-white/90 p-3 sm:flex-row sm:items-center sm:justify-between"
                  data-testid="candidate360-duplicate-row"
                  data-confidence={item.confidence}
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">
                      {item.viewingRedundant
                        ? `Dossier actif déjà ouvert : ${item.activeDossierReference}`
                        : `Archiver ${item.reference}`}
                      <Badge className={`ml-2 ${item.confidence === "certain" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
                        {item.confidence === "certain" ? "Certain" : "À vérifier"}
                      </Badge>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">{item.fullName} · {item.reason}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {item.viewingRedundant && openId && onSelectSibling ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                        data-testid="candidate360-duplicate-open-active"
                        onClick={() => onSelectSibling(openId)}
                      >
                        Ouvrir {item.activeDossierReference}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="gap-1.5 border-rose-200 text-rose-800 hover:bg-rose-50"
                      disabled={archiveRedundantMutation.isPending}
                      data-testid="candidate360-duplicate-archive"
                      onClick={() => {
                        const label = item.viewingRedundant
                          ? `Archiver le pré-compte ${item.reference} et conserver le dossier actif ${item.activeDossierReference}`
                          : `Archiver le pré-compte ${item.reference}`;
                        if (!window.confirm(`${label} ?\n\nRien n'est fusionné ni déplacé : le pré-compte part en corbeille (vous pourrez le restaurer), le dossier actif reste tel quel. Votre nom et la date sont enregistrés dans le journal.`)) return;
                        archiveRedundantMutation.mutate({
                          sessionToken,
                          items: [{ kind: item.kind, id: item.id }],
                          confirmation: "CORBEILLE",
                        });
                      }}
                    >
                      {archiveRedundantMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                      {item.viewingRedundant ? "Archiver ce pré-compte (rien n'est déplacé)" : "Archiver le doublon"}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600" aria-live="polite" data-testid="candidate360-sync">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-semibold text-blue-800">
            {(data as any)?.canonicalFolderCode || candidate.folderCode}
            {(data as any)?.evalShellFolderCode ? (
              <span className="ml-2 font-sans font-normal text-amber-800">Miroir à supprimer : {(data as any).evalShellFolderCode}</span>
            ) : candidate.referenceKind === "account" ? (
              <span className="ml-2 font-sans font-normal text-slate-500">Compte — dossier non activé</span>
            ) : null}
          </span>
          <span>{isFetching ? "Synchronisation du dossier…" : dataUpdatedAt ? `Dernière sync : ${formatAdminSyncTime(new Date(dataUpdatedAt))}` : formatAdminSyncTime(null)}</span>
          <Button type="button" size="sm" variant="ghost" className="h-7 gap-1.5 px-2 text-xs" onClick={() => void refresh()} disabled={isFetching}>
            <TimerReset className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} aria-hidden="true" />Actualiser
          </Button>
        </div>
        <div className="flex flex-wrap gap-2" data-testid="candidate360-reference-actions">
          {(() => {
            const evalShell = String((data as any)?.evalShellFolderCode || "").trim();
            const hasEvalShell = isEvalAgencyShell(evalShell) || isEvalAgencyShell(String(candidate.folderCode || ""));
            const canNormalize = paymentConfirmed && hasEvalShell;
            if (!paymentConfirmed) {
              return (
                <p className="w-full rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] leading-5 text-amber-950" data-testid="reference-compte-until-payment">
                  Référence de travail : <strong>COMPTE-…</strong> tant que les frais d’ouverture ne sont pas validés.
                  Le passage en <strong>3M-…</strong> (normalisation) n’est possible qu’après paiement.
                  {hasEvalShell ? " Un code EVAL-AG détecté sera absorbé automatiquement à l’activation post-paiement." : ""}
                </p>
              );
            }
            if (!hasEvalShell) {
              return (
                <p className="w-full rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-[11px] leading-5 text-emerald-950" data-testid="reference-already-3m">
                  Paiement confirmé — référence active <strong>3M-…</strong>. Aucun miroir EVAL-AG à normaliser sur cette fiche.
                </p>
              );
            }
            return (
              <Button
                type="button"
                size="sm"
                className="h-8 bg-emerald-700 text-xs hover:bg-emerald-800"
                disabled={canonicalizeDossierMutation.isPending || !canNormalize}
                title="Accessible uniquement après paiement des frais d’ouverture"
                onClick={() => canonicalizeDossierMutation.mutate({ sessionToken, candidateId: candidate.id })}
                data-testid="canonicalize-active-dossier"
              >
                {canonicalizeDossierMutation.isPending ? "Normalisation…" : "Normaliser en 3M-AGN (supprimer EVAL)"}
              </Button>
            );
          })()}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            disabled={!paymentConfirmed}
            title={paymentConfirmed ? "Corriger la référence 3M- active" : "Disponible uniquement après paiement des frais d’ouverture"}
            onClick={() => setReferenceEditorOpen((open) => !open)}
            data-testid="toggle-reference-editor"
          >
            Modifier la référence
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 border-amber-300 bg-amber-50 text-xs text-amber-950 hover:bg-amber-100"
            disabled={requestPassportPhotoMutation.isPending}
            onClick={() =>
              requestPassportPhotoMutation.mutate({
                sessionToken,
                candidateId: candidate.id,
                decision: "request_passport",
              })
            }
            data-testid="candidate360-request-passport-photo"
          >
            <ImagePlus className="mr-1 h-3.5 w-3.5" />
            {requestPassportPhotoMutation.isPending ? "Envoi…" : "Demander photo passeport (+ e-mail)"}
          </Button>
          {(() => {
            const photoStatus = candidate.passportPhotoStatus
              ?? passportPhotoAdminStatus({ avatarVerificationReason: candidate.avatarVerificationReason });
            if (photoStatus === "none") return null;
            return (
              <Badge
                className={photoStatus === "awaiting" ? "bg-amber-100 text-amber-950" : "bg-emerald-100 text-emerald-900"}
                data-testid="candidate360-passport-photo-status"
                data-status={photoStatus}
              >
                {PASSPORT_PHOTO_ADMIN_STATUS_LABEL[photoStatus]}
              </Badge>
            );
          })()}
        </div>
        {referenceEditorOpen && (
          <div className="flex flex-col gap-2 rounded-md border border-blue-200 bg-white p-3 sm:flex-row sm:items-end" data-testid="candidate360-reference-editor">
            <div className="min-w-0 flex-1">
              <Label htmlFor="active-dossier-reference">Référence active (doit commencer par 3M-)</Label>
              <Input
                id="active-dossier-reference"
                className="mt-1 font-mono text-sm"
                value={referenceDraft}
                onChange={(event) => setReferenceDraft(event.target.value.toUpperCase())}
                maxLength={80}
                placeholder="3M-AGN-240001"
              />
              <p className="mt-1 text-[11px] text-slate-500">Deux références seulement : COMPTE-… (précompte, avant paiement) et 3M-… (dossier actif, après frais d’ouverture). Les codes EVAL-AG sont des miroirs techniques à supprimer.</p>
            </div>
            <Button
              type="button"
              size="sm"
              className="bg-blue-700 hover:bg-blue-800"
              disabled={updateReferenceMutation.isPending || referenceDraft.trim().length < 4}
              onClick={() =>
                updateReferenceMutation.mutate({
                  sessionToken,
                  candidateId: candidate.id,
                  newReference: referenceDraft.trim(),
                  renameOnlineApplication: candidate.id.startsWith("online_"),
                })
              }
              data-testid="save-active-dossier-reference"
            >
              {updateReferenceMutation.isPending ? "Enregistrement…" : "Enregistrer la référence"}
            </Button>
          </div>
        )}
      </div>

      {(() => {
        const rawSiblings = ((data as any).siblingProcedures as Array<{
          id: string;
          folderCode: string;
          projectType?: string | null;
          destinationCountry?: string | null;
          paymentStatus?: string | null;
          status?: string | null;
          procedureLabel?: string | null;
        }> | undefined)?.length
          ? ((data as any).siblingProcedures as Array<{
            id: string;
            folderCode: string;
            projectType?: string | null;
            destinationCountry?: string | null;
            paymentStatus?: string | null;
            status?: string | null;
            procedureLabel?: string | null;
          }>)
          : siblingProcedures;
        const siblings = rawSiblings.filter((sibling) => !isEvalAgencyShell(sibling.folderCode));
        if (!siblings.length) return null;
        return (
          <AdminSimultaneousProceduresBoard
            current={{
              id: candidate.id,
              folderCode: (data as any)?.canonicalFolderCode || candidate.folderCode,
              projectType: candidate.projectType,
              destinationCountry: candidate.destinationCountry,
              paymentStatus: (data as any).payments?.[0]?.status ?? null,
              status: operationalCase.currentStatus,
              nextActionLabel: (data as any).cockpit?.nextAction?.label ?? nextAction.label,
              progressPercent: (data as any).cockpit?.progressPercent ?? null,
            }}
            siblings={siblings.map((sibling) => ({
              id: sibling.id,
              folderCode: sibling.folderCode,
              projectType: sibling.projectType,
              destinationCountry: sibling.destinationCountry,
              paymentStatus: sibling.paymentStatus,
              status: sibling.status,
              procedureLabel: sibling.procedureLabel,
            }))}
            onOpen={onSelectSibling}
            handoffMessage={(data as any).dualOpportunityHandoff ?? null}
          />
        );
      })()}

      {(data as any).cockpit ? (
        <AdminCandidateCockpitStrip
          cockpit={(data as any).cockpit}
          onTreatNow={(target: CockpitTreatTarget) => {
            setActiveTab(target.tab);
            const scrollToTarget = () => {
              const focusNode = document.getElementById(target.focusId)
                || document.getElementById("candidate-360-tabs");
              focusNode?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
              if (focusNode instanceof HTMLElement) {
                focusNode.setAttribute("data-cockpit-focus", "true");
                window.setTimeout(() => focusNode.removeAttribute("data-cockpit-focus"), 2400);
              }
            };
            // Laisser Radix monter le TabsContent avant le scroll vers l’ancre interne.
            window.requestAnimationFrame(() => {
              window.setTimeout(scrollToTarget, 50);
            });
            toast.message("Traitement ouvert", {
              description: `${target.label} → ${cockpitTabLabel(target.tab)}.`,
            });
          }}
        />
      ) : (
        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 sm:col-span-2">
            <div className="flex items-start gap-3">
              <FolderKanban className="mt-0.5 h-5 w-5 text-blue-700" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Prochaine action</p>
                <p className="mt-1 font-semibold text-slate-900">{nextAction.label}</p>
                <p className="mt-1 text-sm text-slate-600">{nextAction.description}</p>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-amber-100 bg-amber-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Échéance</p>
            <p className="mt-2 text-sm font-medium text-slate-800">{formatDate(operationalCase.dueAt)}</p>
            <p className="mt-1 text-xs text-slate-500">{PRIORITY_LABELS[operationalCase.priority] ?? operationalCase.priority}</p>
          </div>
        </section>
      )}
      <div className="rounded-xl border border-amber-100 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
        Échéance dossier : <strong>{formatDate(operationalCase.dueAt)}</strong>
        {" · "}
        Priorité : {PRIORITY_LABELS[operationalCase.priority] ?? operationalCase.priority}
      </div>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Documents à traiter", data.metrics.pendingDocuments, FileCheck2],
          ["Actions ouvertes", data.metrics.openTasks, ClipboardCheck],
          ["Messages", data.metrics.totalMessages, MessageSquare],
          ["Notifications non lues", data.metrics.unreadNotifications, Bell],
        ].map(([label, value, Icon]: any) => (
          <div key={label} className="rounded-lg border bg-white p-3">
            <Icon className="h-4 w-4 text-blue-700" />
            <p className="mt-2 text-xl font-bold text-slate-900">{value}</p>
            <p className="text-xs text-slate-500">{label}</p>
          </div>
        ))}
      </section>

      {openingPaymentHistory?.pendingProof ? <div role="status" className="flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"><CircleAlert className="h-5 w-5 shrink-0 text-amber-700" /><span><strong>Preuve de paiement en attente :</strong> une nouvelle pièce doit être validée par un administrateur.</span><Button type="button" size="sm" variant="outline" className="ml-auto border-amber-400 bg-white text-amber-900" onClick={() => setActiveTab("payments")}>Voir</Button></div> : null}
      <Tabs id="candidate-360-tabs" value={activeTab} onValueChange={(value) => { setActiveTab(value as Props["initialTab"]); onTabChange?.(value as NonNullable<Props["initialTab"]>); }} className="w-full scroll-mt-24">
        <TabsList className="grid h-auto w-full grid-cols-3 gap-1 bg-slate-100 p-1 sm:grid-cols-6">
          <TabsTrigger value="overview" className="text-xs">Vue d’ensemble</TabsTrigger>
          <TabsTrigger value="evaluation" className="text-xs">Évaluation</TabsTrigger>
          <TabsTrigger value="documents" className="text-xs">Documents</TabsTrigger>
          <TabsTrigger value="payments" className="text-xs">Paiements</TabsTrigger>
          <TabsTrigger value="messages" className="text-xs">Échanges</TabsTrigger>
          <TabsTrigger value="history" className="text-xs">Historique</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4 pt-4">
          <PanelErrorBoundary label="onglet overview" resetKey={`${candidate.id}:overview`}>
          <div id="candidate360-overview-summary" data-testid="candidate360-overview-summary" className="scroll-mt-24">
            <AdminCandidateSummaryCard
              sessionToken={sessionToken}
              candidateId={summaryCandidateId}
              destinationHint={destinationDraft || candidate.destinationCountry}
              procedureHint={visaTypeDraft || candidate.projectType}
            />
          </div>
          <AdminCandidateStudyApplications sessionToken={sessionToken} candidateId={summaryCandidateId} />
          <AdminCandidateProgramDocuments sessionToken={sessionToken} candidateRef={candidate.id} candidateId={summaryCandidateId} />
          <section className="grid gap-4 rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-4 shadow-sm lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.8fr)] lg:p-5">
            <div>
              <div className="flex flex-wrap items-center gap-2"><Badge className="border-blue-200 bg-white text-blue-800">Contexte de la demande</Badge>{data.evaluationContext?.projectType && <Badge variant="secondary">{data.evaluationContext.projectType}</Badge>}</div>
              <h4 className="mt-3 text-lg font-bold text-slate-950">{data.evaluationContext?.destinationCountry || candidate.destinationCountry || "Destination à préciser"} <span className="font-normal text-slate-400">·</span> {data.evaluationContext?.procedureLabel || candidate.projectType || "Procédure à qualifier"}</h4>
              <p className="mt-2 text-sm leading-6 text-slate-600">Le conseiller retrouve le pays et la procédure sélectionnés lors de l’évaluation afin d’adapter immédiatement la checklist, les liens officiels et les relances.</p><div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end"><div className="min-w-0 flex-1"><Label htmlFor="candidate360-destination">Destination synchronisée</Label><Input id="candidate360-destination" value={destinationDraft} onChange={(event) => setDestinationDraft(event.target.value)} placeholder="Ex. Luxembourg" className="mt-1 bg-white" maxLength={100} /></div><div className="min-w-0 flex-1"><Label htmlFor="candidate360-visa-type">Type de visa / procédure</Label><Input id="candidate360-visa-type" value={visaTypeDraft} onChange={(event) => setVisaTypeDraft(event.target.value)} placeholder="Ex. Visiteur, Études, Travail" className="mt-1 bg-white" maxLength={100} /></div><Button type="button" variant="outline" className="border-blue-300 text-blue-800 hover:bg-blue-100" disabled={!destinationDraft.trim() || destinationMutation.isPending || actionLocks.destination} onClick={() => { if (!window.confirm("Confirmer la modification de la destination et du type de visa, et leur synchronisation vers l’espace candidat ?")) return; lockAction("destination"); destinationMutation.mutate({ sessionToken, candidateId: candidate.id, destination: destinationDraft.trim(), visaType: visaTypeDraft.trim() || undefined }); }}>{destinationMutation.isPending ? "Synchronisation…" : "Synchroniser"}</Button></div>
              {data.evaluationContext?.submittedAt && <p className="mt-2 text-xs text-slate-500">Évaluation transmise le {formatDate(data.evaluationContext.submittedAt)}</p>}
            </div>
            <div className="rounded-xl border border-white/80 bg-white/85 p-4 shadow-sm">
              <div className="flex items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Avancement du dossier</p><p className="mt-1 text-sm font-semibold text-slate-900">{dossierProgress.currentLabel}</p></div><strong className="text-2xl text-blue-700">{dossierProgress.value}%</strong></div>
              <Progress className="mt-3 h-3 bg-blue-100" value={dossierProgress.value} aria-label={`Avancement du dossier : ${dossierProgress.value}%`} />
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500"><span>{dossierProgress.documentsLabel}</span><span>{data.metrics.openTasks} action(s) ouverte(s)</span></div>
            </div>
          </section>
          {(data as { clientAccountId?: number | null }).clientAccountId && (data as { clientAccountEmailVerified?: boolean | null }).clientAccountEmailVerified === false ? (
            <AdminAccountEmailAssist sessionToken={sessionToken} candidateAccountId={(data as { clientAccountId: number }).clientAccountId} email={(data as { clientAccountEmail?: string | null }).clientAccountEmail ?? candidate.email} onDone={() => void refresh()} />
          ) : null}
          {(data as { clientAccountId?: number | null }).clientAccountId ? (
            <AdminCandidatePasswordReset
              sessionToken={sessionToken}
              candidateAccountId={(data as { clientAccountId: number }).clientAccountId}
              fullName={candidate.fullName}
              email={candidate.email}
              phone={(candidate as { phone?: string | null }).phone ?? null}
            />
          ) : null}
          <AdminDeclaredAnswersPanel projectType={data.evaluationContext?.projectType} country={data.evaluationContext?.destinationCountry} details={data.evaluationContext?.details as Record<string, unknown> | undefined} columns={(data.evaluationContext as { declaredColumns?: Record<string, string> } | undefined)?.declaredColumns} onContact={() => {
            // Visiteur : ouvre les Échanges avec le modèle « Proposer un rendez-vous » prêt à relire et envoyer.
            const filled = fillAdminTemplate(templateForStage("appointment_followup", data.evaluationContext?.projectType || candidate.projectType), { name: candidate.fullName, reference: candidate.folderCode, destination: candidate.destinationCountry, visaType: candidate.projectType });
            setOutboundMessage(filled.body);
            setActiveTab("messages");
          }} />
          {(() => {
            const rawSiblings = ((data as any).siblingProcedures as SiblingProcedureTab[] | undefined)?.length
              ? ((data as any).siblingProcedures as SiblingProcedureTab[])
              : siblingProcedures;
            // Ne pas afficher un miroir EVAL-AG comme seconde procédure du même dossier 3M.
            const siblings = rawSiblings.filter((sibling) => !isEvalAgencyShell(sibling.folderCode));
            if (!siblings.length) return null;
            return (
              <section className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4" data-testid="candidate360-procedure-tabs" aria-label="Procédures liées du client">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Multi-procédures</p>
                    <h4 className="mt-1 text-base font-bold text-slate-950">Autres procédures distinctes du même client</h4>
                  </div>
                  <Badge className="border-indigo-200 bg-white text-indigo-800">{siblings.length + 1} procédure(s)</Badge>
                </div>
                {(data as any).dualOpportunityHandoff && siblings.length > 0 && (
                  <p className="mt-2 text-xs leading-5 text-indigo-900">{(data as any).dualOpportunityHandoff}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" size="sm" className="bg-indigo-700 hover:bg-indigo-800" disabled>
                    Actuel · {(data as any)?.canonicalFolderCode || candidate.folderCode} · {candidate.projectType || "Procédure"}
                  </Button>
                  {siblings.map((sibling) => (
                    <Button
                      key={sibling.id}
                      type="button"
                      size="sm"
                      variant="outline"
                      className="border-indigo-300 text-indigo-900"
                      onClick={() => onSelectSibling?.(sibling.id)}
                      disabled={!onSelectSibling}
                    >
                      {sibling.folderCode} · {sibling.projectType || "Procédure"}
                      {sibling.destinationCountry ? ` · ${sibling.destinationCountry}` : ""}
                    </Button>
                  ))}
                </div>
              </section>
            );
          })()}
          {(data as any).synthesis?.advisor && <CandidateSynthesisPanel synthesis={(data as any).synthesis.advisor} candidatePreview={(data as any).synthesis.candidatePreview} />}
          {(data as any).dynamicPilotage && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5" data-testid="dynamic-pilotage-panel" aria-label="Pilotage dynamique pays et procédure">
              <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="border-blue-200 bg-blue-50 text-blue-800">Pilotage dynamique</Badge>
                    <Badge className="border-slate-200 bg-slate-50 text-slate-700">{(data as any).dynamicPilotage.procedureKindLabel}</Badge>
                  </div>
                  <h4 className="mt-2 text-lg font-bold text-slate-950">
                    {(data as any).dynamicPilotage.country} · {(data as any).dynamicPilotage.visaType}
                  </h4>
                  <p className="mt-1 max-w-3xl text-sm text-slate-600">{(data as any).dynamicPilotage.reassurance}</p>
                </div>
                <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Étape parcours</p>
                  <p className="mt-1 font-semibold text-slate-900">{(data as any).dynamicPilotage.currentStepLabel || "À démarrer"}</p>
                  {(data as any).dynamicPilotage.nextStepLabel && (
                    <p className="mt-1 text-xs text-slate-600">Ensuite : {(data as any).dynamicPilotage.nextStepLabel}</p>
                  )}
                </div>
              </div>
              <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Action recommandée pour ce pays</p>
                  <p className="mt-1 font-semibold text-slate-950">{(data as any).dynamicPilotage.nextAction?.label || nextAction.label}</p>
                  <p className="mt-1 text-sm text-slate-700">{(data as any).dynamicPilotage.nextAction?.description || nextAction.description}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Sources officielles à vérifier</p>
                  {((data as any).dynamicPilotage.officialSources as Array<{ label: string; url: string }> | undefined)?.length ? (
                    <ul className="mt-2 space-y-1.5">
                      {((data as any).dynamicPilotage.officialSources as Array<{ label: string; url: string }>).slice(0, 4).map((source) => (
                        <li key={source.url}>
                          <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-blue-800 underline underline-offset-2 hover:text-blue-950">
                            {source.label} <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-slate-500">Aucune source catalogue pour cette destination — précisez le pays sur le dossier.</p>
                  )}
                </div>
              </div>
            </section>
          )}
          {/^(online|agency)_\d+$/.test(String(candidate.id)) ? <AdminAgencyEvaluationsPanel sessionToken={sessionToken} dossier={String(candidate.id)} /> : null}
          {/^(online|agency)_\d+$/.test(String(candidate.id)) ? <AdminProcedureCircuitPanel sessionToken={sessionToken} dossier={String(candidate.id)} /> : null}
          {/* Candidatures Luxembourg (employeurs, offres) : uniquement pour la procédure TRAVAIL — jamais pour des études, une visite ou un e-Visa. */}
          {workProcedure && isLuxembourgDestination(destinationDraft || data.evaluationContext?.destinationCountry || candidate.destinationCountry) && (
            <section className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm lg:p-5" data-testid="luxembourg-job-desk" aria-label="Bureau candidatures Luxembourg">
              <div className="flex flex-col gap-3 border-b border-emerald-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-emerald-700 p-2.5 text-white"><Briefcase className="h-5 w-5" /></div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-lg font-bold text-slate-950">Candidatures Luxembourg</h4>
                      <Badge className="border-emerald-200 bg-white text-emerald-800">Non-UE</Badge>
                    </div>
                    <p className="mt-1 max-w-2xl text-sm text-slate-600">
                      Outils internes uniquement — les liens ne sont pas publiés côté client. Postulez via l’agence, créez une action de suivi, puis faites avancer la recherche employeur / ADEM.
                    </p>
                  </div>
                </div>
                <Badge className="border-amber-200 bg-amber-50 text-amber-900">Réservé admin</Badge>
              </div>
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                {LUXEMBOURG_JOB_PLATFORMS.map((platform) => (
                  <div key={platform.id} className="rounded-xl border border-emerald-100 bg-white p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{platform.name}</p>
                        {platform.priorityForNonEu === "high" ? (
                          <p className="mt-0.5 text-xs font-semibold text-emerald-700">Prioritaire hors UE</p>
                        ) : (
                          <p className="mt-0.5 text-xs text-slate-500">Vérifier recrutement international</p>
                        )}
                      </div>
                      <a
                        href={platform.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 px-2 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                      >
                        Ouvrir <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-slate-600">{platform.nonEuUtility}</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-3 w-full border-emerald-300 text-emerald-900 hover:bg-emerald-50"
                      disabled={createTaskMutation.isPending || actionLocks.addTask}
                      onClick={() => {
                        lockAction("addTask");
                        createTaskMutation.mutate({
                          sessionToken,
                          candidateId: candidate.id,
                          title: luxembourgApplicationTaskTitle(platform.name, candidate.folderCode || candidate.fullName),
                          description: luxembourgApplicationTaskDescription(platform),
                          assignedAdminId: advisorId === "unassigned" ? null : Number(advisorId),
                          dueAt: null,
                        });
                      }}
                    >
                      <Plus className="mr-1 h-4 w-4" /> Créer l’action « postuler »
                    </Button>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-xl border border-emerald-100 bg-white p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Faire avancer la procédure</p>
                <p className="mt-1 text-sm text-slate-600">Raccourcis de suivi métier — chaque clic ajoute une action ouverte assignée au conseiller.</p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                  {luxembourgProgressTaskPresets(candidate.folderCode || candidate.fullName).map((preset) => (
                    <Button
                      key={preset.id}
                      type="button"
                      size="sm"
                      variant="outline"
                      className="justify-start border-slate-200"
                      disabled={createTaskMutation.isPending || actionLocks.addTask}
                      onClick={() => {
                        lockAction("addTask");
                        createTaskMutation.mutate({
                          sessionToken,
                          candidateId: candidate.id,
                          title: preset.title,
                          description: preset.description,
                          assignedAdminId: advisorId === "unassigned" ? null : Number(advisorId),
                          dueAt: null,
                        });
                      }}
                    >
                      <ClipboardCheck className="mr-1 h-4 w-4" /> {preset.title.split(" — ")[0]}
                    </Button>
                  ))}
                </div>
              </div>
            </section>
          )}
          {((data as any).countryProcedureChecklist || (data as any).journeySla) && (
            <section className="grid gap-3 md:grid-cols-2" data-testid="candidate360-checklist-sla">
              {(data as any).countryProcedureChecklist && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Checklist pays / procédure</p>
                      <h4 className="mt-1 text-sm font-bold text-slate-950">{(data as any).countryProcedureChecklist.procedure}</h4>
                    </div>
                    <strong className="text-xl text-blue-800">{(data as any).countryProcedureChecklist.percent}%</strong>
                  </div>
                  <Progress className="mt-3 h-2 bg-blue-100" value={(data as any).countryProcedureChecklist.percent} />
                  <p className="mt-2 text-xs text-slate-600">
                    {(data as any).countryProcedureChecklist.verified + (data as any).countryProcedureChecklist.received}/{(data as any).countryProcedureChecklist.total} reçues · {(data as any).countryProcedureChecklist.missing} manquante(s) · {(data as any).countryProcedureChecklist.replace} à corriger
                  </p>
                </div>
              )}
              {(data as any).journeySla && (
                <div className={`rounded-xl border p-4 ${(data as any).journeySla.tone === "overdue" ? "border-rose-200 bg-rose-50" : (data as any).journeySla.tone === "soon" ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-slate-50"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">SLA étape parcours</p>
                      <h4 className="mt-1 text-sm font-bold text-slate-950">{(data as any).journeySla.label}</h4>
                    </div>
                    <Badge className="border-white bg-white text-slate-800">{(data as any).journeySla.slaDays} j</Badge>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-slate-600">{(data as any).journeySla.explanation}</p>
                </div>
              )}
            </section>
          )}
          <ProcedureMilestoneTrack
            track={(data as any).procedureTrack}
            audience="admin"
            messageContext={{ fullName: messageVariables.nom_complet, dossier: messageVariables.dossier, destination: messageVariables.destination }}
            onPrepareMessage={(text) => {
              setSelectedClarification(null);
              setQuickAttachment(null);
              setQuickMessageEvisaSnapshots([]);
              setQuickMessageText(text);
              setQuickMessageOpen(true);
            }}
          />
          {data.candidateJourney?.steps?.length > 0 && (
            <>
              {!(data as any).evaluationClientConfirmed && /^(online)_\d+$/.test(candidate.id) ? (
                <div
                  className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
                  role="status"
                  data-testid="candidate360-bilan-confirm-banner"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">Confirmation du bilan en attente</p>
                      <p className="mt-1 text-xs leading-5 text-amber-900">
                        Le candidat n’a pas encore confirmé la réception du bilan. Vous pouvez valider à sa place (échange hors ligne) pour débloquer le paiement et les étapes suivantes.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="bg-emerald-700 hover:bg-emerald-800"
                      disabled={confirmBilanOnBehalfMutation.isPending || actionLocks.journeyStep}
                      onClick={() => {
                        setBilanConfirmReason("Confirmation reçue hors ligne — validation admin à la place du candidat.");
                        setBilanConfirmDialogOpen(true);
                      }}
                      data-testid="candidate360-confirm-bilan-on-behalf"
                    >
                      Valider à la place du candidat
                    </Button>
                  </div>
                </div>
              ) : null}
              <ProcedureStepper
                title={data.candidateJourney.title}
                steps={data.candidateJourney.steps}
                currentStepIndex={data.candidateJourney.currentStepIndex}
                internalCount={13}
                officialSources={data.candidateJourney.officialSources}
                country={data.candidateJourney.country || candidate.destinationCountry}
                visaType={data.candidateJourney.visaType || candidate.projectType}
                publishedGuide={(data.candidateJourney as { publishedGuide?: { title?: string; pdfUrl?: string; programLabel?: string; summaryHeadline?: string; summaryOverview?: string; summaryStepHighlights?: string[]; officialPortalUrl?: string; officialPortalLabel?: string } | null }).publishedGuide}
                busy={journeyStepMutation.isPending || confirmBilanOnBehalfMutation.isPending || actionLocks.journeyStep}
                onValidate={(step) => {
                  if (step.id === "candidate_confirmation") {
                    setForceStepReason("Confirmation reçue hors ligne — validation admin à la place du candidat.");
                    setForceStepDialog({ stepIndex: step.index, checked: true, label: step.label, confirmOnBehalf: true });
                    return;
                  }
                  lockAction("journeyStep");
                  journeyStepMutation.mutate({ sessionToken, candidateId: candidate.id, stepId: `checklist-${step.index}`, checked: true });
                }}
                onUnlock={(step) => {
                  const onBehalf = step.id === "candidate_confirmation" || step.index === 4;
                  setForceStepReason(onBehalf ? "Confirmation reçue hors ligne — validation admin à la place du candidat." : "");
                  setForceStepDialog({ stepIndex: step.index, checked: true, label: step.label, confirmOnBehalf: onBehalf });
                }}
                onUndo={(step) => { setForceStepReason(""); setForceStepDialog({ stepIndex: step.index, checked: false, label: step.label }); }}
              />
            </>
          )}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-6">
            <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 xl:flex-row xl:items-start xl:justify-between">
              <div className="flex items-start gap-3"><div className="rounded-xl bg-blue-700 p-2.5 text-white"><Gauge className="h-5 w-5" /></div><div><div className="flex flex-wrap items-center gap-2"><h4 className="text-lg font-bold text-slate-950">Pilotage du dossier</h4><StateBadge status={workflowStatus} kind="workflow" /><Badge className={priority === "urgent" ? "border-rose-200 bg-rose-50 text-rose-800" : priority === "high" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-slate-200 bg-slate-50 text-slate-700"}>{PRIORITY_LABELS[priority]}</Badge></div><p className="mt-1 max-w-2xl text-sm text-slate-600">Modifiez les paramètres, préparez les relances et enregistrez une seule mise à jour synchronisée pour l’espace candidat.</p></div></div>
              <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:flex sm:flex-wrap">
                <Button type="button" variant="outline" onClick={() => setQuickMessageOpen(true)} className="gap-2"><Mail className="h-4 w-4" />Message</Button>
                <Button type="button" variant="outline" disabled={!pendingRequirements.length || documentReminderMutation.isPending || actionLocks.documentReminder} onClick={() => { lockAction("documentReminder"); documentReminderMutation.mutate({ sessionToken, candidateId: candidate.id }); }} className="gap-2"><Bell className="h-4 w-4" />Relancer pièces</Button>
                <Button
                  type="button"
                  variant="outline"
                  className="gap-2 border-slate-300 text-slate-800"
                  disabled={!sessionToken || resendAccessMutation.isPending || actionLocks.resendAccess || !/^(account|online|agency)_\d+$/.test(candidate.id)}
                  onClick={() => { lockAction("resendAccess"); resendAccessMutation.mutate({ sessionToken, candidateId: candidate.id }); }}
                  data-testid="resend-client-access-link"
                  title="Renvoyer le lien d’accès espace client (e-mail + WhatsApp)"
                >
                  {resendAccessMutation.isPending || actionLocks.resendAccess ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                  Renvoyer l’accès
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="gap-2 border-rose-200 text-rose-800 hover:bg-rose-50"
                  disabled={!sessionToken || archiveDuplicateMutation.isPending || actionLocks.archiveDuplicate || !/^(account|online|agency)_\d+$/.test(candidate.id)}
                  data-testid="candidate360-archive-duplicate"
                  title="Placer ce dossier en corbeille réversible (doublon / erreur)"
                  onClick={() => {
                    const reason = window.prompt(
                      `Motif d’archivage pour ${candidate.folderCode} (min. 8 caractères) :`,
                      "Doublon à vérifier",
                    );
                    if (!reason || reason.trim().length < 8) {
                      toast.error("Motif obligatoire", { description: "Saisissez au moins 8 caractères." });
                      return;
                    }
                    if (!window.confirm(`Confirmer la mise en corbeille de ${candidate.folderCode} ? Action réversible.`)) return;
                    lockAction("archiveDuplicate");
                    archiveDuplicateMutation.mutate({
                      sessionToken,
                      candidateId: candidate.id,
                      reason: reason.trim(),
                      confirmation: "CORBEILLE",
                    });
                  }}
                >
                  {archiveDuplicateMutation.isPending || actionLocks.archiveDuplicate ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  Corbeille (doublon)
                </Button>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3" aria-label="Conseiller référent">
              <UserRoundCheck className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              <span className="text-sm text-slate-700">Conseiller assigné : <strong className="text-slate-900">{(candidate as any)?.assignedToAdmin || "Non assigné"}</strong></span>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                {currentAdminEmail && (candidate as any)?.assignedToAdmin?.toLowerCase() !== currentAdminEmail.toLowerCase() && (
                  <Button type="button" size="sm" variant="outline" disabled={assignAdvisorMutation.isPending || actionLocks.assignAdvisor} onClick={() => { lockAction("assignAdvisor"); assignAdvisorMutation.mutate({ sessionToken, candidateId: candidate.id, assigneeEmail: currentAdminEmail }); }}>M’assigner ce dossier</Button>
                )}
                {(candidate as any)?.assignedToAdmin && (
                  <Button type="button" size="sm" variant="ghost" className="text-slate-500 hover:text-slate-700" disabled={assignAdvisorMutation.isPending || actionLocks.assignAdvisor} onClick={() => { lockAction("assignAdvisor"); assignAdvisorMutation.mutate({ sessionToken, candidateId: candidate.id, assigneeEmail: null }); }}>Retirer</Button>
                )}
                <Input value={reassignEmailInput} onChange={(event) => setReassignEmailInput(event.target.value)} placeholder="Réassigner à un e-mail…" aria-label="Réassigner ce dossier à un autre conseiller" className="h-8 w-48 text-xs" maxLength={320} />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!reassignEmailInput.trim() || assignAdvisorMutation.isPending || actionLocks.assignAdvisor}
                  onClick={() => {
                    const email = reassignEmailInput.trim();
                    lockAction("assignAdvisor");
                    assignAdvisorMutation.mutate({ sessionToken, candidateId: candidate.id, assigneeEmail: email }, { onSuccess: () => setReassignEmailInput("") });
                  }}
                >
                  Assigner
                </Button>
              </div>
            </div>
            <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4" aria-label="Action suivante du dossier">
                <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Action suivante</p><p className="mt-1 text-base font-bold text-slate-950">{nextAction.label}</p></div><Badge className="border-blue-200 bg-white text-blue-800">{candidate360WorkflowLabel(workflowStatus)}</Badge></div>
                <p className="mt-2 text-sm leading-5 text-slate-700">{nextAction.description}</p>
                <Button type="button" size="sm" variant="outline" className="mt-3 border-blue-300 bg-white text-blue-800 hover:bg-blue-100" onClick={() => setActiveTab(nextActionTarget)}>Ouvrir l’espace concerné <ArrowRight className="ml-2 h-4 w-4" /></Button>
                <p className="mt-3 text-xs font-semibold text-blue-800">Les conditions ci-dessous doivent être satisfaites avant toute progression.</p>
              </div>
              <div className={`rounded-xl border p-4 ${dueState === "overdue" ? "border-rose-200 bg-rose-50" : dueState === "soon" ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-slate-50"}`} aria-label="Échéance du dossier">
                <div className="flex items-center justify-between gap-3"><p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Échéance de traitement</p><Badge className={dueState === "overdue" ? "border-rose-200 bg-white text-rose-800" : dueState === "soon" ? "border-amber-200 bg-white text-amber-800" : "border-slate-200 bg-white text-slate-700"}>{dueState === "overdue" ? "En retard" : dueState === "soon" ? "À traiter sous 24 h" : dueState === "scheduled" ? "Planifiée" : "Non définie"}</Badge></div>
                <p className="mt-2 text-sm font-semibold text-slate-900">{formatDate(operationalCase.dueAt)}</p>
                <p className="mt-1 text-xs text-slate-600">Une échéance dépassée nécessite une revue humaine et une note de suivi.</p>
              </div>
            </div>
            <details className="mt-4 rounded-xl border border-slate-200 bg-white" data-testid="coherence-details">
              <summary className="cursor-pointer select-none p-3 text-sm font-semibold text-slate-800">Contrôle avant action : {coherenceChecks.filter((check: any) => check.ok).length}/{coherenceChecks.length} conditions remplies</summary>
            <div className="mx-3 mb-3 rounded-xl border border-slate-200 bg-white p-4" aria-label="Contrôle de cohérence avant action">
              <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Contrôle de cohérence avant action</p><h4 className="mt-1 text-base font-bold text-slate-950">Prérequis de progression</h4></div><Badge className={coherenceChecks.every((check) => check.ok) ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}>{coherenceChecks.filter((check) => check.ok).length}/{coherenceChecks.length} validés</Badge></div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">{coherenceChecks.map((check) => <div key={check.label} className={`rounded-lg border p-3 ${check.ok ? "border-emerald-200 bg-emerald-50/60" : "border-amber-200 bg-amber-50/60"}`}><div className="flex items-center gap-2">{check.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-700" /> : <CircleAlert className="h-4 w-4 text-amber-700" />}<p className="text-sm font-semibold text-slate-900">{check.label}</p></div><p className="mt-1 text-xs leading-4 text-slate-600">{check.detail}</p></div>)}</div>
            </div>
            </details>
            <details className="mt-2 rounded-xl border border-slate-200 bg-white" data-testid="activity-details">
              <summary className="cursor-pointer select-none p-3 text-sm font-semibold text-slate-800">Journal d’activité récent ({(data.activity ?? []).length})</summary>
            <div className="mx-3 mb-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4" aria-label="Activité récente du dossier">
              <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Journal d’activité</p><h4 className="mt-1 text-base font-bold text-slate-950">Dernières actions du dossier</h4></div><Badge className="border-slate-200 bg-white text-slate-700">{(data.activity ?? []).length} événement(s)</Badge></div>
              {(data.activity ?? []).length ? <div className="mt-3 grid gap-2 md:grid-cols-2">{(data.activity ?? []).slice(0, 4).map((item: any, index: number) => <div key={`${item.createdAt}-${index}`} className="rounded-lg border border-slate-200 bg-white p-3"><div className="flex items-start justify-between gap-3"><p className="text-sm font-semibold text-slate-800">{item.description || "Action enregistrée"}</p><span className="shrink-0 text-[11px] text-slate-500">{formatDate(item.createdAt)}</span></div><p className="mt-1 text-xs text-slate-500">Acteur : {item.actor || "administration"}</p></div>)}</div> : <p className="mt-3 text-sm text-slate-500">Aucune activité récente n’est encore enregistrée pour ce dossier.</p>}
            </div>
            </details>

            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
              {quickWorkflowOptions.map((option) => { const Icon = option.icon; const active = workflowStatus === option.value; return <button type="button" key={option.value} onClick={() => setWorkflowStatus(option.value)} className={`min-h-[86px] rounded-xl border p-3 text-left transition-colors ${active ? "border-blue-600 bg-blue-700 text-white shadow-sm" : option.tone}`}><Icon className="h-4 w-4" /><p className="mt-2 text-sm font-semibold">{option.label}</p><p className={`mt-0.5 text-xs ${active ? "text-blue-100" : "opacity-75"}`}>{option.description}</p></button>; })}
            </div>
            <p className="mt-2 text-xs text-slate-500">Les raccourcis préparent l’étape. Cliquez sur « Enregistrer le pilotage » pour appliquer et notifier le candidat.</p>

                            <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(320px,0.9fr)]">

              <div className="space-y-4">
                <div className="grid gap-3 md:grid-cols-3">
                  <div><Label>Étape de traitement</Label><Select value={workflowStatus} onValueChange={setWorkflowStatus}><SelectTrigger className="mt-1 h-11"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>
                  <div><Label>Priorité</Label><Select value={priority} onValueChange={setPriority}><SelectTrigger className="mt-1 h-11"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(PRIORITY_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>
                  <div><Label>Conseiller responsable</Label><Select value={advisorId} onValueChange={setAdvisorId}><SelectTrigger className="mt-1 h-11"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="unassigned">À attribuer</SelectItem>{data.advisors.map((advisor: any) => <SelectItem key={advisor.id} value={String(advisor.id)}>{advisor.fullName} · {advisor.adminType}</SelectItem>)}</SelectContent></Select></div>
                </div>
                  <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
                  <div><div className="flex items-center gap-2"><Label htmlFor="business-deadline">Échéance métier</Label><Tooltip><TooltipTrigger asChild><button type="button" aria-label="À propos de l’échéance métier" className="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700">?</button></TooltipTrigger><TooltipContent side="top">Cette date est enregistrée sur le dossier opérationnel. L’alerte passe à « bientôt » dans les 24 dernières heures et à « dépassée » après l’heure fixée.</TooltipContent></Tooltip></div><Input id="business-deadline" className="mt-1 h-11" type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} aria-describedby="business-deadline-help" /><p id="business-deadline-help" className="mt-1 text-xs text-slate-500">La date est persistée en UTC puis affichée dans votre fuseau local.</p></div>
                  <div className="flex flex-wrap items-end gap-2"><Button type="button" size="sm" variant="outline" onClick={() => setDueShortcut(24)}>24 h</Button><Button type="button" size="sm" variant="outline" onClick={() => setDueShortcut(72)}>3 j</Button><Button type="button" size="sm" variant="outline" onClick={() => setDueShortcut(168)}>7 j</Button><Button type="button" size="sm" onClick={() => { lockAction("deadline"); saveDeadline(); }} disabled={updateDeadlineMutation.isPending || actionLocks.deadline} className="bg-blue-700 hover:bg-blue-800">{updateDeadlineMutation.isPending ? "Enregistrement…" : "Enregistrer l’échéance"}</Button></div>
                </div>
                <div><Label>Étiquettes personnalisées</Label><Input className="mt-1 h-11" value={labels} onChange={(event) => setLabels(event.target.value)} placeholder="Ex. prioritaire, Canada, appel requis" maxLength={255} /><p className="mt-1 text-xs text-slate-500">Séparez les étiquettes par des virgules pour filtrer et retrouver le dossier plus vite.</p></div>
                <div><Label>Commentaire interne et décision</Label><Textarea className="mt-1 min-h-30" value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Précisez l’action effectuée, le blocage rencontré, la décision prise et ce qui est attendu du candidat…" maxLength={2000} /></div>
                <Button onClick={() => { lockAction("workflow"); saveOperationalState(); }} disabled={updateMutation.isPending || actionLocks.workflow} className="h-12 w-full bg-blue-700 text-base hover:bg-blue-800"><Save className="mr-2 h-4 w-4" />{updateMutation.isPending ? "Synchronisation en cours…" : "Enregistrer le pilotage et synchroniser"}</Button>
              </div>

              <aside className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center gap-2"><Zap className="h-4 w-4 text-amber-600" /><h5 className="font-semibold text-slate-900">Bureau d’action immédiate</h5></div>
                <div className="rounded-xl border border-blue-100 bg-white p-3"><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Prochaine action</p><p className="mt-1 font-semibold text-slate-900">{nextAction.label}</p><p className="mt-1 text-sm text-slate-600">{nextAction.description}</p></div>
                <div className="grid grid-cols-2 gap-2"><div className="rounded-lg bg-white p-3"><TimerReset className="h-4 w-4 text-slate-600" /><p className="mt-2 text-xs text-slate-500">Échéance</p><p className="mt-1 text-sm font-semibold text-slate-900">{formatDate(operationalCase.dueAt)}</p></div><div className="rounded-lg bg-white p-3"><UserRoundCheck className="h-4 w-4 text-slate-600" /><p className="mt-2 text-xs text-slate-500">Conseiller</p><p className="mt-1 text-sm font-semibold text-slate-900">{advisorId === "unassigned" ? "À attribuer" : data.advisors.find((advisor: any) => String(advisor.id) === advisorId)?.fullName || "Attribué"}</p></div></div>
                {pendingRequirements.length > 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3"><div className="flex gap-2"><CircleAlert className="mt-0.5 h-4 w-4 text-amber-700" /><div><p className="font-semibold text-amber-950">{pendingRequirements.length} pièce(s) à suivre</p><p className="mt-1 text-xs text-amber-800">Le candidat peut être relancé depuis ce bureau.</p></div></div></div>}
                <div className="border-t border-slate-200 pt-3"><div className="flex items-center justify-between"><h5 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><ClipboardCheck className="h-4 w-4 text-blue-700" />Actions ouvertes</h5><Badge className="border-slate-200 bg-white text-slate-700">{data.metrics.openTasks}</Badge></div><div className="mt-2 space-y-2">{data.tasks.filter((task: any) => task.taskStatus !== "completed" && task.taskStatus !== "cancelled").slice(0, 3).map((task: any) => <div key={task.id} className="rounded-lg border border-slate-200 bg-white p-2.5"><p className="text-sm font-medium text-slate-800">{task.title}</p><div className="mt-2 flex items-center justify-between gap-2"><span className="text-xs text-slate-500">{formatDate(task.dueAt)}</span><Button size="sm" variant="outline" disabled={completeTaskMutation.isPending || lockedTaskId === task.id} onClick={() => { setLockedTaskId(task.id); completeTaskMutation.mutate({ sessionToken, taskId: task.id }); }}>{lockedTaskId === task.id ? "Traitement…" : "Terminer"}</Button></div></div>) || <p className="rounded-lg bg-white p-3 text-sm text-slate-500">Aucune action ouverte.</p>}</div></div>
                <div className="border-t border-slate-200 pt-3"><Label>Créer une action de suivi</Label><Input className="mt-1 bg-white" value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="Ex. Appeler le candidat" maxLength={255} /><Input className="mt-2 bg-white" type="datetime-local" value={taskDueAt} onChange={(event) => setTaskDueAt(event.target.value)} /><Button className="mt-2 w-full" size="sm" variant="outline" disabled={!taskTitle.trim() || createTaskMutation.isPending || actionLocks.addTask} onClick={() => { lockAction("addTask"); createTaskMutation.mutate({ sessionToken, candidateId: candidate.id, title: taskTitle.trim(), description: undefined, assignedAdminId: advisorId === "unassigned" ? null : Number(advisorId), dueAt: taskDueAt ? new Date(taskDueAt) : null }); }}><Plus className="mr-1 h-4 w-4" />Ajouter l’action</Button></div>
              </aside>
            </div>
          </section>
          </PanelErrorBoundary>
        </TabsContent>

        <TabsContent value="evaluation" className="space-y-3 pt-4">
          <PanelErrorBoundary label="onglet evaluation" resetKey={`${candidate.id}:evaluation`}>
          <CandidateBilanAutoCard sessionToken={sessionToken} email={candidate.email} active={activeTab === "evaluation"} />
          <div id="candidate360-evaluation-panel" className="scroll-mt-24 rounded-xl border border-blue-100 bg-blue-50/50 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h4 className="font-semibold text-slate-900">Bilan d’évaluation</h4><p className="mt-1 text-sm text-slate-600">Score IFP 3M : <strong>{candidate.scoringTotal ?? "À calculer"}{candidate.scoringTotal !== null ? "/100" : ""}</strong>. Les versions et approbations restent traçables.</p></div><div className="flex flex-wrap gap-2">{canPrepareEvaluation && <Button className="bg-blue-700 hover:bg-blue-800" onClick={() => setEvaluationOpen(true)}><FileText className="mr-2 h-4 w-4" />{data.evaluationVersions.length ? "Ouvrir le bilan" : "Préparer la première évaluation"}</Button>}<Button variant="outline" className="border-emerald-300 text-emerald-800 hover:bg-emerald-50" disabled={evaluationAlreadyValidated || offlineEvaluationMutation.isPending || actionLocks.offlineEvaluation} onClick={() => setOfflineEvaluationOpen(true)}><UserCheck className="mr-2 h-4 w-4" />{evaluationAlreadyValidated ? "Évaluation déjà validée" : "Valider l’évaluation hors ligne"}</Button></div></div></div>
          <div id="candidate360-protocol-panel" className="scroll-mt-24 rounded-xl border border-amber-200 bg-amber-50/50 p-4" data-testid="candidate360-protocol-panel"><div className="flex flex-wrap items-center justify-between gap-3"><div><h4 className="font-semibold text-slate-950">Protocole d’accord</h4><p className="mt-1 text-sm text-slate-700">Relancez la signature client, renvoyez l’accès, ou préparez un envoi manuel. Le serveur exige un paiement confirmé — aucun rewrite de statut dossier.</p></div><Badge variant="outline" className="border-amber-300 text-amber-800">{protocolSigned ? "Signé" : paymentConfirmed ? "À signer" : "Après paiement"}</Badge></div>{paymentConfirmed && !protocolSigned && /^(online|agency)_\d+$/.test(candidate.id) ? (<div id="candidate360-protocol-relance" className="mt-3 scroll-mt-24 flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 bg-white/80 p-3" data-testid="candidate360-protocol-relance"><p className="mr-auto text-sm text-slate-700"><strong className="text-indigo-900">Action prioritaire :</strong> relancer la signature ou renvoyer le lien d’accès.</p><Button type="button" size="sm" variant="outline" className="gap-1.5 border-indigo-200 text-indigo-900 hover:bg-indigo-50" disabled={!sessionToken || protocolRemindMutation.isPending || actionLocks.protocolRemind} onClick={() => { lockAction("protocolRemind"); protocolRemindMutation.mutate({ sessionToken, candidateId: candidate.id }); }} data-testid="candidate360-protocol-remind">{protocolRemindMutation.isPending || actionLocks.protocolRemind ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}Relancer signature</Button><Button type="button" size="sm" variant="outline" className="gap-1.5 border-slate-300 text-slate-800" disabled={!sessionToken || resendAccessMutation.isPending || actionLocks.resendAccess} onClick={() => { lockAction("resendAccess"); resendAccessMutation.mutate({ sessionToken, candidateId: candidate.id }); }} data-testid="candidate360-protocol-access">{resendAccessMutation.isPending || actionLocks.resendAccess ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}Accès</Button></div>) : <div id="candidate360-protocol-relance" className="sr-only" aria-hidden="true" data-testid="candidate360-protocol-relance" />}<div className="mt-3 grid gap-3"><div><Label htmlFor="agreement-subject">Objet de l’e-mail</Label><Input id="agreement-subject" value={agreementSubject} onChange={(event) => setAgreementSubject(event.target.value)} placeholder={`Protocole d’accord — ${candidate.folderCode}`} maxLength={255} /></div><div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3"><p className="text-xs leading-5 text-blue-900">Après confirmation et sélection d’une procédure, utilisez le modèle distinct du second protocole, puis complétez-le et faites-le relire avant diffusion.</p><Button type="button" variant="outline" className="border-blue-300 text-blue-800 hover:bg-blue-100" onClick={() => { setAgreementSubject(`Second protocole — ${candidate.destinationCountry} — ${candidate.projectType}`); setAgreementContent(buildSecondAgreementProtocolText(candidate.destinationCountry, candidate.projectType, candidate.projectType)); }}>Charger le modèle du second protocole</Button></div><div><Label htmlFor="agreement-content">Texte du protocole</Label><Textarea id="agreement-content" value={agreementContent} onChange={(event) => setAgreementContent(event.target.value)} rows={10} maxLength={12000} /></div><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-slate-500">{agreementContent.length}/12000 caractères · Signature client verrouillée avant paiement.</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" className="gap-1.5 border-indigo-300 text-indigo-800 hover:bg-indigo-50" onClick={() => setAgreementPreviewOpen(true)} data-testid="candidate360-preview-agreement"><Eye className="h-4 w-4" />Aperçu dynamique</Button><Button type="button" className="bg-amber-700 text-white hover:bg-amber-800" disabled={agreementContent.trim().length < 50 || agreementProtocolMutation.isPending || actionLocks.agreementProtocol} onClick={() => { lockAction("agreementProtocol"); agreementProtocolMutation.mutate({ sessionToken, candidateId: candidate.id, subject: agreementSubject.trim() || undefined, content: agreementContent.trim() }); }}>{agreementProtocolMutation.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Envoi…</> : <><Send className="mr-2 h-4 w-4" />Envoyer par e-mail et déposer</>}</Button></div></div></div></div>
          {workProcedure && (data as any)?.placementSummary && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4" data-testid="candidate360-placement-summary">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h4 className="font-semibold text-slate-950">Corridor international</h4>
                  <p className="mt-1 text-sm text-slate-600">Statut placement synchronisé avec le pipeline partenaires — aussi visible dans l’espace candidat.</p>
                </div>
                <Badge className="border-indigo-200 bg-white text-indigo-800">
                  {(data as any).placementSummary.postSelectionStage
                    || (data as any).placementSummary.submissionStatus
                    || ((data as any).placementSummary.consentStatus === "granted" ? "Consentement actif" : "Sans consentement")}
                </Badge>
              </div>
              <div className="mt-3 grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
                <p><span className="font-semibold">Profil :</span> {(data as any).placementSummary.profileCode || "—"}</p>
                <p><span className="font-semibold">Organisation :</span> {(data as any).placementSummary.organizationName || "Non encore soumis"}</p>
                <p><span className="font-semibold">Destination :</span> {(data as any).placementSummary.targetDestination || "—"}</p>
                <p><span className="font-semibold">Procédure :</span> {(data as any).placementSummary.targetProcedure || "—"}</p>
              </div>
            </div>
          )}
          {/* Sélection d'employeur et Protocole N°02 : procédure TRAVAIL uniquement (ou dossier qui en contient déjà un). */}
          {(workProcedure || (data as any)?.employerSelection || (data as any)?.secondProtocol?.ready) && (
          <AdminEmployerSelectionPanel
            sessionToken={sessionToken}
            candidateId={candidate.id}
            existing={(data as any)?.employerSelection || (data as any)?.secondProtocol}
            onSaved={() => void refresh()}
          />
          )}
          {candidate.id.startsWith("online_") && (workProcedure || (data as any)?.secondProtocol?.ready) && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4" data-testid="candidate360-protocol-two">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-semibold text-slate-950">Protocole N°02 — valider la sélection</h4>
                  <p className="mt-1 text-sm text-slate-700">Après sélection employeur / partenaire : débloque la signature client du second protocole (barème pays si publié, sinon texte générique sans montant inventé).</p>
                </div>
                <Badge className={(data as any).secondProtocol?.signed ? "border-emerald-300 bg-white text-emerald-800" : (data as any).secondProtocol?.ready ? "border-amber-300 bg-white text-amber-800" : "border-slate-300 bg-white text-slate-700"}>
                  {(data as any).secondProtocol?.signed ? "Signé" : (data as any).secondProtocol?.ready ? "Proposé au client" : "À activer"}
                </Badge>
              </div>
              {(data as any).secondProtocol?.ready ? (
                <p className="mt-3 text-sm text-slate-700">
                  Employeur : <strong>{(data as any).secondProtocol.employerName}</strong> · Poste : <strong>{(data as any).secondProtocol.positionTitle}</strong>
                  {(data as any).secondProtocol.signed ? " · Signature client enregistrée." : " · En attente de signature dans mon-espace."}
                </p>
              ) : (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="protocol-two-employer">Employeur / partenaire d’accueil</Label>
                    <Input id="protocol-two-employer" className="mt-1 bg-white" value={protocolTwoEmployer} onChange={(event) => setProtocolTwoEmployer(event.target.value)} maxLength={255} placeholder="Ex. Entreprise partenaire Luxembourg" />
                  </div>
                  <div>
                    <Label htmlFor="protocol-two-position">Poste / projet retenu</Label>
                    <Input id="protocol-two-position" className="mt-1 bg-white" value={protocolTwoPosition} onChange={(event) => setProtocolTwoPosition(event.target.value)} maxLength={255} placeholder="Ex. Aide-soignant" />
                  </div>
                  <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-500">Prérequis : paiement confirmé + Protocole N°01 signé. Les procédures siblings restent séparées (double opportunité).</p>
                    <Button
                      type="button"
                      className="bg-emerald-700 text-white hover:bg-emerald-800"
                      disabled={protocolTwoEmployer.trim().length < 2 || protocolTwoPosition.trim().length < 2 || activateSecondProtocolMutation.isPending || actionLocks.protocolTwo}
                      onClick={() => {
                        lockAction("protocolTwo");
                        activateSecondProtocolMutation.mutate({
                          sessionToken,
                          candidateId: candidate.id,
                          employerName: protocolTwoEmployer.trim(),
                          positionTitle: protocolTwoPosition.trim(),
                        });
                      }}
                    >
                      {activateSecondProtocolMutation.isPending ? "Activation…" : "Valider la sélection et ouvrir le N°02"}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
          {data.evaluationVersions.length ? <div className="space-y-2">{data.evaluationVersions.map((version: any) => <div key={version.id} className="flex items-center justify-between rounded-lg border p-3"><div><p className="text-sm font-medium">Version {version.versionNumber}</p><p className="text-xs text-slate-500">Créée le {formatDate(version.createdAt)}</p></div><StateBadge status={version.approvalStatus} /></div>)}</div> : <p className="rounded-lg border border-dashed p-4 text-sm text-slate-500">Aucun bilan versionné. Préparez l’évaluation lorsque les informations sont complètes.</p>}
          </PanelErrorBoundary>
        </TabsContent>

        <TabsContent value="documents" className="space-y-3 pt-4">
          <PanelErrorBoundary label="onglet documents" resetKey={`${candidate.id}:documents`}>
          <section id="candidate360-documents-panel" className="scroll-mt-24 rounded-xl border border-violet-200 bg-violet-50/60 p-4" data-testid="candidate360-documents-hub">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <h4 className="font-semibold text-violet-950">Poste documents — tout au même endroit</h4>
                <p className="mt-1 text-sm text-violet-900">Télécharger, ouvrir, valider, demander une correction ou déposer une pièce : le CRM ci-dessous regroupe les dépôts candidat et administrateur pour ce dossier actif.</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="candidate360-sync-candidate-files"
                className="shrink-0 border-violet-300 bg-white text-violet-900 hover:bg-violet-100"
                disabled={candidate.internalId <= 0 || syncCandidateFilesMutation.isPending || actionLocks.syncCandidateFiles}
                onClick={() => {
                  lockAction("syncCandidateFiles");
                  syncCandidateFilesMutation.mutate({ sessionToken, candidateId: candidate.internalId });
                }}
              >
                <RefreshCw className={`mr-1 h-4 w-4 ${syncCandidateFilesMutation.isPending ? "animate-spin" : ""}`} aria-hidden="true" />
                {syncCandidateFilesMutation.isPending ? "Synchronisation…" : "Synchroniser les fichiers candidat"}
              </Button>
            </div>
            <p className="mt-2 text-xs text-violet-800" aria-live="polite">Action ciblée et idempotente : les pièces déjà présentes restent inchangées et aucun dossier n’est créé.</p>
          </section>
          {data.communications.documentClarifications?.length > 0 && (
            <section id="candidate360-clarifications-panel" className="scroll-mt-24 rounded-xl border border-violet-200 bg-violet-50 p-4" aria-labelledby="admin-document-clarifications-title" data-testid="candidate360-clarifications-panel">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 id="admin-document-clarifications-title" className="font-semibold text-violet-950">Clarifications documentaires</h4>
                  <p className="mt-1 text-sm text-violet-900">Échéances internes, messages et dépôt associé pour chaque pièce. Les réponses restent validées par un conseiller.</p>
                </div>
                <Badge className="border-violet-200 bg-white text-violet-900">{data.communications.documentClarifications.filter((item: any) => item.status === "pending").length} en attente</Badge>
              </div>
              <div className="mt-3 space-y-3">
                {data.communications.documentClarifications.map((item: any) => {
                  const deadlineTone = item.deadline?.key === "overdue"
                    ? "border-rose-200 bg-rose-50 text-rose-900"
                    : item.deadline?.key === "urgent"
                      ? "border-amber-200 bg-amber-50 text-amber-900"
                      : "border-slate-200 bg-white text-slate-700";
                  const draft = clarificationDeadlineDrafts[item.id] ?? (item.dueAt ? new Date(item.dueAt).toISOString().slice(0, 16) : "");
                  return (
                    <section key={item.id} className="rounded-lg border border-violet-100 bg-white p-3">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-slate-900">{item.documentLabel}</p>
                            <StateBadge status={item.status} />
                            <Badge className={deadlineTone}>{item.deadline?.label || "À planifier"}</Badge>
                          </div>
                          <p className="mt-1 text-xs text-slate-600">{item.requestMessage || "Le candidat demande une précision."}</p>
                        </div>
                        {item.status === "pending" && <Button size="sm" className="bg-violet-700 hover:bg-violet-800" onClick={() => { setSelectedClarification({ id: item.id, documentLabel: item.documentLabel, requestMessage: item.requestMessage || "" }); setQuickMessageText(`Bonjour,\n\nMerci pour votre demande concernant « ${item.documentLabel} ».\n\n`); setQuickMessageOpen(true); }}><MessageSquare className="mr-1 h-4 w-4" />Répondre avec un modèle</Button>}
                      </div>
                      <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                        <div>
                          <Label htmlFor={`clarification-deadline-${item.id}`} className="text-xs">Échéance interne</Label>
                          <Input id={`clarification-deadline-${item.id}`} className="mt-1 h-9 bg-white text-sm" type="datetime-local" value={draft} disabled={item.status !== "pending"} onChange={(event) => setClarificationDeadlineDrafts((current) => ({ ...current, [item.id]: event.target.value }))} />
                        </div>
                        <Button type="button" size="sm" variant="outline" className="self-end" disabled={item.status !== "pending" || clarificationDeadlineMutation.isPending} onClick={() => clarificationDeadlineMutation.mutate({ sessionToken, candidateId: candidate.id, clarificationRequestId: item.id, dueAt: draft ? new Date(draft) : null })}>{clarificationDeadlineMutation.isPending ? "Enregistrement…" : "Enregistrer"}</Button>
                      </div>
                      <ol className="mt-3 space-y-2 border-l-2 border-violet-100 pl-3" aria-label={`Historique de la clarification ${item.documentLabel}`}>
                        {(item.history ?? []).map((entry: any) => <li key={entry.id} className="text-xs text-slate-600"><span className="font-semibold text-violet-900">{entry.actorRole === "candidate" ? "Candidat" : entry.actorRole === "advisor" ? "Conseiller" : "Pilotage interne"}</span>{entry.message ? ` · ${entry.message}` : ""}<span className="ml-2 text-slate-400">{formatDate(entry.createdAt)}</span></li>)}
                      </ol>
                    </section>
                  );
                })}
              </div>
            </section>
          )}
          {data.communications.documentClarifications?.filter((item: any) => item.status === "pending").length > 0 && <div className="rounded-xl border border-violet-200 bg-violet-50 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h4 className="font-semibold text-violet-950">Clarifications en attente</h4><p className="mt-1 text-sm text-violet-900">Répondez depuis ce dossier : le candidat recevra une notification dans son espace.</p></div><Badge className="border-violet-200 bg-white text-violet-900">{data.communications.documentClarifications.filter((item: any) => item.status === "pending").length} en attente</Badge></div><div className="mt-3 space-y-2">{data.communications.documentClarifications.filter((item: any) => item.status === "pending").map((item: any) => <div key={item.id} className="flex flex-col gap-2 rounded-lg border border-violet-100 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold text-slate-900">{item.documentLabel}</p><p className="mt-1 text-xs text-slate-600">{item.requestMessage || "Le candidat demande une précision."}</p></div><Button size="sm" className="bg-violet-700 hover:bg-violet-800" onClick={() => { setSelectedClarification({ id: item.id, documentLabel: item.documentLabel, requestMessage: item.requestMessage || "" }); setQuickMessageText(`Bonjour,\n\nMerci pour votre demande concernant « ${item.documentLabel} ».\n\n`); setQuickMessageOpen(true); }}><MessageSquare className="mr-1 h-4 w-4" />Répondre avec un modèle</Button></div>)}</div></div>}
          <AdminPassportIdentityCard sessionToken={sessionToken} candidateId={summaryCandidateId} />
          <AdminDuplicateFilesNotice sessionToken={sessionToken} candidateId={summaryCandidateId} />
          <DocumentExplorer audience="admin" title="Explorateur de fichiers du dossier" zipName={`dossier-${candidate.folderCode || candidate.id}`} rows={((data.documents ?? []) as any[]).map((document) => ({ ...document, explorerKey: explorerKeyForAdminDocument(document) }))} marks={documentMarks} renderActions={(item) => <DocumentMarkControl fileKey={item.key} fileName={item.name} mark={documentMarks[item.key]} />} folderOverrides={documentFoldersQuery.data?.folders} onMove={(key, folder) => moveDocumentFolderMutation.mutate({ sessionToken, scope: foldersScope, fileKey: key, folder })} />
          <CandidateDocumentsCrm
            sessionToken={sessionToken}
            candidateId={candidate.id}
            requirements={(data.requirements ?? []) as any[]}
            documents={(data.documents ?? []) as any[]}
            onChanged={() => { void refresh(); }}
            onRemind={() => { lockAction("documentReminder"); documentReminderMutation.mutate({ sessionToken, candidateId: candidate.id }); }}
            reminding={documentReminderMutation.isPending || actionLocks.documentReminder}
            bilanContext={{ candidateName: candidate.fullName, reference: candidate.folderCode || candidate.id, destination: candidate.destinationCountry, exportCandidateId: summaryCandidateId > 0 ? summaryCandidateId : undefined }}
          />
          <AdminCandidateProgramDocuments sessionToken={sessionToken} candidateRef={candidate.id} candidateId={summaryCandidateId} />
          <DocumentTranslationsPanel sessionToken={sessionToken} candidateId={candidate.id} requirements={(data.requirements ?? []) as any[]} />
          <details className="rounded-xl border bg-white" data-testid="dossier-tools">
            <summary className="cursor-pointer select-none p-4 text-sm font-semibold text-slate-800">Outils avancés : checklist pays, CV, extraction</summary>
            <div className="space-y-4 border-t p-4">
          <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-4"><div className="flex flex-col gap-3"><div><div className="flex flex-wrap items-center gap-2"><h4 className="font-semibold text-slate-900">Créer une checklist pays et procédure</h4>{data.evaluationContext && <Badge className="border-blue-200 bg-white text-blue-800">Préremplie depuis l’évaluation</Badge>}</div><p className="mt-1 text-sm text-slate-600">Les pièces déjà présentes sont conservées. La destination et la procédure sont reprises automatiquement depuis l’évaluation, puis restent modifiables pour le contrôle humain.</p></div>{typeof (data.evaluationContext?.details as Record<string, unknown> | undefined)?.programLabel === "string" && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950" data-testid="checklist-program-hint"><strong>Parcours choisi par le candidat :</strong> {String((data.evaluationContext?.details as Record<string, unknown>).programLabel)}{typeof (data.evaluationContext?.details as Record<string, unknown>).domainLabel === "string" ? ` · ${String((data.evaluationContext?.details as Record<string, unknown>).domainLabel)}` : ""}. Les pièces propres à ce parcours sont ajoutées à la checklist.</div>}{data.evaluationContext && <div className="rounded-lg border border-blue-100 bg-white px-3 py-2 text-xs text-slate-600"><strong className="text-blue-800">Contexte récupéré :</strong> {data.evaluationContext.destinationCountry || "Destination à préciser"} · {data.evaluationContext.procedureLabel || data.evaluationContext.projectType || "Procédure à qualifier"}</div>}<div className="grid gap-2 sm:grid-cols-2"><CountrySelect id="candidate360-checklist-country" ariaLabel="Pays de la checklist" placeholder="Pays de destination" value={checklistCountry === "Autre destination" ? "" : checklistCountry} onChange={setChecklistCountry} /><Select value={checklistProcedure} onValueChange={setChecklistProcedure}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="permanent_residence">Résidence permanente</SelectItem><SelectItem value="work_permit">Visa / permis de travail</SelectItem><SelectItem value="study_permit">Études</SelectItem><SelectItem value="visitor_visa">Visite / tourisme</SelectItem><SelectItem value="family_reunification">Regroupement familial</SelectItem><SelectItem value="evisa">e‑Visa / autorisation électronique</SelectItem></SelectContent></Select></div><Textarea value={customChecklistDocuments} onChange={(event) => setCustomChecklistDocuments(event.target.value)} placeholder="Pièces supplémentaires propres à ce dossier, une par ligne (facultatif)" maxLength={2000} /><Button className="w-full sm:w-auto sm:self-end" disabled={countryChecklistMutation.isPending} onClick={() => countryChecklistMutation.mutate({ sessionToken, candidateId: candidate.id, destination: checklistCountry, procedureType: checklistProcedure as any, programId: typeof (data.evaluationContext?.details as Record<string, unknown> | undefined)?.programId === "string" ? String((data.evaluationContext?.details as Record<string, unknown>).programId) : undefined, domainId: typeof (data.evaluationContext?.details as Record<string, unknown> | undefined)?.domainId === "string" ? String((data.evaluationContext?.details as Record<string, unknown>).domainId) : undefined, customDocuments: customChecklistDocuments.split("\n").map((item) => item.trim()).filter(Boolean) })}><Plus className="mr-1 h-4 w-4" />{countryChecklistMutation.isPending ? "Création…" : "Créer la checklist"}</Button></div></div>
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4" data-testid="candidate360-evaluation-cv"><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><h4 className="flex items-center gap-2 font-semibold text-indigo-950"><FileText className="h-4 w-4 text-indigo-700" />CV utilisé pour l’évaluation</h4><p className="mt-1 text-sm text-indigo-900">Le conseiller peut vérifier le contenu du CV dans la fiche avant de préparer le bilan.</p></div>{candidateCv?.documentUrl ? <div className="flex flex-wrap gap-2"><Button type="button" size="sm" className="bg-indigo-700 hover:bg-indigo-800" onClick={() => setPreviewDocument({ documentTitle: candidateCv.fileName || "CV du candidat", documentUrl: candidateCv.documentUrl, fileType: candidateCv.mimeType })} data-testid="candidate360-cv-preview"><FileText className="mr-2 h-4 w-4" />Aperçu lisible</Button><a href={candidateCv.documentUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center rounded-md border border-indigo-200 bg-white px-3 text-sm font-semibold text-indigo-800 hover:bg-indigo-50" data-testid="candidate360-cv-open">Ouvrir</a><a href={downloadHrefFor(candidateCv.documentUrl, candidateCv.fileName)} download className="inline-flex h-9 items-center rounded-md border border-indigo-200 bg-white px-3 text-sm font-semibold text-indigo-800 hover:bg-indigo-50">Télécharger</a><Button type="button" size="sm" variant="outline" onClick={extractCandidateCv} disabled={cvExtractionMutation.isPending} className="border-indigo-300 text-indigo-800 hover:bg-indigo-100" data-testid="candidate360-cv-extract"><Sparkles className="mr-2 h-4 w-4" />{cvExtractionMutation.isPending ? "Lecture du CV…" : "Extraire les informations"}</Button></div> : <Badge className="border-amber-200 bg-amber-50 text-amber-900">CV non disponible</Badge>}</div>{candidateCv?.documentUrl ? <div className="mt-4 grid gap-3 sm:grid-cols-3"><div className="rounded-lg border border-indigo-100 bg-white p-3"><p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Fichier</p><p className="mt-1 truncate text-sm font-semibold text-slate-900">{candidateCv.fileName}</p></div><div className="rounded-lg border border-indigo-100 bg-white p-3"><p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Origine</p><p className="mt-1 text-sm font-semibold text-slate-900">{candidateCv.source === "evaluation" ? "Soumis à l’évaluation" : candidateCv.source === "online" ? "Envoyé par le candidat" : "Déposé en agence"}</p></div><div className="rounded-lg border border-indigo-100 bg-white p-3"><p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">État</p><p className="mt-1 text-sm font-semibold text-slate-900">{candidateCv.reviewStatus === "approved" ? "Vérifié" : "À vérifier"}</p></div></div> : <p className="mt-3 text-sm text-amber-900">Le dossier ne contient pas encore de CV exploitable. Demandez au candidat de le déposer avant l’évaluation.</p>}</div>
          {cvAiFields && <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4" aria-live="polite"><div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="flex items-center gap-2 font-semibold text-emerald-950"><Sparkles className="h-4 w-4 text-emerald-700" />Préremplissage IA proposé</h4><p className="mt-1 text-sm text-emerald-900">Ces informations sont des suggestions extraites du CV. Le conseiller doit les vérifier avant toute décision ou enregistrement.</p></div><Badge className="bg-white text-emerald-800">Validation humaine requise</Badge></div><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(cvAiFields).filter(([, value]) => value).map(([key, value]) => <div key={key} className="rounded-lg border border-emerald-100 bg-white p-3"><p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{CV_FIELD_LABELS[key] ?? key}</p><p className="mt-1 text-sm font-semibold text-slate-900">{value}</p></div>)}</div></div>}
          <div className="rounded-xl border p-4"><h4 className="font-semibold text-slate-900">Documents centralisés</h4><div className="mt-3 space-y-2">{data.documents.length ? data.documents.map((document: any) => {
            const documentUrl = document.documentUrl || document.fileUrl || null;
            const documentType = document.documentType || document.fileType || "autre";
            const isPending = String(document.reviewStatus ?? "").toLowerCase() === "pending" || String(document.reviewStatus ?? "").toLowerCase() === "received";
            const canValidate = Boolean(document.documentSource && document.rawId);
            const isValidatingThis = validatingDocumentId === document.id && updateDocumentStatusMutation.isPending;
            return <div key={document.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3">
              <div className="min-w-0"><p className="text-sm font-medium">{documentType} · {document.fileName}</p><p className="text-xs text-slate-500">Déposé le {formatDate(document.uploadedAt)} · {document.uploadedByRole}</p></div>
              <div className="flex flex-wrap items-center gap-2">
                <StateBadge status={document.reviewStatus} />
                {documentUrl && <a href={downloadHrefFor(documentUrl, document.fileName)} download className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">Télécharger</a>}
                {isPending && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 bg-emerald-700 px-2.5 text-xs hover:bg-emerald-800"
                        disabled={!canValidate || updateDocumentStatusMutation.isPending}
                        title={canValidate ? "Valider ce document et notifier le candidat" : "Ce document ne peut pas encore être validé depuis cette liste."}
                        aria-label={canValidate ? `Valider ${document.fileName} et notifier le candidat` : `${document.fileName} ne peut pas encore être validé depuis cette liste`}
                        onClick={() => { setValidatingDocumentId(document.id); updateDocumentStatusMutation.mutate({ sessionToken, documentId: document.rawId, source: document.documentSource, status: "approved" }); }}
                      >
                        {isValidatingThis ? "Validation…" : "Valider"}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{canValidate ? "Marque le document comme validé, informe le candidat par e-mail et met à jour son espace. Cette action ne peut pas être annulée depuis cette liste." : "Ce document ne peut pas encore être validé depuis cette liste."}</TooltipContent>
                  </Tooltip>
                )}
              </div>
            </div>;
          }) : <p className="text-sm text-slate-500">Aucun document opérationnel n’est encore centralisé dans ce dossier.</p>}</div></div>
            </div>
          </details>
          </PanelErrorBoundary>
        </TabsContent>

        <Dialog open={agreementPreviewOpen} onOpenChange={setAgreementPreviewOpen}>
          <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-blue-950"><Eye className="h-5 w-5 text-indigo-700" />Aperçu du protocole généré</DialogTitle>
              <DialogDescription>Contrôlez le contenu personnalisé avant tout envoi. La validation humaine reste obligatoire.</DialogDescription>
            </DialogHeader>
            <div className="overflow-hidden rounded-xl border border-slate-300 bg-slate-100 p-3" data-testid="candidate360-agreement-preview">
              <article className="mx-auto max-w-2xl bg-white p-6 shadow-sm">
                <header className="rounded-t-lg bg-[#0f2460] px-5 py-4 text-white"><p className="text-lg font-black tracking-wide">3M TRAVEL AGENCY</p><p className="text-xs text-blue-100">{agreementSubject || "Protocole d’accord"}</p></header>
                <div className="border-b border-amber-500 px-5 py-4 text-xs text-slate-600"><p>Dossier : <strong>{candidate.folderCode}</strong></p><p>Candidat : <strong>{candidate.fullName}</strong></p><p>Destination : <strong>{candidate.destinationCountry || "À préciser"}</strong> · Parcours : <strong>{candidate.projectType || "À qualifier"}</strong></p></div>
                <div className="whitespace-pre-line px-5 py-5 text-sm leading-6 text-slate-700">{agreementContent}</div>
                <footer className="border-t-2 border-amber-500 px-5 pt-3 text-[11px] text-slate-500">Document préparé pour contrôle humain · 3M TRAVEL AGENCY · Yaoundé, Cameroun</footer>
              </article>
            </div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setAgreementPreviewOpen(false)}>Fermer l’aperçu</Button></DialogFooter>
          </DialogContent>
        </Dialog>
        <DocumentPreviewModal isOpen={Boolean(previewDocument)} onClose={() => setPreviewDocument(null)} documentTitle={previewDocument?.documentTitle ?? "CV du candidat"} documentUrl={previewDocument?.documentUrl ?? ""} fileType={previewDocument?.fileType} />

        <Dialog open={Boolean(forceStepDialog)} onOpenChange={(open) => { if (!open) setForceStepDialog(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {forceStepDialog?.confirmOnBehalf
                  ? "Valider le bilan à la place du candidat"
                  : forceStepDialog?.checked
                    ? "Déverrouiller manuellement"
                    : "Annuler cette validation"}
                {" — étape "}{forceStepDialog ? forceStepDialog.stepIndex + 1 : ""}
              </DialogTitle>
              <DialogDescription>
                {forceStepDialog?.confirmOnBehalf
                  ? `Enregistre la confirmation du bilan pour « ${forceStepDialog?.label} » à la place du client (téléphone, WhatsApp, agence). Le parcours (paiement, pièces) est débloqué et synchronisé.`
                  : forceStepDialog?.checked
                    ? `« ${forceStepDialog?.label} » sera marquée comme faite hors de l’ordre normal. Cette action est journalisée et synchronisée avec l’espace candidat.`
                    : `« ${forceStepDialog?.label} » redeviendra une étape à faire. Cette action est journalisée et synchronisée avec l’espace candidat.`}
              </DialogDescription>
            </DialogHeader>
            <div>
              <Label htmlFor="force-step-reason">Motif (obligatoire, au moins 8 caractères)</Label>
              <Textarea id="force-step-reason" value={forceStepReason} onChange={(event) => setForceStepReason(event.target.value)} className="mt-2" placeholder="Ex. Confirmé par téléphone le … / échange WhatsApp / passage en agence…" maxLength={2000} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setForceStepDialog(null)} disabled={journeyStepMutation.isPending}>Annuler</Button>
              <Button
                type="button"
                className={forceStepDialog?.confirmOnBehalf ? "bg-emerald-700 hover:bg-emerald-800" : forceStepDialog?.checked ? "bg-amber-700 hover:bg-amber-800" : "bg-rose-700 hover:bg-rose-800"}
                disabled={journeyStepMutation.isPending || forceStepReason.trim().length < 8}
                data-testid="force-step-confirm"
                onClick={() => {
                  if (!forceStepDialog) return;
                  lockAction("journeyStep");
                  journeyStepMutation.mutate(
                    {
                      sessionToken,
                      candidateId: candidate.id,
                      stepId: `checklist-${forceStepDialog.stepIndex}`,
                      checked: forceStepDialog.checked,
                      forceUnlock: !forceStepDialog.confirmOnBehalf,
                      confirmOnBehalf: Boolean(forceStepDialog.confirmOnBehalf),
                      comment: forceStepReason.trim(),
                    },
                    { onSuccess: () => setForceStepDialog(null) },
                  );
                }}
              >
                {journeyStepMutation.isPending
                  ? "Traitement…"
                  : forceStepDialog?.confirmOnBehalf
                    ? "Confirmer à la place du candidat"
                    : forceStepDialog?.checked
                      ? "Confirmer le déverrouillage"
                      : "Confirmer l’annulation"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={bilanConfirmDialogOpen} onOpenChange={setBilanConfirmDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Valider le bilan à la place du candidat</DialogTitle>
              <DialogDescription>
                Enregistre la confirmation de réception du bilan (hors ligne). Le client est notifié dans son espace et les étapes suivantes sont débloquées.
              </DialogDescription>
            </DialogHeader>
            <div>
              <Label htmlFor="bilan-confirm-reason">Motif (obligatoire, au moins 8 caractères)</Label>
              <Textarea
                id="bilan-confirm-reason"
                value={bilanConfirmReason}
                onChange={(event) => setBilanConfirmReason(event.target.value)}
                className="mt-2"
                placeholder="Ex. Confirmé par téléphone le … / WhatsApp / passage en agence…"
                maxLength={1000}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setBilanConfirmDialogOpen(false)} disabled={confirmBilanOnBehalfMutation.isPending}>Annuler</Button>
              <Button
                type="button"
                className="bg-emerald-700 hover:bg-emerald-800"
                disabled={confirmBilanOnBehalfMutation.isPending || bilanConfirmReason.trim().length < 8}
                data-testid="bilan-confirm-on-behalf-submit"
                onClick={() => {
                  lockAction("journeyStep");
                  confirmBilanOnBehalfMutation.mutate({
                    sessionToken,
                    candidateId: candidate.id,
                    comment: bilanConfirmReason.trim(),
                    notifyClient: true,
                  });
                }}
              >
                {confirmBilanOnBehalfMutation.isPending ? "Enregistrement…" : "Confirmer à la place du candidat"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={cancelPaymentDialogOpen} onOpenChange={setCancelPaymentDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Annuler le paiement effectué</DialogTitle>
              <DialogDescription>Le dossier sera remis en attente de règlement. Cette action est journalisée et ne modifie aucun dossier frère.</DialogDescription>
            </DialogHeader>
            <TwoFactorInlineNotice action="annuler un paiement" />
            <div>
              <Label htmlFor="cancel-payment-reason">Motif obligatoire (au moins 8 caractères)</Label>
              <Textarea id="cancel-payment-reason" className="mt-2" value={cancelPaymentReason} onChange={(event) => setCancelPaymentReason(event.target.value)} maxLength={2000} placeholder="Ex. Preuve invalide ou paiement à recontrôler…" />
            </div>
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3" data-testid="cancel-refund-block">
              <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" data-testid="cancel-refunded" checked={cancelRefunded} onChange={(event) => setCancelRefunded(event.target.checked)} />De l’argent a été restitué au client</label>
              <p className="text-xs text-slate-600">{cancelRefunded ? "Le reçu annulé reste compté le jour où l’argent est entré, et le remboursement apparaît en négatif au journal de caisse le jour où il est sorti." : "Sans remboursement, le paiement est considéré comme n’ayant jamais été encaissé (par exemple une validation faite par erreur) : il sort des totaux de caisse mais reste visible, annulé, avec son motif."}</p>
              {cancelRefunded && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <div><Label htmlFor="cancel-refund-amount">Montant remboursé</Label><Input id="cancel-refund-amount" data-testid="cancel-refund-amount" inputMode="numeric" value={cancelRefundAmount} onChange={(event) => setCancelRefundAmount(event.target.value.replace(/[^\d]/g, ""))} placeholder={String(paymentSnapshot?.amount ?? "")} /></div>
                  <div><Label htmlFor="cancel-refund-method">Mode de restitution</Label><Input id="cancel-refund-method" data-testid="cancel-refund-method" maxLength={120} value={cancelRefundMethod} onChange={(event) => setCancelRefundMethod(event.target.value)} placeholder="Espèces, Mobile Money…" /></div>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCancelPaymentDialogOpen(false)}>Conserver le paiement</Button>
              <Button type="button" className="bg-rose-700 text-white hover:bg-rose-800" disabled={cancelPaymentReason.trim().length < 8 || cancelValidatedPaymentMutation.isPending || (cancelRefunded && (!Number(cancelRefundAmount) || !cancelRefundMethod.trim()))} onClick={() => cancelValidatedPaymentMutation.mutate({ sessionToken, candidateId: candidate.id, reason: cancelPaymentReason.trim(), refund: cancelRefunded ? { amount: Number(cancelRefundAmount), method: cancelRefundMethod.trim() } : null })}>
                {cancelValidatedPaymentMutation.isPending ? "Annulation…" : "Confirmer l’annulation"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog open={correctPaymentOpen} onOpenChange={setCorrectPaymentOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Corriger le reçu (montant / référence)</DialogTitle>
              <DialogDescription>Met à jour le montant confirmé et la référence de paiement sans annuler la validation. Le reçu A5 et le PDF utiliseront ces valeurs.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label htmlFor="correct-payment-amount">Montant confirmé (XAF)</Label>
                <Input id="correct-payment-amount" type="number" inputMode="numeric" className="mt-1" value={correctPaymentAmount} onChange={(event) => setCorrectPaymentAmount(event.target.value)} />
              </div>
              <div>
                <Label htmlFor="correct-payment-reference">Référence de paiement</Label>
                <Input id="correct-payment-reference" className="mt-1" value={correctPaymentReference} onChange={(event) => setCorrectPaymentReference(event.target.value)} maxLength={255} placeholder="Ex. OM-998877" />
              </div>
              <div>
                <Label htmlFor="correct-payment-reason">Motif (obligatoire)</Label>
                <Textarea id="correct-payment-reason" className="mt-1" value={correctPaymentReason} onChange={(event) => setCorrectPaymentReason(event.target.value)} maxLength={500} placeholder="Ex. Erreur de saisie à la caisse…" />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCorrectPaymentOpen(false)}>Annuler</Button>
              <Button
                type="button"
                className="bg-indigo-700 text-white hover:bg-indigo-800"
                data-testid="candidate360-receipt-correct-save"
                disabled={correctPaymentReason.trim().length < 5 || correctPaymentDetailsMutation.isPending || !candidate.id.startsWith("online_")}
                onClick={() => {
                  const applicationId = Number(candidate.id.replace(/^online_/, ""));
                  if (!Number.isInteger(applicationId) || applicationId <= 0) return;
                  correctPaymentDetailsMutation.mutate({
                    id: applicationId,
                    confirmedAmount: correctPaymentAmount.trim() ? Number(correctPaymentAmount) : undefined,
                    paymentReference: correctPaymentReference.trim() || undefined,
                    reason: correctPaymentReason.trim(),
                  });
                }}
              >
                {correctPaymentDetailsMutation.isPending ? "Enregistrement…" : "Enregistrer la correction"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <TabsContent value="payments" className="space-y-3 pt-4">
          <PanelErrorBoundary label="onglet payments" resetKey={`${candidate.id}:payments`}>
          <div id="candidate360-payments-panel" className="scroll-mt-24 space-y-3">
          {paymentConfirmed ? (
            <div
              id="candidate360-receipt-actions"
              className="scroll-mt-24 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3"
              data-testid="candidate360-receipt-actions"
            >
              <p className="mr-auto text-sm text-slate-700">
                <strong className="text-amber-950">Reçu :</strong>{" "}
                {receiptApproved
                  ? "validé — imprimer l’A5 ou renvoyer le PDF."
                  : "à valider et signer avant envoi au client."}
              </p>
              {!receiptApproved ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5 border-amber-300 text-amber-950 hover:bg-amber-100"
                  disabled={!sessionToken || approvePaymentReceiptMutation.isPending || actionLocks.approveReceipt}
                  onClick={() => { lockAction("approveReceipt"); approvePaymentReceiptMutation.mutate({ sessionToken, candidateId: candidate.id }); }}
                  data-testid="candidate360-receipt-approve"
                >
                  {approvePaymentReceiptMutation.isPending || actionLocks.approveReceipt ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  Valider et signer
                </Button>
              ) : null}
              {candidate.id.startsWith("online_") ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5 border-indigo-300 text-indigo-900 hover:bg-indigo-50"
                  disabled={!sessionToken || correctPaymentDetailsMutation.isPending}
                  onClick={() => {
                    setCorrectPaymentAmount(String(paymentSnapshot?.amount ?? ""));
                    setCorrectPaymentReference(String(paymentSnapshot?.reference ?? ""));
                    setCorrectPaymentReason("");
                    setCorrectPaymentOpen(true);
                  }}
                  data-testid="candidate360-receipt-correct"
                  title="Corriger le montant confirmé ou la référence du reçu"
                >
                  Corriger reçu
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5 border-slate-300 text-slate-800"
                disabled={!sessionToken}
                onClick={() => void printReceiptA5()}
                data-testid="candidate360-receipt-a5"
                title="Imprimer le reçu A5 (caisse)"
              >
                <Printer className="h-4 w-4" />
                A5
              </Button>
              {receiptApproved ? (
                <Button
                  type="button"
                  size="sm"
                  className="gap-1.5 bg-blue-700 text-white hover:bg-blue-800"
                  disabled={!sessionToken || paymentReceiptMutation.isPending || actionLocks.paymentReceipt}
                  onClick={() => { lockAction("paymentReceipt"); paymentReceiptMutation.mutate({ sessionToken, candidateId: candidate.id, deliveryMode: "resend" }); }}
                  data-testid="candidate360-receipt-pdf"
                >
                  {paymentReceiptMutation.isPending || actionLocks.paymentReceipt ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                  PDF
                </Button>
              ) : null}
            </div>
          ) : (
            <div id="candidate360-receipt-actions" className="sr-only" aria-hidden="true" data-testid="candidate360-receipt-actions" />
          )}
          {openingPaymentHistory?.pendingProof ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-sm"><div className="flex items-start gap-3"><CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" /><div><div className="flex flex-wrap items-center gap-2"><p className="font-semibold">Nouvelle preuve de paiement à valider</p><PaymentHistoryStatusBadge status="pending" /></div><p className="mt-1 text-sm">{openingPaymentHistory.pendingProof.fileName || "Une preuve"} a été déposée le {formatDate(openingPaymentHistory.pendingProof.uploadedAt)} par {openingPaymentHistory.pendingProof.uploadedBy}. Validez-la avant toute activation.</p></div></div><Button type="button" size="sm" className="bg-amber-700 text-white hover:bg-amber-800" onClick={() => setActiveTab("payments")}>Ouvrir les paiements</Button></div> : null}
          {/^(online|agency)_\d+$/.test(candidate.id) && (
            <section className="rounded-xl border border-blue-100 bg-white p-4 shadow-sm" aria-label="Autres versements et reçus" data-testid="candidate360-other-receipts">
              <h4 className="font-semibold text-slate-950">Autre versement : reçu à part</h4>
              <p className="mb-3 mt-1 text-sm text-slate-600">Traduction, honoraires, autre prestation… Enregistrez le paiement : son reçu s’imprime en A5 comme celui des frais d’ouverture, s’envoie par e-mail (PDF) et peut être confirmé par WhatsApp.</p>
              <AdminPaymentLedgerPanel sessionToken={sessionToken} candidateId={candidate.id} defaultOtherPurpose />
            </section>
          )}
          <section className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4" aria-label="Historique des paiements multiples">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h4 className="flex items-center gap-2 font-semibold text-slate-950"><History className="h-4 w-4 text-indigo-700" />Historique des paiements d’ouverture</h4><p className="mt-1 text-sm text-slate-600">Suivi séparé du premier frais et du second frais éventuel, avec références, montants, preuves et validations administratives.</p></div>
              <div className="flex flex-wrap gap-2">{openingPaymentHistory?.payments?.length || openingPaymentHistory?.auditRows?.length ? <><Button type="button" size="sm" variant="outline" className="gap-2 border-indigo-200 bg-white text-indigo-800" onClick={exportPaymentHistoryCsv}><FileSpreadsheet className="h-4 w-4" />CSV</Button><Button type="button" size="sm" variant="outline" className="gap-2 border-indigo-200 bg-white text-indigo-800" onClick={() => void exportPaymentHistoryPdf()}><Download className="h-4 w-4" />PDF</Button></> : null}{openingPaymentHistory?.payments?.length ? <Badge className="border-indigo-200 bg-white text-indigo-800">{openingPaymentHistory.payments.length} paiement(s)</Badge> : null}</div>
            </div>
            {openingPaymentHistoryLoading ? <div className="mt-4 flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Chargement de l’historique…</div> : openingPaymentHistory?.payments?.length ? <div className="mt-4 space-y-2">{openingPaymentHistory.payments.map((payment: any) => <div key={payment.key} className="rounded-lg border border-indigo-100 bg-white p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium text-slate-900">{payment.label}</p><PaymentHistoryStatusBadge status={payment.status || "validated"} /></div><p className="mt-1 text-sm text-slate-600">Référence : <strong>{payment.reference || "Non renseignée"}</strong> · Montant : <strong>{payment.amount ? `${Number(payment.amount).toLocaleString("fr-FR")} XAF` : "Non renseigné"}</strong></p><p className="mt-1 text-xs text-slate-500">Validé par {payment.validatedBy || "Administrateur"} · {formatDate(payment.validatedAt)}{payment.proofFileUrl ? " · Preuve jointe" : ""}</p></div>)}</div> : <p className="mt-4 rounded-lg border border-dashed border-indigo-200 bg-white p-3 text-sm text-slate-500">Aucun frais d’ouverture confirmé directement sur ce compte.</p>}
            {openingPaymentHistory?.auditRows?.length ? <div className="mt-4 border-t border-indigo-100 pt-3"><p className="text-xs font-semibold uppercase tracking-wide text-indigo-800">Journal des opérations</p><div className="mt-2 space-y-1">{openingPaymentHistory.auditRows.slice(0, 8).map((entry: any) => { const entryStatus = entry.status || (String(entry.action).toLowerCase().includes("reject") || String(entry.action).toLowerCase().includes("fail") ? "rejected" : String(entry.action).toLowerCase().includes("pending") ? "pending" : "validated"); return <div key={entry.id} className="flex flex-wrap items-center gap-2 text-xs text-slate-600"><span className="font-medium text-slate-800" data-testid="payment-audit-label">{auditActionLabel(entry.action)}</span><PaymentHistoryStatusBadge status={entryStatus} /><span>{auditAmountLabel(entry.amount) ? `· ${auditAmountLabel(entry.amount)} ` : ""}· {entry.adminEmail || entry.adminName} · {formatDate(entry.createdAt)}</span></div>; })}</div></div> : null}
          </section>
          {data.payments.length ? data.payments.map((payment: any, index: number) => { const normalizedStatus = String(payment.status ?? "").trim().toUpperCase(); const normalizedMethod = String(payment.method ?? "").trim().toUpperCase(); const paymentConfirmed = ["SUCCESS", "PAID", "CONFIRMED", "CONFIRMÉ", "CONFIRMED_BY_ADVISER"].includes(normalizedStatus) || (normalizedMethod === "AGENCE" && Boolean(payment.paidAt)); return <div key={index} className="rounded-xl border p-4"><div className="flex items-center justify-between"><div className="flex items-center gap-2"><CreditCard className="h-5 w-5 text-blue-700" /><div><p className="font-semibold text-slate-900">Frais de dossier</p><p className="text-sm text-slate-500">{payment.amount?.toLocaleString("fr-FR")} {payment.currency} · {payment.method || "Méthode à préciser"}</p></div></div><PaymentStatePill status={payment.status} /></div><p className="mt-3 text-sm text-slate-600">Référence : {payment.reference || "Non renseignée"} · Date : {formatDate(payment.paidAt)}</p>{paymentConfirmed && <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50/60 p-3"><div><p className="text-xs text-blue-950">Le reçu doit être validé et signé électroniquement par l’agence avant l’envoi.</p>{payment.receiptApproval ? <p className="mt-1 text-xs font-medium text-emerald-700">Validé par {payment.receiptApproval.approvedByEmail} le {formatDate(payment.receiptApproval.approvedAt)}</p> : <p className="mt-1 text-xs text-amber-700">Validation admin requise · frais non remboursables après début du traitement.</p>}</div><div className="flex flex-wrap gap-2">{!payment.receiptApproval && <Button type="button" size="sm" variant="outline" className="gap-2 border-blue-300 text-blue-800" disabled={approvePaymentReceiptMutation.isPending || actionLocks.approveReceipt} onClick={() => { lockAction("approveReceipt"); approvePaymentReceiptMutation.mutate({ sessionToken, candidateId: candidate.id }); }}>{approvePaymentReceiptMutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin" />Validation…</> : <><CheckCircle2 className="h-4 w-4" />Valider et signer</>}</Button>}{payment.receiptApproval && <Button type="button" size="sm" className="gap-2 bg-blue-700 text-white hover:bg-blue-800" disabled={paymentReceiptMutation.isPending || actionLocks.paymentReceipt} onClick={() => { lockAction("paymentReceipt"); paymentReceiptMutation.mutate({ sessionToken, candidateId: candidate.id, deliveryMode: "resend" }); }}>{paymentReceiptMutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin" />Envoi…</> : <><Mail className="h-4 w-4" />Envoyer le reçu PDF</>}</Button>}{paymentConfirmed && <Button type="button" size="sm" variant="outline" className="gap-2 border-rose-300 text-rose-800 hover:bg-rose-50" disabled={cancelValidatedPaymentMutation.isPending} onClick={() => setCancelPaymentDialogOpen(true)}><X className="h-4 w-4" />Annuler le paiement effectué</Button>}</div></div>}</div>; }) : <p className="rounded-lg border border-dashed p-4 text-sm text-slate-500">Aucun paiement relié à ce dossier agence.</p>}
          </div>
          </PanelErrorBoundary>
        </TabsContent>

        <TabsContent value="messages" className="grid gap-3 pt-4 sm:grid-cols-2">
          <PanelErrorBoundary label="onglet messages" resetKey={`${candidate.id}:messages`}>
          {unifiedTimeline.filter((entry) => ["message", "notification", "clarification", "email", "whatsapp"].includes(entry.channel)).length > 0 ? (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 sm:col-span-2" data-testid="candidate360-messages-unified-preview">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 font-semibold text-slate-900"><History className="h-4 w-4 text-indigo-700" />Aperçu chronologie unifiée</h4>
                <Button type="button" size="sm" variant="outline" onClick={() => setActiveTab("history")}>Voir tout l’historique</Button>
              </div>
              <div className="mt-3 space-y-2">
                {unifiedTimeline
                  .filter((entry) => ["message", "notification", "clarification", "email", "whatsapp"].includes(entry.channel))
                  .slice(0, 5)
                  .map((entry) => (
                    <div key={entry.id} className="rounded-lg border border-indigo-100 bg-white p-3" data-channel={entry.channel}>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-slate-900">{entry.label}</p>
                        <Badge variant="outline" className="text-[10px]">{channelLabel(entry.channel)}</Badge>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-600">{entry.detail}</p>
                      <p className="mt-1 text-xs text-slate-400">{formatDate(entry.createdAt)}</p>
                    </div>
                  ))}
              </div>
            </div>
          ) : null}
          <div className="order-first rounded-xl border-2 border-blue-200 bg-blue-50/50 p-4 sm:col-span-2" data-testid="candidate360-message-templates">
            <h4 className="flex items-center gap-2 font-semibold text-slate-900"><Send className="h-4 w-4 text-blue-700" />Répondre au candidat</h4>
            <p className="mt-1 text-sm text-slate-600">Écrivez ici, puis choisissez le canal : espace client + e-mail, ou WhatsApp (le message est alors consigné dans l’espace et l’historique, sans e-mail). Modèles par étape ci-dessous.</p>
            {lastCandidateMessage ? <p className="mt-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700" data-testid="candidate360-last-candidate-message"><strong>Dernier message du candidat</strong> ({formatDate(lastCandidateMessage.createdAt)}) : {String(lastCandidateMessage.content).replace(/\s+/g, " ").slice(0, 220)}</p> : null}
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Modèles de message">
              {ADMIN_MESSAGE_TEMPLATES.map((template) => {
                const visaAware = templateForStage(
                  template.id,
                  visaTypeDraft || data?.evaluationContext?.projectType || candidate.projectType,
                );
                return (
                <button
                  key={template.id}
                  type="button"
                  data-testid={`message-template-${template.id}`}
                  onClick={() => {
                    const filled = fillAdminTemplate(visaAware, {
                      name: candidate.fullName,
                      reference: candidate.folderCode,
                    });
                    setOutboundMessage(filled.body);
                  }}
                  className="rounded-full border border-blue-200 bg-white px-3 py-1 text-xs font-bold text-blue-900 hover:border-blue-400"
                  title={visaAware.label !== template.label ? visaAware.label : undefined}
                >
                  {visaAware.label}
                </button>
                );
              })}
            </div>
            <Textarea className="mt-3 bg-white" value={outboundMessage} onChange={(event) => setOutboundMessage(event.target.value)} placeholder="Rédigez une instruction, une décision ou une demande de précision…" maxLength={2000} />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500">{outboundMessage.length}/2000 caractères</span>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1"
                  disabled={!sessionToken || resendAccessMutation.isPending || actionLocks.resendAccess || !/^(account|online|agency)_\d+$/.test(candidate.id)}
                  onClick={() => { lockAction("resendAccess"); resendAccessMutation.mutate({ sessionToken, candidateId: candidate.id }); }}
                  data-testid="resend-client-access-link-messages"
                >
                  <KeyRound className="h-3.5 w-3.5" />Renvoyer l’accès
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1 border-emerald-300 bg-emerald-50 text-emerald-950 hover:bg-emerald-100"
                  disabled={outboundMessage.trim().length < 3 || sendMessageMutation.isPending || !whatsappReplyLink(outboundMessage.trim())}
                  title={candidateWhatsAppNumber ? "Ouvre WhatsApp avec le message et le consigne dans l’espace client (sans e-mail)" : "Numéro WhatsApp ou téléphone du candidat indisponible"}
                  onClick={() => {
                    const link = whatsappReplyLink(outboundMessage.trim());
                    if (!link) return;
                    // Ouverture immédiate (geste de l'utilisateur) ; la consignation dans l'historique suit.
                    const opened = window.open(link, "_blank");
                    if (opened) opened.opener = null;
                    sendMessageMutation.mutate({ sessionToken, candidateId: candidate.id, content: outboundMessage.trim(), channel: "whatsapp" });
                  }}
                  data-testid="candidate360-reply-whatsapp"
                >
                  <MessageSquare className="h-3.5 w-3.5" />Répondre par WhatsApp
                </Button>
                <Button size="sm" disabled={outboundMessage.trim().length < 3 || sendMessageMutation.isPending} onClick={() => sendMessageMutation.mutate({ sessionToken, candidateId: candidate.id, content: outboundMessage.trim() })} data-testid="candidate360-reply-email"><Send className="mr-2 h-4 w-4" />{sendMessageMutation.isPending ? "Envoi…" : "Répondre (espace + e-mail)"}</Button>
              </div>
            </div>
          </div>
          <div className="rounded-xl border p-4"><h4 className="flex items-center gap-2 font-semibold"><Bell className="h-4 w-4 text-blue-700" />Notifications client</h4><div className="mt-3 space-y-2">{data.communications.notifications.length ? data.communications.notifications.map((notification: any) => <div key={notification.id} className="rounded-lg bg-slate-50 p-3"><p className="text-sm font-medium">{notification.title}</p><p className="mt-1 text-xs text-slate-600">{notification.body}</p><p className="mt-1 text-xs text-slate-400">{formatDate(notification.createdAt)}</p></div>) : <p className="text-sm text-slate-500">Aucune notification enregistrée.</p>}</div></div>
          <div className="rounded-xl border p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h4 className="flex items-center gap-2 font-semibold"><MessageSquare className="h-4 w-4 text-blue-700" />Échanges</h4><CommunicationHistoryPdfButton sessionToken={sessionToken} candidateId={candidate.id} candidateName={candidate.fullName} folderCode={candidate.folderCode} messages={data.communications.messages} notifications={data.communications.notifications} /></div><div className="mt-3 space-y-2">{data.communications.messages.length ? data.communications.messages.map((message: any) => { const snapshot = message.evisaSnapshotJson ? (() => { try { return JSON.parse(message.evisaSnapshotJson); } catch { return null; } })() : null; return <div key={message.id} className="rounded-lg bg-slate-50 p-3"><p className="text-sm font-medium">{message.senderRole === "candidate" ? "Candidat" : "Administration"}</p><p className="mt-1 text-xs text-slate-600 line-clamp-3">{message.content}</p>{snapshot?.items?.length ? <div className="mt-2 rounded border border-cyan-200 bg-cyan-50 p-2 text-xs text-cyan-950"><p className="font-semibold">Instantané e‑Visa partagé</p>{snapshot.items.map((item: any) => <p key={item.destinationId}>{item.country} · vérifié le {item.officialVerifiedAt} · <a className="underline" href={item.officialPortalUrl} target="_blank" rel="noreferrer">portail officiel</a></p>)}</div> : null}<p className="mt-1 text-xs text-slate-400">{formatDate(message.createdAt)}</p></div>; }) : <p className="text-sm text-slate-500">Aucun message dans ce fil.</p>}</div></div>
          </PanelErrorBoundary>
        </TabsContent>

        <TabsContent value="history" className="space-y-4 pt-4">
          <PanelErrorBoundary label="onglet history" resetKey={`${candidate.id}:history`}>
          <DossierJournalPanel sessionToken={sessionToken} candidateId={String(candidate.id)} />
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 shadow-sm" data-testid="candidate360-unified-timeline">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h4 className="flex items-center gap-2 font-semibold text-slate-950"><History className="h-4 w-4 text-indigo-700" />Timeline unifiée</h4>
                <p className="mt-1 text-sm text-slate-600">Messages, notifications, clarifications, e-mails et événements ops — une seule chronologie.</p>
              </div>
              <Badge variant="outline">{unifiedTimeline.length} événement(s)</Badge>
            </div>
            <div className="mt-4">
              {unifiedTimeline.length ? (
                <ol aria-label="Timeline unifiée des communications" className="space-y-0">
                  {unifiedTimeline.map((entry, index) => {
                    const toneDot =
                      entry.tone === "emerald" ? "bg-emerald-500"
                      : entry.tone === "violet" ? "bg-violet-500"
                      : entry.tone === "amber" ? "bg-amber-500"
                      : entry.tone === "rose" ? "bg-rose-500"
                      : entry.tone === "blue" ? "bg-blue-700"
                      : "bg-slate-500";
                    return (
                      <li key={entry.id} className="grid grid-cols-[82px_24px_minmax(0,1fr)] gap-3" data-testid="unified-timeline-entry" data-channel={entry.channel}>
                        <time dateTime={new Date(entry.createdAt).toISOString()} className="pt-1 text-right text-xs text-slate-500">
                          {new Date(entry.createdAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })}
                        </time>
                        <div className="relative flex justify-center">
                          <span className={`z-10 mt-1 h-3 w-3 rounded-full border-2 border-white shadow ${toneDot}`} />
                          {index < unifiedTimeline.length - 1 && <span className="absolute top-4 h-full w-px bg-indigo-100" />}
                        </div>
                        <div className="pb-5">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-slate-900">{entry.label}</p>
                            <Badge variant="outline" className="text-[10px]">{channelLabel(entry.channel)}</Badge>
                          </div>
                          <p className="mt-1 line-clamp-3 text-sm leading-6 text-slate-600">{entry.detail}</p>
                          <p className="mt-1 text-xs text-slate-400">{entry.actor} · {formatDate(entry.createdAt)}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="rounded-lg border border-dashed p-4 text-sm text-slate-500">Aucun événement de communication ni d’activité pour ce dossier.</p>
              )}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="flex items-center gap-2 font-semibold text-slate-950"><History className="h-4 w-4 text-blue-700" />Timeline opérationnelle (statuts)</h4><p className="mt-1 text-sm text-slate-500">Statuts, échéances et actions sont affichés dans l’ordre de réception depuis les journaux serveur.</p></div><Badge variant="outline">{(data.timeline ?? []).length} événement(s)</Badge></div>
            <div className="mt-5">{data.timeline?.length ? <ol aria-label="Historique détaillé du dossier" className="space-y-0">{data.timeline.map((entry: any, index: number) => <li key={entry.id} className="grid grid-cols-[82px_24px_minmax(0,1fr)] gap-3"><time dateTime={new Date(entry.createdAt).toISOString()} className="pt-1 text-right text-xs text-slate-500">{new Date(entry.createdAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })}</time><div className="relative flex justify-center"><span className={`z-10 mt-1 h-3 w-3 rounded-full border-2 border-white shadow ${entry.kind === "status" ? "bg-blue-700" : entry.status === "deadline_updated" ? "bg-amber-500" : "bg-slate-500"}`} />{index < data.timeline.length - 1 && <span className="absolute top-4 h-full w-px bg-blue-100" />}</div><div className="pb-5"><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold capitalize text-slate-900">{entry.label}</p><Badge variant="outline" className="text-[10px]">{entry.kind === "status" ? "Statut" : entry.status === "deadline_updated" ? "Échéance" : "Activité"}</Badge></div><p className="mt-1 text-sm leading-6 text-slate-600">{entry.comment || "Événement enregistré"}</p><p className="mt-1 text-xs text-slate-400">{entry.actor || "Système"} · {formatDate(entry.createdAt)}</p></div></li>)}</ol> : <p className="rounded-lg border border-dashed p-4 text-sm text-slate-500">Aucun événement serveur n’est encore enregistré pour ce dossier.</p>}</div>
          </div>
          <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="flex items-center gap-2 font-semibold text-slate-950"><Mail className="h-4 w-4 text-blue-700" />Historique des e-mails d’évaluation</h4><p className="mt-1 text-sm text-slate-600">Suivi opérationnel des envois et des ouvertures détectées. Le contenu intégral des e-mails n’est pas exposé dans cette timeline.</p></div><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{(candidate.emailHistory ?? []).length} e-mail(s)</Badge><Button size="sm" variant="outline" disabled={evaluationReminderMutation.isPending} onClick={() => setResendDialogOpen(true)}><Mail className="mr-1 h-4 w-4" />Renvoyer le bilan</Button></div></div><div className="mt-4 space-y-2">{candidate.emailHistory?.length ? candidate.emailHistory.map((email: any) => <div key={email.id} className="grid gap-2 rounded-lg border border-blue-100 bg-white p-3 sm:grid-cols-[minmax(0,1fr)_auto]" data-testid="evaluation-email-journal-row"><div><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold text-slate-900">{email.emailType === "reminder" ? "Relance de bilan" : email.emailType === "follow_up" ? "Suivi" : "Bilan d’évaluation"}</p><Badge variant="outline" className="text-[10px]">{email.language === "en" ? "English" : "Français"}</Badge>{email.visaType ? <Badge variant="outline" className="border-indigo-200 bg-indigo-50 text-[10px] text-indigo-900">{email.visaType}</Badge> : null}<StateBadge status={email.status} /></div><p className="mt-1 text-xs text-slate-500">Canal : {email.sentVia || "email"} · Créé le {formatDate(email.createdAt)}{email.visaType ? ` · Visa : ${email.visaType}` : ""}</p>{email.failureReason && <p className="mt-1 text-xs text-rose-700">Échec : {email.failureReason}</p>}</div><div className="text-left text-xs text-slate-500 sm:text-right"><p>Envoyé : {email.sentAt ? formatDate(email.sentAt) : "Non envoyé"}</p><p className={email.openedAt ? "font-medium text-emerald-700" : "text-amber-700"}>{email.openedAt ? `Lu le ${formatDate(email.openedAt)}` : "Non lu — ouverture non confirmée"}</p>{email.clickedAt && <p className="text-emerald-700">Lien cliqué : {formatDate(email.clickedAt)}</p>}</div></div>) : <p className="rounded-lg border border-dashed border-blue-200 bg-white p-3 text-sm text-slate-500">Aucun e-mail d’évaluation enregistré pour ce dossier.</p>}</div></div>
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded-xl border p-4"><h4 className="flex items-center gap-2 font-semibold"><FileText className="h-4 w-4 text-blue-700" />Décisions et notes internes</h4><div className="mt-3 space-y-2">{data.notes.length ? data.notes.slice(0, 12).map((note: any) => <div key={note.id} className="rounded-lg bg-slate-50 p-3"><p className="text-sm text-slate-700">{note.note}</p><p className="mt-1 text-xs text-slate-400">{formatDate(note.createdAt)}</p></div>) : <p className="text-sm text-slate-500">Aucune note interne. Ajoutez une décision dans Vue d’ensemble.</p>}</div></div>
            <div className="rounded-xl border p-4"><h4 className="flex items-center gap-2 font-semibold"><FolderKanban className="h-4 w-4 text-blue-700" />Détails statut serveur</h4><p className="mt-2 text-sm text-slate-600">{data.statusHistory.length} changement(s) de statut conservé(s), relu(s) depuis le dossier opérationnel.</p><p className="mt-1 text-xs text-slate-500">Les transitions restent séparées des notes privées et des tâches.</p></div>
          </div>
          </PanelErrorBoundary>
        </TabsContent>
      </Tabs>

      <Dialog open={offlineEvaluationOpen} onOpenChange={setOfflineEvaluationOpen}><DialogContent><DialogHeader><DialogTitle>Valider l’évaluation hors ligne</DialogTitle><DialogDescription>Utilisez cette action si le conseiller a évalué le candidat par appel, en agence ou par e-mail. Aucun envoi de bilan n’est déclenché.</DialogDescription></DialogHeader><div className="space-y-4"><div><Label htmlFor="offline-evaluation-channel">Canal utilisé</Label><Select value={offlineEvaluationChannel} onValueChange={(value) => setOfflineEvaluationChannel(value as "appel" | "agence" | "email")}><SelectTrigger id="offline-evaluation-channel" className="mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="appel">Appel téléphonique</SelectItem><SelectItem value="agence">Bureau en agence</SelectItem><SelectItem value="email">E-mail</SelectItem></SelectContent></Select></div><div><Label htmlFor="offline-evaluation-note">Note du conseiller (facultatif)</Label><Textarea id="offline-evaluation-note" value={offlineEvaluationNote} onChange={(event) => setOfflineEvaluationNote(event.target.value)} maxLength={1000} rows={5} placeholder="Ex. Évaluation menée par téléphone le 05/09/2026." /></div></div><DialogFooter><Button variant="outline" onClick={() => setOfflineEvaluationOpen(false)}>Annuler</Button>{evaluationAlreadyValidated ? <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"><CheckCircle2 className="h-4 w-4" /><span>Évaluation déjà validée par {evaluationValidatedBy} le {formatDate(evaluationValidatedAt)}.</span></div> : <Button disabled={offlineEvaluationMutation.isPending || actionLocks.offlineEvaluation} onClick={() => { lockAction("offlineEvaluation"); offlineEvaluationMutation.mutate({ sessionToken, candidateId: candidate.id, channel: offlineEvaluationChannel, note: offlineEvaluationNote.trim() || undefined }); }}>{offlineEvaluationMutation.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Validation…</> : "Valider l’évaluation hors ligne"}</Button>}</DialogFooter></DialogContent></Dialog>
      <Dialog open={resendDialogOpen} onOpenChange={setResendDialogOpen}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Renvoyer le bilan d’évaluation</DialogTitle><DialogDescription>Personnalisez le message d’accompagnement. Le lien sécurisé et le bilan restent générés par le serveur.</DialogDescription></DialogHeader><div className="space-y-2"><Label htmlFor="resend-evaluation-message">Message d’accompagnement</Label><Textarea id="resend-evaluation-message" value={resendMessage} onChange={(event) => setResendMessage(event.target.value)} maxLength={3000} rows={8} /><p className="text-right text-xs text-slate-500">{resendMessage.length}/3000</p></div><DialogFooter><Button variant="outline" onClick={() => setResendDialogOpen(false)}>Annuler</Button><Button disabled={evaluationReminderMutation.isPending || actionLocks.evaluationReminder || resendMessage.trim().length < 3} onClick={() => { lockAction("evaluationReminder"); evaluationReminderMutation.mutate({ sessionToken, applicationId: candidate.internalId, language: "fr", customMessage: resendMessage.trim() }); setResendDialogOpen(false); }}><Mail className="mr-2 h-4 w-4" />{evaluationReminderMutation.isPending ? <><Loader2 className="mr-1 h-4 w-4 animate-spin" />Envoi…</> : "Envoyer la relance"}</Button></DialogFooter></DialogContent></Dialog>
      {canPrepareEvaluation && <Suspense fallback={<div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4 text-sm text-blue-900">Chargement de l’espace de préparation…</div>}><EvaluationDeliveryEditor sessionToken={sessionToken} sourceRecordId={candidate.internalId} sourceType={evaluationSourceTypeOf(candidate)} open={evaluationOpen} onOpenChange={setEvaluationOpen} onCompleted={() => void refresh()} /></Suspense>}
    </div>
  );
}
