import { useState, useMemo } from "react";
import { AdminReceiptProtocolEditor } from "@/components/AdminReceiptProtocolEditor";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BarChart3, CreditCard, CheckCircle2, Clock, XCircle, Download, Eye, Mail, Loader2, AlertCircle, History, FileSpreadsheet, FileText, Printer, Pencil, FilePenLine } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { paymentAuditLogsToCsv } from "@shared/paymentAuditCsv";
import { proposedOpeningFee } from "@shared/openingFee";
import AdminPaymentProofBadge from "@/components/AdminPaymentProofBadge";
import AdminOpeningFeeDialog from "@/components/AdminOpeningFeeDialog";
import { INITIAL_AGREEMENT_PROTOCOL } from "@shared/agreementProtocolContent";
import { isProofFor } from "@shared/paymentProof";
import { PAYMENT_SORT_LABELS, sortPayments, type PaymentSortMode } from "@shared/paymentSort";

interface Payment {
  id: number;
  dossierNumber: string;
  /** Référence affichée : COMPTE-… avant paiement, 3M-… après (dossierNumber reste la clé technique). */
  displayReference?: string;
  fullName: string;
  email: string;
  amount: number;
  expectedAmount: number;
  confirmedAmount?: number | null;
  /** Un administrateur a fixé ce montant d'ouverture (sinon : valeur par défaut, à confirmer au candidat). */
  openingFeeConfirmed?: boolean;
  currency: string;
  paymentStatus: "PENDING" | "SUCCESS" | "FAILED" | "CANCELLED";
  paymentMethod?: string;
  paymentDate?: Date;
  transactionId?: string;
  validatedAt?: Date | string | null;
  validatedBy?: string | null;
  receiptUrl?: string;
  receiptMimeType?: string;
  receiptFileName?: string;
  destination?: string | null;
  visaType?: string | null;
  agreementSigned?: boolean;
  paymentSecretCodeSubmittedAt?: Date | string | null;
  paymentReceiptDelivery?: {
    status: "sent" | "failed" | "not_sent";
    lastAttemptAt?: Date | null;
    lastSentAt?: Date | null;
    lastFailureAt?: Date | null;
  };
}

interface AdminPaymentManagementProps {
  sessionToken: string;
  onPaymentUpdated?: () => void;
  /** Ouvre la fiche 360° du dossier lié (online_N). */
  onOpenCandidate?: (openId: string) => void;
}

