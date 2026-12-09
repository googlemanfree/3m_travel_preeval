import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  ExternalLink,
  FileText,
  FileCheck2,
  FolderPlus,
  Mail,
  RefreshCw,
  Search,
  UserRound,
  X,
} from "lucide-react";
import { isOpenableStoredUrl } from "@shared/storedFileUrl";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useToast } from "@/components/ui/use-toast";
import { ADMIN_DOSSIER_POLL_MS, adminDossierPolling, formatAdminSyncTime } from "@shared/adminSync";
import { getCandidateDestinationOption } from "@shared/candidateDestinationOptions";
import { ADMIN_PROCEDURE_TYPES } from "@shared/dossierProcedureSelection";
import { CountrySelect } from "@/components/CountryPicker";
import { BilanStatusChips, type AccountBilanStatus } from "@/components/BilanStatusChips";
import { AccountOrderingBar, SortHeader, useAccountView } from "@/components/AccountOrderingBar";
import { arrangeAccounts, isUnevaluatedWithCv } from "@shared/accountOrdering";

type PreDossierAccount = {
  id: number;
  fullName: string;
  email: string;
  phone: string | null;
  destinationPreference: string | null;
  dossierStatus: string;
  emailVerified: boolean;
  createdAt: string | Date;
  lastLoginAt: string | Date | null;
  documentsCount: number;
  hasCv?: boolean;
  cvFileUrl?: string | null;
  cvFileName?: string | null;
  evaluationDocuments?: Array<{ id: number; name: string; type: string; url: string | null; uploadedAt: string | Date | null }>;
  evaluationWithoutCv?: boolean;
  pendingEvaluationReference?: string | null;
  evaluationValidated?: boolean;
  paymentValidated?: boolean;
  paymentProofUrl?: string | null;
  paymentReference?: string | null;
  paymentValidatedAt?: string | null;
  accountReference?: string;
  referenceView?: { label: string; secondaryLabel: string | null; activated: boolean };
  bilan?: AccountBilanStatus | null;
  preferredDestinations?: string[];
  visaType?: string | null;
};

