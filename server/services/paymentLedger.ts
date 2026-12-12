/**
 * Suivi des versements d'un dossier (stockage : agency_settings, une ligne « payment_ledger:<source>:<id> », comme les brouillons du reçu).
 * Chaque versement complémentaire a son reçu complémentaire (PDF + e-mail) ; les versements annulés restent dans l'historique.
 */

import crypto from "node:crypto";
import { TRPCError } from "@trpc/server";
import { desc, like } from "drizzle-orm";
import { agencySettings, paymentAuditLogs } from "../../drizzle/schema";
import { clientNotifications } from "../../drizzle/caseTrackingSchema";
import { sendEmail } from "../_core/email";
import type { getDb } from "../db";
import {
  EMPTY_LEDGER,
  REFUND_NOTE_MAX,
  REFUND_POLICIES,
  REFUND_POLICY_LABEL,
  VOID_REASON_MIN_LENGTH,
  addPaymentError,
  formatMoney,
  ledgerSentence,
  refundMention,
  refundPolicyOf,
  summarizeLedger,
  targetTotalError,
  type AddPaymentInput,
  type RefundPolicy,
  type Ledger,
  type LedgerEntry,
  type LedgerSummary,
} from "../../shared/paymentLedger";
import { applyReceiptDraft, readDraftSetting, readReceiptDraft, writeDraftSetting } from "./documentDrafts";
import { loadDossier, type Loaded, type PaymentReference } from "./paymentPackage";
import { tryIssueVerificationCode } from "./documentVerification";
import { buildPaymentReceiptEmailHtml, buildPaymentReceiptPdf } from "../utils/paymentReceipt";
import { generateReceiptA5HTML } from "../receiptA5Service";
import { entryReceiptKey } from "../../shared/receiptNumber";
import { assignReceiptNumber, findReceiptNumber } from "./receiptNumbers";
import { cancellationError, type RefundInput } from "../../shared/paymentCancellation";
import { recordCancellation } from "./paymentCancellations";
import { balanceDueSentence, balanceReminderStepLabel, balanceReminderSubject, doualaToday, dueDateError, formatDueDate, type BalanceReminderRecord, type BalanceReminderStep } from "../../shared/balanceDue";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const ledgerKey = (reference: PaymentReference) => `payment_ledger:${reference.source}:${reference.id}`;

export async function readLedger(db: Db, reference: PaymentReference): Promise<Ledger> {
  try {
    const raw = await readDraftSetting(db, ledgerKey(reference));
    const parsed = raw ? (JSON.parse(raw) as Ledger) : null;
    return parsed && Array.isArray(parsed.entries)
      ? { targetTotal: parsed.targetTotal ?? null, entries: parsed.entries, updatedAt: parsed.updatedAt, dueDate: parsed.dueDate ?? null, autoReminders: parsed.autoReminders !== false, remindersSent: Array.isArray(parsed.remindersSent) ? parsed.remindersSent : [] }
      : { ...EMPTY_LEDGER, entries: [] };
  } catch {
    return { ...EMPTY_LEDGER, entries: [] };
  }
}

async function saveLedger(db: Db, reference: PaymentReference, ledger: Ledger): Promise<void> {
  await writeDraftSetting(db, ledgerKey(reference), JSON.stringify({ ...ledger, updatedAt: new Date().toISOString() }));
}

/** Dossier tel qu'envoyé au candidat (brouillon du reçu appliqué) + situation du règlement. */
export async function loadLedgerState(db: Db, reference: PaymentReference): Promise<{ dossier: Loaded; ledger: Ledger; summary: LedgerSummary }> {
  const dossier = await loadDossier(db, reference);
  const draft = await readReceiptDraft(db, reference);
  applyReceiptDraft(dossier, draft);
  const ledger = await readLedger(db, reference);
  const draftTarget = dossier.paymentNature === "avance" && dossier.balanceDue ? dossier.amount + dossier.balanceDue : null;
  return { dossier, ledger, summary: summarizeLedger({ ledger, initialAmount: dossier.amount, currency: dossier.currency, draftTarget }) };
}

