/**
 * Alertes de relance (administration) : charge les dossiers ouverts, leurs pièces manquantes et les candidatures études en attente
 * de réponse, puis délègue le calcul à shared/followUpAlerts.ts. Lecture seule.
 *
 * Données renvoyées : nom, référence, raison du blocage, pièces manquantes, lien WhatsApp prêt (le numéro n'apparaît que dans ce lien,
 * comme le bouton « Relancer » de la liste) et adresse de contact de l'établissement partenaire si elle est connue.
 * L'adresse e-mail du candidat n'est jamais renvoyée : l'e-mail de relance part du serveur (procédure de relance des pièces de la 360).
 */
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import { agencyDossiers, applications, candidates } from "../../drizzle/schema";
import { caseDocuments, cases, documentRequirements } from "../../drizzle/caseTrackingSchema";
import { studyApplications, studyInstitutions, studyIntakes, studyPrograms } from "../../drizzle/studyCatalogSchema";
import { universityPartnershipRequests } from "../../drizzle/universityPartnershipSchema";
import { whatsappLink } from "../../shared/candidateRelance";
import { buildDocumentsRelanceMessage, buildFollowUpAlerts, DEFAULT_FOLLOW_UP_DAYS, type FollowUpDossierInput, type FollowUpStudyInput } from "../../shared/followUpAlerts";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { requireAdminSessionFromCookie } from "./adminAuth";

const DAY = 24 * 60 * 60 * 1000;

const safe = async <T,>(promise: Promise<T>, fallback: T, label: string): Promise<T> => {
  try { return await promise; } catch (error) { console.warn(`[relances] ${label} indisponible :`, (error as Error)?.message ?? error); return fallback; }
};

const maxTime = (...values: Array<Date | string | null | undefined>): Date | null => {
  const times = values.map((value) => (value ? new Date(value).getTime() : NaN)).filter((value) => Number.isFinite(value));
  return times.length ? new Date(Math.max(...times)) : null;
};

