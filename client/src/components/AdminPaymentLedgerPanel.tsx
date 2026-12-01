import React from "react";
import { Download, Loader2, Mail, MessageCircle, Plus, Printer, Send, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buildLedgerReceiptWhatsApp, formatMoney, ledgerSentence, type LedgerSummary } from "@shared/paymentLedger";
import { refundSentence } from "@shared/paymentCancellation";
import { whatsappLink } from "@shared/candidateRelance";

type Props = { sessionToken: string; candidateId: string; /** Ouvre le formulaire directement sur « autre objet de paiement » (onglet Paiements du dossier). */ defaultOtherPurpose?: boolean };

const toLocalInput = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const STATUS_LABEL: Record<LedgerSummary["status"], { text: string; tone: string }> = {
  no_target: { text: "Total convenu non fixé", tone: "bg-slate-100 text-slate-800" },
  advance: { text: "Avance — solde à régler", tone: "bg-amber-100 text-amber-950" },
  settled: { text: "Soldé", tone: "bg-emerald-100 text-emerald-900" },
  overpaid: { text: "Trop-perçu à régulariser", tone: "bg-rose-100 text-rose-900" },
};

/**
 * Suivi des versements d'un dossier : ce qui est payé, ce qui reste dû, un reçu complémentaire par versement, un rappel de solde.
 * Un versement annulé reste dans l'historique (motif obligatoire).
 */