function requireConfirmed(dossier: Loaded) {
  if (!dossier.paymentConfirmed) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le premier paiement n'est pas encore confirmé : confirmez-le avant d'enregistrer un versement complémentaire." });
}

export async function setTargetTotal(db: Db, reference: PaymentReference, target: number | null, actor: string): Promise<LedgerSummary> {
  const { dossier, ledger, summary } = await loadLedgerState(db, reference);
  const error = targetTotalError(target, summary);
  if (error) throw new TRPCError({ code: "BAD_REQUEST", message: error });
  const next: Ledger = { ...ledger, targetTotal: target == null ? null : Math.round(target) };
  await saveLedger(db, reference, next);
  await db.insert(paymentAuditLogs).values({
    adminName: actor, adminEmail: actor, action: "ledger_target_set", paymentId: reference.id, candidateEmail: dossier.email,
    amount: target == null ? "0" : `${Math.round(target)} ${dossier.currency}`,
    details: `Dossier ${dossier.dossierNumber} : total convenu ${target == null ? "retiré" : formatMoney(target, dossier.currency)}.`,
  });
  return (await loadLedgerState(db, reference)).summary;
}

export async function addPayment(db: Db, reference: PaymentReference, input: AddPaymentInput & { sendReceipt: boolean }, actor: string): Promise<{ entry: LedgerEntry; summary: LedgerSummary; emailSent: boolean; emailError: string | null }> {
  const { dossier, ledger, summary } = await loadLedgerState(db, reference);
  // Un paiement d'un autre objet (traduction, honoraires…) est indépendant des frais d'ouverture : il n'attend pas leur confirmation.
  if (!input.purpose?.trim()) requireConfirmed(dossier);
  const error = addPaymentError(input, summary);
  if (error) throw new TRPCError({ code: "BAD_REQUEST", message: error });
  const number = ledger.entries.reduce((max, entry) => Math.max(max, entry.number), 0) + 1;
  const now = new Date().toISOString();
  const entry: LedgerEntry = {
    id: crypto.randomUUID(), number, amount: Math.round(input.amount), currency: input.currency,
    paymentDate: new Date(input.paymentDate).toISOString(), method: input.method.trim().slice(0, 120),
    reference: input.reference?.trim() ? input.reference.trim().slice(0, 120) : null,
    note: input.note?.trim() ? input.note.trim().slice(0, 300) : null,
    purpose: input.purpose?.trim() ? input.purpose.trim().slice(0, 140) : null,
    refundPolicy: input.refundPolicy && (REFUND_POLICIES as readonly string[]).includes(input.refundPolicy) ? input.refundPolicy : "to_confirm",
    refundPolicyNote: input.refundPolicyNote?.trim() ? input.refundPolicyNote.trim().slice(0, REFUND_NOTE_MAX) : null,
    refundPolicyBy: input.refundPolicy && input.refundPolicy !== "to_confirm" ? actor : null,
    refundPolicyAt: input.refundPolicy && input.refundPolicy !== "to_confirm" ? now : null,
    recordedBy: actor, recordedAt: now, receiptSentAt: null,
  };
  // Numéro de reçu séquentiel attribué dès l'enregistrement : le reçu (PDF, A5, e-mail, relevé, journal de caisse) le porte toujours.
  entry.receiptNumber = await assignReceiptNumber(db, entryReceiptKey(reference, entry.id), new Date(entry.paymentDate));
  const next: Ledger = { ...ledger, entries: [...ledger.entries, entry] };
  await saveLedger(db, reference, next);
  const after = summarizeLedger({ ledger: next, initialAmount: dossier.amount, currency: dossier.currency, draftTarget: dossier.paymentNature === "avance" && dossier.balanceDue ? dossier.amount + dossier.balanceDue : null });
  await db.insert(paymentAuditLogs).values({
    adminName: actor, adminEmail: actor, action: "ledger_payment_added", paymentId: reference.id, candidateEmail: dossier.email,
    amount: `${entry.amount} ${entry.currency}`,
    details: `Dossier ${dossier.dossierNumber} : ${entry.purpose ? `paiement n°${number} (${entry.purpose})` : `versement complémentaire n°${number}`} de ${formatMoney(entry.amount, entry.currency)} (${entry.method}). ${entry.purpose ? "Hors solde des frais d'ouverture." : ledgerSentence(after)}`,
  });

  let emailSent = false;
  let emailError: string | null = null;
  if (input.sendReceipt) {
    const result = await sendComplementReceipt(db, reference, entry.id, actor);
    emailSent = result.sent;
    emailError = result.error;
  }
  const final = await loadLedgerState(db, reference);
  return { entry: final.ledger.entries.find((item) => item.id === entry.id) ?? entry, summary: final.summary, emailSent, emailError };
}