export const followUpAlertsRouter = router({
  list: publicProcedure
    .input(z.object({ staleDays: z.number().int().min(1).max(120).default(DEFAULT_FOLLOW_UP_DAYS), origin: z.string().url().max(200).optional() }))
    .query(async ({ input, ctx }) => {
      await requireAdminSessionFromCookie(ctx.req.headers.cookie);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
      const now = new Date();
      const staleBefore = new Date(now.getTime() - input.staleDays * DAY);

      const [onlineRows, agencyRows] = await Promise.all([
        safe(db.select({ id: applications.id, reference: applications.dossierNumber, fullName: applications.fullName, status: applications.dossierStatus, destination: applications.destination, phone: applications.whatsappNumber, createdAt: applications.createdAt, lastStatusAt: applications.lastStatusUpdateAt, updatedAt: applications.updatedAt })
          .from(applications).where(and(isNull(applications.deletedAt), lte(applications.updatedAt, staleBefore))).limit(20000), [], "dossiers en ligne"),
        safe(db.select({ id: agencyDossiers.id, fullName: agencyDossiers.fullName, status: agencyDossiers.status, destination: agencyDossiers.destination, phone: agencyDossiers.phone, createdAt: agencyDossiers.createdAt, lastStatusAt: agencyDossiers.lastStatusChangeAt, updatedAt: agencyDossiers.updatedAt })
          .from(agencyDossiers).where(and(isNull(agencyDossiers.deletedAt), lte(agencyDossiers.updatedAt, staleBefore))).limit(20000), [], "dossiers agence"),
      ]);

      // Pièces « à fournir » / « à corriger » des dossiers opérationnels liés à ces dossiers.
      const onlineIds = onlineRows.map((row) => row.id), agencyIds = agencyRows.map((row) => row.id);
      const caseRows = [
        ...(onlineIds.length ? await safe(db.select({ id: cases.id, onlineId: cases.legacyApplicationId, agencyId: cases.legacyAgencyDossierId }).from(cases).where(inArray(cases.legacyApplicationId, onlineIds)), [], "dossiers opérationnels") : []),
        ...(agencyIds.length ? await safe(db.select({ id: cases.id, onlineId: cases.legacyApplicationId, agencyId: cases.legacyAgencyDossierId }).from(cases).where(inArray(cases.legacyAgencyDossierId, agencyIds)), [], "dossiers opérationnels") : []),
      ];
      const caseIds = caseRows.map((row) => row.id);
      const [requirementRows, uploads] = caseIds.length ? await Promise.all([
        safe(db.select({ caseId: documentRequirements.caseId, documentType: documentRequirements.documentType, status: documentRequirements.status, isRequired: documentRequirements.isRequired, requestedAt: documentRequirements.requestedAt, validatedAt: documentRequirements.validatedAt, rejectedAt: documentRequirements.rejectedAt })
          .from(documentRequirements).where(inArray(documentRequirements.caseId, caseIds)), [], "pièces demandées"),
        safe(db.select({ caseId: caseDocuments.caseId, uploadedAt: caseDocuments.uploadedAt }).from(caseDocuments).where(inArray(caseDocuments.caseId, caseIds)), [], "pièces déposées"),
      ]) : [[], []];
      const caseByRef = new Map<string, number>();
      for (const row of caseRows) {
        if (row.onlineId) caseByRef.set(`online_${row.onlineId}`, row.id);
        if (row.agencyId) caseByRef.set(`agency_${row.agencyId}`, row.id);
      }
      const docsFor = (ref: string) => {
        const caseId = caseByRef.get(ref);
        if (!caseId) return { missing: [] as string[], lastActivity: null as Date | null };
        const rows = requirementRows.filter((row) => row.caseId === caseId);
        const missing = rows.filter((row) => row.isRequired && (row.status === "pending" || row.status === "rejected")).map((row) => row.documentType);
        const lastActivity = maxTime(...rows.flatMap((row) => [row.requestedAt, row.validatedAt, row.rejectedAt]), ...uploads.filter((row) => row.caseId === caseId).map((row) => row.uploadedAt));
        return { missing, lastActivity };
      };

      const phoneByRef = new Map<string, string>();
      const dossiers: FollowUpDossierInput[] = [];
      for (const row of onlineRows) {
        const ref = `online_${row.id}`;
        const docs = docsFor(ref);
        phoneByRef.set(ref, row.phone ?? "");
        dossiers.push({ ref, reference: row.reference, fullName: row.fullName, status: row.status, destination: row.destination, createdAt: row.createdAt, lastStatusAt: row.lastStatusAt, updatedAt: row.updatedAt, missingDocuments: docs.missing, lastDocumentActivityAt: docs.lastActivity });
      }
      for (const row of agencyRows) {
        const ref = `agency_${row.id}`;
        const docs = docsFor(ref);
        phoneByRef.set(ref, row.phone ?? "");
        dossiers.push({ ref, reference: `3M-AGN-${row.id.toString().padStart(4, "0")}`, fullName: row.fullName, status: row.status ?? "", destination: row.destination, createdAt: row.createdAt, lastStatusAt: row.lastStatusAt, updatedAt: row.updatedAt, missingDocuments: docs.missing, lastDocumentActivityAt: docs.lastActivity });
      }

      // Candidatures études déposées auprès de l'établissement, sans nouvelle depuis N jours.
      const studyRows = await safe(db.select({
        applicationId: studyApplications.id, candidateId: studyApplications.candidateId, status: studyApplications.status, lastStatusAt: studyApplications.lastStatusAt, submittedAt: studyApplications.submittedAt,
        institutionReference: studyApplications.institutionReference, candidateName: candidates.fullName, intakeLabel: studyIntakes.label, programName: studyPrograms.name, institutionId: studyInstitutions.id, institutionName: studyInstitutions.name,
      })
        .from(studyApplications)
        .innerJoin(studyIntakes, eq(studyIntakes.id, studyApplications.intakeId))
        .innerJoin(studyPrograms, eq(studyPrograms.id, studyIntakes.programId))
        .innerJoin(studyInstitutions, eq(studyInstitutions.id, studyPrograms.institutionId))
        .innerJoin(candidates, eq(candidates.id, studyApplications.candidateId))
        .where(and(eq(studyApplications.status, "submitted_to_institution"), lte(studyApplications.lastStatusAt, staleBefore)))
        .orderBy(desc(studyApplications.lastStatusAt)).limit(500), [], "candidatures études");
      const studies: FollowUpStudyInput[] = studyRows.map((row) => ({ ...row, candidateName: row.candidateName ?? "Candidat" }));

      // Contact de l'établissement : la demande de partenariat rattachée à l'établissement (table créée au premier usage, peut manquer).
      const institutionIds = Array.from(new Set(studyRows.map((row) => row.institutionId)));
      const contacts = institutionIds.length
        ? await safe(db.select({ institutionId: universityPartnershipRequests.linkedInstitutionId, email: universityPartnershipRequests.email, status: universityPartnershipRequests.status, updatedAt: universityPartnershipRequests.updatedAt })
          .from(universityPartnershipRequests).where(inArray(universityPartnershipRequests.linkedInstitutionId, institutionIds)).orderBy(desc(universityPartnershipRequests.updatedAt)), [], "contacts établissements")
        : [];
      const contactByInstitution = new Map<number, string>();
      for (const contact of contacts) if (contact.institutionId && contact.status !== "declined" && !contactByInstitution.has(contact.institutionId)) contactByInstitution.set(contact.institutionId, contact.email);
      const institutionByApplication = new Map(studyRows.map((row) => [row.applicationId, row.institutionId] as const));

      const { alerts, counts } = buildFollowUpAlerts({ now, staleDays: input.staleDays, dossiers, studyApplications: studies });
      const spaceUrl = input.origin ? `${new URL(input.origin).origin}/mon-espace` : undefined;
      return {
        generatedAt: now.toISOString(),
        staleDays: input.staleDays,
        counts,
        alerts: alerts.map((alert) => ({
          ...alert,
          whatsappHref: alert.kind === "missing_documents" ? whatsappLink(phoneByRef.get(alert.ref), buildDocumentsRelanceMessage(alert, spaceUrl)) : null,
          /** L'e-mail serveur liste les pièces de la checklist : possible seulement si la checklist en contient. */
          canEmail: alert.kind === "missing_documents" && alert.missingDocuments.length > 0,
          institutionEmail: alert.study ? contactByInstitution.get(institutionByApplication.get(alert.study.applicationId) ?? 0) ?? null : null,
        })),
      };
    }),
});
