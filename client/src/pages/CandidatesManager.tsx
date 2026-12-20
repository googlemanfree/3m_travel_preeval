import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Users,
  Search,
  Filter,
  Download,
  Eye,
  Edit,
  Trash2,
  CheckCircle,
  XCircle,
  Clock,
  DollarSign,
  TrendingUp,
  AlertCircle,
  Mail,
  MessageSquare,
  Send,
  Plus,
  MoreVertical,
  RefreshCw,
  Bookmark,
  Copy,
  ClipboardCheck,
  FileUp,
  Gauge,
  Globe2,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AISummary } from "@/components/AISummary";
import { InterviewQuestions } from "@/components/InterviewQuestions";
import { PDFExporter } from "@/components/PDFExporter";
import AdminPortraitReviewPanel from "@/components/AdminPortraitReviewPanel";
import { DOSSIER_STAGES, dossierStageMeta, dossierStageOf, dossierStatusLabel, formatDestinationLabel } from "@shared/dossierStages";
import { CandidateCountryJourney } from "@/components/CandidateCountryJourney";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { trpc } from "@/lib/trpc";
import { prefetchPolicy, type NetworkHint } from "@/lib/lazyWithTimeout";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { getAdminSessionToken } from "@/lib/adminSession";
import { openAndEvaluateUrl, reviewSeriesUrl } from "@/lib/openAndEvaluate";
import { processingDelay } from "@shared/processingDelay";
import { PilotageCenterDialog } from "@/components/PilotageCenterDialog";
import { BilanNameMismatchDialog, useBilanNameMismatches } from "@/components/BilanNameMismatchPanel";
import { StageAdvanceDialog } from "@/components/StageAdvanceDialog";
import { DossierBulkImportDialog } from "@/components/DossierBulkImport";
import { UnusedAccessesDialog, useUnusedAccesses } from "@/components/UnusedAccessesPanel";
import { DuplicateBadge, DuplicatesDialog, useDuplicateGroups } from "@/components/CandidateDuplicates";
import { RelanceBatchDialog, RelanceButton, relancePlan, useRelanceLog } from "@/components/CandidateRelance";
import FollowUpAlertsPanel from "@/components/FollowUpAlertsPanel";
import DailyWorkboardPanel from "@/components/DailyWorkboardPanel";
import { CompletenessBadge, useListCompleteness } from "@/components/DossierCompletenessBadge";
import { CHANNEL_LABELS, NEXT_ACTION_CHIP_LABELS, NEXT_ACTION_KEYS, nextActionFor, type AcquisitionChannel, type NextActionKey } from "@shared/candidateListMeta";
import { PROCEDURE_KINDS, countryKeyOf, procedureKindOfVisa, procedureKindShortLabel, type ProcedureFilter } from "@shared/dossierClassification";
import { procedureKindLabel } from "@shared/procedureKind";
import { DossierClassificationPanel } from "@/components/DossierClassificationPanel";
import { AGE_FILTERS, AGE_FILTER_LABELS, IDLE_FILTERS, IDLE_FILTER_LABELS, type AgeFilter, type IdleFilter } from "@shared/adminListAge";
import {
  CANDIDATE_PAGE_SIZES,
  type CandidateCvFilter,
  type CandidateEvaluationFilter,
  type CandidatePageSize,
  getPageTokens,
  parseCandidateListUrl,
  serializeCandidateListUrl,
} from "@/lib/adminCandidatePagination";

// ─── TYPES ───────────────────────────────────────────────────────────────────

interface Candidate {
  id: string | number;
  applicationNumber: string;
  fullName: string;
  email: string;
  phone: string;
  destination: string;
  visaType: string;
  scoringTotal: number;
  scoringBadge: "excellent" | "bon" | "moyen" | "faible";
  status: string;
  stage?: string;
  statusLabel?: string;
  paymentStatus: string;
  createdAt: string;
  adminNotes?: string;
  documentsCount?: number;
  source?: "web" | "agence" | "compte" | "evaluation";
  avatarUrl?: string | null;
  avatarVerificationStatus: "missing" | "pending" | "verified" | "rejected";
  avatarVerificationReason?: string | null;
  avatarFaceCount: number;
  cvReceived?: boolean;
  evaluationWithCv?: boolean;
  bilanSent?: boolean;
  evaluated?: boolean;
  scoreKnown?: boolean;
  channel?: AcquisitionChannel;
  campaign?: string | null;
  isTest?: boolean;
}

// ─── MOCK DATA ───────────────────────────────────────────────────────────────

const mockCandidates: Candidate[] = [
  {
    id: 1,
    applicationNumber: "3M-APP-2026-0001",
    fullName: "Jean Dupont",
    email: "jean@example.com",
    phone: "+237694292843",
    destination: "Canada",
    visaType: "Études",
    scoringTotal: 85,
    scoringBadge: "excellent",
    status: "nouveau",
    paymentStatus: "non_paye",
    createdAt: "2026-07-25",
    documentsCount: 0,
    avatarUrl: null,
    avatarVerificationStatus: "missing",
    avatarVerificationReason: null,
    avatarFaceCount: 0,
  },
  {
    id: 2,
    applicationNumber: "3M-APP-2026-0002",
    fullName: "Marie Martin",
    email: "marie@example.com",
    phone: "+237698104833",
    destination: "France",
    visaType: "Travail",
    scoringTotal: 72,
    scoringBadge: "bon",
    status: "en_evaluation",
    paymentStatus: "paye",
    createdAt: "2026-07-24",
    documentsCount: 3,
    avatarUrl: null,
    avatarVerificationStatus: "pending",
    avatarVerificationReason: null,
    avatarFaceCount: 0,
  },
  {
    id: 3,
    applicationNumber: "3M-APP-2026-0003",
    fullName: "Pierre Bernard",
    email: "pierre@example.com",
    phone: "+237698104834",
    destination: "Allemagne",
    visaType: "Études",
    scoringTotal: 45,
    scoringBadge: "moyen",
    status: "documents_requis",
    paymentStatus: "en_attente",
    createdAt: "2026-07-23",
    documentsCount: 1,
    avatarUrl: null,
    avatarVerificationStatus: "rejected",
    avatarVerificationReason: "Photo à reprendre",
    avatarFaceCount: 2,
  },
];

// ─── HELPER FUNCTIONS ───────────────────────────────────────────────────────

const getScoreColor = (badge: string) => {
  const colors: Record<string, string> = {
    excellent: "text-green-600 bg-green-50 border-green-200",
    bon: "text-blue-600 bg-blue-50 border-blue-200",
    moyen: "text-yellow-600 bg-yellow-50 border-yellow-200",
    faible: "text-red-600 bg-red-50 border-red-200",
  };
  return colors[badge] || "text-gray-600 bg-gray-50 border-gray-200";
};

// ─── CANDIDATE DETAIL MODAL ──────────────────────────────────────────────────

interface CandidateDetailModalProps {
  candidate: Candidate | null;
  isOpen: boolean;
  onClose: () => void;
  initialTab?: "info" | "messages" | "ai-summary" | "interview";
}

