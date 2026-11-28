import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { deliverEvaluation, loadDeliverableState, loadEvaluationsBoard, readReminderDays, saveReminderDays, setDeliverableStatus } from "../services/agencyDeliverables";
import { parseCircuitRef } from "../services/procedureCircuit";
import { requireValidAdminSession } from "./adminAuth";

/** Évaluations réalisées par l'agence (équivalence du diplôme, évaluation WES…) : suivi, téléversement du résultat et envoi dans l'espace candidat. */
const session = z.string().min(1).max(512);
const dossier = z.string().regex(/^(online|agency)_\d+$/, "Dossier en ligne ou agence attendu.");
const key = z.string().min(1).max(60);

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  return db;
}
const refOf = (value: string) => {
  const ref = parseCircuitRef(value);
  if (!ref) throw new TRPCError({ code: "BAD_REQUEST", message: "Dossier invalide." });
  return ref;
};

export const adminAgencyDeliverablesRouter = router({
  /** Toutes les évaluations de l'agence à remettre : ancienneté, retard (selon le seuil réglé), pièces manquantes du candidat. */
  board: publicProcedure.input(z.object({ sessionToken: session })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    return loadEvaluationsBoard(await requireDb());
  }),

  reminderDays: publicProcedure.input(z.object({ sessionToken: session })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    return { days: await readReminderDays(await requireDb()) };
  }),

  /** Seuil de rappel en jours (vide = aucun rappel automatique). */
  setReminderDays: publicProcedure.input(z.object({ sessionToken: session, days: z.number().int().min(1).max(365).nullable() })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    await saveReminderDays(await requireDb(), input.days, { id: admin.id ?? 0, email: admin.email });
    return { days: input.days };
  }),

  list: publicProcedure.input(z.object({ sessionToken: session, dossier })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    return loadDeliverableState(await requireDb(), refOf(input.dossier));
  }),

  setStatus: publicProcedure
    .input(z.object({ sessionToken: session, dossier, key, action: z.enum(["start", "reset", "not_applicable"]), reason: z.string().trim().max(300).optional() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      return setDeliverableStatus(await requireDb(), refOf(input.dossier), input.key, input.action, { id: admin.id ?? 0, email: admin.email }, { reason: input.reason });
    }),

  deliver: publicProcedure
    .input(z.object({
      sessionToken: session, dossier, key,
      fileName: z.string().min(1).max(255),
      mimeType: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp"]),
      dataUrl: z.string().max(15_000_000),
      reference: z.string().trim().max(120).optional(),
      note: z.string().trim().max(500).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      return deliverEvaluation(await requireDb(), refOf(input.dossier), input.key, { fileName: input.fileName, mimeType: input.mimeType, dataUrl: input.dataUrl, reference: input.reference, note: input.note }, { id: admin.id ?? 0, email: admin.email });
    }),
});
