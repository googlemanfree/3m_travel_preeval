import { TRPCError } from "@trpc/server";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, like, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { adminNotifications, candidates, clientDocuments, clientNotifications, evaluations, placementOrganizations } from "../../drizzle/schema";
import { jobApplicationEvents, jobApplications, jobOfferReports, jobOffers } from "../../drizzle/jobOffersSchema";
import {
  CONTRACT_TYPES,
  JOB_APPLICATION_STATUSES,
  JOB_CONSENT_VERSION,
  JOB_OFFER_STATUSES,
  JOB_STATUS_CLIENT_NEXT,
  JOB_STATUS_LABELS,
  MAX_ACTIVE_JOB_APPLICATIONS,
  REJECTION_CODES,
  REPORT_REASONS,
  SALARY_PERIODS,
  TERMINAL_JOB_STATUSES,
  VISA_SPONSORSHIPS,
  isJobStatusChangeAllowed,
  isOfferOpen,
  jobOfferPublishBlockers,
  precheckOffer,
  reportSuspendsOffer,
  type JobApplicationStatus,
} from "../../shared/jobOffers";
import { WORLD_COUNTRY_ROWS } from "../../shared/worldCountries";
import { DIRECT_APPLICATION_CONSENT_VERSION, JOB_OFFER_CAMPAIGN_PREFIX, countryNameFr, toPublicJobOffer } from "../../shared/publicJobOffers";
import { normalizeDestination } from "../../shared/dataCoherence";
import { jobOfferAnswersSummary, jobOfferQuestionIssues, publicJobOfferQuestions, validateJobOfferAnswers, type JobOfferQuestion } from "../../shared/jobOfferQuestions";
import { offerQuestionsInput } from "./jobOfferQuestionsInput";
import { loadAnswersByApplication, loadAnswersByEvaluation, loadOfferQuestions, loadOfferQuestionsStrict, saveOfferAnswers, saveOfferQuestions } from "../services/jobOfferQuestionsStore";
import { notifyOwner } from "../_core/notification";
import { logger } from "../_core/logger";
import { sendEvaluationReceptionEmail } from "../emailService";
import { generateDossierCode } from "../utils/generateDossierCode";
import { openStructuredEvaluation } from "../services/structuredEvaluationPipeline";
import { triggerBilanAuto } from "../services/bilanAuto/runtime";
import { getPublicJobOffer, refreshPublicJobOffers, refreshPublicJobOffersIfStale } from "../services/jobOffersSnapshot";
import { createEvaluationUploadToken, evaluationSubmissionGuard } from "./evaluation";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { adminLabel } from "../services/partnerProfiles";
import { recordPrivacyEvent } from "../services/privacyAudit";
import { requireValidAdminSession } from "./adminAuth";
import { candidateProcedure } from "./candidate";
import { evaluationEmailMatches } from "../services/evaluationEmail";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const WORLD_CODES = new Set(WORLD_COUNTRY_ROWS.map((row) => row[0]));

async function requireDb(): Promise<Db> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  return db;
}

async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    const detail = error instanceof Error ? error.message : String(error);
    if (/ER_NO_SUCH_TABLE|doesn't exist/i.test(detail)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Les offres d'emploi ne sont pas encore activées : la migration 0089 doit être appliquée." });
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Opération impossible pour le moment. Réessayez dans quelques instants." });
  }
}

const session = z.string().min(1).max(512);
const countryCode = z.string().trim().length(2).transform((value) => value.toUpperCase()).refine((value) => WORLD_CODES.has(value), "Pays inconnu.");
const text = (max: number) => z.string().trim().max(max).nullish().transform((value) => (value ? value : null));
const optionalDay = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullish().transform((value) => (value ? value : null));
const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null);
const money = z.number().min(0).max(100_000_000).nullish().transform((value) => (value === null || value === undefined ? null : value.toFixed(2)));

async function audit(db: Db, admin: { id: number; email?: string | null }, action: string, resourceId: string | number, details: string) {
  await recordPrivacyEvent(db, { actorType: "admin", actorId: admin.id, actorLabel: adminLabel(admin), action, resourceType: "job_offer", resourceId, details: details.slice(0, 300) });
}

/** Profil minimal pour l'employeur et pour le pré-contrôle : jamais de nom, de coordonnées ni de photo. */
async function loadMinimalProfile(db: Db, candidate: { id: number; email?: string | null }) {
  const [byId] = await db.select().from(evaluations).where(eq(evaluations.candidateId, candidate.id)).orderBy(desc(evaluations.createdAt)).limit(1);
  const row = byId ?? (candidate.email ? (await db.select().from(evaluations).where(evaluationEmailMatches(candidate.email)).orderBy(desc(evaluations.createdAt)).limit(1))[0] : undefined);
  return {
    jobTitle: row?.currentJobTitle ?? null,
    yearsOfExperience: row?.yearsOfExperience ?? null,
    educationLevel: row?.educationLevel ?? null,
    industrySector: row?.industrySector ?? null,
    frenchLevel: row?.frenchLevel ?? null,
    englishLevel: row?.englishLevel ?? null,
  };
}