/**
 * Reçu d'un versement enregistré : PDF d'une page avec QR code, généré à la demande (téléchargement, impression ou envoi).
 * Le code de vérification est réutilisé : le même reçu porte toujours le même code, quel que soit le nombre de générations.
 */
async function buildEntryReceipt(db: Db, reference: PaymentReference, entryId: string, actor: string, options: { pdf?: boolean; /** Téléchargement par le client : le reçu porte le nom de l'agent qui a enregistré le versement, pas celui de l'espace client. */ asRecorded?: boolean } = {}) {
  const { dossier, ledger, summary } = await loadLedgerState(db, reference);
  const entry = ledger.entries.find((item) => item.id === entryId);
  if (!entry || entry.voidedAt) throw new TRPCError({ code: "NOT_FOUND", message: "Versement introuvable ou annulé." });
  const purpose = entry.purpose?.trim() || null;
  const receiptNumber = entry.receiptNumber ?? await assignReceiptNumber(db, entryReceiptKey(reference, entry.id));
  // Situation à la date de ce versement : premier reçu + compléments des frais d'ouverture jusqu'à celui-ci (jamais les autres objets).
  const upTo: Ledger = { ...ledger, entries: ledger.entries.filter((item) => item.number <= entry.number) };
  const atThatTime = summarizeLedger({ ledger: upTo, initialAmount: dossier.amount, currency: dossier.currency, draftTarget: dossier.paymentNature === "avance" && dossier.balanceDue ? dossier.amount + dossier.balanceDue : null });
  const verification = await tryIssueVerificationCode(db, { kind: "receipt_complement", dossierNumber: dossier.dossierNumber, holderName: dossier.fullName, amount: entry.amount, currency: entry.currency, fingerprint: `${entry.id}` });
  const input = {
    verification,
    receiptNumber,
    dossierNumber: dossier.dossierNumber, fullName: dossier.fullName, email: dossier.email, amount: entry.amount, currency: entry.currency,
    paymentDate: new Date(entry.paymentDate), paymentMethod: entry.method, paymentReference: entry.reference, validatedBy: options.asRecorded ? entry.recordedBy : actor,
    destination: dossier.destination, visaType: dossier.visaType,
    complement: { number: entry.number, situation: `${purpose ? `Montant reçu : ${formatMoney(entry.amount, entry.currency)}.` : ledgerSentence(atThatTime)}${refundMention(entry) ? ` ${refundMention(entry)}` : ""}`, purpose },
  };
  const label = purpose ? "Recu-paiement" : "Recu-complementaire";
  return { dossier, ledger, summary, entry, purpose, receiptNumber, input, fileName: `${label}-${entry.number}-${dossier.dossierNumber}.pdf`, pdf: options.pdf === false ? Buffer.alloc(0) : await buildPaymentReceiptPdf(input) };
}

