import { TRPCError } from "@trpc/server";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { caseActivityLogs, caseDocuments, clientNotifications, documentRequirements } from "../../drizzle/caseTrackingSchema";
import { agencyDossiers, applications, candidates } from "../../drizzle/schema";
import { bankValidityLabel, isBankStatementLabel, validateBankValidityInput } from "../../shared/bankStatementValidity";
import { deleteBankValidity, listBankValidityForCase, saveBankValidity } from "../services/bankStatementValidityStore";
import { getDb } from "../db";
import { storagePut } from "../storage";
import { publicProcedure, router } from "../_core/trpc";
import { ensureOperationalCase, parseAdminCandidateReference } from "./admin";
import { requireValidAdminSession } from "./adminAuth";
import {
  DEPOSIT_MAX_BASE64_LENGTH,
  assertDecisionComment,
  checkDepositUpload,
  depositStorageKey,
  milestoneActivityDescription,
  requirementNotification,
  resolveReceivedAt,
  statusAfterDeposit,
  type ClientNotificationDraft,
} from "../services/caseDesk";

/**
 * Traitement des pièces d'un dossier par l'équipe (vue « Pièces du dossier ») : dépôt d'un document remis en agence,
 * décision sur une pièce, ajout d'une pièce. Chaque action est tracée et prévient le candidat dans son espace.
 * Accès : session administrateur valide, comme les autres procédures d'administration.
 */

const adminInput = z.object({ sessionToken: z.string().min(1).max(512), candidateId: z.string().min(1) });

async function loadContext(input: { sessionToken: string; candidateId: string }) {
  const admin = await requireValidAdminSession(input.sessionToken);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  const reference = parseAdminCandidateReference(input.candidateId);
  if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
  const operationalCase = await ensureOperationalCase(db, reference);
  return { admin, db, operationalCase };
}

async function loadRequirement(db: any, caseId: number, requirementId: number) {
  const [requirement] = await db
    .select()
    .from(documentRequirements)
    .where(and(eq(documentRequirements.id, requirementId), eq(documentRequirements.caseId, caseId)))
    .limit(1);
  if (!requirement) throw new TRPCError({ code: "NOT_FOUND", message: "Pièce introuvable dans ce dossier." });
  return requirement;
}

/** Journal du dossier : une pièce validée qui correspond à une étape officielle (examen médical, attestations…) y laisse une trace dédiée. */
async function logProcedureMilestone(db: any, operationalCase: { id: number }, admin: { id?: number | null }, requirementId: number | null, documentType: string) {
  const description = milestoneActivityDescription(documentType);
  if (!description) return;
  try {
    await db.insert(caseActivityLogs).values({
      caseId: operationalCase.id,
      actorRole: "admin",
      actorId: admin.id ?? null,
      actionType: "procedure_milestone_validated",
      entityType: "document_requirement",
      entityId: String(requirementId ?? ""),
      description,
    });
  } catch (error) {
    console.warn("[adminCaseDesk] jalon de procédure non journalisé :", error instanceof Error ? error.message : error);
  }
}

/** Notification de l'espace candidat : au mieux, sans jamais faire échouer l'action de l'équipe. */
async function notifyCandidate(db: any, operationalCase: { id: number; candidateId: number | null }, draft: ClientNotificationDraft) {
  if (!operationalCase.candidateId) return;
  try {
    await db.insert(clientNotifications).values({
      candidateId: operationalCase.candidateId,
      caseId: operationalCase.id,
      type: draft.type,
      title: draft.title.slice(0, 255),
      body: draft.body,
      actionUrl: "/mon-espace?section=documents",
      isRead: false,
    });
  } catch (error) {
    console.warn("[adminCaseDesk] notification candidat non enregistrée", error instanceof Error ? error.message : error);
  }
}

/** Date « valable jusqu'au » d'un relevé bancaire, saisie à la validation (facultative : à défaut, la pièce reste « date à saisir »). */
const isoDay = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Date au format AAAA-MM-JJ");
const bankValidityInput = z.object({ validUntil: isoDay, periodStart: isoDay.nullish(), periodEnd: isoDay.nullish() });

/** Nom du candidat pour le récapitulatif de l'équipe (compte, sinon dossier en ligne ou agence). */
async function caseCandidateName(db: any, operationalCase: { candidateId: number | null; legacyApplicationId?: number | null; legacyAgencyDossierId?: number | null }): Promise<string | null> {
  try {
    if (operationalCase.candidateId) {
      const [row] = await db.select({ fullName: candidates.fullName }).from(candidates).where(eq(candidates.id, operationalCase.candidateId)).limit(1);
      if (row?.fullName) return row.fullName;
    }
    if (operationalCase.legacyApplicationId) {
      const [row] = await db.select({ fullName: applications.fullName }).from(applications).where(eq(applications.id, operationalCase.legacyApplicationId)).limit(1);
      if (row?.fullName) return row.fullName;
    }
    if (operationalCase.legacyAgencyDossierId) {
      const [row] = await db.select({ fullName: agencyDossiers.fullName }).from(agencyDossiers).where(eq(agencyDossiers.id, operationalCase.legacyAgencyDossierId)).limit(1);
      if (row?.fullName) return row.fullName;
    }
  } catch { /* nom facultatif */ }
  return null;
}