function formatDate(value: string | Date | null) {
  return value
    ? new Date(value).toLocaleString("fr-FR", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
}

type PreDossierListFilter =
  | "all"
  | "payment_pending"
  | "eval_pending"
  | "ready"
  | "without_cv"
  | "unevaluated_cv";

export default function AdminPreDossierAccountsPanel({
  sessionToken,
  onOpenCandidate,
  activateAccountId = null,
  onActivateAccountConsumed,
}: {
  sessionToken: string;
  /** Ouvre la fiche 360° (account_N) — même geste que les autres listes admin. */
  onOpenCandidate?: (openId: string) => void;
  /** Depuis la fiche 360° : ouvre automatiquement le dialogue d’activation pour ce compte. */
  activateAccountId?: number | null;
  onActivateAccountConsumed?: () => void;
}) {
  const { toast } = useToast();
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [listFilter, setListFilter] = useState<PreDossierListFilter>("all");
  const [accountView, setAccountView] = useAccountView();
  const [selected, setSelected] = useState<PreDossierAccount | null>(null);
  const [paymentPreview, setPaymentPreview] = useState<PreDossierAccount | null>(null);
  useEffect(() => {
    const timeoutId = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      250
    );
    return () => window.clearTimeout(timeoutId);
  }, [search]);
  const [destination, setDestination] = useState("canada");
  const [visaType, setVisaType] = useState("Études");
  const [adminNotes, setAdminNotes] = useState("");
  const [offlineChannel, setOfflineChannel] = useState<
    "agence" | "appel" | "email"
  >("agence");
  const [offlineNote, setOfflineNote] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  // Photo indisponible : le motif est obligatoire quand seule la référence est fournie.
  const [noProofReason, setNoProofReason] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [additionalProcedureEnabled, setAdditionalProcedureEnabled] = useState(false);
  const [additionalDestination, setAdditionalDestination] = useState("france");
  const [additionalVisaType, setAdditionalVisaType] = useState("Études");
  const [additionalPaymentReference, setAdditionalPaymentReference] = useState("");
  const [additionalPaymentAmount, setAdditionalPaymentAmount] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [proofUploadProgress, setProofUploadProgress] = useState(0);
  const [proofUploadConfirmed, setProofUploadConfirmed] = useState(false);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [isProofDragActive, setIsProofDragActive] = useState(false);
  const proofInputRef = useRef<HTMLInputElement | null>(null);
  const [activationSuccess, setActivationSuccess] = useState<{
    previousAccountReference: string;
    dossierReference: string;
    agencyDossierId?: number;
    additionalAgencyDossierId?: number | null;
    linkedExistingDossier?: boolean;
    additionalDossierReference?: string | null;
    simultaneousProcedures?: boolean;
    additionalProcedure?: {
      destination: string;
      visaType: string;
      dossierReference: string;
      agencyDossierId?: number | null;
    } | null;
  } | null>(null);
  const [copiedDossierReference, setCopiedDossierReference] = useState(false);
  const activationSuccessTimer = useRef<number | null>(null);
  const copiedReferenceTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (activationSuccessTimer.current !== null)
        window.clearTimeout(activationSuccessTimer.current);
      if (copiedReferenceTimer.current !== null)
        window.clearTimeout(copiedReferenceTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (!proofFile) {
      setProofPreviewUrl(null);
      return;
    }
    let active = true;
    if (typeof URL.createObjectURL === "function") {
      const url = URL.createObjectURL(proofFile);
      setProofPreviewUrl(url);
      return () => {
        active = false;
        URL.revokeObjectURL(url);
      };
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (active && typeof reader.result === "string") setProofPreviewUrl(reader.result);
    };
    reader.readAsDataURL(proofFile);
    return () => {
      active = false;
      reader.abort();
    };
  }, [proofFile]);
  const queryInput = useMemo(
    () => ({ sessionToken, search: debouncedSearch }),
    [sessionToken, debouncedSearch]
  );
  const query = trpc.adminCandidateManagement.listPreDossierAccounts.useQuery(
    queryInput,
    { enabled: Boolean(sessionToken), retry: false, ...adminDossierPolling(ADMIN_DOSSIER_POLL_MS) }
  );
  // Conditions d'ouverture (évaluation validée + paiement validé) : affichées AVANT le clic, jamais découvertes par un refus muet.
  const readiness =
    trpc.adminCandidateManagement.preDossierActivationReadiness.useQuery(
      { sessionToken, candidateId: selected?.id ?? 1 },
      { enabled: Boolean(sessionToken && selected), retry: false }
    );
  const refreshReadiness = () => {
    void utils.adminCandidateManagement.preDossierActivationReadiness.invalidate();
  };
  const offlineEvaluationMutation =
    trpc.adminCandidateManagement.validateOfflineEvaluation.useMutation({
      onSuccess: () => {
        setSelected(current =>
          current ? { ...current, evaluationValidated: true } : current
        );
        setOfflineNote("");
        refreshReadiness();
        void utils.adminCandidateManagement.listPreDossierAccounts.invalidate();
        toast({
          title: "Évaluation confirmée",
          description:
            "L’évaluation est enregistrée comme validée par vous. Vérifiez le paiement puis activez le dossier.",
        });
      },
      onError: error =>
        toast({
          title: "Confirmation impossible",
          description: error.message,
          variant: "destructive",
        }),
    });
  const confirmOpeningPaymentMutation =
    trpc.adminCandidateManagement.confirmOpeningPaymentForAccount.useMutation({
      onSuccess: () => {
        setPaymentReference("");
        setNoProofReason("");
        setProofFile(null);
        if (proofInputRef.current) proofInputRef.current.value = "";
        refreshReadiness();
        toast({
          title: "Paiement confirmé",
          description: "Vous pouvez maintenant activer le dossier.",
        });
      },
      onError: error =>
        toast({
          title: "Confirmation impossible",
          description: error.message,
          variant: "destructive",
        }),
    });
  // Dépose d'abord la preuve (photo/vidéo) si fournie, puis confirme le paiement : la référence seule suffit aussi.
  const handleConfirmOpeningPayment = async () => {
    if (!selected) return;
    const validatingSecondPayment = additionalProcedureEnabled && Boolean(readiness.data?.paymentValidated);
    const activePaymentReference = validatingSecondPayment ? additionalPaymentReference : paymentReference;
    const activePaymentAmount = validatingSecondPayment ? additionalPaymentAmount : paymentAmount;
    if (!activePaymentReference.trim() && !proofFile) {
      toast({
        title: "Preuve manquante",
        description:
          "Indiquez une référence de transaction ou joignez une photo ou vidéo de la facture.",
        variant: "destructive",
      });
      return;
    }
    if (!proofFile && !validatingSecondPayment && noProofReason.trim().length < 5) {
      toast({
        title: "Motif de l’absence de photo",
        description: "Sans photo, indiquez pourquoi elle n’est pas disponible (ex. facture perdue, paiement fait par un proche). Le paiement sera marqué « sur référence » pour rapprochement.",
        variant: "destructive",
      });
      document.getElementById("opening-payment-no-proof-reason")?.focus();
      return;
    }
    if (additionalProcedureEnabled && !additionalPaymentReference.trim()) {
      toast({
        title: "Second paiement manquant",
        description: "Saisissez la référence du second frais d’ouverture avant de valider deux procédures.",
        variant: "destructive",
      });
      return;
    }
    let proofFileUrl: string | undefined;
    if (proofFile) {
      setIsUploadingProof(true);
      setProofUploadProgress(0);
      setProofUploadConfirmed(false);
      try {
        const formData = new FormData();
        formData.append("file", proofFile);
        formData.append("sessionToken", sessionToken);
        const { response, payload } = await new Promise<{ response: Response; payload: any }>((resolve, reject) => {
          const request = new XMLHttpRequest();
          request.open("POST", `/api/admin/opening-payment-proof/${selected.id}`);
          request.withCredentials = true;
          request.upload.addEventListener("progress", event => {
            if (event.lengthComputable) setProofUploadProgress(Math.round((event.loaded / event.total) * 100));
          });
          request.addEventListener("load", async () => {
            const response = new Response(request.responseText, { status: request.status, statusText: request.statusText });
            const payload = JSON.parse(request.responseText || "{}");
            resolve({ response, payload });
          });
          request.addEventListener("error", () => reject(new Error("La connexion a été interrompue pendant le dépôt.")));
          request.addEventListener("abort", () => reject(new Error("Le dépôt de la preuve a été annulé.")));
          request.send(formData);
        });
        if (!response.ok)
          throw new Error(payload.error || "Le dépôt de la preuve a échoué.");
        proofFileUrl = payload.fileUrl;
        setProofUploadProgress(100);
        setProofUploadConfirmed(true);
        toast({ title: "Preuve déposée", description: "La photo ou vidéo de la facture a bien été enregistrée." });
      } catch (error) {
        toast({
          title: "Dépôt de la preuve impossible",
          description:
            error instanceof Error
              ? error.message
              : "Le dépôt de la preuve a échoué.",
          variant: "destructive",
        });
        setIsUploadingProof(false);
        return;
      }
      setIsUploadingProof(false);
    }
    confirmOpeningPaymentMutation.mutate({
      sessionToken,
      candidateId: selected.id,
      paymentReference: activePaymentReference.trim() || undefined,
      proofFileUrl,
      ...(!proofFile && !validatingSecondPayment && noProofReason.trim() ? { noProofReason: noProofReason.trim() } : {}),
      ...(activePaymentAmount.trim() ? { confirmedAmount: Number(activePaymentAmount) } : {}),
      ...(additionalProcedureEnabled
        ? {
            additionalPaymentReference: additionalPaymentReference.trim(),
            ...(additionalPaymentAmount.trim() ? { additionalConfirmedAmount: Number(additionalPaymentAmount) } : {}),
          }
        : {}),
    });
  };
  const reviewMutation =
    trpc.adminCandidateManagement.reviewEvaluationDeclaration.useMutation({
      onSuccess: () => {
        setSelected(current =>
          current ? { ...current, evaluationValidated: true } : current
        );
        refreshReadiness();
        void utils.adminCandidateManagement.listPreDossierAccounts.invalidate();
        toast({
          title: "Évaluation validée",
          description:
            "Vous pouvez maintenant rattacher ou activer le dossier.",
        });
      },
      onError: error =>
        toast({
          title: "Validation impossible",
          description: error.message,
          variant: "destructive",
        }),
    });
  const closeActivationDialog = () => {
    if (activationSuccessTimer.current !== null) {
      window.clearTimeout(activationSuccessTimer.current);
      activationSuccessTimer.current = null;
    }
    setActivationSuccess(null);
    setSelected(null);
  };

  const openActivatedDossier = (agencyDossierId: number) => {
    closeActivationDialog();
    onOpenCandidate?.(`agency_${agencyDossierId}`);
  };

  const activateMutation =
    trpc.adminCandidateManagement.activatePreDossierAccount.useMutation({
      onSuccess: result => {
        setActivationSuccess(result);
        toast({
          title: result.additionalDossierReference
            ? "Deux procédures activées en parallèle"
            : result.linkedExistingDossier
              ? "Dossier rattaché et activé"
              : "Dossier activé",
          description: result.additionalDossierReference
            ? `${result.dossierReference} et ${result.additionalDossierReference} sont actifs — traitez-les simultanément dans le back-office.`
            : `${result.previousAccountReference} devient ${result.dossierReference}. ${result.emailSent ? "Le dossier est actif dans l’espace client et l’e-mail a été envoyé." : "Le dossier est actif dans l’espace client ; l’e-mail devra être relancé."}${result.archivedDuplicates?.length ? ` ${result.archivedDuplicates.length} doublon(s) mis en corbeille (réversible) : ${result.archivedDuplicates.join(", ")}.` : ""}${result.consistencyWarnings?.length ? ` À vérifier — ${result.consistencyWarnings.join(" ")}` : ""}`,
        });
        setAdminNotes("");
        void utils.adminCandidateManagement.listPreDossierAccounts.invalidate();
        void utils.adminCandidateManagement.list.invalidate();
        // Avec CTA « Ouvrir le dossier », on laisse le dialogue ouvert pour cliquer.
        // Sans onOpenCandidate (tests / usage isolé), fermeture courte comme avant.
        if (activationSuccessTimer.current !== null)
          window.clearTimeout(activationSuccessTimer.current);
        if (!onOpenCandidate) {
          activationSuccessTimer.current = window.setTimeout(() => {
            setActivationSuccess(null);
            setSelected(null);
          }, 2200);
        }
      },
      onError: error =>
        toast({
          title: "Activation impossible",
          description: error.message,
          variant: "destructive",
        }),
    });

  const copyDossierReference = async (reference: string) => {
    try {
      await navigator.clipboard.writeText(reference);
      setCopiedDossierReference(true);
      toast({
        title: "Référence copiée",
        description: `${reference} est prête à être collée.`,
      });
      if (copiedReferenceTimer.current !== null)
        window.clearTimeout(copiedReferenceTimer.current);
      copiedReferenceTimer.current = window.setTimeout(
        () => setCopiedDossierReference(false),
        1800
      );
    } catch {
      toast({
        title: "Copie impossible",
        description:
          "Autorisez l’accès au presse-papiers ou sélectionnez la référence manuellement.",
        variant: "destructive",
      });
    }
  };

  const openActivation = (account: PreDossierAccount) => {
    setCopiedDossierReference(false);
    setActivationSuccess(null);
    if (activationSuccessTimer.current !== null)
      window.clearTimeout(activationSuccessTimer.current);
    setSelected(account);
    const preferred = account.preferredDestinations?.[0];
    const fromPreferred = preferred ? getCandidateDestinationOption(preferred)?.name : undefined;
    const fromCoarse = account.destinationPreference
      ? getCandidateDestinationOption(account.destinationPreference)?.name
      : undefined;
    setDestination(fromPreferred || fromCoarse || "Canada");
    setVisaType(account.visaType?.trim() || "Études");
    setAdminNotes("");
    setOfflineNote("");
    setOfflineChannel("agence");
    setPaymentReference("");
    setNoProofReason("");
    setPaymentAmount("");
    setAdditionalProcedureEnabled(false);
    setAdditionalDestination("France");
    setAdditionalVisaType("Travail");
    setAdditionalPaymentReference("");
    setAdditionalPaymentAmount("");
    setProofFile(null);
    setProofUploadProgress(0);
    setProofUploadConfirmed(false);
    if (proofInputRef.current) proofInputRef.current.value = "";
    activateMutation.reset();
    confirmOpeningPaymentMutation.reset();
  };

  const selectProofFile = (file: File | null) => {
    if (!file) return;
    setProofFile(file);
    setProofUploadProgress(0);
    setProofUploadConfirmed(false);
  };

  const paymentPreviewIsVideo = Boolean(paymentPreview?.paymentProofUrl && /\.(mp4|mov|webm)(?:$|[?#])/i.test(paymentPreview.paymentProofUrl));
  const allAccounts = query.data?.accounts ?? [];
  const matchesListFilter = (account: PreDossierAccount, filter: PreDossierListFilter) => {
    if (filter === "all") return true;
    if (filter === "payment_pending") return !account.paymentValidated;
    if (filter === "eval_pending") return !account.evaluationValidated;
    if (filter === "ready") return Boolean(account.evaluationValidated && account.paymentValidated);
    if (filter === "without_cv") return Boolean(account.evaluationWithoutCv);
    if (filter === "unevaluated_cv") return isUnevaluatedWithCv(account);
    return true;
  };
  const filterCounts = {
    all: allAccounts.length,
    payment_pending: allAccounts.filter((account) => !account.paymentValidated).length,
    eval_pending: allAccounts.filter((account) => !account.evaluationValidated).length,
    ready: allAccounts.filter((account) => Boolean(account.evaluationValidated && account.paymentValidated)).length,
    without_cv: allAccounts.filter((account) => Boolean(account.evaluationWithoutCv)).length,
    unevaluated_cv: allAccounts.filter((account) => isUnevaluatedWithCv(account as PreDossierAccount)).length,
  };
  const visibleAccounts = allAccounts.filter((account) => matchesListFilter(account as PreDossierAccount, listFilter));
  // Rangée et classée selon le choix de l'administrateur (tri, regroupement par étape ou destination).
  const { rows: orderedRows, starts: groupStarts } = arrangeAccounts(visibleAccounts as unknown as PreDossierAccount[], accountView);

  useEffect(() => {
    if (!activateAccountId || query.isLoading) return;
    const account = (query.data?.accounts ?? []).find((row) => row.id === activateAccountId);
    if (!account) {
      toast({
        title: "Pré-dossier introuvable",
        description: "Ce compte n’apparaît plus dans la liste à ouvrir (déjà activé ou filtré).",
        variant: "destructive",
      });
      onActivateAccountConsumed?.();
      return;
    }
    openActivation(account as PreDossierAccount);
    onActivateAccountConsumed?.();
    // One-shot handoff depuis la fiche 360° : on consomme l’id dès l’ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activateAccountId, query.data?.accounts, query.isLoading]);

  const evaluationOk = readiness.data
    ? readiness.data.evaluationValidated
    : Boolean(selected?.evaluationValidated);
  const evaluationDeclared = Boolean(selected?.pendingEvaluationReference);
  const blockers = readiness.data?.blockers ?? [];
  const paymentBlocked = Boolean(
    readiness.data && (!readiness.data.paymentValidated || (additionalProcedureEnabled && !readiness.data.openingPayment?.additionalPayment))
  );
  const additionalPaymentBlocked = additionalProcedureEnabled && Boolean(
    readiness.data?.paymentValidated && !readiness.data?.openingPayment?.additionalPayment
  );
  const parallelActivationReady = additionalProcedureEnabled
    && evaluationOk
    && Boolean(readiness.data?.paymentValidated)
    && Boolean(readiness.data?.openingPayment?.additionalPayment);
  const busy =
    activateMutation.isPending ||
    reviewMutation.isPending ||
    offlineEvaluationMutation.isPending ||
    confirmOpeningPaymentMutation.isPending ||
    isUploadingProof;
  const disabledReason = !visaType.trim()
    ? "Indiquez la procédure (études, travail, tourisme…)."
    : readiness.isLoading
      ? "Vérification des conditions d’ouverture…"
    : additionalPaymentBlocked
      ? "Validez le second frais d’ouverture avant d’activer deux procédures."
      : blockers.length > 0
        ? blockers[0].message
        : !readiness.data &&
            selected?.pendingEvaluationReference &&
            !selected.evaluationValidated
          ? "Validez d’abord l’évaluation déclarée."
          : "";

  return (
    <Card className="overflow-hidden border-0 shadow-sm">
      <CardContent className="space-y-5 p-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <UserRound className="h-5 w-5 text-blue-600" /> Comptes à ouvrir
              en dossier
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Cliquez une ligne pour ouvrir la fiche 360°. Utilisez
              « Activer » seulement pour rattacher ou ouvrir le dossier officiel.
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
              className="gap-2"
            >
              <RefreshCw
                className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`}
              />{" "}
              Actualiser
            </Button>
            <p className="text-xs text-slate-500" aria-live="polite" data-testid="predossier-sync">
              {query.isFetching
                ? "Synchronisation…"
                : query.dataUpdatedAt
                  ? `Dernière sync : ${formatAdminSyncTime(new Date(query.dataUpdatedAt))}`
                  : formatAdminSyncTime(null)}
            </p>
          </div>
        </div>
        {Boolean(query.data?.coveredByActiveDossier) && (
          <p
            data-testid="covered-accounts-note"
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
          >
            {query.data?.coveredByActiveDossier} compte(s) masqué(s) de cette
            liste : la personne a déjà un dossier actif (rien n’a été supprimé).
          </p>
        )}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <div className="rounded-xl border bg-blue-50 p-3">
            <p className="text-xs text-blue-700">Comptes sans dossier</p>
            <p className="text-2xl font-bold text-blue-950">
              {query.data?.total ?? "—"}
            </p>
          </div>
          <div className="rounded-xl border bg-slate-50 p-3">
            <p className="text-xs text-slate-500">Pièces déjà reçues</p>
            <p className="text-2xl font-bold text-slate-900">
              {
                (query.data?.accounts ?? []).filter(
                  item => item.documentsCount > 0
                ).length
              }
            </p>
          </div>
          <div className="rounded-xl border bg-emerald-50 p-3">
            <p className="text-xs text-emerald-700">E-mails confirmés</p>
            <p className="text-2xl font-bold text-emerald-900">
              {
                (query.data?.accounts ?? []).filter(item => item.emailVerified)
                  .length
              }
            </p>
          </div>
        </div>
        {filterCounts.ready > 0 ? (
          <button
            type="button"
            data-testid="predossier-ready-sticky"
            onClick={() => setListFilter("ready")}
            className="sticky top-2 z-10 flex w-full items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-left text-sm font-bold text-emerald-950 shadow-sm transition hover:bg-emerald-100"
          >
            <span>{filterCounts.ready} pré-dossier{filterCounts.ready > 1 ? "s" : ""} prêt{filterCounts.ready > 1 ? "s" : ""} à activer</span>
            <span className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Afficher</span>
          </button>
        ) : null}
        <div className="space-y-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Rechercher par nom, e-mail, téléphone ou destination…"
              className="pl-9"
              maxLength={200}
            />
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer les pré-dossiers" data-testid="predossier-list-filters">
            {(
              [
                { id: "all", label: "Tous", count: filterCounts.all },
                { id: "unevaluated_cv", label: "Non évalués · CV envoyé", count: filterCounts.unevaluated_cv },
                { id: "eval_pending", label: "Éval à valider", count: filterCounts.eval_pending },
                { id: "payment_pending", label: "Paiement en attente", count: filterCounts.payment_pending },
                { id: "ready", label: "Prêt à activer", count: filterCounts.ready },
                { id: "without_cv", label: "Sans CV", count: filterCounts.without_cv },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                data-testid={`predossier-filter-${chip.id}`}
                aria-pressed={listFilter === chip.id}
                onClick={() => setListFilter(chip.id)}
                className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                  listFilter === chip.id
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-blue-300"
                }`}
              >
                {chip.label} ({chip.count})
              </button>
            ))}
          </div>
        </div>
        <AccountOrderingBar view={accountView} onChange={setAccountView} total={visibleAccounts.length} />
        {query.isLoading ? (
          <p className="py-10 text-center text-sm text-slate-500">
            Chargement des comptes…
          </p>
        ) : query.isError ? (
          <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            Impossible de charger les comptes : {query.error.message}
          </p>
        ) : !visibleAccounts.length ? (
          <div className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">
            Aucun compte pré-dossier ne correspond à la recherche.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <SortHeader label="Compte client" sort="name" view={accountView} onChange={setAccountView} />
                  <th className="px-4 py-3">Préférence</th>
                  <SortHeader label="Pièces & activité" sort="documents" view={accountView} onChange={setAccountView} defaultDir="desc" />
                  <SortHeader label="Créé le" sort="created" view={accountView} onChange={setAccountView} defaultDir="desc" />
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y bg-white">
                {orderedRows.map(account => {
                  const validationRequired = Boolean(
                    account.pendingEvaluationReference &&
                    !account.evaluationValidated
                  );
                  const openId = `account_${account.id}`;
                  const openFiche = () => onOpenCandidate?.(openId);
                  return (
                    <Fragment key={account.id}>
                    {groupStarts.get(account.id) ? (
                      <tr className="bg-slate-100" data-testid="account-group-header">
                        <td colSpan={5} className="px-4 py-2 text-xs font-black uppercase tracking-wide text-slate-700">{groupStarts.get(account.id)!.label} <span className="font-semibold text-slate-500">({groupStarts.get(account.id)!.count})</span></td>
                      </tr>
                    ) : null}
                    <tr
                      className="cursor-pointer hover:bg-slate-50 focus-visible:bg-blue-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
                      onClick={openFiche}
                      onKeyDown={event => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openFiche();
                        }
                      }}
                      tabIndex={0}
                      role="link"
                      aria-label={`Ouvrir le pré-dossier de ${account.fullName}`}
                      data-testid={`predossier-row-${account.id}`}
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {account.fullName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {account.email}
                          {account.phone ? ` · ${account.phone}` : ""}
                        </p>
                        {(account.accountReference || account.referenceView?.label) && (
                          <p className="mt-1 font-mono text-[11px] text-blue-800">
                            {account.referenceView?.label || account.accountReference}
                            {account.referenceView?.secondaryLabel ? (
                              <span className="ml-1 text-slate-500">· {account.referenceView.secondaryLabel}</span>
                            ) : (
                              <span className="ml-1 text-slate-500">· Compte (dossier non activé)</span>
                            )}
                          </p>
                        )}
                        {account.emailVerified ? (
                          <Badge
                            variant="outline"
                            className="mt-1 border-emerald-200 bg-emerald-50 text-emerald-700"
                          >
                            <CheckCircle2 className="mr-1 h-3 w-3" /> E-mail
                            confirmé
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="mt-1 border-amber-200 bg-amber-50 text-amber-700"
                          >
                            <Mail className="mr-1 h-3 w-3" /> À confirmer
                          </Badge>
                        )}
                        <BilanStatusChips accountId={account.id} bilan={account.bilan} documentsCount={account.documentsCount} lastLoginAt={account.lastLoginAt} />
                        {account.pendingEvaluationReference && (
                          <Badge
                            variant="outline"
                            className={`ml-1 mt-1 ${account.evaluationValidated ? "border-violet-200 bg-violet-50 text-violet-700" : "border-amber-200 bg-amber-50 text-amber-800"}`}
                          >
                            {account.evaluationValidated
                              ? "Évaluation validée"
                              : "Évaluation à valider"}{" "}
                            · {account.pendingEvaluationReference}
                            </Badge>
                        )}
                        {account.evaluationWithoutCv ? (
                          <Badge
                            variant="outline"
                            className="ml-1 mt-1 border-rose-200 bg-rose-50 text-rose-800"
                            title="Déclaration ou validation hors ligne sans CV déposé — le dossier s’ouvrira selon le pays et le type de visa choisis"
                          >
                            Sans CV
                          </Badge>
                        ) : isOpenableStoredUrl(account.cvFileUrl) ? (
                          <a
                            href={account.cvFileUrl!}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(event) => event.stopPropagation()}
                            className="ml-1 mt-1 inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100"
                            data-testid={`predossier-cv-open-${account.id}`}
                            title={account.cvFileName || "Ouvrir le CV"}
                          >
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            Ouvrir le CV
                          </a>
                        ) : account.hasCv ? (
                          <Badge variant="outline" className="ml-1 mt-1 border-emerald-200 bg-emerald-50 text-emerald-800">
                            CV présent
                          </Badge>
                        ) : null}
                        {account.paymentValidated && (
                          <button
                            type="button"
                            onClick={event => {
                              event.stopPropagation();
                              setPaymentPreview(account as PreDossierAccount);
                            }}
                            data-testid={`opening-payment-validated-${account.id}`}
                            title="Paiement des frais d’ouverture validé"
                            className="ml-1 mt-1 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          >
                            <FileCheck2 className="mr-1 h-3 w-3" /> Paiement validé
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {account.preferredDestinations?.[0]
                          || getCandidateDestinationOption(account.destinationPreference || "")?.name
                          || account.destinationPreference
                          || "À préciser"}
                        {account.visaType ? (
                          <span className="mt-0.5 block text-xs text-slate-500">{account.visaType}</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <p className="flex items-center gap-1 text-slate-700">
                          <FileText className="h-3.5 w-3.5 text-blue-600" />{" "}
                          {account.documentsCount} pièce(s)
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Dernière connexion : {formatDate(account.lastLoginAt)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {formatDate(account.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right" onClick={event => event.stopPropagation()}>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {onOpenCandidate ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              data-testid={`predossier-voir-fiche-${account.id}`}
                              aria-label={`Voir la fiche de ${account.fullName}`}
                              onClick={openFiche}
                            >
                              <Eye className="mr-1.5 h-4 w-4" />
                              Voir la fiche
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            data-testid={`predossier-activer-${account.id}`}
                            className={
                              validationRequired
                                ? "bg-violet-700 text-white hover:bg-violet-800"
                                : "bg-blue-700 text-white hover:bg-blue-800"
                            }
                            onClick={() =>
                              openActivation(account as PreDossierAccount)
                            }
                          >
                            <FolderPlus className="mr-1.5 h-4 w-4" />{" "}
                            {validationRequired
                              ? "Valider l’évaluation"
                              : account.pendingEvaluationReference
                                ? "Rattacher et activer"
                                : "Activer"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
      <Dialog open={Boolean(paymentPreview)} onOpenChange={open => !open && setPaymentPreview(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Aperçu de la preuve de paiement</DialogTitle>
            <DialogDescription>
              {paymentPreview?.fullName} · paiement validé le {formatDate(paymentPreview?.paymentValidatedAt)}
            </DialogDescription>
          </DialogHeader>
          {paymentPreview?.paymentProofUrl ? (
            paymentPreviewIsVideo ? (
              <video
                src={paymentPreview.paymentProofUrl}
                controls
                preload="metadata"
                className="max-h-[60vh] w-full rounded-xl bg-slate-950 object-contain"
                aria-label={`Preuve de paiement vidéo de ${paymentPreview.fullName}`}
              />
            ) : (
              <img
                src={paymentPreview.paymentProofUrl}
                alt={`Preuve de paiement de ${paymentPreview.fullName}`}
                className="max-h-[60vh] w-full rounded-xl border object-contain"
              />
            )
          ) : (
            <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-8 text-center text-sm text-amber-900">
              Ce paiement a été validé avec une référence de transaction, sans fichier joint.
            </div>
          )}
          {paymentPreview?.paymentReference && (
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
              Référence : <strong className="font-mono">{paymentPreview.paymentReference}</strong>
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPaymentPreview(null)}>Fermer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(selected)}
        onOpenChange={open => {
          if (!open && !busy && !activationSuccess) setSelected(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Activer le dossier client</DialogTitle>
            <DialogDescription>
              Cette action rattache un dossier agence existant ou crée un
              nouveau dossier, active le suivi dans l’espace client et notifie
              le candidat.
            </DialogDescription>
          </DialogHeader>
          {activationSuccess ? (
            <div
              data-testid="activation-success"
              role="status"
              className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-6 text-center shadow-sm motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95"
            >
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg motion-safe:animate-bounce">
                <Check className="h-9 w-9" strokeWidth={3} />
              </div>
              <h3 className="mt-4 text-xl font-black text-emerald-950">
                {activationSuccess.simultaneousProcedures || activationSuccess.additionalDossierReference
                  ? "Deux procédures activées en parallèle"
                  : "Dossier activé avec succès"}
              </h3>
              <p className="mt-2 text-sm text-emerald-800">
                {activationSuccess.simultaneousProcedures || activationSuccess.additionalDossierReference
                  ? "Les deux dossiers sont actifs et doivent être traités simultanément dans le back-office."
                  : "L’espace client est maintenant opérationnel."}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-sm font-bold">
                <span className="rounded-lg bg-slate-100 px-3 py-2 font-mono text-slate-600 line-through">
                  {activationSuccess.previousAccountReference}
                </span>
                <span className="text-emerald-600" aria-hidden="true">
                  →
                </span>
                <button
                  type="button"
                  data-testid="copy-dossier-reference"
                  onClick={() =>
                    void copyDossierReference(
                      activationSuccess.dossierReference
                    )
                  }
                  aria-label={
                    copiedDossierReference
                      ? `Référence ${activationSuccess.dossierReference} copiée`
                      : `Copier la référence ${activationSuccess.dossierReference}`
                  }
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 font-mono text-white shadow-sm transition-transform duration-150 hover:-translate-y-0.5 hover:bg-emerald-700 active:scale-[0.98] motion-safe:animate-in motion-safe:slide-in-from-right-2"
                >
                  <span>{activationSuccess.dossierReference}</span>
                  {copiedDossierReference ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                {activationSuccess.additionalDossierReference ? (
                  <button
                    type="button"
                    data-testid="copy-additional-dossier-reference"
                    onClick={() =>
                      void copyDossierReference(
                        activationSuccess.additionalDossierReference!
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 font-mono text-white shadow-sm transition hover:bg-indigo-700"
                  >
                    <span>{activationSuccess.additionalDossierReference}</span>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              {activationSuccess.additionalProcedure ? (
                <p className="mt-3 text-xs text-indigo-900" data-testid="dual-activation-summary">
                  {activationSuccess.dossierReference} + {activationSuccess.additionalProcedure.dossierReference}
                  {" · "}
                  {activationSuccess.additionalProcedure.destination} / {activationSuccess.additionalProcedure.visaType}
                </p>
              ) : null}
              <p className="mt-4 text-xs text-slate-500">
                Cliquez sur une référence pour la copier dans le presse-papiers.
              </p>
              <p data-testid="copy-dossier-reference-status" role="status" aria-live="polite" className="sr-only">
                {copiedDossierReference
                  ? `La référence ${activationSuccess.dossierReference} a été copiée dans le presse-papiers.`
                  : ""}
              </p>
              {onOpenCandidate && activationSuccess.agencyDossierId ? (
                <div className="mt-5 flex flex-col items-center gap-2 sm:flex-row sm:justify-center" data-testid="activation-open-dossier-actions">
                  <Button
                    type="button"
                    data-testid="open-activated-dossier"
                    className="bg-emerald-700 text-white hover:bg-emerald-800"
                    onClick={() => openActivatedDossier(activationSuccess.agencyDossierId!)}
                  >
                    <Eye className="mr-1.5 h-4 w-4" />
                    Ouvrir {activationSuccess.dossierReference}
                  </Button>
                  {activationSuccess.additionalAgencyDossierId ? (
                    <Button
                      type="button"
                      variant="outline"
                      data-testid="open-additional-activated-dossier"
                      onClick={() => openActivatedDossier(activationSuccess.additionalAgencyDossierId!)}
                    >
                      <Eye className="mr-1.5 h-4 w-4" />
                      Ouvrir {activationSuccess.additionalDossierReference}
                    </Button>
                  ) : null}
                  <Button type="button" variant="ghost" onClick={closeActivationDialog}>
                    Fermer
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-sm text-blue-950">
                <strong>{selected?.fullName}</strong>
                <br />
                {selected?.email}
                {readiness.data && (
                  <>
                    <br />
                    <span className="text-xs text-blue-800">
                      Référence actuelle : {readiness.data.accountReference} —
                      elle deviendra automatiquement le numéro de dossier 3M-… à
                      l’activation.
                    </span>
                  </>
                )}
              </div>
              <div
                data-testid="activation-checklist"
                className="space-y-1.5 rounded-xl border p-3 text-sm"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Conditions d’ouverture
                </p>
                <p
                  className={
                    evaluationOk ? "text-emerald-800" : "text-amber-800"
                  }
                >
                  {evaluationOk
                    ? "✓ Évaluation validée"
                    : "✗ Évaluation à valider"}
                </p>
                <p
                  className={
                    readiness.data
                      ? readiness.data.paymentValidated
                        ? "text-emerald-800"
                        : "text-amber-800"
                      : "text-slate-500"
                  }
                >
                  {readiness.data
                    ? readiness.data.paymentValidated
                      ? "✓ Paiement validé"
                      : "✗ Paiement à valider ci-dessous"
                    : "… Paiement : vérification en cours"}
                </p>
              </div>
              {selected?.paymentProofUrl && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="activation-payment-proof-preview"
                  onClick={() => setPaymentPreview(selected)}
                  className="w-full justify-center gap-2 border-emerald-200 text-emerald-800 hover:bg-emerald-50"
                >
                  <Eye className="h-4 w-4" /> Prévisualiser la preuve de facture
                </Button>
              )}
              {paymentBlocked && (
                <div
                  data-testid="opening-payment-block"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-3"
                >
                  <p className="text-sm font-semibold text-amber-950">
                    {additionalProcedureEnabled && readiness.data?.paymentValidated
                      ? "Valider le second frais d’ouverture"
                      : "Valider le paiement des frais d’ouverture"}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-amber-900">
                    Photographiez/filmez la facture reçue en agence, ou, si la
                    photo n’est pas disponible, saisissez l’ID de transaction
                    ET le motif : le paiement est alors validé « sur référence »
                    et signalé pour rapprochement avec le relevé.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Input
                      value={paymentReference}
                      onChange={event => setPaymentReference(event.target.value)}
                      placeholder={additionalProcedureEnabled && readiness.data?.paymentValidated ? "Référence du second paiement" : "ID de transaction / référence"}
                      maxLength={255}
                      aria-label={additionalProcedureEnabled && readiness.data?.paymentValidated ? "Référence du second paiement" : "Référence ou ID de transaction du paiement"}
                      data-testid="opening-payment-reference"
                      className="min-w-[14rem] flex-1 basis-56"
                    />
                    <Input
                      type="number"
                      min="1"
                      value={paymentAmount}
                      onChange={event => setPaymentAmount(event.target.value)}
                      placeholder="Montant XAF (variable)"
                      aria-label="Montant payé en XAF"
                      className="w-44 min-w-[10rem]"
                    />
                    <div
                      data-testid="opening-payment-proof-dropzone"
                      onDragEnter={event => { event.preventDefault(); setIsProofDragActive(true); }}
                      onDragOver={event => { event.preventDefault(); setIsProofDragActive(true); }}
                      onDragLeave={event => { event.preventDefault(); setIsProofDragActive(false); }}
                      onDrop={event => { event.preventDefault(); setIsProofDragActive(false); selectProofFile(event.dataTransfer.files?.[0] ?? null); }}
                      className={`flex min-h-11 items-center gap-2 rounded-lg border border-dashed px-2 transition-colors ${isProofDragActive ? "border-amber-500 bg-amber-100 ring-2 ring-amber-300" : "border-transparent"}`}
                    >
                      <input
                        ref={proofInputRef}
                        type="file"
                        accept="image/*,video/*"
                        capture="environment"
                        onChange={event => selectProofFile(event.target.files?.[0] ?? null)}
                        className="hidden"
                        id="opening-payment-proof-input"
                        aria-label="Photo ou vidéo de la facture"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => proofInputRef.current?.click()}
                        className="gap-2 border-amber-300 text-amber-900 hover:bg-amber-100"
                      >
                        <Camera className="h-4 w-4" />
                        {proofFile ? proofFile.name : "Filmer / photographier"}
                      </Button>
                      {isProofDragActive && <span className="text-xs font-semibold text-amber-900">Déposer ici</span>}
                    </div>
                  </div>
                  {!proofFile && paymentReference.trim() && !(additionalProcedureEnabled && readiness.data?.paymentValidated) && (
                    <div className="mt-2" data-testid="opening-payment-no-proof">
                      <label htmlFor="opening-payment-no-proof-reason" className="text-xs font-semibold text-amber-950">Pourquoi la photo n’est pas disponible ?</label>
                      <Input
                        id="opening-payment-no-proof-reason"
                        value={noProofReason}
                        onChange={event => setNoProofReason(event.target.value)}
                        maxLength={300}
                        placeholder="Ex. facture perdue, paiement fait par un proche, photo illisible"
                        className="mt-1 bg-white"
                      />
                      <p className="mt-1 text-[11px] text-amber-900">La référence ne peut servir qu’une seule fois. Elle sera à rapprocher du relevé Mobile Money / bancaire.</p>
                    </div>
                  )}
                  {proofFile && proofPreviewUrl && (
                    <div data-testid="opening-payment-proof-preview" className="mt-3 rounded-xl border border-amber-200 bg-white p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                          <Eye className="h-4 w-4" /> Aperçu avant validation
                        </p>
                        <button
                          type="button"
                          aria-label="Retirer la preuve sélectionnée"
                          onClick={() => {
                            setProofFile(null);
                            setProofUploadProgress(0);
                            setProofUploadConfirmed(false);
                            if (proofInputRef.current) proofInputRef.current.value = "";
                          }}
                          className="rounded-full p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      {proofFile.type.startsWith("image/") ? (
                        <img src={proofPreviewUrl} alt="Aperçu de la facture" className="max-h-48 w-full rounded-lg object-contain" />
                      ) : (
                        <video src={proofPreviewUrl} controls preload="metadata" className="max-h-48 w-full rounded-lg bg-slate-950" aria-label="Aperçu vidéo de la facture" />
                      )}
                      <p className="mt-2 truncate text-xs text-slate-500">{proofFile.name}</p>
                    </div>
                  )}
                  {isUploadingProof && (
                    <div data-testid="opening-payment-proof-progress" className="mt-3 space-y-1.5" aria-live="polite">
                      <div className="flex justify-between text-xs font-medium text-amber-900">
                        <span>Envoi de la preuve…</span><span>{proofUploadProgress}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-amber-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={proofUploadProgress}>
                        <div className="h-full rounded-full bg-amber-600 transition-[width] duration-150" style={{ width: `${proofUploadProgress}%` }} />
                      </div>
                    </div>
                  )}
                  {proofUploadConfirmed && !isUploadingProof && (
                    <p data-testid="opening-payment-proof-confirmed" role="status" className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-50 p-2 text-xs font-medium text-emerald-800">
                      <FileCheck2 className="h-4 w-4" /> Preuve déposée et prête à être associée au paiement.
                    </p>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || !selected}
                    onClick={() => void handleConfirmOpeningPayment()}
                    className="mt-3 bg-amber-700 text-white hover:bg-amber-800"
                  >
                    {isUploadingProof
                      ? "Dépôt de la preuve…"
                      : confirmOpeningPaymentMutation.isPending
                        ? "Confirmation…"
                      : additionalProcedureEnabled && readiness.data?.paymentValidated
                        ? "Confirmer le second paiement"
                        : "Confirmer le paiement"}
                  </Button>
                </div>
              )}
              {!evaluationOk && !evaluationDeclared && (
                <div
                  data-testid="offline-evaluation-block"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-3"
                >
                  <p className="text-sm font-semibold text-amber-950">
                    Aucune évaluation déclarée par ce candidat
                  </p>
                  <p className="mt-1 text-xs leading-5 text-amber-900">
                    Si l’évaluation a bien été réalisée et remise (appel, agence
                    ou e-mail), confirmez-le ici : elle sera enregistrée comme
                    validée à votre nom.
                  </p>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <Select
                      value={offlineChannel}
                      onValueChange={value =>
                        setOfflineChannel(value as "agence" | "appel" | "email")
                      }
                    >
                      <SelectTrigger
                        className="sm:w-48"
                        aria-label="Canal de remise de l’évaluation"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="agence">En agence</SelectItem>
                        <SelectItem value="appel">Par appel</SelectItem>
                        <SelectItem value="email">Par e-mail</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      value={offlineNote}
                      onChange={event => setOfflineNote(event.target.value)}
                      placeholder="Note facultative (date, conseiller…)"
                      maxLength={500}
                      aria-label="Note sur l’évaluation remise"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || !selected}
                    onClick={() =>
                      selected &&
                      offlineEvaluationMutation.mutate({
                        sessionToken,
                        candidateId: `account_${selected.id}`,
                        channel: offlineChannel,
                        note: offlineNote || undefined,
                      })
                    }
                    className="mt-3 bg-amber-700 text-white hover:bg-amber-800"
                  >
                    {offlineEvaluationMutation.isPending
                      ? "Enregistrement…"
                      : "Confirmer que l’évaluation a été remise"}
                  </Button>
                </div>
              )}
              {selected?.pendingEvaluationReference &&
                !selected.evaluationValidated && (
                  <div className="rounded-xl border border-violet-200 bg-violet-50 p-3">
                    <p className="text-sm font-semibold text-violet-950">
                      Valider l’évaluation avant activation
                    </p>
                    <p className="mt-1 text-xs leading-5 text-violet-900">
                      Le candidat a déclaré une évaluation reçue avant la
                      création du compte. Un conseiller doit la vérifier avant
                      le rattachement ou l’activation.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        reviewMutation.mutate({
                          sessionToken,
                          candidateId: selected.id,
                          decision: "validate",
                        })
                      }
                      disabled={reviewMutation.isPending}
                      className="mt-3 bg-violet-700 text-white hover:bg-violet-800"
                    >
                      {reviewMutation.isPending
                        ? "Validation…"
                        : "Valider l’évaluation"}
                    </Button>
                  </div>
                )}
              {selected?.evaluationWithoutCv ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs leading-5 text-rose-900">
                  Évaluation sans CV : le parcours et la checklist du dossier seront créés à partir du <strong>pays</strong> et du <strong>type de visa</strong> choisis ci-dessous (pas d’un modèle générique).
                </p>
              ) : isOpenableStoredUrl(selected?.cvFileUrl) ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3" data-testid="predossier-selected-cv">
                  <p className="text-xs font-semibold text-emerald-950">CV disponible pour ce pré-dossier</p>
                  <p className="mt-1 truncate text-xs text-emerald-900">{selected?.cvFileName || "CV candidat"}</p>
                  <a
                    href={selected!.cvFileUrl!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900 underline-offset-2 hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Ouvrir le CV
                  </a>
                </div>
              ) : null}
              {selected?.evaluationDocuments?.length ? (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-3" data-testid="predossier-evaluation-documents">
                  <p className="text-xs font-semibold text-blue-950">Documents déposés à l’évaluation ({selected.evaluationDocuments.length})</p>
                  <ul className="mt-2 space-y-1">
                    {selected.evaluationDocuments.map((document) => (
                      <li key={document.id} className="flex items-center justify-between gap-2 text-xs text-blue-900">
                        <span className="min-w-0 truncate" title={document.name}>{document.name} <span className="text-blue-700">· {document.type}</span></span>
                        {isOpenableStoredUrl(document.url) ? (
                          <a href={document.url!} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 font-bold underline underline-offset-2" data-testid={`predossier-evaluation-document-${document.id}`}>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />Ouvrir
                          </a>
                        ) : <span className="shrink-0 text-blue-700">Fichier indisponible</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div>
                <Label htmlFor="predossier-destination">Pays de destination confirmé</Label>
                <div className="mt-1">
                  <CountrySelect
                    id="predossier-destination"
                    value={destination}
                    onChange={setDestination}
                    placeholder="Choisir le pays exact…"
                    ariaLabel="Pays de destination confirmé"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="predossier-visa">Type de visa / procédure</Label>
                <Select value={visaType} onValueChange={setVisaType}>
                  <SelectTrigger id="predossier-visa" className="mt-1">
                    <SelectValue placeholder="Choisir la procédure…" />
                  </SelectTrigger>
                  <SelectContent>
                    {ADMIN_PROCEDURE_TYPES.map((option) => (
                      <SelectItem key={option} value={option}>{option}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-semibold text-blue-950">Deux procédures en parallèle</p>
                    <p className="text-xs leading-5 text-blue-800">Règle : 1 dossier = 1 paiement. Le second dossier exige un second frais d’ouverture et une seconde référence de transaction — le premier paiement ne débloque pas la seconde procédure.</p>
                  </div>
                  <Button
                    type="button"
                    variant={additionalProcedureEnabled ? "default" : "outline"}
                    size="sm"
                    aria-pressed={additionalProcedureEnabled}
                    onClick={() => setAdditionalProcedureEnabled(current => !current)}
                    disabled={busy}
                    className="shrink-0"
                  >
                    {additionalProcedureEnabled ? "Retirer la seconde" : "Ajouter une seconde"}
                  </Button>
                </div>
                {additionalProcedureEnabled && (
                  <div
                    data-testid="parallel-activation-readiness"
                    role="status"
                    aria-live="polite"
                    className={`mt-3 flex items-start gap-2 rounded-lg border p-3 text-xs leading-5 ${
                      parallelActivationReady
                        ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                        : "border-amber-300 bg-amber-50 text-amber-900"
                    }`}
                  >
                    <span aria-hidden="true" className="mt-0.5 text-sm font-black">
                      {parallelActivationReady ? "✓" : "!"}
                    </span>
                    <span>
                      <strong>
                        {parallelActivationReady
                          ? "Activation parallèle prête"
                          : "Activation parallèle en attente"}
                      </strong>
                      <span className="block">
                        {parallelActivationReady
                          ? "Évaluation et deux paiements validés : les deux dossiers seront créés et suivis séparément."
                          : "Validez l’évaluation, le premier paiement et le second frais d’ouverture avant de confirmer. Aucun dossier ne sera créé avant ces validations."}
                      </span>
                    </span>
                  </div>
                )}
                {additionalProcedureEnabled && (
                  <div data-testid="additional-procedure-fields" className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="predossier-additional-destination">Seconde destination</Label>
                      <div className="mt-1">
                        <CountrySelect
                          id="predossier-additional-destination"
                          value={additionalDestination}
                          onChange={setAdditionalDestination}
                          placeholder="Choisir le second pays…"
                          ariaLabel="Seconde destination"
                        />
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="predossier-additional-visa">Seconde procédure</Label>
                      <Select value={additionalVisaType} onValueChange={setAdditionalVisaType}>
                        <SelectTrigger id="predossier-additional-visa" className="mt-1"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {ADMIN_PROCEDURE_TYPES.map((option) => (
                            <SelectItem key={option} value={option}>{option}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="predossier-additional-payment-reference">Référence du second paiement</Label>
                      <Input id="predossier-additional-payment-reference" value={additionalPaymentReference} onChange={event => setAdditionalPaymentReference(event.target.value)} className="mt-1" placeholder="ID de transaction" maxLength={255} />
                    </div>
                    <div>
                      <Label htmlFor="predossier-additional-payment-amount">Montant du second paiement (XAF)</Label>
                      <Input id="predossier-additional-payment-amount" type="number" min="1" value={additionalPaymentAmount} onChange={event => setAdditionalPaymentAmount(event.target.value)} className="mt-1" placeholder="Montant variable" />
                    </div>
                  </div>
                )}
              </div>
              <div>
                <Label htmlFor="predossier-notes">
                  Note interne facultative
                </Label>
                <Textarea
                  id="predossier-notes"
                  value={adminNotes}
                  onChange={event => setAdminNotes(event.target.value)}
                  className="mt-1"
                  placeholder="Contexte du dépôt en agence, prochaines pièces attendues…"
                  maxLength={2000}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={closeActivationDialog}
              disabled={busy}
            >
              {activationSuccess ? "Fermer" : "Annuler"}
            </Button>
            {!activationSuccess && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span
                    title={disabledReason || undefined}
                    className="inline-flex"
                  >
                    <Button
                      aria-describedby={
                        disabledReason
                          ? "activation-disabled-reason"
                          : undefined
                      }
                      onClick={() =>
                        selected &&
                        activateMutation.mutate({
                          sessionToken,
                          candidateId: selected.id,
                          destination,
                          visaType,
                          adminNotes: adminNotes || undefined,
                          ...(additionalProcedureEnabled
                            ? { additionalProcedure: { destination: additionalDestination, visaType: additionalVisaType } }
                            : {}),
                        })
                      }
                      disabled={busy || Boolean(disabledReason)}
                      className="bg-blue-700 text-white hover:bg-blue-800"
                    >
                      {activateMutation.isPending
                        ? "Activation…"
                        : "Confirmer et activer"}
                    </Button>
                  </span>
                </TooltipTrigger>
                {disabledReason && (
                  <TooltipContent side="top">
                    Étape manquante : {disabledReason}
                  </TooltipContent>
                )}
              </Tooltip>
            )}
          </DialogFooter>
          {!activationSuccess && disabledReason && (
            <p
              id="activation-disabled-reason"
              data-testid="activation-disabled-reason"
              className="text-xs font-medium text-amber-800"
            >
              Activation impossible pour l’instant : {disabledReason}
            </p>
          )}
          {!activationSuccess && activateMutation.error && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-2 text-sm text-red-800"
            >
              {activateMutation.error.message}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
