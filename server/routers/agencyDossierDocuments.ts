import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { agencyDossierDocuments, agencyDossierDocumentAnnotations, agencyDossierHistory, agencyDossiers } from "../../drizzle/schema";
import { getDb } from "../db";
import { publishAgencyDocumentsToCase } from "../services/publishAgencyDocumentsToCase";
import { storageGetSignedUrl } from "../storage";
import { router } from "../_core/trpc";
import { teamAdminProcedure } from "./teamAdminProcedure";

const adminOnly = (role: string | null | undefined): void => {
  if (role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Accès administrateur requis" });
  }
};

export const agencyDossierDocumentsRouter = router({
  listForAdmin: teamAdminProcedure
    .input(z.object({
      dossierId: z.number().int().positive(),
      verificationStatus: z.enum(["pending", "verified", "rejected"]).optional(),
    }))
    .query(async ({ input, ctx }) => {
      adminOnly(ctx.user?.role);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      const where = input.verificationStatus
        ? and(eq(agencyDossierDocuments.dossierId, input.dossierId), eq(agencyDossierDocuments.verificationStatus, input.verificationStatus))
        : eq(agencyDossierDocuments.dossierId, input.dossierId);
      const documents = await db.select().from(agencyDossierDocuments).where(where).orderBy(desc(agencyDossierDocuments.createdAt)).limit(200);
      const annotations = await db.select().from(agencyDossierDocumentAnnotations)
        .where(eq(agencyDossierDocumentAnnotations.dossierId, input.dossierId))
        .orderBy(desc(agencyDossierDocumentAnnotations.createdAt))
        .limit(500);
      const documentsWithPrivateUrls = await Promise.all(documents.map(async document => ({
        ...document,
        documentUrl: await storageGetSignedUrl(document.documentUrl.replace(/^\/manus-storage\//, "")),
        annotations: annotations.filter(annotation => annotation.documentId === document.id),
      })));
      return { documents: documentsWithPrivateUrls };
    }),

  updateVerificationStatus: teamAdminProcedure
    .input(z.object({
      documentId: z.number().int().positive(),
      verificationStatus: z.enum(["pending", "verified", "rejected"]),
      verificationComment: z.string().max(2000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      adminOnly(ctx.user?.role);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      const [document] = await db.select().from(agencyDossierDocuments).where(eq(agencyDossierDocuments.id, input.documentId)).limit(1);
      if (!document) throw new TRPCError({ code: "NOT_FOUND", message: "Document introuvable" });
      const [dossier] = await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, document.dossierId)).limit(1);
      if (!dossier) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });

      await db.update(agencyDossierDocuments).set({
        verificationStatus: input.verificationStatus,
        verificationComment: input.verificationComment || null,
      }).where(eq(agencyDossierDocuments.id, input.documentId));

      await db.insert(agencyDossierHistory).values({
        dossierId: document.dossierId,
        action: "document_status_changed",
        changedBy: ctx.user?.email || "admin",
        oldValue: document.verificationStatus,
        newValue: input.verificationStatus,
        details: input.verificationComment || `Document ${document.documentName} : statut mis à jour`,
      });

      // Automatisation : aligner le coffre (case_documents) sans créer de dossier ni notifier.
      let coffreSync: {
        publishedToClient: number;
        updated: number;
        caseNumber: string | null;
        reason: "ok" | "no_case" | "no_files" | null;
      } = { publishedToClient: 0, updated: 0, caseNumber: null, reason: null };
      try {
        const synced = await publishAgencyDocumentsToCase(db, {
          agencyDossierId: document.dossierId,
          documentIds: [input.documentId],
          actorEmail: ctx.user?.email || "admin",
          notify: false,
          createCaseIfMissing: false,
        });
        coffreSync = {
          publishedToClient: synced.published,
          updated: synced.updated,
          caseNumber: synced.caseNumber,
          reason: synced.reason ?? (synced.caseId ? "ok" : "no_case"),
        };
      } catch (syncErr) {
        console.warn(
          "[agencyDossierDocuments.updateVerificationStatus] sync case_documents:",
          syncErr instanceof Error ? syncErr.message.slice(0, 300) : syncErr,
        );
      }

      return { success: true, coffreSync };
    }),

  listAnnotationsForAdmin: teamAdminProcedure
    .input(z.object({ documentId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      adminOnly(ctx.user?.role);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      return db.select().from(agencyDossierDocumentAnnotations)
        .where(eq(agencyDossierDocumentAnnotations.documentId, input.documentId))
        .orderBy(desc(agencyDossierDocumentAnnotations.createdAt))
        .limit(200);
    }),

  addCorrectionAnnotation: teamAdminProcedure
    .input(z.object({
      documentId: z.number().int().positive(),
      message: z.string().trim().min(3).max(2000),
      areaLabel: z.string().trim().max(120).optional(),
      x: z.number().int().min(0).max(100000).optional(),
      y: z.number().int().min(0).max(100000).optional(),
      width: z.number().int().min(0).max(100000).optional(),
      height: z.number().int().min(0).max(100000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      adminOnly(ctx.user?.role);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      const [document] = await db.select().from(agencyDossierDocuments).where(eq(agencyDossierDocuments.id, input.documentId)).limit(1);
      if (!document) throw new TRPCError({ code: "NOT_FOUND", message: "Document introuvable" });
      if (document.verificationStatus !== "rejected") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Les annotations sont réservées aux documents refusés" });
      }
      const [annotation] = await db.insert(agencyDossierDocumentAnnotations).values({
        documentId: document.id,
        dossierId: document.dossierId,
        authorEmail: ctx.user?.email || "admin",
        message: input.message,
        areaLabel: input.areaLabel || null,
        x: input.x ?? null,
        y: input.y ?? null,
        width: input.width ?? null,
        height: input.height ?? null,
      }).$returningId();
      await db.insert(agencyDossierHistory).values({
        dossierId: document.dossierId,
        action: "document_correction_requested",
        changedBy: ctx.user?.email || "admin",
        oldValue: document.verificationStatus,
        newValue: "rejected",
        details: input.message,
      });
      return { success: true, annotationId: annotation?.id };
    }),

  resolveCorrectionAnnotation: teamAdminProcedure
    .input(z.object({ annotationId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      adminOnly(ctx.user?.role);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible" });
      await db.update(agencyDossierDocumentAnnotations).set({
        status: "resolved",
        resolvedBy: ctx.user?.email || "admin",
        resolvedAt: new Date(),
      }).where(eq(agencyDossierDocumentAnnotations.id, input.annotationId));
      return { success: true };
    }),
});