/** Enregistre la date d'un relevé bancaire validé : contrôle de cohérence, puis trace dans le journal du dossier. */
async function recordBankValidity(db: any, input: { admin: { id?: number | null; email: string }; operationalCase: any; requirement: { id: number; documentType: string }; validity: z.infer<typeof bankValidityInput> }) {
  const problem = validateBankValidityInput(input.validity, new Date());
  if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
  await saveBankValidity(db, {
    caseId: input.operationalCase.id,
    requirementId: input.requirement.id,
    candidateId: input.operationalCase.candidateId ?? null,
    caseNumber: input.operationalCase.caseNumber ?? null,
    candidateName: await caseCandidateName(db, input.operationalCase),
    documentLabel: input.requirement.documentType,
    validUntil: input.validity.validUntil,
    periodStart: input.validity.periodStart ?? null,
    periodEnd: input.validity.periodEnd ?? null,
    enteredBy: input.admin.email,
  });
  const period = input.validity.periodStart && input.validity.periodEnd ? ` (période couverte du ${input.validity.periodStart} au ${input.validity.periodEnd})` : "";
  await db.insert(caseActivityLogs).values({ caseId: input.operationalCase.id, actorRole: "admin", actorId: input.admin.id ?? null, actionType: "bank_statement_validity_set", entityType: "document_requirement", entityId: String(input.requirement.id), description: `Pièce « ${input.requirement.documentType} » : valable jusqu'au ${input.validity.validUntil}${period}.` });
}

const decisionInput = adminInput.extend({
  requirementId: z.number().int().positive(),
  status: z.enum(["pending", "approved", "rejected", "waived"]),
  comment: z.string().max(1000).optional(),
  bankStatementValidity: bankValidityInput.optional(),
});

