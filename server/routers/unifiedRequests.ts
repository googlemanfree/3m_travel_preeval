import { TRPCError } from "@trpc/server";
import { isWhatsAppConfigured } from "../whatsappService";
import { absoluteSiteUrl, sendBilanPdfByWhatsApp } from "../services/bilanFollowUpActions";
import { evaluationDisplayReference } from "../../shared/evaluationReference";
import { isProvisionalReference } from "../../shared/accountKeys";
import { agencyMirrorKey, isEvalAgencyShell } from "../../shared/evalAgencyShell";
import { allocateDraftKey } from "../services/accountKeyAllocator";
import { randomInt } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, like } from "drizzle-orm";
import { z } from "zod";
import {
  adminAccounts,
  agencyDossiers,
  applications,
  agencyDossierDocuments,
  candidateFiles,
  candidateMessages,
  candidates,
  consultationRequests,
  contactMessages,
  evaluationEmails,
  evaluations,
  flightBookingRequests,
  insuranceRequests,
  digitalServiceRequests,
  profileEvaluations,
  translationRequests,
  tourismServiceRequests,
  adminNotifications,
} from "../../drizzle/schema";
import { cases, caseActivityLogs, clientNotifications, evaluationBilanVersions, unifiedClientRequestHistory, unifiedClientRequests } from "../../drizzle/caseTrackingSchema";
import { getDb } from "../db";
import { publicProcedure, router } from "../_core/trpc";
import { requireValidAdminSession } from "./adminAuth";
import { generateEvaluationReportHTML } from "../evaluationService";
import { bilanPlainText, inspectBilan, toBilanHtml } from "../../shared/bilanContent";
import { bilanVariablesFrom, draftExtras, resolveBilanVariables } from "../../shared/bilanVariables";
import { foreignNameIn, reviewBilan } from "../../shared/bilanReview";
import { bilanIdentityError } from "../services/bilanIdentityGuard";
import { proposedOpeningFee } from "../../shared/openingFee";
import { frameBrandedDocument, renderBrandedEmailHtml } from "../../shared/brandLetterhead";
import { sendEmail } from "../_core/email";
import { acknowledgeBilanSent } from "../services/bilanReceipts";
import { createFinalEvaluationPdf } from "../evaluationBilanPdfService";
import { storageGetSignedUrl } from "../storage";
import { evaluationDestinations, generateDestinationEvaluationDraft } from "../services/destinationEvaluationDraft";
import { buildCandidateSpaceAccessUrl } from "../services/candidateAccessLink";
import { normalizeAdminMessage, richTextToPlainText, sanitizeRichTextHtml } from "../services/richText";
import { appendEvaluationOpenTrackingPixel, buildAdvisorSignatureHtml, escapeHtmlText } from "../services/evaluationEmailCommunication";
import { buildEvaluationReminderEmailHtml, buildEvaluationReminderEmailSubject, type EvaluationReminderLanguage } from "../services/evaluationReminderCommunication";
import { resolveEvaluationProjectKind } from "../../shared/evaluationVisaCv";
import { EVALUATION_KIND_LABELS } from "../../shared/evaluationBilanTemplates";
import { maybeSendJustificatifsAfterBilan } from "../services/autoJustificatifsAfterBilan";
import { agencyEmailMatches, candidateEmailMatches } from "../services/agencyDossierEmail";

/** Bilans en cours d'envoi : un double clic ou une requête rejouée ne peut jamais envoyer deux e-mails pour le même dossier. */
const evaluationSendsInProgress = new Set<number>();
export async function exclusiveEvaluationSend<T>(key: number, work: () => Promise<T>): Promise<T> {
  if (evaluationSendsInProgress.has(key)) throw new TRPCError({ code: "CONFLICT", message: "L’envoi de ce bilan est déjà en cours : patientez quelques secondes." });
  evaluationSendsInProgress.add(key);
  try {
    return await work();
  } finally {
    evaluationSendsInProgress.delete(key);
  }
}

function resolveDeliveryVisaJournal(application: { visaType?: string | null; scoringDetails?: string | null }) {
  let scoringProject: string | null = null;
  try {
    const details = JSON.parse(application.scoringDetails || "{}");
    scoringProject =
      typeof details?.projectType === "string" ? details.projectType
        : typeof details?.adminDraft?.projectType === "string" ? details.adminDraft.projectType
          : null;
  } catch {
    scoringProject = null;
  }
  const projectKind = resolveEvaluationProjectKind(scoringProject, application.visaType);
  const kindLabel = EVALUATION_KIND_LABELS[projectKind];
  const rawVisa = String(application.visaType || scoringProject || "").trim();
  const journalVisaLabel = rawVisa && rawVisa.toLowerCase() !== projectKind
    ? `${kindLabel} (${rawVisa})`
    : kindLabel;
  return { projectKind, kindLabel, journalVisaLabel, rawVisa: rawVisa || null };
}

const sourceTypes = ["application", "evaluation", "consultation", "flight", "insurance", "translation", "contact", "agency_dossier", "tourism", "digital"] as const;
const workflowStatuses = ["new", "qualifying", "waiting_customer", "documents_review", "payment_review", "processing", "submitted", "completed", "closed", "rejected"] as const;
const priorities = ["low", "normal", "high", "urgent"] as const;
/** Cible d'un bilan : le numéro, la table qu'il désigne, et (toujours envoyé par l'éditeur) le dossier que l'écran affiche. */
const evaluationTarget = {
  sourceRecordId: z.number().int().positive(),
  sourceKind: z.enum(["application", "agency"]).default("application"),
  expectedApplicationId: z.number().int().positive().optional(),
};

const evaluationDraftSchema = z.object({
  ...evaluationTarget,
  destination: z.enum(evaluationDestinations),
  finalScore: z.number().int().min(0).max(100),
  verdict: z.string().trim().max(500),
  strengths: z.array(z.string().trim().min(2).max(500)).max(30),
  weaknesses: z.array(z.string().trim().min(2).max(500)).max(30),
  recommendations: z.array(z.string().trim().min(2).max(800)).max(40),
  message: z.string().trim().max(60000).optional(),
  /** Bilan complet collé par l'administrateur (HTML, texte, Markdown…) : nettoyé et mis en forme côté serveur. */
  bilanHtml: z.string().max(400_000).optional(),
  /** Texte tel que saisi dans l'éditeur simple : renvoyé tel quel à la réouverture (le HTML est dérivé, pas rééditable sans perte). */
  bilanSource: z.string().max(400_000).optional(),
  /** Frais d'ouverture choisis par l'administrateur pour ce profil (XAF) ; date limite et conseiller facultatifs, repris par {{montant}}, {{date_limite}}, {{conseiller}}. */
  openingFeeXaf: z.number().int().min(1000).max(5_000_000).optional(),
  openingDeadline: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  advisorName: z.string().trim().max(120).optional(),
  subject: z.string().trim().min(4).max(255).optional(),
  requiresSecondApproval: z.boolean().default(false),
  language: z.enum(["fr", "en"]).default("fr"),
});

/** Numéro provisoire : clé de compte (« COMPTE-… ») ou ancien « EVAL-… » pas encore normalisé. */
function isProvisionalEvaluationReference(reference: string) {
  return isProvisionalReference(reference);
}

function mapCandidateDestination(destination: string | null | undefined): "canada" | "luxembourg" | "pologne" | "europe" | "golfe" | "oceanie" | "caucase" | "autre" {
  if (destination === "canada" || destination === "luxembourg" || destination === "pologne" || destination === "europe" || destination === "golfe" || destination === "oceanie" || destination === "caucase") return destination;
  return "autre";
}


/** Dates JSON-safe (ISO) — évite les échecs superjson « Unable to transform response ». */
function toIsoDate(value: Date | string | null | undefined): string | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** DTO minimal pour l’éditeur de bilan — pas la ligne applications complète (scoringDetails, HTML, etc.). */
function serializeEvaluationDeliveryApplication(application: {
  id: number;
  dossierNumber: string;
  fullName: string;
  email: string;
  whatsappNumber?: string | null;
  destination?: string | null;
  visaType?: string | null;
  scoringTotal?: number | null;
  evaluationScheduledAt?: Date | string | null;
  evaluationDeliveryStatus?: string | null;
  evaluationReportViewedAt?: Date | string | null;
  evaluationApprovalStatus?: string | null;
  evaluationRequiresSecondApproval?: boolean | null;
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
}) {
  return {
    id: application.id,
    dossierNumber: application.dossierNumber,
    /** Référence à afficher : COMPTE-… tant que rien n'est payé, 3M-… après paiement (dossierNumber reste la clé technique). */
    displayReference: evaluationDisplayReference(application),
    fullName: application.fullName,
    email: application.email,
    whatsappNumber: application.whatsappNumber ?? null,
    candidateId: (application as { candidateId?: number | null }).candidateId ?? null,
    adminAssignedTo: (application as { adminAssignedTo?: string | null }).adminAssignedTo ?? null,
    destination: application.destination ?? null,
    visaType: application.visaType ?? null,
    scoringTotal: application.scoringTotal ?? 0,
    evaluationScheduledAt: toIsoDate(application.evaluationScheduledAt),
    evaluationDeliveryStatus: application.evaluationDeliveryStatus ?? "draft",
    evaluationReportViewedAt: toIsoDate(application.evaluationReportViewedAt),
    evaluationApprovalStatus: application.evaluationApprovalStatus ?? "not_required",
    evaluationRequiresSecondApproval: Boolean(application.evaluationRequiresSecondApproval),
    createdAt: toIsoDate(application.createdAt),
    updatedAt: toIsoDate(application.updatedAt),
  };
}

async function issueFinalDossierNumber(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, application: { id: number; dossierNumber: string; paymentStatus?: string | null; paymentValidatedAt?: Date | string | null }) {
  if (!isProvisionalEvaluationReference(application.dossierNumber)) return application.dossierNumber;
  // Un miroir de dossier agence garde sa clé : sa référence de travail est « 3M-AGN-… », portée par le dossier agence.
  if (isEvalAgencyShell(application.dossierNumber)) return application.dossierNumber;
  // Règle de l'agence : « 3M-… » seulement après paiement validé des frais d'ouverture. Avant, le dossier reste un COMPTE : la validation
  // du bilan ne change aucun numéro (auparavant elle attribuait un 3M- à un compte qui n'avait pas payé).
  if (application.paymentStatus !== "SUCCESS" || !application.paymentValidatedAt) return application.dossierNumber;
  const year = new Date().getFullYear();
  const standardNumber = `3M-${year}-${String(application.id).padStart(5, "0")}`;
  const existing = (await db.select({ id: applications.id }).from(applications).where(eq(applications.dossierNumber, standardNumber)).limit(1))[0];
  const dossierNumber = !existing || existing.id === application.id
    ? standardNumber
    : `3M-${year}-${randomInt(10000, 100000)}`;
  await db.update(applications).set({ dossierNumber, updatedAt: new Date() }).where(eq(applications.id, application.id));
  await db.update(cases).set({ caseNumber: dossierNumber, updatedAt: new Date() }).where(eq(cases.legacyApplicationId, application.id));
  return dossierNumber;
}

/**
 * Le numéro reçu n'a de sens que dans UNE table : « application » = applications.id, « agency » = agency_dossiers.id.
 * Les deux numérotations se recoupent : deviner la table (comme le faisait l'ancienne version, « agence d'abord ») chargeait,
 * enregistrait ou envoyait le bilan d'une AUTRE personne quand un dossier agence portait le même numéro. L'appelant doit donc le préciser.
 */
type EvaluationSourceKind = "application" | "agency";