export function AdminPaymentLedgerPanel({ sessionToken, candidateId, defaultOtherPurpose = false }: Props) {
  const utils = trpc.useUtils();
  const query = trpc.adminPaymentLedger.get.useQuery({ sessionToken, candidateId }, { refetchOnWindowFocus: false, retry: false });
  const data = query.data;
  const [amount, setAmount] = React.useState("");
  const [method, setMethod] = React.useState("");
  const [date, setDate] = React.useState(() => toLocalInput(new Date()));
  const [reference, setReference] = React.useState("");
  const [note, setNote] = React.useState("");
  const [sendReceipt, setSendReceipt] = React.useState(true);
  const [otherPurpose, setOtherPurpose] = React.useState(defaultOtherPurpose);
  const [purpose, setPurpose] = React.useState("");
  const [target, setTarget] = React.useState("");
  // Annulation d'un versement : motif obligatoire, et l'argent a-t-il été restitué ?
  const [voidTarget, setVoidTarget] = React.useState<string | null>(null);
  const [voidReason, setVoidReason] = React.useState("");
  const [voidRefunded, setVoidRefunded] = React.useState(false);
  const [voidRefundAmount, setVoidRefundAmount] = React.useState("");
  const [voidRefundMethod, setVoidRefundMethod] = React.useState("");

  const refresh = () => void utils.adminPaymentLedger.get.invalidate();
  const fail = (title: string) => (error: { message: string }) => toast.error(title, { description: error.message });
  const addPayment = trpc.adminPaymentLedger.addPayment.useMutation({
    onSuccess: (result) => {
      toast.success(`Versement n°${result.entry.number} enregistré`, { description: result.emailSent ? "Le reçu complémentaire a été envoyé au candidat." : result.emailError ? `Reçu non envoyé : ${result.emailError}` : undefined });
      setAmount(""); setReference(""); setNote(""); setPurpose(""); refresh();
    },
    onError: fail("Versement non enregistré"),
  });
  const setTargetMutation = trpc.adminPaymentLedger.setTarget.useMutation({ onSuccess: () => { toast.success("Total convenu enregistré"); refresh(); }, onError: fail("Total non enregistré") });
  const resend = trpc.adminPaymentLedger.resendReceipt.useMutation({ onSuccess: (result) => { result.sent ? toast.success("Reçu complémentaire envoyé") : toast.error("Reçu non envoyé", { description: result.error ?? undefined }); refresh(); }, onError: fail("Envoi impossible") });
  const voidPayment = trpc.adminPaymentLedger.voidPayment.useMutation({ onSuccess: () => { toast.success("Versement annulé"); setVoidTarget(null); setVoidReason(""); setVoidRefunded(false); setVoidRefundAmount(""); setVoidRefundMethod(""); refresh(); }, onError: fail("Annulation impossible") });
  const downloadReceipt = trpc.adminPaymentLedger.receiptPdf.useMutation({
    onSuccess: (result) => {
      const bytes = Uint8Array.from(atob(result.pdfBase64), (char) => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url; link.download = result.fileName; link.target = "_blank"; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
    onError: fail("Reçu non généré"),
  });
  const openPrint = (html: string) => {
    // Même ouverture que le reçu A5 des frais d'ouverture : fenêtre d'impression du reçu caisse.
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const printWindow = window.open(url, "_blank", "width=900,height=700");
    if (!printWindow) { URL.revokeObjectURL(url); toast.error("Autorisez les pop-ups pour imprimer le reçu."); return; }
    printWindow.focus();
    const trigger = () => { try { printWindow.print(); } catch { /* ignore */ } window.setTimeout(() => URL.revokeObjectURL(url), 60_000); };
    printWindow.addEventListener?.("load", trigger);
    window.setTimeout(trigger, 400);
  };
  const printA5 = trpc.adminPaymentLedger.receiptA5.useMutation({ onSuccess: (result) => openPrint(result.html), onError: fail("Reçu A5 indisponible") });
  const refundSlip = trpc.adminPaymentLedger.refundSlipA5.useMutation({ onSuccess: (result) => { openPrint(result.html); refresh(); }, onError: fail("Reçu de remboursement indisponible") });
  const statementPdf = trpc.adminPaymentLedger.statementPdf.useMutation({
    onSuccess: (result) => {
      const bytes = Uint8Array.from(atob(result.pdfBase64), (char) => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url; link.download = result.fileName; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
    onError: fail("Relevé non généré"),
  });
  const reminder = trpc.adminPaymentLedger.sendBalanceReminder.useMutation({ onSuccess: () => toast.success("Rappel de solde envoyé"), onError: fail("Rappel impossible") });
  const busy = [addPayment, setTargetMutation, resend, voidPayment, reminder, downloadReceipt, printA5, statementPdf, refundSlip].some((mutation) => mutation.isPending);

  if (query.isLoading) return <p className="py-6 text-center text-sm text-slate-600">Chargement…</p>;
  if (query.isError || !data) return <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900" role="alert">{query.error?.message ?? "Suivi indisponible."}</p>;
  const summary = data.summary as LedgerSummary;
  const status = STATUS_LABEL[summary.status];

  return (
    <div className="space-y-4" data-testid="ledger-panel">
      {data.paymentConfirmed && (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm" data-testid="ledger-summary">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${status.tone}`} data-testid="ledger-status">{status.text}</span>
          <span className="text-slate-700">{ledgerSentence(summary)}</span>
        </div>
        <p className="mt-1 text-xs text-slate-600">Premier reçu : {formatMoney(summary.initialAmount, summary.currency)} · compléments : {formatMoney(summary.complementsTotal, summary.currency)}</p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div>
            <Label htmlFor="ledger-target">Total convenu des frais d'ouverture</Label>
            <Input id="ledger-target" data-testid="ledger-target" inputMode="numeric" className="w-44" value={target} onChange={(event) => setTarget(event.target.value.replace(/[^\d\s]/g, ""))} placeholder={summary.targetTotal ? String(Math.round(summary.targetTotal)) : "Ex. 150 000"} />
          </div>
          <Button type="button" size="sm" variant="outline" disabled={busy || !Number(target.replace(/\s/g, ""))} onClick={() => setTargetMutation.mutate({ sessionToken, candidateId, targetTotal: Number(target.replace(/\s/g, "")) })}>Enregistrer le total</Button>
          {summary.status === "advance" && (
            <Button type="button" size="sm" variant="outline" className="gap-1" disabled={busy} data-testid="ledger-reminder" onClick={() => { if (window.confirm(`Envoyer un rappel de solde (${formatMoney(summary.balance, summary.currency)}) au candidat ?`)) reminder.mutate({ sessionToken, candidateId }); }}>
              <Mail className="h-3.5 w-3.5" />Rappel de solde
            </Button>
          )}
        </div>
      </div>
      )}

      {(
        <div className="grid gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3 sm:grid-cols-4" data-testid="ledger-add-form">
          {!data.paymentConfirmed && <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-950 sm:col-span-4" data-testid="ledger-unconfirmed-note">Les frais d'ouverture ne sont pas encore confirmés : vous pouvez néanmoins enregistrer un paiement d'un autre objet (traduction, honoraires, autre prestation) et éditer son reçu.</p>}
          <div><Label htmlFor="ledger-amount">Montant du versement</Label><Input id="ledger-amount" data-testid="ledger-amount" inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^\d\s]/g, ""))} /></div>
          <div><Label htmlFor="ledger-method">Mode de paiement</Label><Input id="ledger-method" data-testid="ledger-method" maxLength={120} value={method} onChange={(event) => setMethod(event.target.value)} placeholder="Mobile Money, espèces…" /></div>
          <div className="sm:col-span-2"><Label htmlFor="ledger-date">Date et heure</Label><Input id="ledger-date" type="datetime-local" value={date} onChange={(event) => setDate(event.target.value)} /></div>
          <div className="sm:col-span-4" data-testid="ledger-purpose-block">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" data-testid="ledger-other-purpose" checked={otherPurpose || !data.paymentConfirmed} disabled={!data.paymentConfirmed} onChange={(event) => { setOtherPurpose(event.target.checked); if (!event.target.checked) setPurpose(""); }} />Ce paiement a un autre objet que les frais d'ouverture (traduction, honoraires, autre prestation) : reçu à part, hors solde</label>
            {(otherPurpose || !data.paymentConfirmed) && <div className="mt-2"><Label htmlFor="ledger-purpose">Objet du paiement</Label><Input id="ledger-purpose" data-testid="ledger-purpose" maxLength={140} value={purpose} onChange={(event) => setPurpose(event.target.value)} placeholder="Ex. Frais de traduction des diplômes" /></div>}
          </div>
          <div className="sm:col-span-2"><Label htmlFor="ledger-reference">Référence de transaction (facultatif)</Label><Input id="ledger-reference" maxLength={120} value={reference} onChange={(event) => setReference(event.target.value)} /></div>
          <div className="sm:col-span-2"><Label htmlFor="ledger-note">Note (facultatif)</Label><Input id="ledger-note" maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} /></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" checked={sendReceipt} onChange={(event) => setSendReceipt(event.target.checked)} />Envoyer le reçu complémentaire au candidat par e-mail</label>
          <Button type="button" className="gap-1 bg-blue-700 hover:bg-blue-800" disabled={busy || !Number(amount.replace(/\s/g, "")) || !method.trim() || ((otherPurpose || !data.paymentConfirmed) && purpose.trim().length < 3)} data-testid="ledger-add"
            onClick={() => addPayment.mutate({ sessionToken, candidateId, amount: Number(amount.replace(/\s/g, "")), currency: summary.currency, paymentDate: new Date(date).toISOString(), method, reference: reference.trim() || null, note: note.trim() || null, purpose: (otherPurpose || !data.paymentConfirmed) && purpose.trim() ? purpose.trim() : null, sendReceipt })}>
            {addPayment.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Enregistrer le versement
          </Button>
        </div>
      )}

      <div data-testid="ledger-entries">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-800">Reçus supplémentaires du dossier</h4>
          <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={busy} data-testid="ledger-statement" title="Tout ce que le client a versé, reçu par reçu (PDF)" onClick={() => statementPdf.mutate({ sessionToken, candidateId })}><Download className="h-3 w-3" />Relevé de paiements (PDF)</Button>
        </div>
        {data.entries.length === 0 ? <p className="text-sm text-slate-600">Aucun reçu supplémentaire pour l'instant : ajoutez un versement ci-dessus, le reçu est généré à la demande (téléchargement, impression ou envoi).</p> : (
          <ul className="space-y-2">
            {data.entries.map((entry) => (
              <li key={entry.id} className={`rounded-lg border p-2 text-sm ${entry.voidedAt ? "border-slate-200 bg-slate-50 text-slate-500 line-through" : "border-slate-200 bg-white"}`} data-testid={`ledger-entry-${entry.number}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span><strong>n°{entry.number}</strong>{entry.receiptNumber ? <span className="ml-1 font-mono text-xs text-slate-600" data-testid={`ledger-receipt-number-${entry.number}`}>{entry.receiptNumber}</span> : null}{entry.purpose ? <span className="ml-1 rounded bg-violet-100 px-1.5 py-0.5 text-xs font-semibold text-violet-900">{entry.purpose}</span> : null} · {formatMoney(entry.amount, entry.currency)} · {entry.method} · {new Date(entry.paymentDate).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</span>
                  {!entry.voidedAt && (
                    <span className="flex gap-1">
                      <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={busy} data-testid={`ledger-a5-${entry.number}`} title="Imprimer le reçu A5 (caisse)" onClick={() => printA5.mutate({ sessionToken, candidateId, entryId: entry.id })}><Printer className="h-3 w-3" />A5</Button>
                      {(() => { const link = whatsappLink(data.whatsapp, buildLedgerReceiptWhatsApp({ fullName: data.fullName, amount: entry.amount, currency: entry.currency, purpose: entry.purpose, number: entry.number, dossierNumber: data.dossierNumber })); return link ? <a href={link} target="_blank" rel="noopener noreferrer" data-testid={`ledger-whatsapp-${entry.number}`} className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-300 px-2 text-xs font-medium text-emerald-900 hover:bg-emerald-50"><MessageCircle className="h-3 w-3" />WhatsApp</a> : <span className="inline-flex h-7 items-center px-2 text-xs text-slate-500" data-testid={`ledger-whatsapp-none-${entry.number}`} title="Aucun numéro WhatsApp pour ce dossier">Pas de WhatsApp</span>; })()}
                      <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={busy} data-testid={`ledger-download-${entry.number}`} onClick={() => downloadReceipt.mutate({ sessionToken, candidateId, entryId: entry.id })}><Download className="h-3 w-3" />Télécharger le PDF</Button>
                      <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={busy} onClick={() => resend.mutate({ sessionToken, candidateId, entryId: entry.id })}><Send className="h-3 w-3" />{entry.receiptSentAt ? "Renvoyer le reçu" : "Envoyer le reçu"}</Button>
                      <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs text-rose-800" disabled={busy} data-testid={`ledger-void-${entry.number}`} onClick={() => { setVoidTarget(entry.id); setVoidReason(""); setVoidRefunded(false); setVoidRefundAmount(String(entry.amount)); setVoidRefundMethod(""); }}><Undo2 className="h-3 w-3" />Annuler</Button>
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600">{entry.receiptSentAt ? `Reçu envoyé le ${new Date(entry.receiptSentAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}` : "Reçu non envoyé"} · saisi par {entry.recordedBy}{entry.reference ? ` · réf. ${entry.reference}` : ""}{entry.note ? ` · ${entry.note}` : ""}{entry.voidedAt ? ` · annulé : ${entry.voidReason}` : ""}</p>
                {voidTarget === entry.id && !entry.voidedAt && (
                  <div className="mt-2 space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3" data-testid={`ledger-void-form-${entry.number}`}>
                    <Label htmlFor={`void-reason-${entry.number}`}>Motif de l'annulation (obligatoire)</Label>
                    <Input id={`void-reason-${entry.number}`} data-testid="ledger-void-reason" maxLength={300} value={voidReason} onChange={(event) => setVoidReason(event.target.value)} />
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" data-testid="ledger-void-refunded" checked={voidRefunded} onChange={(event) => setVoidRefunded(event.target.checked)} />De l'argent a été restitué au client</label>
                    <p className="text-xs text-slate-700">{voidRefunded ? "Le reçu annulé reste compté le jour d'encaissement ; le remboursement apparaît en négatif au journal de caisse du jour où il a lieu." : "Sans remboursement, le versement est considéré comme n'ayant jamais été encaissé : il sort des totaux de caisse mais reste visible, annulé."}</p>
                    {voidRefunded && (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div><Label htmlFor={`void-amount-${entry.number}`}>Montant remboursé</Label><Input id={`void-amount-${entry.number}`} data-testid="ledger-void-amount" inputMode="numeric" value={voidRefundAmount} onChange={(event) => setVoidRefundAmount(event.target.value.replace(/[^\d]/g, ""))} /></div>
                        <div><Label htmlFor={`void-method-${entry.number}`}>Mode de restitution</Label><Input id={`void-method-${entry.number}`} data-testid="ledger-void-method" maxLength={120} value={voidRefundMethod} onChange={(event) => setVoidRefundMethod(event.target.value)} placeholder="Espèces, Mobile Money…" /></div>
                      </div>
                    )}
                    <div className="flex gap-2">
                      <Button type="button" size="sm" className="bg-rose-700 text-white hover:bg-rose-800" data-testid="ledger-void-confirm" disabled={busy || voidReason.trim().length < 5 || (voidRefunded && (!Number(voidRefundAmount) || !voidRefundMethod.trim()))} onClick={() => voidPayment.mutate({ sessionToken, candidateId, entryId: entry.id, reason: voidReason.trim(), refund: voidRefunded ? { amount: Number(voidRefundAmount), method: voidRefundMethod.trim() } : null })}>Confirmer l'annulation</Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => setVoidTarget(null)}>Garder le versement</Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {data.cancellations.length > 0 && (
        <div data-testid="ledger-cancellations">
          <h4 className="mb-1 text-sm font-semibold text-slate-800">Annulations et remboursements</h4>
          <ul className="space-y-2">
            {data.cancellations.map((item) => (
              <li key={item.id} className="rounded-lg border border-slate-200 bg-white p-2 text-sm" data-testid="ledger-cancellation">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span><strong>{item.label}</strong> · {formatMoney(item.amount, item.currency)}{item.receiptNumber ? <span className="ml-1 font-mono text-xs text-slate-600">{item.receiptNumber}</span> : null}</span>
                  {item.refund && <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={busy} data-testid="ledger-refund-slip" onClick={() => refundSlip.mutate({ sessionToken, candidateId, cancellationId: item.id })}><Printer className="h-3 w-3" />Reçu de remboursement (A5)</Button>}
                </div>
                <p className="text-xs text-slate-600">Annulé le {new Date(item.cancelledAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })} par {item.cancelledBy} · motif : {item.reason} · {item.refund ? refundSentence(item.refund, item.currency) : "aucun remboursement (paiement considéré comme jamais encaissé)"}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