export const adminCaseDeskRouter = router({
  /** Dépôt, par l'équipe, d'un document remis en agence par le client : visible dans son espace. */
  depositDocument: publicProcedure
    .input(
      adminInput.extend({
        requirementId: z.number().int().positive().optional(),
        documentType: z.string().trim().min(2).max(100).optional(),
        fileName: z.string().min(1).max(255),
        base64: z.string().min(4).max(DEPOSIT_MAX_BASE64_LENGTH),
        receivedAt: z.string().max(10).optional(),
        note: z.string().max(500).optional(),
        validate: z.boolean().default(false),
        bankStatementValidity: bankValidityInput.optional(),
      }).refine((value) => Boolean(value.requirementId || value.documentType), { message: "Indiquez la pièce concernée." }),
    )
    .mutation(async ({ input }) => {
      const { admin, db, operationalCase } = await loadContext(input);
      const requirement = input.requirementId ? await loadRequirement(db, operationalCase.id, input.requirementId) : null;
      const documentType = (requirement?.documentType ?? input.documentType ?? "").trim();

      const checked = checkDepositUpload({ fileName: input.fileName, base64: input.base64 });
      if (!checked.ok) throw new TRPCError({ code: "BAD_REQUEST", message: (checked as { message: string }).message });
      let note: string | null;
      try {
        note = assertDecisionComment("approved", input.note);
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Note invalide." });
      }

      const validity = input.validate && input.bankStatementValidity ? input.bankStatementValidity : null;
      if (validity) {
        const problem = validateBankValidityInput(validity, new Date());
        if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
      }
      const receivedAt = resolveReceivedAt(input.receivedAt);
      const key = depositStorageKey({ caseId: operationalCase.id, requirementId: requirement?.id ?? null, fileName: checked.fileName });
      const stored = await storagePut(key, checked.bytes, checked.mime);

      const [{ total }] = await db.select({ total: count() }).from(caseDocuments).where(and(eq(caseDocuments.caseId, operationalCase.id), eq(caseDocuments.documentType, documentType)));
      const inserted = await db.insert(caseDocuments).values({
        caseId: operationalCase.id,
        candidateId: operationalCase.candidateId,
        documentType,
        fileName: checked.fileName,
        fileKey: stored.key,
        mimeType: checked.mime,
        fileSizeBytes: checked.bytes.length,
        uploadedByRole: "agency",
        reviewStatus: input.validate ? "approved" : "received",
        reviewNote: note,
        versionNo: Number(total) + 1,
        uploadedAt: receivedAt,
        reviewedAt: input.validate ? new Date() : null,
      });
      const documentId = Number((inserted as any)?.[0]?.insertId ?? 0);

      const status = statusAfterDeposit(input.validate);
      let requirementId = requirement?.id ?? 0;
      if (requirement) {
        await db.update(documentRequirements).set({ status, validatedAt: input.validate ? new Date() : null, rejectedAt: null }).where(eq(documentRequirements.id, requirement.id));
      } else {
        // pièce hors checklist : elle y est ajoutée, pour que le candidat la voie dans son suivi
        const added = await db.insert(documentRequirements).values({ caseId: operationalCase.id, documentType, isRequired: true, status, adminComment: note, validatedAt: input.validate ? new Date() : null });
        requirementId = Number((added as any)?.[0]?.insertId ?? 0);
      }

      await db.insert(caseActivityLogs).values({
        caseId: operationalCase.id,
        actorRole: "admin",
        actorId: admin.id,
        actionType: "document_deposited_by_agency",
        entityType: "document_requirement",
        entityId: String(requirement?.id ?? ""),
        description: `Document remis en agence et déposé par l’équipe : ${documentType}${input.validate ? " (validé sur place)" : " (à vérifier)"}.`,
      });
      await notifyCandidate(db, operationalCase, requirementNotification({ kind: input.validate ? "deposited_validated" : "deposited", documentType }));
      if (input.validate) await logProcedureMilestone(db, operationalCase, admin, requirementId || null, documentType);
      if (validity && requirementId > 0) await recordBankValidity(db, { admin, operationalCase, requirement: { id: requirementId, documentType }, validity });
      return { success: true, documentId, status, bankValiditySaved: Boolean(validity && requirementId > 0) };
    }),

  /** Décision de l'équipe sur une pièce : validée, à corriger (commentaire obligatoire), non requise, ou de nouveau demandée. */
  setRequirementStatus: publicProcedure.input(decisionInput).mutation(async ({ input }) => {
    const { admin, db, operationalCase } = await loadContext(input);
    const requirement = await loadRequirement(db, operationalCase.id, input.requirementId);
    let comment: string | null;
    try {
      comment = assertDecisionComment(input.status, input.comment);
    } catch (error) {
      throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Commentaire invalide." });
    }
    const validity = input.status === "approved" && input.bankStatementValidity ? input.bankStatementValidity : null;
    if (validity) {
      // Contrôlé AVANT la validation : une date incohérente ne doit pas laisser une pièce validée sans date.
      const problem = validateBankValidityInput(validity, new Date());
      if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
    }
    const now = new Date();
    await db
      .update(documentRequirements)
      .set({
        status: input.status,
        adminComment: comment ?? (input.status === "approved" ? null : requirement.adminComment),
        validatedAt: input.status === "approved" ? now : null,
        rejectedAt: input.status === "rejected" ? now : null,
      })
      .where(eq(documentRequirements.id, requirement.id));
    await db.insert(caseActivityLogs).values({
      caseId: operationalCase.id,
      actorRole: "admin",
      actorId: admin.id,
      actionType: `requirement_${input.status}`,
      entityType: "document_requirement",
      entityId: String(requirement.id),
      description: `Pièce « ${requirement.documentType} » : ${input.status}${comment ? ` — ${comment}` : ""}.`,
    });
    await notifyCandidate(db, operationalCase, requirementNotification({ kind: input.status, documentType: requirement.documentType, comment }));
    if (input.status === "approved") await logProcedureMilestone(db, operationalCase, admin, requirement.id, requirement.documentType);
    if (validity) await recordBankValidity(db, { admin, operationalCase, requirement, validity });
    return { success: true, status: input.status, bankValiditySaved: Boolean(validity) };
  }),

  /** Valide en une seule action plusieurs pièces non encore validées du même dossier. */
  approveRequirementsBulk: publicProcedure
    .input(adminInput.extend({ requirementIds: z.array(z.number().int().positive()).min(1).max(50) }))
    .mutation(async ({ input }) => {
      const { admin, db, operationalCase } = await loadContext(input);
      const requirementIds = Array.from(new Set(input.requirementIds));
      const requirements = await Promise.all(requirementIds.map((requirementId) => loadRequirement(db, operationalCase.id, requirementId)));
      const eligible = requirements.filter((requirement: any) => requirement.status !== "approved" && requirement.status !== "waived");
      const eligibleIds = new Set(eligible.map((requirement: any) => requirement.id));
      const skipped = requirements.filter((requirement: any) => !eligibleIds.has(requirement.id)).map((requirement: any) => requirement.id);
      const now = new Date();
      for (const requirement of eligible) {
        await db.update(documentRequirements).set({ status: "approved", adminComment: null, validatedAt: now, rejectedAt: null }).where(eq(documentRequirements.id, requirement.id));
        await db.insert(caseActivityLogs).values({ caseId: operationalCase.id, actorRole: "admin", actorId: admin.id, actionType: "requirement_approved", entityType: "document_requirement", entityId: String(requirement.id), description: `Pièce « ${requirement.documentType} » validée en traitement groupé.` });
        await notifyCandidate(db, operationalCase, requirementNotification({ kind: "approved", documentType: requirement.documentType }));
        await logProcedureMilestone(db, operationalCase, admin, requirement.id, requirement.documentType);
      }
      return { success: true, validatedCount: eligible.length, skippedIds: skipped };
    }),

  /** Ajoute une pièce à la checklist du dossier (une seule, sans passer par la création de checklist complète). */
  addRequirement: publicProcedure
    .input(adminInput.extend({ documentType: z.string().trim().min(2).max(100), comment: z.string().max(500).optional(), dueAt: z.string().max(10).optional() }))
    .mutation(async ({ input }) => {
      const { admin, db, operationalCase } = await loadContext(input);
      const existing = await db.select({ id: documentRequirements.id, documentType: documentRequirements.documentType }).from(documentRequirements).where(eq(documentRequirements.caseId, operationalCase.id));
      if (existing.some((item: { documentType: string }) => item.documentType.trim().toLowerCase() === input.documentType.trim().toLowerCase())) {
        throw new TRPCError({ code: "CONFLICT", message: "Cette pièce figure déjà dans la checklist." });
      }
      let comment: string | null;
      try {
        comment = assertDecisionComment("pending", input.comment);
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Commentaire invalide." });
      }
      const dueAt = input.dueAt && /^\d{4}-\d{2}-\d{2}$/.test(input.dueAt) ? new Date(`${input.dueAt}T12:00:00.000Z`) : null;
      await db.insert(documentRequirements).values({ caseId: operationalCase.id, documentType: input.documentType.trim(), isRequired: true, status: "pending", adminComment: comment, dueAt });
      await db.insert(caseActivityLogs).values({ caseId: operationalCase.id, actorRole: "admin", actorId: admin.id, actionType: "requirement_added", entityType: "document_requirement", description: `Pièce ajoutée à la checklist : ${input.documentType.trim()}.` });
      await notifyCandidate(db, operationalCase, requirementNotification({ kind: "pending", documentType: input.documentType, comment }));
      return { success: true };
    }),

  /** Dates de validité des relevés bancaires de ce dossier (une par pièce de la checklist), avec l'étiquette affichée. */
  bankValidityList: publicProcedure.input(adminInput).query(async ({ input }) => {
    const { db, operationalCase } = await loadContext(input);
    const now = new Date();
    const rows = await listBankValidityForCase(db, operationalCase.id);
    return {
      items: rows.map((row) => ({ requirementId: row.requirementId, validUntil: row.validUntil, periodStart: row.periodStart, periodEnd: row.periodEnd, enteredBy: row.enteredBy, updatedAt: row.updatedAt, label: bankValidityLabel(row.validUntil, now) })),
    };
  }),

  /** Saisit ou corrige la date d'un relevé bancaire déjà validé (une nouvelle date relance les alertes à zéro). */
  bankValiditySet: publicProcedure
    .input(adminInput.extend({ requirementId: z.number().int().positive(), validity: bankValidityInput.nullable() }))
    .mutation(async ({ input }) => {
      const { admin, db, operationalCase } = await loadContext(input);
      const requirement = await loadRequirement(db, operationalCase.id, input.requirementId);
      if (!input.validity) {
        await deleteBankValidity(db, operationalCase.id, requirement.id);
        await db.insert(caseActivityLogs).values({ caseId: operationalCase.id, actorRole: "admin", actorId: admin.id, actionType: "bank_statement_validity_cleared", entityType: "document_requirement", entityId: String(requirement.id), description: `Pièce « ${requirement.documentType} » : date de validité retirée.` });
        return { success: true, cleared: true };
      }
      if (requirement.status !== "approved") throw new TRPCError({ code: "BAD_REQUEST", message: "Validez d'abord la pièce : la date de validité ne concerne qu'un relevé validé." });
      if (!isBankStatementLabel(requirement.documentType)) throw new TRPCError({ code: "BAD_REQUEST", message: "Cette pièce n'est pas un relevé bancaire ou un justificatif de fonds." });
      await recordBankValidity(db, { admin, operationalCase, requirement, validity: input.validity });
      return { success: true, cleared: false };
    }),
});
