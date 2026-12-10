/**
 * Tableaux de bord des partenaires, en lecture seule. Tout le calcul est dans shared/partnerDashboard.ts.
 *
 *  - employerOverview : employeurs et agences de placement connectés au portail (/employeurs). Réutilise la session du portail.
 *  - universityOverview : établissement partenaire, par le lien privé remis par 3M (/universites-partenaires/suivi?token=…).
 *  - adminUniversityLink* : l'équipe 3M crée, consulte et révoque ce lien depuis la demande de partenariat.
 *
 * Aucune réponse ne contient de téléphone, d'e-mail, d'adresse ou de nom complet de candidat : les colonnes ne sont même pas lues.
 */
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { candidates } from "../../drizzle/schema";
import { placementCandidateProfiles, placementProfileSubmissions } from "../../drizzle/placementPortalSchema";
import { interviewRequests, needCandidates, recruitmentNeeds } from "../../drizzle/recruitmentSchema";
import { studyApplicationEvents, studyApplications, studyInstitutions, studyIntakes, studyPrograms } from "../../drizzle/studyCatalogSchema";
import { universityPartnershipRequests } from "../../drizzle/universityPartnershipSchema";
import {
  UNIVERSITY_LINK_ALLOWED_STATUSES,
  buildPartnerOverview,
  buildUniversityOverview,
  type PartnerInterviewRow,
  type PartnerNeedCandidateRow,
  type PartnerNeedRow,
} from "../../shared/partnerDashboard";
import { UNIVERSITY_REQUEST_STATUS_LABELS, universityRequestReference, type UniversityRequestStatus } from "../../shared/universityPartnership";
import { countryNameFr } from "../../shared/publicJobOffers";
import { logger } from "../_core/logger";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { adminLabel } from "../services/partnerProfiles";
import { recordPrivacyEvent } from "../services/privacyAudit";
import { ensureUniversityRequestsTable } from "../services/universityPartnershipStore";
import { issueUniversityLink, latestUniversityLink, resolveUniversityLink, revokeUniversityLinks, touchUniversityLink } from "../services/universityPartnerLinkStore";
import { requireValidAdminSession } from "./adminAuth";
import { getEmployerSession } from "./placementPortal";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

async function guarded<T>(label: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    logger.error(`partner_dashboard.${label}`, {}, error);
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Tableau de bord indisponible pour le moment. Réessayez dans quelques instants." });
  }
}

/** Les tables du suivi des besoins (migration 0083) peuvent manquer sur une base ancienne : le tableau reste affiché, vide. */
async function optional<T>(label: string, work: () => Promise<T[]>): Promise<T[]> {
  try {
    return await work();
  } catch (error) {
    logger.warn(`partner_dashboard.${label}_unavailable`, { message: error instanceof Error ? error.message : String(error) });
    return [];
  }
}

async function requireDb(): Promise<Db> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  await ensureUniversityRequestsTable(db);
  return db;
}

const LINK_ERRORS = {
  invalid: "Ce lien de suivi n’est pas valable. Demandez-en un nouveau à 3M TRAVEL AGENCY. / This tracking link is not valid. Ask 3M TRAVEL AGENCY for a new one.",
  revoked: "Ce lien de suivi a été remplacé ou désactivé. Utilisez le dernier lien reçu de 3M. / This tracking link was replaced or disabled. Use the latest link sent by 3M.",
  expired: "Ce lien de suivi a expiré. Demandez-en un nouveau à 3M TRAVEL AGENCY. / This tracking link has expired. Ask 3M TRAVEL AGENCY for a new one.",
} as const;