export function AdminPaymentManagement({ sessionToken, onPaymentUpdated, onOpenCandidate }: AdminPaymentManagementProps) {
  const [documentEditorId, setDocumentEditorId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "PENDING" | "SUCCESS" | "FAILED">("all");
  const [filterMethod, setFilterMethod] = useState<"all" | "mobile_money" | "agency">("all");
  const [filterAgreement, setFilterAgreement] = useState<"all" | "pending" | "signed">("all");
  const [filterReconciliation, setFilterReconciliation] = useState<"all" | "reference_pending" | "amount_gap" | "proof_pending">("all");
  const [summaryStartDate, setSummaryStartDate] = useState("");
  const [summaryEndDate, setSummaryEndDate] = useState("");
  
  // États pour la modale de confirmation
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [actionType, setActionType] = useState<'confirm' | 'cancel' | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [lockedPaymentId, setLockedPaymentId] = useState<number | null>(null);
  const [adminNote, setAdminNote] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [confirmedAmount, setConfirmedAmount] = useState("");
  const [feePayment, setFeePayment] = useState<Payment | null>(null);
  const [correctPayment, setCorrectPayment] = useState<Payment | null>(null);
  const [correctAmount, setCorrectAmount] = useState("");
  const [correctReference, setCorrectReference] = useState("");
  const [correctReason, setCorrectReason] = useState("");
  const [receiptPreview, setReceiptPreview] = useState<Payment | null>(null);
  const [receiptEmailPayment, setReceiptEmailPayment] = useState<Payment | null>(null);
  const [receiptEmailAction, setReceiptEmailAction] = useState<"initial" | "resend">("initial");
  const [agreementPayment, setAgreementPayment] = useState<Payment | null>(null);
  const [agreementSubject, setAgreementSubject] = useState("");
  const [agreementContent, setAgreementContent] = useState(INITIAL_AGREEMENT_PROTOCOL);
  const [agreementPreviewOpen, setAgreementPreviewOpen] = useState(false);

  // Récupérer les paiements via tRPC
  const { data: applicationsData = [], isLoading, refetch } = trpc.application.listApplications.useQuery({
    paymentStatus: filterStatus === "all" ? "ALL" : filterStatus,
    search: searchTerm,
    limit: 100,
    offset: 0,
  });
  const { data: auditLogs = [], isLoading: auditLoading, refetch: refetchAuditLogs } = trpc.clientDocuments.getPaymentAuditLogs.useQuery({ limit: 200 });
  const proofsQuery = trpc.paymentProofs.listForAdmin.useQuery(
    { sessionToken },
    { enabled: Boolean(sessionToken), staleTime: 60_000, retry: 1 },
  );
  const updatePaymentMutation = trpc.application.adminUpdatePaymentStatus.useMutation();
  const correctPaymentMutation = trpc.application.adminCorrectPaymentDetails.useMutation();
  const utils = trpc.useUtils();
  const approvePaymentReceiptMutation = trpc.adminCandidateManagement.approvePaymentReceipt.useMutation();
  const sendPaymentReceiptMutation = trpc.application.adminSendPaymentReceipt.useMutation();
  const sendAgreementProtocolMutation = trpc.adminCandidateManagement.sendAgreementProtocol.useMutation();
  const resendAgreementReminderMutation = trpc.adminCandidateManagement.resendAgreementSignatureReminder.useMutation();
  const sendPackageMutation = trpc.adminCandidateManagement.sendReceiptAndProtocol.useMutation();

  const printReceiptA5 = async (payment: Payment) => {
    try {
      const result = await utils.adminCandidateManagement.getPaymentReceiptA5Html.fetch({
        sessionToken,
        candidateId: `online_${payment.id}`,
      });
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

  const openCorrectPayment = (payment: Payment) => {
    setCorrectPayment(payment);
    setCorrectAmount(String(payment.confirmedAmount ?? payment.expectedAmount ?? payment.amount));
    setCorrectReference(payment.transactionId || "");
    setCorrectReason("");
  };

  const saveCorrectPayment = async () => {
    if (!correctPayment || correctReason.trim().length < 5) return;
    try {
      const result = await correctPaymentMutation.mutateAsync({
        id: correctPayment.id,
        confirmedAmount: correctAmount.trim() ? Number(correctAmount) : undefined,
        paymentReference: correctReference.trim() || undefined,
        reason: correctReason.trim(),
      });
      toast.success(result.changed ? "Montant / référence du reçu mis à jour." : "Aucune modification détectée.");
      setCorrectPayment(null);
      refetch();
      refetchAuditLogs();
      onPaymentUpdated?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Correction impossible.");
    }
  };

  // Transformer les applications en paiements
  const payments: Payment[] = (Array.isArray(applicationsData) ? applicationsData : []).map((app: any) => ({
    id: app.id,
    dossierNumber: app.dossierNumber,
    displayReference: app.displayReference,
    fullName: app.fullName,
    email: app.email,
    amount: app.paymentAmount || app.paymentExpectedAmount || proposedOpeningFee(app.visaType),
    expectedAmount: app.paymentExpectedAmount || app.paymentAmount || proposedOpeningFee(app.visaType),
    confirmedAmount: app.paymentConfirmedAmount,
    openingFeeConfirmed: Boolean(app.openingFeeConfirmed),
    currency: app.paymentCurrency || "XAF",
    paymentStatus: app.paymentStatus || "PENDING",
    paymentMethod: app.paymentMethod,
    paymentDate: app.paymentDate,
    transactionId: app.paymentTransactionId,
    validatedAt: app.paymentValidatedAt,
    validatedBy: app.paymentValidatedBy,
    receiptUrl: app.paymentReceipt?.fileUrl,
    receiptMimeType: app.paymentReceipt?.mimeType,
    receiptFileName: app.paymentReceipt?.fileName,
    destination: app.destination,
    visaType: app.visaType,
    agreementSigned: Boolean(app.agreementSigned),
    paymentSecretCodeSubmittedAt: app.paymentSecretCodeSubmittedAt,
    paymentReceiptDelivery: app.paymentReceiptDelivery,
  }));

  const pendingReferenceCount = payments.filter((payment) => payment.paymentStatus === "PENDING" && Boolean(payment.transactionId)).length;
  const proofItems = proofsQuery.data?.items ?? [];
  const paymentHasProof = (payment: Payment) =>
    proofItems.some((item) => isProofFor(item.fileName, payment.dossierNumber));
  const proofPendingCount = payments.filter(
    (payment) => payment.paymentStatus === "PENDING" && paymentHasProof(payment),
  ).length;

  // Filtrage local complémentaire pour le rapprochement Mobile Money / Agence.
  const [filterReceiptDelivery, setFilterReceiptDelivery] = useState<"all" | "sent" | "failed" | "not_sent">("all");
  const [sortMode, setSortMode] = useState<PaymentSortMode>("recent");
  const filteredPayments = sortPayments(payments, sortMode).filter((payment) => {
    if (filterAgreement === "pending" && (payment.paymentStatus !== "SUCCESS" || payment.agreementSigned)) return false;
    if (filterAgreement === "signed" && !payment.agreementSigned) return false;
    const receiptStatus = payment.paymentReceiptDelivery?.status ?? "not_sent";
    if (filterReceiptDelivery !== "all" && receiptStatus !== filterReceiptDelivery) return false;
    if (filterReconciliation === "reference_pending" && !(payment.paymentStatus === "PENDING" && Boolean(payment.transactionId))) return false;
    if (filterReconciliation === "amount_gap" && (payment.confirmedAmount == null || payment.confirmedAmount === payment.expectedAmount)) return false;
    if (filterReconciliation === "proof_pending" && !(payment.paymentStatus === "PENDING" && paymentHasProof(payment))) return false;
    if (filterMethod === "all") return true;
    const method = String(payment.paymentMethod || "").toLowerCase();
    if (filterMethod === "mobile_money") {
      return method.includes("mobile") || method.includes("orange") || method.includes("mtn");
    }
    return method.includes("agency") || method.includes("agence") || method.includes("cash") || method.includes("caisse");
  });

  const monthlySummary = useMemo(() => {
    const aggregates = new Map<string, { label: string; mobileMoney: number; agency: number; other: number }>();
    for (const payment of payments.filter((item) => {
      if (item.paymentStatus !== "SUCCESS" || !item.paymentDate) return false;
      const dateKey = new Date(item.paymentDate).toISOString().slice(0, 10);
      return (!summaryStartDate || dateKey >= summaryStartDate) && (!summaryEndDate || dateKey <= summaryEndDate);
    })) {
      const date = new Date(payment.paymentDate!);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      const entry = aggregates.get(key) || {
        label: date.toLocaleDateString("fr-FR", { month: "short", year: "numeric" }),
        mobileMoney: 0,
        agency: 0,
        other: 0,
      };
      const method = String(payment.paymentMethod || "").toLowerCase();
      if (method.includes("mobile") || method.includes("orange") || method.includes("mtn")) entry.mobileMoney += payment.amount;
      else if (method.includes("agency") || method.includes("agence") || method.includes("cash") || method.includes("caisse")) entry.agency += payment.amount;
      else entry.other += payment.amount;
      aggregates.set(key, entry);
    }
    return Array.from(aggregates.entries()).sort(([left], [right]) => left.localeCompare(right)).slice(-6).map(([, value]) => value);
  }, [payments, summaryStartDate, summaryEndDate]);
  const monthlyMax = Math.max(1, ...monthlySummary.flatMap((item) => [item.mobileMoney, item.agency, item.other]));

  // Ajouter un indicateur de chargement
  if (isLoading) {
    return <div className="text-center py-8 text-gray-500">Chargement des paiements...</div>;
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case "SUCCESS":
        return "bg-green-100 text-green-800";
      case "PENDING":
        return "bg-yellow-100 text-yellow-800";
      case "FAILED":
        return "bg-red-100 text-red-800";
      case "CANCELLED":
        return "bg-gray-100 text-gray-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "SUCCESS":
        return <CheckCircle2 className="w-4 h-4" />;
      case "PENDING":
        return <Clock className="w-4 h-4" />;
      case "FAILED":
      case "CANCELLED":
        return <XCircle className="w-4 h-4" />;
      default:
        return null;
    }
  };

  const getOperationalPaymentLabel = (payment: Payment) => {
    if (payment.paymentStatus === "SUCCESS") return "Confirmé par un conseiller";
    if (payment.paymentStatus === "FAILED") return "À corriger";
    if (payment.paymentStatus === "CANCELLED") return "Annulé";
    return payment.transactionId ? "Référence soumise à vérifier" : "En attente de référence";
  };

  const getPaymentMethodLabel = (payment: Payment) => {
    const method = String(payment.paymentMethod ?? "").toLowerCase();
    if (method.includes("agency") || method.includes("agence") || method.includes("cash") || method.includes("caisse")) return "Paiement en agence";
    if (method.includes("orange")) return "Orange Money à distance";
    if (method.includes("mobile") || method.includes("mtn")) return "Mobile Money à distance";
    return payment.paymentMethod || "Mode à préciser";
  };

  const getVisaBadge = (visaType?: string | null) => {
    const value = String(visaType ?? "").toLowerCase();
    if (/famille|family|regroup/.test(value)) return { label: "Regroupement familial", className: "border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800" };
    if (/étud|etud|study|student|academic/.test(value)) return { label: "Études", className: "border-violet-200 bg-violet-50 text-violet-800" };
    if (/visit|visiteur|touris|tourism|schengen_tour/.test(value)) return { label: "Visiteurs", className: "border-sky-200 bg-sky-50 text-sky-800" };
    if (/travail|work|emploi|job|permit|schengen_travail/.test(value)) return { label: "Travail", className: "border-amber-200 bg-amber-50 text-amber-900" };
    return { label: visaType?.trim() || "Type à préciser", className: "border-slate-200 bg-slate-50 text-slate-700" };
  };

  const handleSendReceipt = (payment: Payment, action: "initial" | "resend") => {
    setReceiptEmailPayment(payment);
    setReceiptEmailAction(action);
  };

  const handleOpenAgreementProtocol = (payment: Payment) => {
    if (payment.paymentStatus !== "SUCCESS" || payment.agreementSigned) return;
    setAgreementPayment(payment);
    setAgreementPreviewOpen(false);
    setAgreementSubject(`Protocole d’accord — Dossier ${payment.dossierNumber}`);
    setAgreementContent(INITIAL_AGREEMENT_PROTOCOL);
  };

  // Reçu et protocole N°01 dans UN SEUL e-mail. Premier envoi : refusé s'il a déjà eu lieu (aucun doublon) ; confirmation avant un renvoi.
  const handleSendPackage = async (payment: any) => {
    try {
      let result = await sendPackageMutation.mutateAsync({ sessionToken, candidateId: `online_${payment.id}`, resend: false });
      if (result.alreadySent) {
        if (!window.confirm(`Le reçu et le protocole du dossier ${payment.dossierNumber} ont déjà été envoyés. Les renvoyer au candidat ?`)) return;
        result = await sendPackageMutation.mutateAsync({ sessionToken, candidateId: `online_${payment.id}`, resend: true });
      }
      toast.success("Reçu et protocole envoyés ensemble", { description: `${result.dossierNumber} — un seul e-mail avec les deux PDF est parti vers ${result.email}.` });
      await refetch();
      onPaymentUpdated?.();
    } catch (error) {
      toast.error("Envoi impossible", { description: error instanceof Error ? error.message : "Une erreur est survenue." });
    }
  };

  const handleConfirmAgreementProtocol = async () => {
    if (!agreementPayment) return;
    try {
      const result = await sendAgreementProtocolMutation.mutateAsync({
        sessionToken,
        candidateId: `online_${agreementPayment.id}`,
        subject: agreementSubject.trim() || undefined,
        content: agreementContent,
      });
      toast.success("Protocole envoyé", { description: `Déposé dans l’espace client et envoyé par e-mail pour ${result.dossierNumber}.` });
      setAgreementPayment(null);
      setAgreementPreviewOpen(false);
      await refetch();
      onPaymentUpdated?.();
    } catch (error) {
      toast.error("Envoi du protocole impossible", { description: error instanceof Error ? error.message : "Une erreur est survenue." });
    }
  };

  const handleResendAgreementReminder = async (payment: Payment) => {
    if (payment.paymentStatus !== "SUCCESS" || payment.agreementSigned || resendAgreementReminderMutation.isPending) return;
    try {
      const result = await resendAgreementReminderMutation.mutateAsync({ sessionToken, candidateId: `online_${payment.id}` });
      const wa = (result as { whatsappSent?: boolean; whatsappSkippedReason?: string | null }).whatsappSent
        ? " WhatsApp envoyé au client."
        : (result as { whatsappSkippedReason?: string | null }).whatsappSkippedReason
          ? ` WhatsApp non envoyé (${(result as { whatsappSkippedReason?: string | null }).whatsappSkippedReason}).`
          : "";
      toast.success("Relance envoyée", { description: `Le rappel de signature a été envoyé à ${result.email}.${wa}` });
    } catch (error) {
      toast.error("Relance impossible", { description: error instanceof Error ? error.message : "Une erreur est survenue." });
    }
  };

  const handleApproveReceipt = async () => {
    if (!receiptEmailPayment) return;
    try {
      await approvePaymentReceiptMutation.mutateAsync({ sessionToken: "", candidateId: `online_${receiptEmailPayment.id}` });
      toast.success("Reçu validé et signé", { description: `La validation électronique est enregistrée pour ${receiptEmailPayment.dossierNumber}.` });
      await refetch();
      await refetchAuditLogs();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "La validation du reçu a échoué");
    }
  };

  const handleConfirmReceiptEmail = async () => {
    if (!receiptEmailPayment) return;
    try {
      await sendPaymentReceiptMutation.mutateAsync({ id: receiptEmailPayment.id, deliveryMode: receiptEmailAction });
      toast.success(receiptEmailAction === "resend" ? "Confirmation de paiement renvoyée" : "Confirmation de paiement envoyée", {
        description: `Dossier ${receiptEmailPayment.dossierNumber} — ${receiptEmailPayment.email}`,
      });
      setReceiptEmailPayment(null);
      setReceiptEmailAction("initial");
      refetch();
      refetchAuditLogs();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "L’envoi de la confirmation a échoué");
    }
  };

  const handleConfirmPayment = (payment: Payment) => {
    if (lockedPaymentId === payment.id || isProcessing) return;
    setLockedPaymentId(payment.id);
    setSelectedPayment(payment);
    setPaymentReference(payment.transactionId || "");
    setConfirmedAmount(String(payment.confirmedAmount ?? payment.expectedAmount ?? payment.amount));
    setAdminNote("");
    setActionType('confirm');
    setConfirmDialogOpen(true);
  };

  const handleCancelPayment = (payment: Payment) => {
    if (lockedPaymentId === payment.id || isProcessing) return;
    setLockedPaymentId(payment.id);
    setSelectedPayment(payment);
    setActionType('cancel');
    setConfirmDialogOpen(true);
  };

  const handleConfirmAction = async () => {
    if (!selectedPayment || !actionType) return;
    if (actionType === "cancel") {
      const minReason = selectedPayment.paymentStatus === "SUCCESS" ? 5 : 3;
      if (adminNote.trim().length < minReason) {
        toast.error(
          selectedPayment.paymentStatus === "SUCCESS"
            ? "Un motif d’au moins 5 caractères est obligatoire pour annuler un paiement validé."
            : "Un motif de rejet d’au moins 3 caractères est obligatoire.",
        );
        return;
      }
    }
    
    setIsProcessing(true);
    try {
      const paymentResult = await updatePaymentMutation.mutateAsync({
        id: selectedPayment.id,
        paymentStatus: actionType === "confirm" ? "SUCCESS" : "CANCELLED",
        paymentReference: paymentReference.trim() || undefined,
        expectedAmount: actionType === "confirm" ? Number(selectedPayment.expectedAmount) : undefined,
        confirmedAmount: actionType === "confirm" ? Number(confirmedAmount) : undefined,
        adminNotes: actionType === "cancel" ? adminNote.trim() || "Justificatif de paiement à corriger." : "Paiement validé par l’administration.",
      });
      
      if (actionType === 'confirm') {
        if (paymentResult.agreementRequired) {
          toast.warning("Paiement confirmé, traitement encore bloqué", {
            description: paymentResult.packageSent
              ? `Le reçu et le protocole d’accord N°01 du dossier ${selectedPayment.dossierNumber} ont été envoyés ensemble au candidat ; le protocole doit être signé.`
              : paymentResult.packageError
                ? `Le reçu et le protocole n’ont pas pu partir (${paymentResult.packageError}). Utilisez « Reçu + protocole » pour relancer.`
                : `Le protocole du dossier ${selectedPayment.dossierNumber} doit être signé par le client.`,
            duration: 7000,
          });
        } else {
          toast.success("✓ Paiement confirmé et dossier débloqué", {
            description: `Dossier ${selectedPayment.dossierNumber} - ${selectedPayment.fullName}`,
            duration: 5000,
          });
        }
      } else if (actionType === 'cancel') {
        toast.error("✗ Paiement annulé", {
          description: `Dossier ${selectedPayment.dossierNumber} - ${selectedPayment.fullName}`,
          duration: 5000,
        });
      }
      
      setConfirmDialogOpen(false);
      // Le modal vient d’être fermé après une mutation réussie : le parent invalide sa liste candidats.
      onPaymentUpdated?.();
      setSelectedPayment(null);
      setActionType(null);
      setAdminNote("");
      refetch();
      refetchAuditLogs();
    } catch (error) {
      setLockedPaymentId(null);
      toast.error(error instanceof Error ? error.message : "Une erreur s'est produite lors du traitement du paiement");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleExportPayments = () => {
    if (filteredPayments.length === 0) {
      toast.error("Aucun paiement à exporter");
      return;
    }
    const quote = (value: unknown) => {
      const text = String(value ?? "");
      const safeText = /^[=+\-@]/.test(text) ? `'${text}` : text;
      return `"${safeText.replace(/"/g, '""')}"`;
    };
    const headers = ["Dossier", "Candidat", "E-mail", "Mode de paiement", "Référence", "Montant", "Statut paiement", "État reçu", "Dernière remise SMTP", "Date paiement"];
    const rows = filteredPayments.map((p) => [
      p.dossierNumber,
      p.fullName,
      p.email,
      p.paymentMethod || "À préciser",
      p.transactionId || "—",
      `${p.amount} ${p.currency}`,
      p.paymentStatus,
      p.paymentReceiptDelivery?.status === "sent" ? "Reçu envoyé" : p.paymentReceiptDelivery?.status === "failed" ? "Erreur d’envoi" : "Reçu non envoyé",
      p.paymentReceiptDelivery?.lastAttemptAt ? new Date(p.paymentReceiptDelivery.lastAttemptAt).toLocaleString("fr-FR") : "",
      p.paymentDate ? new Date(p.paymentDate).toLocaleDateString("fr-FR") : "",
    ]);
    const csv = [headers, ...rows].map((row) => row.map(quote).join(",")).join("\n");
    const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `paiements_${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Export CSV téléchargé");
  };

  const handleExportExcel = () => {
    if (filteredPayments.length === 0) {
      toast.error("Aucun paiement filtré à exporter");
      return;
    }
    const rows = filteredPayments.map((payment) => `
      <tr>
        <td>${payment.dossierNumber}</td>
        <td>${payment.fullName}</td>
        <td>${payment.email}</td>
        <td>${payment.paymentMethod || "À préciser"}</td>
        <td>${payment.transactionId || "—"}</td>
        <td>${payment.amount} ${payment.currency}</td>
        <td>${payment.paymentStatus}</td>
        <td>${payment.paymentDate ? new Date(payment.paymentDate).toLocaleDateString("fr-FR") : "—"}</td>
      </tr>`).join("");
    const workbook = `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body><table><thead><tr><th>Dossier</th><th>Candidat</th><th>Email</th><th>Mode de paiement</th><th>Référence</th><th>Montant</th><th>Statut</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
    const blob = new Blob(["\ufeff", workbook], { type: "application/vnd.ms-excel;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `suivi_paiements_filtre_${new Date().toISOString().split("T")[0]}.xls`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Export Excel téléchargé");
  };

  const handleExportAuditLogs = () => {
    if (!auditLogs.length) {
      toast.error("Aucune validation de paiement à exporter");
      return;
    }
    const csv = paymentAuditLogsToCsv(auditLogs as any[]);
    const blob = new Blob(["\\ufeff", csv], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `journal_validations_paiement_${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    toast.success("Journal d’audit exporté");
  };

  // Statistiques
  const totalPayments = payments.length;
  const successfulPayments = payments.filter((p) => p.paymentStatus === "SUCCESS").length;
  const pendingPayments = payments.filter((p) => p.paymentStatus === "PENDING").length;
  const totalAmount = payments
    .filter((p) => p.paymentStatus === "SUCCESS")
    .reduce((sum, p) => sum + p.amount, 0);

  return (
    <div className="space-y-6">
      {/* Statistiques */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">Total des Paiements</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalPayments}</div>
            <p className="text-xs text-gray-500 mt-1">dossiers traités</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">Paiements Confirmés</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{successfulPayments}</div>
            <p className="text-xs text-gray-500 mt-1">montant reçu</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">En Attente</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-600">{pendingPayments}</div>
            <p className="text-xs text-gray-500 mt-1">à confirmer</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">Montant Total</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">
              {totalAmount.toLocaleString("fr-FR")} XAF
            </div>
            <p className="text-xs text-gray-500 mt-1">reçu</p>
          </CardContent>
        </Card>
      </div>

      <Card className="border border-indigo-100 bg-gradient-to-br from-indigo-50/70 to-white">
        <CardHeader className="gap-3 pb-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base text-indigo-950">
              <BarChart3 className="h-5 w-5 text-indigo-600" /> Synthèse comptable mensuelle
            </CardTitle>
            <CardDescription>Encaissements validés, ventilés par mode de paiement et calculés à partir des paiements enregistrés.</CardDescription>
          </div>
          <div className="grid grid-cols-2 gap-2" aria-label="Filtrer la synthèse comptable par période">
            <div><Label htmlFor="summary-start-date" className="text-[11px] text-slate-600">Du</Label><Input id="summary-start-date" type="date" value={summaryStartDate} onChange={(event) => setSummaryStartDate(event.target.value)} className="mt-1 h-8 text-xs" /></div>
            <div><Label htmlFor="summary-end-date" className="text-[11px] text-slate-600">Au</Label><Input id="summary-end-date" type="date" min={summaryStartDate || undefined} value={summaryEndDate} onChange={(event) => setSummaryEndDate(event.target.value)} className="mt-1 h-8 text-xs" /></div>
          </div>
        </CardHeader>
        <CardContent>
          {monthlySummary.length === 0 ? (
            <p className="rounded-lg border border-dashed border-indigo-200 bg-white p-5 text-sm text-slate-600">Aucun paiement validé daté n’est encore disponible pour générer la synthèse mensuelle.</p>
          ) : (
            <div className="space-y-4" aria-label="Graphique mensuel des encaissements par mode de paiement">
              {monthlySummary.map((month) => (
                <div key={month.label} className="grid grid-cols-[78px_minmax(0,1fr)_auto] items-center gap-3 text-xs">
                  <span className="font-semibold capitalize text-slate-700">{month.label}</span>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2"><span className="w-20 text-slate-500">Mobile Money</span><div className="h-2 flex-1 overflow-hidden rounded-full bg-amber-100"><div className="h-full rounded-full bg-amber-500" style={{ width: `${(month.mobileMoney / monthlyMax) * 100}%` }} /></div></div>
                    <div className="flex items-center gap-2"><span className="w-20 text-slate-500">Agence</span><div className="h-2 flex-1 overflow-hidden rounded-full bg-blue-100"><div className="h-full rounded-full bg-blue-600" style={{ width: `${(month.agency / monthlyMax) * 100}%` }} /></div></div>
                    {month.other > 0 && <div className="flex items-center gap-2"><span className="w-20 text-slate-500">Autres</span><div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-slate-500" style={{ width: `${(month.other / monthlyMax) * 100}%` }} /></div></div>}
                  </div>
                  <span className="font-semibold text-slate-800">{(month.mobileMoney + month.agency + month.other).toLocaleString("fr-FR")} XAF</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tableau des paiements */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-blue-600" />
                Gestion des Paiements
                {pendingReferenceCount > 0 && <Badge className="ml-2 inline-flex items-center gap-1 bg-amber-100 text-amber-900"><AlertCircle className="h-3.5 w-3.5" />{pendingReferenceCount} référence(s) à vérifier</Badge>}
              </CardTitle>
              <CardDescription>Suivi des paiements des frais d'ouverture de dossier</CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={handleExportPayments} variant="outline" size="sm" data-testid="export-payments-csv" aria-label="Exporter la liste détaillée des paiements en CSV">
                <Download className="w-4 h-4 mr-2" /> Exporter paiements CSV
              </Button>
              <Button onClick={handleExportExcel} variant="outline" size="sm">
                <FileSpreadsheet className="w-4 h-4 mr-2" /> Excel filtré
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Filtres */}
          <div className="flex flex-col md:flex-row gap-3">
            <Input
              aria-label="Rechercher un candidat par nom, dossier ou e-mail"
              placeholder="Rechercher un candidat par nom, dossier ou e-mail..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              maxLength={200}
              className="flex-1"
            />
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Tous les statuts</option>
              <option value="SUCCESS">Confirmés</option>
              <option value="PENDING">En attente de validation</option>
              <option value="FAILED">Échoués</option>
            </select>
            <select
              aria-label="Trier les paiements"
              data-testid="payment-sort"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as PaymentSortMode)}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {(Object.keys(PAYMENT_SORT_LABELS) as PaymentSortMode[]).map((mode) => (
                <option key={mode} value={mode}>{PAYMENT_SORT_LABELS[mode]}</option>
              ))}
            </select>
            <select
              value={filterReconciliation}
              onChange={(e) => setFilterReconciliation(e.target.value as "all" | "reference_pending" | "amount_gap" | "proof_pending")}
              aria-label="Filtrer les rapprochements de paiement"
              data-testid="payment-reconciliation-filter"
              className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Tous les rapprochements</option>
              <option value="proof_pending">Preuve reçue · à confirmer ({proofPendingCount})</option>
              <option value="reference_pending">Référence à vérifier ({pendingReferenceCount})</option>
              <option value="amount_gap">Écart de montant</option>
            </select>
            <select
              value={filterMethod}
              onChange={(e) => setFilterMethod(e.target.value as "all" | "mobile_money" | "agency")}
              aria-label="Filtrer les paiements par mode de règlement"
              className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Tous les modes</option>
              <option value="mobile_money">Mobile Money</option>
              <option value="agency">Paiement en agence</option>
            </select>
            <select
              value={filterAgreement}
              onChange={(e) => setFilterAgreement(e.target.value as "all" | "pending" | "signed")}
              aria-label="Filtrer les protocoles par statut de signature"
              className="px-3 py-2 border border-indigo-200 rounded-lg bg-indigo-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              data-testid="agreement-signature-filter"
            >
              <option value="all">Tous les protocoles</option>
              <option value="pending">Signature en attente</option>
              <option value="signed">Protocole validé</option>
            </select>
            <select
              value={filterReceiptDelivery}
              onChange={(e) => setFilterReceiptDelivery(e.target.value as "all" | "sent" | "failed" | "not_sent")}
              aria-label="Filtrer les paiements par état de reçu"
              className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Tous les reçus</option>
              <option value="sent">Reçu envoyé</option>
              <option value="failed">Erreur d’envoi</option>
              <option value="not_sent">Reçu non envoyé</option>
            </select>
          </div>

          {/* Tableau */}
          {filteredPayments.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <CreditCard className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <p>Aucun paiement trouvé</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200">
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Dossier</th>
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Candidat</th>
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Email</th>
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Mode / Référence</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Montant</th>
                    <th className="text-center py-3 px-4 font-semibold text-gray-700">Statut</th>
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Remise SMTP</th>
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Date</th>
                    <th className="text-center py-3 px-4 font-semibold text-gray-700">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPayments.map((payment) => (
                    <tr key={payment.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                      <td className="py-3 px-4 font-mono text-blue-600">
                        <div className="flex flex-col items-start gap-1">
                          <span title={`Numéro technique : ${payment.dossierNumber}`}>{payment.displayReference ?? payment.dossierNumber}</span>
                          <Badge variant="outline" className={`font-sans text-[11px] font-bold ${getVisaBadge(payment.visaType).className}`} data-testid="payment-visa-badge" title={payment.destination ? `Destination : ${payment.destination}` : undefined}>
                            {getVisaBadge(payment.visaType).label}
                          </Badge>
                          <AdminPaymentProofBadge sessionToken={sessionToken} reference={payment.dossierNumber} />
                        </div>
                      </td>
                      <td className="py-3 px-4 font-medium text-gray-900">{payment.fullName}</td>
                      <td className="py-3 px-4 text-gray-600">{payment.email}</td>
                      <td className="py-3 px-4 text-xs text-gray-600">
                        <p className="font-medium text-slate-800">{getPaymentMethodLabel(payment)}</p>
                        <p className="mt-0.5 font-mono text-slate-500">{payment.transactionId || "Référence non fournie"}</p>
                      </td>
                      <td className="py-3 px-4 text-right text-xs text-gray-700">
                        <p><span className="text-gray-500">Attendu :</span> <strong>{payment.expectedAmount.toLocaleString("fr-FR")} {payment.currency}</strong></p>
                        {payment.paymentStatus !== "SUCCESS" && !payment.openingFeeConfirmed && (
                          <p className="mt-0.5 text-[11px] font-semibold text-amber-700" data-testid="opening-fee-default-warning">Montant par défaut : à confirmer par écrit au candidat</p>
                        )}
                        {payment.paymentStatus !== "SUCCESS" && (
                          <button type="button" className="mt-0.5 text-[11px] font-semibold text-blue-700 underline underline-offset-2" data-testid="edit-opening-fee" onClick={() => setFeePayment(payment)}>
                            Modifier le montant
                          </button>
                        )}
                        {payment.paymentStatus === "SUCCESS" && (
                          <button type="button" className="mt-0.5 text-[11px] font-semibold text-indigo-700 underline underline-offset-2" data-testid="correct-payment-details" onClick={() => openCorrectPayment(payment)}>
                            Corriger montant / référence
                          </button>
                        )}
                        <p className={payment.confirmedAmount != null && payment.confirmedAmount !== payment.expectedAmount ? "font-bold text-rose-700" : "text-emerald-700"}><span className="text-gray-500">Confirmé :</span> {payment.confirmedAmount != null ? `${payment.confirmedAmount.toLocaleString("fr-FR")} ${payment.currency}` : "—"}</p>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <Badge className={`flex items-center gap-1 w-fit mx-auto ${getStatusColor(payment.paymentStatus)}`}>
                            {getStatusIcon(payment.paymentStatus)}
                            {getOperationalPaymentLabel(payment)}
                          </Badge>
                          {payment.paymentStatus === "SUCCESS" && <span className="text-[11px] text-slate-500">{payment.validatedBy || "Conseiller non renseigné"} · {payment.validatedAt ? new Date(payment.validatedAt).toLocaleString("fr-FR") : "Date non renseignée"}</span>}
                          {payment.paymentStatus !== "SUCCESS" ? (
                            <Badge variant="outline" className="border-slate-200 bg-slate-50 text-[11px] text-slate-600">Paiement requis</Badge>
                          ) : payment.agreementSigned ? (
                            <Badge variant="outline" className="inline-flex items-center gap-1 border-emerald-200 bg-emerald-50 text-[11px] font-bold text-emerald-800" data-testid="agreement-status-signed"><CheckCircle2 className="h-3.5 w-3.5" />Protocole validé</Badge>
                          ) : (
                            <Badge variant="outline" className="inline-flex items-center gap-1 border-amber-200 bg-amber-50 text-[11px] font-bold text-amber-800" data-testid="agreement-status-pending" title="Accord requis avant le traitement"><Clock className="h-3.5 w-3.5" />Accord requis · Signature en attente</Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {payment.paymentStatus !== "SUCCESS" ? (
                          <span className="text-slate-500">Après validation</span>
                        ) : payment.paymentReceiptDelivery?.status === "sent" ? (
                          <div>
                            <Badge className="bg-emerald-100 text-emerald-800">Reçu envoyé</Badge>
                            <p className="mt-1 whitespace-nowrap">{payment.paymentReceiptDelivery.lastSentAt ? new Date(payment.paymentReceiptDelivery.lastSentAt).toLocaleString("fr-FR") : "Horodatage indisponible"}</p>
                          </div>
                        ) : payment.paymentReceiptDelivery?.status === "failed" ? (
                          <div>
                            <Badge className="bg-rose-100 text-rose-800">Erreur d’envoi</Badge>
                            <p className="mt-1 whitespace-nowrap">{payment.paymentReceiptDelivery.lastFailureAt ? new Date(payment.paymentReceiptDelivery.lastFailureAt).toLocaleString("fr-FR") : "Dernière tentative inconnue"}</p>
                          </div>
                        ) : (
                          <Badge className="bg-slate-100 text-slate-700">Reçu non envoyé</Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-gray-600">
                        {payment.paymentDate
                          ? new Date(payment.paymentDate).toLocaleDateString("fr-FR")
                          : "—"}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {onOpenCandidate ? (
                            <Button
                              type="button"
                              onClick={() => onOpenCandidate(`online_${payment.id}`)}
                              variant="ghost"
                              size="sm"
                              data-testid={`payment-open-dossier-${payment.id}`}
                              title={`Ouvrir le dossier ${payment.dossierNumber}`}
                              className="text-slate-700 hover:bg-slate-100"
                            >
                              <Eye className="w-4 h-4" /><span className="hidden lg:inline">Dossier</span>
                            </Button>
                          ) : null}
                          {payment.receiptUrl && <Button onClick={() => setReceiptPreview(payment)} variant="ghost" size="sm" title="Prévisualiser le justificatif de paiement" className="text-blue-700 hover:bg-blue-50"><Eye className="w-4 h-4" /><span className="hidden lg:inline">Aperçu</span></Button>}
                          {payment.paymentStatus === "PENDING" && (
                            <>
                              <Button
                                onClick={() => handleConfirmPayment(payment)}
                                variant="ghost"
                                size="sm"
                                title={payment.paymentMethod?.toLowerCase().includes("agency") || payment.paymentMethod?.toLowerCase().includes("agence") ? "Valider le paiement en agence" : "Confirmer le paiement"}
                                aria-label={payment.paymentMethod?.toLowerCase().includes("agency") || payment.paymentMethod?.toLowerCase().includes("agence") ? `Valider le paiement en agence du dossier ${payment.dossierNumber}` : `Confirmer le paiement du dossier ${payment.dossierNumber}`}
                                className="text-green-600 hover:text-green-700 hover:bg-green-50 transition-colors"
                                disabled={isProcessing || lockedPaymentId === payment.id}
                              >
                                {lockedPaymentId === payment.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                                <span className="hidden xl:inline">{lockedPaymentId === payment.id ? "Traitement…" : payment.paymentMethod?.toLowerCase().includes("agency") || payment.paymentMethod?.toLowerCase().includes("agence") ? "Valider agence" : "Valider"}</span>
                              </Button>
                              <Button
                                onClick={() => handleCancelPayment(payment)}
                                variant="ghost"
                                size="sm"
                                title="Annuler le paiement"
                                className="text-red-600 hover:text-red-700 hover:bg-red-50 transition-colors"
                                disabled={isProcessing || lockedPaymentId === payment.id}
                              >
                                {lockedPaymentId === payment.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                              </Button>
                            </>
                          )}
                          {payment.paymentStatus === "SUCCESS" && <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800" title="Ce paiement est déjà confirmé ; aucune seconde validation n’est nécessaire."><CheckCircle2 className="h-3.5 w-3.5" /> Validé · {payment.validatedBy || "conseiller"}</span>}
                          {payment.paymentStatus === "SUCCESS" && (
                            <Button
                              onClick={() => handleCancelPayment(payment)}
                              variant="ghost"
                              size="sm"
                              title="Annuler le paiement déjà validé (motif obligatoire)"
                              aria-label={`Annuler le paiement validé du dossier ${payment.dossierNumber}`}
                              className="text-red-700 hover:text-red-800 hover:bg-red-50"
                              disabled={isProcessing || lockedPaymentId === payment.id}
                              data-testid="cancel-validated-payment"
                            >
                              {lockedPaymentId === payment.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                              <span className="hidden xl:inline">Annuler paiement</span>
                            </Button>
                          )}
                          <Button onClick={() => setDocumentEditorId(`online_${payment.id}`)} variant="ghost" size="sm" title="Modifier le reçu et le protocole d’accord (montant propre au dossier), voir l’aperçu PDF, puis les envoyer" aria-label={`Modifier le reçu et le protocole du dossier ${payment.dossierNumber}`} className="text-indigo-800 hover:bg-indigo-50" data-testid={`edit-documents-${payment.id}`}>
                            <FilePenLine className="h-4 w-4" /><span className="hidden xl:inline">Reçu & protocole</span>
                          </Button>
                          {payment.paymentStatus === "SUCCESS" && (
                            <>
                              <Button onClick={() => openCorrectPayment(payment)} variant="ghost" size="sm" title="Corriger le montant confirmé ou la référence du reçu" aria-label={`Corriger le reçu du dossier ${payment.dossierNumber}`} className="text-indigo-700 hover:bg-indigo-50" data-testid="correct-payment-details-action">
                                <Pencil className="h-4 w-4" /><span className="hidden xl:inline">Corriger reçu</span>
                              </Button>
                              <Button onClick={() => void printReceiptA5(payment)} variant="ghost" size="sm" title="Imprimer le reçu A5 (caisse)" aria-label={`Imprimer le reçu A5 du dossier ${payment.dossierNumber}`} className="text-slate-700 hover:bg-slate-100" data-testid="print-receipt-a5-payments">
                                <Printer className="h-4 w-4" /><span className="hidden xl:inline">A5</span>
                              </Button>
                              <Button onClick={() => void handleSendPackage(payment)} variant="ghost" size="sm" title="Envoyer le reçu et le protocole d’accord N°01 ensemble, dans un seul e-mail" aria-label={`Envoyer reçu et protocole du dossier ${payment.dossierNumber}`} className="text-blue-700 hover:bg-blue-50" disabled={sendPackageMutation.isPending} data-testid="send-receipt-and-protocol">
                                {sendPackageMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}<span className="hidden xl:inline">Reçu + protocole</span>
                              </Button>
                            </>
                          )}
                          {payment.paymentStatus === "SUCCESS" && !payment.agreementSigned && (
                            <>
                              <Button onClick={() => handleOpenAgreementProtocol(payment)} variant="ghost" size="sm" title="Préparer et envoyer le protocole d’accord" aria-label={`Préparer le protocole du dossier ${payment.dossierNumber}`} className="text-amber-700 hover:bg-amber-50" disabled={sendAgreementProtocolMutation.isPending}>
                                <Mail className="h-4 w-4" /><span className="hidden xl:inline">Envoyer protocole</span>
                              </Button>
                              <Button onClick={() => void handleResendAgreementReminder(payment)} variant="ghost" size="sm" title="Envoyer un e-mail de relance de signature" aria-label={`Relancer la signature du dossier ${payment.dossierNumber}`} className="text-indigo-700 hover:bg-indigo-50" disabled={resendAgreementReminderMutation.isPending} data-testid="resend-agreement-reminder">
                                {resendAgreementReminderMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}<span className="hidden xl:inline">Relancer signature</span>
                              </Button>
                            </>
                          )}
                          {payment.paymentStatus === "SUCCESS" && (
                            payment.paymentReceiptDelivery?.status === "failed" ? (
                              <Button
                                onClick={() => handleSendReceipt(payment, "resend")}
                                variant="ghost"
                                size="sm"
                                title="Renvoyer le reçu après échec"
                                aria-label={`Renvoyer le reçu du dossier ${payment.dossierNumber}`}
                                className="text-rose-700 hover:bg-rose-50 transition-colors"
                                disabled={isProcessing || sendPaymentReceiptMutation.isPending}
                              >
                                <Mail className="w-4 h-4" />
                              </Button>
                            ) : payment.paymentReceiptDelivery?.status !== "sent" ? (
                              <Button
                                onClick={() => handleSendReceipt(payment, "initial")}
                                variant="ghost"
                                size="sm"
                                title="Envoyer le reçu"
                                aria-label={`Envoyer le reçu du dossier ${payment.dossierNumber}`}
                                className="hover:bg-blue-50 transition-colors"
                                disabled={isProcessing || sendPaymentReceiptMutation.isPending}
                              >
                                <Mail className="w-4 h-4" />
                              </Button>
                            ) : null
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Journal d’audit des validations */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2">
                <History className="w-5 h-5 text-indigo-600" />
                Journal des validations de paiement
              </CardTitle>
              <CardDescription>Historique détaillé des confirmations, vérifications et annulations effectuées par les administrateurs.</CardDescription>
            </div>
            <Button onClick={handleExportAuditLogs} variant="outline" size="sm" disabled={auditLoading || !auditLogs.length}>
              <FileSpreadsheet className="w-4 h-4 mr-2" />
              Exporter le journal CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {auditLoading ? (
            <div className="flex items-center justify-center gap-3 py-8 text-gray-500">
              <Loader2 className="w-5 h-5 animate-spin" /> Chargement du journal...
            </div>
          ) : !auditLogs.length ? (
            <p className="text-center py-8 text-gray-500">Aucune validation enregistrée pour le moment.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-indigo-100">
              <table className="w-full text-sm">
                <thead className="bg-indigo-50/70">
                  <tr>
                    <th className="text-left py-3 px-4">Date</th>
                    <th className="text-left py-3 px-4">Administrateur</th>
                    <th className="text-left py-3 px-4">Action</th>
                    <th className="text-left py-3 px-4">Candidat</th>
                    <th className="text-left py-3 px-4">Montant</th>
                    <th className="text-left py-3 px-4">Détails</th>
                  </tr>
                </thead>
                <tbody>
                  {(auditLogs as any[]).map((log) => (
                    <tr key={log.id} className="border-t border-indigo-50 hover:bg-indigo-50/30 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">{log.createdAt ? new Date(log.createdAt).toLocaleString("fr-FR") : "—"}</td>
                      <td className="py-3 px-4">{log.adminName || log.adminEmail || "—"}</td>
                      <td className="py-3 px-4"><Badge className="bg-indigo-100 text-indigo-800">{log.action || "—"}</Badge></td>
                      <td className="py-3 px-4">{log.candidateEmail || "—"}</td>
                      <td className="py-3 px-4">{log.amount || "—"}</td>
                      <td className="py-3 px-4 max-w-xs truncate" title={log.details || ""}>{log.details || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modale de confirmation */}
      <Dialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {actionType === 'confirm' ? (
                <>
                  <CheckCircle2 className="w-5 h-5 text-green-600" />
                  Confirmer le Paiement
                </>
              ) : (
                <>
                  <AlertCircle className="w-5 h-5 text-red-600" />
                  Annuler le Paiement
                </>
              )}
            </DialogTitle>
            <DialogDescription>
              {selectedPayment && (
                <div className="space-y-3 mt-4">
                  <div className="bg-gray-50 p-3 rounded-lg space-y-2">
                    <div className="flex justify-between">
                      <span className="text-gray-600">Dossier:</span>
                      <span className="font-semibold text-gray-900">{selectedPayment.displayReference ?? selectedPayment.dossierNumber}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">Candidat:</span>
                      <span className="font-semibold text-gray-900">{selectedPayment.fullName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">Montant attendu:</span>
                      <span className="font-semibold text-gray-900">
                        {selectedPayment.expectedAmount.toLocaleString("fr-FR")} {selectedPayment.currency}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">Référence / mode:</span>
                      <span className="max-w-[60%] text-right font-semibold text-gray-900">{getPaymentMethodLabel(selectedPayment)} · {selectedPayment.transactionId || "À fournir"}</span>
                    </div>
                  </div>
                  
                      {actionType === 'confirm' ? (
                    <div className="space-y-3">
                        <p className="text-sm text-slate-700">
                        En confirmant ce versement de <strong>{(Number(confirmedAmount) || selectedPayment.expectedAmount).toLocaleString("fr-FR")} {selectedPayment.currency}</strong>, vous validez l'ouverture officielle du dossier <strong>{selectedPayment.dossierNumber}</strong> et débloquez la quittance PDF pour le candidat.
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <Label htmlFor="admin-payment-reference" className="text-xs font-semibold text-slate-800">Référence Orange Money ou mention agence <span className="font-normal text-slate-500">(facultatif)</span></Label>
                          <Input id="admin-payment-reference" value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} placeholder="Facultatif — référence ou paiement en agence" maxLength={255} className="mt-2 bg-white" disabled={isProcessing} />
                        </div>
                        <div>
                          <Label htmlFor="admin-confirmed-amount" className="text-xs font-semibold text-slate-800">Montant confirmé ({selectedPayment.currency})</Label>
                          <Input id="admin-confirmed-amount" type="number" min="0" step="1" value={confirmedAmount} onChange={(event) => setConfirmedAmount(event.target.value)} className="mt-2 bg-white" disabled={isProcessing} />
                          <p className="mt-1 text-xs text-slate-500">Attendu : {selectedPayment.expectedAmount.toLocaleString("fr-FR")} {selectedPayment.currency}</p>
                        </div>
                      </div>
                      <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                        La référence est facultative. Le conseiller peut confirmer simplement le paiement, y compris pour un paiement en agence ; une trace VALIDATION_MANUELLE sera enregistrée si aucune référence n’est saisie.
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 pt-1">
                      <p className="text-sm text-red-600">
                        En rejetant ce justificatif, indiquez le motif qui sera transmis au candidat dans son espace.
                      </p>
                      <Label className="text-xs font-semibold text-slate-800">Motif du rejet :</Label>
                      <Input
                        placeholder="Ex: Image illisible, référence Mobile Money introuvable..."
                        value={adminNote}
                        onChange={(e) => setAdminNote(e.target.value)}
                        maxLength={1000}
                        className="text-xs"
                      />
                    </div>
                  )}
                </div>
              )}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setConfirmDialogOpen(false)}
              disabled={isProcessing}
            >
              Fermer
            </Button>
            <Button
              onClick={handleConfirmAction}
              disabled={isProcessing || (actionType === 'cancel' && adminNote.trim().length < 3)}
              className={actionType === 'confirm' ? 'bg-emerald-700 hover:bg-emerald-800 text-white font-semibold' : 'bg-red-600 hover:bg-red-700 text-white font-semibold'}
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Traitement...
                </>
              ) : (
                actionType === 'confirm' ? '✓ Confirmer et valider la quittance' : '✗ Rejeter le justificatif'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(receiptPreview)} onOpenChange={(open) => !open && setReceiptPreview(null)}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Justificatif de paiement</DialogTitle>
            <DialogDescription>{receiptPreview?.receiptFileName || `Reçu du dossier ${receiptPreview?.dossierNumber || ""}`}</DialogDescription>
          </DialogHeader>
          {receiptPreview?.receiptUrl && (receiptPreview.receiptMimeType?.startsWith("image/") ? (
            <img src={receiptPreview.receiptUrl} alt={`Justificatif de paiement — ${receiptPreview.fullName}`} className="max-h-[65vh] w-full rounded-lg border object-contain" />
          ) : (
            <iframe src={receiptPreview.receiptUrl} title={`Justificatif de paiement — ${receiptPreview.fullName}`} className="h-[65vh] w-full rounded-lg border" />
          ))}
          <DialogFooter><Button variant="outline" onClick={() => setReceiptPreview(null)}>Fermer</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(agreementPayment)} onOpenChange={(open) => !open && !sendAgreementProtocolMutation.isPending && setAgreementPayment(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Préparer le protocole d’accord</DialogTitle>
            <DialogDescription>{agreementPayment ? `Le paiement du dossier ${agreementPayment.dossierNumber} est confirmé. Le protocole sera déposé dans l’espace client et envoyé à ${agreementPayment.email} après votre contrôle et votre confirmation.` : ""}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="agreement-subject">Objet de l’e-mail</Label>
              <Input id="agreement-subject" value={agreementSubject} onChange={(event) => setAgreementSubject(event.target.value)} className="mt-2" maxLength={255} disabled={sendAgreementProtocolMutation.isPending} />
            </div>
            <div>
              <Label htmlFor="agreement-content">Texte modifiable du protocole</Label>
              <textarea id="agreement-content" value={agreementContent} onChange={(event) => setAgreementContent(event.target.value)} className="mt-2 min-h-[360px] w-full rounded-md border border-slate-300 bg-white p-3 text-sm leading-6 outline-none focus:ring-2 focus:ring-blue-500" maxLength={12000} disabled={sendAgreementProtocolMutation.isPending} />
              <p className="mt-1 text-xs text-slate-500">Le texte par défaut est la version enrichie 2026-09-08-v2. Toute modification est enregistrée dans le protocole envoyé.</p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3">
              <div className="flex items-center gap-2 text-sm text-indigo-950"><FileText className="h-4 w-4 text-indigo-700" /><span>Contrôle humain requis avant l’envoi.</span></div>
              <Button type="button" variant="outline" onClick={() => setAgreementPreviewOpen((open) => !open)} disabled={sendAgreementProtocolMutation.isPending || agreementContent.trim().length < 50} data-testid="preview-agreement-protocol">
                <Eye className="mr-2 h-4 w-4" />{agreementPreviewOpen ? "Masquer l’aperçu" : "Prévisualiser le PDF"}
              </Button>
            </div>
            {agreementPreviewOpen && <div className="overflow-hidden rounded-xl border border-slate-300 bg-slate-100 p-3" data-testid="agreement-protocol-preview">
              <div className="mx-auto max-w-2xl bg-white p-6 shadow-sm">
                <div className="rounded-t-lg bg-[#0f2460] px-5 py-4 text-white"><p className="text-lg font-black tracking-wide">3M TRAVEL AGENCY</p><p className="text-xs text-blue-100">Protocole d’accord N°01 — accompagnement administratif</p></div>
                <div className="min-h-[260px] whitespace-pre-line px-5 py-6 text-sm leading-6 text-slate-700">{agreementContent}</div>
                <div className="border-t-2 border-amber-500 px-5 pt-3 text-[11px] text-slate-500">3M TRAVEL AGENCY — RCCM CM-NSI-01-2026-B13-01038 | NIU : M092618996818Q<br />Yaoundé, Cameroun · hello@3mtravelagency.com · +237 698 104 832</div>
              </div>
            </div>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAgreementPayment(null)} disabled={sendAgreementProtocolMutation.isPending}>Annuler</Button>
            <Button onClick={handleConfirmAgreementProtocol} disabled={sendAgreementProtocolMutation.isPending || agreementContent.trim().length < 50 || !sessionToken} className="bg-blue-700 text-white hover:bg-blue-800">
              {sendAgreementProtocolMutation.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Envoi…</> : <><Mail className="mr-2 h-4 w-4" />Confirmer l’envoi</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(receiptEmailPayment)} onOpenChange={(open) => !open && setReceiptEmailPayment(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{receiptEmailAction === "resend" ? "Renvoyer la confirmation de paiement" : "Envoyer la confirmation de paiement"}</DialogTitle>
            <DialogDescription>
              {receiptEmailPayment ? `Un e-mail réel sera ${receiptEmailAction === "resend" ? "renvoyé" : "envoyé"} à ${receiptEmailPayment.email} pour le dossier ${receiptEmailPayment.dossierNumber}. Cette action sera journalisée.` : ""}
            </DialogDescription>
          </DialogHeader>
           <p className="text-sm text-slate-700">Le paiement doit être validé avant cette étape. Le reçu est ensuite validé et signé électroniquement par l’agence avant l’envoi. Les frais d’ouverture et de traitement sont non remboursables après le début des diligences, sauf disposition impérative contraire applicable au dossier.</p>
           <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Si le reçu n’a pas encore été approuvé, commencez par enregistrer la validation électronique. Aucun e-mail ne sera envoyé pendant cette action.</div>
           <DialogFooter>
             <Button variant="outline" onClick={() => { setReceiptEmailPayment(null); setReceiptEmailAction("initial"); }} disabled={sendPaymentReceiptMutation.isPending || approvePaymentReceiptMutation.isPending}>Annuler</Button>
             <Button variant="outline" onClick={handleApproveReceipt} disabled={sendPaymentReceiptMutation.isPending || approvePaymentReceiptMutation.isPending} className="border-blue-300 text-blue-800">
               {approvePaymentReceiptMutation.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Validation…</> : <><CheckCircle2 className="mr-2 h-4 w-4" />Valider et signer</>}
             </Button>
             <Button onClick={handleConfirmReceiptEmail} disabled={sendPaymentReceiptMutation.isPending || approvePaymentReceiptMutation.isPending} className="bg-blue-700 text-white hover:bg-blue-800">
              {sendPaymentReceiptMutation.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Envoi…</> : <><Mail className="mr-2 h-4 w-4" />{receiptEmailAction === "resend" ? "Confirmer le renvoi" : "Confirmer l’envoi"}</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AdminOpeningFeeDialog payment={feePayment} onClose={() => setFeePayment(null)} onSaved={() => { setFeePayment(null); refetch(); }} />

      <Dialog open={correctPayment !== null} onOpenChange={(open) => { if (!open) setCorrectPayment(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Corriger le reçu — {correctPayment?.dossierNumber}</DialogTitle>
            <DialogDescription>
              {correctPayment?.fullName} · met à jour le montant confirmé et la référence sans annuler le paiement. Le reçu A5 / PDF utiliseront ces valeurs.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="correct-confirmed-amount" className="text-xs font-semibold">Montant confirmé ({correctPayment?.currency ?? "XAF"})</Label>
              <Input id="correct-confirmed-amount" type="number" inputMode="numeric" className="mt-1" value={correctAmount} onChange={(event) => setCorrectAmount(event.target.value)} data-testid="correct-confirmed-amount" />
            </div>
            <div>
              <Label htmlFor="correct-payment-reference" className="text-xs font-semibold">Référence de paiement</Label>
              <Input id="correct-payment-reference" className="mt-1" value={correctReference} onChange={(event) => setCorrectReference(event.target.value)} maxLength={255} data-testid="correct-payment-reference" />
            </div>
            <div>
              <Label htmlFor="correct-payment-reason" className="text-xs font-semibold">Motif (obligatoire)</Label>
              <Input id="correct-payment-reason" className="mt-1" value={correctReason} onChange={(event) => setCorrectReason(event.target.value)} maxLength={500} data-testid="correct-payment-reason" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCorrectPayment(null)} disabled={correctPaymentMutation.isPending}>Annuler</Button>
            <Button onClick={() => void saveCorrectPayment()} disabled={correctReason.trim().length < 5 || correctPaymentMutation.isPending} data-testid="correct-payment-save">
              {correctPaymentMutation.isPending ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AdminReceiptProtocolEditor
        sessionToken={sessionToken}
        candidateId={documentEditorId}
        open={documentEditorId !== null}
        onOpenChange={(next) => { if (!next) setDocumentEditorId(null); }}
      />
    </div>
  );
}