const offerView = (offer: typeof jobOffers.$inferSelect) => ({
  id: offer.id,
  reference: offer.reference,
  title: offer.title,
  employer: offer.hideEmployerName || !offer.employerName ? "Employeur vérifié par l'agence" : offer.employerName,
  countryCode: offer.countryCode,
  city: offer.city,
  contractType: offer.contractType,
  contractMonths: offer.contractMonths,
  visaSponsorship: offer.visaSponsorship,
  salary: offer.salaryVisible && offer.salaryMin ? { min: offer.salaryMin, max: offer.salaryMax, currency: offer.salaryCurrency, period: offer.salaryPeriod } : null,
  benefits: offer.benefits,
  languages: offer.languagesJson ?? [],
  diplomas: offer.diplomasJson ?? [],
  experienceMinYears: offer.experienceMinYears,
  startDate: offer.startDate,
  startFlexible: offer.startFlexible,
  positionsCount: offer.positionsCount,
  applicationDeadline: offer.applicationDeadline,
  description: offer.description,
  requirements: offer.requirements,
});

/** Réponses du candidat : identifiant de question → texte. */
const answersInput = z.record(z.string().max(24), z.string().max(1500)).optional();

/** Vérifie les réponses aux questions de l'offre ; une question obligatoire sans réponse bloque l'envoi avec un message clair. */
async function checkedAnswers(db: Db, offerId: number, raw: Record<string, string> | undefined) {
  let questions: JobOfferQuestion[] = [];
  try {
    questions = await loadOfferQuestionsStrict(db, offerId);
  } catch (error) {
    logger.warn("job_offers.questions_unavailable", { offerId, error: error instanceof Error ? error.message : String(error) });
    return [];
  }
  const { answers, errors } = validateJobOfferAnswers(questions, raw);
  if (errors.length > 0) throw new TRPCError({ code: "BAD_REQUEST", message: errors.join(" ") });
  return answers;
}

const offerInput = z.object({
  sessionToken: session,
  id: z.number().int().positive().optional(),
  organizationId: z.number().int().positive().nullish().transform((value) => value ?? null),
  employerName: text(255),
  hideEmployerName: z.boolean(),
  title: z.string().trim().min(3).max(255),
  countryCode,
  city: text(120),
  domainId: text(40),
  programRef: text(80),
  visaSponsorship: z.enum(VISA_SPONSORSHIPS),
  contractType: z.enum(CONTRACT_TYPES),
  contractMonths: z.number().int().min(1).max(120).nullish().transform((value) => value ?? null),
  salaryMin: money,
  salaryMax: money,
  salaryCurrency: z.string().trim().toUpperCase().length(3).nullish().transform((value) => value ?? null),
  salaryPeriod: z.enum(SALARY_PERIODS).nullish().transform((value) => value ?? null),
  salaryVisible: z.boolean(),
  benefits: text(2000),
  languages: z.array(z.object({ lang: z.string().trim().min(2).max(40), level: z.string().trim().min(1).max(20), required: z.boolean().optional() })).max(8).default([]),
  diplomas: z.array(z.object({ level: z.string().trim().min(2).max(80), field: z.string().trim().max(120).optional(), required: z.boolean().optional() })).max(5).default([]),
  experienceMinYears: z.number().int().min(0).max(40).nullish().transform((value) => value ?? null),
  startDate: optionalDay,
  startFlexible: z.boolean(),
  positionsCount: z.number().int().min(1).max(500),
  applicationDeadline: optionalDay,
  description: z.string().trim().min(10).max(8000),
  requirements: text(4000),
  /** Absent : les questions existantes sont conservées. Liste vide : elles sont retirées. */
  questions: offerQuestionsInput.optional(),
});

/**
 * Offres d'emploi. Les offres sont saisies et modérées par l'agence (portail employeur en phase suivante) ; le candidat voit les offres
 * publiées de son pays, un pré-contrôle qui informe sans écarter, et postule avec son accord (5 candidatures actives au plus).
 */