/** Reçu A5 (format caisse) d'un versement enregistré, pour impression au comptoir : même gabarit et même QR de vérification que le reçu d'ouverture. */
export async function generateEntryReceiptA5Html(db: Db, reference: PaymentReference, entryId: string, actor: string): Promise<{ html: string; receiptNumber: string }> {
  const { dossier, entry, purpose, input, receiptNumber } = await buildEntryReceipt(db, reference, entryId, actor, { pdf: false });
  const paidAt = new Date(entry.paymentDate);
  const html = generateReceiptA5HTML({
    verification: input.verification,
    receiptNumber,
    date: paidAt,
    time: paidAt.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Douala" }),
    candidateName: dossier.fullName,
    amount: String(entry.amount),
    currency: entry.currency,
    paymentMethod: entry.method,
    paymentReference: entry.reference,
    agentName: actor || "Conseiller 3M",
    agencyLocation: "Yaoundé — Biyem-Assi",
    description: `${purpose ? `${purpose} — dossier ${dossier.dossierNumber}` : `Versement complémentaire n°${entry.number} — dossier ${dossier.dossierNumber}`}${refundMention(entry) ? ` — ${refundMention(entry)}` : ""}`,
  });
  await db.insert(paymentAuditLogs).values({
    adminName: actor, adminEmail: actor, action: "ledger_receipt_a5_printed", paymentId: reference.id, candidateEmail: dossier.email,
    amount: `${entry.amount} ${entry.currency}`, details: `Reçu A5 du versement n°${entry.number} (${dossier.dossierNumber}) généré pour impression.`,
  }).catch(() => undefined);
  return { html, receiptNumber };
}

/** Précise (ou corrige) si un versement est remboursable. Tracé : qui, quand, et au journal des paiements. N'altère aucun montant. */
export async function setRefundPolicy(db: Db, reference: PaymentReference, entryId: string, policy: RefundPolicy, note: string | null, actor: string): Promise<LedgerEntry> {
  if (!(REFUND_POLICIES as readonly string[]).includes(policy)) throw new TRPCError({ code: "BAD_REQUEST", message: "Choix de remboursabilité inconnu." });
  const { dossier, ledger } = await loadLedgerState(db, reference);
  const entry = ledger.entries.find((item) => item.id === entryId);
  if (!entry || entry.voidedAt) throw new TRPCError({ code: "NOT_FOUND", message: "Versement introuvable ou annulé." });
  const updated: LedgerEntry = {
    ...entry, refundPolicy: policy, refundPolicyNote: note?.trim() ? note.trim().slice(0, REFUND_NOTE_MAX) : null,
    refundPolicyBy: policy === "to_confirm" ? null : actor, refundPolicyAt: policy === "to_confirm" ? null : new Date().toISOString(),
  };
  await saveLedger(db, reference, { ...ledger, entries: ledger.entries.map((item) => (item.id === entryId ? updated : item)) });
  await db.insert(paymentAuditLogs).values({
    adminName: actor, adminEmail: actor, action: "ledger_refund_policy_set", paymentId: reference.id, candidateEmail: dossier.email,
    amount: `${entry.amount} ${entry.currency}`,
    details: `Dossier ${dossier.dossierNumber} : versement n°${entry.number} — ${REFUND_POLICY_LABEL[policy]}${updated.refundPolicyNote ? ` (${updated.refundPolicyNote})` : ""} (avant : ${REFUND_POLICY_LABEL[refundPolicyOf(entry)]}).`,
  }).catch(() => undefined);
  return updated;
}

/** Génère le PDF d'un reçu pour téléchargement ou impression, sans rien envoyer. */
export async function generateEntryReceiptPdf(db: Db, reference: PaymentReference, entryId: string, actor: string, options: { asRecorded?: boolean } = {}): Promise<{ fileName: string; pdf: Buffer }> {
  const built = await buildEntryReceipt(db, reference, entryId, actor, options);
  return { fileName: built.fileName, pdf: built.pdf };
}