export async function resolveEvaluationApplication(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, sourceRecordId: number, kind: EvaluationSourceKind = "application") {
  if (kind === "application") {
    const [application] = await db.select().from(applications).where(eq(applications.id, sourceRecordId)).limit(1);
    return application ?? null;
  }
  const [agencyDossier] = await db.select({
    id: agencyDossiers.id,
    email: agencyDossiers.email,
    fullName: agencyDossiers.fullName,
    phone: agencyDossiers.phone,
    destination: agencyDossiers.destination,
    visaType: agencyDossiers.visaType,
    nationality: agencyDossiers.nationality,
    dateOfBirth: agencyDossiers.dateOfBirth,
    cvFileUrl: agencyDossiers.cvFileUrl,
    cvFileName: agencyDossiers.cvFileName,
    adminNotes: agencyDossiers.adminNotes,
  }).from(agencyDossiers).where(eq(agencyDossiers.id, sourceRecordId)).limit(1);
  if (agencyDossier) {
    const [agencyCvDocument] = await db.select({ documentUrl: agencyDossierDocuments.documentUrl, documentName: agencyDossierDocuments.documentName })
      .from(agencyDossierDocuments)
      .where(and(
        eq(agencyDossierDocuments.dossierId, agencyDossier.id),
        inArray(agencyDossierDocuments.documentType, ["cv", "curriculum_vitae", "resume"]),
        inArray(agencyDossierDocuments.verificationStatus, ["pending", "verified"]),
      ))
      .orderBy(desc(agencyDossierDocuments.createdAt))
      .limit(1);
    const [agencyCandidate] = await db.select({ id: candidates.id }).from(candidates).where(candidateEmailMatches(agencyDossier.email)).limit(1);
    const [candidateCvFile] = agencyCandidate
      ? await db.select({ fileUrl: candidateFiles.fileUrl, fileName: candidateFiles.fileName, status: candidateFiles.status }).from(candidateFiles).where(and(eq(candidateFiles.candidateId, agencyCandidate.id), eq(candidateFiles.fileType, "cv"), inArray(candidateFiles.status, ["uploaded", "verified"]))).orderBy(desc(candidateFiles.uploadedAt)).limit(1)
      : [undefined];
    const effectiveCvUrl = agencyDossier.cvFileUrl ?? agencyCvDocument?.documentUrl ?? candidateCvFile?.fileUrl ?? null;
    const effectiveCvName = agencyDossier.cvFileName ?? agencyCvDocument?.documentName ?? candidateCvFile?.fileName ?? null;
    const marker = `[agency-dossier:${agencyDossier.id}]`;
    const [markedApplication] = await db.select().from(applications).where(like(applications.adminNote, `%${marker}%`)).orderBy(desc(applications.createdAt)).limit(1);
    if (markedApplication) return markedApplication;

    const agencyWhere = agencyCandidate
      ? eq(applications.candidateId, agencyCandidate.id)
      : and(eq(applications.email, agencyDossier.email), eq(applications.fullName, agencyDossier.fullName));
    const [agencyApplication] = await db.select().from(applications).where(agencyWhere).orderBy(desc(applications.createdAt)).limit(1);
    if (agencyApplication) return agencyApplication;

    // Les dossiers agence déjà documentés n’ont pas toujours de ligne applications.
    // Créer une seule application de préparation, déterministement marquée par l’origine,
    // sans activer le dossier ni modifier le paiement.
    if (effectiveCvUrl || effectiveCvName) {
      const destination = mapCandidateDestination(String(agencyDossier.destination || "").trim().toLowerCase());
      // Miroir de préparation d'un dossier agence : clé « COMPTE-AG-{id} » (jamais « EVAL »), retrouvé aussi par le marqueur de l'adminNote.
      const dossierNumber = agencyMirrorKey(agencyDossier.id);
      await db.insert(applications).values({
        dossierNumber,
        candidateId: agencyCandidate?.id ?? null,
        fullName: agencyDossier.fullName,
        email: agencyDossier.email,
        whatsappNumber: agencyDossier.phone,
        nationality: agencyDossier.nationality ?? null,
        dateOfBirth: agencyDossier.dateOfBirth ?? null,
        destination,
        visaType: agencyDossier.visaType || null,
        cvUrl: effectiveCvUrl,
        documentsSubmissionMethod: "agence_physique",
        dossierStatus: "nouveau",
        paymentStatus: "PENDING",
        paymentAmount: 0,
        paymentExpectedAmount: 0,
        paymentCurrency: "XAF",
        scoringDetails: JSON.stringify({ agencyDossierId: agencyDossier.id, adminDraft: {}, source: "agency" }),
        adminNote: `${marker} Pré-dossier agence source pour préparation du bilan. ${agencyDossier.adminNotes || ""}`.trim(),
        evaluationDeliveryStatus: "draft",
        evaluationRequiresSecondApproval: false,
        evaluationApprovalStatus: "not_required",
        emailVerified: false,
        agreementSigned: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const [createdApplication] = await db.select().from(applications).where(eq(applications.dossierNumber, dossierNumber)).limit(1);
      if (createdApplication) return createdApplication;
    }
  }

  const [directApplication] = await db.select().from(applications).where(eq(applications.id, sourceRecordId)).limit(1);
  if (directApplication) return directApplication;

  // The admin dossier list also exposes account-only candidates with their candidate ID.
  const [candidateAccount] = await db.select().from(candidates).where(eq(candidates.id, sourceRecordId)).limit(1);
  if (candidateAccount) {
    const [accountApplication] = await db.select().from(applications).where(eq(applications.candidateId, candidateAccount.id)).orderBy(desc(applications.createdAt)).limit(1);
    if (accountApplication) return accountApplication;
    // Certains comptes créés après une évaluation externe n’ont pas encore de ligne applications.
    // Initialiser uniquement un brouillon de préparation, sans activer le dossier ni modifier le paiement.
    const dossierNumber = await allocateDraftKey(db, candidateAccount.id);
    const destination = mapCandidateDestination(candidateAccount.destination);
    const draftDestination = destination === "autre" ? "europe" : destination;
    const initialDraft = {
      destination: draftDestination,
      finalScore: 0,
      verdict: "",
      strengths: [],
      weaknesses: [],
      recommendations: [],
      language: candidateAccount.preferredLanguage === "en" ? "en" : "fr",
      advisorValidated: false,
      advisorValidatedAt: null,
      advisorValidatedByAdminId: null,
    };
    await db.insert(applications).values({
      dossierNumber,
      candidateId: candidateAccount.id,
      fullName: candidateAccount.fullName,
      email: candidateAccount.email,
      whatsappNumber: candidateAccount.phone || "Non renseigné",
      nationality: candidateAccount.nationality || null,
      academicLevel: candidateAccount.educationLevel || null,
      languageSkills: candidateAccount.languageLevel || null,
      destination,
      formulaChosen: "integral",
      visaType: candidateAccount.visaType || "À qualifier",
      dossierStatus: "nouveau",
      paymentStatus: "PENDING",
      paymentAmount: 0,
      paymentCurrency: "XAF",
      scoringTotal: 0,
      scoringDetails: JSON.stringify({ bootstrapSource: "candidate_pre_dossier", sourceFormSnapshot: buildCandidateFormSnapshot(candidateAccount), adminDraft: initialDraft }),
      evaluationDeliveryStatus: "draft",
      evaluationRequiresSecondApproval: false,
      evaluationApprovalStatus: "not_required",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const [createdAccountApplication] = await db.select().from(applications).where(eq(applications.dossierNumber, dossierNumber)).limit(1);
    if (createdAccountApplication) return createdAccountApplication;
  }

  const [sourceEvaluation] = await db.select({ candidateId: evaluations.candidateId, email: evaluations.email, fullName: evaluations.fullName }).from(evaluations).where(eq(evaluations.id, sourceRecordId)).limit(1);
  if (!sourceEvaluation) return null;
  const applicationWhere = sourceEvaluation.candidateId
    ? eq(applications.candidateId, sourceEvaluation.candidateId)
    : and(eq(applications.email, sourceEvaluation.email), eq(applications.fullName, sourceEvaluation.fullName));
  const [linkedApplication] = await db.select().from(applications).where(applicationWhere).orderBy(desc(applications.createdAt)).limit(1);
  return linkedApplication ?? null;
}

/** Le dossier trouvé est-il bien celui que l'écran affichait ? Sinon on s'arrête : jamais de bilan écrit ou envoyé dans le dossier d'une autre personne. */
export async function resolveTargetApplication(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, input: { sourceRecordId: number; sourceKind?: EvaluationSourceKind; expectedApplicationId?: number }) {
  const application = await resolveEvaluationApplication(db, input.sourceRecordId, input.sourceKind ?? "application");
  if (application && input.expectedApplicationId !== undefined && application.id !== input.expectedApplicationId) {
    throw new TRPCError({ code: "CONFLICT", message: "Le dossier ouvert à l’écran n’est pas celui de ce bilan : fermez et rouvrez le bilan depuis la fiche du candidat avant de continuer. Rien n’a été modifié." });
  }
  return application;
}

function buildCandidateFormSnapshot(candidate: {
  id: number;
  fullName: string;
  email: string;
  phone?: string | null;
  nationality?: string | null;
  dateOfBirth?: string | null;
  destination?: string | null;
  visaType?: string | null;
  formulaChosen?: string | null;
  educationLevel?: string | null;
  employmentStatus?: string | null;
  languageLevel?: string | null;
  preferredLanguage?: string | null;
  scoreResult?: string | null;
  scoreDetails?: string | null;
  updatedAt?: Date | null;
}) {
  return {
    candidateId: candidate.id,
    capturedAt: new Date().toISOString(),
    sourceUpdatedAt: candidate.updatedAt?.toISOString() ?? null,
    fullName: candidate.fullName,
    email: candidate.email,
    phone: candidate.phone ?? null,
    nationality: candidate.nationality ?? null,
    dateOfBirth: candidate.dateOfBirth ?? null,
    destination: candidate.destination ?? null,
    visaType: candidate.visaType ?? null,
    formulaChosen: candidate.formulaChosen ?? null,
    educationLevel: candidate.educationLevel ?? null,
    employmentStatus: candidate.employmentStatus ?? null,
    languageLevel: candidate.languageLevel ?? null,
    preferredLanguage: candidate.preferredLanguage ?? null,
    scoreResult: candidate.scoreResult ?? null,
    scoreDetails: candidate.scoreDetails ?? null,
  };
}

type SourceType = typeof sourceTypes[number];
type WorkflowStatus = typeof workflowStatuses[number];

type SourceSnapshot = {
  sourceType: SourceType;
  sourceRecordId: number;
  candidateId: number | null;
  displayReference: string;
  fullName: string;
  email: string;
  phone: string | null;
  destination: string | null;
  requestTypeLabel: string;
  sourceStatus: string;
  evaluationApprovalStatus: "not_required" | "pending" | "approved" | "rejected" | null;
  evaluationDeliveryStatus: string | null;
  evaluationReportViewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

 type UnifiedDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;

async function loadOptionalSource<T>(label: string, loader: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await loader();
  } catch (error) {
    console.warn(`[UnifiedRequests] Optional source ${label} unavailable; continuing without it.`, error instanceof Error ? error.message : String(error));
    return fallback;
  }
}

async function loadLegacyProfileEvaluations(db: UnifiedDb) {
  return loadOptionalSource("profile_evaluations", () => db.select().from(profileEvaluations).orderBy(desc(profileEvaluations.createdAt)).limit(200), []);
}

async function loadLegacyProfileEvaluationsForEmail(db: UnifiedDb, email: string) {
  try {
    return await db.select({ id: profileEvaluations.id, destination: profileEvaluations.destination, projectType: profileEvaluations.projectType, status: profileEvaluations.status, scoringTotal: profileEvaluations.scoringTotal, createdAt: profileEvaluations.createdAt }).from(profileEvaluations).where(eq(profileEvaluations.email, email)).orderBy(desc(profileEvaluations.createdAt)).limit(20);
  } catch (error) {
    console.warn("[UnifiedRequests] Legacy profile_evaluations unavailable for Customer 360; continuing without legacy evaluations.", error instanceof Error ? error.message : String(error));
    return [];
  }
}

export function inferUnifiedWorkflow(sourceType: SourceType, status: string): WorkflowStatus {
  const normalized = status.toLowerCase();
  if (normalized.includes("rejected") || normalized.includes("cancelled") || normalized === "refuse") return "rejected";
  if (normalized.includes("completed") || normalized.includes("issued") || normalized.includes("approved") || normalized.includes("visa_approuve")) return "completed";
  if (normalized === "bilan_envoye") return "processing";
  if (normalized.includes("payment") || normalized === "paye") return "payment_review";
  if (normalized.includes("document")) return "documents_review";
  if (normalized.includes("submitted") || normalized.includes("soumis")) return "submitted";
  if (normalized.includes("progress") || normalized.includes("assigned") || normalized.includes("review")) return "processing";
  if (sourceType === "contact") return "qualifying";
  return "new";
}

function workflowLabel(status: WorkflowStatus) {
  return {
    new: "Nouvelle demande",
    qualifying: "À qualifier",
    waiting_customer: "En attente du client",
    documents_review: "Documents à vérifier",
    payment_review: "Paiement à vérifier",
    processing: "En traitement",
    submitted: "Transmise",
    completed: "Terminée",
    closed: "Clôturée",
    rejected: "Rejetée",
  }[status];
}

export function getUnifiedSlaState(request: { workflowStatus: WorkflowStatus; firstRespondedAt: Date | null; lastActivityAt: Date; dueAt: Date | null; createdAt: Date }) {
  if (["completed", "closed", "rejected"].includes(request.workflowStatus)) return "closed" as const;
  const now = Date.now();
  const firstReference = request.createdAt.getTime();
  const inactivityHours = (now - request.lastActivityAt.getTime()) / 3_600_000;
  if (!request.firstRespondedAt && now - firstReference > 24 * 3_600_000) return "overdue" as const;
  if (request.dueAt && request.dueAt.getTime() < now) return "overdue" as const;
  if (!request.firstRespondedAt || inactivityHours > 36) return "warning" as const;
  return "on_track" as const;
}

export function canDeliverEvaluation(requiresSecondApproval: boolean, approvalStatus: string, advisorValidated = false): boolean {
  return advisorValidated && (!requiresSecondApproval || approvalStatus === "approved");
}

type EvaluationReviewCandidate = {
  adminAssignedTo: string | null;
  evaluationScheduledAt: Date | null;
  createdAt?: Date;
  updatedAt: Date;
  scoringDetails: string | null;
  evaluationDeliveryStatus: string;
  dossierStatus: string;
};

export function selectEvaluationReviewsForAdvisorToday<T extends EvaluationReviewCandidate>(applicationsToReview: T[], advisor: { email: string; fullName: string }, now = new Date(), filter: "all" | "without_evaluation" = "all"): Array<T & { advisorValidated: boolean; reviewDeadline: Date; reviewOverdue: boolean }> {
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  return applicationsToReview.map((application) => {
    let details: Record<string, unknown> = {};
    try { details = JSON.parse(application.scoringDetails || "{}"); } catch { details = {}; }
    const draft = details.adminDraft && typeof details.adminDraft === "object" ? details.adminDraft as Record<string, unknown> : {};
    const advisorValidated = draft.advisorValidated === true;
    const belongsToAdvisor = !application.adminAssignedTo || application.adminAssignedTo === advisor.email || application.adminAssignedTo === advisor.fullName;
    const reviewDeadline = new Date((application.createdAt ?? application.updatedAt).getTime() + 8 * 60 * 60 * 1000);
    const reviewOverdue = !advisorValidated && reviewDeadline <= now;
    const relevantToday = Boolean((application.evaluationScheduledAt && application.evaluationScheduledAt <= end) || (application.updatedAt >= start && application.updatedAt <= end) || reviewOverdue);
    return { ...application, advisorValidated, belongsToAdvisor, relevantToday, hasDraft: Boolean(draft.verdict), reviewDeadline, reviewOverdue };
  }).filter((application) => application.belongsToAdvisor && application.evaluationDeliveryStatus === "draft" && ["nouveau", "en_evaluation"].includes(application.dossierStatus) && !application.advisorValidated && application.relevantToday && (filter === "all" || !application.hasDraft)).map(({ belongsToAdvisor: _belongsToAdvisor, relevantToday: _relevantToday, ...application }) => application as T & { advisorValidated: boolean; reviewDeadline: Date; reviewOverdue: boolean; hasDraft: boolean });
}

export function calculateAdvisorWorkload(
  advisors: Array<{ id: number; fullName: string; email: string }>,
  activeRows: Array<{ assignedAdminAccountId: number | null; priority: string; workflowStatus: string; dueAt: Date | null }>,
  now = new Date(),
) {
  return advisors.map((advisor) => {
    const assigned = activeRows.filter((row) => row.assignedAdminAccountId === advisor.id);
    const overdue = assigned.filter((row) => Boolean(row.dueAt && row.dueAt < now));
    const blocked = assigned.filter((row) => ["waiting_customer", "documents_review", "payment_review"].includes(row.workflowStatus));
    const urgent = assigned.filter((row) => row.priority === "urgent" || row.priority === "high");
    return { ...advisor, total: assigned.length, urgent: urgent.length, overdue: overdue.length, blocked: blocked.length };
  });
}

async function loadSourceSnapshots(): Promise<SourceSnapshot[]> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });

  const [apps, evaluations, consultations, flights, insurances, translations, contacts, agency, tourism, digitals] = await Promise.all([
    db.select().from(applications).orderBy(desc(applications.createdAt)).limit(200),
    loadLegacyProfileEvaluations(db),
    loadOptionalSource("consultation_requests", () => db.select().from(consultationRequests).orderBy(desc(consultationRequests.createdAt)).limit(200), []),
    loadOptionalSource("flight_booking_requests", () => db.select().from(flightBookingRequests).orderBy(desc(flightBookingRequests.createdAt)).limit(200), []),
    loadOptionalSource("insurance_requests", () => db.select().from(insuranceRequests).orderBy(desc(insuranceRequests.createdAt)).limit(200), []),
    loadOptionalSource("translation_requests", () => db.select().from(translationRequests).orderBy(desc(translationRequests.createdAt)).limit(200), []),
    loadOptionalSource("contact_messages", () => db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt)).limit(200), []),
    loadOptionalSource("agency_dossiers", () => db.select().from(agencyDossiers).orderBy(desc(agencyDossiers.createdAt)).limit(200), []),
    loadOptionalSource("tourism_service_requests", () => db.select().from(tourismServiceRequests).orderBy(desc(tourismServiceRequests.createdAt)).limit(200), []),
    loadOptionalSource("digital_service_requests", () => db.select().from(digitalServiceRequests).orderBy(desc(digitalServiceRequests.createdAt)).limit(200), []),
  ]);

  const firstContactBySession = new Set<string>();
  const contactSnapshots: SourceSnapshot[] = [];
  for (const contact of contacts) {
    if (contact.senderRole !== "visitor" || firstContactBySession.has(contact.sessionId)) continue;
    firstContactBySession.add(contact.sessionId);
    contactSnapshots.push({
      sourceType: "contact", sourceRecordId: contact.id, candidateId: null,
      displayReference: `MSG-${contact.id}`, fullName: contact.visitorName, email: contact.visitorEmail,
      phone: contact.visitorPhone ?? null, destination: null, requestTypeLabel: "Contact / messagerie",
      sourceStatus: "new", evaluationApprovalStatus: null, evaluationDeliveryStatus: null, evaluationReportViewedAt: null, createdAt: contact.createdAt, updatedAt: contact.createdAt,
    });
  }

  return [
    ...apps.map((row) => ({ sourceType: "application" as const, sourceRecordId: row.id, candidateId: row.candidateId, displayReference: evaluationDisplayReference(row) ?? row.dossierNumber, fullName: row.fullName, email: row.email, phone: row.whatsappNumber ?? null, destination: row.destination, requestTypeLabel: "Ouverture de dossier", sourceStatus: row.dossierStatus, evaluationApprovalStatus: row.evaluationApprovalStatus, evaluationDeliveryStatus: row.evaluationDeliveryStatus, evaluationReportViewedAt: row.evaluationReportViewedAt, createdAt: row.createdAt, updatedAt: row.updatedAt })),
    ...evaluations.map((row) => ({ sourceType: "evaluation" as const, sourceRecordId: row.id, candidateId: null, displayReference: `Demande n° ${row.id}`, fullName: row.fullName, email: row.email, phone: row.whatsappPhone ?? null, destination: row.destination, requestTypeLabel: "Évaluation de profil", sourceStatus: row.status, evaluationApprovalStatus: null, evaluationDeliveryStatus: null, evaluationReportViewedAt: null, createdAt: row.createdAt, updatedAt: row.updatedAt })),
    ...consultations.map((row) => ({ sourceType: "consultation" as const, sourceRecordId: row.id, candidateId: null, displayReference: `CONS-${row.id}`, fullName: row.fullName, email: row.email, phone: row.phone ?? null, destination: row.targetCountry ?? null, requestTypeLabel: "Consultation", sourceStatus: row.status, evaluationApprovalStatus: null, evaluationDeliveryStatus: null, evaluationReportViewedAt: null, createdAt: row.createdAt, updatedAt: row.createdAt })),
    ...flights.map((row) => ({ sourceType: "flight" as const, sourceRecordId: row.id, candidateId: row.candidateId, displayReference: row.requestRef, fullName: "Client réservation de vol", email: row.candidateEmail, phone: row.candidatePhone ?? null, destination: null, requestTypeLabel: "Réservation de vol", sourceStatus: row.status, evaluationApprovalStatus: null, evaluationDeliveryStatus: null, evaluationReportViewedAt: null, createdAt: row.createdAt, updatedAt: row.updatedAt })),
    ...insurances.map((row) => ({ sourceType: "insurance" as const, sourceRecordId: row.id, candidateId: null, displayReference: row.reference, fullName: row.fullName, email: row.email, phone: row.phone, destination: row.destinationCountry, requestTypeLabel: "Assurance voyage", sourceStatus: row.status, evaluationApprovalStatus: null, evaluationDeliveryStatus: null, evaluationReportViewedAt: null, createdAt: row.createdAt, updatedAt: row.updatedAt })),
    ...translations.map((row) => ({ sourceType: "translation" as const, sourceRecordId: row.id, candidateId: null, displayReference: row.invoiceNumber || `TRAD-${row.id}`, fullName: row.candidateName, email: row.candidateEmail, phone: row.candidatePhone ?? null, destination: null, requestTypeLabel: "Traduction certifiée", sourceStatus: row.status, evaluationApprovalStatus: null, evaluationDeliveryStatus: null, evaluationReportViewedAt: null, createdAt: row.createdAt, updatedAt: row.updatedAt })),
    ...contactSnapshots,
    ...agency.map((row) => ({ sourceType: "agency_dossier" as const, sourceRecordId: row.id, candidateId: null, displayReference: `3M-AGN-${row.id.toString().padStart(4, "0")}`, fullName: row.fullName, email: row.email, phone: row.phone ?? null, destination: row.destination ?? null, requestTypeLabel: "Dossier ouvert en agence", sourceStatus: row.status, evaluationApprovalStatus: null, evaluationDeliveryStatus: null, evaluationReportViewedAt: null, createdAt: row.createdAt, updatedAt: row.updatedAt })),
    ...tourism.map((row) => ({ sourceType: "tourism" as const, sourceRecordId: row.id, candidateId: null, displayReference: row.reference, fullName: row.fullName, email: row.email, phone: row.phone ?? null, destination: row.destination ?? null, requestTypeLabel: "Tourisme & Devis", sourceStatus: row.status, evaluationApprovalStatus: null, evaluationDeliveryStatus: null, evaluationReportViewedAt: null, createdAt: row.createdAt, updatedAt: row.updatedAt })),
    ...digitals.map((row) => ({ sourceType: "digital" as const, sourceRecordId: row.id, candidateId: null, displayReference: row.reference, fullName: row.fullName, email: row.email, phone: row.phone ?? null, destination: null, requestTypeLabel: "3M Solutions / digital", sourceStatus: row.status, evaluationApprovalStatus: null, evaluationDeliveryStatus: null, evaluationReportViewedAt: null, createdAt: row.createdAt, updatedAt: row.updatedAt })),
  ];
}