const CandidateDetailModal: React.FC<CandidateDetailModalProps> = ({
  candidate,
  isOpen,
  onClose,
  initialTab = "info",
}) => {
  const [adminNotes, setAdminNotes] = useState(candidate?.adminNotes || "");
  const [status, setStatus] = useState(candidate?.status || "nouveau");
  const [fullName, setFullName] = useState(candidate?.fullName || "");
  const [email, setEmail] = useState(candidate?.email || "");
  const [phone, setPhone] = useState(candidate?.phone || "");
  const [destination, setDestination] = useState(candidate?.destination || "");
  const [visaType, setVisaType] = useState(candidate?.visaType || "");
  const [messageText, setMessageText] = useState("");
  const [activeTab, setActiveTab] = useState(initialTab);
  const utils = trpc.useUtils();
  const candidateReference = candidate ? String(candidate.id) : "online_1";

  useEffect(() => {
    if (!candidate) return;
    setAdminNotes(candidate.adminNotes || "");
    setStatus(candidate.status || "nouveau");
    setFullName(candidate.fullName || "");
    setEmail(candidate.email || "");
    setPhone(candidate.phone || "");
    setDestination(candidate.destination || "");
    setVisaType(candidate.visaType || "");
    setActiveTab(initialTab);
  }, [candidate, initialTab]);

  const messagesQuery = trpc.adminCandidateManagement.getMessages.useQuery(
    { candidateId: candidateReference },
    { enabled: isOpen && Boolean(candidate), retry: false },
  );
  const hideMessageMutation = trpc.adminCandidateManagement.setMessageHidden.useMutation({
    onSuccess: async (result) => {
      await utils.adminCandidateManagement.getMessages.invalidate({ candidateId: candidateReference });
      toast.success(result.hidden ? "Message masqué côté candidat (rien n’est supprimé)." : "Message de nouveau visible par le candidat.");
    },
    onError: (error) => toast.error(error.message || "Action impossible."),
  });
  const replyMutation = trpc.adminCandidateManagement.replyToCandidate.useMutation({
    onSuccess: async () => {
      setMessageText("");
      await utils.adminCandidateManagement.getMessages.invalidate({ candidateId: candidateReference });
      toast.success("Réponse envoyée au candidat.");
    },
    onError: (error) => toast.error(error.message || "Impossible d’envoyer la réponse."),
  });
  const updateCandidateMutation = trpc.adminCandidateManagement.updateCandidate.useMutation({
    onSuccess: () => {
      utils.adminCandidateManagement.list.invalidate();
      toast.success("Modifications enregistrées dans le dossier.");
      onClose();
    },
    onError: (error, variables) => {
      // Pièces exigées pour la procédure manquantes : on propose une dérogation motivée plutôt que de bloquer sans issue.
      if (error.message.startsWith("PIECES_INCOMPLETES:")) {
        const reason = window.prompt(`${error.message.replace("PIECES_INCOMPLETES:", "Transmission refusée —")}\n\nPour transmettre malgré tout, indiquez le motif de la dérogation (10 caractères minimum, il sera journalisé) :`);
        if (reason && reason.trim().length >= 10 && variables) updateCandidateMutation.mutate({ ...(variables as NonNullable<typeof variables>), overrideReason: reason.trim() } as never);
        else toast.error("Dossier non transmis", { description: "Complétez d'abord les pièces demandées, ou indiquez un motif de dérogation." });
        return;
      }
      toast.error(error.message || "Impossible d’enregistrer les modifications.");
    },
  });

  if (!candidate) return null;

  const handleSave = () => {
    const persistedStatus = candidate.source === "agence"
      ? status === "en_evaluation" || status === "en_attente" ? "en_cours" : status === "documents_requis" ? "documents_requis" : status
      : status === "documents_requis" ? "en_attente_documents" : status === "en_attente" ? "en_attente_paiement" : status;
    updateCandidateMutation.mutate({
      candidateId: String(candidate.id),
      status: persistedStatus,
      adminNotes,
      fullName: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      destination: destination.trim(),
      visaType: visaType.trim(),
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle>Détails du candidat</DialogTitle>
            <PDFExporter candidate={candidate} />
          </div>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as typeof activeTab)} className="w-full">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="info">Informations</TabsTrigger>
            <TabsTrigger value="messages">Messagerie</TabsTrigger>
            <TabsTrigger value="ai-summary">Résumé IA</TabsTrigger>
            <TabsTrigger value="interview">Questions d'Entretien</TabsTrigger>
          </TabsList>

          <TabsContent value="info" className="space-y-6">
            {/* Informations personnelles */}
            <div>
              <h3 className="font-semibold text-gray-900 mb-4">
                Informations personnelles
              </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="admin-full-name" className="text-xs text-gray-600">Nom complet</Label>
                <Input id="admin-full-name" value={fullName} onChange={(event) => setFullName(event.target.value)} maxLength={255} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="admin-email" className="text-xs text-gray-600">Email</Label>
                <Input id="admin-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={320} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="admin-phone" className="text-xs text-gray-600">Téléphone</Label>
                <Input id="admin-phone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={50} className="mt-1" />
              </div>
              <div>
                <Label className="text-xs text-gray-600">Numéro de dossier</Label>
                <Input value={candidate.applicationNumber} readOnly className="mt-1 bg-gray-50" />
              </div>
            </div>
          </div>

          {/* Informations de candidature */}
          <div>
            <h3 className="font-semibold text-gray-900 mb-4">
              Informations de candidature
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="admin-destination" className="text-xs text-gray-600">Destination</Label>
                <Input id="admin-destination" value={destination} onChange={(event) => setDestination(event.target.value)} maxLength={100} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="admin-visa-type" className="text-xs text-gray-600">Type de visa</Label>
                <Input id="admin-visa-type" value={visaType} onChange={(event) => setVisaType(event.target.value)} maxLength={50} className="mt-1" />
              </div>
              <div>
                <Label className="text-xs text-gray-600">Date de création</Label>
                <p className="text-sm font-semibold text-gray-900 mt-1">
                  {new Date(candidate.createdAt).toLocaleDateString("fr-FR")}
                </p>
              </div>
              <div>
                <Label className="text-xs text-gray-600">Documents reçus</Label>
                <p className="text-sm font-semibold text-gray-900 mt-1">
                  {candidate.documentsCount || 0}
                </p>
              </div>
            </div>
          </div>

          <CandidateCountryJourney destination={destination} visaType={visaType} procedureLabel={visaType} dossierStatus={status} evaluationStatus={status === "nouveau" || status === "en_evaluation" ? "pending" : "validated"} />

          {/* Score et Statut */}
          <div>
            <h3 className="font-semibold text-gray-900 mb-4">Score et Statut</h3>
            <div className="grid grid-cols-3 gap-4">
              <div className="bg-gray-50 p-4 rounded-lg border">
                <Label className="text-xs text-gray-600">Score</Label>
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-2xl font-bold text-gray-900">
                    {candidate.scoringTotal}
                  </span>
                  <span
                    className={`text-xs font-semibold px-2 py-1 rounded border ${getScoreColor(candidate.scoringBadge)}`}
                  >
                    {candidate.scoringBadge}
                  </span>
                </div>
              </div>
              <div className="bg-gray-50 p-4 rounded-lg border">
                <Label className="text-xs text-gray-600">Statut actuel</Label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger className="mt-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nouveau">Nouveau</SelectItem>
                    <SelectItem value="en_evaluation">En évaluation</SelectItem>
                    <SelectItem value="documents_requis">
                      Documents requis
                    </SelectItem>
                    <SelectItem value="en_attente">En attente</SelectItem>
                    <SelectItem value="approuve">Approuvé</SelectItem>
                    <SelectItem value="refuse">Refusé</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="bg-gray-50 p-4 rounded-lg border">
                <Label className="text-xs text-gray-600">Paiement</Label>
                <p
                  className={`text-sm font-semibold mt-2 ${
                    candidate.paymentStatus === "paye"
                      ? "text-green-600"
                      : candidate.paymentStatus === "en_attente"
                        ? "text-orange-600"
                        : "text-red-600"
                  }`}
                >
                  {candidate.paymentStatus === "paye"
                    ? "✓ Payé"
                    : candidate.paymentStatus === "en_attente"
                      ? "⏳ En attente"
                      : "✗ Non payé"}
                </p>
              </div>
            </div>
          </div>

          {/* Notes administrateur */}
          <div>
            <Label htmlFor="admin-notes" className="font-semibold">
              Notes administrateur
            </Label>
            <Textarea
              id="admin-notes"
              value={adminNotes}
              onChange={(e) => setAdminNotes(e.target.value)}
              placeholder="Ajoutez vos notes ici..."
              maxLength={2000}
              className="mt-2"
              rows={4}
            />
          </div>

              {/* Actions */}
              <div className="flex gap-2 justify-end border-t pt-6">
                <Button variant="outline" onClick={onClose}>
                  Fermer
                </Button>
                <Button className="bg-blue-600 hover:bg-blue-700" onClick={handleSave} disabled={updateCandidateMutation.isPending}>
                  {updateCandidateMutation.isPending ? "Enregistrement..." : "Sauvegarder les modifications"}
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="messages" className="space-y-4">
              <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                <h3 className="flex items-center gap-2 font-semibold text-blue-950"><MessageSquare className="h-4 w-4" /> Conversation avec le candidat</h3>
                <p className="mt-1 text-xs text-blue-800">Les réponses envoyées ici apparaissent automatiquement dans son Espace client.</p>
              </div>
              <div className="max-h-80 space-y-3 overflow-y-auto rounded-xl border bg-white p-4" aria-live="polite">
                {messagesQuery.isLoading ? <p className="text-sm text-gray-500">Chargement des messages…</p> : messagesQuery.isError ? <p className="text-sm text-red-600">Impossible de charger les messages de ce dossier.</p> : messagesQuery.data?.length ? messagesQuery.data.map((message) => (
                  <div key={message.id} className={`rounded-xl p-3 text-sm ${message.senderRole === "advisor" ? "ml-8 bg-blue-50 text-blue-950" : "mr-8 bg-gray-50 text-gray-800"}`}>
                    <div className="mb-1 flex items-center justify-between gap-3 text-[11px] font-bold uppercase tracking-wide text-gray-500"><span>{message.senderRole === "advisor" ? "Équipe 3M TRAVEL AGENCY" : "Candidat"}</span><span>{new Date(message.createdAt).toLocaleString("fr-FR")}</span></div>
                    <p className="whitespace-pre-wrap">{message.content}</p>
                    {message.hiddenFromCandidate && <p className="mt-2 text-[11px] font-bold text-amber-800" data-testid="message-hidden-badge">Masqué côté candidat</p>}
                    {message.senderRole === "advisor" && (
                      <button
                        type="button"
                        className="mt-2 text-[11px] font-semibold text-slate-600 underline hover:text-slate-900"
                        data-testid="message-hide-toggle"
                        disabled={hideMessageMutation.isPending}
                        onClick={() => {
                          const hide = !message.hiddenFromCandidate;
                          const reason = window.prompt(hide ? "Masquer ce message côté candidat (il reste visible pour l’équipe, rien n’est supprimé). Motif :" : "Réafficher ce message côté candidat. Motif :", hide ? "Message envoyé par erreur" : "Réaffichage");
                          if (reason && reason.trim().length >= 3) hideMessageMutation.mutate({ candidateId: candidateReference, messageId: message.id, hidden: hide, reason: reason.trim() });
                        }}
                      >{message.hiddenFromCandidate ? "Réafficher côté candidat" : "Masquer côté candidat"}</button>
                    )}
                  </div>
                )) : <p className="text-sm text-gray-500">Aucun message pour ce dossier.</p>}
              </div>
              <form onSubmit={(event) => { event.preventDefault(); const text = messageText.trim(); if (text) replyMutation.mutate({ candidateId: candidateReference, content: text }); }} className="space-y-3">
                <Label htmlFor="admin-candidate-message">Répondre au candidat</Label>
                <Textarea id="admin-candidate-message" value={messageText} onChange={(event) => setMessageText(event.target.value.slice(0, 2000))} rows={4} placeholder="Écrire une réponse claire au candidat…" maxLength={2000} disabled={replyMutation.isPending} />
                <Button type="submit" disabled={!messageText.trim() || replyMutation.isPending} className="bg-blue-600 hover:bg-blue-700"><Send className="mr-2 h-4 w-4" />{replyMutation.isPending ? "Envoi…" : "Envoyer la réponse"}</Button>
              </form>
            </TabsContent>

            <TabsContent value="ai-summary" className="space-y-4">
              <AISummary candidate={candidate} />
            </TabsContent>

            <TabsContent value="interview" className="space-y-4">
              <InterviewQuestions candidate={candidate} />
            </TabsContent>
          </Tabs>
      </DialogContent>
    </Dialog>
  );
};

// ─── MAIN COMPONENT ──────────────────────────────────────────────────────────