/** Reçu (PDF + e-mail) d'un versement déjà enregistré. Renvoyable : la date d'envoi est mise à jour. */
export async function sendComplementReceipt(db: Db, reference: PaymentReference, entryId: string, actor: string): Promise<{ sent: boolean; error: string | null }> {
  const built = await buildEntryReceipt(db, reference, entryId, actor);
  const { dossier, ledger, summary, entry, purpose, input } = built;
  if (!dossier.email) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Aucune adresse e-mail client n'est disponible pour ce dossier." });
  const title = purpose ? `Reçu de paiement n°${entry.number}` : `Reçu complémentaire n°${entry.number}`;
  try {
    await sendEmail({
      to: dossier.email,
      subject: `${title} — Dossier ${dossier.dossierNumber}`,
      html: buildPaymentReceiptEmailHtml(input),
      attachments: [{ filename: built.fileName, content: built.pdf, contentType: "application/pdf" }],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Envoi impossible.";
    console.error("[PaymentLedger] reçu non envoyé", { reference, entryId, error });
    return { sent: false, error: message };
  }
  const next: Ledger = { ...ledger, entries: ledger.entries.map((item) => (item.id === entryId ? { ...item, receiptSentAt: new Date().toISOString() } : item)) };
  await saveLedger(db, reference, next);
  if (dossier.candidateId) {
    await db.insert(clientNotifications).values({
      candidateId: dossier.candidateId, type: "payment_validated", title,
      body: purpose
        ? `Votre paiement de ${formatMoney(entry.amount, entry.currency)} pour « ${purpose} » est enregistré. Le reçu vous a été envoyé par e-mail.`
        : `Votre versement de ${formatMoney(entry.amount, entry.currency)} est enregistré. ${ledgerSentence(summary)} Le reçu complémentaire vous a été envoyé par e-mail.`,
      actionUrl: "/mon-espace?section=dossier",
    }).catch(() => undefined);
  }
  return { sent: true, error: null };
}

export async function voidPayment(db: Db, reference: PaymentReference, entryId: string, reason: string, actor: string, refund?: RefundInput | null): Promise<LedgerSummary> {
  if (reason.trim().length < VOID_REASON_MIN_LENGTH) throw new TRPCError({ code: "BAD_REQUEST", message: `Indiquez le motif de l'annulation (${VOID_REASON_MIN_LENGTH} caractères au minimum).` });
  const { dossier, ledger } = await loadLedgerState(db, reference);
  const entry = ledger.entries.find((item) => item.id === entryId);
  if (!entry || entry.voidedAt) throw new TRPCError({ code: "NOT_FOUND", message: "Versement introuvable ou déjà annulé." });
  const refundProblem = cancellationError(reason, refund, entry.amount, VOID_REASON_MIN_LENGTH);
  if (refundProblem) throw new TRPCError({ code: "BAD_REQUEST", message: refundProblem });
  const nowIso = new Date().toISOString();
  // Trace de l'annulation (et du remboursement éventuel) : alimente le journal de caisse et le relevé.
  await recordCancellation(db, reference, {
    kind: "entry", entryId: entry.id, receiptNumber: entry.receiptNumber ?? (await findReceiptNumber(db, entryReceiptKey(reference, entry.id))),
    fullName: dossier.fullName, dossier: dossier.dossierNumber, label: entry.purpose?.trim() || "Versement complémentaire (frais d'ouverture)",
    amount: entry.amount, currency: entry.currency, method: entry.method, paidAt: new Date(entry.paymentDate).toISOString(),
    reason: reason.trim().slice(0, 300), cancelledBy: actor,
    refund: refund ? { amount: Math.round(refund.amount), method: refund.method.trim().slice(0, 120), reference: refund.reference?.trim() ? refund.reference.trim().slice(0, 120) : null, at: nowIso } : null,
  });
  const next: Ledger = { ...ledger, entries: ledger.entries.map((item) => (item.id === entryId ? { ...item, voidedAt: new Date().toISOString(), voidedBy: actor, voidReason: reason.trim().slice(0, 300) } : item)) };
  await saveLedger(db, reference, next);
  await db.insert(paymentAuditLogs).values({
    adminName: actor, adminEmail: actor, action: "ledger_payment_voided", paymentId: reference.id, candidateEmail: dossier.email,
    amount: `${entry.amount} ${entry.currency}`,
    details: `Dossier ${dossier.dossierNumber} : versement n°${entry.number} annulé. Motif : ${reason.trim()}${refund ? ` Remboursé : ${Math.round(refund.amount)} ${entry.currency} (${refund.method.trim()}).` : " Aucun remboursement."}`,
  });
  return (await loadLedgerState(db, reference)).summary;
}

/** Échéance du solde et relances automatiques : fixées par un agent, jamais déduites. Changer la date relance un nouveau cycle d'étapes. */
export async function setBalanceDueDate(db: Db, reference: PaymentReference, input: { dueDate: string | null; autoReminders: boolean }, actor: string, now: Date = new Date()): Promise<{ dueDate: string | null; autoReminders: boolean }> {
  const { dossier, ledger } = await loadLedgerState(db, reference);
  const error = dueDateError(input.dueDate, doualaToday(now));
  if (error && input.dueDate !== (ledger.dueDate ?? null)) throw new TRPCError({ code: "BAD_REQUEST", message: error });
  await saveLedger(db, reference, { ...ledger, dueDate: input.dueDate, autoReminders: input.autoReminders });
  await db.insert(paymentAuditLogs).values({
    adminName: actor, adminEmail: actor, action: "ledger_due_date_set", paymentId: reference.id, candidateEmail: dossier.email, amount: "0",
    details: `Dossier ${dossier.dossierNumber} : échéance du solde ${input.dueDate ? formatDueDate(input.dueDate) : "retirée"} ; relances automatiques ${input.autoReminders ? "actives" : "coupées"}.`,
  });
  return { dueDate: input.dueDate, autoReminders: input.autoReminders };
}

const escHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Contenu du rappel de solde (manuel ou automatique). Pur : testable sans envoi. */
export function buildBalanceReminderEmail(input: { fullName: string; dossierNumber: string; summary: LedgerSummary; dueDate: string | null; step: BalanceReminderStep | "manual"; today: string }): { subject: string; html: string; sentence: string } {
  const sentence = ledgerSentence(input.summary);
  const due = balanceDueSentence({ dueDate: input.dueDate, balance: input.summary.balance, today: input.today });
  const late = input.step === "j+7" || input.step === "j+14";
  const html = `<div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;padding:22px;color:#172554"><p>Bonjour <strong>${escHtml(input.fullName)}</strong>,</p><p>Point sur le règlement des frais d'ouverture de votre dossier <strong>${escHtml(input.dossierNumber)}</strong> :</p><p style="padding:12px;background:#fffbeb;border-left:4px solid #d97706">${escHtml(sentence)}${due ? `<br>${escHtml(due)}` : ""}</p>${late ? "<p>Si vous avez déjà réglé ce solde, merci de nous transmettre la preuve de paiement : nous mettrons votre dossier à jour. En cas de difficulté, parlons-en : votre conseiller peut convenir d'un nouvel échéancier avec vous.</p>" : ""}<p>Le solde se règle selon les modalités convenues avec votre conseiller. Répondez à ce message ou écrivez-nous sur WhatsApp au +237 6 98 10 48 32 pour convenir du règlement. Un reçu complémentaire vous est remis à chaque versement, et vos reçus restent disponibles dans votre espace client (« Mes reçus »).</p><p style="font-size:12px;color:#64748b">3M TRAVEL AGENCY — Yaoundé, Cameroun</p></div>`;
  return { subject: balanceReminderSubject(input.step, input.dossierNumber), html, sentence: due ? `${sentence} ${due}` : sentence };
}

/** Rappel de solde au candidat (e-mail + message dans son espace). Refusé si rien n'est dû. Automatique : `step` = étape J-3/J/J+7/J+14. */
/** `email: false` (relance automatique, e-mails coupés par le candidat ou les réglages) : l'étape est notée sans e-mail, le WhatsApp part à côté. */
export async function sendBalanceReminder(db: Db, reference: PaymentReference, actor: string, options: { step?: BalanceReminderStep; now?: Date; email?: boolean } = {}): Promise<{ sent: boolean; balance: number }> {
  const now = options.now ?? new Date();
  const { dossier, ledger, summary } = await loadLedgerState(db, reference);
  if (summary.status !== "advance" || summary.balance <= 0) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Aucun solde n'est dû sur ce dossier." });
  if (!dossier.email) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Aucune adresse e-mail client n'est disponible pour ce dossier." });
  const step = options.step ?? "manual";
  const message = buildBalanceReminderEmail({ fullName: dossier.fullName, dossierNumber: dossier.dossierNumber, summary, dueDate: ledger.dueDate ?? null, step, today: doualaToday(now) });
  if (options.email !== false) {
    try {
      await sendEmail({ to: dossier.email, subject: message.subject, html: message.html });
    } catch (error) {
      // Message clair pour le conseiller (au lieu d'une « erreur interne ») ; rien n'est noté, il peut réessayer ou relancer par WhatsApp.
      throw new TRPCError({ code: "BAD_GATEWAY", message: `Le rappel n'a pas pu partir par e-mail (${error instanceof Error ? error.message : "échec d'envoi"}). Rien n'a été enregistré : réessayez plus tard ou relancez le client par WhatsApp.`, cause: error });
    }
  }
  // L'étape est notée dès l'envoi : une erreur plus loin ne provoque jamais un second e-mail identique.
  const record: BalanceReminderRecord = { step, at: now.toISOString(), dueDate: ledger.dueDate ?? null, by: actor };
  await saveLedger(db, reference, { ...ledger, remindersSent: [...(ledger.remindersSent ?? []), record].slice(-40) });
  if (dossier.candidateId) {
    await db.insert(clientNotifications).values({
      candidateId: dossier.candidateId, type: "payment_reminder", title: "Solde de vos frais d'ouverture", body: message.sentence, actionUrl: "/mon-espace?section=dossier",
    }).catch(() => undefined);
  }
  await db.insert(paymentAuditLogs).values({
    adminName: actor, adminEmail: actor, action: step === "manual" ? "ledger_balance_reminder" : "ledger_balance_reminder_auto", paymentId: reference.id, candidateEmail: dossier.email,
    amount: `${summary.balance} ${summary.currency}`, details: `Dossier ${dossier.dossierNumber} : ${step === "manual" ? "rappel de solde envoyé" : `relance automatique (${balanceReminderStepLabel(step)})${options.email === false ? ", par WhatsApp seulement" : ""}`}. ${message.sentence}`,
  });
  return { sent: options.email !== false, balance: summary.balance };
}

/** Soldes de plusieurs dossiers d'un coup (liste « Contrats & reçus ») : lit toutes les lignes de suivi et de brouillon en deux requêtes. */
export async function loadBalancesFor(db: Db, rows: Array<{ source: "online" | "agency"; id: number; amount: number; currency: string }>): Promise<Map<string, { totalPaid: number; targetTotal: number | null; balance: number; status: LedgerSummary["status"] }>> {
  const result = new Map<string, { totalPaid: number; targetTotal: number | null; balance: number; status: LedgerSummary["status"] }>();
  if (rows.length === 0) return result;
  const settings = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, "receipt_draft:%")).orderBy(desc(agencySettings.id)).limit(5000);
  const ledgers = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, "payment_ledger:%")).limit(5000);
  const drafts = new Map(settings.map((row) => [row.key, row.value] as const));
  const books = new Map(ledgers.map((row) => [row.key, row.value] as const));
  for (const row of rows) {
    const id = `${row.source}:${row.id}`;
    const draft = safeParse<{ amount?: number; currency?: string; paymentNature?: string; balanceDue?: number }>(drafts.get(`receipt_draft:${id}`));
    const ledger = safeParse<Ledger>(books.get(`payment_ledger:${id}`));
    const initial = draft?.amount && draft.amount > 0 ? draft.amount : row.amount;
    const currency = draft?.currency || row.currency;
    const draftTarget = draft?.paymentNature === "avance" && draft.balanceDue ? initial + draft.balanceDue : null;
    const summary = summarizeLedger({ ledger: ledger && Array.isArray(ledger.entries) ? { targetTotal: ledger.targetTotal ?? null, entries: ledger.entries } : { ...EMPTY_LEDGER, entries: [] }, initialAmount: initial, currency, draftTarget });
    if (summary.targetTotal != null) result.set(id, { totalPaid: summary.totalPaid, targetTotal: summary.targetTotal, balance: summary.balance, status: summary.status });
  }
  return result;
}

function safeParse<T>(value: string | null | undefined): T | null {
  try {
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
}
