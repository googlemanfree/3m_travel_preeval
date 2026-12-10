import { TRPCError } from "@trpc/server";
import { and, desc, eq, gte, inArray, isNull, like, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  candidatePlacementConsents,
  candidates,
  cvthequeProfiles,
  consentRecords,
  partnerNotifications,
  partnerSelections,
  placementCandidateProfiles,
  placementOrganizations,
} from "../../drizzle/schema";
import { cvthequeSummaryRequests, summaryDownloads } from "../../drizzle/cvthequeSummaryAccessSchema";
import {
  SUMMARY_ACCESS_LABELS,
  canRequestSummaryAccess,
  canTransitionSummaryAccess,
  candidateDownloadNotice,
  summaryDownloadBlocker,
  type SummaryAccessStatus,
} from "../../shared/cvthequeSummaryAccess";
import {
  AVAILABILITY_VALUES,
  CVTHEQUE_CONSENT_KIND,
  CVTHEQUE_CONSENT_VERSION,
  CVTHEQUE_CONTRACT_TYPES,
  CVTHEQUE_REVIEW_MONTHS,
  EDUCATION_LEVELS,
  PROFILE_VIEW_LIMIT_PER_DAY,
  SEARCH_LIMIT_PER_HOUR,
  SEARCH_PAGE_SIZE,
  VERIFICATION_LEVELS,
  WORK_AUTHORIZATION_VALUES,
  buildSearchText,
  canTransitionCvtheque,
  containsForbiddenPromise,
  normalizeContractTypes,
  parseContractTypes,
  parseList,
  parseVerificationLevels,
  searchTerms,
  toCleanList,
  type CvthequeState,
} from "../../shared/cvtheque";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { ensureCvthequeContractTypesColumn } from "../services/cvthequeSchemaGuard";
import { requireStrongAdmin } from "../services/adminStrongAuth";
import { requirePartnerPermission } from "../services/partnerPermissions";
import { countRecentEvents, recordPrivacyEvent } from "../services/privacyAudit";
import { adminLabel } from "../services/partnerProfiles";
import { requireValidAdminSession } from "./adminAuth";
import { verifyCandidateToken } from "./candidate";
import { approvedSummaryFile, getEmployerSession, submissionRecipientLabel } from "./placementPortal";
import { ensureSummaryAccessTables, recordSummaryDownload } from "../services/cvthequeSummaryAccessStore";
import { relayToAdmin, relayToCandidate } from "../services/recruitmentRelay";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

async function requireDb(): Promise<Db> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
  return db;
}

/** Une migration non appliquée ne doit jamais casser le reste du site. */
async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    // Colonne additive de la migration 0100 : ajoutée au premier usage si la base ne l'a pas encore.
    const db = await getDb();
    if (db) await ensureCvthequeContractTypesColumn(db);
    return await work();
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    const detail = error instanceof Error ? error.message : String(error);
    if (/ER_NO_SUCH_TABLE|doesn't exist/i.test(detail)) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "La CVthèque n’est pas encore activée : la migration 0082 doit être appliquée." });
    }
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Opération impossible pour le moment. Réessayez dans quelques instants." });
  }
}

const ipOf = (ctx: unknown): string | null => {
  const req = (ctx as { req?: { ip?: string; headers?: Record<string, string | string[] | undefined> } } | undefined)?.req;
  const forwarded = req?.headers?.["x-forwarded-for"];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return (first?.split(",")[0]?.trim() || req?.ip) ?? null;
};

const declaredSchema = z.object({
  jobTitle: z.string().trim().min(2).max(160),
  skills: z.string().trim().min(2).max(800),
  educationLevel: z.enum(EDUCATION_LEVELS).optional(),
  experienceYears: z.number().int().min(0).max(60).optional(),
  languages: z.string().trim().max(400).optional(),
  availability: z.enum(AVAILABILITY_VALUES).optional(),
  destinations: z.string().trim().max(400).optional(),
  residenceCountry: z.string().trim().max(120).optional(),
  workAuthorization: z.enum(WORK_AUTHORIZATION_VALUES).default("not_specified"),
  /** Types de contrat acceptés ; absent = valeur existante conservée, liste vide = préférence non déclarée. */
  contractTypes: z.array(z.enum(CVTHEQUE_CONTRACT_TYPES)).max(CVTHEQUE_CONTRACT_TYPES.length).optional(),
});

const contractTypesColumn = (types: readonly string[]) => {
  const clean = normalizeContractTypes(types);
  return clean.length ? JSON.stringify(clean) : null;
};

async function loadOwnProfile(db: Db, candidateId: number) {
  return (await db.select().from(placementCandidateProfiles)
    .where(and(eq(placementCandidateProfiles.candidateId, candidateId), isNull(placementCandidateProfiles.archivedAt)))
    .orderBy(desc(placementCandidateProfiles.id)).limit(1))[0];
}

async function placementConsentGranted(db: Db, candidateId: number): Promise<boolean> {
  const consent = (await db.select().from(candidatePlacementConsents).where(eq(candidatePlacementConsents.candidateId, candidateId)).limit(1))[0];
  return consent?.status === "granted";
}

/** Fiche présentée à un employeur : uniquement des informations professionnelles. Jamais de nom, nationalité, contact ni pièce. */
function toEmployerCard(row: { cp: typeof cvthequeProfiles.$inferSelect; profileCode: string; summary: string; sector: string | null }, options: { full: boolean; inSelection: boolean }) {
  const levels = parseVerificationLevels(row.cp.verificationLevels);
  return {
    cvthequeProfileId: row.cp.id,
    profileCode: row.profileCode,
    jobTitle: row.cp.jobTitle,
    sector: row.cp.sector ?? row.sector,
    skills: parseList(row.cp.skills),
    educationLevel: row.cp.educationLevel,
    experienceYears: row.cp.experienceYears,
    languages: parseList(row.cp.languages),
    availability: row.cp.availability,
    destinations: parseList(row.cp.destinations),
    residenceCountry: row.cp.residenceCountry,
    contractTypes: parseContractTypes(row.cp.contractTypes),
    workAuthorization: row.cp.workAuthorization,
    verification: levels,
    summary: options.full ? row.summary : row.summary.slice(0, 280),
    publishedAt: row.cp.publishedAt,
    inSelection: options.inSelection,
  };
}