export default function CandidatesManager() {
  const [, navigate] = useLocation();
  const initialUrlState = React.useMemo(
    () => parseCandidateListUrl(typeof window === "undefined" ? "" : window.location.search),
    []
  );
  const [searchQuery, setSearchQuery] = useState(initialUrlState.searchQuery);
  // La base filtre à chaque requête : on attend une courte pause de frappe plutôt que d'interroger à chaque lettre.
  const [debouncedSearch, setDebouncedSearch] = useState(initialUrlState.searchQuery);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchQuery), searchQuery === "" ? 0 : 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);
  const [statusFilter, setStatusFilter] = useState(initialUrlState.statusFilter);
  // File de traitement rapide : candidats dont le CV est reçu et dont le bilan n'est pas encore envoyé.
  const [cvFilter, setCvFilter] = useState<CandidateCvFilter>(initialUrlState.cvFilter);
  // Classement par évaluation : évalués (bilan envoyé ou validation conseiller) / non évalués.
  const [evaluationFilter, setEvaluationFilter] = useState<CandidateEvaluationFilter>(initialUrlState.evaluationFilter);
  const [paymentFilter, setPaymentFilter] = useState(initialUrlState.paymentFilter);
  const [scoreFilter, setScoreFilter] = useState(initialUrlState.scoreFilter);
  const [destinationFilter, setDestinationFilter] = useState(initialUrlState.destinationFilter);
  // Canal d'arrivée et données de test (masquées par défaut) : réglages de cet écran, non repris dans l'adresse.
  const [channelFilter, setChannelFilter] = useState<"tous" | AcquisitionChannel>(initialUrlState.channelFilter ?? "tous");
  const [showTestRecords, setShowTestRecords] = useState(false);
  const [actionFilter, setActionFilter] = useState<"all" | NextActionKey>(initialUrlState.actionFilter ?? "all");
  const [assigneeFilter, setAssigneeFilter] = useState<string>(initialUrlState.assigneeFilter ?? "all");
  // Ancienneté du dossier et durée sans changement d'étape : repris dans l'adresse et les vues favorites.
  const [ageFilter, setAgeFilter] = useState<AgeFilter>(initialUrlState.ageFilter ?? "all");
  const [idleFilter, setIdleFilter] = useState<IdleFilter>(initialUrlState.idleFilter ?? "all");
  const [procedureFilter, setProcedureFilter] = useState<ProcedureFilter>(initialUrlState.procedureFilter ?? "all");
  // Filtres repliés sur téléphone ; le compteur rappelle qu'un filtre reste actif quand le panneau est fermé (la recherche reste toujours visible).
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const mobileActiveFilterCount = [
    cvFilter !== "all", evaluationFilter !== "all", statusFilter !== "tous", paymentFilter !== "tous", scoreFilter !== "tous",
    destinationFilter !== "tous", channelFilter !== "tous", actionFilter !== "all", assigneeFilter !== "all", ageFilter !== "all",
    idleFilter !== "all", procedureFilter !== "all",
  ].filter(Boolean).length;
  const [selectedRefs, setSelectedRefs] = useState<string[]>([]);
  const [relanceOpen, setRelanceOpen] = useState(false);
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const [duplicateFocus, setDuplicateFocus] = useState<string | null>(null);
  const duplicates = useDuplicateGroups();
  const unused = useUnusedAccesses();
  const [unusedOpen, setUnusedOpen] = useState(false);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const bilanMismatches = useBilanNameMismatches();
  const [mismatchOpen, setMismatchOpen] = useState(false);
  const [pilotageOpen, setPilotageOpen] = useState(false);
  const advisorsQuery = trpc.adminCandidateManagement.advisorsList.useQuery(undefined, { staleTime: 5 * 60_000, retry: false });
  const [assignTo, setAssignTo] = useState<string>("");
  const assignAdvisor = trpc.admin.assignDossierAdvisor.useMutation();
  const adminToken = getAdminSessionToken();
  const reviewQueue = trpc.adminCandidateManagement.nextDocumentsToReview.useQuery({ sessionToken: adminToken, skip: [] }, { enabled: Boolean(adminToken), staleTime: 30_000, retry: false });
  const [sortBy, setSortBy] = useState(initialUrlState.sortBy);
  const [page, setPage] = useState(initialUrlState.page);
  const [pageSize, setPageSize] = useState<CandidatePageSize>(initialUrlState.pageSize);
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(
    null
  );
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [detailInitialTab, setDetailInitialTab] = useState<"info" | "messages" | "ai-summary" | "interview">("info");
  const [viewMode, setViewMode] = useState<"table" | "grid">("table");
  const [activeSavedViewId, setActiveSavedViewId] = useState<number | null>(null);

  const filterInput = React.useMemo(() => {
    const paymentStatus: "all" | "paye" | "en_attente" | "non_paye" = paymentFilter === "tous" ? "all" : paymentFilter === "paye" || paymentFilter === "en_attente" ? paymentFilter : "non_paye";
    const scoreBand: "all" | "excellent" | "bon" | "moyen" | "faible" = scoreFilter === "tous" ? "all" : scoreFilter === "excellent" || scoreFilter === "bon" || scoreFilter === "moyen" ? scoreFilter : "faible";
    return {
      search: debouncedSearch,
      status: statusFilter === "tous" ? "all" : statusFilter,
      paymentStatus,
      scoreBand,
      destination: destinationFilter === "tous" ? "all" : destinationFilter,
      procedure: procedureFilter,
      withClassification: sortBy === "pays",
      portraitStatus: "all" as const,
      cvStatus: cvFilter,
      evaluationStatus: evaluationFilter,
      channel: channelFilter === "tous" ? ("all" as const) : channelFilter,
      includeTest: showTestRecords,
      action: actionFilter,
      assignee: assigneeFilter,
      age: ageFilter,
      idle: idleFilter,
      sortBy: sortBy as "createdAt" | "fullName" | "score" | "priorite" | "soumission" | "retard" | "pays",
      sortDirection: "desc" as const,
      page,
      pageSize,
    };
  }, [debouncedSearch, statusFilter, paymentFilter, scoreFilter, destinationFilter, procedureFilter, cvFilter, evaluationFilter, channelFilter, showTestRecords, actionFilter, assigneeFilter, ageFilter, idleFilter, sortBy, page, pageSize]);
  // La liste précédente reste affichée pendant le chargement de la suivante (pas de page blanche à chaque filtre ou changement de page).
  // Actualisation automatique : toutes les 30 s tant que l'onglet est visible et qu'aucune fiche n'est ouverte ; désactivable, et mémorisée sur cet appareil.
  // Connexion lente annoncée par le navigateur : actualisation toutes les 2 min en 3G, et désactivée par défaut en 2G ou économie de données
  // (la liste complète est retéléchargée à chaque passage). Le choix explicite de l'utilisateur reste prioritaire.
  const networkPolicy = React.useMemo(() => prefetchPolicy(typeof navigator !== "undefined" ? (navigator as Navigator & { connection?: NetworkHint }).connection : undefined), []);
  const autoRefreshMs = networkPolicy === "all" ? 30_000 : 120_000;
  const [autoRefresh, setAutoRefresh] = useState<boolean>(() => {
    try {
      const stored = window.localStorage.getItem("3m_admin_candidates_autorefresh");
      if (stored === "off") return false;
      if (stored === "on") return true;
      return networkPolicy !== "none";
    } catch { return true; }
  });
  const { data, isLoading, error, isFetching, dataUpdatedAt, refetch } = trpc.adminCandidateManagement.list.useQuery(filterInput, {
    placeholderData: (previous) => previous,
    refetchInterval: autoRefresh && !isDetailOpen ? autoRefreshMs : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
  const toggleAutoRefresh = () => {
    setAutoRefresh((current) => {
      const next = !current;
      try { window.localStorage.setItem("3m_admin_candidates_autorefresh", next ? "on" : "off"); } catch { /* préférence non mémorisée */ }
      return next;
    });
  };
  // Raccourci « / » : place le curseur dans la recherche, comme sur la plupart des outils d'administration.
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)) return;
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const savedViewsQuery = trpc.adminSavedViews.list.useQuery();
  const bilanReadyQuery = trpc.adminBilanAuto.list.useQuery({ sessionToken: getAdminSessionToken(), filter: "pret" }, { retry: false, staleTime: 60_000 });
  const bilansReadyCount = bilanReadyQuery.data && bilanReadyQuery.data.enabled ? bilanReadyQuery.data.rows.length : 0;
  const utils = trpc.useUtils();
  const resendConfirmationMutation = trpc.adminCandidateManagement.resendConfirmation.useMutation({
    onSuccess: ({ recipientEmail }) => toast.success(`E-mail de confirmation renvoyé à ${recipientEmail}.`),
    onError: error => toast.error(error.message || "Impossible de renvoyer l’e-mail de confirmation."),
  });
  // Rattrapage : formulaires d’évaluation par pays pour les candidats inscrits qui ne les ont pas encore reçus.
  const countryFormsBackfillMutation = trpc.adminCandidateManagement.sendCountryFormsBackfill.useMutation({
    onError: error => toast.error(error.message || "Envoi des formulaires pays impossible."),
  });
  const sendCountryFormsToRegistered = async () => {
    try {
      const preview = await countryFormsBackfillMutation.mutateAsync({ dryRun: true, limit: 50 });
      if (preview.candidatesPending === 0) {
        toast.success("Tous les candidats inscrits ont déjà reçu le formulaire de leur pays.");
        return;
      }
      const confirmed = window.confirm(
        `${preview.candidatesPending} candidat(s) inscrit(s) n’ont pas encore reçu le formulaire de leur pays (${preview.formsPending} formulaire(s)).\n\n`
        + "Envoyer maintenant par e-mail (PDF en pièce jointe, avec la consigne de le renvoyer par e-mail ou via l’espace client) ? "
        + "Les envois partent par lots de 50 candidats.",
      );
      if (!confirmed) return;
      const done = await countryFormsBackfillMutation.mutateAsync({ dryRun: false, limit: 50 });
      toast.success(
        `${done.emailsSent} e-mail(s) envoyé(s) à ${done.candidatesProcessed} candidat(s).`
        + (done.remaining > 0 ? ` Il en reste ${done.remaining} : cliquez de nouveau sur le bouton pour continuer.` : " Tous les candidats sont à jour.")
        + (done.failed > 0 ? ` ${done.failed} envoi(s) en échec (réessayez plus tard).` : ""),
      );
    } catch {
      // l’erreur est déjà affichée par onError
    }
  };
  const archiveCandidateMutation = trpc.admin.archiveDuplicateRecord.useMutation({
    onSuccess: (result) => {
      toast.success(result.message || "Dossier placé dans la corbeille réversible.");
      void utils.adminCandidateManagement.list.invalidate();
    },
    onError: (archiveError) => toast.error(archiveError.message || "Impossible de mettre le dossier à la corbeille."),
  });
  const [csvPreview, setCsvPreview] = useState<{ csv: string; count: number; headers: string[]; rows: string[][] } | null>(null);
  const exportMutation = trpc.adminCandidateManagement.exportCsv.useMutation({
    onSuccess: ({ csv, count }) => {
      const lines = csv.replace(/^﻿/, "").split(/\r?\n/).filter((line) => line.length > 0);
      const parseCsvLine = (line: string) => line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)?.filter((_, index, array) => index < array.length - 1).map((cell) => cell.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"')) ?? [];
      const headers = lines[0] ? parseCsvLine(lines[0]) : [];
      const rows = lines.slice(1, 11).map(parseCsvLine);
      setCsvPreview({ csv, count, headers, rows });
    },
    onError: exportError => toast.error(exportError.message || "Impossible d’exporter les candidats."),
  });
  const downloadCsvPreview = () => {
    if (!csvPreview) return;
    const blob = new Blob([csvPreview.csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `candidats-3m-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`${csvPreview.count} candidat(s) exporté(s).`);
    setCsvPreview(null);
  };
  const candidates = (data?.candidates ?? []).map(candidate => ({
    ...candidate,
    createdAt: new Date(candidate.createdAt).toISOString(),
  })) as Candidate[];
  const filteredCandidates = candidates;
  const relanceLog = useRelanceLog(useMemo(() => filteredCandidates.map((candidate) => String(candidate.id)), [filteredCandidates]));
  const completeness = useListCompleteness(useMemo(() => filteredCandidates.map((candidate) => String(candidate.id)), [filteredCandidates]));
  const selectedRows = useMemo(() => filteredCandidates.filter((candidate) => selectedRefs.includes(String(candidate.id))), [filteredCandidates, selectedRefs]);
  const relancableSelected = selectedRows.filter((candidate) => relancePlan(candidate as never).href).length;
  const toggleSelected = (ref: string) => setSelectedRefs((current) => (current.includes(ref) ? current.filter((value) => value !== ref) : [...current, ref]));
  const classification = data?.classification;
  const destinations = React.useMemo(() => Array.from(new Set([...candidates.map(candidate => candidate.destination), ...(classification?.countries ?? []).map(country => country.label)])).sort((a, b) => a.localeCompare(b, "fr")), [candidates, classification]);
  const totalPages = data?.totalPages ?? 1;
  const totalCandidates = data?.total ?? 0;
  const currentViewState = React.useMemo(() => ({
    searchQuery, statusFilter, paymentFilter, scoreFilter, destinationFilter,
    sortBy: sortBy as "createdAt" | "fullName" | "score" | "priorite" | "soumission" | "retard" | "pays", page, pageSize, cvFilter, evaluationFilter,
    ageFilter, idleFilter, assigneeFilter, channelFilter, actionFilter, procedureFilter,
  }), [searchQuery, statusFilter, paymentFilter, scoreFilter, destinationFilter, sortBy, page, pageSize, cvFilter, evaluationFilter, ageFilter, idleFilter, assigneeFilter, channelFilter, actionFilter, procedureFilter]);
  const saveViewMutation = trpc.adminSavedViews.save.useMutation({
    onSuccess: () => {
      utils.adminSavedViews.list.invalidate();
      toast.success("Vue favorite enregistrée.");
    },
    onError: saveError => toast.error(saveError.message || "Impossible d’enregistrer cette vue."),
  });
  const removeViewMutation = trpc.adminSavedViews.remove.useMutation({
    onSuccess: () => {
      setActiveSavedViewId(null);
      utils.adminSavedViews.list.invalidate();
      toast.success("Vue favorite supprimée.");
    },
    onError: removeError => toast.error(removeError.message || "Impossible de supprimer cette vue."),
  });
  const updateFromUrl = React.useCallback(() => {
    const next = parseCandidateListUrl(window.location.search);
    setSearchQuery(next.searchQuery);
    setStatusFilter(next.statusFilter);
    setPaymentFilter(next.paymentFilter);
    setScoreFilter(next.scoreFilter);
    setDestinationFilter(next.destinationFilter);
    setSortBy(next.sortBy);
    setPage(next.page);
    setPageSize(next.pageSize);
    setCvFilter(next.cvFilter);
    setEvaluationFilter(next.evaluationFilter);
    setAgeFilter(next.ageFilter ?? "all");
    setIdleFilter(next.idleFilter ?? "all");
    setAssigneeFilter(next.assigneeFilter ?? "all");
    setChannelFilter(next.channelFilter ?? "tous");
    setActionFilter(next.actionFilter ?? "all");
    setProcedureFilter(next.procedureFilter ?? "all");
  }, []);

  React.useEffect(() => {
    const nextUrl = `${window.location.pathname}${serializeCandidateListUrl(currentViewState)}${window.location.hash}`;
    if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== nextUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [currentViewState]);

  React.useEffect(() => {
    window.addEventListener("popstate", updateFromUrl);
    return () => window.removeEventListener("popstate", updateFromUrl);
  }, [updateFromUrl]);

  React.useEffect(() => {
    if (data?.page && data.page !== page) setPage(data.page);
  }, [data?.page, page]);

  const resetToFirstPage = () => setPage(1);

  const applySavedView = (viewId: string) => {
    if (viewId === "none") return;
    const selected = savedViewsQuery.data?.find(view => String(view.id) === viewId);
    if (!selected) return;
    const next = selected.state;
    setSearchQuery(next.searchQuery);
    setStatusFilter(next.statusFilter);
    setPaymentFilter(next.paymentFilter);
    setScoreFilter(next.scoreFilter);
    setDestinationFilter(next.destinationFilter);
    setSortBy(next.sortBy);
    setPage(next.page);
    setPageSize(next.pageSize as CandidatePageSize);
    setCvFilter(next.cvFilter ?? "all");
    setEvaluationFilter(next.evaluationFilter ?? "all");
    setAgeFilter(next.ageFilter ?? "all");
    setIdleFilter(next.idleFilter ?? "all");
    setAssigneeFilter(next.assigneeFilter ?? "all");
    setChannelFilter(next.channelFilter ?? "tous");
    setActionFilter(next.actionFilter ?? "all");
    setProcedureFilter(next.procedureFilter ?? "all");
    setActiveSavedViewId(selected.id);
  };

  const saveCurrentView = () => {
    const name = window.prompt("Nom de cette vue favorite :");
    if (!name?.trim()) return;
    saveViewMutation.mutate({ name: name.trim(), state: currentViewState });
  };

  const copyCurrentUrl = async () => {
    const url = `${window.location.origin}${window.location.pathname}${serializeCandidateListUrl(currentViewState)}`;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
      else {
        const input = document.createElement("textarea");
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        input.remove();
      }
      toast.success("Lien des filtres copié.");
    } catch {
      toast.error("Impossible de copier le lien.");
    }
  };

  const handleViewDetails = (candidate: Candidate, tab: "info" | "messages" | "ai-summary" | "interview" = "info") => {
    // Évaluation faite sans compte ni dossier : elle se traite dans le tableau des évaluations (pas de fiche 360° à ouvrir)
    if (candidate.source === "evaluation" || String(candidate.id).startsWith("evaluation_")) {
      window.location.assign(`/admin/ai-evaluations?q=${encodeURIComponent(String(candidate.id))}`);
      return;
    }
    setDetailInitialTab(tab);
    setSelectedCandidate(candidate);
    setIsDetailOpen(true);
  };

  /** Assigne (ou retire) le conseiller responsable des dossiers ouverts sélectionnés ; les comptes et évaluations sans dossier n'ont pas de responsable. */
  const runAssign = async () => {
    const sessionToken = getAdminSessionToken();
    if (!sessionToken || !assignTo) return;
    const targets = selectedRefs.filter((ref) => /^(online|agency)_\d+$/.test(ref));
    if (targets.length === 0) { toast.error("Sélectionnez au moins un dossier ouvert (en ligne ou agence)."); return; }
    const email = assignTo === "__none__" ? null : assignTo;
    if (!window.confirm(email ? `Assigner ${targets.length} dossier(s) à ${email} ?` : `Retirer le responsable de ${targets.length} dossier(s) ?`)) return;
    let done = 0;
    for (const candidateId of targets) {
      try { await assignAdvisor.mutateAsync({ sessionToken, candidateId, assigneeEmail: email }); done += 1; } catch { /* le suivant continue */ }
    }
    toast[done === targets.length ? "success" : "error"](`${done}/${targets.length} dossier(s) mis à jour.`);
    void refetch();
  };

  /** Ouvre la fiche du dossier avec l'éditeur d'évaluation prêt (compte sans dossier, dossier ouvert, ou évaluation reçue sans compte). */
  const handleOpenAndEvaluate = (candidate: Candidate) => {
    const url = openAndEvaluateUrl(candidate.id);
    if (!url) {
      toast.error("Référence de dossier non prise en charge pour cette action.");
      return;
    }
    window.location.assign(url);
  };

  const handleArchiveCandidate = (candidate: Candidate) => {
    const candidateId = String(candidate.id);
    if (!/^(online|agency|account)_\d+$/.test(candidateId)) {
      toast.error("Référence de dossier non prise en charge pour la corbeille.");
      return;
    }
    const confirmed = window.confirm(
      `Placer « ${candidate.fullName} » (${candidate.applicationNumber}) dans la corbeille réversible ?`,
    );
    if (!confirmed) return;
    const sessionToken = getAdminSessionToken();
    if (!sessionToken) {
      toast.error("Session administrateur requise. Reconnectez-vous.");
      return;
    }
    archiveCandidateMutation.mutate({
      sessionToken,
      candidateId,
      reason: `Archivage depuis Gestion des candidatures — ${candidate.applicationNumber}`,
      confirmation: "CORBEILLE",
    });
  };

  return (
    <main className="min-h-screen bg-gray-50 px-3 py-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6 flex flex-wrap items-center justify-between gap-3 sm:mb-8"
        >
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-gray-900 sm:text-4xl">
              Gestion des Candidatures
            </h1>
            <p className="mt-2 hidden text-gray-600 sm:block">
              Gérez et suivez toutes les candidatures reçues
            </p>
          </div>
          <Button
            type="button"
            className="bg-blue-600 hover:bg-blue-700"
            onClick={() => navigate("/admin/agency-dossiers")}
          >
            <Plus className="w-4 h-4 mr-2" />
            Nouvelle candidature
          </Button>
        </motion.div>

        {/* Quick Stats */}
        {/* Deux chiffres par ligne sur téléphone (avant : quatre grandes cartes empilées, un écran entier avant le Tableau du jour). */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 md:mb-8 md:grid-cols-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-lg shadow p-4 sm:p-6 border-l-4 border-blue-500"
          >
            <p className="text-gray-600 text-sm">Total candidatures</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 sm:mt-2 sm:text-3xl">
              {data?.stats.scopeTotal ?? totalCandidates}
            </p>
            {(data?.stats.withoutDossierCount ?? 0) > 0 && (
              <p className="mt-1 text-xs text-gray-500">dont {data?.stats.withoutDossierCount} compte(s) sans dossier</p>
            )}
          </motion.div>
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.1 }}
            className="bg-white rounded-lg shadow p-4 sm:p-6 border-l-4 border-purple-500"
          >
            <p className="text-gray-600 text-sm">En évaluation</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 sm:mt-2 sm:text-3xl">
              {data?.stats.stageCounts.evaluation ?? 0}
            </p>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.2 }}
            className="bg-white rounded-lg shadow p-4 sm:p-6 border-l-4 border-green-500"
          >
            <p className="text-gray-600 text-sm">Approuvées</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 sm:mt-2 sm:text-3xl">
              {data?.stats.stageCounts.approuve ?? 0}
            </p>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.3 }}
            className="bg-white rounded-lg shadow p-4 sm:p-6 border-l-4 border-orange-500"
          >
            <p className="text-gray-600 text-sm">Payées</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 sm:mt-2 sm:text-3xl">
              {data?.stats.paidCount ?? 0}
            </p>
          </motion.div>
        </div>

        <AdminPortraitReviewPanel candidates={candidates} />

        <DailyWorkboardPanel />

        <FollowUpAlertsPanel />

        {/* Filters */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6 rounded-lg bg-white p-4 shadow-md sm:p-6 md:mb-8"
          data-mobile-filters={showMobileFilters ? "open" : "closed"}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="refresh-bar">
            <p className="text-gray-600" role="status" aria-live="polite">
              {isFetching ? "Actualisation…" : dataUpdatedAt ? `À jour à ${new Date(dataUpdatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : "Chargement…"}
              {autoRefresh ? ` · actualisation automatique toutes les ${autoRefreshMs === 30_000 ? "30 s" : "2 min (connexion lente)"}` : " · actualisation automatique désactivée"}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching} data-testid="refresh-now">
                <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />Actualiser
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={toggleAutoRefresh} aria-pressed={autoRefresh} data-testid="refresh-auto-toggle">
                {autoRefresh ? "Désactiver l’actualisation auto" : "Activer l’actualisation auto"}
              </Button>
            </div>
          </div>
          {/* Sur téléphone, les filtres se replient derrière un bouton : la recherche reste visible et la liste arrive tout de suite. */}
          <Button type="button" variant="outline" size="sm" className="mb-3 w-full justify-between md:hidden" onClick={() => setShowMobileFilters((value) => !value)} aria-expanded={showMobileFilters} data-testid="mobile-filters-toggle">
            <span className="flex items-center gap-2"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" />{showMobileFilters ? "Masquer les filtres et le classement" : "Filtres et classement"}</span>
            {mobileActiveFilterCount > 0 && <span className="rounded-full bg-[#0B2A52] px-2 py-0.5 text-xs font-bold text-white">{mobileActiveFilterCount} actif(s)</span>}
          </Button>
          <div className="mb-5" data-mobile-collapsible data-testid="classement-rapide" role="tablist" aria-label="Classement rapide des candidats">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Classement rapide</p>
            <div className="flex flex-wrap gap-2">
              {([
                { id: "tous", label: "Tous", count: data?.tabCounts?.all, cv: "all", evaluation: "all", tone: "slate", sort: "priorite" },
                { id: "cv-a-traiter", label: "CV reçu à traiter", count: data?.tabCounts?.cvToProcess, cv: "a_traiter", evaluation: "all", tone: "emerald", sort: "soumission" },
                { id: "eval-cv", label: "Évaluation avec CV", count: data?.tabCounts?.evalCv, cv: "eval_cv", evaluation: "all", tone: "indigo", sort: "soumission" },
                { id: "eval-cv-a-evaluer", label: "Évaluation + CV à évaluer", count: data?.tabCounts?.evalCvToProcess, cv: "eval_cv", evaluation: "non_evalue", tone: "indigo", sort: "soumission" },
                { id: "non-evalues", label: "Non évalués", count: data?.tabCounts?.notEvaluated, cv: "all", evaluation: "non_evalue", tone: "amber", sort: "soumission" },
                { id: "evalues", label: "Déjà évalués", count: data?.tabCounts?.evaluated, cv: "all", evaluation: "evalue", tone: "slate", sort: "createdAt" },
              ] as const).map((tab) => {
                const active = cvFilter === tab.cv && evaluationFilter === tab.evaluation;
                const activeClass = tab.tone === "indigo" ? "border-indigo-700 bg-indigo-700 text-white" : tab.tone === "emerald" ? "border-emerald-700 bg-emerald-700 text-white" : tab.tone === "amber" ? "border-amber-600 bg-amber-600 text-white" : "border-[#0B2A52] bg-[#0B2A52] text-white";
                return (
                  <button key={tab.id} type="button" role="tab" aria-selected={active} data-testid={`classement-${tab.id}`} onClick={() => { setCvFilter(tab.cv); setEvaluationFilter(tab.evaluation); setSortBy(tab.sort); resetToFirstPage(); }} className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-semibold ${active ? activeClass : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"}`}>
                    {tab.label}
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${active ? "bg-white/25 text-white" : "bg-slate-100 text-slate-700"}`}>{tab.count ?? "…"}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="mb-5" data-mobile-collapsible data-testid="filtre-prochaine-action" role="group" aria-label="Filtrer par prochaine action">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Prochaine action à mener</p>
            <div className="flex flex-wrap gap-2">
              {NEXT_ACTION_KEYS.map((key) => {
                const active = actionFilter === key;
                const count = data?.actionCounts?.[key];
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    data-testid={`action-${key}`}
                    disabled={!active && count === 0}
                    onClick={() => { setActionFilter(active ? "all" : key); resetToFirstPage(); }}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-40 ${active ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"}`}
                  >
                    {NEXT_ACTION_CHIP_LABELS[key]}
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${active ? "bg-white/25 text-white" : "bg-slate-100 text-slate-700"}`}>{count ?? "…"}</span>
                  </button>
                );
              })}
              {actionFilter !== "all" && <button type="button" onClick={() => { setActionFilter("all"); resetToFirstPage(); }} className="text-sm text-blue-800 underline" data-testid="action-clear">Toutes les actions</button>}
              {bilanMismatches.total > 0 && (
                <button type="button" onClick={() => setMismatchOpen(true)} data-testid="bilan-mismatch-open" className="ml-auto inline-flex items-center gap-2 rounded-full border border-red-400 bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-950 hover:bg-red-100">
                  ⚠ Bilans envoyés au mauvais nom <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold">{bilanMismatches.total}</span>
                </button>
              )}
              {unused.total > 0 && (
                <button type="button" onClick={() => setUnusedOpen(true)} data-testid="unused-accesses-open" className="ml-auto inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-950 hover:bg-amber-100">
                  Accès jamais finalisés <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold">{unused.total}</span>
                </button>
              )}
              {duplicates.total > 0 && (
                <button type="button" onClick={() => { setDuplicateFocus(null); setDuplicatesOpen(true); }} data-testid="duplicates-open" className={`${unused.total > 0 ? "" : "ml-auto "}inline-flex items-center gap-2 rounded-full border border-rose-300 bg-rose-50 px-3 py-1.5 text-sm font-semibold text-rose-900 hover:bg-rose-100`}>
                  Doublons probables <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold">{duplicates.total}</span>
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4" data-filter-grid>
            <div className="relative lg:col-span-2">
              <Search className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
              <Input
                ref={searchInputRef}
                placeholder="Rechercher : nom, e-mail, téléphone, n° de dossier, pays… (touche /)"
                aria-label="Rechercher un candidat"
                data-testid="candidate-search"
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); resetToFirstPage(); }}
                maxLength={200}
                className="pl-10 pr-10"
              />
              {searchQuery && (
                <button type="button" aria-label="Effacer la recherche" data-testid="candidate-search-clear" onClick={() => { setSearchQuery(""); resetToFirstPage(); searchInputRef.current?.focus(); }} className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 hover:bg-slate-100 hover:text-gray-900">×</button>
              )}
            </div>

            <div data-testid="cv-filter">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">CV</p>
              <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrer selon le CV">
                {([
                  ["eval_cv", `Évaluation avec CV${data?.tabCounts ? ` (${data.tabCounts.evalCv})` : ""}`],
                  ["a_traiter", `CV reçu à traiter${data?.stats ? ` (${data.stats.cvToProcessCount})` : ""}`],
                  ["recu", `CV reçu${data?.stats ? ` (${data.stats.cvReceivedCount})` : ""}`],
                  ["sans", "Sans CV"],
                  ["all", "Tous"],
                ] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={cvFilter === value} onClick={() => { setCvFilter(value); resetToFirstPage(); }} className={`h-9 rounded-md border px-3 text-sm font-semibold ${cvFilter === value ? "border-[#0B2A52] bg-[#0B2A52] text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"}`}>{label}</button>
                ))}
              </div>
            </div>

            {bilanReadyQuery.data?.enabled && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Bilans</p>
                <a href="/admin/bilans" className="inline-flex h-9 items-center rounded-md border border-emerald-300 bg-emerald-50 px-3 text-sm font-semibold text-emerald-900 hover:bg-emerald-100" data-testid="bilans-prets-link">
                  Bilan prêt à valider ({bilansReadyCount})
                </a>
              </div>
            )}

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Étape</p>
            <Select value={statusFilter} onValueChange={(value) => { setStatusFilter(value); resetToFirstPage(); }}>
              <SelectTrigger aria-label="Filtrer par étape">
                <SelectValue placeholder="Étape" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tous">Toutes les étapes</SelectItem>
                {DOSSIER_STAGES.map((stage) => (
                  <SelectItem key={stage.id} value={stage.id}>
                    {stage.label}{data?.stats ? ` (${data.stats.stageCounts[stage.id] ?? 0})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            </div>

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Paiement</p>
            <Select value={paymentFilter} onValueChange={(value) => { setPaymentFilter(value); resetToFirstPage(); }}>
              <SelectTrigger aria-label="Filtrer par paiement">
                <SelectValue placeholder="Paiement" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tous">Tous</SelectItem>
                <SelectItem value="paye">Payé</SelectItem>
                <SelectItem value="en_attente">En attente</SelectItem>
                <SelectItem value="non_paye">Non payé</SelectItem>
              </SelectContent>
            </Select>
            </div>

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Score</p>
            <Select value={scoreFilter} onValueChange={(value) => { setScoreFilter(value); resetToFirstPage(); }}>
              <SelectTrigger aria-label="Filtrer par score">
                <SelectValue placeholder="Score" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tous">Tous</SelectItem>
                <SelectItem value="excellent">Excellent</SelectItem>
                <SelectItem value="bon">Bon</SelectItem>
                <SelectItem value="moyen">Moyen</SelectItem>
                <SelectItem value="faible">Faible</SelectItem>
              </SelectContent>
            </Select>
            </div>

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Destination</p>
            <Select value={destinationFilter} onValueChange={(value) => { setDestinationFilter(value); resetToFirstPage(); }}>
              <SelectTrigger aria-label="Filtrer par destination"><SelectValue placeholder="Destination" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="tous">Toutes destinations</SelectItem>
                {destinationFilter !== "tous" && !destinations.includes(destinationFilter) && <SelectItem value={destinationFilter}>{destinationFilter}</SelectItem>}
                {destinations.map(destination => <SelectItem key={destination} value={destination}>{destination}</SelectItem>)}
              </SelectContent>
            </Select>
            </div>

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Type de procédure</p>
            <Select value={procedureFilter} onValueChange={(value) => { setProcedureFilter(value as ProcedureFilter); resetToFirstPage(); }}>
              <SelectTrigger aria-label="Filtrer par type de procédure" data-testid="procedure-filter"><SelectValue placeholder="Type de procédure" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes les procédures</SelectItem>
                {PROCEDURE_KINDS.map((kind) => <SelectItem key={kind} value={kind}>{procedureKindShortLabel(kind)}</SelectItem>)}
              </SelectContent>
            </Select>
            </div>

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Canal d’arrivée</p>
            <Select value={channelFilter} onValueChange={(value) => { setChannelFilter(value as "tous" | AcquisitionChannel); resetToFirstPage(); }}>
              <SelectTrigger aria-label="Filtrer par canal d’arrivée" data-testid="channel-filter"><SelectValue placeholder="Canal" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="tous">Tous les canaux</SelectItem>
                {(Object.keys(CHANNEL_LABELS) as AcquisitionChannel[]).map((channel) => <SelectItem key={channel} value={channel}>{CHANNEL_LABELS[channel]}</SelectItem>)}
              </SelectContent>
            </Select>
            <label className="mt-2 flex items-center gap-2 text-xs text-gray-600">
              <input type="checkbox" checked={showTestRecords} onChange={(event) => { setShowTestRecords(event.target.checked); resetToFirstPage(); }} data-testid="show-test-records" />
              Afficher les données de test
            </label>
            </div>

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Responsable</p>
            <Select value={assigneeFilter} onValueChange={(value) => { setAssigneeFilter(value); resetToFirstPage(); }}>
              <SelectTrigger aria-label="Filtrer par conseiller responsable" data-testid="assignee-filter"><SelectValue placeholder="Responsable" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les dossiers</SelectItem>
                <SelectItem value="mine">Mes dossiers</SelectItem>
                <SelectItem value="none">Sans responsable</SelectItem>
                {(advisorsQuery.data?.advisors ?? []).map((advisor) => <SelectItem key={advisor.email} value={advisor.email}>{advisor.fullName}</SelectItem>)}
              </SelectContent>
            </Select>
            </div>

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Ancienneté</p>
            <Select value={ageFilter} onValueChange={(value) => { setAgeFilter(value as AgeFilter); resetToFirstPage(); }}>
              <SelectTrigger aria-label="Filtrer par ancienneté du dossier" data-testid="age-filter"><SelectValue placeholder="Ancienneté" /></SelectTrigger>
              <SelectContent>
                {AGE_FILTERS.map((value) => <SelectItem key={value} value={value}>{AGE_FILTER_LABELS[value]}</SelectItem>)}
              </SelectContent>
            </Select>
            </div>

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Sans mouvement</p>
            <Select value={idleFilter} onValueChange={(value) => { setIdleFilter(value as IdleFilter); resetToFirstPage(); }}>
              <SelectTrigger aria-label="Filtrer les dossiers sans changement d’étape" data-testid="idle-filter"><SelectValue placeholder="Sans mouvement" /></SelectTrigger>
              <SelectContent>
                {IDLE_FILTERS.map((value) => <SelectItem key={value} value={value}>{IDLE_FILTER_LABELS[value]}</SelectItem>)}
              </SelectContent>
            </Select>
            </div>

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Tri</p>
            <Select value={sortBy} onValueChange={(value) => { setSortBy(value as "createdAt" | "fullName" | "score" | "priorite" | "soumission" | "retard" | "pays"); resetToFirstPage(); }}>
              <SelectTrigger aria-label="Trier les candidats"><SelectValue placeholder="Trier" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="priorite">Priorité : CV à traiter d’abord</SelectItem>
                <SelectItem value="soumission">Ordre de soumission (plus anciens d’abord)</SelectItem>
                <SelectItem value="retard">Retard de traitement (sans mouvement le plus long d’abord)</SelectItem>
                <SelectItem value="createdAt">Plus récents</SelectItem>
                <SelectItem value="fullName">Nom du candidat</SelectItem>
                <SelectItem value="score">Score décroissant</SelectItem>
                <SelectItem value="pays">Pays puis type de procédure</SelectItem>
              </SelectContent>
            </Select>
            </div>
          </div>
          {(() => {
            const cvLabels: Record<string, string> = { eval_cv: "Évaluation avec CV", a_traiter: "CV reçu à traiter", recu: "CV reçu", sans: "Sans CV" };
            const evalLabels: Record<string, string> = { evalue: "Déjà évalués", non_evalue: "Non évalués" };
            const active: Array<{ key: string; label: string; clear: () => void }> = [];
            if (searchQuery) active.push({ key: "q", label: `Recherche : « ${searchQuery} »`, clear: () => setSearchQuery("") });
            if (cvFilter !== "all") active.push({ key: "cv", label: cvLabels[cvFilter] ?? cvFilter, clear: () => setCvFilter("all") });
            if (evaluationFilter !== "all") active.push({ key: "ev", label: evalLabels[evaluationFilter] ?? evaluationFilter, clear: () => setEvaluationFilter("all") });
            if (statusFilter !== "tous") active.push({ key: "status", label: `Étape : ${statusFilter}`, clear: () => setStatusFilter("tous") });
            if (paymentFilter !== "tous") active.push({ key: "payment", label: `Paiement : ${paymentFilter}`, clear: () => setPaymentFilter("tous") });
            if (scoreFilter !== "tous") active.push({ key: "score", label: `Score : ${scoreFilter}`, clear: () => setScoreFilter("tous") });
            if (destinationFilter !== "tous") active.push({ key: "destination", label: `Destination : ${destinationFilter}`, clear: () => setDestinationFilter("tous") });
            if (procedureFilter !== "all") active.push({ key: "procedure", label: `Procédure : ${procedureKindShortLabel(procedureFilter)}`, clear: () => setProcedureFilter("all") });
            if (ageFilter !== "all") active.push({ key: "age", label: `Ancienneté : ${AGE_FILTER_LABELS[ageFilter].toLowerCase()}`, clear: () => setAgeFilter("all") });
            if (idleFilter !== "all") active.push({ key: "idle", label: IDLE_FILTER_LABELS[idleFilter], clear: () => setIdleFilter("all") });
            if (active.length === 0) return null;
            return (
              <div className="mt-4 flex flex-wrap items-center gap-2" data-testid="active-filters" aria-label="Filtres actifs">
                <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">Filtres actifs</span>
                {active.map((item) => (
                  <button key={item.key} type="button" onClick={() => { item.clear(); resetToFirstPage(); }} title="Retirer ce filtre" className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100">
                    {item.label}<span aria-hidden="true">×</span><span className="sr-only">Retirer ce filtre</span>
                  </button>
                ))}
                <button type="button" data-testid="reset-all-filters" onClick={() => { setSearchQuery(""); setCvFilter("all"); setEvaluationFilter("all"); setStatusFilter("tous"); setPaymentFilter("tous"); setScoreFilter("tous"); setDestinationFilter("tous"); setProcedureFilter("all"); setAgeFilter("all"); setIdleFilter("all"); setSortBy("priorite"); resetToFirstPage(); }} className="text-xs font-semibold text-[#0B2A52] underline underline-offset-2">Tout réinitialiser</button>
              </div>
            );
          })()}
          <div className="mt-4 flex flex-wrap items-center gap-2" data-mobile-collapsible>
            <Button type="button" variant={sortBy === "pays" ? "default" : "outline"} size="sm" aria-pressed={sortBy === "pays"} data-testid="classer-pays-procedure"
              onClick={() => { setSortBy(sortBy === "pays" ? "priorite" : "pays"); resetToFirstPage(); }}>
              <Globe2 className="w-4 h-4 mr-2" />{sortBy === "pays" ? "Masquer le classement par pays" : "Classer par pays et procédure"}
            </Button>
          </div>
          {sortBy === "pays" && (
            <DossierClassificationPanel
              classification={classification}
              loading={isFetching}
              destinationFilter={destinationFilter}
              procedureFilter={procedureFilter}
              onPick={(destination, procedure) => { setDestinationFilter(destination); setProcedureFilter(procedure); resetToFirstPage(); }}
              onClear={() => { setDestinationFilter("tous"); setProcedureFilter("all"); resetToFirstPage(); }}
            />
          )}
          <div className="flex items-center justify-between mt-4 text-sm">
            <p className="font-medium text-gray-700">
              {isLoading ? "Mise à jour du compteur..." : `${totalCandidates} dossier(s) correspondant aux filtres`}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Select value={activeSavedViewId ? String(activeSavedViewId) : "none"} onValueChange={applySavedView}>
                <SelectTrigger aria-label="Vues favorites" className="h-8 w-[160px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Vues favorites</SelectItem>
                  {(savedViewsQuery.data ?? []).map(view => <SelectItem key={view.id} value={String(view.id)}>{view.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" onClick={saveCurrentView} disabled={saveViewMutation.isPending}>
                <Bookmark className="w-4 h-4 mr-2" />Enregistrer
              </Button>
              {activeSavedViewId && <Button variant="ghost" size="sm" onClick={() => removeViewMutation.mutate({ id: activeSavedViewId })} disabled={removeViewMutation.isPending}>Supprimer la vue</Button>}
              <Button variant="outline" size="sm" onClick={copyCurrentUrl}>
                <Copy className="w-4 h-4 mr-2" />Copier le lien
              </Button>
              <Button variant="outline" size="sm" onClick={() => void sendCountryFormsToRegistered()} disabled={countryFormsBackfillMutation.isPending} data-testid="send-country-forms-backfill">
                {countryFormsBackfillMutation.isPending ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Mail className="w-4 h-4 mr-2" />}Envoyer les formulaires pays
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPilotageOpen(true)} data-testid="pilotage-open" title="À faire aujourd’hui, charge des conseillers, santé des données">
                <Gauge className="w-4 h-4 mr-2" />Pilotage du jour
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!reviewQueue.data?.next}
                onClick={() => { const url = reviewSeriesUrl(reviewQueue.data?.next?.id); if (url) window.location.assign(url); }}
                data-testid="review-series-start"
                title="Ouvre le dossier dont les pièces attendent depuis le plus longtemps, puis enchaîne"
              >
                <ClipboardCheck className="w-4 h-4 mr-2" />Contrôler les pièces en série{reviewQueue.data ? ` (${reviewQueue.data.remaining})` : ""}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setBulkImportOpen(true)} data-testid="bulk-import-open">
                <FileUp className="w-4 h-4 mr-2" />Importer un fichier
              </Button>
              <Button variant="outline" size="sm" onClick={() => exportMutation.mutate(filterInput)} disabled={exportMutation.isPending || isLoading}>
                <Download className="w-4 h-4 mr-2" />{exportMutation.isPending ? "Export en cours..." : "Exporter"}
              </Button>
            </div>
          </div>
        </motion.div>

        {/* Candidates Table */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-lg shadow-md overflow-hidden"
        >
          {selectedRefs.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm" data-testid="selection-bar" role="status">
              <span className="font-semibold text-green-900">{selectedRefs.length} sélectionné(s)</span>
              <Button type="button" size="sm" className="bg-green-600 text-white hover:bg-green-700" disabled={relancableSelected === 0} onClick={() => setRelanceOpen(true)} data-testid="relance-batch-open">
                Relancer par WhatsApp ({relancableSelected})
              </Button>
              <Select value={assignTo} onValueChange={setAssignTo}>
                <SelectTrigger className="h-8 w-52 bg-white" aria-label="Choisir le conseiller à assigner" data-testid="assign-select"><SelectValue placeholder="Assigner à…" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Retirer le responsable</SelectItem>
                  {(advisorsQuery.data?.advisors ?? []).map((advisor) => <SelectItem key={advisor.email} value={advisor.email}>{advisor.fullName}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button type="button" size="sm" variant="outline" className="bg-white" disabled={!assignTo || assignAdvisor.isPending} onClick={() => void runAssign()} data-testid="assign-run">Assigner ({selectedRefs.filter((ref) => /^(online|agency)_\d+$/.test(ref)).length})</Button>
              <Button type="button" size="sm" variant="outline" className="bg-white" onClick={() => setAdvanceOpen(true)} data-testid="stage-advance-open">
                Faire avancer d’une étape
              </Button>
              <button type="button" className="text-green-900 underline" onClick={() => setSelectedRefs([])} data-testid="selection-clear">Tout désélectionner</button>
            </div>
          )}
          <div className="overflow-x-auto" role="region" aria-label="Liste des candidats (défilement horizontal)" tabIndex={0}>
            {/* admin-stack-table : sous 768 px, chaque ligne devient une fiche lisible sans défilement horizontal (statut, paiement et actions visibles). */}
            <table className="admin-stack-table w-full">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="w-10 px-3 py-3">
                    <input
                      type="checkbox"
                      aria-label="Sélectionner tous les candidats de la page"
                      data-testid="select-all"
                      checked={filteredCandidates.length > 0 && filteredCandidates.every((candidate) => selectedRefs.includes(String(candidate.id)))}
                      onChange={(event) => setSelectedRefs(event.target.checked ? filteredCandidates.map((candidate) => String(candidate.id)) : [])}
                    />
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700">
                    Candidat
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700">
                    Destination
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700">
                    Score
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700">
                    Statut
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700">
                    Paiement
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredCandidates.map((candidate, idx) => (
                  <React.Fragment key={candidate.id}>
                  {sortBy === "pays" && (idx === 0 || countryKeyOf(filteredCandidates[idx - 1].destination) !== countryKeyOf(candidate.destination)) && (() => {
                    const label = formatDestinationLabel(candidate.destination);
                    const country = classification?.countries.find((item) => item.key === countryKeyOf(candidate.destination));
                    return (
                      <tr className="border-b bg-slate-100" data-testid="groupe-pays">
                        <td colSpan={8} className="px-6 py-2 text-sm font-bold text-[#0B2A52]">
                          {label}
                          {country && <span className="ml-2 text-xs font-semibold text-slate-600">{country.total} dossier(s) · {country.procedures.map((item) => `${item.shortLabel} ${item.count}`).join(" · ")}</span>}
                        </td>
                      </tr>
                    );
                  })()}
                  <motion.tr
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: idx * 0.05 }}
                    className="border-b hover:bg-gray-50 transition-colors"
                  >
                    <td className="px-3 py-4">
                      <input type="checkbox" aria-label={`Sélectionner ${candidate.fullName}`} data-testid="select-row" checked={selectedRefs.includes(String(candidate.id))} onChange={() => toggleSelected(String(candidate.id))} />
                    </td>
                    <td className="px-6 py-4">
                      <div>
                        <p className="font-semibold text-gray-900">
                          {candidate.fullName}
                        </p>
                        <p className="text-xs text-gray-500">
                          {candidate.applicationNumber}
                        </p>
                        {sortBy === "soumission" && (
                          <p className="mt-0.5 text-xs font-semibold text-slate-700" data-testid="submission-rank">
                            N° {(page - 1) * pageSize + idx + 1} dans la file · soumis le {new Date(candidate.createdAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}
                          </p>
                        )}
                        {(() => {
                          const action = nextActionFor(candidate);
                          const tone = action.tone === "urgent" ? "text-red-700" : action.tone === "todo" ? "text-blue-800" : action.tone === "wait" ? "text-amber-700" : "text-emerald-700";
                          return <p className={`mt-1 text-xs font-semibold ${tone}`} data-testid="next-action">→ {action.label}</p>;
                        })()}
                        {(() => {
                          const delay = processingDelay({ stage: candidate.stage ?? dossierStageOf(candidate.status), source: candidate.source, lastMovementAt: (candidate as { lastMovementAt?: string | Date }).lastMovementAt });
                          return delay.tone === "late" || delay.tone === "soon" ? (
                            <span className={`mr-1 mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${delay.tone === "late" ? "bg-red-100 text-red-900" : "bg-amber-100 text-amber-900"}`} data-testid="delay-badge" data-tone={delay.tone} title={`Sans mouvement depuis ${delay.daysIn} j · délai indicatif de l’étape : ${delay.targetDays} j`}>{delay.label}</span>
                          ) : null;
                        })()}
                        {(candidate as { assignedTo?: string | null }).assignedTo && <span className="mr-1 mt-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800" data-testid="assignee-badge" title="Conseiller responsable">👤 {(candidate as { assignedTo?: string | null }).assignedTo}</span>}
                        <RelanceButton row={candidate as never} lastAt={relanceLog.data?.[String(candidate.id)]?.at} />
                        {duplicates.index[String(candidate.id)] && <DuplicateBadge onOpen={() => { setDuplicateFocus(duplicates.index[String(candidate.id)]); setDuplicatesOpen(true); }} />}
                        {(candidate.evaluationWithCv || candidate.cvReceived) && (
                          <a href={`/admin/bilans?q=${encodeURIComponent(candidate.email)}`} className={`mr-1 mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${candidate.evaluated ?? candidate.bilanSent ? "bg-slate-100 text-slate-700" : "bg-emerald-100 text-emerald-900"}`} data-testid="cv-badge" title={candidate.evaluated ?? candidate.bilanSent ? "CV reçu, déjà évalué — ouvrir le bilan" : "CV reçu, bilan à préparer — ouvrir le bilan"}>
                            {candidate.bilanSent ? "CV reçu · bilan envoyé" : (candidate.evaluated ?? false) ? "CV reçu · évalué" : "CV reçu"}
                            {candidate.evaluationWithCv ? <span data-testid="badge-evaluation-cv"> · avec l’évaluation</span> : null}
                          </a>
                        )}
                        <span className={`mr-1 mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${candidate.evaluated ? "bg-sky-100 text-sky-900" : "bg-amber-100 text-amber-900"}`} data-testid="evaluation-badge" title={candidate.evaluated ? "Évaluation faite (bilan envoyé ou validation conseiller)" : "Pas encore évalué"}>
                          {candidate.evaluated ? "Évalué" : "Non évalué"}
                        </span>
                        {candidate.source === "evaluation" && (
                          <span className="mt-1 inline-block rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-900" data-testid="evaluation-only-badge" title="Évaluation envoyée sans créer de compte : à traiter dans le tableau des évaluations">
                            Évaluation sans compte
                          </span>
                        )}
                        {candidate.source === "compte" && (
                          <span className="mt-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700" title="Compte inscrit qui n’a pas encore de dossier ouvert">
                            Compte sans dossier
                          </span>
                        )}
                        {candidate.channel && candidate.channel !== "direct" && (
                          <span className="ml-1 mt-1 inline-block rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-900" title={candidate.campaign ? `Campagne : ${candidate.campaign}` : "Canal d’arrivée"} data-testid="channel-badge">
                            {CHANNEL_LABELS[candidate.channel]}{candidate.campaign ? ` · ${candidate.campaign}` : ""}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-700">
                      {formatDestinationLabel(candidate.destination)}
                      {(() => {
                        const kind = procedureKindOfVisa(candidate.visaType);
                        return <span className="mt-1 block w-fit rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-900" data-testid="procedure-badge" data-kind={kind} title={`${procedureKindLabel(kind)}${candidate.visaType && kind !== "autre" ? ` (${candidate.visaType})` : ""}`}>{procedureKindShortLabel(kind)}</span>;
                      })()}
                    </td>
                    <td className="px-6 py-4">
                      {candidate.scoreKnown === false ? (
                        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-400" title="Score non calculé pour ce candidat" data-testid="score-unknown">—</span>
                      ) : (
                        <div
                          className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold border ${getScoreColor(candidate.scoringBadge)}`}
                        >
                          {candidate.scoringTotal}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-block px-3 py-1 rounded-full text-xs font-semibold ${dossierStageMeta(dossierStageOf(candidate.status)).tone}`}
                        title={`Étape : ${dossierStageMeta(dossierStageOf(candidate.status)).label}`}
                      >
                        {candidate.statusLabel ?? dossierStatusLabel(candidate.status)}
                      </span>
                      <CompletenessBadge value={completeness.data?.[String(candidate.id)]} loading={completeness.isLoading} />
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`text-sm font-semibold ${
                          candidate.paymentStatus === "paye"
                            ? "text-green-700"
                            : candidate.paymentStatus === "en_attente"
                              ? "text-orange-700"
                              : "text-red-700"
                        }`}
                      >
                        {candidate.paymentStatus === "paye"
                          ? "✓ Payé"
                          : candidate.paymentStatus === "en_attente"
                            ? "⏳ En attente"
                            : "✗ Non payé"}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-blue-300 text-blue-900 hover:bg-blue-50"
                          onClick={() => handleOpenAndEvaluate(candidate)}
                          aria-label={`Ouvrir le dossier et commencer l’évaluation de ${candidate.fullName}`}
                          title="Ouvrir le dossier et commencer l’évaluation"
                          data-testid="open-and-evaluate"
                        >
                          <ClipboardCheck className="mr-1 h-4 w-4" aria-hidden="true" />
                          {candidate.evaluated ? "Rouvrir l’évaluation" : "Ouvrir & évaluer"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleViewDetails(candidate)}
                          aria-label={`Ouvrir la fiche de ${candidate.fullName}`}
                          title="Ouvrir la fiche"
                        >
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Renvoyer l’e-mail de confirmation"
                          aria-label={`Renvoyer l’e-mail de confirmation à ${candidate.fullName}`}
                          onClick={() => resendConfirmationMutation.mutate({ candidateId: String(candidate.id) })}
                          disabled={resendConfirmationMutation.isPending || !candidate.email || candidate.source === "compte"}
                        >
                          {resendConfirmationMutation.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="sm" variant="ghost" aria-label={`Autres actions pour ${candidate.fullName}`} title="Autres actions">
                              <MoreVertical className="w-4 h-4" aria-hidden="true" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => handleOpenAndEvaluate(candidate)}>
                              <ClipboardCheck className="w-4 h-4 mr-2" />
                              Ouvrir le dossier et commencer l’évaluation
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled={candidate.source === "compte"} onClick={() => handleViewDetails(candidate, "info")}>
                              <Edit className="w-4 h-4 mr-2" />
                              Modifier
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleViewDetails(candidate, "messages")}>
                              <MessageSquare className="w-4 h-4 mr-2" />
                              Envoyer message
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-red-600"
                              disabled={archiveCandidateMutation.isPending || candidate.source === "compte"}
                              onClick={() => handleArchiveCandidate(candidate)}
                            >
                              <Trash2 className="w-4 h-4 mr-2" />
                              Supprimer
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </motion.tr>
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {error && <div className="px-6 py-4 text-sm text-red-600">Impossible de charger les candidats : {error.message}</div>}

          {filteredCandidates.length === 0 && (
            <div className="text-center py-12">
              <AlertCircle className="w-12 h-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-600">Aucune candidature trouvée</p>
            </div>
          )}
          {totalCandidates > 0 && (
            <div className="flex flex-col gap-3 border-t px-6 py-4 text-sm text-gray-600 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex items-center gap-2">
                <span>Page {page} sur {totalPages}</span>
                <Select value={String(pageSize)} onValueChange={(value) => { setPageSize(Number(value) as CandidatePageSize); resetToFirstPage(); }}>
                  <SelectTrigger className="h-8 w-[148px]" aria-label="Dossiers par page"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CANDIDATE_PAGE_SIZES.map(size => <SelectItem key={size} value={String(size)}>{size} dossiers / page</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <Button variant="outline" size="sm" onClick={() => setPage(current => Math.max(1, current - 1))} disabled={page <= 1 || isLoading}>Précédent</Button>
                {getPageTokens(page, totalPages).map((token, index) => token === "ellipsis" ? (
                  <span key={`ellipsis-${index}`} className="px-1 text-gray-400">…</span>
                ) : (
                  <Button key={token} size="sm" variant={token === page ? "default" : "outline"} onClick={() => setPage(token)} disabled={token === page || isLoading}>{token}</Button>
                ))}
                <Button variant="outline" size="sm" onClick={() => setPage(current => Math.min(totalPages, current + 1))} disabled={page >= totalPages || isLoading}>Suivant</Button>
              </div>
            </div>
          )}
        </motion.div>
      </div>

      {/* Detail Modal */}
      <CandidateDetailModal
        candidate={selectedCandidate}
        isOpen={isDetailOpen}
        initialTab={detailInitialTab}
        onClose={() => {
          setIsDetailOpen(false);
          setDetailInitialTab("info");
        }}
      />

      <StageAdvanceDialog refs={selectedRefs} labels={Object.fromEntries(filteredCandidates.map((candidate) => [String(candidate.id), { fullName: candidate.fullName, reference: candidate.applicationNumber }]))} open={advanceOpen} onOpenChange={setAdvanceOpen} onDone={() => { void refetch(); }} />
      <DossierBulkImportDialog open={bulkImportOpen} onOpenChange={setBulkImportOpen} onImported={() => { void refetch(); }} />
      <PilotageCenterDialog open={pilotageOpen} onOpenChange={setPilotageOpen} />
      <BilanNameMismatchDialog items={bilanMismatches.items} open={mismatchOpen} onOpenChange={setMismatchOpen} />
      <UnusedAccessesDialog items={unused.items} open={unusedOpen} onOpenChange={setUnusedOpen} />
      <DuplicatesDialog groups={duplicates.groups} open={duplicatesOpen} onOpenChange={(open) => { setDuplicatesOpen(open); if (!open) setDuplicateFocus(null); }} focusKey={duplicateFocus} />
      <RelanceBatchDialog rows={selectedRows as never} open={relanceOpen} onOpenChange={setRelanceOpen} lastByRef={relanceLog.data ?? {}} />
      <Dialog open={Boolean(csvPreview)} onOpenChange={(open) => { if (!open) setCsvPreview(null); }}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Aperçu de l’export ({csvPreview?.count ?? 0} candidat(s))</DialogTitle>
            <DialogDescription>Vérifiez les premières lignes avant de télécharger le fichier CSV complet.</DialogDescription>
          </DialogHeader>
          <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50">
                <tr>{csvPreview?.headers.map((header, index) => <th key={index} className="whitespace-nowrap border-b border-slate-200 px-3 py-2 font-semibold text-slate-700">{header}</th>)}</tr>
              </thead>
              <tbody>
                {csvPreview?.rows.map((row, rowIndex) => (
                  <tr key={rowIndex} className="odd:bg-white even:bg-slate-50/60">
                    {row.map((cell, cellIndex) => <td key={cellIndex} className="max-w-[220px] truncate border-b border-slate-100 px-3 py-1.5 text-slate-600" title={cell}>{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {csvPreview && csvPreview.count > csvPreview.rows.length && <p className="text-xs text-slate-500">Aperçu limité aux {csvPreview.rows.length} premières lignes sur {csvPreview.count}.</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCsvPreview(null)}>Annuler</Button>
            <Button type="button" onClick={downloadCsvPreview}><Download className="mr-2 h-4 w-4" />Télécharger le CSV complet</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