export const jobOffersRouter = router({
  // ─── Pages publiques (sans compte) ─────────────────────────────────────────────────────────────

  /** Offres publiées et ouvertes, vue publique (aucun employeur masqué, aucun salaire non publié, aucune note interne). */
  publicList: publicProcedure.input(z.object({ countryCode: z.string().trim().length(2).optional() }).optional()).query(async ({ input }) => {
    const offers = await refreshPublicJobOffersIfStale();
    const wanted = input?.countryCode?.toUpperCase();
    return wanted ? offers.filter((offer) => offer.countryCode === wanted) : [...offers];
  }),

  publicDetail: publicProcedure.input(z.object({ reference: z.string().trim().min(6).max(24) })).query(async ({ input }) => {
    await refreshPublicJobOffersIfStale();
    const offer = getPublicJobOffer(input.reference);
    if (offer) return { offer, open: true as const };
    // Offre clôturée ou retirée : la page reste lisible (lien partagé sur WhatsApp), sans formulaire.
    try {
      const db = await getDb();
      const [row] = db ? await db.select().from(jobOffers).where(eq(jobOffers.reference, input.reference.toUpperCase())).limit(1) : [];
      if (row && (row.status === "closed" || (row.status === "published" && !isOfferOpen(row)))) return { offer: toPublicJobOffer(row), open: false as const };
    } catch {
      // Table absente : traitée comme une offre introuvable.
    }
    throw new TRPCError({ code: "NOT_FOUND", message: "Cette offre n'existe pas ou n'est plus en ligne." });
  }),

  /**
   * Candidature directe SANS compte : ouvre une fiche candidat (évaluation) dans l'administration, comme le formulaire
   * d'évaluation gratuite de l'accueil, rattachée à l'offre par evaluations.acquisitionCampaign = « offre:<référence> ».
   * Le CV se dépose ensuite avec le jeton renvoyé (evaluation.uploadSupportingDocument, type « cv »).
   */
  applyDirect: publicProcedure.input(z.object({
    reference: z.string().trim().min(6).max(24),
    fullName: z.string().trim().min(2, "Indiquez votre nom complet.").max(255),
    email: z.string().trim().email("Adresse e-mail invalide.").max(320),
    whatsappPhone: z.string().trim().min(8, "Numéro WhatsApp invalide.").max(50),
    nationality: z.string().trim().max(100).optional(),
    currentCity: z.string().trim().max(100).optional(),
    currentJobTitle: z.string().trim().min(2, "Indiquez votre métier actuel.").max(150),
    yearsOfExperience: z.number().int().min(0).max(60),
    educationLevel: z.string().trim().max(100).optional(),
    frenchLevel: z.string().trim().max(50).optional(),
    englishLevel: z.string().trim().max(50).optional(),
    coverNote: z.string().trim().max(1500).optional(),
    answers: answersInput,
    consent: z.boolean().refine((value) => value === true, "Votre accord est nécessaire pour envoyer la candidature."),
    acquisitionSource: z.enum(["facebook", "whatsapp", "direct", "other"]).default("direct"),
    /** Champ piège invisible : rempli seulement par les robots. */
    website: z.string().max(200).optional(),
  })).mutation(async ({ input, ctx }) => {
    evaluationSubmissionGuard.assertAllowed(ctx?.req, input.email);
    const db = await requireDb();
    const reference = input.reference.toUpperCase();
    const [offer] = await guarded(() => db.select().from(jobOffers).where(eq(jobOffers.reference, reference)).limit(1));
    if (!offer || !isOfferOpen(offer)) throw new TRPCError({ code: "NOT_FOUND", message: "Cette offre n'est plus ouverte aux candidatures. Consultez les autres offres ou faites évaluer votre profil." });
    if (input.website) {
      // Robot : réponse identique à un succès, rien n'est enregistré.
      logger.info("job_offers.direct_application_honeypot", { reference });
      return { success: true as const, duplicate: false as const, evaluationId: 0, dossierCode: "", documentUploadToken: "", emailSent: false };
    }
    const email = input.email.toLowerCase();
    const campaign = `${JOB_OFFER_CAMPAIGN_PREFIX}${offer.reference}`;
    const [already] = await db.select({ id: evaluations.id, referenceCode: evaluations.referenceCode }).from(evaluations).where(and(evaluationEmailMatches(email), eq(evaluations.acquisitionCampaign, campaign))).limit(1);
    if (already) return { success: true as const, duplicate: true as const, evaluationId: already.id, dossierCode: already.referenceCode ?? "", documentUploadToken: createEvaluationUploadToken(already.id, email), emailSent: false };
    const answers = await checkedAnswers(db, offer.id, input.answers);

    const countryName = countryNameFr(offer.countryCode);
    const destination = normalizeDestination({ destinationCountry: countryName, projectType: "travail" });
    const dossierCode = generateDossierCode();
    const inserted = await db.insert(evaluations).values({
      fullName: input.fullName,
      email,
      phone: input.whatsappPhone,
      nationality: input.nationality || undefined,
      cityOfResidence: input.currentCity || undefined,
      currentJobTitle: input.currentJobTitle,
      yearsOfExperience: String(input.yearsOfExperience),
      educationLevel: input.educationLevel || undefined,
      frenchLevel: input.frenchLevel || undefined,
      englishLevel: input.englishLevel || undefined,
      destinationCategory: destination.destinationCategory,
      destinationCountry: destination.destinationCountry || countryName,
      visaType: destination.visaType,
      projectType: "travail",
      message: input.coverNote || undefined,
      projectDetailsJson: JSON.stringify({
        source: "offre_emploi",
        jobOffer: { reference: offer.reference, title: offer.title, countryCode: offer.countryCode, city: offer.city, contractType: offer.contractType },
        destinationCountry: countryName,
        projectType: "travail",
        currentCity: input.currentCity,
        sector: input.currentJobTitle,
        yearsOfExperience: input.yearsOfExperience,
        educationLevel: input.educationLevel,
        languages: [input.frenchLevel ? `Français ${input.frenchLevel}` : "", input.englishLevel ? `Anglais ${input.englishLevel}` : ""].filter(Boolean).join(", "),
        ...(answers.length ? { jobOfferAnswers: answers.map((answer) => ({ question: answer.label, answer: answer.value })) } : {}),
        directApplicationConsentVersion: DIRECT_APPLICATION_CONSENT_VERSION,
        directApplicationConsentAt: new Date().toISOString(),
      }),
      acquisitionSource: input.acquisitionSource,
      acquisitionCampaign: campaign,
      referenceCode: dossierCode,
      reviewDeadline: new Date(Date.now() + 24 * 60 * 60 * 1000),
      status: "pending",
    }).$returningId();
    const evaluationId = inserted[0]?.id;
    if (!evaluationId) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "La candidature n'a pas pu être enregistrée. Réessayez dans quelques instants." });
    try {
      await saveOfferAnswers(db, { offerId: offer.id, evaluationId, answers });
    } catch (error) {
      // Les réponses restent lisibles dans la fiche (projectDetailsJson) : la candidature n'échoue pas.
      logger.warn("job_offers.answers_not_saved", { evaluationId, error: error instanceof Error ? error.message : String(error) });
    }
    // Même suite que l'évaluation gratuite : dossier « reçu » ouvert tout de suite, revue humaine, bilan automatique.
    await openStructuredEvaluation(evaluationId);
    try {
      await db.insert(adminNotifications).values({ type: "new_evaluation", title: "Candidature directe à une offre", message: `${input.fullName} — ${offer.reference} — ${offer.title} (sans compte)${answers.length ? ` — ${jobOfferAnswersSummary(answers)}` : ""}`.slice(0, 1000), relatedId: `evaluation_${evaluationId}`, targetAdminType: "accompagnement" });
    } catch {
      // La notification ne doit jamais faire échouer la candidature.
    }
    try {
      await notifyOwner({ title: `Candidature directe : ${offer.title}`, content: `**Offre :** ${offer.reference} — ${offer.title} (${countryName})\n**Candidat :** ${input.fullName}\n**Métier :** ${input.currentJobTitle} · ${input.yearsOfExperience} an(s)` });
    } catch {
      // Service de notification indisponible : la candidature est enregistrée.
    }
    const emailSent = await sendEvaluationReceptionEmail({ to: email, fullName: input.fullName, referenceCode: dossierCode, destinationCountry: countryName }).catch(() => false);
    if (emailSent) await db.update(evaluations).set({ receiptSentAt: new Date() }).where(eq(evaluations.id, evaluationId));
    triggerBilanAuto(evaluationId);
    return { success: true as const, duplicate: false as const, evaluationId, dossierCode, documentUploadToken: createEvaluationUploadToken(evaluationId, email), emailSent };
  }),

  // ─── Espace candidat (avec compte) ─────────────────────────────────────────────────────────────

  list: candidateProcedure.input(z.object({ countryCode })).query(({ ctx, input }) => guarded(async () => {
    const db = await requireDb();
    const now = new Date();
    const rows = await db.select().from(jobOffers).where(and(eq(jobOffers.countryCode, input.countryCode), eq(jobOffers.status, "published"))).orderBy(desc(jobOffers.publishedAt)).limit(100);
    const open = rows.filter((offer) => isOfferOpen(offer, now));
    if (open.length === 0) return [];
    const profile = await loadMinimalProfile(db, ctx.candidate);
    const mine = await db.select({ offerId: jobApplications.offerId, status: jobApplications.status }).from(jobApplications).where(and(eq(jobApplications.candidateId, ctx.candidate.id), inArray(jobApplications.offerId, open.map((offer) => offer.id))));
    const questions = await loadOfferQuestions(db, open.map((offer) => offer.id));
    return open.map((offer) => ({
      ...offerView(offer),
      questions: publicJobOfferQuestions(questions.get(offer.id) ?? []),
      precheck: precheckOffer({ experienceMinYears: offer.experienceMinYears, languages: offer.languagesJson ?? [], diplomas: offer.diplomasJson ?? [] }, profile),
      applied: mine.some((item) => item.offerId === offer.id && item.status !== "withdrawn"),
    }));
  })),

  myApplications: candidateProcedure.query(({ ctx }) => guarded(async () => {
    const db = await requireDb();
    const rows = await db.select().from(jobApplications).where(eq(jobApplications.candidateId, ctx.candidate.id)).orderBy(desc(jobApplications.submittedAt));
    if (rows.length === 0) return [];
    const offers = await db.select().from(jobOffers).where(inArray(jobOffers.id, rows.map((row) => row.offerId)));
    return rows.map((row) => {
      const offer = offers.find((item) => item.id === row.offerId);
      return {
        id: row.id,
        status: row.status,
        statusLabel: JOB_STATUS_LABELS[row.status],
        next: JOB_STATUS_CLIENT_NEXT[row.status],
        reference: offer?.reference ?? "",
        title: offer?.title ?? "Offre",
        employer: offer ? offerView(offer).employer : "Employeur",
        submittedAt: iso(row.submittedAt),
        lastStatusAt: iso(row.lastStatusAt),
        canWithdraw: !TERMINAL_JOB_STATUSES.includes(row.status) && !["offer_sent", "accepted"].includes(row.status),
      };
    });
  })),

  applyToOffer: candidateProcedure.input(z.object({
    offerId: z.number().int().positive(),
    consent: z.boolean().refine((value) => value === true, "Votre accord est nécessaire pour présenter votre profil à l'employeur."),
    note: text(1000),
    answers: answersInput,
  })).mutation(({ ctx, input }) => guarded(async () => {
    const db = await requireDb();
    const [offer] = await db.select().from(jobOffers).where(and(eq(jobOffers.id, input.offerId), eq(jobOffers.status, "published"))).limit(1);
    if (!offer || !isOfferOpen(offer)) throw new TRPCError({ code: "NOT_FOUND", message: "Cette offre n'est plus ouverte aux candidatures." });
    const [existing] = await db.select({ id: jobApplications.id }).from(jobApplications).where(and(eq(jobApplications.offerId, offer.id), eq(jobApplications.candidateId, ctx.candidate.id))).limit(1);
    if (existing) throw new TRPCError({ code: "CONFLICT", message: "Vous avez déjà postulé à cette offre." });
    const [{ active = 0 } = { active: 0 }] = await db.select({ active: sql<number>`count(*)` }).from(jobApplications).where(and(eq(jobApplications.candidateId, ctx.candidate.id), notInArray(jobApplications.status, [...TERMINAL_JOB_STATUSES])));
    if (Number(active) >= MAX_ACTIVE_JOB_APPLICATIONS) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Vous avez déjà ${MAX_ACTIVE_JOB_APPLICATIONS} candidatures en cours. Retirez-en une ou parlez-en à votre conseiller.` });
    const answers = await checkedAnswers(db, offer.id, input.answers);

    const profile = await loadMinimalProfile(db, ctx.candidate);
    const precheck = precheckOffer({ experienceMinYears: offer.experienceMinYears, languages: offer.languagesJson ?? [], diplomas: offer.diplomasJson ?? [] }, profile);
    const created = await db.insert(jobApplications).values({
      offerId: offer.id,
      candidateId: ctx.candidate.id,
      disclosureLevel: 1,
      precheckJson: precheck,
      profileSnapshotJson: profile,
      coverNote: input.note,
      consentTextVersion: JOB_CONSENT_VERSION,
    });
    const applicationId = Number((created as unknown as Array<{ insertId?: number }>)[0]?.insertId ?? 0);
    await db.insert(jobApplicationEvents).values({ applicationId, actorType: "candidate", actorId: ctx.candidate.id, action: "submitted", note: `${offer.reference} · ${offer.title}`.slice(0, 1000) });
    try {
      await saveOfferAnswers(db, { offerId: offer.id, applicationId, answers });
    } catch (error) {
      logger.warn("job_offers.answers_not_saved", { applicationId, error: error instanceof Error ? error.message : String(error) });
    }
    try {
      await db.insert(adminNotifications).values({ type: "new_contact_message", title: "Nouvelle candidature emploi", message: `${ctx.candidate.fullName} — ${offer.reference} — ${offer.title}`.slice(0, 1000), relatedId: `job_application:${applicationId}`, targetAdminType: "accompagnement" });
      await db.insert(clientNotifications).values({ candidateId: ctx.candidate.id, type: "job_application", title: "Candidature emploi reçue", body: `Votre candidature à « ${offer.title} » est reçue. Votre conseiller l'examine avant toute présentation à l'employeur.`, actionUrl: "/mon-espace", isRead: false });
    } catch {
      // Les notifications ne doivent jamais faire échouer la candidature.
    }
    return { id: applicationId };
  })),

  withdrawApplication: candidateProcedure.input(z.object({ applicationId: z.number().int().positive() })).mutation(({ ctx, input }) => guarded(async () => {
    const db = await requireDb();
    const [row] = await db.select().from(jobApplications).where(and(eq(jobApplications.id, input.applicationId), eq(jobApplications.candidateId, ctx.candidate.id))).limit(1);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Candidature introuvable." });
    if (!isJobStatusChangeAllowed(row.status as JobApplicationStatus, "withdrawn") || ["offer_sent", "accepted"].includes(row.status)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Cette candidature est trop avancée pour être retirée ici : contactez votre conseiller." });
    await db.update(jobApplications).set({ status: "withdrawn", lastStatusAt: new Date() }).where(eq(jobApplications.id, row.id));
    await db.insert(jobApplicationEvents).values({ applicationId: row.id, actorType: "candidate", actorId: ctx.candidate.id, action: "withdrawn" });
    return { ok: true as const };
  })),

  reportOffer: candidateProcedure.input(z.object({ offerId: z.number().int().positive(), reason: z.enum(REPORT_REASONS), details: text(1000) })).mutation(({ ctx, input }) => guarded(async () => {
    const db = await requireDb();
    const [offer] = await db.select({ id: jobOffers.id, reference: jobOffers.reference, title: jobOffers.title, status: jobOffers.status }).from(jobOffers).where(eq(jobOffers.id, input.offerId)).limit(1);
    if (!offer) throw new TRPCError({ code: "NOT_FOUND", message: "Offre introuvable." });
    const [already] = await db.select({ id: jobOfferReports.id }).from(jobOfferReports).where(and(eq(jobOfferReports.offerId, offer.id), eq(jobOfferReports.reporterCandidateId, ctx.candidate.id))).limit(1);
    if (already) return { ok: true as const, duplicate: true as const };
    await db.insert(jobOfferReports).values({ offerId: offer.id, reporterCandidateId: ctx.candidate.id, reason: input.reason, details: input.details });
    // Une demande d'argent ou une fausse offre retire l'offre de la liste en attendant l'instruction.
    if (reportSuspendsOffer(input.reason) && offer.status === "published") await db.update(jobOffers).set({ status: "in_moderation", moderationNote: "Offre retirée de la liste après un signalement : instruction en cours." }).where(eq(jobOffers.id, offer.id));
    try {
      await db.insert(adminNotifications).values({ type: "new_contact_message", title: "Offre signalée", message: `${offer.reference} — ${offer.title} (${input.reason})`.slice(0, 1000), relatedId: `job_report:${offer.id}`, targetAdminType: "accompagnement" });
    } catch {
      // Le signalement est déjà enregistré.
    }
    return { ok: true as const, duplicate: false as const };
  })),

  // ─── Administration ────────────────────────────────────────────────────────────────────────────

  adminOffers: publicProcedure.input(z.object({ sessionToken: session, status: z.enum(JOB_OFFER_STATUSES).optional(), countryCode: countryCode.optional() })).query(({ input }) => guarded(async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const conditions = [input.status ? eq(jobOffers.status, input.status) : undefined, input.countryCode ? eq(jobOffers.countryCode, input.countryCode) : undefined].filter(Boolean) as ReturnType<typeof eq>[];
    const rows = await db.select().from(jobOffers).where(conditions.length ? and(...conditions) : undefined).orderBy(desc(jobOffers.updatedAt)).limit(200);
    const counts = rows.length ? await db.select({ offerId: jobApplications.offerId, total: sql<number>`count(*)` }).from(jobApplications).where(inArray(jobApplications.offerId, rows.map((row) => row.id))).groupBy(jobApplications.offerId) : [];
    const direct = rows.length ? await db.select({ campaign: evaluations.acquisitionCampaign, total: sql<number>`count(*)` }).from(evaluations).where(inArray(evaluations.acquisitionCampaign, rows.map((row) => `${JOB_OFFER_CAMPAIGN_PREFIX}${row.reference}`))).groupBy(evaluations.acquisitionCampaign) : [];
    const questions = await loadOfferQuestions(db, rows.map((row) => row.id));
    return rows.map((row) => ({
      ...row,
      questions: questions.get(row.id) ?? [],
      applicationsCount: Number(counts.find((item) => item.offerId === row.id)?.total ?? 0),
      directApplicationsCount: Number(direct.find((item) => item.campaign === `${JOB_OFFER_CAMPAIGN_PREFIX}${row.reference}`)?.total ?? 0),
    }));
  })),

  adminSaveOffer: publicProcedure.input(offerInput).mutation(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const { sessionToken: _token, id, languages, diplomas, questions, ...rest } = input;
    if (rest.organizationId) {
      const [organization] = await db.select({ id: placementOrganizations.id }).from(placementOrganizations).where(eq(placementOrganizations.id, rest.organizationId)).limit(1);
      if (!organization) throw new TRPCError({ code: "NOT_FOUND", message: "Employeur introuvable." });
    }
    if (rest.salaryMin && rest.salaryMax && Number(rest.salaryMin) > Number(rest.salaryMax)) throw new TRPCError({ code: "BAD_REQUEST", message: "Le salaire minimal dépasse le salaire maximal." });
    if ((rest.salaryMin || rest.salaryMax) && (!rest.salaryCurrency || !rest.salaryPeriod)) throw new TRPCError({ code: "BAD_REQUEST", message: "Un salaire exige une devise et une période." });
    const values = { ...rest, languagesJson: languages, diplomasJson: diplomas };
    let savedId = id ?? 0;
    if (id) {
      // Une offre modifiée repasse en brouillon si elle était publiée : elle doit être relue avant de redevenir visible.
      const [current] = await db.select({ status: jobOffers.status, version: jobOffers.version }).from(jobOffers).where(eq(jobOffers.id, id)).limit(1);
      if (!current) throw new TRPCError({ code: "NOT_FOUND", message: "Offre introuvable." });
      await db.update(jobOffers).set({ ...values, version: current.version + 1, ...(current.status === "published" ? { status: "in_moderation" as const, moderationNote: "Offre modifiée : à relire avant de la republier." } : {}) }).where(eq(jobOffers.id, id));
    } else {
      const created = await db.insert(jobOffers).values({ ...values, countryCode: rest.countryCode, title: rest.title, description: rest.description, reference: `TMP-${randomBytes(6).toString("hex")}`, status: "draft", createdByAdminId: admin.id });
      savedId = Number((created as unknown as Array<{ insertId?: number }>)[0]?.insertId ?? 0);
      await db.update(jobOffers).set({ reference: `OFF-${new Date().getUTCFullYear()}-${String(savedId).padStart(4, "0")}` }).where(eq(jobOffers.id, savedId));
    }
    if (questions && savedId) {
      const saved = await saveOfferQuestions(db, savedId, questions as JobOfferQuestion[], adminLabel(admin));
      await audit(db, admin, "job_offer.questions", savedId, `${saved.length} question(s)`);
    }
    await audit(db, admin, "job_offer.saved", savedId, `${rest.countryCode} ${rest.title}`);
    void refreshPublicJobOffers();
    return { id: savedId };
  })),

  adminSetOfferStatus: publicProcedure.input(z.object({
    sessionToken: session,
    id: z.number().int().positive(),
    status: z.enum(JOB_OFFER_STATUSES),
    moderationNote: text(2000),
    closeReason: z.enum(["filled", "cancelled", "expired", "withdrawn_by_admin"]).nullish().transform((value) => value ?? null),
    checks: z.object({ noFees: z.boolean(), noDiscrimination: z.boolean(), noContact: z.boolean(), visaCoherent: z.boolean() }).default({ noFees: false, noDiscrimination: false, noContact: false, visaCoherent: false }),
  })).mutation(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const [offer] = await db.select().from(jobOffers).where(eq(jobOffers.id, input.id)).limit(1);
    if (!offer) throw new TRPCError({ code: "NOT_FOUND", message: "Offre introuvable." });
    if (input.status === "published") {
      let organizationVerified: boolean | null = null;
      if (offer.organizationId) {
        const [organization] = await db.select({ status: placementOrganizations.verificationStatus }).from(placementOrganizations).where(eq(placementOrganizations.id, offer.organizationId)).limit(1);
        organizationVerified = organization?.status === "verified";
      }
      const questions = (await loadOfferQuestions(db, [offer.id])).get(offer.id) ?? [];
      const blockers = [...jobOfferPublishBlockers({ title: offer.title, description: offer.description, requirements: offer.requirements, contractType: offer.contractType, organizationVerified, checks: input.checks }), ...jobOfferQuestionIssues(questions)];
      if (blockers.length > 0) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Publication impossible : ${blockers.join(" ")}` });
    }
    if (input.status === "rejected" && !input.moderationNote) throw new TRPCError({ code: "BAD_REQUEST", message: "Indiquez le motif du refus." });
    const now = new Date();
    await db.update(jobOffers).set({
      status: input.status,
      moderationNote: input.moderationNote,
      moderatedByAdminId: admin.id,
      moderatedAt: now,
      ...(input.status === "published" ? { publishedAt: now, closedAt: null, closeReason: null } : {}),
      ...(input.status === "closed" ? { closedAt: now, closeReason: input.closeReason ?? "cancelled" } : {}),
    }).where(eq(jobOffers.id, offer.id));
    await audit(db, admin, "job_offer.status", offer.id, `${offer.status} -> ${input.status}`);
    // La page publique et le plan du site suivent tout de suite la publication ou la clôture.
    void refreshPublicJobOffers();
    return { ok: true as const };
  })),

  /** Candidatures directes sans compte : fiches candidat (évaluations) rattachées aux offres, ouvertes dans le tableau des évaluations. */
  adminDirectApplications: publicProcedure.input(z.object({ sessionToken: session, offerReference: z.string().trim().max(24).optional() })).query(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const condition = input.offerReference ? eq(evaluations.acquisitionCampaign, `${JOB_OFFER_CAMPAIGN_PREFIX}${input.offerReference.toUpperCase()}`) : like(evaluations.acquisitionCampaign, `${JOB_OFFER_CAMPAIGN_PREFIX}%`);
    const rows = await db.select({
      id: evaluations.id,
      referenceCode: evaluations.referenceCode,
      fullName: evaluations.fullName,
      email: evaluations.email,
      phone: evaluations.phone,
      currentJobTitle: evaluations.currentJobTitle,
      yearsOfExperience: evaluations.yearsOfExperience,
      cityOfResidence: evaluations.cityOfResidence,
      campaign: evaluations.acquisitionCampaign,
      source: evaluations.acquisitionSource,
      status: evaluations.status,
      cvFileUrl: evaluations.cvFileUrl,
      createdAt: evaluations.createdAt,
    }).from(evaluations).where(condition).orderBy(desc(evaluations.createdAt)).limit(200);
    if (rows.length === 0) return [];
    const references = Array.from(new Set(rows.map((row) => String(row.campaign ?? "").slice(JOB_OFFER_CAMPAIGN_PREFIX.length))));
    const offers = await db.select({ reference: jobOffers.reference, title: jobOffers.title }).from(jobOffers).where(inArray(jobOffers.reference, references));
    const cvs = await db.select({ evaluationId: clientDocuments.evaluationId }).from(clientDocuments).where(and(inArray(clientDocuments.evaluationId, rows.map((row) => row.id)), eq(clientDocuments.documentType, "cv")));
    const answers = await loadAnswersByEvaluation(db, rows.map((row) => row.id));
    await audit(db, admin, "job_direct_applications.viewed", input.offerReference ?? "all", `${rows.length} candidature(s) directe(s) consultée(s)`);
    return rows.map((row) => {
      const reference = String(row.campaign ?? "").slice(JOB_OFFER_CAMPAIGN_PREFIX.length);
      return {
        evaluationId: row.id,
        candidateRef: `evaluation_${row.id}`,
        dossierCode: row.referenceCode,
        fullName: row.fullName,
        email: row.email,
        phone: row.phone,
        currentJobTitle: row.currentJobTitle,
        yearsOfExperience: row.yearsOfExperience,
        city: row.cityOfResidence,
        source: row.source,
        status: row.status,
        cvReceived: Boolean(row.cvFileUrl) || cvs.some((item) => item.evaluationId === row.id),
        offerReference: reference,
        offerTitle: offers.find((item) => item.reference === reference)?.title ?? "Offre",
        answers: answers.get(row.id) ?? [],
        createdAt: iso(row.createdAt),
      };
    });
  })),

  adminApplications: publicProcedure.input(z.object({ sessionToken: session, status: z.enum(JOB_APPLICATION_STATUSES).optional(), offerId: z.number().int().positive().optional() })).query(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const conditions = [input.status ? eq(jobApplications.status, input.status) : undefined, input.offerId ? eq(jobApplications.offerId, input.offerId) : undefined].filter(Boolean) as ReturnType<typeof eq>[];
    const rows = await db.select().from(jobApplications).where(conditions.length ? and(...conditions) : undefined).orderBy(desc(jobApplications.lastStatusAt)).limit(200);
    if (rows.length === 0) return [];
    const offers = await db.select().from(jobOffers).where(inArray(jobOffers.id, rows.map((row) => row.offerId)));
    const people = await db.select({ id: candidates.id, fullName: candidates.fullName, email: candidates.email, phone: candidates.phone }).from(candidates).where(inArray(candidates.id, rows.map((row) => row.candidateId)));
    const answers = await loadAnswersByApplication(db, rows.map((row) => row.id));
    // Chaque consultation de candidatures (donc de données de candidats) est journalisée.
    await audit(db, admin, "job_applications.viewed", input.offerId ?? "all", `${rows.length} candidature(s) consultée(s)`);
    return rows.map((row) => {
      const offer = offers.find((item) => item.id === row.offerId);
      const person = people.find((item) => item.id === row.candidateId);
      return {
        id: row.id,
        candidateId: row.candidateId,
        candidateName: person?.fullName ?? "Candidat",
        candidateEmail: person?.email ?? null,
        candidatePhone: person?.phone ?? null,
        offerId: row.offerId,
        offerReference: offer?.reference ?? "",
        offerTitle: offer?.title ?? "Offre",
        status: row.status,
        disclosureLevel: row.disclosureLevel,
        precheck: (row.precheckJson as Array<{ label: string; state: string }> | null) ?? [],
        profile: row.profileSnapshotJson ?? {},
        coverNote: row.coverNote,
        answers: answers.get(row.id) ?? [],
        rejectionCode: row.rejectionCode,
        adminNote: row.adminNote,
        submittedAt: iso(row.submittedAt),
        lastStatusAt: iso(row.lastStatusAt),
      };
    });
  })),

  adminSetApplicationStatus: publicProcedure.input(z.object({
    sessionToken: session,
    applicationId: z.number().int().positive(),
    status: z.enum(JOB_APPLICATION_STATUSES),
    rejectionCode: z.enum(REJECTION_CODES).nullish().transform((value) => value ?? null),
    adminNote: text(2000),
    disclosureLevel: z.number().int().min(1).max(4).optional(),
    notifyCandidate: z.boolean().default(true),
  })).mutation(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const [row] = await db.select().from(jobApplications).where(eq(jobApplications.id, input.applicationId)).limit(1);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Candidature introuvable." });
    const changed = row.status !== input.status;
    if (changed && !isJobStatusChangeAllowed(row.status as JobApplicationStatus, input.status)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Une candidature terminée ne se rouvre pas : le candidat peut postuler à nouveau." });
    if (input.status === "rejected" && !input.rejectionCode) throw new TRPCError({ code: "BAD_REQUEST", message: "Choisissez le motif du refus dans la liste." });
    await db.update(jobApplications).set({
      status: input.status,
      adminNote: input.adminNote,
      rejectionCode: input.status === "rejected" ? input.rejectionCode : row.rejectionCode,
      ...(input.disclosureLevel ? { disclosureLevel: input.disclosureLevel } : {}),
      ...(changed ? { lastStatusAt: new Date() } : {}),
    }).where(eq(jobApplications.id, row.id));
    await db.insert(jobApplicationEvents).values({ applicationId: row.id, actorType: "admin", actorId: admin.id, action: changed ? `status:${input.status}` : "note", note: input.adminNote?.slice(0, 1000) ?? null });
    if (changed && input.notifyCandidate) {
      try {
        await db.insert(clientNotifications).values({ candidateId: row.candidateId, type: "job_application", title: `Candidature emploi : ${JOB_STATUS_LABELS[input.status]}`, body: JOB_STATUS_CLIENT_NEXT[input.status], actionUrl: "/mon-espace", isRead: false });
      } catch {
        // La notification ne bloque pas le changement d'étape.
      }
    }
    await audit(db, admin, "job_application.status", row.id, `${row.status} -> ${input.status}`);
    return { ok: true as const, changed };
  })),

  adminReports: publicProcedure.input(z.object({ sessionToken: session, status: z.enum(["open", "reviewing", "upheld", "dismissed"]).optional() })).query(({ input }) => guarded(async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const rows = await db.select().from(jobOfferReports).where(input.status ? eq(jobOfferReports.status, input.status) : undefined).orderBy(desc(jobOfferReports.createdAt)).limit(200);
    if (rows.length === 0) return [];
    const offers = await db.select({ id: jobOffers.id, reference: jobOffers.reference, title: jobOffers.title, status: jobOffers.status }).from(jobOffers).where(inArray(jobOffers.id, rows.map((row) => row.offerId)));
    return rows.map((row) => ({ id: row.id, offerId: row.offerId, offerReference: offers.find((item) => item.id === row.offerId)?.reference ?? "", offerTitle: offers.find((item) => item.id === row.offerId)?.title ?? "Offre", offerStatus: offers.find((item) => item.id === row.offerId)?.status ?? "closed", reason: row.reason, details: row.details, status: row.status, decisionNote: row.decisionNote, createdAt: iso(row.createdAt) }));
  })),

  adminHandleReport: publicProcedure.input(z.object({ sessionToken: session, id: z.number().int().positive(), status: z.enum(["reviewing", "upheld", "dismissed"]), decisionNote: text(1000) })).mutation(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const [report] = await db.select().from(jobOfferReports).where(eq(jobOfferReports.id, input.id)).limit(1);
    if (!report) throw new TRPCError({ code: "NOT_FOUND", message: "Signalement introuvable." });
    if (input.status !== "reviewing" && !input.decisionNote) throw new TRPCError({ code: "BAD_REQUEST", message: "Indiquez la décision prise." });
    await db.update(jobOfferReports).set({ status: input.status, decisionNote: input.decisionNote, handledByAdminId: admin.id }).where(eq(jobOfferReports.id, report.id));
    if (input.status === "upheld") {
      // Signalement fondé : l'offre est retirée et les candidats concernés en sont informés.
      await db.update(jobOffers).set({ status: "closed", closedAt: new Date(), closeReason: "withdrawn_by_admin", moderationNote: input.decisionNote }).where(eq(jobOffers.id, report.offerId));
      const affected = await db.select({ candidateId: jobApplications.candidateId }).from(jobApplications).where(and(eq(jobApplications.offerId, report.offerId), notInArray(jobApplications.status, [...TERMINAL_JOB_STATUSES])));
      for (const item of affected) {
        try {
          await db.insert(clientNotifications).values({ candidateId: item.candidateId, type: "job_application", title: "Une offre a été retirée", body: "Une offre à laquelle vous avez postulé a été retirée après un contrôle. Votre conseiller vous contacte pour la suite.", actionUrl: "/mon-espace", isRead: false });
        } catch {
          // La notification ne bloque pas la décision.
        }
      }
    }
    await audit(db, admin, "job_offer.report_handled", report.id, `${report.reason} -> ${input.status}`);
    return { ok: true as const };
  })),
});
