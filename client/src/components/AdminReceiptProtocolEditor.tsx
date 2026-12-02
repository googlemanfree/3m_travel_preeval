import SecondProtocolPanel from "@/components/SecondProtocolPanel";
import { REFUND_NOTE_MAX, REFUND_POLICIES, REFUND_POLICY_LABEL, type RefundPolicy } from "@shared/paymentLedger";
import React from "react";
import { FileText, Loader2, Plus, RotateCcw, Save, Send, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { AdminPaymentLedgerPanel } from "@/components/AdminPaymentLedgerPanel";
import { AdminDossierTimeline } from "@/components/AdminDossierTimeline";
import { AdminDocumentVersions } from "@/components/AdminDocumentVersions";

type Props = {
  sessionToken: string;
  /** « online_12 » ou « agency_7 » */
  candidateId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
};

/** Date ISO → valeur d'un champ « datetime-local » (heure de Douala, UTC+1, sans changement d'heure). */
function toLocalInput(iso: string): string {
  const date = new Date(new Date(iso).getTime() + 60 * 60 * 1000);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 16) : "";
}
function fromLocalInput(value: string): string {
  const date = new Date(new Date(`${value}:00.000Z`).getTime() - 60 * 60 * 1000);
  return Number.isFinite(date.getTime()) ? date.toISOString() : "";
}

function openPdf(base64: string) {
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) toast.error("Autorisez les fenêtres pop-up pour voir l'aperçu PDF.");
  window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
}

/**
 * Reçu et Protocole d'accord N°01 : valeurs par défaut proposées, modifiables à tout moment, aperçu PDF, enregistrement, puis envoi ensemble.
 * Le montant des frais d'ouverture est propre à chaque dossier. L'envoi reste réservé aux paiements confirmés.
 */
