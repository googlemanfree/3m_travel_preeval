import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { readTariffs, saveTariffs } from "../services/openingFeeTariffs";
import { TARIFF_KINDS, validateTariffs } from "../../shared/openingFeeTariff";
import { loadPaymentReconciliation } from "../services/paymentReconciliation";
import { loadDossierTimeline } from "../services/dossierTimeline";
import { addPayment, generateEntryReceiptA5Html, generateEntryReceiptPdf, loadLedgerState, sendBalanceReminder, sendComplementReceipt, setBalanceDueDate, setRefundPolicy, setTargetTotal, voidPayment } from "../services/paymentLedger";
import type { PaymentReference } from "../services/paymentPackage";
import { generateRefundSlipA5Html, readCancellations } from "../services/paymentCancellations";
import { parseAdminCandidateReference, requireAdminTreatmentSession } from "./adminCandidateManagement";

/** Suivi des versements : solde des avances, versements complémentaires avec reçu complémentaire, rappel de solde. */
const base = z.object({ sessionToken: z.string().min(1), candidateId: z.string().regex(/^(online|agency)_\d+$/) });

async function context(input: z.infer<typeof base>, cookie: string | undefined) {
  const admin = await requireAdminTreatmentSession(cookie, input.sessionToken);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  const reference = parseAdminCandidateReference(input.candidateId) as PaymentReference | null;
  if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Identifiant candidat invalide." });
  return { db, reference, actor: admin.email || "Administrateur" };
}

const tariffEntry = z.object({
  country: z.string().trim().max(80).nullable(),
  kind: z.enum(TARIFF_KINDS as [string, ...string[]]).nullable(),
  amount: z.number().int().min(1000).max(5_000_000),
});