export const visibleWhere = () => and(
  eq(cvthequeProfiles.visibilityState, "published"),
  eq(placementCandidateProfiles.summaryStatus, "approved"),
  isNull(placementCandidateProfiles.archivedAt),
  eq(candidatePlacementConsents.status, "granted"),
);

export const visibleSelect = (db: Db) => db
  .select({ cp: cvthequeProfiles, profileCode: placementCandidateProfiles.profileCode, summary: placementCandidateProfiles.summary, sector: placementCandidateProfiles.sector })
  .from(cvthequeProfiles)
  .innerJoin(placementCandidateProfiles, eq(placementCandidateProfiles.id, cvthequeProfiles.profileId))
  .innerJoin(candidatePlacementConsents, eq(candidatePlacementConsents.candidateId, cvthequeProfiles.candidateId));

const sessionSchema = z.string().min(20);
/** Seuil d'anonymat des listes de filtres. */
export const FACET_MIN_PROFILES = 3;
/** Secteur affiché sur la carte employeur : celui de la CVthèque, sinon celui de la fiche synthèse (même règle que toEmployerCard). */
const effectiveSector = sql<string | null>`coalesce(${cvthequeProfiles.sector}, ${placementCandidateProfiles.sector})`;
const employerSessionSchema = z.string().min(32);


/** Demandes de fiche synthèse par organisation et par jour : au-delà, c'est de l'aspiration, pas du recrutement. */
export const SUMMARY_REQUESTS_PER_DAY = 20;
/** Téléchargements de fiches synthèse par compte et par jour. */
export const SUMMARY_DOWNLOADS_PER_DAY = 40;

/** État courant d'une fiche CVthèque pour la remise de la fiche synthèse (consentements relus à chaque appel). */
async function summaryConditions(db: Db, cvthequeProfileId: number) {
  const row = (await db.select({ cp: cvthequeProfiles, profile: placementCandidateProfiles, consent: candidatePlacementConsents })
    .from(cvthequeProfiles)
    .innerJoin(placementCandidateProfiles, eq(placementCandidateProfiles.id, cvthequeProfiles.profileId))
    .leftJoin(candidatePlacementConsents, eq(candidatePlacementConsents.candidateId, cvthequeProfiles.candidateId))
    .where(eq(cvthequeProfiles.id, cvthequeProfileId)).limit(1))[0];
  if (!row) return null;
  const placementConsentGranted = row.consent?.status === "granted";
  const summaryApproved = row.profile.summaryStatus === "approved" && !row.profile.archivedAt;
  return {
    ...row,
    flags: {
      cvthequeVisible: row.cp.visibilityState === "published" && summaryApproved && placementConsentGranted,
      placementConsentGranted,
      pdfShareConsent: Boolean(row.consent?.pdfShareConsent),
      summaryApproved,
      hasValidatedPdf: Boolean(row.profile.summaryPdfKey),
    },
  };
}

async function notifyOrganization(db: Db, data: { organizationId: number; kind: string; title: string; message: string; relatedId: number }) {
  try {
    await db.insert(partnerNotifications).values({ recipientKind: "organization", organizationId: data.organizationId, candidateId: null, kind: data.kind, title: data.title.slice(0, 200), message: data.message.slice(0, 500), relatedType: "summary_request", relatedId: data.relatedId });
  } catch {
    // une notification manquée ne bloque jamais la décision
  }
}

