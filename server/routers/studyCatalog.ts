import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray, like, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { adminNotifications, agencyDossiers, applications, candidates, clientDocuments, clientNotifications, evaluations } from "../../drizzle/schema";
import {
  studyApplicationEvents,
  studyApplications,
  studyInstitutions,
  studyIntakes,
  studyPrograms,
  studyTuitionFees,
} from "../../drizzle/studyCatalogSchema";
import {
  CATALOG_STATUSES,
  INSTITUTION_TYPES,
  INTAKE_AVAILABILITIES,
  MAX_ACTIVE_STUDY_APPLICATIONS,
  STUDENT_CATEGORIES,
  STUDY_APPLICATION_STATUSES,
  STUDY_CONSENT_VERSION,
  STUDY_LEVELS,
  STUDY_MODES,
  STUDY_STATUS_CLIENT_NEXT,
  STUDY_STATUS_LABELS,
  TERMINAL_STUDY_STATUSES,
  TUITION_PERIODS,
  canApplyToIntake,
  effectiveAvailability,
  feePublishBlockers,
  institutionPublishBlockers,
  intakePublishBlockers,
  isStudyStatusChangeAllowed,
  tuitionFreshness,
  tuitionLabel,
  type StudyApplicationStatus,
} from "../../shared/studyCatalog";
import { WORLD_COUNTRY_ROWS } from "../../shared/worldCountries";
import {
  MAX_PROGRAM_DOCUMENTS,
  PROGRAM_DOCUMENT_KINDS,
  PROGRAM_DOCUMENT_LABEL_MAX,
  PROGRAM_DOCUMENT_NOTE_MAX,
  compareProgramDocuments,
  normalizeProgramDocuments,
  programDocumentsView,
} from "../../shared/studyProgramDocuments";
import { deleteProgramDocuments, loadDepositedDocuments, loadProgramDocuments, saveProgramDocuments } from "../services/studyProgramDocumentsStore";
import { ADMISSION_CAMPAIGN_PREFIX, ADMISSION_REQUEST_CONSENT_VERSION, admissionCampaign, intakeIdFromAdmissionCampaign } from "../../shared/universityPartnership";
import { normalizeDestination } from "../../shared/dataCoherence";
import { notifyOwner } from "../_core/notification";
import { logger } from "../_core/logger";
import { sendEvaluationReceptionEmail } from "../emailService";
import { generateDossierCode } from "../utils/generateDossierCode";
import { openStructuredEvaluation } from "../services/structuredEvaluationPipeline";
import { triggerBilanAuto } from "../services/bilanAuto/runtime";
import { createEvaluationUploadToken, evaluationSubmissionGuard } from "./evaluation";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { adminLabel } from "../services/partnerProfiles";
import { recordPrivacyEvent } from "../services/privacyAudit";
import { requireValidAdminSession } from "./adminAuth";
import { candidateProcedure } from "./candidate";
import { emailStudyTeam, relayStudyToCandidate } from "../services/studyApplicationRelay";
import { evaluationEmailMatches } from "../services/evaluationEmail";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const WORLD_CODES = new Set(WORLD_COUNTRY_ROWS.map((row) => row[0]));
const COUNTRY_NAMES = new Map<string, string>(WORLD_COUNTRY_ROWS.map((row) => [row[0], row[1]]));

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
    if (/ER_NO_SUCH_TABLE|doesn't exist/i.test(detail)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le catalogue études n'est pas encore activé : la migration 0088 doit être appliquée." });
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Opération impossible pour le moment. Réessayez dans quelques instants." });
  }
}

const session = z.string().min(1).max(512);
const countryCode = z.string().trim().length(2).transform((value) => value.toUpperCase()).refine((value) => WORLD_CODES.has(value), "Pays inconnu.");
const status = z.enum(CATALOG_STATUSES);
const text = (max: number) => z.string().trim().max(max).nullish().transform((value) => (value ? value : null));
const isoDay = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Date au format AAAA-MM-JJ.");
const optionalDay = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullish().transform((value) => (value ? value : null));
const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null);

async function audit(db: Db, admin: { id: number; email?: string | null }, action: string, resourceId: string | number, details: string) {
  await recordPrivacyEvent(db, { actorType: "admin", actorId: admin.id, actorLabel: adminLabel(admin), action, resourceType: "study_catalog", resourceId, details: details.slice(0, 300) });
}

function checkedFields(markChecked: boolean | undefined) {
  return markChecked ? { checkedAt: new Date() } : {};
}