export const partnerDashboardRouter = router({
  /** Vue d'ensemble de l'organisation connectée : besoins, profils présentés, décisions attendues, entretiens. */
  employerOverview: publicProcedure.input(z.object({ sessionToken: z.string().min(32) })).query(({ input }) => guarded("employer", async () => {
    const { db, organization } = await getEmployerSession(input.sessionToken);
    const [needs, submissions, interviews] = await Promise.all([
      optional<PartnerNeedRow>("needs", () => db.select({ id: recruitmentNeeds.id, title: recruitmentNeeds.title, country: recruitmentNeeds.country, status: recruitmentNeeds.status, createdAt: recruitmentNeeds.createdAt, updatedAt: recruitmentNeeds.updatedAt })
        .from(recruitmentNeeds).where(eq(recruitmentNeeds.organizationId, organization.id)).limit(500)),
      db.select({ status: placementProfileSubmissions.status, submittedAt: placementProfileSubmissions.submittedAt, lastResponseAt: placementProfileSubmissions.lastResponseAt })
        .from(placementProfileSubmissions)
        .innerJoin(placementCandidateProfiles, eq(placementProfileSubmissions.profileId, placementCandidateProfiles.id))
        .where(and(eq(placementProfileSubmissions.organizationId, organization.id), isNull(placementCandidateProfiles.archivedAt))).limit(2000),
      optional<PartnerInterviewRow>("interviews", () => db.select({ status: interviewRequests.status, scheduledAt: interviewRequests.scheduledAt })
        .from(interviewRequests).where(eq(interviewRequests.organizationId, organization.id)).limit(2000)),
    ]);
    const needIds = needs.map((need) => need.id);
    const links = needIds.length
      ? await optional<PartnerNeedCandidateRow>("need_candidates", () => db.select({ needId: needCandidates.needId, status: needCandidates.status, employerDecision: needCandidates.employerDecision, updatedAt: needCandidates.updatedAt })
        .from(needCandidates).where(inArray(needCandidates.needId, needIds)).limit(5000))
      : [];
    return {
      organizationType: organization.organizationType as "placement_partner" | "employer",
      ...buildPartnerOverview({ now: new Date(), needs, needCandidates: links, submissions, interviews }),
    };
  })),

  /** Espace de suivi d'un établissement partenaire (lien privé). Les candidatures n'apparaissent qu'une fois déposées par 3M. */
  universityOverview: publicProcedure.input(z.object({ token: z.string().min(20).max(200) })).query(({ input }) => guarded("university", async () => {
    const db = await requireDb();
    const resolved = await resolveUniversityLink(db, input.token);
    if ("error" in resolved) throw new TRPCError({ code: "UNAUTHORIZED", message: LINK_ERRORS[resolved.error] });
    const [request] = await db.select({
      id: universityPartnershipRequests.id, institutionName: universityPartnershipRequests.institutionName, countryCode: universityPartnershipRequests.countryCode,
      status: universityPartnershipRequests.status, displayConsent: universityPartnershipRequests.displayConsent, linkedInstitutionId: universityPartnershipRequests.linkedInstitutionId,
      locale: universityPartnershipRequests.locale, createdAt: universityPartnershipRequests.createdAt, reviewedAt: universityPartnershipRequests.reviewedAt,
    }).from(universityPartnershipRequests).where(eq(universityPartnershipRequests.id, resolved.requestId)).limit(1);
    if (!request) throw new TRPCError({ code: "UNAUTHORIZED", message: LINK_ERRORS.invalid });
    await touchUniversityLink(db, resolved.linkId);

    const status = request.status as UniversityRequestStatus;
    const base = {
      request: {
        reference: universityRequestReference(request.id, request.createdAt),
        institutionName: request.institutionName,
        countryName: countryNameFr(request.countryCode),
        status,
        statusLabel: UNIVERSITY_REQUEST_STATUS_LABELS[status] ?? { fr: status, en: status },
        displayConsent: Boolean(request.displayConsent),
        locale: request.locale === "en" ? "en" as const : "fr" as const,
        createdAt: request.createdAt.toISOString(),
        reviewedAt: request.reviewedAt ? request.reviewedAt.toISOString() : null,
      },
      linkExpiresAt: resolved.expiresAt.toISOString(),
    };
    if (!request.linkedInstitutionId) return { ...base, institution: null, programs: [], overview: buildUniversityOverview({ now: new Date(), applications: [], events: [] }) };

    const [institution] = await db.select({ id: studyInstitutions.id, name: studyInstitutions.name, status: studyInstitutions.status, agencyRelation: studyInstitutions.agencyRelation })
      .from(studyInstitutions).where(eq(studyInstitutions.id, request.linkedInstitutionId)).limit(1);
    if (!institution) return { ...base, institution: null, programs: [], overview: buildUniversityOverview({ now: new Date(), applications: [], events: [] }) };
    const programs = await db.select({ id: studyPrograms.id, name: studyPrograms.name, level: studyPrograms.level, status: studyPrograms.status })
      .from(studyPrograms).where(eq(studyPrograms.institutionId, institution.id)).limit(500);
    const programIds = programs.map((program) => program.id);
    const intakes = programIds.length
      ? await db.select({ id: studyIntakes.id, programId: studyIntakes.programId, label: studyIntakes.label, startDate: studyIntakes.startDate, availability: studyIntakes.availability, status: studyIntakes.status })
        .from(studyIntakes).where(inArray(studyIntakes.programId, programIds)).limit(2000)
      : [];
    const intakeIds = intakes.map((intake) => intake.id);
    // Colonnes lues : statut, dates, programme, référence de l'établissement ; côté candidat : nom (réduit à « prénom + initiale ») et nationalité.
    const applicationRows = intakeIds.length
      ? await db.select({ id: studyApplications.id, status: studyApplications.status, intakeId: studyApplications.intakeId, institutionReference: studyApplications.institutionReference, submittedAt: studyApplications.submittedAt, lastStatusAt: studyApplications.lastStatusAt, fullName: candidates.fullName, nationality: candidates.nationality })
        .from(studyApplications).innerJoin(candidates, eq(candidates.id, studyApplications.candidateId)).where(inArray(studyApplications.intakeId, intakeIds)).limit(5000)
      : [];
    const applicationIds = applicationRows.map((row) => row.id);
    const events = applicationIds.length
      ? await db.select({ applicationId: studyApplicationEvents.applicationId, action: studyApplicationEvents.action, at: studyApplicationEvents.createdAt })
        .from(studyApplicationEvents).where(inArray(studyApplicationEvents.applicationId, applicationIds)).limit(20000)
      : [];
    const intakeById = new Map(intakes.map((intake) => [intake.id, intake]));
    const programById = new Map(programs.map((program) => [program.id, program]));
    const overview = buildUniversityOverview({
      now: new Date(),
      events,
      applications: applicationRows.map((row) => {
        const intake = intakeById.get(row.intakeId);
        const program = intake ? programById.get(intake.programId) : undefined;
        return { id: row.id, status: row.status, fullName: row.fullName, nationality: row.nationality, programName: program?.name ?? "Programme", intakeLabel: intake?.label ?? "", institutionReference: row.institutionReference, submittedAt: row.submittedAt, lastStatusAt: row.lastStatusAt };
      }),
    });
    return {
      ...base,
      institution: { name: institution.name, published: institution.status === "published", partner: institution.agencyRelation === "partner" },
      programs: programs.filter((program) => program.status !== "retired").map((program) => ({
        name: program.name,
        level: program.level,
        published: program.status === "published",
        intakes: intakes.filter((intake) => intake.programId === program.id && intake.status !== "retired").map((intake) => ({ label: intake.label, startDate: intake.startDate, availability: intake.availability, published: intake.status === "published" })),
      })),
      overview,
    };
  })),

  adminUniversityLinkStatus: publicProcedure.input(z.object({ sessionToken: z.string().min(20), requestId: z.number().int().positive() })).query(({ input }) => guarded("admin_link_status", async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const link = await latestUniversityLink(db, input.requestId);
    if (!link) return { state: "none" as const };
    const state = link.revokedAt ? "revoked" as const : link.expiresAt.getTime() <= Date.now() ? "expired" as const : "active" as const;
    return { state, createdAt: link.createdAt.toISOString(), createdBy: link.createdBy, expiresAt: link.expiresAt.toISOString(), lastUsedAt: link.lastUsedAt ? link.lastUsedAt.toISOString() : null };
  })),

  /** Crée le lien privé (montré une seule fois) et révoque le précédent. Réservé aux collaborations engagées et reliées au catalogue. */
  adminIssueUniversityLink: publicProcedure.input(z.object({ sessionToken: z.string().min(20), requestId: z.number().int().positive() })).mutation(({ input }) => guarded("admin_link_issue", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const [request] = await db.select({ id: universityPartnershipRequests.id, status: universityPartnershipRequests.status, linkedInstitutionId: universityPartnershipRequests.linkedInstitutionId })
      .from(universityPartnershipRequests).where(eq(universityPartnershipRequests.id, input.requestId)).limit(1);
    if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "Demande de partenariat introuvable." });
    if (!(UNIVERSITY_LINK_ALLOWED_STATUSES as readonly string[]).includes(request.status)) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le lien de suivi se remet à un établissement dont la collaboration est engagée (« Convention en préparation » ou « Partenaire actif »)." });
    }
    if (!request.linkedInstitutionId) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Reliez d'abord la demande à une fiche du catalogue études (bouton « Créer la fiche catalogue »)." });
    const issued = await issueUniversityLink(db, request.id, adminLabel(admin));
    await recordPrivacyEvent(db, { actorType: "admin", actorId: admin.id, actorLabel: adminLabel(admin), action: "university_partnership.link_issued", resourceType: "university_partnership", resourceId: request.id, details: `lien de suivi créé, valable jusqu'au ${issued.expiresAt.toISOString().slice(0, 10)}` });
    return { link: issued.link, expiresAt: issued.expiresAt.toISOString() };
  })),

  adminRevokeUniversityLink: publicProcedure.input(z.object({ sessionToken: z.string().min(20), requestId: z.number().int().positive() })).mutation(({ input }) => guarded("admin_link_revoke", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    await revokeUniversityLinks(db, input.requestId);
    await recordPrivacyEvent(db, { actorType: "admin", actorId: admin.id, actorLabel: adminLabel(admin), action: "university_partnership.link_revoked", resourceType: "university_partnership", resourceId: input.requestId, details: "lien de suivi désactivé" });
    return { ok: true as const };
  })),
});
