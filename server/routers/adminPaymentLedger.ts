import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { loadPaymentReconciliation } from "../services/paymentReconciliation";
import { loadDossierTimeline } from "../services/dossierTimeline";
import { addPayment, loadLedgerState, sendBalanceReminder, sendComplementReceipt, setTargetTotal, voidPayment } from "../services/paymentLedger";
import type { PaymentReference } from "../services/paymentPackage";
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

export const adminPaymentLedgerRouter = router({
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
      paymentConfirmed: dossier.paymentConfirmed,
      summary: { ...summary, activeEntries: undefined },
      entries: ledger.entries,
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
    sendReceipt: z.boolean().default(true),
  })).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    const result = await addPayment(db, reference, { amount: input.amount, currency: input.currency, paymentDate: input.paymentDate, method: input.method, reference: input.reference, note: input.note, sendReceipt: input.sendReceipt }, actor);
    return { entry: result.entry, summary: { ...result.summary, activeEntries: undefined }, emailSent: result.emailSent, emailError: result.emailError };
  }),

  resendReceipt: publicProcedure.input(base.extend({ entryId: z.string().min(1).max(64) })).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    return sendComplementReceipt(db, reference, input.entryId, actor);
  }),

  voidPayment: publicProcedure.input(base.extend({ entryId: z.string().min(1).max(64), reason: z.string().trim().min(1).max(300) })).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    const summary = await voidPayment(db, reference, input.entryId, input.reason, actor);
    return { summary: { ...summary, activeEntries: undefined } };
  }),

  sendBalanceReminder: publicProcedure.input(base).mutation(async ({ input, ctx }) => {
    const { db, reference, actor } = await context(input, ctx.req.headers.cookie);
    return sendBalanceReminder(db, reference, actor);
  }),
});