export function AdminReceiptProtocolEditor({ sessionToken, candidateId, open, onOpenChange, onChanged }: Props) {
  const utils = trpc.useUtils();
  const query = trpc.adminDocumentDrafts.get.useQuery(
    { sessionToken, candidateId: candidateId ?? "online_0" },
    { enabled: open && Boolean(candidateId) && Boolean(sessionToken), refetchOnWindowFocus: false, retry: false },
  );
  const data = query.data;

  const [amount, setAmount] = React.useState("");
  const [currency, setCurrency] = React.useState("XAF");
  const [paymentDate, setPaymentDate] = React.useState("");
  const [method, setMethod] = React.useState("");
  const [reference, setReference] = React.useState("");
  const [amountReason, setAmountReason] = React.useState("");
  const [paymentNature, setPaymentNature] = React.useState<"" | "total" | "avance">("");
  const [balanceDue, setBalanceDue] = React.useState("");
  // Onglet affiché : le bouton « Ajouter un autre reçu » ouvre directement l'onglet Versements sur « autre objet de paiement ».
  const [tab, setTab] = React.useState("receipt");
  const [ledgerRun, setLedgerRun] = React.useState(0);
  const [refundPolicy, setRefundPolicy] = React.useState<RefundPolicy>("to_confirm");
  const [refundNote, setRefundNote] = React.useState("");
  const [protocol, setProtocol] = React.useState("");
  const [loadedFor, setLoadedFor] = React.useState<string | null>(null);

  // Les champs se remplissent une fois par dossier ouvert : la saisie en cours n'est jamais écrasée par une actualisation.
  React.useEffect(() => {
    if (!data || !candidateId || loadedFor === candidateId) return;
    const effective = data.receipt.saved ?? data.receipt.defaults;
    setAmount(String(Math.round(effective.amount)));
    setCurrency(effective.currency);
    setPaymentDate(toLocalInput(effective.paymentDate));
    setMethod(effective.paymentMethod);
    setReference(effective.paymentReference ?? "");
    setAmountReason(data.receipt.amountReason ?? "");
    setPaymentNature(effective.paymentNature ?? "");
    setBalanceDue(effective.balanceDue ? String(Math.round(effective.balanceDue)) : "");
    setRefundPolicy((effective.refundPolicy as RefundPolicy | null | undefined) ?? "to_confirm");
    setRefundNote(effective.refundPolicyNote ?? "");
    setProtocol(data.protocol.content);
    setLoadedFor(candidateId);
  }, [data, candidateId, loadedFor]);
  React.useEffect(() => {
    if (!open) setLoadedFor(null);
  }, [open]);

  const receiptPayload = () => ({
    amount: Number(amount.replace(/\s/g, "")),
    currency: currency.trim().toUpperCase(),
    paymentDate: fromLocalInput(paymentDate),
    paymentMethod: method,
    paymentReference: reference.trim() ? reference.trim() : null,
    amountReason: amountReason.trim() ? amountReason.trim() : null,
    paymentNature: paymentNature || null,
    balanceDue: paymentNature === "avance" && Number(balanceDue.replace(/\s/g, "")) > 0 ? Number(balanceDue.replace(/\s/g, "")) : null,
    refundPolicy,
    refundPolicyNote: refundPolicy !== "to_confirm" && refundNote.trim() ? refundNote.trim() : null,
  });

  const refresh = () => {
    void utils.adminDocumentDrafts.get.invalidate();
    void utils.adminDocumentDrafts.history.invalidate();
    onChanged?.();
  };
  const fail = (title: string) => (error: { message: string }) => toast.error(title, { description: error.message });

  const saveReceipt = trpc.adminDocumentDrafts.saveReceipt.useMutation({ onSuccess: async () => {
      toast.success("Reçu enregistré", { description: "C'est cette version qui partira avec le protocole." });
      // Protocole non modifié à la main : son texte par défaut reprend le montant et la nature du versement du reçu enregistré.
      if (candidateId && !data?.protocol.modified) {
        try {
          const fresh = await utils.adminDocumentDrafts.get.fetch({ sessionToken, candidateId });
          if (!fresh.protocol.modified) setProtocol(fresh.protocol.content);
        } catch { /* le texte reste celui affiché */ }
      }
      refresh();
    }, onError: fail("Reçu non enregistré") });
  const resetReceipt = trpc.adminDocumentDrafts.resetReceipt.useMutation({ onSuccess: () => { toast.success("Reçu rétabli aux valeurs par défaut"); setLoadedFor(null); refresh(); }, onError: fail("Rétablissement impossible") });
  const previewReceipt = trpc.adminDocumentDrafts.previewReceipt.useMutation({ onSuccess: (result) => openPdf(result.pdfBase64), onError: fail("Aperçu du reçu impossible") });
  const saveProtocol = trpc.adminDocumentDrafts.saveProtocol.useMutation({ onSuccess: () => { toast.success("Protocole enregistré", { description: "C'est ce texte qui partira au candidat." }); refresh(); }, onError: fail("Protocole non enregistré") });
  const resetProtocol = trpc.adminDocumentDrafts.resetProtocol.useMutation({ onSuccess: () => { toast.success("Protocole rétabli au texte par défaut"); setLoadedFor(null); refresh(); }, onError: fail("Rétablissement impossible") });
  const previewProtocol = trpc.adminDocumentDrafts.previewProtocol.useMutation({ onSuccess: (result) => openPdf(result.pdfBase64), onError: fail("Aperçu du protocole impossible") });
  const sendPackage = trpc.adminCandidateManagement.sendReceiptAndProtocol.useMutation({
    onSuccess: (result) => { toast.success(result.alreadySent ? "Déjà envoyé" : `Reçu et protocole envoyés à ${result.email}`); refresh(); },
    onError: fail("Envoi impossible"),
  });

  const busy = [saveReceipt, resetReceipt, previewReceipt, saveProtocol, resetProtocol, previewProtocol, sendPackage].some((mutation) => mutation.isPending);
  const sent = Boolean(data?.packageSentAt);

  // Un envoi part toujours avec la version ENREGISTRÉE : on enregistre d'abord ce qui est à l'écran, puis on envoie.
  const handleSend = async () => {
    if (!candidateId || !data) return;
    const verb = sent ? "Renvoyer" : "Envoyer";
    if (!window.confirm(`${verb} le reçu et le protocole d'accord à ${data.fullName} (${data.email}) ?\n\nMontant du reçu : ${amount} ${currency}`)) return;
    try {
      await saveReceipt.mutateAsync({ sessionToken, candidateId, receipt: receiptPayload() });
      await saveProtocol.mutateAsync({ sessionToken, candidateId, content: protocol });
      await sendPackage.mutateAsync({ sessionToken, candidateId, resend: sent });
    } catch {
      /* chaque étape affiche déjà son message d'erreur */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100vw-1rem)] max-w-4xl flex-col overflow-hidden sm:w-full sm:max-w-4xl" data-testid="receipt-protocol-editor">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-indigo-700" />Reçu et protocole d'accord{data ? ` — ${data.fullName}` : ""}</DialogTitle>
          <DialogDescription>
            {data ? `Dossier ${data.dossierNumber} · ${data.email}. ` : ""}
            Les valeurs par défaut sont proposées ; modifiez-les à tout moment avant l'envoi. Le montant des frais d'ouverture est propre à chaque dossier.
          </DialogDescription>
        </DialogHeader>

        {query.isLoading && <p className="py-8 text-center text-sm text-slate-600">Chargement…</p>}
        {query.isError && <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900" role="alert">{query.error.message}</p>}

        {data && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="editor-status">
              <span className={`rounded-full px-2 py-0.5 font-semibold ${data.paymentConfirmed ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-950"}`}>
                {data.paymentConfirmed ? "Paiement confirmé" : "Paiement non confirmé — l'envoi sera possible après confirmation"}
              </span>
              {data.receipt.modified && <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-900">Reçu modifié</span>}
              {data.protocol.modified && <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-900">Protocole modifié</span>}
              {sent && <span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-900">Déjà envoyé le {new Date(data.packageSentAt as string).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</span>}
            </div>

            <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
              <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
                <TabsTrigger value="receipt" data-testid="editor-tab-receipt">Reçu</TabsTrigger>
                <TabsTrigger value="protocol" data-testid="editor-tab-protocol">Protocole d'accord</TabsTrigger>
                <TabsTrigger value="ledger" data-testid="editor-tab-ledger">Versements</TabsTrigger>
                <TabsTrigger value="timeline" data-testid="editor-tab-timeline">Historique</TabsTrigger>
              </TabsList>

              <TabsContent value="receipt" className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3" data-testid="receipt-quick-actions">
                  <Button type="button" className="h-11 gap-2" data-testid="receipt-add-other" onClick={() => { setLedgerRun((value) => value + 1); setTab("ledger"); }}><Plus className="h-4 w-4" aria-hidden="true" />Ajouter un autre reçu</Button>
                  <Button type="button" variant="outline" className="h-11 gap-2 bg-white" data-testid="receipt-add-second-protocol" onClick={() => setTab("protocol")}><ShieldCheck className="h-4 w-4" aria-hidden="true" />Ajouter un second protocole d'accord</Button>
                  <p className="basis-full text-xs text-slate-700">Un autre reçu : nouveau versement ou paiement pour un autre objet (traduction, honoraires…), avec son propre numéro de reçu. Un second protocole : proposé après le Protocole N°01 signé.</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2" data-testid="receipt-fields-grid">
                  <div>
                    <Label htmlFor="receipt-amount">Montant des frais d'ouverture</Label>
                    <Input id="receipt-amount" data-testid="receipt-amount" inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^\d\s]/g, ""))} />
                    <p className="mt-1 text-xs text-slate-500">Proposé : {Math.round(data.receipt.defaults.amount).toLocaleString("fr-FR")} {data.receipt.defaults.currency}</p>
                  </div>
                  <div>
                    <Label htmlFor="receipt-currency">Devise</Label>
                    <Input id="receipt-currency" data-testid="receipt-currency" maxLength={3} value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="receipt-date">Date et heure du paiement (heure de Douala)</Label>
                    <Input id="receipt-date" data-testid="receipt-date" type="datetime-local" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="receipt-method">Mode de paiement</Label>
                    <Input id="receipt-method" data-testid="receipt-method" maxLength={120} value={method} onChange={(event) => setMethod(event.target.value)} />
                  </div>
                  {Math.round(Number(amount.replace(/\s/g, "")) || 0) !== Math.round(data.receipt.defaults.amount) && (
                    <div className="sm:col-span-2 rounded-lg border border-amber-300 bg-amber-50 p-3" data-testid="receipt-amount-reason-block">
                      <Label htmlFor="receipt-amount-reason" className="text-amber-950">Motif de la modification du montant (obligatoire)</Label>
                      <Input id="receipt-amount-reason" data-testid="receipt-amount-reason" maxLength={300} value={amountReason} onChange={(event) => setAmountReason(event.target.value)} placeholder="Ex. frais négociés, tarif du visa travail, erreur de saisie corrigée…" />
                      <p className="mt-1 text-xs text-amber-900">Le montant du dossier est {Math.round(data.receipt.defaults.amount).toLocaleString("fr-FR")} {data.receipt.defaults.currency}. Le changement est inscrit au journal des paiements (qui, quand, motif).</p>
                    </div>
                  )}
                  <div className="sm:col-span-2 rounded-lg border border-blue-200 bg-blue-50 p-3" data-testid="receipt-nature-block">
                    <Label htmlFor="receipt-nature" className="text-blue-950">Les frais déposés sont…</Label>
                    <select
                      id="receipt-nature"
                      data-testid="receipt-nature"
                      className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      value={paymentNature}
                      onChange={(event) => setPaymentNature(event.target.value as "" | "total" | "avance")}
                    >
                      <option value="">Non précisé (aucune mention sur le reçu)</option>
                      <option value="total">La somme totale des frais d'ouverture</option>
                      <option value="avance">Une avance (le solde reste à régler)</option>
                    </select>
                    {paymentNature === "avance" && (
                      <div className="mt-2">
                        <Label htmlFor="receipt-balance">Solde restant dû (facultatif)</Label>
                        <Input id="receipt-balance" data-testid="receipt-balance" inputMode="numeric" value={balanceDue} onChange={(event) => setBalanceDue(event.target.value.replace(/[^\d\s]/g, ""))} placeholder="Ex. 50 000" />
                      </div>
                    )}
                    <p className="mt-1 text-xs text-blue-900">Cette mention figure sur le reçu (PDF et e-mail) et dans l'article 2 du protocole d'accord.</p>
                  </div>
                  <fieldset className="sm:col-span-2 rounded-lg border border-slate-300 bg-white p-3" data-testid="receipt-refund-block">
                    <legend className="px-1 text-sm font-bold text-slate-900">Ces frais sont-ils remboursables ?</legend>
                    <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Remboursabilité des frais d'ouverture">
                      {REFUND_POLICIES.map((value) => (
                        <label key={value} className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm font-semibold ${refundPolicy === value ? "border-blue-600 bg-blue-50 ring-2 ring-blue-300" : "border-slate-300 bg-white"}`}>
                          <input type="radio" name="receipt-refund" checked={refundPolicy === value} onChange={() => setRefundPolicy(value)} data-testid={`receipt-refund-${value}`} />{REFUND_POLICY_LABEL[value]}
                        </label>
                      ))}
                    </div>
                    {refundPolicy !== "to_confirm" && <Input className="mt-2 h-11" aria-label="Précision sur la remboursabilité" maxLength={REFUND_NOTE_MAX} value={refundNote} onChange={(event) => setRefundNote(event.target.value)} placeholder="Précision (facultatif), ex. « avant l'envoi du dossier »" />}
                    <p className="mt-2 text-xs text-slate-600">Le choix s'imprime sur le reçu (PDF et e-mail) et apparaît dans « Mes reçus » du client. « À préciser » : le reçu ne dit rien à ce sujet.</p>
                  </fieldset>
                  <div className="sm:col-span-2">
                    <Label htmlFor="receipt-reference">Référence de transaction (facultatif)</Label>
                    <Input id="receipt-reference" data-testid="receipt-reference" maxLength={120} value={reference} onChange={(event) => setReference(event.target.value)} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" disabled={busy} onClick={() => candidateId && previewReceipt.mutate({ sessionToken, candidateId, receipt: receiptPayload() })} data-testid="receipt-preview">
                    {previewReceipt.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}Aperçu PDF
                  </Button>
                  <Button type="button" disabled={busy} onClick={() => candidateId && saveReceipt.mutate({ sessionToken, candidateId, receipt: receiptPayload() })} data-testid="receipt-save">
                    <Save className="mr-2 h-4 w-4" />Enregistrer le reçu
                  </Button>
                  <Button type="button" variant="ghost" disabled={busy || !data.receipt.modified} onClick={() => { if (candidateId && window.confirm("Rétablir les valeurs par défaut du reçu ?")) resetReceipt.mutate({ sessionToken, candidateId }); }} data-testid="receipt-reset">
                    <RotateCcw className="mr-2 h-4 w-4" />Rétablir les valeurs par défaut
                  </Button>
                </div>
              </TabsContent>

              <TabsContent value="protocol" className="flex min-h-0 flex-1 flex-col gap-3">
                <Label htmlFor="protocol-text">Texte du protocole d'accord N°01</Label>
                <Textarea id="protocol-text" data-testid="protocol-text" value={protocol} onChange={(event) => setProtocol(event.target.value)} spellCheck className="min-h-[320px] flex-1 font-mono text-[13px] leading-6" />
                <p className="text-xs text-slate-500">{protocol.length.toLocaleString("fr-FR")} caractères. Les titres en majuscules et les lignes vides sont conservés dans le PDF. Le montant du dossier est repris du reçu.</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" disabled={busy} onClick={() => candidateId && previewProtocol.mutate({ sessionToken, candidateId, content: protocol })} data-testid="protocol-preview">
                    {previewProtocol.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}Aperçu PDF
                  </Button>
                  <Button type="button" disabled={busy} onClick={() => candidateId && saveProtocol.mutate({ sessionToken, candidateId, content: protocol })} data-testid="protocol-save">
                    <Save className="mr-2 h-4 w-4" />Enregistrer le protocole
                  </Button>
                  <Button type="button" variant="ghost" disabled={busy || !data.protocol.modified} onClick={() => { if (candidateId && window.confirm("Rétablir le texte par défaut du protocole ? Vos modifications seront perdues.")) resetProtocol.mutate({ sessionToken, candidateId }); }} data-testid="protocol-reset">
                    <RotateCcw className="mr-2 h-4 w-4" />Rétablir le texte par défaut
                  </Button>
                </div>
                {candidateId && <SecondProtocolPanel sessionToken={sessionToken} candidateId={candidateId} />}
              </TabsContent>

              <TabsContent value="ledger" className="min-h-0 flex-1 overflow-y-auto pr-1">
                {candidateId && <AdminPaymentLedgerPanel key={ledgerRun} sessionToken={sessionToken} candidateId={candidateId} defaultOtherPurpose={ledgerRun > 0} />}
              </TabsContent>

              <TabsContent value="timeline" className="min-h-0 flex-1 overflow-y-auto pr-1">
                {candidateId && (
                  <AdminDocumentVersions
                    sessionToken={sessionToken}
                    candidateId={candidateId}
                    onRestoreProtocol={(content) => setProtocol(content)}
                    onRestoreReceipt={(version) => {
                      setAmount(String(Math.round(version.amount)));
                      setCurrency(version.currency);
                      setPaymentDate(toLocalInput(version.paymentDate));
                      setMethod(version.paymentMethod);
                      setReference(version.paymentReference ?? "");
                      setPaymentNature(version.paymentNature ?? "");
                      setBalanceDue(version.balanceDue ? String(Math.round(version.balanceDue)) : "");
                      setRefundPolicy((version.refundPolicy as RefundPolicy | null | undefined) ?? "to_confirm");
                      setRefundNote(version.refundPolicyNote ?? "");
                    }}
                  />
                )}
                {candidateId && <AdminDossierTimeline sessionToken={sessionToken} candidateId={candidateId} />}
              </TabsContent>
            </Tabs>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <p className="text-xs text-slate-600">
                {data.paymentConfirmed
                  ? "L'envoi enregistre d'abord le reçu et le protocole affichés, puis les envoie ensemble au candidat."
                  : "Le reçu et le protocole partent après la confirmation du paiement : vous pouvez les préparer dès maintenant."}
              </p>
              <Button type="button" className="bg-blue-700 hover:bg-blue-800" disabled={busy || !data.paymentConfirmed} onClick={() => void handleSend()} data-testid="editor-send">
                {sendPackage.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                {sent ? "Renvoyer le reçu et le protocole" : "Envoyer le reçu et le protocole"}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
