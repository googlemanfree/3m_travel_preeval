import TwoFactorInlineNotice from "@/components/TwoFactorInlineNotice";
import React from "react";
import { Download, Loader2, Mail, MessageCircle, Plus, Printer, Send, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { REFUND_NOTE_MAX, REFUND_POLICIES, REFUND_POLICY_LABEL, buildLedgerReceiptWhatsApp, formatMoney, ledgerSentence, refundPolicyOf, type LedgerSummary, type RefundPolicy } from "@shared/paymentLedger";
import { refundSentence } from "@shared/paymentCancellation";
import { whatsappLink } from "@shared/candidateRelance";
import { BALANCE_REMINDER_STEPS, balanceDueSentence, balanceReminderStepLabel, doualaToday } from "@shared/balanceDue";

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
  const [dueDate, setDueDate] = React.useState<string | null>(null);
  // Annulation d'un versement : motif obligatoire, et l'argent a-t-il été restitué ?
  const [voidTarget, setVoidTarget] = React.useState<string | null>(null);
  const [voidReason, setVoidReason] = React.useState("");
  const [voidRefunded, setVoidRefunded] = React.useState(false);
  const [voidRefundAmount, setVoidRefundAmount] = React.useState("");
  const [voidRefundMethod, setVoidRefundMethod] = React.useState("");

  // Remboursabilité d'un versement : à la saisie, puis modifiable (tracé côté serveur).
  const [refundPolicy, setRefundPolicy] = React.useState<RefundPolicy>("to_confirm");
  const [refundNote, setRefundNote] = React.useState("");
  const [editRefund, setEditRefund] = React.useState<string | null>(null);
  const [editPolicy, setEditPolicy] = React.useState<RefundPolicy>("to_confirm");
  const [editNote, setEditNote] = React.useState("");

  const refresh = () => void utils.adminPaymentLedger.get.invalidate();
  const fail = (title: string) => (error: { message: string }) => toast.error(title, { description: error.message });
  const addPayment = trpc.adminPaymentLedger.addPayment.useMutation({
    onSuccess: (result) => {
      toast.success(`Versement n°${result.entry.number} enregistré`, { description: result.emailSent ? "Le reçu complémentaire a été envoyé au candidat." : result.emailError ? `Reçu non envoyé : ${result.emailError}` : undefined });
      setAmount(""); setReference(""); setNote(""); setPurpose(""); setRefundPolicy("to_confirm"); setRefundNote(""); refresh();
    },
    onError: fail("Versement non enregistré"),
  });
  const setRefund = trpc.adminPaymentLedger.setRefundPolicy.useMutation({ onSuccess: () => { toast.success("Remboursabilité enregistrée"); setEditRefund(null); refresh(); }, onError: fail("Remboursabilité non enregistrée") });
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
  const reminder = trpc.adminPaymentLedger.sendBalanceReminder.useMutation({ onSuccess: () => { toast.success("Rappel de solde envoyé"); refresh(); }, onError: fail("Rappel impossible") });
  const setDue = trpc.adminPaymentLedger.setDueDate.useMutation({ onSuccess: (result) => { toast.success(result.dueDate ? "Échéance enregistrée" : "Échéance retirée"); setDueDate(null); refresh(); }, onError: fail("Échéance non enregistrée") });
  const busy = [addPayment, setRefund, setTargetMutation, setDue, resend, voidPayment, reminder, downloadReceipt, printA5, statementPdf, refundSlip].some((mutation) => mutation.isPending);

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
        {summary.status === "advance" && (
          <div className="mt-3 rounded-md border border-amber-200 bg-white p-3" data-testid="ledger-due-date">
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <Label htmlFor="ledger-due">Échéance du solde</Label>
                <Input id="ledger-due" type="date" className="w-44" min={doualaToday()} value={dueDate ?? data.dueDate ?? ""} onChange={(event) => setDueDate(event.target.value)} />
              </div>
              <Button type="button" size="sm" variant="outline" disabled={busy || !(dueDate ?? data.dueDate)} onClick={() => setDue.mutate({ sessionToken, candidateId, dueDate: dueDate ?? data.dueDate, autoReminders: data.autoReminders })}>Enregistrer l'échéance</Button>
              {data.dueDate && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setDue.mutate({ sessionToken, candidateId, dueDate: null, autoReminders: data.autoReminders })}>Retirer</Button>}
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input type="checkbox" data-testid="ledger-auto-reminders" checked={data.autoReminders} disabled={busy || !data.dueDate} onChange={(event) => setDue.mutate({ sessionToken, candidateId, dueDate: data.dueDate, autoReminders: event.target.checked })} />
                Relances automatiques ({BALANCE_REMINDER_STEPS.map((item) => item.step.toUpperCase()).join(", ")})
              </label>
            </div>
            <p className="mt-1 text-xs text-slate-600">{data.dueDate ? balanceDueSentence({ dueDate: data.dueDate, balance: summary.balance, today: doualaToday() }) : "Sans échéance, aucune relance automatique n'est envoyée."} Les relances partent par e-mail et dans l'espace client ; à J+14 l'équipe est prévenue et les relances s'arrêtent.</p>
            {data.remindersSent.length > 0 && (
              <ul className="mt-2 space-y-0.5 text-xs text-slate-600" data-testid="ledger-reminders-sent">
                {data.remindersSent.slice().reverse().map((item) => (
                  <li key={`${item.step}-${item.at}`}>{new Date(item.at).toLocaleString("fr-FR", { timeZone: "Africa/Douala" })} — {balanceReminderStepLabel(item.step)} ({item.by})</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      )}

      {(
        <div className="grid gap-4 rounded-2xl border border-blue-200 bg-blue-50 p-5 sm:grid-cols-4" data-testid="ledger-add-form">
          {!data.paymentConfirmed && <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-950 sm:col-span-4" data-testid="ledger-unconfirmed-note">Les frais d'ouverture ne sont pas encore confirmés : vous pouvez néanmoins enregistrer un paiement d'un autre objet (traduction, honoraires, autre prestation) et éditer son reçu.</p>}
          <div><Label htmlFor="ledger-amount">Montant du versement</Label><Input className="h-11 text-base" id="ledger-amount" data-testid="ledger-amount" inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^\d\s]/g, ""))} /></div>
          <div><Label htmlFor="ledger-method">Mode de paiement</Label><Input className="h-11 text-base" id="ledger-method" data-testid="ledger-method" maxLength={120} value={method} onChange={(event) => setMethod(event.target.value)} placeholder="Mobile Money, espèces…" /></div>
          <div className="sm:col-span-2"><Label htmlFor="ledger-date">Date et heure</Label><Input className="h-11 text-base" id="ledger-date" type="datetime-local" value={date} onChange={(event) => setDate(event.target.value)} /></div>
          <div className="sm:col-span-4" data-testid="ledger-purpose-block">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" data-testid="ledger-other-purpose" checked={otherPurpose || !data.paymentConfirmed} disabled={!data.paymentConfirmed} onChange={(event) => { setOtherPurpose(event.target.checked); if (!event.target.checked) setPurpose(""); }} />Ce paiement a un autre objet que les frais d'ouverture (traduction, honoraires, autre prestation) : reçu à part, hors solde</label>
            {(otherPurpose || !data.paymentConfirmed) && <div className="mt-2"><Label htmlFor="ledger-purpose">Objet du paiement</Label><Input className="h-11 text-base" id="ledger-purpose" data-testid="ledger-purpose" maxLength={140} value={purpose} onChange={(event) => setPurpose(event.target.value)} placeholder="Ex. Frais de traduction des diplômes" /></div>}
          </div>
          <div className="sm:col-span-2"><Label htmlFor="ledger-reference">Référence de transaction (facultatif)</Label><Input className="h-11 text-base" id="ledger-reference" maxLength={120} value={reference} onChange={(event) => setReference(event.target.value)} /></div>
          <div className="sm:col-span-2"><Label htmlFor="ledger-note">Note (facultatif)</Label><Input className="h-11 text-base" id="ledger-note" maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} /></div>
          <fieldset className="sm:col-span-4 rounded-xl border border-blue-200 bg-white p-3" data-testid="ledger-refund-fieldset">
            <legend className="px-1 text-sm font-bold text-slate-900">Ce versement est-il remboursable ?</legend>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Remboursabilité du versement">
              {REFUND_POLICIES.map((value) => (
                <label key={value} className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm font-semibold ${refundPolicy === value ? "border-blue-600 bg-blue-50 ring-2 ring-blue-300" : "border-slate-300 bg-white"}`}>
                  <input type="radio" name="ledger-new-refund" checked={refundPolicy === value} onChange={() => setRefundPolicy(value)} data-testid={`ledger-new-refund-${value}`} />{REFUND_POLICY_LABEL[value]}
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-600">Le choix s'imprime sur le reçu et apparaît dans « Mes reçus » du client. Tant qu'il n'est pas précisé, le reçu ne dit rien à ce sujet. Vous pourrez le modifier ensuite.</p>
            <Input className="mt-2 h-11" aria-label="Précision sur la remboursabilité" maxLength={REFUND_NOTE_MAX} value={refundNote} onChange={(event) => setRefundNote(event.target.value)} placeholder="Précision (facultatif), ex. « avant l'envoi du dossier »" />
          </fieldset>
          <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" checked={sendReceipt} onChange={(event) => setSendReceipt(event.target.checked)} />Envoyer le reçu complémentaire au candidat par e-mail</label>
          <Button type="button" className="gap-1 bg-blue-700 hover:bg-blue-800" disabled={busy || !Number(amount.replace(/\s/g, "")) || !method.trim() || ((otherPurpose || !data.paymentConfirmed) && purpose.trim().length < 3)} data-testid="ledger-add"
            onClick={() => addPayment.mutate({ sessionToken, candidateId, amount: Number(amount.replace(/\s/g, "")), currency: summary.currency, paymentDate: new Date(date).toISOString(), method, reference: reference.trim() || null, note: note.trim() || null, purpose: (otherPurpose || !data.paymentConfirmed) && purpose.trim() ? purpose.trim() : null, refundPolicy, refundPolicyNote: refundNote.trim() || null, sendReceipt })}>
            {addPayment.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Enregistrer le versement
          </Button>
        </div>
      )}

      <div data-testid="ledger-entries">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-lg font-bold text-slate-950">Reçus supplémentaires du dossier</h4>
          <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={busy} data-testid="ledger-statement" title="Tout ce que le client a versé, reçu par reçu (PDF)" onClick={() => statementPdf.mutate({ sessionToken, candidateId })}><Download className="h-3 w-3" />Relevé de paiements (PDF)</Button>
        </div>
        {data.entries.length === 0 ? <p className="text-sm text-slate-600">Aucun reçu supplémentaire pour l'instant : ajoutez un versement ci-dessus, le reçu est généré à la demande (téléchargement, impression ou envoi).</p> : (
          <ul className="space-y-4">
            {data.entries.map((entry) => (
              <li key={entry.id} className={`rounded-2xl border p-4 text-base shadow-sm ${entry.voidedAt ? "border-slate-200 bg-slate-50 text-slate-500" : "border-slate-200 bg-white"}`} data-testid={`ledger-entry-${entry.number}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-slate-900 px-2 py-0.5 text-sm font-bold text-white">n°{entry.number}</span>
                      {entry.receiptNumber ? <span className="rounded-md border border-slate-300 bg-slate-50 px-2 py-0.5 font-mono text-sm font-semibold text-slate-800" data-testid={`ledger-receipt-number-${entry.number}`}>{entry.receiptNumber}</span> : <span className="text-sm text-amber-800">reçu à numéroter</span>}
                      {entry.purpose ? <span className="rounded-md bg-violet-100 px-2 py-0.5 text-sm font-semibold text-violet-900">{entry.purpose}</span> : <span className="rounded-md bg-sky-100 px-2 py-0.5 text-sm font-semibold text-sky-900">Frais d'ouverture (complément)</span>}
                      {entry.voidedAt && <span className="rounded-md bg-rose-100 px-2 py-0.5 text-sm font-bold text-rose-900">ANNULÉ</span>}
                    </div>
                    {!entry.voidedAt && (() => {
                      const policy = refundPolicyOf(entry);
                      const tone = policy === "refundable" ? "border-emerald-300 bg-emerald-50 text-emerald-950" : policy === "non_refundable" ? "border-rose-300 bg-rose-50 text-rose-950" : "border-amber-300 bg-amber-50 text-amber-950";
                      return (
                        <div className="flex flex-wrap items-center gap-2" data-testid={`ledger-refund-${entry.number}`} data-policy={policy}>
                          <span className={`rounded-lg border px-3 py-1 text-sm font-bold ${tone}`}>{policy === "refundable" ? "✔ " : policy === "non_refundable" ? "✖ " : "? "}{REFUND_POLICY_LABEL[policy]}</span>
                          {entry.refundPolicyNote ? <span className="text-sm text-slate-700">{entry.refundPolicyNote}</span> : null}
                          <button type="button" className="text-sm font-semibold text-blue-800 underline-offset-2 hover:underline" data-testid={`ledger-refund-edit-${entry.number}`} onClick={() => { setEditRefund(editRefund === entry.id ? null : entry.id); setEditPolicy(policy); setEditNote(entry.refundPolicyNote ?? ""); }}>{editRefund === entry.id ? "Fermer" : "Préciser / modifier"}</button>
                        </div>
                      );
                    })()}
                  </div>
                  <p className={`text-2xl font-black tabular-nums ${entry.voidedAt ? "text-slate-500 line-through" : "text-slate-950"}`} data-testid={`ledger-amount-${entry.number}`}>{formatMoney(entry.amount, entry.currency)}</p>
                </div>
                <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Mode de paiement</dt><dd className="font-medium text-slate-900">{entry.method}</dd></div>
                  <div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Date du paiement</dt><dd className="font-medium text-slate-900">{new Date(entry.paymentDate).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}</dd></div>
                  <div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Saisi par</dt><dd className="break-all font-medium text-slate-900">{entry.recordedBy}</dd></div>
                  <div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Référence</dt><dd className="break-all font-medium text-slate-900">{entry.reference ?? "—"}</dd></div>
                </dl>
                <p className="mt-2 text-sm text-slate-600" data-testid={`ledger-sent-${entry.number}`}>{entry.receiptSentAt ? `✔ Reçu envoyé le ${new Date(entry.receiptSentAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}` : "Reçu non envoyé au client"}{entry.note ? ` · ${entry.note}` : ""}{entry.voidedAt ? ` · annulé : ${entry.voidReason}` : ""}</p>
                {editRefund === entry.id && !entry.voidedAt && (
                  <div className="mt-3 space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4" data-testid={`ledger-refund-form-${entry.number}`}>
                    <p className="text-sm font-semibold text-slate-900">Ce versement est-il remboursable ? Le choix apparaît sur le reçu et dans « Mes reçus » du client.</p>
                    <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Remboursabilité">
                      {REFUND_POLICIES.map((value) => (
                        <label key={value} className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm font-semibold ${editPolicy === value ? "border-blue-600 bg-white ring-2 ring-blue-300" : "border-slate-300 bg-white"}`}>
                          <input type="radio" name={`refund-${entry.number}`} checked={editPolicy === value} onChange={() => setEditPolicy(value)} data-testid={`ledger-refund-option-${value}`} />{REFUND_POLICY_LABEL[value]}
                        </label>
                      ))}
                    </div>
                    <div><Label htmlFor={`refund-note-${entry.number}`}>Précision (facultatif, ex. « avant l'envoi du dossier »)</Label><Input id={`refund-note-${entry.number}`} className="h-11" maxLength={REFUND_NOTE_MAX} value={editNote} onChange={(event) => setEditNote(event.target.value)} /></div>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" className="h-11" disabled={busy} data-testid="ledger-refund-save" onClick={() => setRefund.mutate({ sessionToken, candidateId, entryId: entry.id, refundPolicy: editPolicy, refundPolicyNote: editNote.trim() || null })}>Enregistrer</Button>
                      <Button type="button" variant="outline" className="h-11" onClick={() => setEditRefund(null)}>Fermer</Button>
                    </div>
                  </div>
                )}
                {!entry.voidedAt && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    <Button type="button" variant="outline" className="h-10 gap-2 px-3 text-sm" disabled={busy} data-testid={`ledger-a5-${entry.number}`} title="Imprimer le reçu A5 (caisse)" onClick={() => printA5.mutate({ sessionToken, candidateId, entryId: entry.id })}><Printer className="h-4 w-4" />Imprimer A5</Button>
                    {(() => { const link = whatsappLink(data.whatsapp, buildLedgerReceiptWhatsApp({ fullName: data.fullName, amount: entry.amount, currency: entry.currency, purpose: entry.purpose, number: entry.number, dossierNumber: data.dossierNumber })); return link ? <a href={link} target="_blank" rel="noopener noreferrer" data-testid={`ledger-whatsapp-${entry.number}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-emerald-300 px-3 text-sm font-medium text-emerald-900 hover:bg-emerald-50"><MessageCircle className="h-4 w-4" />WhatsApp</a> : <span className="inline-flex h-10 items-center px-3 text-sm text-slate-500" data-testid={`ledger-whatsapp-none-${entry.number}`} title="Aucun numéro WhatsApp pour ce dossier">Pas de WhatsApp</span>; })()}
                    <Button type="button" variant="outline" className="h-10 gap-2 px-3 text-sm" disabled={busy} data-testid={`ledger-download-${entry.number}`} onClick={() => downloadReceipt.mutate({ sessionToken, candidateId, entryId: entry.id })}><Download className="h-4 w-4" />Télécharger le PDF</Button>
                    <Button type="button" variant="outline" className="h-10 gap-2 px-3 text-sm" disabled={busy} onClick={() => resend.mutate({ sessionToken, candidateId, entryId: entry.id })}><Send className="h-4 w-4" />{entry.receiptSentAt ? "Renvoyer le reçu" : "Envoyer le reçu"}</Button>
                    <Button type="button" variant="ghost" className="ml-auto h-10 gap-2 px-3 text-sm text-rose-800" disabled={busy} data-testid={`ledger-void-${entry.number}`} onClick={() => { setVoidTarget(entry.id); setVoidReason(""); setVoidRefunded(false); setVoidRefundAmount(String(entry.amount)); setVoidRefundMethod(""); }}><Undo2 className="h-4 w-4" />Annuler ce versement</Button>
                  </div>
                )}
                {voidTarget === entry.id && !entry.voidedAt && (
                  <div className="mt-2 space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3" data-testid={`ledger-void-form-${entry.number}`}>
                    <TwoFactorInlineNotice action="annuler ou rembourser un versement" />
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
