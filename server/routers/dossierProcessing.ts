/** Envoi du dossier en traitement par le candidat, et file de contrôle de l'équipe. Règles : shared/dossierProcessing.ts. */
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { candidates, clientNotifications } from "../../drizzle/schema";
import { PROCESSING_LABELS, PROCESSING_LIMITS, PROCESSING_STATUSES, processingTransitionProblem } from "../../shared/dossierProcessing";
import { logger } from "../_core/logger";
import { publicProcedure, router } from "../_core/trpc";
import { sendClientNotificationEmail } from "../emailService";
import { emailAllowed } from "../services/candidateSecurity";
import { insertProcessingRequest, latestProcessingRequest, listProcessingRequests, loadProcessingRequest, updateProcessingIfStatus } from "../services/dossierProcessingStore";
import { requireValidAdminSession } from "./adminAuth";
import { notifyAdmins } from "./adminNotifications";
import { candidateProcedure } from "./candidate";
import { adminActor, guarded, requireDb } from "./partnership";

const session = z.string().min(32).max(512);
const changed = () => new TRPCError({ code: "CONFLICT", message: "Ce dossier vient d'être modifié : actualisez la page." });
const tellTeam = (candidate: { id: number; fullName: string }, title: string, message: string) =>
  notifyAdmins({ type: "new_document", title: `${title} ${candidate.fullName}`.slice(0, 255), message: message.slice(0, 1000), relatedId: `processing-${candidate.id}`, targetAdminType: "accompagnement" });

export const dossierProcessingRouter = router({
  mine: candidateProcedure.query(({ ctx }) => guarded("processing_mine", async () => {
    const row = await latestProcessingRequest(await requireDb(), ctx.candidate.id);
    return row ? { id: row.id, dossierLabel: row.dossierLabel, status: row.status, statusLabel: PROCESSING_LABELS[row.status], teamNote: row.teamNote, message: row.message, missing: row.missing, createdAt: row.createdAt, updatedAt: row.updatedAt } : null;
  })),

  submit: candidateProcedure
    .input(z.object({ dossierLabel: z.string().trim().min(2).max(255), receivedCount: z.number().int().min(0).max(200), totalCount: z.number().int().min(0).max(200), missing: z.array(z.string().trim().max(200)).max(PROCESSING_LIMITS.missingLabels), message: z.string().trim().max(PROCESSING_LIMITS.message).optional() }))
    .mutation(({ ctx, input }) => guarded("processing_submit", async () => {
      const db = await requireDb();
      const created = await insertProcessingRequest(db, { candidateId: ctx.candidate.id, dossierLabel: input.dossierLabel, receivedCount: input.receivedCount, totalCount: input.totalCount, missing: input.missing, message: input.message || null });
      if (!created) throw new TRPCError({ code: "CONFLICT", message: "Votre dossier est déjà en traitement : suivez son avancement ici." });
      await tellTeam(ctx.candidate, "Dossier envoyé en traitement par", `${input.dossierLabel} : ${input.receivedCount}/${input.totalCount} pièces reçues${input.missing.length > 0 ? `, manquent : ${input.missing.join(", ")}` : ""}. À prendre en charge dans « Pilotage », file des dossiers à contrôler.`);
      return { ok: true };
    })),

  reply: candidateProcedure.input(z.object({ id: z.number().int().positive(), message: z.string().trim().min(3).max(PROCESSING_LIMITS.message) })).mutation(({ ctx, input }) => guarded("processing_reply", async () => {
    const db = await requireDb();
    const row = await loadProcessingRequest(db, input.id);
    if (!row || row.candidateId !== ctx.candidate.id) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable." });
    if (row.status !== "needs_info" || !(await updateProcessingIfStatus(db, row, "needs_info", { status: "in_review", message: input.message }))) throw changed();
    await tellTeam(ctx.candidate, "Complément envoyé par", `${row.dossierLabel} : ${input.message}`);
    return { ok: true };
  })),

  adminList: publicProcedure.input(z.object({ sessionToken: session })).query(({ input }) => guarded("processing_list", async () => {
    await requireValidAdminSession(input.sessionToken);
    return (await listProcessingRequests(await requireDb())).map((row) => ({ ...row, statusLabel: PROCESSING_LABELS[row.status] }));
  })),

  adminSetStatus: publicProcedure
    .input(z.object({ sessionToken: session, id: z.number().int().positive(), from: z.enum(PROCESSING_STATUSES), to: z.enum(PROCESSING_STATUSES), note: z.string().trim().max(PROCESSING_LIMITS.note).default("") }))
    .mutation(({ input }) => guarded("processing_status", async () => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await requireDb();
      const row = await loadProcessingRequest(db, input.id);
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable." });
      if (row.status !== input.from) throw changed();
      const problem = processingTransitionProblem(row.status, input.to, input.note);
      if (problem) throw new TRPCError({ code: "PRECONDITION_FAILED", message: problem });
      // Rouvrir un contrôle terminé est impossible si le candidat a déjà renvoyé un dossier depuis.
      if (row.status === "completed" && (await latestProcessingRequest(db, row.candidateId))?.id !== row.id) throw new TRPCError({ code: "CONFLICT", message: "Ce candidat a envoyé un nouveau dossier depuis : traitez le plus récent." });
      if (!(await updateProcessingIfStatus(db, row, row.status, { status: input.to, teamNote: input.note || null, assignedTo: row.assignedTo ?? adminActor(admin) }))) throw changed();

      const title = input.to === "in_review" ? "Votre dossier est pris en charge" : input.to === "needs_info" ? "Votre dossier attend un complément de votre part" : "Le contrôle de votre dossier est terminé";
      const body = `${row.dossierLabel}. ${input.note || "Un conseiller contrôle vos pièces. Vous serez prévenu si un complément est nécessaire."}`;
      let emailSent = false;
      try {
        await db.insert(clientNotifications).values({ candidateId: row.candidateId, type: "dossier_processing", title, body, actionUrl: "/mon-espace?section=overview", isRead: false });
        const [candidate] = await db.select({ email: candidates.email, fullName: candidates.fullName }).from(candidates).where(eq(candidates.id, row.candidateId)).limit(1);
        if (candidate && (await emailAllowed(db, row.candidateId))) emailSent = await sendClientNotificationEmail({ to: candidate.email, fullName: candidate.fullName, title, body, actionUrl: "/mon-espace?section=overview", sourceLabel: "3M TRAVEL AGENCY" });
      } catch (error) {
        logger.error("dossier_processing.notify_failed", { id: row.id }, error);
      }
      return { emailSent };
    })),
});
