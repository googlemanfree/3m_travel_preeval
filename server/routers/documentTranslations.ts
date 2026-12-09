import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { caseActivityLogs } from "../../drizzle/caseTrackingSchema";
import { documentTranslations } from "../../drizzle/documentTranslationSchema";
import {
  EDITABLE_TRANSLATION_STATUSES,
  TRANSLATED_TEXT_MAX,
  TRANSLATION_LANGUAGES,
  TRANSLATION_STATUS_LABELS,
  languageLabel,
  statusAfterSave,
  validationBlocker,
  type TranslationStatus,
} from "../../shared/documentTranslation";
import { getDb } from "../db";
import { storageGetSignedUrl, storagePut } from "../storage";
import { publicProcedure, router } from "../_core/trpc";
import { ensureOperationalCase, parseAdminCandidateReference } from "./admin";
import { requireValidAdminSession } from "./adminAuth";
import { DEPOSIT_MAX_BASE64_LENGTH, checkDepositUpload } from "../services/caseDesk";
import { ensureDocumentTranslationTable, listCaseTranslations } from "../services/documentTranslationStore";
import { randomBytes } from "node:crypto";

/**
 * Traduction des pièces d'un dossier (onglet Documents de la fiche 360) : statut par pièce et par langue, texte ou fichier
 * traduit, traducteur, validation par un administrateur. Accès : session administrateur valide uniquement.
 * Aucun service de traduction externe n'est appelé.
 */

const adminInput = z.object({ sessionToken: z.string().min(1).max(512), candidateId: z.string().min(1) });
const languageInput = z.enum(TRANSLATION_LANGUAGES);

async function loadContext(input: { sessionToken: string; candidateId: string }) {
  const admin = await requireValidAdminSession(input.sessionToken);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  const reference = parseAdminCandidateReference(input.candidateId);
  if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
  const operationalCase = await ensureOperationalCase(db, reference);
  await ensureDocumentTranslationTable(db);
  return { admin, db, operationalCase, actor: (admin.fullName || admin.email || "Administrateur").slice(0, 320) };
}

async function loadTranslation(db: any, caseId: number, translationId: number) {
  const [row] = await db.select().from(documentTranslations).where(and(eq(documentTranslations.id, translationId), eq(documentTranslations.caseId, caseId))).limit(1);
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Traduction introuvable dans ce dossier." });
  return row;
}

async function logActivity(db: any, caseId: number, adminId: number, actionType: string, entityId: number | string, description: string) {
  try {
    await db.insert(caseActivityLogs).values({ caseId, actorRole: "admin", actorId: adminId, actionType, entityType: "document_translation", entityId: String(entityId), description });
  } catch (error) {
    console.warn("[documentTranslations] journal non enregistré", error instanceof Error ? error.message : error);
  }
}

/** Vue envoyée au navigateur : jamais la clé de stockage brute, seulement l'indication qu'un fichier existe. */
function toView(row: typeof documentTranslations.$inferSelect) {
  const { translatedFileKey, ...rest } = row;
  return { ...rest, hasFile: Boolean(translatedFileKey) };
}