async function ensureManagedRequest(source: SourceSnapshot) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  const existing = (await db.select().from(unifiedClientRequests).where(and(eq(unifiedClientRequests.sourceType, source.sourceType), eq(unifiedClientRequests.sourceRecordId, source.sourceRecordId))).limit(1))[0];
  if (existing) return existing;
  await db.insert(unifiedClientRequests).values({
    sourceType: source.sourceType,
    sourceRecordId: source.sourceRecordId,
    candidateId: source.candidateId,
    displayReference: source.displayReference,
    fullName: source.fullName,
    email: source.email,
    phone: source.phone,
    destination: source.destination,
    requestTypeLabel: source.requestTypeLabel,
    workflowStatus: inferUnifiedWorkflow(source.sourceType, source.sourceStatus),
    dueAt: new Date(source.createdAt.getTime() + 24 * 3_600_000),
    lastActivityAt: source.updatedAt,
  });
  const created = (await db.select().from(unifiedClientRequests).where(and(eq(unifiedClientRequests.sourceType, source.sourceType), eq(unifiedClientRequests.sourceRecordId, source.sourceRecordId))).limit(1))[0];
  if (!created) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Impossible de créer le suivi de la demande." });
  await db.insert(unifiedClientRequestHistory).values({ requestId: created.id, actionType: "request_registered", newValue: created.workflowStatus, comment: "Demande intégrée dans la boîte de réception unifiée." });
  return created;
}

const sessionInput = z.object({ sessionToken: z.string().min(20) });
const evaluationQueueInput = sessionInput.extend({ filter: z.enum(["all", "without_evaluation"]).default("all") });