export const cvthequeRouter = router({
  // ───────────────────────── Candidat : sa présence en CVthèque ─────────────────────────

  myState: publicProcedure.input(z.object({ candidateToken: z.string().min(20) })).query(({ input }) => guarded(async () => {
    const candidateId = verifyCandidateToken(input.candidateToken);
    const db = await requireDb();
    const profile = await loadOwnProfile(db, candidateId);
    const consentGranted = await placementConsentGranted(db, candidateId);
    const entry = profile ? (await db.select().from(cvthequeProfiles).where(eq(cvthequeProfiles.profileId, profile.id)).limit(1))[0] : undefined;
    return {
      consentVersion: CVTHEQUE_CONSENT_VERSION,
      eligibility: { hasProfile: Boolean(profile), placementConsentGranted: consentGranted, summaryApproved: profile?.summaryStatus === "approved" },
      entry: entry ? {
        visibilityState: entry.visibilityState as CvthequeState,
        jobTitle: entry.jobTitle ?? "",
        skills: parseList(entry.skills).join(", "),
        educationLevel: entry.educationLevel ?? "",
        experienceYears: entry.experienceYears,
        languages: parseList(entry.languages).join(", "),
        availability: entry.availability ?? "",
        destinations: parseList(entry.destinations).join(", "),
        residenceCountry: entry.residenceCountry ?? "",
        contractTypes: parseContractTypes(entry.contractTypes),
        workAuthorization: entry.workAuthorization,
        reviewNote: entry.visibilityState === "rejected" || entry.visibilityState === "draft" ? entry.reviewNote : null,
        publishedAt: entry.publishedAt,
        nextReviewAt: entry.nextReviewAt,
      } : null,
    };
  })),

  saveDeclared: publicProcedure.input(declaredSchema.extend({ candidateToken: z.string().min(20) })).mutation(({ input }) => guarded(async () => {
    const candidateId = verifyCandidateToken(input.candidateToken);
    const db = await requireDb();
    const profile = await loadOwnProfile(db, candidateId);
    if (!profile) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Votre fiche professionnelle doit d’abord être préparée par 3M après la validation de votre évaluation." });
    const skills = toCleanList(input.skills);
    const languages = toCleanList(input.languages);
    const destinations = toCleanList(input.destinations);
    if (containsForbiddenPromise([input.jobTitle, ...skills].join(" "))) throw new TRPCError({ code: "BAD_REQUEST", message: "Décrivez vos compétences sans formule de promesse (« garanti », « admissible »…)." });
    const values = {
      jobTitle: input.jobTitle,
      sector: profile.sector,
      skills: JSON.stringify(skills),
      educationLevel: input.educationLevel ?? null,
      experienceYears: input.experienceYears ?? null,
      languages: JSON.stringify(languages),
      availability: input.availability ?? null,
      destinations: JSON.stringify(destinations),
      residenceCountry: input.residenceCountry || null,
      workAuthorization: input.workAuthorization,
      ...(input.contractTypes ? { contractTypes: contractTypesColumn(input.contractTypes) } : {}),
      searchText: buildSearchText({ jobTitle: input.jobTitle, sector: profile.sector, skills, languages, destinations }),
    };
    const existing = (await db.select().from(cvthequeProfiles).where(eq(cvthequeProfiles.profileId, profile.id)).limit(1))[0];
    if (existing) {
      // Une modification d'une fiche publiée la remet en examen : ce que voient les employeurs a toujours été relu.
      const nextState: CvthequeState = existing.visibilityState === "published" ? "pending_review" : existing.visibilityState as CvthequeState;
      await db.update(cvthequeProfiles).set({ ...values, visibilityState: nextState, verificationLevels: existing.visibilityState === "published" ? null : existing.verificationLevels }).where(eq(cvthequeProfiles.id, existing.id));
      await recordPrivacyEvent(db, { actorType: "candidate", actorId: candidateId, action: "cvtheque.declared_updated", resourceType: "cvtheque_profile", resourceId: existing.id, details: existing.visibilityState === "published" ? "Fiche publiée remise en examen." : undefined, ip: ipOf(undefined) });
      return { state: nextState };
    }
    const created = await db.insert(cvthequeProfiles).values({ profileId: profile.id, candidateId, ...values });
    await recordPrivacyEvent(db, { actorType: "candidate", actorId: candidateId, action: "cvtheque.declared_created", resourceType: "cvtheque_profile", resourceId: Number((created as any)[0]?.insertId ?? 0) });
    return { state: "draft" as CvthequeState };
  })),

  requestPublication: publicProcedure.input(z.object({ candidateToken: z.string().min(20), consent: z.literal(true), consentVersion: z.string().min(3).max(32) })).mutation(({ input }) => guarded(async () => {
    const candidateId = verifyCandidateToken(input.candidateToken);
    const db = await requireDb();
    if (input.consentVersion !== CVTHEQUE_CONSENT_VERSION) throw new TRPCError({ code: "CONFLICT", message: "Le texte du consentement a changé : relisez-le avant de confirmer." });
    const profile = await loadOwnProfile(db, candidateId);
    if (!profile) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Votre fiche professionnelle n’est pas encore prête." });
    if (!(await placementConsentGranted(db, candidateId))) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Activez d’abord le partage anonymisé de votre profil." });
    const entry = (await db.select().from(cvthequeProfiles).where(eq(cvthequeProfiles.profileId, profile.id)).limit(1))[0];
    if (!entry || !entry.jobTitle || parseList(entry.skills).length === 0) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Renseignez au moins votre métier et vos compétences." });
    if (!canTransitionCvtheque(entry.visibilityState as CvthequeState, "pending_review")) throw new TRPCError({ code: "CONFLICT", message: "Votre fiche est déjà en cours d’examen ou publiée." });
    await db.update(cvthequeProfiles).set({ visibilityState: "pending_review", withdrawnAt: null }).where(eq(cvthequeProfiles.id, entry.id));
    await db.insert(consentRecords).values({ subjectType: "candidate", subjectId: candidateId, kind: CVTHEQUE_CONSENT_KIND, version: input.consentVersion, granted: true, source: "client_space" });
    await recordPrivacyEvent(db, { actorType: "candidate", actorId: candidateId, action: "cvtheque.publication_requested", resourceType: "cvtheque_profile", resourceId: entry.id });
    return { state: "pending_review" as CvthequeState };
  })),

  /** Retrait de la CVthèque : immédiat, distinct de la suppression du compte (qui suit la procédure de demande de droits). */
  withdraw: publicProcedure.input(z.object({ candidateToken: z.string().min(20) })).mutation(({ input }) => guarded(async () => {
    const candidateId = verifyCandidateToken(input.candidateToken);
    const db = await requireDb();
    const profile = await loadOwnProfile(db, candidateId);
    const entry = profile ? (await db.select().from(cvthequeProfiles).where(eq(cvthequeProfiles.profileId, profile.id)).limit(1))[0] : undefined;
    if (!entry) throw new TRPCError({ code: "NOT_FOUND", message: "Aucune fiche en CVthèque." });
    await db.update(cvthequeProfiles).set({ visibilityState: "withdrawn", withdrawnAt: new Date() }).where(eq(cvthequeProfiles.id, entry.id));
    await db.insert(consentRecords).values({ subjectType: "candidate", subjectId: candidateId, kind: CVTHEQUE_CONSENT_KIND, version: CVTHEQUE_CONSENT_VERSION, granted: false, source: "client_space" });
    await recordPrivacyEvent(db, { actorType: "candidate", actorId: candidateId, action: "cvtheque.withdrawn", resourceType: "cvtheque_profile", resourceId: entry.id });
    return { state: "withdrawn" as CvthequeState };
  })),

  // ───────────────────────── Administration : examen avant publication ─────────────────────────

  adminQueue: publicProcedure.input(z.object({ sessionToken: sessionSchema, state: z.enum(["pending_review", "published", "withdrawn", "rejected", "draft"]).optional() })).query(({ input }) => guarded(async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const rows = await db
      .select({ cp: cvthequeProfiles, fullName: candidates.fullName, profileCode: placementCandidateProfiles.profileCode, summaryStatus: placementCandidateProfiles.summaryStatus })
      .from(cvthequeProfiles)
      .innerJoin(placementCandidateProfiles, eq(placementCandidateProfiles.id, cvthequeProfiles.profileId))
      .innerJoin(candidates, eq(candidates.id, cvthequeProfiles.candidateId))
      .where(input.state ? eq(cvthequeProfiles.visibilityState, input.state) : sql`1=1`)
      .orderBy(desc(cvthequeProfiles.updatedAt)).limit(300);
    const candidateIds = rows.map((row) => row.cp.candidateId);
    const consents = candidateIds.length ? await db.select().from(candidatePlacementConsents).where(inArray(candidatePlacementConsents.candidateId, candidateIds)) : [];
    const consentByCandidate = new Map(consents.map((consent) => [consent.candidateId, consent.status === "granted"]));
    return rows.map(({ cp, fullName, profileCode, summaryStatus }) => ({
      id: cp.id,
      candidateId: cp.candidateId,
      candidateName: fullName,
      profileCode,
      visibilityState: cp.visibilityState as CvthequeState,
      jobTitle: cp.jobTitle,
      skills: parseList(cp.skills),
      educationLevel: cp.educationLevel,
      experienceYears: cp.experienceYears,
      languages: parseList(cp.languages),
      availability: cp.availability,
      destinations: parseList(cp.destinations),
      residenceCountry: cp.residenceCountry,
      contractTypes: parseContractTypes(cp.contractTypes),
      workAuthorization: cp.workAuthorization,
      verification: parseVerificationLevels(cp.verificationLevels),
      reviewNote: cp.reviewNote,
      publishedAt: cp.publishedAt,
      nextReviewAt: cp.nextReviewAt,
      placementConsentGranted: Boolean(consentByCandidate.get(cp.candidateId)),
      summaryApproved: summaryStatus === "approved",
      updatedAt: cp.updatedAt,
    }));
  })),

  adminReview: publicProcedure.input(z.object({
    sessionToken: sessionSchema,
    id: z.number().int().positive(),
    decision: z.enum(["publish", "reject", "request_changes", "unpublish"]),
    verification: z.object({ skills: z.enum(VERIFICATION_LEVELS), experience: z.enum(VERIFICATION_LEVELS), education: z.enum(VERIFICATION_LEVELS), languages: z.enum(VERIFICATION_LEVELS) }).optional(),
    note: z.string().trim().max(1500).optional(),
  })).mutation(({ input, ctx }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const entry = (await db.select().from(cvthequeProfiles).where(eq(cvthequeProfiles.id, input.id)).limit(1))[0];
    if (!entry) throw new TRPCError({ code: "NOT_FOUND", message: "Fiche introuvable." });
    const from = entry.visibilityState as CvthequeState;
    const target: CvthequeState = input.decision === "publish" ? "published" : input.decision === "reject" ? "rejected" : input.decision === "request_changes" ? "draft" : "withdrawn";
    if (!canTransitionCvtheque(from, target)) throw new TRPCError({ code: "CONFLICT", message: "Cette décision n’est pas possible depuis l’état actuel de la fiche." });
    if ((input.decision === "reject" || input.decision === "request_changes" || input.decision === "unpublish") && !input.note) throw new TRPCError({ code: "BAD_REQUEST", message: "Indiquez le motif : il est conservé dans l’historique." });
    const now = new Date();
    const changes: Partial<typeof cvthequeProfiles.$inferInsert> = { visibilityState: target, reviewedAt: now, reviewedByAdminId: admin.id, reviewNote: input.note ?? entry.reviewNote };
    if (input.decision === "publish") {
      await requireStrongAdmin(admin);
      const profile = (await db.select().from(placementCandidateProfiles).where(eq(placementCandidateProfiles.id, entry.profileId)).limit(1))[0];
      if (!profile || profile.summaryStatus !== "approved" || profile.archivedAt) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le résumé de la fiche professionnelle doit d’abord être approuvé." });
      if (!(await placementConsentGranted(db, entry.candidateId))) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le candidat n’a pas autorisé le partage de son profil." });
      const consentRow = (await db.select().from(consentRecords).where(and(eq(consentRecords.subjectType, "candidate"), eq(consentRecords.subjectId, entry.candidateId), eq(consentRecords.kind, CVTHEQUE_CONSENT_KIND))).orderBy(desc(consentRecords.id)).limit(1))[0];
      if (!consentRow?.granted) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le candidat n’a pas donné son consentement à la diffusion en CVthèque." });
      changes.publishedAt = now;
      changes.withdrawnAt = null;
      changes.nextReviewAt = new Date(now.getFullYear(), now.getMonth() + CVTHEQUE_REVIEW_MONTHS, now.getDate());
      if (input.verification) changes.verificationLevels = JSON.stringify(input.verification);
    }
    if (input.decision === "unpublish") changes.withdrawnAt = now;
    await db.update(cvthequeProfiles).set(changes).where(eq(cvthequeProfiles.id, entry.id));
    await recordPrivacyEvent(db, { actorType: "admin", actorId: admin.id, actorLabel: adminLabel(admin), action: `cvtheque.review_${input.decision}`, resourceType: "cvtheque_profile", resourceId: entry.id, details: input.note?.slice(0, 200), ip: ipOf(ctx) });
    return { state: target };
  })),

  /**
   * 3M renseigne ou corrige les types de contrat acceptés (ex. : préférence recueillie par téléphone ou WhatsApp).
   * Information déclarative, sans effet sur l'état de publication : l'administrateur est lui-même le relecteur.
   */
  adminSetContractTypes: publicProcedure.input(z.object({
    sessionToken: sessionSchema,
    id: z.number().int().positive(),
    contractTypes: z.array(z.enum(CVTHEQUE_CONTRACT_TYPES)).max(CVTHEQUE_CONTRACT_TYPES.length),
  })).mutation(({ input, ctx }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const entry = (await db.select({ id: cvthequeProfiles.id }).from(cvthequeProfiles).where(eq(cvthequeProfiles.id, input.id)).limit(1))[0];
    if (!entry) throw new TRPCError({ code: "NOT_FOUND", message: "Fiche introuvable." });
    const value = contractTypesColumn(input.contractTypes);
    await db.update(cvthequeProfiles).set({ contractTypes: value }).where(eq(cvthequeProfiles.id, entry.id));
    await recordPrivacyEvent(db, { actorType: "admin", actorId: admin.id, actorLabel: adminLabel(admin), action: "cvtheque.contract_types_set", resourceType: "cvtheque_profile", resourceId: entry.id, details: `contrats=${normalizeContractTypes(input.contractTypes).join(",") || "non précisé"}`, ip: ipOf(ctx) });
    return { contractTypes: parseContractTypes(value) };
  })),

  // ───────────────────────── Employeur : recherche et sélection ─────────────────────────

  search: publicProcedure.input(z.object({
    sessionToken: employerSessionSchema,
    q: z.string().trim().max(120).optional(),
    jobTitle: z.string().trim().max(160).optional(),
    sector: z.string().trim().max(160).optional(),
    experienceMin: z.number().int().min(0).max(60).optional(),
    availability: z.enum(AVAILABILITY_VALUES).optional(),
    residenceCountry: z.string().trim().max(120).optional(),
    destination: z.string().trim().max(120).optional(),
    workAuthorization: z.enum(WORK_AUTHORIZATION_VALUES).optional(),
    educationLevels: z.array(z.enum(EDUCATION_LEVELS)).max(6).optional(),
    contractTypes: z.array(z.enum(CVTHEQUE_CONTRACT_TYPES)).max(CVTHEQUE_CONTRACT_TYPES.length).optional(),
    /** Par défaut, une fiche sans préférence déclarée reste proposée (signalée « non précisé ») : l'employeur peut l'exclure. */
    includeUnspecifiedContract: z.boolean().optional(),
    page: z.number().int().min(1).max(50).default(1),
  })).query(({ input, ctx }) => guarded(async () => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    await requirePartnerPermission(db, account, "viewCvtheque");
    if (await countRecentEvents(db, "employer", account.id, "cvtheque.search", 3_600_000) >= SEARCH_LIMIT_PER_HOUR) {
      await recordPrivacyEvent(db, { actorType: "employer", actorId: account.id, organizationId: organization.id, action: "cvtheque.search_throttled", outcome: "denied" });
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Trop de recherches en peu de temps. Réessayez dans une heure." });
    }
    const conditions = [visibleWhere()];
    for (const term of searchTerms(input.q)) conditions.push(like(cvthequeProfiles.searchText, `%${term}%`));
    // Poste et secteur : filtres explicites, en plus des mots-clés (un poste « Soudeur » ne doit pas remonter un « aide-soudeur » par la seule compétence).
    if (input.jobTitle) conditions.push(like(cvthequeProfiles.jobTitle, `%${input.jobTitle.replace(/["\\%_]/g, "")}%`));
    if (input.sector) conditions.push(like(effectiveSector, `%${input.sector.replace(/["\\%_]/g, "")}%`));
    if (input.experienceMin !== undefined) conditions.push(gte(cvthequeProfiles.experienceYears, input.experienceMin));
    if (input.availability) conditions.push(eq(cvthequeProfiles.availability, input.availability));
    if (input.residenceCountry) conditions.push(like(cvthequeProfiles.residenceCountry, `%${input.residenceCountry}%`));
    if (input.destination) conditions.push(like(cvthequeProfiles.destinations, `%${input.destination.replace(/["\\%_]/g, "")}%`));
    if (input.workAuthorization) conditions.push(eq(cvthequeProfiles.workAuthorization, input.workAuthorization));
    // Le diplôme n'est JAMAIS obligatoire : le filtre n'existe que si l'employeur le choisit explicitement.
    if (input.educationLevels?.length) conditions.push(inArray(cvthequeProfiles.educationLevel, input.educationLevels));
    // Type de contrat : la fiche accepte AU MOINS un des types cochés (valeurs d'une liste fermée, entre guillemets JSON).
    if (input.contractTypes?.length) {
      const accepted = normalizeContractTypes(input.contractTypes).map((type) => like(cvthequeProfiles.contractTypes, `%"${type}"%`));
      if (input.includeUnspecifiedContract !== false) accepted.push(isNull(cvthequeProfiles.contractTypes), eq(cvthequeProfiles.contractTypes, "[]"));
      conditions.push(or(...accepted)!);
    }
    const where = and(...conditions);
    const [{ total = 0 } = { total: 0 }] = await db.select({ total: sql<number>`count(*)` })
      .from(cvthequeProfiles)
      .innerJoin(placementCandidateProfiles, eq(placementCandidateProfiles.id, cvthequeProfiles.profileId))
      .innerJoin(candidatePlacementConsents, eq(candidatePlacementConsents.candidateId, cvthequeProfiles.candidateId))
      .where(where);
    const rows = await visibleSelect(db).where(where).orderBy(desc(cvthequeProfiles.publishedAt)).limit(SEARCH_PAGE_SIZE).offset((input.page - 1) * SEARCH_PAGE_SIZE);
    const ids = rows.map((row) => row.cp.id);
    const selected = ids.length ? await db.select({ id: partnerSelections.cvthequeProfileId }).from(partnerSelections).where(and(eq(partnerSelections.accountId, account.id), inArray(partnerSelections.cvthequeProfileId, ids))) : [];
    const selectedIds = new Set(selected.map((row) => row.id));
    // Seuls les critères utilisés sont journalisés (jamais le contenu des fiches).
    await recordPrivacyEvent(db, { actorType: "employer", actorId: account.id, actorLabel: account.fullName, organizationId: organization.id, action: "cvtheque.search", resourceType: "cvtheque", details: `filtres=${Object.keys(input).filter((key) => !["sessionToken", "page"].includes(key) && (input as Record<string, unknown>)[key] !== undefined).join(",") || "aucun"}; résultats=${Number(total)}`, ip: ipOf(ctx) });
    return { total: Number(total), page: input.page, pageSize: SEARCH_PAGE_SIZE, items: rows.map((row) => toEmployerCard(row, { full: false, inSelection: selectedIds.has(row.cp.id) })) };
  })),

  /** Secteurs réellement présents parmi les fiches visibles : la liste du filtre « Secteur » ne propose jamais un secteur vide. */
  searchFacets: publicProcedure.input(z.object({ sessionToken: employerSessionSchema })).query(({ input }) => guarded(async () => {
    const { db, account } = await getEmployerSession(input.sessionToken);
    await requirePartnerPermission(db, account, "viewCvtheque");
    const rows = await db.select({ sector: effectiveSector, n: sql<number>`count(*)` })
      .from(cvthequeProfiles)
      .innerJoin(placementCandidateProfiles, eq(placementCandidateProfiles.id, cvthequeProfiles.profileId))
      .innerJoin(candidatePlacementConsents, eq(candidatePlacementConsents.candidateId, cvthequeProfiles.candidateId))
      .where(visibleWhere())
      .groupBy(effectiveSector)
      .limit(100);
    // Un secteur porté par moins de 3 fiches n'est pas listé : il pourrait suffire à reconnaître une personne.
    return {
      sectors: rows
        .filter((row) => row.sector && row.sector.trim() && Number(row.n) >= FACET_MIN_PROFILES)
        .map((row) => ({ value: row.sector!.trim(), count: Number(row.n) }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, "fr")),
    };
  })),

  getProfile: publicProcedure.input(z.object({ sessionToken: employerSessionSchema, profileCode: z.string().trim().min(4).max(48) })).query(({ input, ctx }) => guarded(async () => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    await requirePartnerPermission(db, account, "viewCvtheque");
    if (await countRecentEvents(db, "employer", account.id, "cvtheque.profile_viewed", 86_400_000) >= PROFILE_VIEW_LIMIT_PER_DAY) {
      await recordPrivacyEvent(db, { actorType: "employer", actorId: account.id, organizationId: organization.id, action: "cvtheque.view_throttled", outcome: "denied" });
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Limite quotidienne de consultation de fiches atteinte." });
    }
    const row = (await visibleSelect(db).where(and(visibleWhere(), eq(placementCandidateProfiles.profileCode, input.profileCode))).limit(1))[0];
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Cette fiche n’est pas (ou plus) disponible." });
    const inSelection = Boolean((await db.select({ id: partnerSelections.id }).from(partnerSelections).where(and(eq(partnerSelections.accountId, account.id), eq(partnerSelections.cvthequeProfileId, row.cp.id))).limit(1))[0]);
    await recordPrivacyEvent(db, { actorType: "employer", actorId: account.id, actorLabel: account.fullName, organizationId: organization.id, action: "cvtheque.profile_viewed", resourceType: "cvtheque_profile", resourceId: row.cp.id, ip: ipOf(ctx) });
    return toEmployerCard(row, { full: true, inSelection });
  })),

  selectionList: publicProcedure.input(z.object({ sessionToken: employerSessionSchema })).query(({ input }) => guarded(async () => {
    const { db, account } = await getEmployerSession(input.sessionToken);
    await requirePartnerPermission(db, account, "viewCvtheque");
    const picks = await db.select().from(partnerSelections).where(eq(partnerSelections.accountId, account.id)).orderBy(desc(partnerSelections.createdAt)).limit(200);
    if (!picks.length) return [];
    const rows = await visibleSelect(db).where(and(visibleWhere(), inArray(cvthequeProfiles.id, picks.map((pick) => pick.cvthequeProfileId))));
    const noteById = new Map(picks.map((pick) => [pick.cvthequeProfileId, pick.note]));
    // Une fiche retirée de la CVthèque disparaît de la sélection (elle n'est plus visible), sans que l'employeur reçoive d'explication nominative.
    return rows.map((row) => ({ ...toEmployerCard(row, { full: false, inSelection: true }), note: noteById.get(row.cp.id) ?? null }));
  })),

  selectionAdd: publicProcedure.input(z.object({ sessionToken: employerSessionSchema, profileCode: z.string().trim().min(4).max(48), note: z.string().trim().max(1000).optional() })).mutation(({ input }) => guarded(async () => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    await requirePartnerPermission(db, account, "viewCvtheque");
    const row = (await visibleSelect(db).where(and(visibleWhere(), eq(placementCandidateProfiles.profileCode, input.profileCode))).limit(1))[0];
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Cette fiche n’est pas (ou plus) disponible." });
    const existing = (await db.select({ id: partnerSelections.id }).from(partnerSelections).where(and(eq(partnerSelections.accountId, account.id), eq(partnerSelections.cvthequeProfileId, row.cp.id))).limit(1))[0];
    if (existing) await db.update(partnerSelections).set({ note: input.note ?? null }).where(eq(partnerSelections.id, existing.id));
    else await db.insert(partnerSelections).values({ organizationId: organization.id, accountId: account.id, cvthequeProfileId: row.cp.id, note: input.note ?? null });
    await recordPrivacyEvent(db, { actorType: "employer", actorId: account.id, actorLabel: account.fullName, organizationId: organization.id, action: "cvtheque.selection_added", resourceType: "cvtheque_profile", resourceId: row.cp.id });
    return { ok: true as const };
  })),

  selectionRemove: publicProcedure.input(z.object({ sessionToken: employerSessionSchema, profileCode: z.string().trim().min(4).max(48) })).mutation(({ input }) => guarded(async () => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    const profile = (await db.select({ id: cvthequeProfiles.id }).from(cvthequeProfiles).innerJoin(placementCandidateProfiles, eq(placementCandidateProfiles.id, cvthequeProfiles.profileId)).where(eq(placementCandidateProfiles.profileCode, input.profileCode)).limit(1))[0];
    if (profile) {
      await db.delete(partnerSelections).where(and(eq(partnerSelections.accountId, account.id), eq(partnerSelections.cvthequeProfileId, profile.id)));
      await recordPrivacyEvent(db, { actorType: "employer", actorId: account.id, actorLabel: account.fullName, organizationId: organization.id, action: "cvtheque.selection_removed", resourceType: "cvtheque_profile", resourceId: profile.id });
    }
    return { ok: true as const };
  })),
  // ───────────────────────── Fiche synthèse : demande du recruteur, autorisation 3M, téléchargement tracé ─────────────────────────

  /** Demandes de l'organisation : statut par référence de fiche (le motif d'un refus n'est jamais montré au recruteur). */
  summaryAccessList: publicProcedure.input(z.object({ sessionToken: employerSessionSchema })).query(({ input }) => guarded(async () => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    await requirePartnerPermission(db, account, "viewCvtheque");
    await ensureSummaryAccessTables(db);
    const rows = await db.select({ status: cvthequeSummaryRequests.status, profileCode: placementCandidateProfiles.profileCode, updatedAt: cvthequeSummaryRequests.updatedAt })
      .from(cvthequeSummaryRequests)
      .innerJoin(placementCandidateProfiles, eq(placementCandidateProfiles.id, cvthequeSummaryRequests.profileId))
      .where(eq(cvthequeSummaryRequests.organizationId, organization.id))
      .orderBy(desc(cvthequeSummaryRequests.updatedAt)).limit(500);
    return rows.map((row) => ({ profileCode: row.profileCode, status: row.status as SummaryAccessStatus, label: SUMMARY_ACCESS_LABELS[row.status as SummaryAccessStatus]?.employer ?? row.status, updatedAt: row.updatedAt }));
  })),

  summaryRequest: publicProcedure.input(z.object({ sessionToken: employerSessionSchema, profileCode: z.string().trim().min(4).max(48), message: z.string().trim().max(1000).optional() })).mutation(({ input, ctx }) => guarded(async () => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    await requirePartnerPermission(db, account, "viewCvtheque");
    await ensureSummaryAccessTables(db);
    const row = (await visibleSelect(db).where(and(visibleWhere(), eq(placementCandidateProfiles.profileCode, input.profileCode))).limit(1))[0];
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Cette fiche n’est pas (ou plus) disponible." });
    if (input.message && containsForbiddenPromise(input.message)) throw new TRPCError({ code: "BAD_REQUEST", message: "Décrivez le poste sans formule de promesse." });
    const existing = (await db.select().from(cvthequeSummaryRequests).where(and(eq(cvthequeSummaryRequests.cvthequeProfileId, row.cp.id), eq(cvthequeSummaryRequests.organizationId, organization.id))).limit(1))[0];
    if (existing && !canRequestSummaryAccess(existing.status as SummaryAccessStatus)) return { status: existing.status as SummaryAccessStatus };
    if (await countRecentEvents(db, "employer", account.id, "cvtheque.summary_requested", 86_400_000) >= SUMMARY_REQUESTS_PER_DAY) {
      await recordPrivacyEvent(db, { actorType: "employer", actorId: account.id, organizationId: organization.id, action: "cvtheque.summary_request_throttled", outcome: "denied" });
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Nombre maximal de demandes de fiches atteint pour aujourd’hui." });
    }
    const values = { requestedByAccountId: account.id, requestedByName: account.fullName, requestMessage: input.message ?? null, status: "pending", reviewNote: null, reviewedAt: null, reviewedByAdminId: null, reviewedByName: null };
    let requestId: number;
    if (existing) {
      await db.update(cvthequeSummaryRequests).set(values).where(eq(cvthequeSummaryRequests.id, existing.id));
      requestId = existing.id;
    } else {
      const created = await db.insert(cvthequeSummaryRequests).values({ cvthequeProfileId: row.cp.id, profileId: row.cp.profileId, candidateId: row.cp.candidateId, organizationId: organization.id, ...values });
      requestId = Number((created as any)[0]?.insertId ?? 0);
    }
    await recordPrivacyEvent(db, { actorType: "employer", actorId: account.id, actorLabel: account.fullName, organizationId: organization.id, action: "cvtheque.summary_requested", resourceType: "cvtheque_profile", resourceId: row.cp.id, ip: ipOf(ctx) });
    // Jamais de nom de candidat dans le signal : la référence suffit à l'équipe.
    await relayToAdmin(db, { title: "Demande de fiche synthèse (CVthèque)", message: `${organization.legalName} demande la fiche synthèse du profil ${row.profileCode}. À autoriser ou refuser dans CVthèque → Demandes de fiches synthèse.`, relatedId: `summary_request:${requestId}` });
    return { status: "pending" as SummaryAccessStatus };
  })),

  /** Téléchargement autorisé : conditions relues à chaque fois, trace (qui, quand, langue), candidat prévenu au premier téléchargement de l'organisation. */
  summaryDownload: publicProcedure.input(z.object({ sessionToken: employerSessionSchema, profileCode: z.string().trim().min(4).max(48), locale: z.enum(["fr", "en"]).optional() })).mutation(({ input, ctx }) => guarded(async () => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    await requirePartnerPermission(db, account, "viewCvtheque");
    await ensureSummaryAccessTables(db);
    const request = (await db.select({ request: cvthequeSummaryRequests }).from(cvthequeSummaryRequests)
      .innerJoin(placementCandidateProfiles, eq(placementCandidateProfiles.id, cvthequeSummaryRequests.profileId))
      .where(and(eq(placementCandidateProfiles.profileCode, input.profileCode), eq(cvthequeSummaryRequests.organizationId, organization.id))).limit(1))[0]?.request;
    const state = request ? await summaryConditions(db, request.cvthequeProfileId) : null;
    const blocker = summaryDownloadBlocker({ requestStatus: request?.status as SummaryAccessStatus | undefined, ...(state?.flags ?? { cvthequeVisible: false, placementConsentGranted: false, pdfShareConsent: false, summaryApproved: false, hasValidatedPdf: false }) });
    if (blocker || !request || !state) {
      await recordPrivacyEvent(db, { actorType: "employer", actorId: account.id, organizationId: organization.id, action: "cvtheque.summary_download_denied", resourceType: "cvtheque_profile", resourceId: request?.cvthequeProfileId ?? null, outcome: "denied" });
      throw new TRPCError({ code: "FORBIDDEN", message: blocker ?? "La fiche synthèse n’est remise qu’après autorisation de 3M." });
    }
    if (await countRecentEvents(db, "employer", account.id, "cvtheque.summary_downloaded", 86_400_000) >= SUMMARY_DOWNLOADS_PER_DAY) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Limite quotidienne de téléchargements atteinte." });
    }
    const file = await approvedSummaryFile(db, state.profile, input.locale);
    await recordSummaryDownload(db, { profileId: state.profile.id, candidateId: state.profile.candidateId, organizationId: organization.id, accountId: account.id, accountName: account.fullName, source: "cvtheque", requestId: request.id, locale: input.locale });
    await recordPrivacyEvent(db, { actorType: "employer", actorId: account.id, actorLabel: account.fullName, organizationId: organization.id, action: "cvtheque.summary_downloaded", resourceType: "cvtheque_profile", resourceId: request.cvthequeProfileId, details: `langue=${input.locale ?? "fr"}`, ip: ipOf(ctx) });
    if (!request.candidateNotifiedAt) {
      const notice = candidateDownloadNotice(submissionRecipientLabel(organization), state.profile.profileCode);
      const notified = await relayToCandidate(db, { candidateId: state.profile.candidateId, type: "placement_summary_downloaded", title: notice.title, body: notice.body, reference: state.profile.profileCode });
      if (notified) await db.update(cvthequeSummaryRequests).set({ candidateNotifiedAt: new Date() }).where(eq(cvthequeSummaryRequests.id, request.id));
    }
    return file;
  })),

  adminSummaryRequests: publicProcedure.input(z.object({ sessionToken: sessionSchema })).query(({ input }) => guarded(async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    await ensureSummaryAccessTables(db);
    const rows = await db.select({ request: cvthequeSummaryRequests, organizationName: placementOrganizations.legalName, organizationCountry: placementOrganizations.country, candidateName: candidates.fullName, profileCode: placementCandidateProfiles.profileCode })
      .from(cvthequeSummaryRequests)
      .innerJoin(placementOrganizations, eq(placementOrganizations.id, cvthequeSummaryRequests.organizationId))
      .innerJoin(placementCandidateProfiles, eq(placementCandidateProfiles.id, cvthequeSummaryRequests.profileId))
      .innerJoin(candidates, eq(candidates.id, cvthequeSummaryRequests.candidateId))
      .orderBy(sql`case when ${cvthequeSummaryRequests.status} = 'pending' then 0 else 1 end`, desc(cvthequeSummaryRequests.updatedAt)).limit(300);
    const requestIds = rows.map((row) => row.request.id);
    const downloads = requestIds.length ? await db.select().from(summaryDownloads).where(inArray(summaryDownloads.requestId, requestIds)).orderBy(desc(summaryDownloads.createdAt)).limit(2000) : [];
    const downloadsByRequest = new Map<number, typeof downloads>();
    for (const download of downloads) {
      const list = downloadsByRequest.get(download.requestId!) ?? [];
      list.push(download);
      downloadsByRequest.set(download.requestId!, list);
    }
    return Promise.all(rows.map(async (row) => {
      const state = await summaryConditions(db, row.request.cvthequeProfileId);
      const list = downloadsByRequest.get(row.request.id) ?? [];
      return {
        id: row.request.id,
        status: row.request.status as SummaryAccessStatus,
        profileCode: row.profileCode,
        candidateId: row.request.candidateId,
        candidateName: row.candidateName,
        organizationName: row.organizationName,
        organizationCountry: row.organizationCountry,
        requestedByName: row.request.requestedByName,
        requestMessage: row.request.requestMessage,
        reviewNote: row.request.reviewNote,
        reviewedByName: row.request.reviewedByName,
        reviewedAt: row.request.reviewedAt,
        createdAt: row.request.createdAt,
        updatedAt: row.request.updatedAt,
        candidateNotifiedAt: row.request.candidateNotifiedAt,
        flags: state?.flags ?? { cvthequeVisible: false, placementConsentGranted: false, pdfShareConsent: false, summaryApproved: false, hasValidatedPdf: false },
        downloadCount: list.length,
        downloads: list.slice(0, 10).map((download) => ({ id: download.id, accountName: download.accountName, locale: download.locale, createdAt: download.createdAt })),
      };
    }));
  })),

  adminReviewSummaryRequest: publicProcedure.input(z.object({ sessionToken: sessionSchema, id: z.number().int().positive(), decision: z.enum(["approve", "reject", "revoke"]), note: z.string().trim().max(1500).optional() })).mutation(({ input, ctx }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    await ensureSummaryAccessTables(db);
    const request = (await db.select().from(cvthequeSummaryRequests).where(eq(cvthequeSummaryRequests.id, input.id)).limit(1))[0];
    if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "Demande introuvable." });
    const target: SummaryAccessStatus = input.decision === "approve" ? "approved" : input.decision === "reject" ? "rejected" : "revoked";
    if (!canTransitionSummaryAccess(request.status as SummaryAccessStatus, target)) throw new TRPCError({ code: "CONFLICT", message: "Cette décision n’est pas possible depuis l’état actuel de la demande." });
    if (input.decision !== "approve" && !input.note) throw new TRPCError({ code: "BAD_REQUEST", message: "Indiquez le motif : il est conservé dans l’historique (il n’est pas montré au recruteur)." });
    if (input.decision === "approve") {
      // La fiche synthèse identifie davantage que la CVthèque (prénom + initiale, portrait) : même exigence que la publication.
      await requireStrongAdmin(admin);
      const state = await summaryConditions(db, request.cvthequeProfileId);
      const blocker = summaryDownloadBlocker({ requestStatus: "approved", ...(state?.flags ?? { cvthequeVisible: false, placementConsentGranted: false, pdfShareConsent: false, summaryApproved: false, hasValidatedPdf: false }) });
      if (blocker) throw new TRPCError({ code: "PRECONDITION_FAILED", message: blocker });
    }
    await db.update(cvthequeSummaryRequests).set({ status: target, reviewNote: input.note ?? request.reviewNote, reviewedAt: new Date(), reviewedByAdminId: admin.id, reviewedByName: adminLabel(admin) }).where(eq(cvthequeSummaryRequests.id, request.id));
    await recordPrivacyEvent(db, { actorType: "admin", actorId: admin.id, actorLabel: adminLabel(admin), organizationId: request.organizationId, action: `cvtheque.summary_${input.decision}`, resourceType: "cvtheque_profile", resourceId: request.cvthequeProfileId, details: input.note?.slice(0, 200), ip: ipOf(ctx) });
    const message = target === "approved"
      ? "3M a autorisé la remise d’une fiche synthèse demandée depuis la CVthèque. Vous pouvez la télécharger depuis la fiche du profil. Les coordonnées du candidat n’y figurent pas : contactez 3M pour la suite."
      : target === "rejected" ? "3M n’a pas donné suite à une demande de fiche synthèse. Contactez 3M si vous souhaitez en parler." : "3M a retiré l’accès à une fiche synthèse.";
    await notifyOrganization(db, { organizationId: request.organizationId, kind: `summary_${target}`, title: target === "approved" ? "Fiche synthèse autorisée" : target === "rejected" ? "Demande de fiche synthèse" : "Accès à une fiche synthèse retiré", message, relatedId: request.id });
    return { status: target };
  })),
});