export const documentTranslationsRouter = router({
  list: publicProcedure.input(adminInput).query(async ({ input }) => {
    const { db, operationalCase } = await loadContext(input);
    const rows = await listCaseTranslations(db, operationalCase.id);
    return { caseId: operationalCase.id, translations: rows.map(toView) };
  }),

  /** Crée ou met à jour la traduction d'une pièce dans une langue. Un contenu modifié sur une traduction vérifiée la renvoie à « Traduit ». */
  save: publicProcedure
    .input(adminInput.extend({
      translationId: z.number().int().positive().optional(),
      requirementId: z.number().int().positive().optional(),
      documentType: z.string().trim().min(2).max(100),
      sourceLanguage: z.string().trim().min(2).max(8).default("fr"),
      targetLanguage: languageInput,
      status: z.enum(EDITABLE_TRANSLATION_STATUSES),
      certified: z.boolean().default(false),
      translatedText: z.string().max(TRANSLATED_TEXT_MAX).optional(),
      translatorName: z.string().trim().max(255).optional(),
      note: z.string().max(1000).optional(),
    }))
    .mutation(async ({ input }) => {
      const { admin, db, operationalCase, actor } = await loadContext(input);
      const text = input.translatedText?.trim() ? input.translatedText.trim() : null;
      const existing = input.translationId
        ? await loadTranslation(db, operationalCase.id, input.translationId)
        : (await db.select().from(documentTranslations).where(and(eq(documentTranslations.caseId, operationalCase.id), eq(documentTranslations.documentType, input.documentType), eq(documentTranslations.targetLanguage, input.targetLanguage))).limit(1))[0];
      const values = {
        requirementId: input.requirementId ?? existing?.requirementId ?? null,
        documentType: input.documentType,
        sourceLanguage: input.sourceLanguage,
        targetLanguage: input.targetLanguage,
        certified: input.certified,
        translatedText: text,
        translatorName: input.translatorName?.trim() || null,
        note: input.note?.trim() || null,
        updatedByName: actor,
      };
      if (existing) {
        const contentChanged = (existing.translatedText ?? null) !== text || existing.certified !== input.certified || existing.targetLanguage !== input.targetLanguage || existing.documentType !== input.documentType;
        const status: TranslationStatus = statusAfterSave(existing.status, input.status, contentChanged);
        await db.update(documentTranslations).set({ ...values, status, ...(status === "verifie" ? {} : { validatedAt: null, validatedByAdminId: null, validatedByName: null }) }).where(eq(documentTranslations.id, existing.id));
        await logActivity(db, operationalCase.id, admin.id, "document_translation_updated", existing.id, `Traduction « ${input.documentType} » (${languageLabel(input.targetLanguage)}) : ${TRANSLATION_STATUS_LABELS[status]}.`);
        return { success: true, id: existing.id, status };
      }
      const inserted = await db.insert(documentTranslations).values({ ...values, caseId: operationalCase.id, candidateId: operationalCase.candidateId ?? null, status: input.status });
      const id = Number((inserted as any)?.[0]?.insertId ?? 0);
      await logActivity(db, operationalCase.id, admin.id, "document_translation_created", id, `Traduction « ${input.documentType} » vers ${languageLabel(input.targetLanguage)} ajoutée : ${TRANSLATION_STATUS_LABELS[input.status]}.`);
      return { success: true, id, status: input.status };
    }),

  /** Dépôt du fichier traduit (PDF, JPG ou PNG). Le statut passe au moins à « Traduit » ; une traduction vérifiée doit être revalidée. */
  uploadFile: publicProcedure
    .input(adminInput.extend({ translationId: z.number().int().positive(), fileName: z.string().min(1).max(255), base64: z.string().min(4).max(DEPOSIT_MAX_BASE64_LENGTH) }))
    .mutation(async ({ input }) => {
      const { admin, db, operationalCase, actor } = await loadContext(input);
      const row = await loadTranslation(db, operationalCase.id, input.translationId);
      const checked = checkDepositUpload({ fileName: input.fileName, base64: input.base64 });
      if (!checked.ok) throw new TRPCError({ code: "BAD_REQUEST", message: (checked as { message: string }).message });
      const key = `case-translations/${operationalCase.id}/${row.id}/${new Date().toISOString().slice(0, 10)}-${randomBytes(8).toString("hex")}-${checked.fileName}`;
      const stored = await storagePut(key, checked.bytes, checked.mime);
      await db.update(documentTranslations).set({ translatedFileKey: stored.key, translatedFileName: checked.fileName, translatedMimeType: checked.mime, status: "traduit", validatedAt: null, validatedByAdminId: null, validatedByName: null, updatedByName: actor }).where(eq(documentTranslations.id, row.id));
      await logActivity(db, operationalCase.id, admin.id, "document_translation_file", row.id, `Fichier traduit déposé pour « ${row.documentType} » (${languageLabel(row.targetLanguage)}).`);
      return { success: true, status: "traduit" as const };
    }),

  /** Validation par l'administrateur : seule voie vers « Vérifié », avec le nom du valideur et la date. */
  validate: publicProcedure.input(adminInput.extend({ translationId: z.number().int().positive() })).mutation(async ({ input }) => {
    const { admin, db, operationalCase, actor } = await loadContext(input);
    const row = await loadTranslation(db, operationalCase.id, input.translationId);
    const blocker = validationBlocker(row);
    if (blocker) throw new TRPCError({ code: "BAD_REQUEST", message: blocker });
    const now = new Date();
    await db.update(documentTranslations).set({ status: "verifie", validatedAt: now, validatedByAdminId: admin.id, validatedByName: actor, updatedByName: actor }).where(eq(documentTranslations.id, row.id));
    await logActivity(db, operationalCase.id, admin.id, "document_translation_verified", row.id, `Traduction « ${row.documentType} » (${languageLabel(row.targetLanguage)}) vérifiée par ${actor}.`);
    return { success: true, status: "verifie" as const, validatedByName: actor, validatedAt: now };
  }),

  /** Lien temporaire vers le fichier traduit (administration seulement). */
  fileUrl: publicProcedure.input(adminInput.extend({ translationId: z.number().int().positive() })).mutation(async ({ input }) => {
    const { db, operationalCase } = await loadContext(input);
    const row = await loadTranslation(db, operationalCase.id, input.translationId);
    if (!row.translatedFileKey) throw new TRPCError({ code: "NOT_FOUND", message: "Aucun fichier traduit pour cette pièce." });
    return { url: await storageGetSignedUrl(row.translatedFileKey.replace(/^\/manus-storage\//, "")), fileName: row.translatedFileName };
  }),

  remove: publicProcedure.input(adminInput.extend({ translationId: z.number().int().positive() })).mutation(async ({ input }) => {
    const { admin, db, operationalCase } = await loadContext(input);
    const row = await loadTranslation(db, operationalCase.id, input.translationId);
    await db.delete(documentTranslations).where(eq(documentTranslations.id, row.id));
    await logActivity(db, operationalCase.id, admin.id, "document_translation_removed", row.id, `Traduction « ${row.documentType} » (${languageLabel(row.targetLanguage)}) supprimée.`);
    return { success: true };
  }),
});