export const unifiedRequestsRouter = router({
  list: publicProcedure
    .input(sessionInput.extend({ search: z.string().trim().max(120).optional(), sourceType: z.enum(sourceTypes).optional(), workflowStatus: z.enum(workflowStatuses).optional(), assigneeId: z.number().int().positive().optional(), sla: z.enum(["on_track", "warning", "overdue"]).optional(), approvalStatus: z.enum(["not_required", "pending", "approved", "rejected"]).optional() }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [sources, managed, advisors] = await Promise.all([
        loadSourceSnapshots(),
        db.select().from(unifiedClientRequests).orderBy(desc(unifiedClientRequests.lastActivityAt)).limit(2000),
        db.select({ id: adminAccounts.id, fullName: adminAccounts.fullName, email: adminAccounts.email }).from(adminAccounts).where(eq(adminAccounts.status, "active")).orderBy(adminAccounts.fullName).limit(100),
      ]);
      const managedByKey = new Map(managed.map((row) => [`${row.sourceType}:${row.sourceRecordId}`, row]));
      const advisorById = new Map(advisors.map((row) => [row.id, row]));
      const rows = sources.map((source) => {
        const management = managedByKey.get(`${source.sourceType}:${source.sourceRecordId}`);
        const workflowStatus = management?.workflowStatus ?? inferUnifiedWorkflow(source.sourceType, source.sourceStatus);
        const effective = management ?? { workflowStatus, priority: "normal" as const, assignedAdminAccountId: null, firstRespondedAt: null, dueAt: new Date(source.createdAt.getTime() + 24 * 3_600_000), lastActivityAt: source.updatedAt, createdAt: source.createdAt };
        const assigned = effective.assignedAdminAccountId ? advisorById.get(effective.assignedAdminAccountId) : null;
        return { ...source, managedRequestId: management?.id ?? null, workflowStatus, workflowLabel: workflowLabel(workflowStatus), priority: effective.priority, assignedAdminAccountId: effective.assignedAdminAccountId, assignedAdvisor: assigned ? { id: assigned.id, fullName: assigned.fullName, email: assigned.email } : null, sla: getUnifiedSlaState({ ...effective, workflowStatus }), dueAt: effective.dueAt, lastActivityAt: effective.lastActivityAt };
      }).filter((row) => {
        const haystack = `${row.fullName} ${row.email} ${row.displayReference} ${row.destination ?? ""} ${row.requestTypeLabel}`.toLowerCase();
        return (!input.search || haystack.includes(input.search.toLowerCase())) &&
          (!input.sourceType || row.sourceType === input.sourceType) &&
          (!input.workflowStatus || row.workflowStatus === input.workflowStatus) &&
          (!input.assigneeId || row.assignedAdminAccountId === input.assigneeId) &&
          (!input.sla || row.sla === input.sla) &&
          (!input.approvalStatus || row.evaluationApprovalStatus === input.approvalStatus);
      }).sort((left, right) => new Date(right.lastActivityAt).getTime() - new Date(left.lastActivityAt).getTime());
      return { rows, advisors, total: rows.length };
    }),

  assign: publicProcedure
    .input(sessionInput.extend({ sourceType: z.enum(sourceTypes), sourceRecordId: z.number().int().positive(), assignedAdminAccountId: z.number().int().positive().nullable(), priority: z.enum(priorities).optional(), dueAt: z.date().optional() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const source = (await loadSourceSnapshots()).find((item) => item.sourceType === input.sourceType && item.sourceRecordId === input.sourceRecordId);
      if (!source) throw new TRPCError({ code: "NOT_FOUND", message: "Demande source introuvable." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      if (input.assignedAdminAccountId) {
        const advisor = (await db.select().from(adminAccounts).where(and(eq(adminAccounts.id, input.assignedAdminAccountId), eq(adminAccounts.status, "active"))).limit(1))[0];
        if (!advisor) throw new TRPCError({ code: "BAD_REQUEST", message: "Conseiller indisponible." });
      }
      const request = await ensureManagedRequest(source);
      const firstResponse = request.firstRespondedAt ?? (input.assignedAdminAccountId ? new Date() : null);
      await db.update(unifiedClientRequests).set({ assignedAdminAccountId: input.assignedAdminAccountId, ...(input.priority ? { priority: input.priority } : {}), ...(input.dueAt ? { dueAt: input.dueAt } : {}), firstRespondedAt: firstResponse, lastActivityAt: new Date() }).where(eq(unifiedClientRequests.id, request.id));
      await db.insert(unifiedClientRequestHistory).values({ requestId: request.id, actionType: "assignment", previousValue: request.assignedAdminAccountId ? String(request.assignedAdminAccountId) : null, newValue: input.assignedAdminAccountId ? String(input.assignedAdminAccountId) : "unassigned", actorAdminAccountId: admin.id, comment: input.priority ? `Priorité définie : ${input.priority}` : "Attribution mise à jour." });
      return { success: true };
    }),

  bulkAssign: publicProcedure
    .input(sessionInput.extend({ items: z.array(z.object({ sourceType: z.enum(sourceTypes), sourceRecordId: z.number().int().positive() })).min(1).max(100), assignedAdminAccountId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const advisor = (await db.select().from(adminAccounts).where(and(eq(adminAccounts.id, input.assignedAdminAccountId), eq(adminAccounts.status, "active"))).limit(1))[0];
      if (!advisor) throw new TRPCError({ code: "BAD_REQUEST", message: "Conseiller indisponible." });
      const sources = await loadSourceSnapshots();
      let updated = 0;
      for (const item of input.items) {
        const source = sources.find((record) => record.sourceType === item.sourceType && record.sourceRecordId === item.sourceRecordId);
        if (!source) continue;
        const request = await ensureManagedRequest(source);
        await db.update(unifiedClientRequests).set({ assignedAdminAccountId: advisor.id, firstRespondedAt: request.firstRespondedAt ?? new Date(), lastActivityAt: new Date() }).where(eq(unifiedClientRequests.id, request.id));
        await db.insert(unifiedClientRequestHistory).values({ requestId: request.id, actionType: "bulk_assignment", previousValue: request.assignedAdminAccountId ? String(request.assignedAdminAccountId) : null, newValue: String(advisor.id), comment: `Réattribution groupée vers ${advisor.fullName}.`, actorAdminAccountId: admin.id });
        updated++;
      }
      return { success: true, updated, advisor: advisor.fullName };
    }),

  updateWorkflow: publicProcedure
    .input(sessionInput.extend({ sourceType: z.enum(sourceTypes), sourceRecordId: z.number().int().positive(), workflowStatus: z.enum(workflowStatuses), comment: z.string().trim().max(2000).optional() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      if (["waiting_customer", "rejected"].includes(input.workflowStatus) && !input.comment) throw new TRPCError({ code: "BAD_REQUEST", message: "Un commentaire est requis pour ce statut." });
      const source = (await loadSourceSnapshots()).find((item) => item.sourceType === input.sourceType && item.sourceRecordId === input.sourceRecordId);
      if (!source) throw new TRPCError({ code: "NOT_FOUND", message: "Demande source introuvable." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const request = await ensureManagedRequest(source);
      const now = new Date();
      await db.update(unifiedClientRequests).set({ workflowStatus: input.workflowStatus, firstRespondedAt: request.firstRespondedAt ?? now, lastActivityAt: now, closedAt: ["completed", "closed", "rejected"].includes(input.workflowStatus) ? now : null }).where(eq(unifiedClientRequests.id, request.id));
      await db.insert(unifiedClientRequestHistory).values({ requestId: request.id, actionType: "workflow_status", previousValue: request.workflowStatus, newValue: input.workflowStatus, comment: input.comment, actorAdminAccountId: admin.id });
      return { success: true, workflowLabel: workflowLabel(input.workflowStatus) };
    }),

  addInternalComment: publicProcedure
    .input(sessionInput.extend({ sourceType: z.enum(sourceTypes), sourceRecordId: z.number().int().positive(), comment: z.string().trim().min(2).max(2000) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const source = (await loadSourceSnapshots()).find((item) => item.sourceType === input.sourceType && item.sourceRecordId === input.sourceRecordId);
      if (!source) throw new TRPCError({ code: "NOT_FOUND", message: "Demande source introuvable." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const request = await ensureManagedRequest(source);
      await db.update(unifiedClientRequests).set({ lastActivityAt: new Date(), firstRespondedAt: request.firstRespondedAt ?? new Date() }).where(eq(unifiedClientRequests.id, request.id));
      await db.insert(unifiedClientRequestHistory).values({ requestId: request.id, actionType: "internal_comment", comment: input.comment, actorAdminAccountId: admin.id });
      return { success: true };
    }),

initializeEvaluationDelivery: publicProcedure
    .input(sessionInput.extend({ candidateId: z.number().int().positive(), sourceType: z.enum(["candidate", "agency"]).default("candidate") }))
    .mutation(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données non disponible." });
      if (input.sourceType === "agency") {
        const [agencyDossier] = await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, input.candidateId)).limit(1);
        if (!agencyDossier) throw new TRPCError({ code: "NOT_FOUND", message: "Pré-dossier agence introuvable." });
        const [linkedCandidate] = await db.select().from(candidates).where(candidateEmailMatches(agencyDossier.email)).limit(1);
        const agencyApplication = await resolveEvaluationApplication(db, agencyDossier.id, "agency");
        if (!agencyApplication) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier d’évaluation agence introuvable." });
        return { success: true, created: false, candidateId: linkedCandidate?.id ?? null, application: serializeEvaluationDeliveryApplication(agencyApplication), message: "Dossier d’évaluation agence résolu." };
      }
      const [candidate] = await db.select().from(candidates).where(eq(candidates.id, input.candidateId)).limit(1);
      if (!candidate) throw new TRPCError({ code: "NOT_FOUND", message: "Compte candidat introuvable." });

      const [linkedAgencyDossier] = await db.select({ id: agencyDossiers.id }).from(agencyDossiers)
        .where(and(isNull(agencyDossiers.deletedAt), agencyEmailMatches(candidate.email)))
        .orderBy(desc(agencyDossiers.createdAt)).limit(1);
      if (linkedAgencyDossier) {
        const agencyApplication = await resolveEvaluationApplication(db, linkedAgencyDossier.id, "agency");
        if (agencyApplication) return { success: true, created: false, candidateId: candidate.id, application: serializeEvaluationDeliveryApplication(agencyApplication), message: "Dossier d’évaluation agence résolu pour ce compte candidat." };
      }
      const [existing] = await db.select().from(applications).where(eq(applications.candidateId, candidate.id)).orderBy(desc(applications.createdAt)).limit(1);
      if (existing) return { success: true, created: false, candidateId: candidate.id, application: serializeEvaluationDeliveryApplication(existing), message: "Le dossier d’évaluation provisoire existe déjà." };

      const dossierNumber = await allocateDraftKey(db, candidate.id);
      const destination = mapCandidateDestination(candidate.destination);
      const draftDestination = destination === "autre" ? "europe" : destination;
      const initialDraft = {
        destination: draftDestination,
        finalScore: 0,
        verdict: "",
        strengths: [],
        weaknesses: [],
        recommendations: [],
        language: candidate.preferredLanguage === "en" ? "en" : "fr",
        advisorValidated: false,
        advisorValidatedAt: null,
        advisorValidatedByAdminId: null,
      };
      await db.insert(applications).values({
        dossierNumber,
        candidateId: candidate.id,
        fullName: candidate.fullName,
        email: candidate.email,
        whatsappNumber: candidate.phone || "Non renseigné",
        nationality: candidate.nationality || null,
        academicLevel: candidate.educationLevel || null,
        languageSkills: candidate.languageLevel || null,
        destination,
        formulaChosen: "integral",
        visaType: candidate.visaType || "À qualifier",
        dossierStatus: "nouveau",
        paymentStatus: "PENDING",
        paymentAmount: 0,
        paymentCurrency: "XAF",
        scoringTotal: 0,
        scoringDetails: JSON.stringify({ bootstrapSource: "candidate_pre_dossier", sourceFormSnapshot: buildCandidateFormSnapshot(candidate), adminDraft: initialDraft }),
        evaluationDeliveryStatus: "draft",
        evaluationRequiresSecondApproval: false,
        evaluationApprovalStatus: "not_required",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const [application] = await db.select().from(applications).where(eq(applications.dossierNumber, dossierNumber)).limit(1);
      if (!application) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Le dossier provisoire n’a pas pu être initialisé." });
      return { success: true, created: true, candidateId: candidate.id, application: serializeEvaluationDeliveryApplication(application), message: "Dossier d’évaluation provisoire initialisé sans activer le dossier client." };
    }),

  getEvaluationDelivery: publicProcedure
    .input(sessionInput.extend({ ...evaluationTarget }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const application = await resolveTargetApplication(db, input);
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Aucun brouillon de bilan n’est disponible : le compte peut être lié à une évaluation hors ligne sans CV exploitable ou sans pré-dossier agence résoluble. Vérifiez le CV et le rattachement du pré-dossier avant de réessayer." });
      let details: Record<string, any> = {};
      try { details = JSON.parse(application.scoringDetails || "{}"); } catch { details = {}; }
      const adminDraft = details.adminDraft ?? {};
      const agencyDossierCandidates = await db.select({ email: agencyDossiers.email, evaluationValidatedAt: agencyDossiers.evaluationValidatedAt, evaluationValidatedBy: agencyDossiers.evaluationValidatedBy, createdAt: agencyDossiers.createdAt }).from(agencyDossiers).where(isNull(agencyDossiers.deletedAt)).orderBy(desc(agencyDossiers.createdAt)).limit(200);
      const normalizedApplicationEmail = String(application.email || "").trim().toLowerCase();
      const offlineAgencyDossier = agencyDossierCandidates.find((item) => String(item.email || "").trim().toLowerCase() === normalizedApplicationEmail);
      const rawVersions = await db.select({ id: evaluationBilanVersions.id, versionNumber: evaluationBilanVersions.versionNumber, contentJson: evaluationBilanVersions.contentJson, approvalStatus: evaluationBilanVersions.approvalStatus, requiresSecondApproval: evaluationBilanVersions.requiresSecondApproval, approvalComment: evaluationBilanVersions.approvalComment, createdByAdminAccountId: evaluationBilanVersions.createdByAdminAccountId, createdAt: evaluationBilanVersions.createdAt, approvedAt: evaluationBilanVersions.approvedAt, sentAt: evaluationBilanVersions.sentAt, pdfKey: evaluationBilanVersions.pdfKey }).from(evaluationBilanVersions).where(eq(evaluationBilanVersions.applicationId, application.id)).orderBy(desc(evaluationBilanVersions.versionNumber)).limit(30);
      const versions = await Promise.all(rawVersions.map(async (version) => {
        let pdfUrl: string | null = null;
        if (version.pdfKey) {
          try { pdfUrl = await storageGetSignedUrl(version.pdfKey); } catch { pdfUrl = null; }
        }
        return {
          id: version.id,
          versionNumber: version.versionNumber,
          contentJson: typeof version.contentJson === "string" ? version.contentJson : JSON.stringify(version.contentJson ?? {}),
          approvalStatus: version.approvalStatus,
          requiresSecondApproval: Boolean(version.requiresSecondApproval),
          approvalComment: version.approvalComment ?? null,
          createdByAdminAccountId: version.createdByAdminAccountId ?? null,
          createdAt: toIsoDate(version.createdAt),
          approvedAt: toIsoDate(version.approvedAt),
          sentAt: toIsoDate(version.sentAt),
          pdfUrl,
        };
      }));
      const advisorValidatedAt = toIsoDate(adminDraft.advisorValidatedAt ?? null);
      const scoringProjectType =
        typeof details.projectType === "string" ? details.projectType
          : typeof adminDraft.projectType === "string" ? adminDraft.projectType
            : null;
      const projectKind = resolveEvaluationProjectKind(
        scoringProjectType,
        application.visaType,
        typeof details.sourceFormSnapshot?.visaType === "string" ? details.sourceFormSnapshot.visaType : null,
        typeof details.sourceFormSnapshot?.projectType === "string" ? details.sourceFormSnapshot.projectType : null,
      );
      return {
        application: serializeEvaluationDeliveryApplication(application),
        versions,
        offlineEvaluation: offlineAgencyDossier?.evaluationValidatedAt
          ? { validated: true, validatedAt: toIsoDate(offlineAgencyDossier.evaluationValidatedAt), validatedBy: offlineAgencyDossier.evaluationValidatedBy ?? null }
          : { validated: false, validatedAt: null, validatedBy: null },
        draft: {
          destination: adminDraft.destination ?? application.destination ?? "europe",
          modelLabel: adminDraft.modelLabel ?? null,
          criteria: adminDraft.criteria ?? null,
          projectKind,
          projectType: scoringProjectType,
          finalScore: Number.isFinite(Number(adminDraft.finalScore)) ? Number(adminDraft.finalScore) : (application.scoringTotal ?? 0),
          verdict: String(adminDraft.verdict ?? ""),
          profileSummary: String(adminDraft.profileSummary ?? ""),
          bilanHtml: typeof adminDraft.bilanHtml === "string" ? adminDraft.bilanHtml : "",
          bilanSource: typeof adminDraft.bilanSource === "string" ? adminDraft.bilanSource : "",
          openingFeeXaf: typeof adminDraft.openingFeeXaf === "number" ? adminDraft.openingFeeXaf : null,
          openingDeadline: typeof adminDraft.openingDeadline === "string" ? adminDraft.openingDeadline : "",
          advisorName: typeof adminDraft.advisorName === "string" ? adminDraft.advisorName : "",
          strengths: Array.isArray(adminDraft.strengths) ? adminDraft.strengths.map(String) : [],
          weaknesses: Array.isArray(adminDraft.weaknesses) ? adminDraft.weaknesses.map(String) : [],
          recommendations: Array.isArray(adminDraft.recommendations) ? adminDraft.recommendations.map(String) : [],
          informationToVerify: Array.isArray(adminDraft.informationToVerify) ? adminDraft.informationToVerify.map(String) : [],
          nextAdminAction: String(adminDraft.nextAdminAction ?? ""),
          message: application.evaluationDeliveryMessage ?? "",
          language: adminDraft.language === "en" ? "en" : "fr",
          subject: application.evaluationDeliverySubject ?? (isProvisionalEvaluationReference(application.dossierNumber) ? "Votre bilan d'évaluation 3M TRAVEL AGENCY" : `Votre Bilan d'Évaluation - Dossier N° ${evaluationDisplayReference(application) ?? application.dossierNumber}`),
          requiresSecondApproval: Boolean(application.evaluationRequiresSecondApproval),
          advisorValidated: adminDraft.advisorValidated === true,
          advisorValidatedAt,
          advisorValidatedByAdminId: typeof adminDraft.advisorValidatedByAdminId === "number" ? adminDraft.advisorValidatedByAdminId : null,
        },
      };
    }),

  previewEvaluationDeliveryEmail: publicProcedure
    .input(sessionInput.extend({ ...evaluationTarget }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const application = await resolveTargetApplication(db, input);
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier d’évaluation introuvable. Vérifiez que le candidat possède un dossier actif avant de préparer son bilan." });
      const candidateSpaceUrl = buildCandidateSpaceAccessUrl(application.dossierNumber);
      const messageHtml = application.evaluationDeliveryMessage ? sanitizeRichTextHtml(application.evaluationDeliveryMessage) : "";
      const html = `${messageHtml ? `<section style="margin-bottom:24px">${messageHtml}</section>` : ""}${generateEvaluationReportHTML(application)}<p style="margin-top:24px">Votre bilan finalisé est également disponible au format PDF dans votre <a href="${candidateSpaceUrl}">Espace client sécurisé</a>.</p><p style="font-size:13px;color:#64748b">Connectez-vous avec l’adresse e-mail associée à votre dossier pour consulter les pièces demandées, les échanges et les prochaines étapes.</p>${buildAdvisorSignatureHtml(application.adminAssignedTo || admin.fullName)}`;
      return {
        recipient: application.email,
        subject: application.evaluationDeliverySubject || `Votre Bilan d'Évaluation - Dossier N° ${evaluationDisplayReference(application) ?? application.dossierNumber}`,
        html,
        attachmentLabel: `Bilan d’évaluation — dossier ${evaluationDisplayReference(application) ?? application.dossierNumber}.pdf`,
        requiresManualValidation: true,
      };
    }),

  previewEvaluationDeliveryPdf: publicProcedure
    .input(sessionInput.extend({ ...evaluationTarget }))
    .mutation(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const application = await resolveTargetApplication(db, input);
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier d’évaluation introuvable. Vérifiez que le candidat possède un dossier actif avant de préparer son bilan." });
      let details: Record<string, any> = {};
      try { details = JSON.parse(application.scoringDetails || "{}"); } catch { details = {}; }
      const draft = details.adminDraft ?? {};
      const hasFreeBilan = typeof draft.bilanHtml === "string" && draft.bilanHtml.length > 0;
      if (!hasFreeBilan && (!draft.verdict || !Array.isArray(draft.recommendations) || !draft.recommendations.length)) throw new TRPCError({ code: "BAD_REQUEST", message: "Enregistrez un bilan complet avant de générer l’aperçu PDF." });
      // L'aperçu PDF est possible dès le brouillon (il est alors marqué « aperçu interne ») ; le PDF final n'est produit qu'à l'envoi, après validation.
      const isDraftPreview = draft.advisorValidated !== true;
      const versions = await db.select({ versionNumber: evaluationBilanVersions.versionNumber, createdAt: evaluationBilanVersions.createdAt, createdByAdminAccountId: evaluationBilanVersions.createdByAdminAccountId, approvalStatus: evaluationBilanVersions.approvalStatus }).from(evaluationBilanVersions).where(eq(evaluationBilanVersions.applicationId, application.id)).orderBy(desc(evaluationBilanVersions.versionNumber)).limit(30);
      const versionNumber = versions[0]?.versionNumber ?? 1;
      const pdf = await createFinalEvaluationPdf(application, versionNumber, versions, { preview: isDraftPreview });
      return { url: pdf.url, key: pdf.key, fileName: `bilan-${isDraftPreview ? "apercu-" : ""}${application.dossierNumber}-v${versionNumber}.pdf`, versionNumber, requiresManualValidation: true, preview: isDraftPreview };
    }),

  sendEvaluationTestEmail: publicProcedure
    .input(sessionInput.extend({ sourceRecordId: z.number().int().positive(), testEmail: z.string().trim().email().max(320) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [applicationRows, internalRecipientRows] = await Promise.all([
        db.select().from(applications).where(eq(applications.id, input.sourceRecordId)).limit(1),
        db.select().from(adminAccounts).where(and(eq(adminAccounts.email, input.testEmail), eq(adminAccounts.status, "active"))).limit(1),
      ]);
      const application = applicationRows[0];
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier d’évaluation introuvable." });
      if (!internalRecipientRows[0]) throw new TRPCError({ code: "FORBIDDEN", message: "L’adresse de test doit appartenir à un administrateur interne actif." });
      const candidateSpaceUrl = buildCandidateSpaceAccessUrl(application.dossierNumber);
      const messageHtml = application.evaluationDeliveryMessage ? sanitizeRichTextHtml(application.evaluationDeliveryMessage) : "";
      const html = `<div style="border:2px solid #f59e0b;background:#fffbeb;padding:12px;margin-bottom:20px;font-family:Arial,sans-serif"><strong>TEST INTERNE — NE PAS DIFFUSER AU CLIENT</strong><br/>Prévisualisation du bilan destiné à ${escapeHtmlText(application.fullName)} (${escapeHtmlText(application.email)}).</div>${messageHtml ? `<section style="margin-bottom:24px">${messageHtml}</section>` : ""}${generateEvaluationReportHTML(application)}<p style="margin-top:24px">Le bilan final sera disponible dans l’<a href="${candidateSpaceUrl}">Espace client sécurisé</a>.</p>${buildAdvisorSignatureHtml(application.adminAssignedTo || admin.fullName)}`;
      await sendEmail({ to: input.testEmail, subject: `[TEST INTERNE] ${application.evaluationDeliverySubject || `Bilan d’évaluation — Dossier ${evaluationDisplayReference(application) ?? application.dossierNumber}`}`, html });
      const source = (await loadSourceSnapshots()).find((item) => item.sourceType === "application" && item.sourceRecordId === application.id);
      if (source) {
        const request = await ensureManagedRequest(source);
        await db.insert(unifiedClientRequestHistory).values({ requestId: request.id, actionType: "evaluation_email_test_sent", comment: `E-mail de test envoyé à l’adresse interne ${input.testEmail}. Aucun envoi candidat n’a été déclenché.`, actorAdminAccountId: admin.id });
      }
      return { success: true, message: `E-mail de test envoyé à ${input.testEmail}. Le client n’a pas été notifié.` };
    }),

  generateDestinationEvaluationDraft: publicProcedure
    .input(sessionInput.extend({ ...evaluationTarget, destination: z.enum(evaluationDestinations) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const application = await resolveTargetApplication(db, input);
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier d’évaluation introuvable. Vérifiez que le candidat possède un dossier actif avant de préparer son bilan." });
      if (application.evaluationDeliveryStatus === "sent") throw new TRPCError({ code: "BAD_REQUEST", message: "Le bilan envoyé ne peut plus être régénéré." });
      const generated = await generateDestinationEvaluationDraft(application, input.destination);
      let details: Record<string, unknown> = {};
      try { details = JSON.parse(application.scoringDetails || "{}"); } catch { details = {}; }
      const adminDraft = { ...generated, advisorValidated: false, advisorValidatedAt: null, advisorValidatedByAdminId: null };
      const nextDetails = { ...details, adminDraft };
      const nextApplication = { ...application, destination: input.destination, scoringDetails: JSON.stringify(nextDetails), scoringTotal: generated.finalScore };
      const latest = (await db.select({ versionNumber: evaluationBilanVersions.versionNumber }).from(evaluationBilanVersions).where(eq(evaluationBilanVersions.applicationId, application.id)).orderBy(desc(evaluationBilanVersions.versionNumber)).limit(1))[0];
      const versionNumber = (latest?.versionNumber ?? 0) + 1;
      const reportHtml = generateEvaluationReportHTML(nextApplication);
      await db.update(applications).set({ destination: input.destination, scoringDetails: nextApplication.scoringDetails, scoringTotal: generated.finalScore, scoringBadge: generated.finalScore >= 80 ? "eligible" : generated.finalScore >= 60 ? "admissible" : "faible", evaluationDeliveryStatus: "draft", evaluationScheduledAt: null, updatedAt: new Date() }).where(eq(applications.id, application.id));
      await db.insert(evaluationBilanVersions).values({ applicationId: application.id, versionNumber, contentJson: JSON.stringify({ adminDraft }), reportHtml, createdByAdminAccountId: admin.id, requiresSecondApproval: application.evaluationRequiresSecondApproval, approvalStatus: "draft" });
      const source = (await loadSourceSnapshots()).find((item) => item.sourceType === "application" && item.sourceRecordId === application.id);
      if (source) { const request = await ensureManagedRequest(source); await db.insert(unifiedClientRequestHistory).values({ requestId: request.id, actionType: "evaluation_ai_draft_generated", comment: `Brouillon IA ${generated.modelLabel} généré pour contrôle obligatoire.`, actorAdminAccountId: admin.id }); }
      return { success: true, draft: adminDraft, reportHtml, versionNumber, message: "Brouillon IA généré. Un conseiller doit le vérifier, le modifier si nécessaire puis le valider avant diffusion." };
    }),

  saveEvaluationDeliveryDraft: publicProcedure
    .input(sessionInput.extend(evaluationDraftSchema.shape))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const application = await resolveTargetApplication(db, input);
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier d’évaluation introuvable. Vérifiez que le candidat possède un dossier actif avant de préparer son bilan." });
      if (application.evaluationDeliveryStatus === "sent") throw new TRPCError({ code: "BAD_REQUEST", message: "Le bilan a déjà été envoyé et ne peut plus être modifié." });
      let details: Record<string, unknown> = {};
      try { details = JSON.parse(application.scoringDetails || "{}"); } catch { details = {}; }
      const previousDraft = (details.adminDraft && typeof details.adminDraft === "object" ? details.adminDraft : {}) as Record<string, unknown>;
      const pastedBilanHtml = typeof input.bilanHtml === "string" ? toBilanHtml(input.bilanHtml) : undefined;
      if (pastedBilanHtml && inspectBilan(pastedBilanHtml).empty) throw new TRPCError({ code: "BAD_REQUEST", message: "Le bilan collé est vide ou trop court : collez le texte complet du bilan." });
      const nextDraft = { ...previousDraft, ...(pastedBilanHtml !== undefined ? { bilanHtml: pastedBilanHtml || undefined, bilanSource: pastedBilanHtml && typeof input.bilanSource === "string" ? input.bilanSource : undefined, bilanMode: pastedBilanHtml ? "libre" : "structure" } : {}), destination: input.destination, finalScore: input.finalScore, verdict: input.verdict, strengths: input.strengths, weaknesses: input.weaknesses, recommendations: input.recommendations, language: input.language, ...(input.openingFeeXaf !== undefined ? { openingFeeXaf: input.openingFeeXaf } : {}), ...(input.openingDeadline !== undefined ? { openingDeadline: input.openingDeadline || undefined } : {}), ...(input.advisorName !== undefined ? { advisorName: input.advisorName || undefined } : {}), advisorValidated: false, advisorValidatedAt: null, advisorValidatedByAdminId: null };
      const nextDetails = { ...details, adminDraft: nextDraft };
      const messageHtml = input.message ? normalizeAdminMessage(input.message) : null;
      const messagePlainText = messageHtml ? richTextToPlainText(messageHtml) : "";
      if (input.message && messagePlainText.length < 3) throw new TRPCError({ code: "BAD_REQUEST", message: "Le message d’accompagnement doit contenir au moins trois caractères lisibles." });
      const feeToApply = input.openingFeeXaf !== undefined && application.paymentStatus !== "SUCCESS" ? input.openingFeeXaf : undefined;
      const updatedApplication = { ...application, ...(feeToApply !== undefined ? { paymentAmount: feeToApply } : {}), destination: input.destination, scoringDetails: JSON.stringify(nextDetails), scoringTotal: input.finalScore, evaluationDeliveryMessage: messageHtml || null, evaluationDeliverySubject: input.subject || null };
      const scoreBadge = input.finalScore >= 80 ? "eligible" : input.finalScore >= 60 ? "admissible" : "faible";
      const latestVersion = (await db.select({ versionNumber: evaluationBilanVersions.versionNumber }).from(evaluationBilanVersions).where(eq(evaluationBilanVersions.applicationId, application.id)).orderBy(desc(evaluationBilanVersions.versionNumber)).limit(1))[0];
      const versionNumber = (latestVersion?.versionNumber ?? 0) + 1;
      const approvalStatus = input.requiresSecondApproval ? "pending" : "not_required" as const;
      const reportHtml = generateEvaluationReportHTML(updatedApplication);
      await db.update(applications).set({ ...(feeToApply !== undefined ? { paymentAmount: feeToApply } : {}), destination: input.destination, scoringDetails: updatedApplication.scoringDetails, scoringTotal: input.finalScore, scoringBadge: scoreBadge, evaluationDeliveryMessage: messageHtml || null, evaluationDeliverySubject: input.subject || null, evaluationDeliveryStatus: "draft", evaluationScheduledAt: null, evaluationRequiresSecondApproval: input.requiresSecondApproval, evaluationApprovalStatus: approvalStatus, evaluationApprovedAt: null, evaluationApprovedByAdminId: null, updatedAt: new Date() }).where(eq(applications.id, application.id));
      await db.insert(evaluationBilanVersions).values({ applicationId: application.id, versionNumber, contentJson: JSON.stringify({ adminDraft: nextDraft, subject: input.subject || null, message: messageHtml || null, messagePlainText: messagePlainText || null }), reportHtml, createdByAdminAccountId: admin.id, requiresSecondApproval: input.requiresSecondApproval, approvalStatus: input.requiresSecondApproval ? "pending" : "draft" });
      const source = (await loadSourceSnapshots()).find((item) => item.sourceType === "application" && item.sourceRecordId === application.id);
      if (source) { const request = await ensureManagedRequest(source); await db.insert(unifiedClientRequestHistory).values({ requestId: request.id, actionType: "evaluation_draft_saved", comment: `Version ${versionNumber} du bilan enregistrée${input.requiresSecondApproval ? " et soumise à une seconde approbation" : ""}.`, actorAdminAccountId: admin.id }); }
      const bilanInspection = typeof nextDraft.bilanHtml === "string" && nextDraft.bilanHtml ? inspectBilan(nextDraft.bilanHtml) : null;
      return { success: true, reportHtml: frameBrandedDocument(reportHtml), bilanInspection, versionNumber, approvalStatus, message: input.requiresSecondApproval ? "Brouillon enregistré et transmis au second approbateur." : "Brouillon enregistré et prévisualisation mise à jour." };
    }),

  validateEvaluationDraft: publicProcedure
    .input(sessionInput.extend({ ...evaluationTarget, validationComment: z.string().trim().min(2).max(1200).optional(), /** Le nom du bilan est correct malgré l'alerte (ex. nom du dossier erroné) : motif écrit, tracé. Ne lève que l'alerte de nom. */ identityOverrideReason: z.string().trim().min(10).max(300).optional() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const application = await resolveTargetApplication(db, input);
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier d’évaluation introuvable. Vérifiez que le candidat possède un dossier actif avant de préparer son bilan." });
      if (application.evaluationDeliveryStatus === "sent") throw new TRPCError({ code: "BAD_REQUEST", message: "Le bilan envoyé ne peut plus être validé." });
      let details: Record<string, unknown> = {};
      try { details = JSON.parse(application.scoringDetails || "{}"); } catch { details = {}; }
      const previousDraft = (details.adminDraft && typeof details.adminDraft === "object" ? details.adminDraft : {}) as Record<string, unknown>;
      const verdict = typeof previousDraft.verdict === "string" ? previousDraft.verdict.trim() : "";
      const freeBilan = typeof previousDraft.bilanHtml === "string" ? previousDraft.bilanHtml : "";
      let identityOverride: { reason: string; foreignName: string; at: string; byAdminId: number | null } | null = null;
      if (freeBilan) {
        // Bilan libre : le même contrôle que le rapport structuré. Une promesse de résultat ou une donnée sensible bloque la validation (jamais supprimée en silence).
        // Les variables ({{montant}}, {{nom}}…) sont remplacées avant le contrôle : seule une zone réellement vide bloque la validation.
        const resolvedBilan = resolveBilanVariables(freeBilan, bilanVariablesFrom({ fullName: application.fullName, dossierNumber: application.dossierNumber, destination: application.destination, visaType: application.visaType, paymentAmount: application.paymentAmount, ...draftExtras(previousDraft) }));
        const inspection = inspectBilan(resolvedBilan);
        if (inspection.empty) throw new TRPCError({ code: "BAD_REQUEST", message: "Le bilan est vide ou trop court pour être validé." });
        if (inspection.forbiddenTerms.length > 0) throw new TRPCError({ code: "BAD_REQUEST", message: `Formulation à revoir avant validation (promesse de résultat) : ${inspection.forbiddenTerms.join(", ")}.` });
        if (inspection.sensitiveData.length > 0) throw new TRPCError({ code: "BAD_REQUEST", message: `Donnée sensible à retirer avant validation : ${inspection.sensitiveData.join(", ")}.` });
        // Un montant ou un champ laissé « [À CONFIRMER] » ne doit jamais partir chez le candidat.
        if (inspection.placeholders.length > 0) throw new TRPCError({ code: "BAD_REQUEST", message: `Zone à compléter restante dans le bilan : ${inspection.placeholders.join(", ")}. Renseignez-la avant validation.` });
        // Relecture automatique : un nom, une note globale ou un total qui ne correspondent pas au dossier bloquent la validation.
        const reviewErrors = reviewBilan(resolvedBilan, { fullName: application.fullName, email: application.email, destinations: [application.destination], expectedAmount: application.paymentAmount && application.paymentAmount > 0 ? application.paymentAmount : proposedOpeningFee(application.visaType) }).filter((issue) => issue.level === "error");
        // Seule l'alerte de NOM peut être levée, avec un motif écrit : un nom de dossier erroné ne doit pas bloquer un bilan juste. Toute autre erreur bloque toujours.
        const nameErrors = reviewErrors.filter((issue) => issue.code === "name_mismatch");
        const blocking = reviewErrors.filter((issue) => issue.code !== "name_mismatch" || !input.identityOverrideReason);
        if (blocking.length > 0) throw new TRPCError({ code: "BAD_REQUEST", message: `Relecture automatique : ${blocking.map((issue) => issue.message).join(" ")}${nameErrors.length && !input.identityOverrideReason ? " Si le nom du bilan est pourtant correct (par exemple parce que le nom du dossier est erroné), confirmez-le avec un motif écrit." : ""}` });
        if (nameErrors.length > 0 && input.identityOverrideReason) {
          identityOverride = { reason: input.identityOverrideReason, foreignName: foreignNameIn(bilanPlainText(resolvedBilan), application.fullName)?.name ?? "", at: new Date().toISOString(), byAdminId: admin.id ?? null };
        }
      } else if (verdict.length < 3) throw new TRPCError({ code: "BAD_REQUEST", message: "Saisissez au moins trois caractères dans le bilan avant validation." });
      const now = new Date();
      const finalDossierNumber = await issueFinalDossierNumber(db, application);
      const shownReference = evaluationDisplayReference(application) ?? finalDossierNumber;
      // Une levée d'alerte précédente ne vaut que pour CE nom : le texte modifié ensuite est contrôlé de nouveau.
      const { identityOverride: _previousOverride, ...draftWithoutOverride } = previousDraft as Record<string, unknown>;
      const nextDraft = { ...draftWithoutOverride, ...(identityOverride ? { identityOverride } : {}), advisorValidated: true, advisorValidatedAt: now.toISOString(), advisorValidatedByAdminId: admin.id };
      await db.update(applications).set({ scoringDetails: JSON.stringify({ ...details, adminDraft: nextDraft, dossierIssuedAt: now.toISOString(), dossierIssuedByAdminId: admin.id }), updatedAt: now }).where(eq(applications.id, application.id));
      const source = (await loadSourceSnapshots()).find((item) => item.sourceType === "application" && item.sourceRecordId === application.id);
      if (source) { const request = await ensureManagedRequest(source); await db.insert(unifiedClientRequestHistory).values({ requestId: request.id, actionType: "evaluation_advisor_validated", comment: `${input.validationComment || "Bilan relu et validé par le conseiller avant diffusion."} Référence du dossier : ${shownReference}.${identityOverride ? ` Alerte de nom levée par le conseiller (« ${identityOverride.foreignName} ») — motif : ${identityOverride.reason}.` : ""}`, actorAdminAccountId: admin.id }); }
      return { success: true, dossierNumber: shownReference, message: "Validation conseiller enregistrée. Le bilan peut être envoyé ou planifié après les approbations requises. La référence « 3M-… » n'apparaît qu'une fois les frais d'ouverture payés." };
    }),

  approveSensitiveEvaluation: publicProcedure
    .input(sessionInput.extend({ ...evaluationTarget, approvalComment: z.string().trim().min(2).max(1200).optional() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const application = await resolveTargetApplication(db, input);
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier d’évaluation introuvable. Vérifiez que le candidat possède un dossier actif avant de préparer son bilan." });
      if (!application.evaluationRequiresSecondApproval || application.evaluationApprovalStatus !== "pending") throw new TRPCError({ code: "BAD_REQUEST", message: "Aucune seconde approbation n’est requise pour ce bilan." });
      const version = (await db.select().from(evaluationBilanVersions).where(eq(evaluationBilanVersions.applicationId, application.id)).orderBy(desc(evaluationBilanVersions.versionNumber)).limit(1))[0];
      if (!version || version.approvalStatus !== "pending") throw new TRPCError({ code: "BAD_REQUEST", message: "Aucune version de bilan en attente d’approbation." });
      if (version.createdByAdminAccountId === admin.id) throw new TRPCError({ code: "FORBIDDEN", message: "Un second administrateur distinct doit approuver ce bilan sensible." });
      const now = new Date();
      await db.update(evaluationBilanVersions).set({ approvalStatus: "approved", approvedByAdminAccountId: admin.id, approvalComment: input.approvalComment || null, approvedAt: now }).where(eq(evaluationBilanVersions.id, version.id));
      await db.update(applications).set({ evaluationApprovalStatus: "approved", evaluationApprovedAt: now, evaluationApprovedByAdminId: admin.id, updatedAt: now }).where(eq(applications.id, application.id));
      const source = (await loadSourceSnapshots()).find((item) => item.sourceType === "application" && item.sourceRecordId === application.id);
      if (source) { const request = await ensureManagedRequest(source); await db.insert(unifiedClientRequestHistory).values({ requestId: request.id, actionType: "evaluation_second_approval", comment: input.approvalComment || "Bilan sensible approuvé par un second administrateur.", actorAdminAccountId: admin.id }); }
      return { success: true, message: "Seconde approbation enregistrée. Le bilan peut désormais être envoyé ou planifié." };
    }),

  scheduleEvaluationDelivery: publicProcedure
    .input(sessionInput.extend({ ...evaluationTarget, scheduledAt: z.date() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      if (input.scheduledAt.getTime() <= Date.now() + 60_000) throw new TRPCError({ code: "BAD_REQUEST", message: "Choisissez une date et heure au moins une minute dans le futur." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const application = await resolveTargetApplication(db, input);
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier d’évaluation introuvable. Vérifiez que le candidat possède un dossier actif avant de préparer son bilan." });
      if (application.evaluationDeliveryStatus === "sent") throw new TRPCError({ code: "BAD_REQUEST", message: "Le bilan a déjà été envoyé." });
      let scheduledDetails: Record<string, unknown> = {};
      try { scheduledDetails = JSON.parse(application.scoringDetails || "{}"); } catch { scheduledDetails = {}; }
      const scheduledDraft = (scheduledDetails.adminDraft && typeof scheduledDetails.adminDraft === "object" ? scheduledDetails.adminDraft : {}) as Record<string, unknown>;
      const scheduleIdentityProblem = bilanIdentityError(application);
      if (scheduleIdentityProblem) throw new TRPCError({ code: "BAD_REQUEST", message: scheduleIdentityProblem });
      if (!canDeliverEvaluation(application.evaluationRequiresSecondApproval, application.evaluationApprovalStatus, scheduledDraft.advisorValidated === true)) throw new TRPCError({ code: "BAD_REQUEST", message: "Le brouillon doit être validé par un conseiller avant programmation, ainsi que par un second administrateur lorsqu’il est sensible." });
      await db.update(applications).set({ evaluationScheduledAt: input.scheduledAt, evaluationDeliveryStatus: "scheduled", updatedAt: new Date() }).where(eq(applications.id, application.id));
      const source = (await loadSourceSnapshots()).find((item) => item.sourceType === "application" && item.sourceRecordId === application.id);
      const scheduledVisa = resolveDeliveryVisaJournal(application);
      if (source) { const request = await ensureManagedRequest(source); await db.insert(unifiedClientRequestHistory).values({ requestId: request.id, actionType: "evaluation_scheduled", comment: `Envoi du bilan ${scheduledVisa.kindLabel} programmé pour le ${input.scheduledAt.toLocaleString("fr-FR")}. Type de visa : ${scheduledVisa.journalVisaLabel}.`, actorAdminAccountId: admin.id }); }
      return { success: true, message: `Bilan ${scheduledVisa.kindLabel} programmé pour le ${input.scheduledAt.toLocaleString("fr-FR")}.` };
    }),

  sendEvaluationNow: publicProcedure
    .input(sessionInput.extend({
      ...evaluationTarget,
      previewConfirmed: z.literal(true),
      attachments: z.array(z.object({ name: z.string().trim().min(1).max(255), mimeType: z.enum(["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "image/jpeg", "image/png"]), contentBase64: z.string().min(1).max(8_000_000), size: z.number().int().positive().max(5 * 1024 * 1024) })).max(3).default([]),
    }))
    .mutation(({ input }) => exclusiveEvaluationSend(input.sourceRecordId, async () => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const application = await resolveTargetApplication(db, input);
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier d’évaluation introuvable. Vérifiez que le candidat possède un dossier actif avant de préparer son bilan." });
      if (application.evaluationDeliveryStatus === "sent") throw new TRPCError({ code: "BAD_REQUEST", message: "Le bilan a déjà été envoyé." });
      if (!["nouveau", "en_evaluation"].includes(application.dossierStatus)) throw new TRPCError({ code: "BAD_REQUEST", message: "Le dossier a déjà progressé vers une étape ultérieure." });
      let deliveryDetails: Record<string, unknown> = {};
      try { deliveryDetails = JSON.parse(application.scoringDetails || "{}"); } catch { deliveryDetails = {}; }
      const deliveryDraft = (deliveryDetails.adminDraft && typeof deliveryDetails.adminDraft === "object" ? deliveryDetails.adminDraft : {}) as Record<string, unknown>;
      const identityProblem = bilanIdentityError(application);
      if (identityProblem) throw new TRPCError({ code: "BAD_REQUEST", message: identityProblem });
      if (!canDeliverEvaluation(application.evaluationRequiresSecondApproval, application.evaluationApprovalStatus, deliveryDraft.advisorValidated === true)) throw new TRPCError({ code: "BAD_REQUEST", message: "Le brouillon doit être validé par un conseiller avant envoi, ainsi que par un second administrateur lorsqu’il est sensible." });
      const visaJournal = resolveDeliveryVisaJournal(application);
      const versionAuditTrail = await db.select({ id: evaluationBilanVersions.id, versionNumber: evaluationBilanVersions.versionNumber, createdAt: evaluationBilanVersions.createdAt, createdByAdminAccountId: evaluationBilanVersions.createdByAdminAccountId, approvalStatus: evaluationBilanVersions.approvalStatus, approvedAt: evaluationBilanVersions.approvedAt, approvedByAdminId: evaluationBilanVersions.approvedByAdminAccountId, approvalComment: evaluationBilanVersions.approvalComment, sentAt: evaluationBilanVersions.sentAt }).from(evaluationBilanVersions).where(eq(evaluationBilanVersions.applicationId, application.id)).orderBy(desc(evaluationBilanVersions.versionNumber)).limit(30);
      const latestVersion = versionAuditTrail[0];
      const versionNumber = latestVersion?.versionNumber ?? 1;
      const finalPdf = await createFinalEvaluationPdf(application, versionNumber, versionAuditTrail);
      const extraAttachments = input.attachments.map((attachment) => ({ filename: attachment.name.replace(/[\\/]/g, "_"), content: Buffer.from(attachment.contentBase64, "base64"), contentType: attachment.mimeType }));
      const candidateSpaceUrl = buildCandidateSpaceAccessUrl(application.dossierNumber);
      const messageHtml = application.evaluationDeliveryMessage ? sanitizeRichTextHtml(application.evaluationDeliveryMessage) : "";
      const plainEmailBaseHtml = `${messageHtml ? `<section style="margin-bottom:24px">${messageHtml}</section>` : ""}${generateEvaluationReportHTML(application)}<p style="margin-top:24px">Votre bilan finalisé est également disponible au format PDF dans votre <a href="${candidateSpaceUrl}">Espace client sécurisé</a>.</p><p style="font-size:13px;color:#64748b">Connectez-vous avec l’adresse e-mail associée à votre dossier pour consulter les pièces demandées, les échanges et les prochaines étapes.</p>${buildAdvisorSignatureHtml(application.adminAssignedTo || admin.fullName)}`;
      // E-mail à l'identité de l'agence (en-tête, coordonnées, mentions légales) avec un bouton vers l'espace client : la suite du parcours est à un clic.
      const emailBaseHtml = renderBrandedEmailHtml({
        title: "Votre bilan d’évaluation",
        reference: evaluationDisplayReference(application),
        preheader: "Votre bilan est prêt : consultez-le, puis ouvrez votre dossier pour avancer.",
        bodyHtml: `${plainEmailBaseHtml}<p style="margin:22px 0 0;font:14px/1.7 'Segoe UI',Calibri,Arial,Helvetica,sans-serif;color:#1f2937;text-align:justify"><strong style="color:#17375e">Et maintenant ?</strong> Si ce bilan vous convient, cliquez sur « Je valide et j’ouvre mon dossier » dans votre espace client. Réunir et vérifier les pièces demande souvent plusieurs semaines : commencer tôt laisse de la marge pour les rendez-vous et les délais de dépôt. Les frais d’ouverture sont confirmés par votre conseiller selon votre profil. Ce bilan évalue la préparation de votre dossier : il ne garantit aucune décision des autorités.</p><p style="margin:16px 0 0;font:13px/1.6 'Segoe UI',Calibri,Arial,Helvetica,sans-serif;color:#475569;text-align:justify"><strong>Ce message est arrivé dans vos courriers indésirables ?</strong> Marquez-le « Non spam » pour recevoir nos prochains messages dans votre boîte principale. Vous pouvez aussi télécharger votre bilan en PDF : <a href="${absoluteSiteUrl(finalPdf.url)}" style="color:#17375e">télécharger mon bilan</a>.</p>`,
        cta: { label: "Je valide et j’ouvre mon dossier", url: candidateSpaceUrl },
      });
      const insertedTracking = await db.insert(evaluationEmails).values({ evaluationId: application.id, candidateEmail: application.email, candidateName: application.fullName, destinationCountry: application.destination || "Mobilité internationale", visaType: visaJournal.journalVisaLabel.slice(0, 100), emailType: "admissibility_report", language: deliveryDraft.language === "en" ? "en" : "fr", scheduledAt: new Date(), status: "pending", reportContent: emailBaseHtml, secureLink: candidateSpaceUrl });
      const trackingEmailId = Number((insertedTracking as any)[0]?.insertId ?? 0);
      const availabilityHtml = trackingEmailId > 0 ? appendEvaluationOpenTrackingPixel(emailBaseHtml, trackingEmailId) : emailBaseHtml;
      try {
        await sendEmail({
          to: application.email,
          subject: application.evaluationDeliverySubject || `Votre Bilan d'Évaluation - Dossier N° ${evaluationDisplayReference(application) ?? application.dossierNumber}`,
          html: availabilityHtml,
          attachments: [{ filename: `bilan-${evaluationDisplayReference(application) ?? application.id}-v${versionNumber}.pdf`, content: finalPdf.bytes, contentType: "application/pdf" }, ...extraAttachments],
        });
        if (trackingEmailId > 0) await db.update(evaluationEmails).set({ status: "sent", sentAt: new Date(), reportContent: availabilityHtml }).where(eq(evaluationEmails.id, trackingEmailId));
      } catch (error) {
        if (trackingEmailId > 0) await db.update(evaluationEmails).set({ status: "failed", failureReason: error instanceof Error ? error.message : String(error) }).where(eq(evaluationEmails.id, trackingEmailId));
        throw error;
      }
      const now = new Date();
      await db.update(applications).set({ dossierStatus: "bilan_envoye", evaluationCompletedAt: now, evaluationDeliveryStatus: "sent", evaluationScheduledAt: null, evaluationReportPdfKey: finalPdf.key, evaluationReportPdfUrl: finalPdf.url, updatedAt: now }).where(eq(applications.id, application.id));
      if (latestVersion) {
        await db.update(evaluationBilanVersions).set({ approvalStatus: "sent", pdfKey: finalPdf.key, pdfUrl: finalPdf.url, sentAt: now }).where(eq(evaluationBilanVersions.id, latestVersion.id));
      } else {
        await db.insert(evaluationBilanVersions).values({ applicationId: application.id, versionNumber, contentJson: JSON.stringify({ systemGenerated: true }), reportHtml: generateEvaluationReportHTML(application), createdByAdminAccountId: admin.id, requiresSecondApproval: false, approvalStatus: "sent", pdfKey: finalPdf.key, pdfUrl: finalPdf.url, sentAt: now });
      }
      if (application.candidateId) {
        await db.insert(clientNotifications).values({ candidateId: application.candidateId, type: "evaluation_available", title: "Votre bilan d’évaluation est disponible", body: `Votre bilan finalisé pour le dossier ${evaluationDisplayReference(application) ?? ""} est prêt. Consultez-le et téléchargez votre PDF depuis votre espace client.`, actionUrl: "/mon-espace", isRead: false, emailSentAt: now });
      }
      let justificatifsAuto: Awaited<ReturnType<typeof maybeSendJustificatifsAfterBilan>> | null = null;
      try {
        justificatifsAuto = await maybeSendJustificatifsAfterBilan(db, application.id, { actorEmail: admin.email || admin.fullName || null });
      } catch (error) {
        console.warn("[sendEvaluationNow] justificatifs auto après bilan:", error);
      }
      // Alerte interne systématique : l'évaluation est effectuée (le bilan est parti), la suite dépend de la réponse du candidat.
      try { await db.insert(adminNotifications).values({ type: "new_evaluation", title: "Évaluation effectuée : bilan envoyé", message: `${application.fullName} (${evaluationDisplayReference(application) ?? "sans référence"}) — bilan ${visaJournal.kindLabel} envoyé dans l'espace client et par e-mail. Étape suivante : le candidat valide son bilan et ouvre son dossier.`.slice(0, 1000), relatedId: `evaluation_sent:${application.id}`, targetAdminType: null, isRead: false }); } catch { /* l'alerte ne bloque jamais l'envoi déjà effectué */ }
      // Bilan en PDF aussi par WhatsApp quand l'envoi automatique est configuré : au mieux, sans jamais faire échouer l'envoi du bilan.
      if (isWhatsAppConfigured()) {
        void sendBilanPdfByWhatsApp(db, application.id).catch((error) => console.warn("[sendEvaluationNow] WhatsApp PDF non envoyé:", error instanceof Error ? error.message : error));
      }
      void acknowledgeBilanSent({ fullName: application.fullName, email: application.email, dossierNumber: evaluationDisplayReference(application) ?? "sans référence", destination: application.destination, kindLabel: visaJournal.kindLabel, sentBy: admin.fullName || admin.email || "un administrateur" });
      const journalComment = `Bilan ${visaJournal.kindLabel} validé et envoyé (espace client + e-mail) après contrôle d’aperçu. Type de visa utilisé : ${visaJournal.journalVisaLabel}.`;
      const source = (await loadSourceSnapshots()).find((item) => item.sourceType === "application" && item.sourceRecordId === application.id);
      if (source) {
        const request = await ensureManagedRequest(source);
        await db.insert(unifiedClientRequestHistory).values({ requestId: request.id, actionType: "evaluation_sent", comment: journalComment, actorAdminAccountId: admin.id });
        // Étape suivante automatique : la balle passe au candidat (valider et ouvrir son dossier) ; l'équipe est prévenue que l'évaluation est faite.
        await db.update(unifiedClientRequests).set({ workflowStatus: "waiting_customer" }).where(eq(unifiedClientRequests.id, request.id));
        await db.insert(unifiedClientRequestHistory).values({ requestId: request.id, actionType: "next_step_auto", previousValue: null, newValue: "waiting_customer", comment: "Étape suivante : en attente de la réponse du candidat (valider son bilan et ouvrir son dossier).", actorAdminAccountId: admin.id });
      }
      const linkedCase = (await db.select({ id: cases.id }).from(cases).where(eq(cases.legacyApplicationId, application.id)).orderBy(desc(cases.id)).limit(1))[0];
      if (linkedCase) {
        await db.insert(caseActivityLogs).values({
          caseId: linkedCase.id,
          actorRole: "admin",
          actorId: admin.id,
          actionType: "evaluation_sent",
          entityType: "evaluation_bilan",
          entityId: String(application.id),
          description: journalComment,
        });
      }
      return {
        success: true,
        dossierNumber: evaluationDisplayReference(application) ?? application.dossierNumber,
        projectKind: visaJournal.projectKind,
        visaType: visaJournal.journalVisaLabel,
        justificatifsAuto,
        message: `Bilan ${visaJournal.kindLabel} validé et envoyé immédiatement dans l’espace client et par e-mail.`,
      };
    })),
  listEvaluationDeliveryHistory: publicProcedure
    .input(sessionInput.extend({ sourceRecordId: z.number().int().positive() }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const rows = await db.select({ id: evaluationEmails.id, evaluationId: evaluationEmails.evaluationId, status: evaluationEmails.status, sentAt: evaluationEmails.sentAt, createdAt: evaluationEmails.createdAt, reportContent: evaluationEmails.reportContent, candidateEmail: evaluationEmails.candidateEmail, candidateName: evaluationEmails.candidateName, destinationCountry: evaluationEmails.destinationCountry, visaType: evaluationEmails.visaType, emailType: evaluationEmails.emailType, failureReason: evaluationEmails.failureReason }).from(evaluationEmails).where(eq(evaluationEmails.evaluationId, input.sourceRecordId)).orderBy(desc(evaluationEmails.createdAt)).limit(30);
      return rows.map((row) => {
        const projectKind = resolveEvaluationProjectKind(row.visaType);
        return {
          ...row,
          projectKind,
          projectKindLabel: EVALUATION_KIND_LABELS[projectKind],
          contentText: row.reportContent ? richTextToPlainText(row.reportContent) : "",
          reportContent: undefined,
        };
      });
    }),

  resendEvaluationHistory: publicProcedure
    .input(sessionInput.extend({ emailId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const row = (await db.select().from(evaluationEmails).where(eq(evaluationEmails.id, input.emailId)).limit(1))[0];
      if (!row?.reportContent) throw new TRPCError({ code: "NOT_FOUND", message: "Le contenu de ce bilan historique n’est plus disponible." });
      const subject = `Rappel de votre bilan d’évaluation - 3M TRAVEL AGENCY`;
      const inserted = await db.insert(evaluationEmails).values({ evaluationId: row.evaluationId, candidateEmail: row.candidateEmail, candidateName: row.candidateName, destinationCountry: row.destinationCountry, visaType: row.visaType, emailType: "follow_up", language: row.language, scheduledAt: new Date(), status: "pending", reportContent: row.reportContent, secureLink: row.secureLink });
      const trackingId = Number((inserted as any)[0]?.insertId ?? 0);
      try {
        await sendEmail({ to: row.candidateEmail, subject, html: row.reportContent });
        if (trackingId > 0) await db.update(evaluationEmails).set({ status: "sent", sentAt: new Date() }).where(eq(evaluationEmails.id, trackingId));
        return { success: true, message: `Bilan renvoyé à ${row.candidateEmail}.`, actor: admin.email };
      } catch (error) {
        if (trackingId > 0) await db.update(evaluationEmails).set({ status: "failed", failureReason: error instanceof Error ? error.message : String(error) }).where(eq(evaluationEmails.id, trackingId));
        throw error;
      }
    }),


  listUnviewedEvaluationReports: publicProcedure
    .input(sessionInput)
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const rows = await db.select({ id: applications.id, dossierNumber: applications.dossierNumber, fullName: applications.fullName, email: applications.email, destination: applications.destination, adminAssignedTo: applications.adminAssignedTo, evaluationCompletedAt: applications.evaluationCompletedAt, evaluationReportReminderSentAt: applications.evaluationReportReminderSentAt }).from(applications).where(and(eq(applications.evaluationDeliveryStatus, "sent"), isNull(applications.evaluationReportViewedAt))).orderBy(asc(applications.evaluationCompletedAt)).limit(500);
      const now = Date.now();
      return { generatedAt: new Date(now), rows: rows.map((row) => ({ ...row, hoursSinceSent: row.evaluationCompletedAt ? Math.max(0, Math.floor((now - row.evaluationCompletedAt.getTime()) / 3_600_000)) : 0, advisorName: row.adminAssignedTo })) };
    }),

  sendEvaluationReminder: publicProcedure
    .input(sessionInput.extend({ applicationId: z.number().int().positive(), language: z.enum(["fr", "en"]).default("fr"), customMessage: z.string().trim().max(3000).optional() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const application = (await db.select().from(applications).where(eq(applications.id, input.applicationId)).limit(1))[0];
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable." });
      if (application.evaluationDeliveryStatus !== "sent" || application.evaluationReportViewedAt) throw new TRPCError({ code: "BAD_REQUEST", message: "Ce bilan n’est plus éligible à une relance." });
      const now = new Date();
      const minimumNextReminder = application.evaluationReportReminderSentAt ? new Date(application.evaluationReportReminderSentAt.getTime() + 24 * 60 * 60 * 1000) : null;
      if (minimumNextReminder && minimumNextReminder > now) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: `Une relance a déjà été envoyée. Réessayez après le ${minimumNextReminder.toLocaleString("fr-FR")}.` });
      const language = input.language as EvaluationReminderLanguage;
      const candidateSpaceUrl = buildCandidateSpaceAccessUrl(application.dossierNumber);
      const baseHtml = buildEvaluationReminderEmailHtml(application.fullName, application.dossierNumber, language, input.customMessage);
      const trackingInsert = await db.insert(evaluationEmails).values({ evaluationId: application.id, candidateEmail: application.email, candidateName: application.fullName, destinationCountry: application.destination || "Mobilité internationale", visaType: application.visaType || "Évaluation de profil", emailType: "reminder", scheduledAt: now, status: "pending", reportContent: baseHtml, secureLink: candidateSpaceUrl });
      const trackingEmailId = Number((trackingInsert as any)[0]?.insertId ?? 0);
      const html = trackingEmailId > 0 ? appendEvaluationOpenTrackingPixel(baseHtml, trackingEmailId) : baseHtml;
      try {
        await sendEmail({ to: application.email, subject: buildEvaluationReminderEmailSubject(application.dossierNumber, language), html });
        if (trackingEmailId > 0) await db.update(evaluationEmails).set({ status: "sent", sentAt: now, reportContent: html }).where(eq(evaluationEmails.id, trackingEmailId));
      } catch (error) {
        if (trackingEmailId > 0) await db.update(evaluationEmails).set({ status: "failed", failureReason: error instanceof Error ? error.message : String(error) }).where(eq(evaluationEmails.id, trackingEmailId));
        throw error;
      }
      await db.update(applications).set({ evaluationReportReminderSentAt: now, updatedAt: now }).where(eq(applications.id, application.id));
      if (application.candidateId) await db.insert(clientNotifications).values({ candidateId: application.candidateId, type: "evaluation_reminder", title: language === "en" ? "Reminder: your evaluation report is available" : "Rappel : votre bilan vous attend", body: language === "en" ? `Your evaluation report for file ${application.dossierNumber} is still available in your client area.` : `Votre bilan pour le dossier ${application.dossierNumber} reste disponible dans votre espace client.`, actionUrl: "/mon-espace", isRead: false, emailSentAt: now });
      const source = (await loadSourceSnapshots()).find((item) => item.sourceType === "application" && item.sourceRecordId === application.id);
      if (source) { const request = await ensureManagedRequest(source); await db.insert(unifiedClientRequestHistory).values({ requestId: request.id, actionType: "evaluation_reminder_sent", comment: `Relance de consultation envoyée par e-mail en ${language === "en" ? "anglais" : "français"}.`, actorAdminAccountId: admin.id }); }
      return { success: true, message: language === "en" ? "The reminder was sent by e-mail and recorded in the file." : "La relance a été envoyée par e-mail et enregistrée dans le dossier." };
    }),

  getCustomer360: publicProcedure
    .input(sessionInput.extend({ sourceType: z.enum(sourceTypes), sourceRecordId: z.number().int().positive() }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const source = (await loadSourceSnapshots()).find((item) => item.sourceType === input.sourceType && item.sourceRecordId === input.sourceRecordId);
      if (!source) throw new TRPCError({ code: "NOT_FOUND", message: "Demande introuvable." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const request = await ensureManagedRequest(source);
      const [history, dossierRows, evaluationRows, consultationRows, flightRows, insuranceRows, translationRows, documents, messages] = await Promise.all([
        db.select().from(unifiedClientRequestHistory).where(eq(unifiedClientRequestHistory.requestId, request.id)).orderBy(desc(unifiedClientRequestHistory.createdAt)).limit(100),
        db.select({ id: applications.id, dossierNumber: applications.dossierNumber, destination: applications.destination, visaType: applications.visaType, dossierStatus: applications.dossierStatus, paymentStatus: applications.paymentStatus, createdAt: applications.createdAt }).from(applications).where(eq(applications.email, source.email)).orderBy(desc(applications.createdAt)).limit(20),
        loadLegacyProfileEvaluationsForEmail(db, source.email),
        db.select({ id: consultationRequests.id, targetCountry: consultationRequests.targetCountry, status: consultationRequests.status, createdAt: consultationRequests.createdAt }).from(consultationRequests).where(eq(consultationRequests.email, source.email)).orderBy(desc(consultationRequests.createdAt)).limit(20),
        db.select({ id: flightBookingRequests.id, requestRef: flightBookingRequests.requestRef, status: flightBookingRequests.status, priority: flightBookingRequests.priority, createdAt: flightBookingRequests.createdAt }).from(flightBookingRequests).where(eq(flightBookingRequests.candidateEmail, source.email)).orderBy(desc(flightBookingRequests.createdAt)).limit(20),
        db.select({ id: insuranceRequests.id, reference: insuranceRequests.reference, destinationCountry: insuranceRequests.destinationCountry, status: insuranceRequests.status, createdAt: insuranceRequests.createdAt }).from(insuranceRequests).where(eq(insuranceRequests.email, source.email)).orderBy(desc(insuranceRequests.createdAt)).limit(20),
        db.select({ id: translationRequests.id, documentType: translationRequests.documentType, status: translationRequests.status, paymentStatus: translationRequests.paymentStatus, createdAt: translationRequests.createdAt }).from(translationRequests).where(eq(translationRequests.candidateEmail, source.email)).orderBy(desc(translationRequests.createdAt)).limit(20),
        source.candidateId ? db.select({ id: candidateFiles.id, fileName: candidateFiles.fileName, fileType: candidateFiles.fileType, uploadedAt: candidateFiles.uploadedAt, status: candidateFiles.status }).from(candidateFiles).where(eq(candidateFiles.candidateId, source.candidateId)).orderBy(desc(candidateFiles.uploadedAt)).limit(30) : Promise.resolve([]),
        source.candidateId ? db.select({ id: candidateMessages.id, senderRole: candidateMessages.senderRole, content: candidateMessages.content, createdAt: candidateMessages.createdAt }).from(candidateMessages).where(eq(candidateMessages.candidateId, source.candidateId)).orderBy(desc(candidateMessages.createdAt)).limit(30) : Promise.resolve([]),
      ]);
      return { request: { ...request, source }, history, dossiers: dossierRows, evaluations: evaluationRows, consultations: consultationRows, flights: flightRows, insurance: insuranceRows, translations: translationRows, documents, messages };
    }),

  dashboard: publicProcedure
    .input(sessionInput)
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [sources, managedRows, advisors] = await Promise.all([
        loadSourceSnapshots(),
        db.select().from(unifiedClientRequests).orderBy(desc(unifiedClientRequests.createdAt)).limit(5000),
        db.select({ id: adminAccounts.id, fullName: adminAccounts.fullName, email: adminAccounts.email }).from(adminAccounts).where(eq(adminAccounts.status, "active")).orderBy(adminAccounts.fullName).limit(100),
      ]);
      const managementByKey = new Map(managedRows.map((row) => [`${row.sourceType}:${row.sourceRecordId}`, row]));
      const rows = sources.map((source) => managementByKey.get(`${source.sourceType}:${source.sourceRecordId}`) ?? {
        sourceType: source.sourceType,
        sourceRecordId: source.sourceRecordId,
        workflowStatus: inferUnifiedWorkflow(source.sourceType, source.sourceStatus),
        priority: "normal" as const,
        assignedAdminAccountId: null,
        firstRespondedAt: null,
        dueAt: new Date(source.createdAt.getTime() + 24 * 3_600_000),
        lastActivityAt: source.updatedAt,
        closedAt: null,
        createdAt: source.createdAt,
        updatedAt: source.updatedAt,
      });
      const now = Date.now();
      const active = rows.filter((row) => !["completed", "closed", "rejected"].includes(row.workflowStatus));
      const completed = rows.filter((row) => row.workflowStatus === "completed" || row.workflowStatus === "closed");
      const conversionBase = rows.filter((row) => ["application", "evaluation", "consultation"].includes(row.sourceType));
      const converted = conversionBase.filter((row) => ["processing", "submitted", "completed", "closed"].includes(row.workflowStatus));
      const durations = completed.map((row) => (row.closedAt ?? row.updatedAt).getTime() - row.createdAt.getTime()).filter((value) => value >= 0);
      const bySource = sourceTypes.map((sourceType) => ({ sourceType, total: rows.filter((row) => row.sourceType === sourceType).length }));
      const byAdvisor = new Map<number | null, number>();
      active.forEach((row) => byAdvisor.set(row.assignedAdminAccountId, (byAdvisor.get(row.assignedAdminAccountId) ?? 0) + 1));
      return {
        totals: { all: rows.length, active: active.length, unassigned: active.filter((row) => !row.assignedAdminAccountId).length, overdue: active.filter((row) => getUnifiedSlaState(row as any) === "overdue").length, conversionRate: conversionBase.length ? Math.round((converted.length / conversionBase.length) * 100) : 0, averageProcessingHours: durations.length ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length / 3_600_000) : 0, lastCalculatedAt: new Date(now) },
        bySource,
        byAdvisor: Array.from(byAdvisor.entries()).map(([advisorId, total]) => ({ advisorId, total })),
        advisorWorkload: calculateAdvisorWorkload(advisors, active as any, new Date(now)),
      };
    }),

  myToday: publicProcedure
    .input(sessionInput)
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const rows = await db.select().from(unifiedClientRequests).where(eq(unifiedClientRequests.assignedAdminAccountId, admin.id)).orderBy(unifiedClientRequests.dueAt, desc(unifiedClientRequests.priority)).limit(100);
      const now = new Date();
      const start = new Date(now); start.setHours(0, 0, 0, 0);
      const end = new Date(now); end.setHours(23, 59, 59, 999);
      const open = rows.filter((row) => !["completed", "closed", "rejected"].includes(row.workflowStatus));
      return {
        admin: { id: admin.id, fullName: admin.fullName },
        overdue: open.filter((row) => row.dueAt && row.dueAt < now),
        today: open.filter((row) => row.dueAt && row.dueAt >= start && row.dueAt <= end),
        noDueDate: open.filter((row) => !row.dueAt),
        blocked: open.filter((row) => ["waiting_customer", "documents_review", "payment_review"].includes(row.workflowStatus) || (row.dueAt && row.dueAt < now)),
        totalOpen: open.length,
      };
    }),

  evaluationReviewsToday: publicProcedure
    .input(evaluationQueueInput)
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const candidates = await db.select({ id: applications.id, dossierNumber: applications.dossierNumber, fullName: applications.fullName, destination: applications.destination, scoringTotal: applications.scoringTotal, adminAssignedTo: applications.adminAssignedTo, evaluationScheduledAt: applications.evaluationScheduledAt, createdAt: applications.createdAt, updatedAt: applications.updatedAt, scoringDetails: applications.scoringDetails, evaluationDeliveryStatus: applications.evaluationDeliveryStatus, dossierStatus: applications.dossierStatus }).from(applications).orderBy(desc(applications.updatedAt)).limit(500);
      const now = new Date();
      const rows = selectEvaluationReviewsForAdvisorToday(candidates, admin, now, input.filter);
      return { generatedAt: now, total: rows.length, rows };
    }),
});