function refuseIfBlocked(blockers: string[]) {
  if (blockers.length > 0) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Publication impossible : ${blockers.join(" ")}` });
}

/** Écoles publiées avec leurs programmes, rentrées et scolarités publiés : jamais de site d'établissement ni de provenance des montants. */
async function publishedSchoolsView(db: Db, institutions: Array<typeof studyInstitutions.$inferSelect>, locale: "fr" | "en" = "fr") {
  if (institutions.length === 0) return [];
  const programs = await db.select().from(studyPrograms).where(and(inArray(studyPrograms.institutionId, institutions.map((row) => row.id)), eq(studyPrograms.status, "published"))).orderBy(asc(studyPrograms.name));
  const programIds = programs.map((row) => row.id);
  const [intakes, fees] = programIds.length
    ? await Promise.all([
      db.select().from(studyIntakes).where(and(inArray(studyIntakes.programId, programIds), eq(studyIntakes.status, "published"))).orderBy(asc(studyIntakes.startDate)),
      db.select().from(studyTuitionFees).where(and(inArray(studyTuitionFees.programId, programIds), eq(studyTuitionFees.status, "published"))).orderBy(desc(studyTuitionFees.academicYear)),
    ])
    : [[], []];
  const requiredDocuments = await loadProgramDocuments(db, programIds);
  const now = new Date();
  return institutions.map((institution) => ({
    id: institution.id,
    name: institution.name,
    countryCode: institution.countryCode,
    countryName: COUNTRY_NAMES.get(institution.countryCode) ?? institution.countryCode,
    city: institution.city,
    institutionType: institution.institutionType,
    publicPrivate: institution.publicPrivate,
    agencyRelation: institution.agencyRelation,
    accreditationNote: institution.accreditationNote,
    programs: programs.filter((program) => program.institutionId === institution.id).map((program) => ({
      id: program.id,
      name: program.name,
      level: program.level,
      field: program.field,
      teachingLanguage: program.teachingLanguage,
      durationMonths: program.durationMonths,
      mode: program.mode,
      admissionNote: program.admissionNote,
      languageNote: program.languageNote,
      /** Pièces exigées saisies par 3M pour ce programme (vide si aucune liste n'a été saisie). */
      requiredDocuments: programDocumentsView(requiredDocuments.get(program.id) ?? [], locale),
      intakes: intakes.filter((intake) => intake.programId === program.id).map((intake) => ({
        id: intake.id,
        label: intake.label,
        startDate: intake.startDate,
        applicationsOpenAt: intake.applicationsOpenAt,
        applicationDeadline: intake.applicationDeadline,
        availability: effectiveAvailability(intake, now),
        canApply: canApplyToIntake(intake, now),
      })),
      fees: fees.filter((fee) => fee.programId === program.id).map((fee) => ({
        id: fee.id,
        studentCategory: fee.studentCategory,
        label: tuitionLabel(fee, now, locale),
        applicationFee: fee.applicationFee,
        extraNote: fee.extraNote,
        stale: tuitionFreshness(fee.checkedAt, now) !== "fresh",
      })),
    })),
  }));
}

/** Lignes de la file administrative (candidat, établissement, programme, rentrée) : partagées par la file globale et la fiche 360. */
async function adminApplicationRows(db: Db, rows: Array<typeof studyApplications.$inferSelect>) {
  if (rows.length === 0) return [];
  const intakes = await db.select().from(studyIntakes).where(inArray(studyIntakes.id, rows.map((row) => row.intakeId)));
  const programs = intakes.length ? await db.select().from(studyPrograms).where(inArray(studyPrograms.id, intakes.map((row) => row.programId))) : [];
  const institutions = programs.length ? await db.select().from(studyInstitutions).where(inArray(studyInstitutions.id, programs.map((row) => row.institutionId))) : [];
  const people = await db.select({ id: candidates.id, fullName: candidates.fullName, email: candidates.email, phone: candidates.phone }).from(candidates).where(inArray(candidates.id, rows.map((row) => row.candidateId)));
  return rows.map((row) => {
    const intake = intakes.find((item) => item.id === row.intakeId);
    const program = programs.find((item) => item.id === intake?.programId);
    const institution = institutions.find((item) => item.id === program?.institutionId);
    const person = people.find((item) => item.id === row.candidateId);
    return {
      id: row.id,
      candidateId: row.candidateId,
      candidateName: person?.fullName ?? "Candidat",
      candidateEmail: person?.email ?? null,
      candidatePhone: person?.phone ?? null,
      rank: row.preferenceRank,
      status: row.status,
      institutionName: institution?.name ?? "Établissement",
      countryCode: institution?.countryCode ?? null,
      programName: program?.name ?? "Programme",
      intakeLabel: intake?.label ?? "",
      applicationDeadline: intake?.applicationDeadline ?? null,
      candidateNote: row.candidateNote,
      adminNote: row.adminNote,
      institutionReference: row.institutionReference,
      submittedAt: iso(row.submittedAt),
      lastStatusAt: iso(row.lastStatusAt),
    };
  });
}

/** « Université · Programme · Rentrée » pour chaque rentrée (même retirée du catalogue public). */
async function intakeLabels(db: Db, intakeIds: number[]): Promise<Map<number, string>> {
  const result = new Map<number, string>();
  if (intakeIds.length === 0) return result;
  const intakes = await db.select().from(studyIntakes).where(inArray(studyIntakes.id, intakeIds));
  const programs = intakes.length ? await db.select().from(studyPrograms).where(inArray(studyPrograms.id, intakes.map((row) => row.programId))) : [];
  const institutions = programs.length ? await db.select().from(studyInstitutions).where(inArray(studyInstitutions.id, programs.map((row) => row.institutionId))) : [];
  for (const intake of intakes) {
    const program = programs.find((item) => item.id === intake.programId);
    const institution = institutions.find((item) => item.id === program?.institutionId);
    result.set(intake.id, [institution?.name ?? "Établissement", program?.name ?? "Programme", intake.label].join(" · "));
  }
  return result;
}

/** Programme de chaque rentrée (même retirée du catalogue public). */
async function intakePrograms(db: Db, intakeIds: number[]): Promise<Map<number, number>> {
  if (intakeIds.length === 0) return new Map();
  const rows = await db.select({ id: studyIntakes.id, programId: studyIntakes.programId }).from(studyIntakes).where(inArray(studyIntakes.id, intakeIds));
  return new Map(rows.map((row) => [row.id, row.programId]));
}

/**
 * Demandes d'admission envoyées SANS compte (évaluations « admission:<rentrée> ») qui appartiennent à ce compte : même
 * adresse e-mail, et pas déjà rattachées à un autre compte (même règle que le rapprochement des évaluations).
 */
async function directRequestsOfCandidate(db: Db, candidate: { id: number; email: string }) {
  const email = candidate.email.trim().toLowerCase();
  const rows = await db.select({ id: evaluations.id, referenceCode: evaluations.referenceCode, campaign: evaluations.acquisitionCampaign, candidateId: evaluations.candidateId, createdAt: evaluations.createdAt })
    .from(evaluations)
    .where(and(sql`LOWER(${evaluations.email}) = ${email}`, like(evaluations.acquisitionCampaign, `${ADMISSION_CAMPAIGN_PREFIX}%`)))
    .orderBy(desc(evaluations.createdAt))
    .limit(50);
  return rows
    .filter((row) => row.candidateId === null || row.candidateId === candidate.id)
    .map((row) => ({ ...row, intakeId: intakeIdFromAdmissionCampaign(row.campaign) }))
    .filter((row): row is typeof row & { intakeId: number } => row.intakeId !== null);
}

/** Adresse e-mail de la fiche 360 (« online_<id> » = demande en ligne, « agency_<id> » = dossier agence). */
async function emailOfCandidateReference(db: Db, reference: string): Promise<string | null> {
  const match = /^(online|agency)_(\d+)$/.exec(reference.trim());
  if (!match) return null;
  const id = Number(match[2]);
  const [row] = match[1] === "online"
    ? await db.select({ email: applications.email }).from(applications).where(eq(applications.id, id)).limit(1)
    : await db.select({ email: agencyDossiers.email }).from(agencyDossiers).where(eq(agencyDossiers.id, id)).limit(1);
  return row?.email ? String(row.email).trim().toLowerCase() : null;
}

/**
 * Écoles, rentrées et scolarités. Lecture publique : uniquement le publié, sans site d'établissement ni provenance des montants.
 * Candidature : réservée au candidat connecté, avec consentement ; l'agence traite et dépose auprès de l'établissement.
 */
export const studyCatalogRouter = router({
  schools: publicProcedure.input(z.object({ countryCode })).query(({ input }) => guarded(async () => {
    const db = await requireDb();
    const institutions = await db.select().from(studyInstitutions).where(and(eq(studyInstitutions.countryCode, input.countryCode), eq(studyInstitutions.status, "published"))).orderBy(asc(studyInstitutions.name));
    return publishedSchoolsView(db, institutions);
  })),

  /** Vitrine publique : établissements publiés ET marqués partenaires par l'administration, tous pays confondus. */
  partnerShowcase: publicProcedure.input(z.object({ locale: z.enum(["fr", "en"]).optional() }).optional()).query(({ input }) => guarded(async () => {
    const db = await requireDb();
    const institutions = await db.select().from(studyInstitutions).where(and(eq(studyInstitutions.status, "published"), eq(studyInstitutions.agencyRelation, "partner"))).orderBy(asc(studyInstitutions.countryCode), asc(studyInstitutions.name)).limit(200);
    // Page anglaise : intitulés des pièces exigées et scolarités en anglais (les textes saisis par 3M restent tels quels).
    return publishedSchoolsView(db, institutions, input?.locale ?? "fr");
  })),

  myApplications: candidateProcedure.query(({ ctx }) => guarded(async () => {
    const db = await requireDb();
    const rows = await db.select().from(studyApplications).where(eq(studyApplications.candidateId, ctx.candidate.id)).orderBy(asc(studyApplications.preferenceRank), desc(studyApplications.submittedAt));
    if (rows.length === 0) return [];
    const intakes = await db.select().from(studyIntakes).where(inArray(studyIntakes.id, rows.map((row) => row.intakeId)));
    const programs = intakes.length ? await db.select().from(studyPrograms).where(inArray(studyPrograms.id, intakes.map((row) => row.programId))) : [];
    const institutions = programs.length ? await db.select().from(studyInstitutions).where(inArray(studyInstitutions.id, programs.map((row) => row.institutionId))) : [];
    const requiredDocuments = await loadProgramDocuments(db, programs.map((row) => row.id));
    const deposited = requiredDocuments.size ? await loadDepositedDocuments(db, { candidateId: ctx.candidate.id, email: ctx.candidate.email }) : [];
    return rows.map((row) => {
      const intake = intakes.find((item) => item.id === row.intakeId);
      const program = programs.find((item) => item.id === intake?.programId);
      const institution = institutions.find((item) => item.id === program?.institutionId);
      const comparison = compareProgramDocuments(requiredDocuments.get(program?.id ?? 0) ?? [], deposited);
      return {
        id: row.id,
        /** Pièces exigées par le programme et ce que 3M a déjà reçu (sans nom de fichier ni commentaire interne). */
        documents: comparison.rows.map(({ proofs: _proofs, ...item }) => item),
        rank: row.preferenceRank,
        status: row.status,
        statusLabel: STUDY_STATUS_LABELS[row.status],
        next: STUDY_STATUS_CLIENT_NEXT[row.status],
        institutionName: institution?.name ?? "Établissement",
        programName: program?.name ?? "Programme",
        intakeLabel: intake?.label ?? "",
        startDate: intake?.startDate ?? null,
        submittedAt: iso(row.submittedAt),
        lastStatusAt: iso(row.lastStatusAt),
        canWithdraw: !TERMINAL_STUDY_STATUSES.includes(row.status) && !["admission_letter_received", "visa_phase", "deposit_paid"].includes(row.status),
      };
    });
  })),

  /**
   * Demandes d'admission envoyées SANS compte avec la même adresse e-mail et pas encore suivies comme candidatures.
   * Le candidat qui crée son compte après sa demande la retrouve ici (avant, son espace ne montrait rien). Affichées seulement
   * une fois l'adresse e-mail confirmée : la confirmation prouve que la demande est bien la sienne.
   */
  myAdmissionRequests: candidateProcedure.query(({ ctx }) => guarded(async () => {
    const db = await requireDb();
    const emailVerified = Boolean((ctx.candidate as { emailVerified?: unknown }).emailVerified);
    const owned = await directRequestsOfCandidate(db, { id: ctx.candidate.id, email: ctx.candidate.email });
    if (owned.length === 0) return { emailVerified, requests: [] };
    if (!emailVerified) return { emailVerified, requests: [], hiddenCount: owned.length };
    const tracked = await db.select({ intakeId: studyApplications.intakeId }).from(studyApplications).where(eq(studyApplications.candidateId, ctx.candidate.id));
    const trackedIntakes = new Set(tracked.map((row) => row.intakeId));
    const pending = owned.filter((row) => !trackedIntakes.has(row.intakeId));
    const labels = await intakeLabels(db, Array.from(new Set(pending.map((row) => row.intakeId))));
    return {
      emailVerified,
      requests: pending.map((row) => ({
        evaluationId: row.id,
        dossierCode: row.referenceCode ?? "",
        target: labels.get(row.intakeId) ?? "Rentrée retirée du catalogue",
        createdAt: iso(row.createdAt),
      })),
    };
  })),

  applyToIntake: candidateProcedure.input(z.object({
    intakeId: z.number().int().positive(),
    consent: z.boolean().refine((value) => value === true, "Votre accord est nécessaire pour que l'agence prépare cette candidature."),
    note: text(1000),
  })).mutation(({ ctx, input }) => guarded(async () => {
    const db = await requireDb();
    const [intake] = await db.select().from(studyIntakes).where(and(eq(studyIntakes.id, input.intakeId), eq(studyIntakes.status, "published"))).limit(1);
    if (!intake) throw new TRPCError({ code: "NOT_FOUND", message: "Cette rentrée n'est plus proposée." });
    const [program] = await db.select().from(studyPrograms).where(and(eq(studyPrograms.id, intake.programId), eq(studyPrograms.status, "published"))).limit(1);
    const [institution] = program ? await db.select().from(studyInstitutions).where(and(eq(studyInstitutions.id, program.institutionId), eq(studyInstitutions.status, "published"))).limit(1) : [];
    if (!program || !institution) throw new TRPCError({ code: "NOT_FOUND", message: "Ce programme n'est plus proposé." });
    if (!canApplyToIntake(intake)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Les candidatures pour cette rentrée sont closes." });

    const existing = await db.select({ id: studyApplications.id, status: studyApplications.status }).from(studyApplications).where(and(eq(studyApplications.candidateId, ctx.candidate.id), eq(studyApplications.intakeId, intake.id))).limit(1);
    if (existing[0]) throw new TRPCError({ code: "CONFLICT", message: "Vous avez déjà postulé à cette rentrée." });
    const [{ active = 0 } = { active: 0 }] = await db.select({ active: sql<number>`count(*)` }).from(studyApplications).where(and(eq(studyApplications.candidateId, ctx.candidate.id), notInArray(studyApplications.status, [...TERMINAL_STUDY_STATUSES])));
    if (Number(active) >= MAX_ACTIVE_STUDY_APPLICATIONS) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Vous avez déjà ${MAX_ACTIVE_STUDY_APPLICATIONS} candidatures en cours. Retirez-en une ou parlez-en à votre conseiller.` });

    const created = await db.insert(studyApplications).values({
      candidateId: ctx.candidate.id,
      intakeId: intake.id,
      preferenceRank: Number(active) + 1,
      consentTextVersion: STUDY_CONSENT_VERSION,
      candidateNote: input.note,
    });
    const applicationId = Number((created as unknown as Array<{ insertId?: number }>)[0]?.insertId ?? 0);
    await db.insert(studyApplicationEvents).values({ applicationId, actorType: "candidate", actorId: ctx.candidate.id, action: "submitted", note: `${institution.name} · ${program.name} · ${intake.label}`.slice(0, 1000) });
    try {
      await db.insert(adminNotifications).values({
        type: "new_contact_message",
        title: "Nouvelle candidature études",
        message: `${ctx.candidate.fullName} — ${institution.name} — ${program.name} (${intake.label})`.slice(0, 1000),
        relatedId: `study_application:${applicationId}`,
        targetAdminType: "accompagnement",
      });
      await db.insert(clientNotifications).values({
        candidateId: ctx.candidate.id,
        type: "study_application",
        title: "Candidature études reçue",
        body: `Votre candidature à ${institution.name} (${program.name}, ${intake.label}) est reçue. Votre conseiller vérifie vos pièces avant de la déposer.`,
        actionUrl: "/mon-espace",
        isRead: false,
      });
    } catch {
      // Les notifications ne doivent jamais faire échouer la candidature elle-même.
    }
    await emailStudyTeam({
      title: "Nouvelle candidature études (compte)",
      reference: `study_application:${applicationId}`,
      lines: [`Candidat : ${ctx.candidate.fullName}`, `Rentrée : ${institution.name} · ${program.name} · ${intake.label}`, `Vœu n° ${Number(active) + 1}`],
    });
    return { id: applicationId, rank: Number(active) + 1 };
  })),

  withdraw: candidateProcedure.input(z.object({ applicationId: z.number().int().positive() })).mutation(({ ctx, input }) => guarded(async () => {
    const db = await requireDb();
    const [row] = await db.select().from(studyApplications).where(and(eq(studyApplications.id, input.applicationId), eq(studyApplications.candidateId, ctx.candidate.id))).limit(1);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Candidature introuvable." });
    if (!isStudyStatusChangeAllowed(row.status, "withdrawn") || ["admission_letter_received", "visa_phase", "deposit_paid"].includes(row.status)) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Cette candidature est trop avancée pour être retirée ici : contactez votre conseiller." });
    }
    await db.update(studyApplications).set({ status: "withdrawn", lastStatusAt: new Date() }).where(eq(studyApplications.id, row.id));
    await db.insert(studyApplicationEvents).values({ applicationId: row.id, actorType: "candidate", actorId: ctx.candidate.id, action: "withdrawn" });
    return { ok: true as const };
  })),

  /**
   * Demande d'admission SANS compte, depuis la vitrine : ouvre une fiche candidat (évaluation « études ») rattachée à la
   * rentrée par evaluations.acquisitionCampaign = « admission:<id> », comme la candidature directe aux offres d'emploi.
   * Les pièces se déposent ensuite avec le jeton renvoyé (evaluation.uploadSupportingDocument).
   */
  requestAdmissionDirect: publicProcedure.input(z.object({
    intakeId: z.number().int().positive(),
    fullName: z.string().trim().min(2, "Indiquez votre nom complet.").max(255),
    email: z.string().trim().email("Adresse e-mail invalide.").max(320),
    whatsappPhone: z.string().trim().min(8, "Numéro WhatsApp invalide.").max(50),
    nationality: z.string().trim().max(100).optional(),
    currentCity: z.string().trim().max(100).optional(),
    educationLevel: z.string().trim().min(2, "Indiquez votre niveau d'études.").max(100),
    lastDiploma: z.string().trim().max(255).optional(),
    fieldOfStudy: z.string().trim().max(255).optional(),
    frenchLevel: z.string().trim().max(50).optional(),
    englishLevel: z.string().trim().max(50).optional(),
    note: z.string().trim().max(1500).optional(),
    consent: z.boolean().refine((value) => value === true, "Votre accord est nécessaire pour envoyer la demande."),
    acquisitionSource: z.enum(["facebook", "whatsapp", "direct", "other"]).default("direct"),
    /** Champ piège invisible : rempli seulement par les robots. */
    website: z.string().max(200).optional(),
  })).mutation(({ ctx, input }) => guarded(async () => {
    evaluationSubmissionGuard.assertAllowed(ctx?.req, input.email);
    const db = await requireDb();
    const [intake] = await db.select().from(studyIntakes).where(and(eq(studyIntakes.id, input.intakeId), eq(studyIntakes.status, "published"))).limit(1);
    const [program] = intake ? await db.select().from(studyPrograms).where(and(eq(studyPrograms.id, intake.programId), eq(studyPrograms.status, "published"))).limit(1) : [];
    const [institution] = program ? await db.select().from(studyInstitutions).where(and(eq(studyInstitutions.id, program.institutionId), eq(studyInstitutions.status, "published"))).limit(1) : [];
    if (!intake || !program || !institution) throw new TRPCError({ code: "NOT_FOUND", message: "Cette rentrée n'est plus proposée. Choisissez une autre rentrée ou contactez un conseiller." });
    if (!canApplyToIntake(intake)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Les candidatures pour cette rentrée sont closes." });
    if (input.website) {
      logger.info("study_catalog.direct_admission_honeypot", { intakeId: input.intakeId });
      return { success: true as const, duplicate: false as const, evaluationId: 0, dossierCode: "", documentUploadToken: "", emailSent: false };
    }
    const email = input.email.toLowerCase();
    const campaign = admissionCampaign(intake.id);
    const [already] = await db.select({ id: evaluations.id, referenceCode: evaluations.referenceCode }).from(evaluations).where(and(evaluationEmailMatches(email), eq(evaluations.acquisitionCampaign, campaign))).limit(1);
    if (already) return { success: true as const, duplicate: true as const, evaluationId: already.id, dossierCode: already.referenceCode ?? "", documentUploadToken: createEvaluationUploadToken(already.id, email), emailSent: false };

    const countryName = COUNTRY_NAMES.get(institution.countryCode) ?? institution.countryCode;
    const destination = normalizeDestination({ destinationCountry: countryName, projectType: "etudes" });
    const target = `${institution.name} · ${program.name} · ${intake.label}`;
    const dossierCode = generateDossierCode();
    const inserted = await db.insert(evaluations).values({
      fullName: input.fullName,
      email,
      phone: input.whatsappPhone,
      nationality: input.nationality || undefined,
      cityOfResidence: input.currentCity || undefined,
      educationLevel: input.educationLevel,
      diplomaTitle: input.lastDiploma || undefined,
      fieldOfStudy: input.fieldOfStudy || undefined,
      frenchLevel: input.frenchLevel || undefined,
      englishLevel: input.englishLevel || undefined,
      destinationCategory: destination.destinationCategory,
      destinationCountry: destination.destinationCountry || countryName,
      visaType: destination.visaType,
      projectType: "etudes",
      message: [`Demande d'admission : ${target}`, input.note].filter(Boolean).join("\n\n").slice(0, 3000),
      projectDetailsJson: JSON.stringify({
        source: "universites_partenaires",
        admission: { intakeId: intake.id, intakeLabel: intake.label, startDate: intake.startDate, programId: program.id, programName: program.name, level: program.level, institutionId: institution.id, institutionName: institution.name, countryCode: institution.countryCode, partner: institution.agencyRelation === "partner" },
        destinationCountry: countryName,
        projectType: "etudes",
        currentCity: input.currentCity,
        educationLevel: input.educationLevel,
        lastDiploma: input.lastDiploma,
        fieldOfStudy: input.fieldOfStudy,
        languages: [input.frenchLevel ? `Français ${input.frenchLevel}` : "", input.englishLevel ? `Anglais ${input.englishLevel}` : ""].filter(Boolean).join(", "),
        admissionRequestConsentVersion: ADMISSION_REQUEST_CONSENT_VERSION,
        admissionRequestConsentAt: new Date().toISOString(),
      }),
      acquisitionSource: input.acquisitionSource,
      acquisitionCampaign: campaign,
      referenceCode: dossierCode,
      reviewDeadline: new Date(Date.now() + 24 * 60 * 60 * 1000),
      status: "pending",
    }).$returningId();
    const evaluationId = inserted[0]?.id;
    if (!evaluationId) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "La demande n'a pas pu être enregistrée. Réessayez dans quelques instants." });
    // Même suite que l'évaluation gratuite : dossier « reçu » ouvert tout de suite, revue humaine, bilan automatique.
    await openStructuredEvaluation(evaluationId);
    try {
      await db.insert(adminNotifications).values({ type: "new_evaluation", title: "Demande d'admission (sans compte)", message: `${input.fullName} — ${target}`.slice(0, 1000), relatedId: `evaluation_${evaluationId}`, targetAdminType: "accompagnement" });
    } catch {
      // La notification ne doit jamais faire échouer la demande.
    }
    try {
      await notifyOwner({ title: `Demande d'admission : ${institution.name}`, content: `**Rentrée :** ${target} (${countryName})\n**Candidat :** ${input.fullName}\n**Niveau :** ${input.educationLevel}` });
    } catch {
      // Service de notification indisponible : la demande est enregistrée.
    }
    await emailStudyTeam({
      title: "Demande d'admission sans compte",
      reference: dossierCode,
      lines: [`Candidat : ${input.fullName}`, `Rentrée : ${target} (${countryName})`, `Niveau : ${input.educationLevel}`],
    });
    const emailSent = await sendEvaluationReceptionEmail({ to: email, fullName: input.fullName, referenceCode: dossierCode, destinationCountry: countryName }).catch(() => false);
    if (emailSent) await db.update(evaluations).set({ receiptSentAt: new Date() }).where(eq(evaluations.id, evaluationId));
    triggerBilanAuto(evaluationId);
    return { success: true as const, duplicate: false as const, evaluationId, dossierCode, documentUploadToken: createEvaluationUploadToken(evaluationId, email), emailSent };
  })),

  // ─── Administration ────────────────────────────────────────────────────────────────────────────

  adminTree: publicProcedure.input(z.object({ sessionToken: session, countryCode: countryCode.optional() })).query(({ input }) => guarded(async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const institutions = await db.select().from(studyInstitutions).where(input.countryCode ? eq(studyInstitutions.countryCode, input.countryCode) : undefined).orderBy(asc(studyInstitutions.countryCode), asc(studyInstitutions.name)).limit(300);
    const ids = institutions.map((row) => row.id);
    const programs = ids.length ? await db.select().from(studyPrograms).where(inArray(studyPrograms.institutionId, ids)).orderBy(asc(studyPrograms.name)) : [];
    const programIds = programs.map((row) => row.id);
    const [intakes, fees] = programIds.length
      ? await Promise.all([
        db.select().from(studyIntakes).where(inArray(studyIntakes.programId, programIds)).orderBy(asc(studyIntakes.startDate)),
        db.select().from(studyTuitionFees).where(inArray(studyTuitionFees.programId, programIds)).orderBy(desc(studyTuitionFees.academicYear)),
      ])
      : [[], []];
    const documents = await loadProgramDocuments(db, programIds);
    return { institutions, programs, intakes, fees, programDocuments: Object.fromEntries(Array.from(documents.entries())) };
  })),

  adminSaveInstitution: publicProcedure.input(z.object({
    sessionToken: session,
    id: z.number().int().positive().optional(),
    countryCode,
    city: text(120),
    name: z.string().trim().min(2).max(255),
    institutionType: z.enum(INSTITUTION_TYPES),
    publicPrivate: z.enum(["public", "private"]).nullish().transform((value) => value ?? null),
    accreditationNote: text(500),
    adminWebsite: text(600),
    agencyRelation: z.enum(["partner", "listed"]),
    status,
    markChecked: z.boolean().optional(),
  })).mutation(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const { sessionToken: _token, id, markChecked, ...values } = input;
    const checked = checkedFields(markChecked);
    if (values.status === "published") {
      let checkedAt: Date | null = (checked as { checkedAt?: Date }).checkedAt ?? null;
      if (!checkedAt && id) checkedAt = (await db.select({ checkedAt: studyInstitutions.checkedAt }).from(studyInstitutions).where(eq(studyInstitutions.id, id)).limit(1))[0]?.checkedAt ?? null;
      refuseIfBlocked(institutionPublishBlockers({ name: values.name, countryCode: values.countryCode, accreditationNote: values.accreditationNote, checkedAt }));
    }
    let savedId = id ?? 0;
    if (id) await db.update(studyInstitutions).set({ ...values, ...checked }).where(eq(studyInstitutions.id, id));
    else {
      const created = await db.insert(studyInstitutions).values({ ...values, countryCode: values.countryCode, name: values.name, ...checked });
      savedId = Number((created as unknown as Array<{ insertId?: number }>)[0]?.insertId ?? 0);
    }
    await audit(db, admin, "study_catalog.institution_saved", savedId, `${values.countryCode} ${values.name} (${values.status})`);
    return { id: savedId };
  })),

  adminSaveProgram: publicProcedure.input(z.object({
    sessionToken: session,
    id: z.number().int().positive().optional(),
    institutionId: z.number().int().positive(),
    name: z.string().trim().min(2).max(255),
    level: z.enum(STUDY_LEVELS),
    field: text(160),
    teachingLanguage: text(80),
    durationMonths: z.number().int().min(1).max(120).nullish().transform((value) => value ?? null),
    mode: z.enum(STUDY_MODES),
    admissionNote: text(3000),
    languageNote: text(500),
    status,
    markChecked: z.boolean().optional(),
    /** Pièces exigées par l'établissement pour ce programme. Absent = liste inchangée ; [] = liste vidée. */
    requiredDocuments: z.array(z.object({
      kind: z.enum(PROGRAM_DOCUMENT_KINDS),
      label: text(PROGRAM_DOCUMENT_LABEL_MAX),
      required: z.boolean(),
      note: text(PROGRAM_DOCUMENT_NOTE_MAX),
    })).max(MAX_PROGRAM_DOCUMENTS).optional(),
  })).mutation(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const { sessionToken: _token, id, markChecked, requiredDocuments, ...values } = input;
    const [institution] = await db.select({ id: studyInstitutions.id }).from(studyInstitutions).where(eq(studyInstitutions.id, values.institutionId)).limit(1);
    if (!institution) throw new TRPCError({ code: "NOT_FOUND", message: "Établissement introuvable." });
    const checked = checkedFields(markChecked);
    let savedId = id ?? 0;
    if (id) await db.update(studyPrograms).set({ ...values, ...checked }).where(eq(studyPrograms.id, id));
    else {
      const created = await db.insert(studyPrograms).values({ ...values, ...checked });
      savedId = Number((created as unknown as Array<{ insertId?: number }>)[0]?.insertId ?? 0);
    }
    if (requiredDocuments && savedId > 0) {
      const items = normalizeProgramDocuments(requiredDocuments);
      await saveProgramDocuments(db, savedId, items, admin.email ?? null);
      await audit(db, admin, "study_catalog.program_documents_saved", savedId, `${items.length} pièce(s) exigée(s) dont ${items.filter((item) => item.required).length} obligatoire(s)`);
    }
    await audit(db, admin, "study_catalog.program_saved", savedId, `${values.name} (${values.status})`);
    return { id: savedId };
  })),

  adminSaveIntake: publicProcedure.input(z.object({
    sessionToken: session,
    id: z.number().int().positive().optional(),
    programId: z.number().int().positive(),
    label: z.string().trim().min(2).max(120),
    startDate: isoDay,
    applicationsOpenAt: optionalDay,
    applicationDeadline: optionalDay,
    documentsDeadline: optionalDay,
    availability: z.enum(INTAKE_AVAILABILITIES),
    status,
  })).mutation(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const { sessionToken: _token, id, ...values } = input;
    const [program] = await db.select({ id: studyPrograms.id }).from(studyPrograms).where(eq(studyPrograms.id, values.programId)).limit(1);
    if (!program) throw new TRPCError({ code: "NOT_FOUND", message: "Programme introuvable." });
    if (values.status === "published") refuseIfBlocked(intakePublishBlockers(values));
    const stamped = { ...values, checkedAt: new Date() };
    let savedId = id ?? 0;
    if (id) await db.update(studyIntakes).set(stamped).where(eq(studyIntakes.id, id));
    else {
      const created = await db.insert(studyIntakes).values(stamped);
      savedId = Number((created as unknown as Array<{ insertId?: number }>)[0]?.insertId ?? 0);
    }
    await audit(db, admin, "study_catalog.intake_saved", savedId, `${values.label} ${values.startDate} (${values.status})`);
    return { id: savedId };
  })),

  adminSaveFee: publicProcedure.input(z.object({
    sessionToken: session,
    id: z.number().int().positive().optional(),
    programId: z.number().int().positive(),
    academicYear: z.string().trim().min(9).max(9),
    studentCategory: z.enum(STUDENT_CATEGORIES),
    amount: z.number().positive().max(10_000_000),
    currency: z.string().trim().toUpperCase().length(3),
    period: z.enum(TUITION_PERIODS),
    applicationFee: z.number().min(0).max(1_000_000).nullish().transform((value) => value ?? null),
    extraNote: text(500),
    sourceNote: text(500),
    status,
    markChecked: z.boolean().optional(),
  })).mutation(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const { sessionToken: _token, id, markChecked, amount, applicationFee, ...rest } = input;
    const [program] = await db.select({ id: studyPrograms.id }).from(studyPrograms).where(eq(studyPrograms.id, rest.programId)).limit(1);
    if (!program) throw new TRPCError({ code: "NOT_FOUND", message: "Programme introuvable." });
    const checked = checkedFields(markChecked);
    if (rest.status === "published") {
      let checkedAt: Date | null = (checked as { checkedAt?: Date }).checkedAt ?? null;
      if (!checkedAt && id) checkedAt = (await db.select({ checkedAt: studyTuitionFees.checkedAt }).from(studyTuitionFees).where(eq(studyTuitionFees.id, id)).limit(1))[0]?.checkedAt ?? null;
      refuseIfBlocked(feePublishBlockers({ amount, currency: rest.currency, academicYear: rest.academicYear, sourceNote: rest.sourceNote, checkedAt }));
    }
    const values = { ...rest, amount: amount.toFixed(2), applicationFee: applicationFee === null ? null : applicationFee.toFixed(2), ...checked };
    let savedId = id ?? 0;
    if (id) await db.update(studyTuitionFees).set(values).where(eq(studyTuitionFees.id, id));
    else {
      const created = await db.insert(studyTuitionFees).values(values);
      savedId = Number((created as unknown as Array<{ insertId?: number }>)[0]?.insertId ?? 0);
    }
    await audit(db, admin, "study_catalog.fee_saved", savedId, `programme ${rest.programId} ${rest.academicYear} ${rest.currency} (${rest.status})`);
    return { id: savedId };
  })),

  adminDelete: publicProcedure.input(z.object({ sessionToken: session, kind: z.enum(["institution", "program", "intake", "fee"]), id: z.number().int().positive() })).mutation(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    // Une rentrée déjà demandée par un candidat ne se supprime pas : on la retire (statut « retirée »).
    const intakeIds = async (programIds: number[]) => programIds.length ? (await db.select({ id: studyIntakes.id }).from(studyIntakes).where(inArray(studyIntakes.programId, programIds))).map((row) => row.id) : [];
    const programIdsOf = async (institutionId: number) => (await db.select({ id: studyPrograms.id }).from(studyPrograms).where(eq(studyPrograms.institutionId, institutionId))).map((row) => row.id);
    const hasApplications = async (ids: number[]) => ids.length ? Number((await db.select({ n: sql<number>`count(*)` }).from(studyApplications).where(inArray(studyApplications.intakeId, ids)))[0]?.n ?? 0) > 0 : false;
    if (input.kind === "intake") {
      if (await hasApplications([input.id])) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Des candidatures existent pour cette rentrée : passez-la en « retirée » au lieu de la supprimer." });
      await db.delete(studyIntakes).where(eq(studyIntakes.id, input.id));
    } else if (input.kind === "fee") {
      await db.delete(studyTuitionFees).where(eq(studyTuitionFees.id, input.id));
    } else if (input.kind === "program") {
      const ids = await intakeIds([input.id]);
      if (await hasApplications(ids)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Des candidatures existent pour ce programme : passez-le en « retiré »." });
      if (ids.length) await db.delete(studyIntakes).where(inArray(studyIntakes.id, ids));
      await db.delete(studyTuitionFees).where(eq(studyTuitionFees.programId, input.id));
      await db.delete(studyPrograms).where(eq(studyPrograms.id, input.id));
      await deleteProgramDocuments(db, input.id);
    } else {
      const programIds = await programIdsOf(input.id);
      const ids = await intakeIds(programIds);
      if (await hasApplications(ids)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Des candidatures existent pour cet établissement : passez-le en « retiré »." });
      if (ids.length) await db.delete(studyIntakes).where(inArray(studyIntakes.id, ids));
      if (programIds.length) {
        await db.delete(studyTuitionFees).where(inArray(studyTuitionFees.programId, programIds));
        await db.delete(studyPrograms).where(inArray(studyPrograms.id, programIds));
        for (const programId of programIds) await deleteProgramDocuments(db, programId);
      }
      await db.delete(studyInstitutions).where(eq(studyInstitutions.id, input.id));
    }
    await audit(db, admin, "study_catalog.deleted", input.id, input.kind);
    return { ok: true as const };
  })),

  adminApplications: publicProcedure.input(z.object({ sessionToken: session, status: z.enum(STUDY_APPLICATION_STATUSES).optional() })).query(({ input }) => guarded(async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const rows = await db.select().from(studyApplications).where(input.status ? eq(studyApplications.status, input.status) : undefined).orderBy(desc(studyApplications.lastStatusAt)).limit(200);
    return adminApplicationRows(db, rows);
  })),

  /** Fiche 360 : les candidatures études d'un candidat (compte), avec la même action de suivi que la file globale. */
  adminCandidateApplications: publicProcedure.input(z.object({ sessionToken: session, candidateId: z.number().int().positive() })).query(({ input }) => guarded(async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const rows = await db.select().from(studyApplications).where(eq(studyApplications.candidateId, input.candidateId)).orderBy(asc(studyApplications.preferenceRank), desc(studyApplications.submittedAt)).limit(20);
    return adminApplicationRows(db, rows);
  })),

  /** Demandes d'admission SANS compte (fiches candidat ouvertes depuis la vitrine des universités partenaires). */
  /**
   * Fiche 360 : pour chaque candidature études (compte) et chaque demande d'admission sans compte de la personne, les
   * pièces exigées par le programme comparées aux pièces déposées, toutes sources confondues. Lecture seule.
   */
  adminCandidateProgramDocuments: publicProcedure.input(z.object({
    sessionToken: session,
    candidateRef: z.string().trim().max(40).optional(),
    candidateId: z.number().int().nonnegative().optional(),
  })).query(({ input }) => guarded(async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    let email = input.candidateRef ? await emailOfCandidateReference(db, input.candidateRef) : null;
    let candidateId = input.candidateId && input.candidateId > 0 ? input.candidateId : 0;
    if (candidateId && !email) email = (await db.select({ email: candidates.email }).from(candidates).where(eq(candidates.id, candidateId)).limit(1))[0]?.email?.toLowerCase() ?? null;
    if (!candidateId && email) candidateId = (await db.select({ id: candidates.id }).from(candidates).where(sql`LOWER(${candidates.email}) = ${email}`).limit(1))[0]?.id ?? 0;
    if (!candidateId && !email) return [];

    const applicationsRows = candidateId
      ? await db.select({ id: studyApplications.id, intakeId: studyApplications.intakeId, status: studyApplications.status }).from(studyApplications).where(and(eq(studyApplications.candidateId, candidateId), notInArray(studyApplications.status, ["withdrawn"]))).limit(20)
      : [];
    const requests = email
      ? await db.select({ id: evaluations.id, campaign: evaluations.acquisitionCampaign }).from(evaluations).where(and(sql`LOWER(${evaluations.email}) = ${email}`, like(evaluations.acquisitionCampaign, `${ADMISSION_CAMPAIGN_PREFIX}%`))).limit(20)
      : [];
    const targets = [
      ...applicationsRows.map((row) => ({ source: "application" as const, id: row.id, intakeId: row.intakeId })),
      ...requests.map((row) => ({ source: "admission_request" as const, id: row.id, intakeId: intakeIdFromAdmissionCampaign(row.campaign) ?? 0 })).filter((row) => row.intakeId > 0),
    ];
    if (targets.length === 0) return [];
    const intakeIds = Array.from(new Set(targets.map((row) => row.intakeId)));
    const [labels, programOfIntake] = await Promise.all([intakeLabels(db, intakeIds), intakePrograms(db, intakeIds)]);
    const requiredDocuments = await loadProgramDocuments(db, Array.from(programOfIntake.values()));
    const deposited = await loadDepositedDocuments(db, { candidateId, email, evaluationIds: requests.map((row) => row.id) });
    // Une même rentrée demandée avec et sans compte n'apparaît qu'une fois (la candidature du compte prime).
    const seen = new Set<number>();
    return targets.filter((row) => (seen.has(row.intakeId) ? false : (seen.add(row.intakeId), true))).map((row) => {
      const items = requiredDocuments.get(programOfIntake.get(row.intakeId) ?? 0) ?? [];
      return {
        key: `${row.source}:${row.id}`,
        source: row.source,
        target: labels.get(row.intakeId) ?? "Rentrée retirée du catalogue",
        hasList: items.length > 0,
        ...compareProgramDocuments(items, deposited),
      };
    });
  })),

  adminDirectAdmissionRequests: publicProcedure.input(z.object({ sessionToken: session })).query(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const rows = await db.select({
      id: evaluations.id,
      referenceCode: evaluations.referenceCode,
      fullName: evaluations.fullName,
      email: evaluations.email,
      phone: evaluations.phone,
      educationLevel: evaluations.educationLevel,
      cityOfResidence: evaluations.cityOfResidence,
      campaign: evaluations.acquisitionCampaign,
      status: evaluations.status,
      createdAt: evaluations.createdAt,
    }).from(evaluations).where(like(evaluations.acquisitionCampaign, `${ADMISSION_CAMPAIGN_PREFIX}%`)).orderBy(desc(evaluations.createdAt)).limit(200);
    if (rows.length === 0) return [];
    const intakeIds = Array.from(new Set(rows.map((row) => intakeIdFromAdmissionCampaign(row.campaign)).filter((id): id is number => id !== null)));
    const labels = await intakeLabels(db, intakeIds);
    const documents = await db.select({ evaluationId: clientDocuments.evaluationId, documentType: clientDocuments.documentType, documentName: clientDocuments.documentName, status: clientDocuments.verificationStatus }).from(clientDocuments).where(inArray(clientDocuments.evaluationId, rows.map((row) => row.id)));
    const programOfIntake = await intakePrograms(db, intakeIds);
    const requiredDocuments = await loadProgramDocuments(db, Array.from(programOfIntake.values()));
    // Compte créé ensuite avec la même adresse : la demande peut devenir une candidature suivie (étapes + e-mails au candidat).
    const emails = Array.from(new Set(rows.map((row) => row.email.trim().toLowerCase())));
    const accounts = emails.length
      ? await db.select({ id: candidates.id, email: candidates.email }).from(candidates).where(inArray(sql`LOWER(${candidates.email})`, emails))
      : [];
    const accountByEmail = new Map(accounts.map((account) => [account.email.trim().toLowerCase(), account.id]));
    const accountIds = accounts.map((account) => account.id);
    const tracked = accountIds.length && intakeIds.length
      ? await db.select({ id: studyApplications.id, candidateId: studyApplications.candidateId, intakeId: studyApplications.intakeId, status: studyApplications.status }).from(studyApplications).where(and(inArray(studyApplications.candidateId, accountIds), inArray(studyApplications.intakeId, intakeIds)))
      : [];
    await audit(db, admin, "study_direct_requests.viewed", "all", `${rows.length} demande(s) d'admission sans compte consultée(s)`);
    return rows.map((row) => {
      const intakeId = intakeIdFromAdmissionCampaign(row.campaign);
      const accountCandidateId = accountByEmail.get(row.email.trim().toLowerCase()) ?? null;
      const application = accountCandidateId && intakeId ? tracked.find((item) => item.candidateId === accountCandidateId && item.intakeId === intakeId) ?? null : null;
      return {
        /** Compte candidat qui porte la même adresse e-mail (null : pas encore de compte). */
        accountCandidateId,
        /** Candidature suivie déjà ouverte pour cette rentrée (null : pas encore). */
        trackedApplication: application ? { id: application.id, status: application.status, statusLabel: STUDY_STATUS_LABELS[application.status as StudyApplicationStatus] } : null,
        evaluationId: row.id,
        candidateRef: `evaluation_${row.id}`,
        dossierCode: row.referenceCode,
        fullName: row.fullName,
        email: row.email,
        phone: row.phone,
        educationLevel: row.educationLevel,
        city: row.cityOfResidence,
        status: row.status,
        target: intakeId ? labels.get(intakeId) ?? "Rentrée retirée du catalogue" : "Rentrée inconnue",
        documentTypes: Array.from(new Set(documents.filter((item) => item.evaluationId === row.id).map((item) => item.documentType))),
        /** Pièces obligatoires du programme encore manquantes ou refusées parmi celles envoyées avec la demande. */
        missingRequired: intakeId && programOfIntake.has(intakeId)
          ? compareProgramDocuments(requiredDocuments.get(programOfIntake.get(intakeId) ?? 0) ?? [], documents.filter((item) => item.evaluationId === row.id).map((item) => ({ type: item.documentType, name: item.documentName, status: item.status }))).missingLabels
          : [],
        createdAt: iso(row.createdAt),
      };
    });
  })),

  /**
   * Transforme une demande d'admission SANS compte en candidature suivie, une fois que la personne a créé son compte avec la
   * même adresse e-mail. Elle retrouve alors l'étape de sa candidature dans son espace et reçoit un e-mail à chaque étape.
   * L'accord donné dans la demande vaut accord de candidature (version enregistrée) ; la limite de trois vœux actifs s'applique.
   */
  adminConvertAdmissionRequest: publicProcedure.input(z.object({ sessionToken: session, evaluationId: z.number().int().positive() })).mutation(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const [request] = await db.select({ id: evaluations.id, email: evaluations.email, campaign: evaluations.acquisitionCampaign, candidateId: evaluations.candidateId, referenceCode: evaluations.referenceCode })
      .from(evaluations).where(eq(evaluations.id, input.evaluationId)).limit(1);
    const intakeId = intakeIdFromAdmissionCampaign(request?.campaign);
    if (!request || !intakeId) throw new TRPCError({ code: "NOT_FOUND", message: "Demande d'admission introuvable." });
    const [account] = await db.select({ id: candidates.id, fullName: candidates.fullName }).from(candidates).where(sql`LOWER(${candidates.email}) = ${request.email.trim().toLowerCase()}`).limit(1);
    if (!account) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Aucun compte candidat avec cette adresse e-mail : invitez la personne à créer son espace avec la même adresse, puis recommencez." });
    if (request.candidateId !== null && request.candidateId !== account.id) throw new TRPCError({ code: "CONFLICT", message: "Cette demande est déjà rattachée à un autre compte." });
    const [intake] = await db.select().from(studyIntakes).where(eq(studyIntakes.id, intakeId)).limit(1);
    if (!intake) throw new TRPCError({ code: "NOT_FOUND", message: "Cette rentrée a été supprimée du catalogue." });
    const [existing] = await db.select({ id: studyApplications.id }).from(studyApplications).where(and(eq(studyApplications.candidateId, account.id), eq(studyApplications.intakeId, intakeId))).limit(1);
    if (existing) return { applicationId: existing.id, alreadyTracked: true as const, candidateEmailed: false };
    const [{ active = 0 } = { active: 0 }] = await db.select({ active: sql<number>`count(*)` }).from(studyApplications).where(and(eq(studyApplications.candidateId, account.id), notInArray(studyApplications.status, [...TERMINAL_STUDY_STATUSES])));
    if (Number(active) >= MAX_ACTIVE_STUDY_APPLICATIONS) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Ce candidat a déjà ${MAX_ACTIVE_STUDY_APPLICATIONS} candidatures en cours : il doit en retirer une avant.` });
    const created = await db.insert(studyApplications).values({
      candidateId: account.id,
      intakeId,
      preferenceRank: Number(active) + 1,
      consentTextVersion: ADMISSION_REQUEST_CONSENT_VERSION,
      candidateNote: null,
    });
    const applicationId = Number((created as unknown as Array<{ insertId?: number }>)[0]?.insertId ?? 0);
    await db.insert(studyApplicationEvents).values({ applicationId, actorType: "admin", actorId: admin.id, action: "converted_from_admission_request", note: `evaluation_${request.id}${request.referenceCode ? ` (${request.referenceCode})` : ""}` });
    if (request.candidateId === null) await db.update(evaluations).set({ candidateId: account.id }).where(eq(evaluations.id, request.id));
    const labels = await intakeLabels(db, [intakeId]);
    const relay = await relayStudyToCandidate(db, {
      candidateId: account.id,
      title: "Votre demande d'admission est suivie dans votre espace",
      body: `${labels.get(intakeId) ?? "Votre rentrée"} : votre demande envoyée sans compte est maintenant une candidature suivie. ${STUDY_STATUS_CLIENT_NEXT.submitted_to_agency}`,
      reference: request.referenceCode,
    });
    await audit(db, admin, "study_catalog.admission_request_converted", applicationId, `evaluation_${request.id} -> candidature ${applicationId} (candidat ${account.id})`);
    return { applicationId, alreadyTracked: false as const, candidateEmailed: relay.emailed };
  })),

  adminSetApplicationStatus: publicProcedure.input(z.object({
    sessionToken: session,
    applicationId: z.number().int().positive(),
    status: z.enum(STUDY_APPLICATION_STATUSES),
    adminNote: text(2000),
    institutionReference: text(120),
    notifyCandidate: z.boolean().default(true),
  })).mutation(({ input }) => guarded(async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const [row] = await db.select().from(studyApplications).where(eq(studyApplications.id, input.applicationId)).limit(1);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Candidature introuvable." });
    const changed = row.status !== input.status;
    if (changed && !isStudyStatusChangeAllowed(row.status as StudyApplicationStatus, input.status)) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Une candidature retirée ou non retenue ne se rouvre pas : le candidat peut postuler à nouveau." });
    }
    await db.update(studyApplications).set({
      status: input.status,
      adminNote: input.adminNote,
      institutionReference: input.institutionReference,
      ...(changed ? { lastStatusAt: new Date() } : {}),
    }).where(eq(studyApplications.id, row.id));
    await db.insert(studyApplicationEvents).values({ applicationId: row.id, actorType: "admin", actorId: admin.id, action: changed ? `status:${input.status}` : "note", note: input.adminNote?.slice(0, 1000) ?? null });
    let candidateEmailed = false;
    if (changed && input.notifyCandidate) {
      // Notification dans l'espace ET e-mail : la relance ne dépend plus d'une connexion du candidat.
      const labels = await intakeLabels(db, [row.intakeId]);
      const target = labels.get(row.intakeId);
      const relay = await relayStudyToCandidate(db, {
        candidateId: row.candidateId,
        title: `Candidature études : ${STUDY_STATUS_LABELS[input.status]}`,
        body: [target ? `${target}.` : "", STUDY_STATUS_CLIENT_NEXT[input.status]].filter(Boolean).join(" "),
        reference: `Candidature études n° ${row.id}`,
      });
      candidateEmailed = relay.emailed;
    }
    await audit(db, admin, "study_catalog.application_status", row.id, `${row.status} -> ${input.status}`);
    return { ok: true as const, changed, candidateEmailed };
  })),
});