export const adminPaymentLedgerRouter = router({
  /** Grille des frais d'ouverture par pays et par procédure (définie par l'agence). */
  tariffs: publicProcedure.input(z.object({ sessionToken: z.string().min(1) })).query(async ({ input, ctx }) => {
    await requireAdminTreatmentSession(ctx.req.headers.cookie, input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    return { entries: await readTariffs(db, { fresh: true }) };
  }),

  saveTariffs: publicProcedure.input(z.object({ sessionToken: z.string().min(1), entries: z.array(tariffEntry).max(200) })).mutation(async ({ input, ctx }) => {
    const admin = await requireAdminTreatmentSession(ctx.req.headers.cookie, input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    const entries = input.entries.map((entry) => ({ country: entry.country?.trim() ? entry.country.trim() : null, kind: entry.kind as never, amount: entry.amount }));
    const error = validateTariffs(entries);
    if (error) throw new TRPCError({ code: "BAD_REQUEST", message: error });
    await saveTariffs(db, entries);
    console.log(`[tarifs] grille des frais d'ouverture mise à jour par ${admin.email || "administrateur"} (${entries.length} ligne(s))`);
    return { saved: entries.length };
  }),

  /** Rapprochement des paiements : écarts entre payé, validé, reçu, envoyé, numéroté, transactions. Lecture seule. */
  reconciliation: publicProcedure.input(z.object({ sessionToken: z.string().min(1) })).query(async ({ input, ctx }) => {
    await requireAdminTreatmentSession(ctx.req.headers.cookie, input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    return loadPaymentReconciliation(db);
  }),

  get: publicProcedure.input(base).query(async ({ input, ctx }) => {
    const { db, reference } = await context(input, ctx.req.headers.cookie);
    const { dossier, ledger, summary } = await loadLedgerState(db, reference);
    return {
      dossierNumber: dossier.dossierNumber,
      fullName: dossier.fullName,
      /** Pour proposer l'envoi du message de confirmation par WhatsApp (jamais affiché tel quel). */
      whatsapp: dossier.whatsapp || null,
      paymentConfirmed: dossier.paymentConfirmed,
      summary: { ...summary, activeEntries: undefined },
      entries: ledger.entries,
      /** Échéance du solde et relances automatiques (J-3, J, J+7, J+14), avec l'historique des rappels envoyés. */
      dueDate: ledger.dueDate ?? null,
      autoReminders: ledger.autoReminders !== false,
      remindersSent: (ledger.remindersSent ?? []).slice(-10),
      /** Annulations et remboursements du dossier (reçus annulés, motifs, reçus de remboursement). */
      cancellations: (await readCancellations(db, reference)),
    };
  }),

  /** Chronologie du dossier (paiement, reçu, protocole, relances, versements, signature) + prochaine étape + accusé de réception. */
  timeline: publicProcedure.input(base).query(async ({ input, ctx }) => {
    const { db, reference } = await context(input, ctx.req.headers.cookie);
    return loadDossierTimeline(db, reference);
  }),

  setTarget: publicProcedure.input(base.extend({ targetTotal: z.number().positive().max(1_000_000_000).nullable() })).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    const summary = await setTargetTotal(db, reference, input.targetTotal, actor);
    return { summary: { ...summary, activeEntries: undefined } };
  }),

  addPayment: publicProcedure.input(base.extend({
    amount: z.number().positive().max(1_000_000_000),
    currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
    paymentDate: z.string().min(8).max(40),
    method: z.string().trim().min(1).max(120),
    reference: z.string().trim().max(120).nullable().optional(),
    note: z.string().trim().max(300).nullable().optional(),
    /** Autre objet que les frais d'ouverture : reçu à part, hors solde. */
    purpose: z.string().trim().max(140).nullable().optional(),
    /** Remboursable, non remboursable, ou à préciser (défaut). */
    refundPolicy: z.enum(["refundable", "non_refundable", "to_confirm"]).default("to_confirm"),
    refundPolicyNote: z.string().trim().max(200).nullable().optional(),
    sendReceipt: z.boolean().default(true),
  })).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    const result = await addPayment(db, reference, { amount: input.amount, currency: input.currency, paymentDate: input.paymentDate, method: input.method, reference: input.reference, note: input.note, purpose: input.purpose, refundPolicy: input.refundPolicy, refundPolicyNote: input.refundPolicyNote, sendReceipt: input.sendReceipt }, actor);
    return { entry: result.entry, summary: { ...result.summary, activeEntries: undefined }, emailSent: result.emailSent, emailError: result.emailError };
  }),

  /** Précise (ou corrige) si un versement est remboursable : tracé, aucun montant modifié. */
  setRefundPolicy: publicProcedure.input(base.extend({ entryId: z.string().min(1).max(64), refundPolicy: z.enum(["refundable", "non_refundable", "to_confirm"]), refundPolicyNote: z.string().trim().max(200).nullable().optional() })).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    return { entry: await setRefundPolicy(db, reference, input.entryId, input.refundPolicy, input.refundPolicyNote ?? null, actor) };
  }),

  resendReceipt: publicProcedure.input(base.extend({ entryId: z.string().min(1).max(64) })).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    return sendComplementReceipt(db, reference, input.entryId, actor);
  }),

  /** Génère le PDF d'un reçu à la demande (téléchargement ou impression), sans l'envoyer. */
  receiptPdf: publicProcedure.input(base.extend({ entryId: z.string().min(1).max(64) })).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    const { fileName, pdf } = await generateEntryReceiptPdf(db, reference, input.entryId, actor);
    return { fileName, pdfBase64: pdf.toString("base64") };
  }),

  /** Reçu de remboursement A5 (format caisse) d'un paiement annulé et remboursé. */
  refundSlipA5: publicProcedure.input(base.extend({ cancellationId: z.string().min(1).max(64) })).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    return generateRefundSlipA5Html(db, reference, input.cancellationId, actor);
  }),

  /** Relevé de paiements du dossier (tout ce qui a été versé, reçu par reçu) en PDF. */
  statementPdf: publicProcedure.input(base).mutation(async ({ input, ctx }) => {
    const { db, reference } = await context(input, ctx.req.headers.cookie);
    const { generatePaymentStatementPdf } = await import("../services/paymentStatement");
    const { fileName, pdf } = await generatePaymentStatementPdf(db, reference);
    return { fileName, pdfBase64: pdf.toString("base64") };
  }),

  /** Reçu A5 (format caisse) d'un versement, pour impression : même présentation que le reçu d'ouverture. */
  receiptA5: publicProcedure.input(base.extend({ entryId: z.string().min(1).max(64) })).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    return generateEntryReceiptA5Html(db, reference, input.entryId, actor);
  }),

  voidPayment: publicProcedure.input(base.extend({ entryId: z.string().min(1).max(64), reason: z.string().trim().min(1).max(300), /** Argent restitué au client (absent : aucun remboursement). */ refund: z.object({ amount: z.number().positive().max(1_000_000_000), method: z.string().trim().min(1).max(120), reference: z.string().trim().max(120).nullable().optional() }).nullable().optional() })).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    const summary = await voidPayment(db, reference, input.entryId, input.reason, actor, input.refund ?? null);
    return { summary: { ...summary, activeEntries: undefined } };
  }),

  setDueDate: publicProcedure.input(base.extend({ dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(), autoReminders: z.boolean() })).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    return setBalanceDueDate(db, reference, { dueDate: input.dueDate, autoReminders: input.autoReminders }, actor);
  }),

  sendBalanceReminder: publicProcedure.input(base).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    return sendBalanceReminder(db, reference, actor);
  }),
});
