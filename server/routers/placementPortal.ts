import { TRPCError } from "@trpc/server";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  adminNotifications,
  agencyDossiers,
  applications,
  candidatePlacementConsents,
  candidateFiles,
  candidates,
  caseDocuments,
  clientNotifications,
  evaluations,
  placementAccessRequests,
  placementCandidateProfiles,
  placementEmployerAccounts,
  placementEmployerFavorites,
  placementEmployerFavoriteShares,
  placementEmployerCollaborationEvents,
  placementEmployerNotifications,
  placementOrganizations,
  placementProfileSubmissions,
  placementSubmissionEvents,
  agencyDossierDocuments,
  partnerRegistrationExtras,
} from "../../drizzle/schema";
import { ensurePartnerProfileFromRequest } from "../services/partnerProfiles";
import { relayToAdmin } from "../services/recruitmentRelay";
import { sendAccessDecisionEmail } from "../services/partnerAccessDecision";
import { PARTNER_CATEGORIES, PARTNER_CATEGORY_LABELS, defaultCategoryForOrganizationType, isIntermediaryCategory, organizationTypeForCategory } from "../../shared/partnerModule";
import { computeSelectableStage, POST_SELECTION_LABELS, resolvePostSelectionStage } from "../../shared/talentCorridor";
import { getDb } from "../db";
import { passportPhotoAdminStatus } from "../../shared/passportPhotoRequirement";
import { sendEmail } from "../_core/email";
import { escapeBrandHtml, renderBrandedEmailHtml } from "../../shared/brandHtml";
import { logger } from "../_core/logger";
import { publicProcedure, router } from "../_core/trpc";
import { requireValidAdminSession } from "./adminAuth";
import { verifyCandidateToken } from "./candidate";
import { beginTwoFactorEnrollment, confirmTwoFactorEnrollment, getTwoFactorStatus, verifyTwoFactor } from "../twoFactor";
import { checkLoginAttempts, recordFailedAttempt, resetLoginAttempts, scopedLoginIdentifier } from "../loginAttemptsService";
import { nextPostSelectionStage, type PostSelectionStage } from "../../shared/talentCorridor";
import { storageGetSignedUrl, storagePut } from "../storage";
import { buildPlacementSummaryDraft, buildPlacementSummaryPdf, choosePortraitSource, detectPortrait, enrichDraftFromEvaluation, fillMissingFromBase, type EvaluationProfileColumns, type PortraitSource, fingerprintPlacementSources, normalizePlacementSummaryDraft, summaryFieldsFromCvDraft, type PlacementSummaryDraft } from "../services/placementProfileSummary";
import { SUMMARY_LOCALES, type SummaryLocale } from "../services/placementSummaryLocale";
import { CV_STYLES, styleForCountry } from "../../shared/cvDraft";
import { generateCvDraft } from "../services/cvDraftGenerator";
import { CV_DRAFT_MAX_PER_HOUR, createCvDraftLimiter } from "./cvDraft";
import { listCandidateTranslationsForSummary } from "../services/documentTranslationStore";
import { withTranslationMentions } from "../../shared/documentTranslation";
import { summaryDownloads } from "../../drizzle/cvthequeSummaryAccessSchema";
import { ensureSummaryAccessTables, recordSummaryDownload } from "../services/cvthequeSummaryAccessStore";
import { loadCoherenceReport } from "../services/justificatifCoherenceStore";
import { COHERENCE_OVERRIDE_MIN_CHARS, coherenceBlockingMessage, type CoherenceReport } from "../../shared/justificatifCoherence";
import { agencyEmailMatches } from "../services/agencyDossierEmail";
import { evaluationEmailMatches } from "../services/evaluationEmail";

const employerSessionHours = 24;
export const hashToken = (value: string) => createHash("sha256").update(value).digest("hex");
const makeProfileCode = () => `PRF-${randomBytes(4).toString("hex").toUpperCase()}`;

/** Chaque génération de résumé depuis un CV est un appel facturé au modèle : même plafond que le générateur de CV. */
const allowSummaryFromCv = createCvDraftLimiter();

type SummaryDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** « /manus-storage/<clé> » → clé ; toute autre forme (lien externe, remontée de dossier) est refusée. */
export function storageKeyFromSiteUrl(url?: string | null): string | null {
  const match = /^\/manus-storage\/([^?#]+)$/.exec(String(url ?? "").trim());
  if (!match) return null;
  const key = decodeURIComponent(match[1]);
  return key.split("/").some((part) => part === ".." || part === "." || part === "") ? null : key;
}

/**
 * Portrait du candidat : seulement avec son accord « photo » ; JPEG/PNG reconnus par signature, 5 Mo au plus.
 * La photo type passeport demandée par l'administration (photo de profil validée) passe en premier : avant, la fiche ne
 * regardait que les pièces « photo » du dossier et partait souvent sans photo alors que la photo passeport existait.
 */
async function loadSharedPortrait(db: SummaryDb, candidate: { id: number; avatarUrl?: string | null; avatarVerificationStatus?: string | null; avatarVerificationReason?: string | null }, photoConsent: boolean) {
  const none = { portrait: null, photoId: null as number | string | null, portraitSource: null as PortraitSource | null };
  if (!photoConsent) return none;
  const photo = (await db.select({ id: candidateFiles.id, key: candidateFiles.fileKey })
    .from(candidateFiles)
    .where(and(eq(candidateFiles.candidateId, candidate.id), eq(candidateFiles.fileType, "photo"), ne(candidateFiles.status, "rejected")))
    .orderBy(desc(candidateFiles.id)).limit(1))[0];
  const choice = choosePortraitSource({
    avatarUrl: candidate.avatarUrl,
    avatarStatus: candidate.avatarVerificationStatus,
    passportPhotoDeposited: passportPhotoAdminStatus({ avatarVerificationReason: candidate.avatarVerificationReason ?? null, avatarVerificationStatus: candidate.avatarVerificationStatus ?? null }) === "deposited",
    dossierPhotoId: photo?.id ?? null,
  });
  if (!choice) return none;
  const found = { photoId: choice.ref, portraitSource: choice.source };
  try {
    // Photo de profil : seule une adresse du stockage du site (« /manus-storage/<clé> ») est lue, jamais une adresse externe.
    const key = choice.source === "dossier_photo" ? photo?.key ?? null : storageKeyFromSiteUrl(candidate.avatarUrl);
    if (!key) return { ...found, portrait: null };
    const response = await fetch(await storageGetSignedUrl(key), { signal: AbortSignal.timeout(8000) });
    return { ...found, portrait: response.ok ? detectPortrait(Buffer.from(await response.arrayBuffer())) : null };
  } catch (error) {
    logger.warn("[placementSummary] portrait illisible", { candidateId: candidate.id, error: error instanceof Error ? error.message : String(error) });
    return { ...found, portrait: null };
  }
}

/** Crée un profil de synthèse brouillon si le compte candidat existe mais n’a pas encore de fiche placement. */
async function ensureSummaryProfile(
  db: SummaryDb,
  candidateId: number,
  adminId: number,
  hints?: { destination?: string | null; procedure?: string | null },
) {
  const candidate = (await db.select().from(candidates).where(eq(candidates.id, candidateId)).limit(1))[0];
  if (!candidate) throw new TRPCError({ code: "NOT_FOUND", message: "Compte candidat introuvable pour la fiche synthèse." });
  const existing = (await db.select().from(placementCandidateProfiles).where(and(eq(placementCandidateProfiles.candidateId, candidateId), isNull(placementCandidateProfiles.archivedAt))).orderBy(desc(placementCandidateProfiles.updatedAt)).limit(1))[0];
  if (existing) return existing;
  let preferredLabel = "";
  if (candidate.preferredDestinations) {
    try {
      const parsed = JSON.parse(candidate.preferredDestinations);
      preferredLabel = Array.isArray(parsed) ? String(parsed[0] ?? "") : String(parsed ?? "");
    } catch {
      preferredLabel = String(candidate.preferredDestinations);
    }
  }
  const destination = (hints?.destination || preferredLabel || "À préciser").toString().trim().slice(0, 120) || "À préciser";
  const procedure = (hints?.procedure || candidate.visaType || "À préciser").toString().trim().slice(0, 160) || "À préciser";
  const summary = "Fiche synthèse à compléter par l’administration avant toute diffusion partenaire.";
  const profileCode = makeProfileCode();
  await db.insert(placementCandidateProfiles).values({
    candidateId,
    profileCode,
    summary,
    targetDestination: destination,
    targetProcedure: procedure,
    createdByAdminId: adminId,
    summaryStatus: "draft",
  });
  const reloaded = (await db.select().from(placementCandidateProfiles).where(and(eq(placementCandidateProfiles.candidateId, candidateId), isNull(placementCandidateProfiles.archivedAt))).orderBy(desc(placementCandidateProfiles.updatedAt)).limit(1))[0];
  if (!reloaded) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Impossible de créer le profil de synthèse." });
  return reloaded;
}

/** Source complémentaire : une table absente ou une requête en échec n'empêche jamais d'ouvrir la fiche. */
async function optionalRows<T>(query: PromiseLike<T>, fallback: T): Promise<T> {
  try { return await query; } catch (error) {
    logger.warn("[placementSummary] source complémentaire indisponible", { error: error instanceof Error ? error.message : String(error) });
    return fallback;
  }
}

/** Tout ce qui alimente la fiche de synthèse d'un candidat, lu dans le dossier (jamais saisi par l'administrateur). */
async function loadSummarySources(db: SummaryDb, candidateId: number) {
  const profile = (await db.select().from(placementCandidateProfiles).where(and(eq(placementCandidateProfiles.candidateId, candidateId), isNull(placementCandidateProfiles.archivedAt))).orderBy(desc(placementCandidateProfiles.updatedAt)).limit(1))[0];
  const candidate = (await db.select().from(candidates).where(eq(candidates.id, candidateId)).limit(1))[0];
  if (!profile || !candidate) throw new TRPCError({ code: "NOT_FOUND", message: "Profil de synthèse introuvable." });
  const consent = (await db.select().from(candidatePlacementConsents).where(eq(candidatePlacementConsents.candidateId, candidateId)).limit(1))[0];
  const [candidateDocs, agencyDocs, caseDocs, latestEvaluation] = await Promise.all([
    db.select({ type: candidateFiles.fileType, name: candidateFiles.fileName, status: candidateFiles.status, comment: candidateFiles.rejectionReason }).from(candidateFiles).where(eq(candidateFiles.candidateId, candidateId)).limit(200),
    db.select({ type: agencyDossierDocuments.documentType, name: agencyDossierDocuments.documentName, status: agencyDossierDocuments.verificationStatus, comment: agencyDossierDocuments.verificationComment }).from(agencyDossierDocuments).innerJoin(agencyDossiers, eq(agencyDossierDocuments.dossierId, agencyDossiers.id)).where(agencyEmailMatches(candidate.email)).limit(200),
    // Pièces des dossiers suivis dans la fiche 360 (dont celles déposées par l'administration) : avant, absentes de la fiche.
    optionalRows(db.select({ type: caseDocuments.documentType, name: caseDocuments.fileName, status: caseDocuments.reviewStatus }).from(caseDocuments).where(eq(caseDocuments.candidateId, candidateId)).limit(200), [] as Array<{ type: string; name: string; status: string }>),
    // Bilan le plus récent : complète secteur, expérience, langues, intitulé, parcours et formation quand la fiche dit « À préciser ».
    optionalRows(db.select().from(evaluations).where(or(eq(evaluations.candidateId, candidateId), evaluationEmailMatches(candidate.email))).orderBy(desc(evaluations.createdAt)).limit(1), [] as Array<typeof evaluations.$inferSelect>).then((rows) => rows[0] ?? null),
  ]);
  const rawBase = buildPlacementSummaryDraft({ fullName: candidate.fullName || "Candidat", destination: profile.targetDestination, procedure: profile.targetProcedure, sector: profile.sector, yearsExperience: profile.yearsExperience, languages: profile.languagesSummary, profileSummary: profile.summary, documents: [...candidateDocs, ...agencyDocs, ...caseDocs] });
  const enriched = enrichDraftFromEvaluation(rawBase, latestEvaluation as EvaluationProfileColumns | null);
  // Traductions des pièces (fiche 360) : seule la mention « vérifiée » ou « traduite » entre dans la fiche, jamais le texte ni le fichier.
  const translations = await optionalRows(listCandidateTranslationsForSummary(db as any, candidateId), [] as Awaited<ReturnType<typeof listCandidateTranslationsForSummary>>);
  const base = { ...enriched, documents: withTranslationMentions(enriched.documents, translations) };
  const photoConsent = consent?.status === "granted" && Boolean(consent.photoShareConsent);
  const { portrait, photoId, portraitSource } = await loadSharedPortrait(db, candidate, photoConsent);
  const sourceFingerprint = fingerprintPlacementSources({ draft: base, fullName: candidate.fullName || "", photoConsent, photoId });
  return { profile, candidate, consent, base, photoConsent, portrait, photoId, portraitSource, sourceFingerprint, evaluation: latestEvaluation };
}

/**
 * Contrôle « informations déclarées ↔ justificatifs déposés » (règles déterministes, admin uniquement).
 * Une panne du contrôle n'empêche jamais d'ouvrir la fiche : le rapport est alors absent (null).
 */
async function coherenceFor(db: SummaryDb, sources: { candidate: typeof candidates.$inferSelect; evaluation: typeof evaluations.$inferSelect | null }, draft: Pick<PlacementSummaryDraft, "experiences" | "education" | "experience" | "languages">): Promise<CoherenceReport | null> {
  try {
    return await loadCoherenceReport(db, { candidate: sources.candidate, evaluation: sources.evaluation, draft });
  } catch (error) {
    logger.warn("[placementSummary] contrôle des justificatifs indisponible", { candidateId: sources.candidate.id, error: error instanceof Error ? error.message : String(error) });
    return null;
  }
}

/** Alerte bloquante sans motif de levée suffisant : la validation ou la transmission est refusée. */
function assertCoherenceOrOverride(report: CoherenceReport | null, override: string | undefined) {
  if (!report || report.counts.blocking === 0) return null;
  const reason = (override ?? "").trim();
  if (reason.length < COHERENCE_OVERRIDE_MIN_CHARS) throw new TRPCError({ code: "PRECONDITION_FAILED", message: coherenceBlockingMessage(report) });
  return `Contrôle des justificatifs : ${report.counts.blocking} alerte(s) bloquante(s) levée(s) après vérification — ${reason}`;
}

const summaryLocaleInput = z.enum(SUMMARY_LOCALES).optional();

/**
 * PDF d'une fiche VALIDÉE dans la langue demandée. Français : le PDF figé à la validation (inchangé).
 * Anglais : produit à la demande à partir du brouillon validé tel quel (mêmes rubriques, mêmes pièces, même identité
 * « prénom + initiale ») ; le portrait n'est repris qu'avec l'accord photo actuel du candidat.
 */
export async function approvedSummaryFile(db: SummaryDb, profile: typeof placementCandidateProfiles.$inferSelect, locale: SummaryLocale | undefined) {
  if (!profile.summaryPdfKey) throw new TRPCError({ code: "NOT_FOUND", message: "Aucune fiche validée." });
  if (locale !== "en") return { url: await storageGetSignedUrl(profile.summaryPdfKey), pdfBase64: null, filename: `fiche-synthese-${profile.profileCode}.pdf` };
  let approved: PlacementSummaryDraft;
  try {
    approved = JSON.parse(profile.summaryDraft || "") as PlacementSummaryDraft;
    if (!approved?.identity || !Array.isArray(approved.documents) || !approved.profileSummary) throw new Error("incomplete");
  } catch {
    throw new TRPCError({ code: "NOT_FOUND", message: "La version anglaise n'est pas disponible : revalidez la fiche." });
  }
  const sources = await loadSummarySources(db, profile.candidateId);
  const pdf = buildPlacementSummaryPdf(approved, { portrait: sources.portrait, reference: profile.profileCode, locale: "en" });
  return { url: null, pdfBase64: pdf.toString("base64"), filename: `candidate-summary-${profile.profileCode}-en.pdf` };
}

/** Résout candidates.id → référence fiche 360° (online_* / agency_*). */
async function resolveAdminCandidateRef(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  candidateId: number,
): Promise<string | null> {
  const byCandidate = (await db.select({ id: applications.id }).from(applications)
    .where(and(eq(applications.candidateId, candidateId), isNull(applications.deletedAt)))
    .orderBy(desc(applications.createdAt)).limit(1))[0];
  if (byCandidate) return `online_${byCandidate.id}`;
  const candidate = (await db.select({ email: candidates.email }).from(candidates).where(eq(candidates.id, candidateId)).limit(1))[0];
  if (!candidate?.email) return null;
  const byEmail = (await db.select({ id: applications.id }).from(applications)
    .where(and(eq(applications.email, candidate.email), isNull(applications.deletedAt)))
    .orderBy(desc(applications.createdAt)).limit(1))[0];
  if (byEmail) return `online_${byEmail.id}`;
  const agency = (await db.select({ id: agencyDossiers.id }).from(agencyDossiers)
    .where(and(agencyEmailMatches(candidate.email), isNull(agencyDossiers.deletedAt)))
    .orderBy(desc(agencyDossiers.createdAt)).limit(1))[0];
  if (agency) return `agency_${agency.id}`;
  return null;
}
const partnerAccessRequestSchema = z.object({
  organizationType: z.enum(["placement_partner", "employer"]),
  legalName: z.string().trim().min(2).max(255),
  registrationNumber: z.string().trim().max(120).optional(),
  country: z.string().trim().min(2).max(120),
  city: z.string().trim().max(120).optional(),
  website: z.string().trim().max(320).optional(),
  contactFullName: z.string().trim().min(2).max(255),
  contactEmail: z.string().email().max(320),
  contactPhone: z.string().trim().min(6).max(64),
  contactRole: z.string().trim().min(2).max(160),
  sectors: z.string().trim().max(255).optional(),
  targetMarkets: z.string().trim().max(255).optional(),
  message: z.string().trim().min(20).max(3000),
  /** Charte partenaire : aucune facturation candidat + confidentialité. */
  acknowledgeCharter: z.literal(true),
  /** Catégorie précise (employeur direct, recruteur / cabinet, agence) ; rattachée aux deux types d'organisation existants. */
  partnerCategory: z.enum(PARTNER_CATEGORIES).optional(),
  /** Intermédiaires : entreprise bénéficiaire ou mandat, ou indication que ces informations sont confidentielles. */
  mandateCompany: z.string().trim().max(255).optional(),
  mandateConfidential: z.boolean().optional(),
}).superRefine((value, ctx) => {
  if (value.partnerCategory && organizationTypeForCategory(value.partnerCategory) !== value.organizationType) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["partnerCategory"], message: "La catégorie choisie ne correspond pas au type d’organisation." });
  }
  if (value.partnerCategory && isIntermediaryCategory(value.partnerCategory) && !value.mandateCompany?.trim() && !value.mandateConfidential) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["mandateCompany"], message: "Indiquez l’entreprise bénéficiaire ou le mandat, ou précisez que ces informations sont confidentielles." });
  }
  if (value.organizationType === "placement_partner" && !(value.registrationNumber?.trim().length)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["registrationNumber"],
      message: "Le numéro d’enregistrement ou de licence est obligatoire pour une agence de placement.",
    });
  }
});
const collaborationAuditActionSchema = z.enum([
  "favorite_shared",
  "favorite_share_revoked",
  "collaborator_promoted",
  "collaborator_role_reader",
  "collaborator_suspended",
  "collaborator_reactivated",
  "collaborator_suspension_reviewed",
]);

export async function getEmployerSession(rawToken: string) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
  const account = (await db.select().from(placementEmployerAccounts)
    .where(and(eq(placementEmployerAccounts.sessionTokenHash, hashToken(rawToken)), eq(placementEmployerAccounts.status, "active")))
    .limit(1))[0];
  if (!account || !account.sessionExpiresAt || account.sessionExpiresAt <= new Date()) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Session employeur expirée ou invalide." });
  }
  const organization = (await db.select().from(placementOrganizations)
    .where(and(eq(placementOrganizations.id, account.organizationId), eq(placementOrganizations.verificationStatus, "verified"))).limit(1))[0];
  if (!organization) throw new TRPCError({ code: "FORBIDDEN", message: "Organisation non vérifiée ou accès suspendu." });
  return { db, account, organization };
}

export function requireEmployerManager(account: { collaborationRole: "reader" | "manager" }) {
  if (account.collaborationRole !== "manager") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Cette action est réservée aux gestionnaires de l’organisation." });
  }
}

async function writeCollaborationEvent(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  data: { organizationId: number; actorId: number; actorName: string; action: string; targetId?: number | null; targetName?: string | null; shareId?: number | null; profileCode?: string | null },
) {
  await db.insert(placementEmployerCollaborationEvents).values({
    organizationId: data.organizationId,
    actorEmployerAccountId: data.actorId,
    actorName: data.actorName,
    action: data.action,
    targetEmployerAccountId: data.targetId ?? null,
    targetName: data.targetName ?? null,
    shareId: data.shareId ?? null,
    profileCode: data.profileCode ?? null,
  });
}

/** Libellé montré au candidat : type d'organisme et pays, jamais le nom de l'organisme (confidentialité des partenaires). */
export function submissionRecipientLabel(organization: { organizationType: string; country?: string | null }): string {
  const kind = organization.organizationType === "employer" ? "un employeur" : "une agence de placement";
  const country = organization.country?.trim();
  return country ? `${kind} (${country})` : kind;
}

/** Statut d'une soumission, tel que le candidat le lit dans son espace. */
export const CANDIDATE_SUBMISSION_STATUS_LABELS: Record<string, string> = {
  submitted: "Dossier transmis",
  under_review: "En cours d'étude",
  shortlisted: "Présélectionné",
  selected: "Retenu",
  not_selected: "Non retenu pour ce poste",
  documents_requested: "Pièces complémentaires demandées",
  procedure_ready: "Procédure engagée",
  withdrawn: "Présentation retirée",
};

async function notifyCandidateOfSubmission(db: SummaryDb, input: { candidateId: number; profileCode: string; organization: { organizationType: string; country?: string | null } }): Promise<boolean> {
  const recipient = submissionRecipientLabel(input.organization);
  const title = "Votre dossier a été présenté à un recruteur";
  const body = `3M a transmis votre fiche synthèse (réf. ${input.profileCode}) à ${recipient}. Vos coordonnées ne sont pas communiquées : toute réponse passe par 3M. Nous vous tiendrons informé(e) de la suite dans votre espace.`;
  let notified = false;
  try {
    await db.insert(clientNotifications).values({ candidateId: input.candidateId, type: "placement_profile_submitted", title, body, actionUrl: "/mon-espace", isRead: false });
    notified = true;
  } catch (error) {
    logger.error("placement_portal.submission_notification_failed", { candidateId: input.candidateId }, error);
  }
  try {
    const candidate = (await db.select({ email: candidates.email, fullName: candidates.fullName }).from(candidates).where(eq(candidates.id, input.candidateId)).limit(1))[0];
    if (candidate?.email) {
      const firstName = (candidate.fullName || "").trim().split(/\s+/)[0] || "";
      await sendEmail({
        to: candidate.email,
        subject: "3M TRAVEL AGENCY — Votre dossier a été présenté à un recruteur",
        html: renderBrandedEmailHtml({
          title,
          reference: input.profileCode,
          preheader: `Votre fiche synthèse a été transmise à ${recipient}.`,
          bodyHtml: `<p>Bonjour${firstName ? ` ${escapeBrandHtml(firstName)}` : ""},</p><p>Bonne nouvelle : après traitement de votre dossier, 3M a transmis votre <strong>fiche synthèse</strong> à <strong>${escapeBrandHtml(recipient)}</strong>.</p><p>Vos coordonnées ne sont pas communiquées : toute réponse passe par 3M, et nous vous informerons de chaque étape dans votre espace.</p>`,
          cta: { label: "Suivre mon dossier", url: "https://www.3mtravelagency.com/mon-espace" },
          noteHtml: "Cette présentation ne vaut pas promesse d'embauche : la décision appartient au recruteur.",
        }),
      });
    }
  } catch (error) {
    logger.error("placement_portal.submission_email_failed", { candidateId: input.candidateId }, error);
  }
  return notified;
}

/**
 * Téléchargements de la fiche depuis la CVthèque, tels que le candidat les lit : une ligne par organisation
 * (dernier téléchargement), décrite par son type et son pays, jamais par son nom.
 */
async function candidateCvthequeDownloads(db: SummaryDb, profileId: number): Promise<Array<{ id: number; downloadedAt: Date; recipient: string }>> {
  try {
    await ensureSummaryAccessTables(db);
    const rows = await db.select({ id: summaryDownloads.id, organizationId: summaryDownloads.organizationId, createdAt: summaryDownloads.createdAt, organizationType: placementOrganizations.organizationType, country: placementOrganizations.country })
      .from(summaryDownloads).innerJoin(placementOrganizations, eq(summaryDownloads.organizationId, placementOrganizations.id))
      .where(and(eq(summaryDownloads.profileId, profileId), eq(summaryDownloads.source, "cvtheque")))
      .orderBy(desc(summaryDownloads.createdAt)).limit(100);
    const seen = new Set<number>();
    return rows.filter((row) => (seen.has(row.organizationId) ? false : (seen.add(row.organizationId), true))).slice(0, 30)
      .map((row) => ({ id: row.id, downloadedAt: row.createdAt, recipient: submissionRecipientLabel(row) }));
  } catch (error) {
    logger.error("placement_portal.candidate_downloads_failed", { profileId }, error);
    return [];
  }
}

export const placementPortalRouter = router({
  /** Espace candidat : sa fiche synthèse traitée (la même que celle remise aux recruteurs) et l'historique de ses présentations. */
  getMyPlacementSummary: publicProcedure.input(z.object({ candidateToken: z.string().min(20) })).query(async ({ input }) => {
    const candidateId = verifyCandidateToken(input.candidateToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const profile = (await db.select().from(placementCandidateProfiles).where(and(eq(placementCandidateProfiles.candidateId, candidateId), isNull(placementCandidateProfiles.archivedAt))).orderBy(desc(placementCandidateProfiles.updatedAt)).limit(1))[0];
    if (!profile) return { state: "none" as const, profileCode: null, validatedAt: null, pdfAvailable: false, submissions: [], downloads: [] };
    const submissions = await db.select({ id: placementProfileSubmissions.id, status: placementProfileSubmissions.status, submittedAt: placementProfileSubmissions.submittedAt, organizationType: placementOrganizations.organizationType, country: placementOrganizations.country })
      .from(placementProfileSubmissions).innerJoin(placementOrganizations, eq(placementProfileSubmissions.organizationId, placementOrganizations.id))
      .where(eq(placementProfileSubmissions.profileId, profile.id)).orderBy(desc(placementProfileSubmissions.submittedAt)).limit(30);
    // Seule une fiche validée est montrée : un brouillon ou une fiche « à revalider » reste interne à l'équipe.
    const state = profile.summaryStatus === "approved" && profile.summaryPdfKey ? "processed" as const : "in_progress" as const;
    return {
      state,
      profileCode: profile.profileCode,
      validatedAt: state === "processed" ? profile.summaryValidatedAt : null,
      pdfAvailable: state === "processed",
      submissions: submissions.map((row) => ({ id: row.id, submittedAt: row.submittedAt, recipient: submissionRecipientLabel(row), statusLabel: CANDIDATE_SUBMISSION_STATUS_LABELS[row.status] ?? "Dossier transmis" })),
      downloads: await candidateCvthequeDownloads(db, profile.id),
    };
  }),

  downloadMyPlacementSummary: publicProcedure.input(z.object({ candidateToken: z.string().min(20), locale: summaryLocaleInput })).query(async ({ input }) => {
    const candidateId = verifyCandidateToken(input.candidateToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const profile = (await db.select().from(placementCandidateProfiles).where(and(eq(placementCandidateProfiles.candidateId, candidateId), isNull(placementCandidateProfiles.archivedAt))).orderBy(desc(placementCandidateProfiles.updatedAt)).limit(1))[0];
    if (!profile || profile.summaryStatus !== "approved" || !profile.summaryPdfKey) throw new TRPCError({ code: "NOT_FOUND", message: "Votre fiche synthèse n'est pas encore validée par l'équipe 3M." });
    return approvedSummaryFile(db, profile, input.locale);
  }),

  getMyConsent: publicProcedure.input(z.object({ candidateToken: z.string().min(20) })).query(async ({ input }) => {
    const candidateId = verifyCandidateToken(input.candidateToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const consent = (await db.select().from(candidatePlacementConsents).where(eq(candidatePlacementConsents.candidateId, candidateId)).limit(1))[0];
    return { status: consent?.status ?? "withdrawn", consentedAt: consent?.consentedAt ?? null, pdfShareConsent: Boolean(consent?.pdfShareConsent), photoShareConsent: Boolean(consent?.photoShareConsent) };
  }),

  setMyConsent: publicProcedure.input(z.object({ candidateToken: z.string().min(20), consented: z.boolean() })).mutation(async ({ input }) => {
    const candidateId = verifyCandidateToken(input.candidateToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const now = new Date();
    const existing = (await db.select().from(candidatePlacementConsents).where(eq(candidatePlacementConsents.candidateId, candidateId)).limit(1))[0];
    const values = input.consented ? { status: "granted" as const, consentedAt: now, withdrawnAt: null } : { status: "withdrawn" as const, consentedAt: null, withdrawnAt: now };
    if (existing) await db.update(candidatePlacementConsents).set(values).where(eq(candidatePlacementConsents.id, existing.id));
    else await db.insert(candidatePlacementConsents).values({ candidateId, ...values });
    return { status: values.status };
  }),

  setMySummaryConsents: publicProcedure.input(z.object({ candidateToken: z.string().min(20), pdfShareConsent: z.boolean(), photoShareConsent: z.boolean() })).mutation(async ({ input }) => {
    const candidateId = verifyCandidateToken(input.candidateToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const consent = (await db.select().from(candidatePlacementConsents).where(eq(candidatePlacementConsents.candidateId, candidateId)).limit(1))[0];
    if (!consent || consent.status !== "granted") throw new TRPCError({ code: "FORBIDDEN", message: "Activez d’abord le consentement de partage du profil." });
    await db.update(candidatePlacementConsents).set({ pdfShareConsent: input.pdfShareConsent ? 1 : 0, photoShareConsent: input.photoShareConsent ? 1 : 0 }).where(eq(candidatePlacementConsents.id, consent.id));
    if (Boolean(consent.photoShareConsent) !== input.photoShareConsent) {
      // Le PDF validé a été figé avec ou sans portrait : il doit être régénéré et revalidé avant toute nouvelle diffusion.
      await db.update(placementCandidateProfiles).set({ summaryStatus: "needs_revalidation", summaryUpdatedAt: new Date() }).where(and(eq(placementCandidateProfiles.candidateId, candidateId), eq(placementCandidateProfiles.summaryStatus, "approved")));
    }
    return { pdfShareConsent: input.pdfShareConsent, photoShareConsent: input.photoShareConsent };
  }),

  adminGetCandidateSummary: publicProcedure.input(z.object({
    sessionToken: z.string().min(20),
    candidateId: z.number().int().positive(),
    destinationHint: z.string().trim().max(120).optional(),
    procedureHint: z.string().trim().max(160).optional(),
    locale: summaryLocaleInput,
  })).query(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    // Crée un brouillon visible dès qu’un compte candidat existe — sans cela la carte synthèse disparaissait (NOT_FOUND silencieux).
    await ensureSummaryProfile(db, input.candidateId, admin.id, {
      destination: input.destinationHint,
      procedure: input.procedureHint,
    });
    const sources = await loadSummarySources(db, input.candidateId);
    const { profile, base, sourceFingerprint, portrait, photoId, portraitSource } = sources;
    // Brouillon de travail = ce que l'administrateur a déjà relu (s'il existe) ; les faits du dossier (identité externe, pièces) sont toujours recalculés.
    let draft = base;
    if (profile.summaryDraft) {
      try { draft = normalizePlacementSummaryDraft(JSON.parse(profile.summaryDraft), base); } catch { draft = base; }
      // Brouillon non encore validé : les rubriques restées vides sont reprises du bilan (le texte relu n'est jamais remplacé).
      if (profile.summaryStatus !== "approved") draft = fillMissingFromBase(draft, base);
    }
    const sourcesChanged = profile.summaryFingerprint !== sourceFingerprint;
    let status = profile.summaryStatus;
    if (sourcesChanged) {
      // Le dossier a changé : les champs factuels repartent du dossier, le texte relu est conservé, une fiche validée est à revalider.
      draft = { ...draft, destination: base.destination, procedure: base.procedure, sector: base.sector, experience: base.experience, languages: base.languages };
      if (status === "approved") status = "needs_revalidation";
      await db.update(placementCandidateProfiles).set({ summaryDraft: JSON.stringify(draft), summaryFingerprint: sourceFingerprint, summaryStatus: status, summaryUpdatedAt: new Date() }).where(eq(placementCandidateProfiles.id, profile.id));
    }
    const preview = buildPlacementSummaryPdf(draft, { portrait, reference: profile.profileCode, locale: input.locale });
    const submissionCount = (await db.select({ id: placementProfileSubmissions.id }).from(placementProfileSubmissions).where(eq(placementProfileSubmissions.profileId, profile.id))).length;
    const coherence = await coherenceFor(db, sources, draft);
    return {
      profileId: profile.id,
      coherence,
      status,
      draft,
      previewPdfDataUrl: `data:application/pdf;base64,${preview.toString("base64")}`,
      pdfShareConsent: Boolean(sources.consent?.pdfShareConsent),
      photoShareConsent: sources.photoConsent,
      portraitAvailable: photoId !== null,
      portraitIncluded: portrait !== null,
      portraitSource,
      passportPhotoAwaiting: passportPhotoAdminStatus({ avatarVerificationReason: sources.candidate.avatarVerificationReason ?? null, avatarVerificationStatus: sources.candidate.avatarVerificationStatus ?? null }) === "awaiting",
      profileCode: profile.profileCode,
      submissionCount,
      reviewedBy: admin.email,
    };
  }),

  adminReviewCandidateSummary: publicProcedure.input(z.object({ sessionToken: z.string().min(20), profileId: z.number().int().positive(), action: z.enum(["approve", "reject"]), draft: z.string().trim().min(50).max(16000), note: z.string().trim().max(1500).optional(), coherenceOverride: z.string().trim().max(600).optional() })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const profile = (await db.select().from(placementCandidateProfiles).where(and(eq(placementCandidateProfiles.id, input.profileId), isNull(placementCandidateProfiles.archivedAt))).limit(1))[0];
    if (!profile) throw new TRPCError({ code: "NOT_FOUND", message: "Profil introuvable." });
    const sources = await loadSummarySources(db, profile.candidateId);
    let draft: ReturnType<typeof normalizePlacementSummaryDraft>;
    try {
      draft = normalizePlacementSummaryDraft(JSON.parse(input.draft), sources.base);
    } catch {
      throw new TRPCError({ code: "BAD_REQUEST", message: "La fiche est incomplète ou invalide : vérifiez le résumé et les points clés." });
    }
    const serialized = JSON.stringify(draft);
    if (input.action === "approve") {
      // Incohérence bloquante (identité, passeport expiré, CV d'une autre personne…) : pas de validation sans motif de levée.
      const overrideNote = assertCoherenceOrOverride(await coherenceFor(db, sources, draft), input.coherenceOverride);
      const reviewNote = [input.note, overrideNote].filter(Boolean).join("\n").slice(0, 2000) || null;
      // Le PDF diffusé est figé à la validation : portrait inclus seulement avec l'accord photo du candidat à cet instant.
      const pdf = buildPlacementSummaryPdf(draft, { portrait: sources.portrait, reference: profile.profileCode });
      const stored = await storagePut(`placement-summaries/${profile.profileCode}.pdf`, pdf, "application/pdf");
      await db.update(placementCandidateProfiles).set({ summaryDraft: serialized, summaryFingerprint: sources.sourceFingerprint, summaryStatus: "approved", summaryPdfKey: stored.key, summaryReviewNote: reviewNote, summaryValidatedAt: new Date(), summaryValidatedByAdminId: admin.id, summaryUpdatedAt: new Date() }).where(eq(placementCandidateProfiles.id, profile.id));
      logger.info("[placementSummary] fiche validée", { profileId: profile.id, admin: admin.email, portraitIncluded: sources.portrait !== null });
      return { status: "approved" as const, pdfUrl: stored.url, portraitIncluded: sources.portrait !== null, coherenceOverridden: Boolean(overrideNote) };
    }
    await db.update(placementCandidateProfiles).set({ summaryDraft: serialized, summaryFingerprint: sources.sourceFingerprint, summaryStatus: "rejected", summaryReviewNote: input.note || null, summaryValidatedAt: null, summaryValidatedByAdminId: null, summaryUpdatedAt: new Date() }).where(eq(placementCandidateProfiles.id, profile.id));
    return { status: "rejected" as const, pdfUrl: null, portraitIncluded: false };
  }),

  /**
   * Propose le résumé de la fiche à partir du CV que le candidat a envoyé pour son évaluation (administrateur uniquement).
   * Mêmes garde-fous que le générateur de CV : accord d'analyse + accord distinct de lecture du CV, CV expurgé avant envoi
   * au modèle, rien d'inventé. Le résultat n'est qu'une proposition : l'administrateur relit avant de valider.
   */
  adminGenerateSummaryFromCv: publicProcedure.input(z.object({ sessionToken: z.string().min(20), candidateId: z.number().int().positive() })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    if (!allowSummaryFromCv(admin.email.toLowerCase(), Date.now())) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: `Limite atteinte : ${CV_DRAFT_MAX_PER_HOUR} générations par heure. Réessayez plus tard.` });
    }
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const candidate = (await db.select().from(candidates).where(eq(candidates.id, input.candidateId)).limit(1))[0];
    if (!candidate) throw new TRPCError({ code: "NOT_FOUND", message: "Candidat introuvable." });
    const evaluation = (await db.select().from(evaluations).where(or(eq(evaluations.candidateId, input.candidateId), sql`LOWER(${evaluations.email}) = LOWER(${candidate.email})`)).orderBy(desc(evaluations.createdAt)).limit(1))[0];
    if (!evaluation) {
      return { ok: false as const, reason: "no_evaluation" as const, error: "Aucune évaluation avec CV n’est rattachée à ce candidat : le résumé ne peut pas être tiré d’un CV." };
    }
    const style = styleForCountry(evaluation.destinationCountry || candidate.destination || null);
    const language = CV_STYLES[style].defaultLanguage;
    // Le CV de l'évaluation prime ; à défaut, le CV le plus récent déposé par le candidat dans son espace (sans validation préalable, sauf rejet).
    // Le consentement à la lecture reste celui de l'évaluation : sans lui, rien n'est transmis au modèle.
    let source = evaluation;
    if (!evaluation.cvFileUrl) {
      const deposited = (await db.select({ fileUrl: candidateFiles.fileUrl, fileName: candidateFiles.fileName, status: candidateFiles.status }).from(candidateFiles)
        .where(and(eq(candidateFiles.candidateId, input.candidateId), eq(candidateFiles.fileType, "cv")))
        .orderBy(desc(candidateFiles.uploadedAt)).limit(5)).find((file) => file.fileUrl && String(file.status ?? "").toLowerCase() !== "rejected");
      if (deposited) source = { ...evaluation, cvFileUrl: deposited.fileUrl, cvFileName: deposited.fileName };
    }
    const outcome = await generateCvDraft(source, { style, language });
    logger.info("[placementSummary] résumé depuis le CV", { candidateId: input.candidateId, admin: admin.email, ok: outcome.ok, ...(outcome.ok === false ? { reason: outcome.reason } : {}) });
    if (outcome.ok === false) return { ok: false as const, reason: outcome.reason, error: outcome.error };
    return { ok: true as const, fields: summaryFieldsFromCvDraft(outcome.draft), unverified: outcome.unverified, missing: outcome.draft.missing };
  }),

  /** Aperçu du PDF avec les corrections en cours : rien n'est enregistré. */
  adminPreviewCandidateSummary: publicProcedure.input(z.object({ sessionToken: z.string().min(20), candidateId: z.number().int().positive(), draft: z.string().trim().min(50).max(16000), locale: summaryLocaleInput })).mutation(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const sources = await loadSummarySources(db, input.candidateId);
    let draft: ReturnType<typeof normalizePlacementSummaryDraft>;
    try {
      draft = normalizePlacementSummaryDraft(JSON.parse(input.draft), sources.base);
    } catch {
      throw new TRPCError({ code: "BAD_REQUEST", message: "La fiche est incomplète ou invalide : vérifiez le résumé et les points clés." });
    }
    const pdf = buildPlacementSummaryPdf(draft, { portrait: sources.portrait, reference: sources.profile.profileCode, locale: input.locale });
    return { previewPdfDataUrl: `data:application/pdf;base64,${pdf.toString("base64")}`, portraitIncluded: sources.portrait !== null };
  }),

  /** PDF validé, en français (celui diffusé) ou en anglais (même contenu, libellés traduits). */
  adminDownloadCandidateSummary: publicProcedure.input(z.object({ sessionToken: z.string().min(20), candidateId: z.number().int().positive(), locale: summaryLocaleInput })).query(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const profile = (await db.select().from(placementCandidateProfiles).where(and(eq(placementCandidateProfiles.candidateId, input.candidateId), isNull(placementCandidateProfiles.archivedAt))).orderBy(desc(placementCandidateProfiles.updatedAt)).limit(1))[0];
    if (!profile || profile.summaryStatus !== "approved") throw new TRPCError({ code: "NOT_FOUND", message: "Aucune fiche validée : validez la fiche avant de l'exporter." });
    logger.info("[placementSummary] export admin", { profileId: profile.id, admin: admin.email, locale: input.locale ?? "fr" });
    return approvedSummaryFile(db, profile, input.locale);
  }),

  /** Statut « profil sélectionnable » pour l’espace client (corridor Afrique → monde). */
  getMySelectableStatus: publicProcedure.input(z.object({ candidateToken: z.string().min(20) })).query(async ({ input }) => {
    const candidateId = verifyCandidateToken(input.candidateToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const [candidate, consent, profiles] = await Promise.all([
      db.select().from(candidates).where(eq(candidates.id, candidateId)).limit(1),
      db.select().from(candidatePlacementConsents).where(eq(candidatePlacementConsents.candidateId, candidateId)).limit(1),
      db.select({
        id: placementCandidateProfiles.id,
        profileCode: placementCandidateProfiles.profileCode,
        targetDestination: placementCandidateProfiles.targetDestination,
        targetProcedure: placementCandidateProfiles.targetProcedure,
      }).from(placementCandidateProfiles).where(and(eq(placementCandidateProfiles.candidateId, candidateId), isNull(placementCandidateProfiles.archivedAt))).limit(5),
    ]);
    const row = candidate[0];
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Candidat introuvable." });
    const preferredRaw = String(row.preferredDestinations ?? "").trim();
    const checklist = {
      evaluationValidated: row.evaluationDeclarationStatus === "validated",
      consentGranted: consent[0]?.status === "granted",
      destinationSet: Boolean(row.destination && row.destination !== "autre") || preferredRaw.length > 2,
      identityComplete: Boolean(row.fullName?.trim()) && Boolean(row.email?.trim()),
    };
    const hasSharedProfile = profiles.length > 0;
    const stage = computeSelectableStage(checklist, hasSharedProfile);
    const profileIds = profiles.map((profile) => profile.id);
    const latestSubmission = profileIds.length
      ? (await db.select({
        id: placementProfileSubmissions.id,
        status: placementProfileSubmissions.status,
        adminPipelineStage: placementProfileSubmissions.adminPipelineStage,
        organizationId: placementProfileSubmissions.organizationId,
        profileId: placementProfileSubmissions.profileId,
        lastResponseAt: placementProfileSubmissions.lastResponseAt,
      }).from(placementProfileSubmissions)
        .where(inArray(placementProfileSubmissions.profileId, profileIds))
        .orderBy(desc(placementProfileSubmissions.lastResponseAt), desc(placementProfileSubmissions.id))
        .limit(1))[0]
      : null;
    const opportunityStage = latestSubmission
      ? resolvePostSelectionStage({ status: latestSubmission.status, adminPipelineStage: latestSubmission.adminPipelineStage })
      : null;
    const organization = latestSubmission
      ? (await db.select({ legalName: placementOrganizations.legalName, organizationType: placementOrganizations.organizationType }).from(placementOrganizations).where(eq(placementOrganizations.id, latestSubmission.organizationId)).limit(1))[0]
      : null;
    const profile = latestSubmission
      ? profiles.find((item) => item.id === latestSubmission.profileId) ?? profiles[0]
      : profiles[0] ?? null;
    return {
      stage,
      checklist,
      hasSharedProfile,
      consentStatus: consent[0]?.status ?? "withdrawn",
      opportunity: latestSubmission ? {
        submissionId: latestSubmission.id,
        status: latestSubmission.status,
        postSelectionStage: opportunityStage,
        postSelectionLabel: opportunityStage ? POST_SELECTION_LABELS[opportunityStage] : null,
        profileCode: profile?.profileCode ?? null,
        targetDestination: profile?.targetDestination ?? null,
        targetProcedure: profile?.targetProcedure ?? null,
        organizationName: organization?.legalName ?? null,
        organizationType: organization?.organizationType ?? null,
        updatedAt: latestSubmission.lastResponseAt ?? null,
      } : null,
    };
  }),

  /** Inscription / identification B2B — aucune connexion ni profil avant revue humaine. */
  requestPartnerAccess: publicProcedure.input(partnerAccessRequestSchema).mutation(async ({ input }) => {
    checkLoginAttempts(`partner-access:${input.contactEmail.toLowerCase()}`);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const email = input.contactEmail.toLowerCase();
    const website = input.website?.trim()
      ? (input.website.startsWith("http://") || input.website.startsWith("https://") ? input.website.trim() : `https://${input.website.trim()}`)
      : null;
    const mapAccessError = (error: unknown): never => {
      const detail = error instanceof Error ? error.message : String(error);
      if (/placement_access_requests|ER_NO_SUCH_TABLE|doesn't exist/i.test(detail)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Le registre d’inscription partenaire n’est pas encore activé. Appliquez la migration 0076 puis réessayez.",
        });
      }
      console.error("[placementPortal.requestPartnerAccess]", error);
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Impossible d’enregistrer la demande pour le moment." });
    };
    try {
      const pending = (await db.select({ id: placementAccessRequests.id }).from(placementAccessRequests)
        .where(and(eq(placementAccessRequests.contactEmail, email), inArray(placementAccessRequests.status, ["pending", "under_review"])))
        .limit(1))[0];
      if (pending) {
        recordFailedAttempt(`partner-access:${email}`);
        throw new TRPCError({ code: "CONFLICT", message: "Une demande est déjà en cours d’examen pour cet e-mail professionnel." });
      }
      const existingAccount = (await db.select({ id: placementEmployerAccounts.id }).from(placementEmployerAccounts).where(eq(placementEmployerAccounts.email, email)).limit(1))[0];
      if (existingAccount) {
        throw new TRPCError({ code: "CONFLICT", message: "Un accès existe déjà pour cet e-mail. Utilisez le formulaire de connexion." });
      }
      const result = await db.insert(placementAccessRequests).values({
        organizationType: input.organizationType,
        legalName: input.legalName,
        registrationNumber: input.registrationNumber?.trim() || null,
        country: input.country,
        city: input.city?.trim() || null,
        website,
        contactFullName: input.contactFullName,
        contactEmail: email,
        contactPhone: input.contactPhone,
        contactRole: input.contactRole,
        sectors: input.sectors?.trim() || null,
        targetMarkets: input.targetMarkets?.trim() || null,
        message: input.message,
        status: "pending",
      });
      const requestId = Number((result as any)[0]?.insertId ?? 0);
      const partnerCategory = input.partnerCategory ?? defaultCategoryForOrganizationType(input.organizationType);
      // Informations complémentaires (catégorie, mandat) : table séparée, jamais bloquante si la migration n'est pas encore appliquée.
      let uploadToken: string | undefined;
      try {
        uploadToken = randomBytes(24).toString("base64url");
        await db.insert(partnerRegistrationExtras).values({
          requestId,
          category: partnerCategory,
          mandateCompany: input.mandateCompany?.trim() || null,
          mandateConfidential: Boolean(input.mandateConfidential),
          uploadTokenHash: hashToken(uploadToken),
          uploadTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        });
      } catch (extrasError) {
        uploadToken = undefined;
        logger.error("placement_portal.registration_extras_failed", { requestId }, extrasError);
      }
      const orgKind = PARTNER_CATEGORY_LABELS[partnerCategory].fr;
      try {
        await db.insert(adminNotifications).values({
          type: "new_contact_message",
          title: "Nouvelle inscription partenaire B2B",
          message: `${orgKind} — ${input.legalName} (${input.country}) — ${input.contactFullName} <${email}>`,
          relatedId: String(requestId || email),
          targetAdminType: "accompagnement",
        });
      } catch (notifyError) {
        logger.error("placement_portal.admin_notification_failed", { requestId, email }, notifyError);
      }
      const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      try {
        await sendEmail({
          to: "hello@3mtravelagency.com",
          subject: `Nouvelle identification B2B — ${orgKind} — ${input.legalName}`,
          html: `<p><strong>${esc(orgKind)}</strong> : ${esc(input.legalName)} (${esc(input.country)})</p>
<p>Contact : ${esc(input.contactFullName)} — ${esc(input.contactRole)}<br>E-mail : ${esc(email)}<br>Tél. : ${esc(input.contactPhone)}</p>
${input.registrationNumber ? `<p>Enregistrement : ${esc(input.registrationNumber)}</p>` : ""}
${input.sectors || input.targetMarkets ? `<p>${[input.sectors, input.targetMarkets].filter(Boolean).map(esc).join(" · ")}</p>` : ""}
<p>${esc(input.message)}</p>
<p>Revue dans l’admin → Pilotage de placement international.</p>`,
        });
      } catch (mailError) {
        logger.error("placement_portal.team_mail_failed", { requestId, email }, mailError);
      }
      resetLoginAttempts(`partner-access:${email}`);
      return {
        requestId,
        uploadToken,
        message: "Demande enregistrée. 3M TRAVEL AGENCY vérifie votre organisation avant de remettre un accès.",
      };
    } catch (error) {
      if (error instanceof TRPCError) throw error;
      return mapAccessError(error);
    }
  }),

  adminList: publicProcedure.input(z.object({ sessionToken: z.string().min(20) })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const [organizations, profiles, submissions, accessRequests] = await Promise.all([
      db.select().from(placementOrganizations).limit(200),
      db.select().from(placementCandidateProfiles).where(isNull(placementCandidateProfiles.archivedAt)).limit(500),
      db.select().from(placementProfileSubmissions).limit(500),
      db.select().from(placementAccessRequests).orderBy(desc(placementAccessRequests.createdAt)).limit(200),
    ]);
    return { organizations, profiles, submissions, accessRequests };
  }),

  /** Candidats ayant un consentement actif — pour préparer un profil sans saisir d’ID brut. */
  adminListConsentedCandidates: publicProcedure.input(z.object({ sessionToken: z.string().min(20) })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const rows = await db.select({
      candidateId: candidates.id,
      fullName: candidates.fullName,
      email: candidates.email,
      destination: candidates.destination,
      dossierStatus: candidates.dossierStatus,
      consentGrantedAt: candidatePlacementConsents.consentedAt,
    }).from(candidatePlacementConsents)
      .innerJoin(candidates, eq(candidates.id, candidatePlacementConsents.candidateId))
      .where(and(eq(candidatePlacementConsents.status, "granted"), isNull(candidates.deletedAt)))
      .orderBy(desc(candidatePlacementConsents.consentedAt))
      .limit(200);
    const withRefs = await Promise.all(rows.map(async (row) => ({
      ...row,
      adminCandidateRef: await resolveAdminCandidateRef(db, row.candidateId),
      folderHint: row.dossierStatus || null,
    })));
    return { candidates: withRefs };
  }),

  adminReviewAccessRequest: publicProcedure.input(z.object({
    sessionToken: z.string().min(20),
    requestId: z.number().int().positive(),
    decision: z.enum(["approved", "rejected", "under_review"]),
    reviewNote: z.string().trim().max(2000).optional(),
    markVerified: z.boolean().optional(),
    createAccess: z.boolean().optional(),
  })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const request = (await db.select().from(placementAccessRequests).where(eq(placementAccessRequests.id, input.requestId)).limit(1))[0];
    if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "Demande introuvable." });
    if (request.status === "approved" || request.status === "rejected") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Cette demande a déjà été clôturée." });
    }
    const now = new Date();
    if (input.decision === "under_review") {
      await db.update(placementAccessRequests).set({
        status: "under_review",
        reviewNote: input.reviewNote ?? request.reviewNote,
        reviewedAt: now,
        reviewedByAdminId: admin.id,
      }).where(eq(placementAccessRequests.id, request.id));
      return { status: "under_review" as const, organizationId: request.organizationId, contactEmail: request.contactEmail, temporaryPassword: null as string | null, decisionEmailSent: false };
    }
    if (input.decision === "rejected") {
      await db.update(placementAccessRequests).set({
        status: "rejected",
        reviewNote: input.reviewNote ?? null,
        reviewedAt: now,
        reviewedByAdminId: admin.id,
      }).where(eq(placementAccessRequests.id, request.id));
      const decisionEmailSent = await sendAccessDecisionEmail({ decision: "rejected", legalName: request.legalName, contactFullName: request.contactFullName, contactEmail: request.contactEmail, organizationType: request.organizationType, requestId: request.id });
      return { status: "rejected" as const, organizationId: null as number | null, contactEmail: request.contactEmail, temporaryPassword: null as string | null, decisionEmailSent };
    }
    const verified = Boolean(input.markVerified);
    let organizationId = request.organizationId;
    if (!organizationId) {
      const orgResult = await db.insert(placementOrganizations).values({
        organizationType: request.organizationType,
        legalName: request.legalName,
        country: request.country,
        contactEmail: request.contactEmail,
        verificationStatus: verified ? "verified" : "pending",
        verifiedAt: verified ? now : null,
        verifiedByAdminId: verified ? admin.id : null,
      });
      organizationId = Number((orgResult as any)[0]?.insertId ?? 0);
    } else if (verified) {
      await db.update(placementOrganizations).set({
        verificationStatus: "verified",
        verifiedAt: now,
        verifiedByAdminId: admin.id,
      }).where(eq(placementOrganizations.id, organizationId));
    }
    // Fiche de suivi partenaire : créée à l'approbation, jamais « actif » automatiquement (module partenaires, migration 0081).
    try {
      await ensurePartnerProfileFromRequest(db, request, organizationId, verified, admin);
    } catch (profileError) {
      logger.error("placement_portal.partner_profile_failed", { requestId: request.id }, profileError);
    }
    let temporaryPassword: string | null = null;
    if (input.createAccess) {
      if (!verified && !organizationId) throw new TRPCError({ code: "BAD_REQUEST", message: "Vérifiez l’organisation avant de créer l’accès." });
      const organization = (await db.select().from(placementOrganizations).where(eq(placementOrganizations.id, organizationId!)).limit(1))[0];
      if (!organization || organization.verificationStatus !== "verified") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Cochez « organisation vérifiée » pour générer les identifiants." });
      }
      const existingEmail = (await db.select({ id: placementEmployerAccounts.id }).from(placementEmployerAccounts).where(eq(placementEmployerAccounts.email, request.contactEmail)).limit(1))[0];
      if (existingEmail) throw new TRPCError({ code: "CONFLICT", message: "Un accès existe déjà pour cet e-mail." });
      temporaryPassword = randomBytes(12).toString("base64url");
      const passwordHash = await bcrypt.hash(temporaryPassword, 12);
      const existingAccounts = await db.select({ id: placementEmployerAccounts.id }).from(placementEmployerAccounts).where(eq(placementEmployerAccounts.organizationId, organization.id)).limit(2);
      await db.insert(placementEmployerAccounts).values({
        organizationId: organization.id,
        fullName: request.contactFullName,
        email: request.contactEmail,
        passwordHash,
        status: "active",
        collaborationRole: existingAccounts.length === 0 ? "manager" : "reader",
        createdByAdminId: admin.id,
      });
    }
    await db.update(placementAccessRequests).set({
      status: "approved",
      organizationId,
      reviewNote: input.reviewNote ?? null,
      reviewedAt: now,
      reviewedByAdminId: admin.id,
    }).where(eq(placementAccessRequests.id, request.id));
    // L'organisation est prévenue de la validation ; l'accès lui-même (mot de passe, lien d'invitation) reste remis à part.
    const decisionEmailSent = await sendAccessDecisionEmail({ decision: "approved", legalName: request.legalName, contactFullName: request.contactFullName, contactEmail: request.contactEmail, organizationType: request.organizationType, requestId: request.id });
    return { status: "approved" as const, organizationId, contactEmail: request.contactEmail, temporaryPassword, decisionEmailSent };
  }),

  adminCreateOrganization: publicProcedure.input(z.object({ sessionToken: z.string().min(20), organizationType: z.enum(["placement_partner", "employer"]), legalName: z.string().trim().min(2).max(255), country: z.string().trim().min(2).max(120), contactEmail: z.string().email().max(320), verified: z.boolean() })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const now = new Date();
    const result = await db.insert(placementOrganizations).values({ organizationType: input.organizationType, legalName: input.legalName, country: input.country, contactEmail: input.contactEmail.toLowerCase(), verificationStatus: input.verified ? "verified" : "pending", verifiedAt: input.verified ? now : null, verifiedByAdminId: input.verified ? admin.id : null });
    return { organizationId: Number((result as any)[0]?.insertId ?? 0) };
  }),

  adminCreateEmployerAccess: publicProcedure.input(z.object({ sessionToken: z.string().min(20), organizationId: z.number().int().positive(), fullName: z.string().trim().min(2).max(255), email: z.string().email().max(320) })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const organization = (await db.select().from(placementOrganizations).where(and(eq(placementOrganizations.id, input.organizationId), eq(placementOrganizations.verificationStatus, "verified"))).limit(1))[0];
    if (!organization || !["employer", "placement_partner"].includes(organization.organizationType)) throw new TRPCError({ code: "BAD_REQUEST", message: "Vérifiez l’organisation partenaire avant de créer son accès." });
    const temporaryPassword = randomBytes(12).toString("base64url");
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    const existingAccounts = await db.select({ id: placementEmployerAccounts.id }).from(placementEmployerAccounts).where(eq(placementEmployerAccounts.organizationId, organization.id)).limit(2);
    await db.insert(placementEmployerAccounts).values({ organizationId: organization.id, fullName: input.fullName, email: input.email.toLowerCase(), passwordHash, status: "active", collaborationRole: existingAccounts.length === 0 ? "manager" : "reader", createdByAdminId: admin.id });
    return { temporaryPassword, message: "Accès créé. Remettez les identifiants par un canal approuvé après vérification humaine." };
  }),

  adminCreateProfile: publicProcedure.input(z.object({ sessionToken: z.string().min(20), candidateId: z.number().int().positive(), summary: z.string().trim().min(30).max(4000), targetDestination: z.string().trim().min(2).max(120), targetProcedure: z.string().trim().min(2).max(160), sector: z.string().trim().max(160).optional(), yearsExperience: z.string().trim().max(32).optional(), languagesSummary: z.string().trim().max(255).optional() })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const [candidate, consent] = await Promise.all([
      db.select().from(candidates).where(eq(candidates.id, input.candidateId)).limit(1),
      db.select().from(candidatePlacementConsents).where(eq(candidatePlacementConsents.candidateId, input.candidateId)).limit(1),
    ]);
    if (!candidate[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Candidat introuvable." });
    if (consent[0]?.status !== "granted") throw new TRPCError({ code: "FORBIDDEN", message: "Le candidat doit d’abord consentir au partage d’un profil anonymisé." });
    const result = await db.insert(placementCandidateProfiles).values({ candidateId: input.candidateId, profileCode: makeProfileCode(), summary: input.summary, targetDestination: input.targetDestination, targetProcedure: input.targetProcedure, sector: input.sector ?? null, yearsExperience: input.yearsExperience ?? null, languagesSummary: input.languagesSummary ?? null, createdByAdminId: admin.id });
    return { profileId: Number((result as any)[0]?.insertId ?? 0) };
  }),

  /** Garantit un brouillon de fiche synthèse pour le compte candidat (candidates.id). */
  adminEnsureCandidateSummary: publicProcedure.input(z.object({
    sessionToken: z.string().min(20),
    candidateId: z.number().int().positive(),
    destinationHint: z.string().trim().max(120).optional(),
    procedureHint: z.string().trim().max(160).optional(),
  })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const profile = await ensureSummaryProfile(db, input.candidateId, admin.id, {
      destination: input.destinationHint,
      procedure: input.procedureHint,
    });
    return { profileId: profile.id, profileCode: profile.profileCode, created: true as const };
  }),

  adminSubmitProfile: publicProcedure.input(z.object({ sessionToken: z.string().min(20), profileId: z.number().int().positive(), organizationId: z.number().int().positive(), adminNote: z.string().trim().max(1000).optional(), coherenceOverride: z.string().trim().max(600).optional() })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const [profile, organization] = await Promise.all([
      db.select().from(placementCandidateProfiles).where(and(eq(placementCandidateProfiles.id, input.profileId), isNull(placementCandidateProfiles.archivedAt))).limit(1),
      db.select().from(placementOrganizations).where(and(eq(placementOrganizations.id, input.organizationId), eq(placementOrganizations.verificationStatus, "verified"))).limit(1),
    ]);
    if (!profile[0] || !organization[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Profil ou organisation vérifiée introuvable." });
    const consent = (await db.select().from(candidatePlacementConsents).where(eq(candidatePlacementConsents.candidateId, profile[0].candidateId)).limit(1))[0];
    if (consent?.status !== "granted") throw new TRPCError({ code: "FORBIDDEN", message: "Le consentement du candidat n’est plus actif." });
    // Contrôle des justificatifs refait au moment de l'envoi : une pièce a pu expirer ou être refusée depuis la validation de la fiche.
    let overrideNote: string | null = null;
    try {
      const sources = await loadSummarySources(db, profile[0].candidateId);
      let draft: PlacementSummaryDraft = sources.base;
      try { if (profile[0].summaryDraft) draft = { ...sources.base, ...(JSON.parse(profile[0].summaryDraft) as PlacementSummaryDraft) }; } catch { /* brouillon illisible : base du dossier */ }
      overrideNote = assertCoherenceOrOverride(await coherenceFor(db, sources, draft), input.coherenceOverride);
    } catch (error) {
      if (error instanceof TRPCError && error.code === "PRECONDITION_FAILED") throw error;
      logger.warn("[placementSummary] contrôle des justificatifs non exécuté avant transmission", { profileId: profile[0].id, error: error instanceof Error ? error.message : String(error) });
    }
    const result = await db.insert(placementProfileSubmissions).values({ profileId: profile[0].id, organizationId: organization[0].id, submittedByAdminId: admin.id, adminNote: [input.adminNote, overrideNote].filter(Boolean).join("\n").slice(0, 1000) || null });
    const submissionId = Number((result as any)[0]?.insertId ?? 0);
    await db.insert(placementSubmissionEvents).values({ submissionId, actorType: "admin", actorId: admin.id, action: "profile_submitted", note: overrideNote ? `Profil anonymisé transmis à une organisation vérifiée. ${overrideNote}`.slice(0, 1000) : "Profil anonymisé transmis à une organisation vérifiée." });
    // Le candidat est prévenu à chaque présentation (espace + e-mail). Un échec d'envoi ne bloque jamais la soumission.
    const candidateNotified = await notifyCandidateOfSubmission(db, { candidateId: profile[0].candidateId, profileCode: profile[0].profileCode, organization: organization[0] });
    return { submissionId, candidateNotified };
  }),

  employerLogin: publicProcedure.input(z.object({ email: z.string().email().max(320), password: z.string().min(1).max(128), twoFactorCode: z.string().trim().min(6).max(32).optional() })).mutation(async ({ input }) => {
    const loginIdentifier = scopedLoginIdentifier("employer", input.email);
    checkLoginAttempts(loginIdentifier);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const account = (await db.select().from(placementEmployerAccounts).where(eq(placementEmployerAccounts.email, input.email.toLowerCase())).limit(1))[0];
    if (!account || account.status !== "active") {
      recordFailedAttempt(loginIdentifier);
      throw new TRPCError({ code: "UNAUTHORIZED", message: "Identifiants employeur invalides." });
    }
    if (!(await bcrypt.compare(input.password, account.passwordHash))) {
      recordFailedAttempt(loginIdentifier);
      throw new TRPCError({ code: "UNAUTHORIZED", message: "Identifiants employeur invalides." });
    }
    const organization = (await db.select().from(placementOrganizations).where(and(eq(placementOrganizations.id, account.organizationId), eq(placementOrganizations.verificationStatus, "verified"))).limit(1))[0];
    if (!organization) throw new TRPCError({ code: "FORBIDDEN", message: "Accès organisation non vérifié." });
    const twoFactor = await verifyTwoFactor("employer", account.id, input.twoFactorCode ?? "");
    if (twoFactor.required && !twoFactor.valid) {
      if (input.twoFactorCode) recordFailedAttempt(loginIdentifier);
      throw new TRPCError({ code: "UNAUTHORIZED", message: input.twoFactorCode ? "Code 2FA invalide ou déjà utilisé." : "TOTP_REQUIRED" });
    }
    resetLoginAttempts(loginIdentifier);
    const rawToken = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + employerSessionHours * 60 * 60 * 1000);
    await db.update(placementEmployerAccounts).set({ sessionTokenHash: hashToken(rawToken), sessionExpiresAt: expiresAt, lastLoginAt: new Date() }).where(eq(placementEmployerAccounts.id, account.id));
    return {
      sessionToken: rawToken,
      expiresAt,
      organization: {
        name: organization.legalName,
        country: organization.country,
        organizationType: organization.organizationType as "placement_partner" | "employer",
      },
      collaborationRole: account.collaborationRole,
    };
  }),

  employerSessionInfo: publicProcedure.input(z.object({ sessionToken: z.string().min(32) })).query(async ({ input }) => {
    const { account, organization } = await getEmployerSession(input.sessionToken);
    return {
      collaborationRole: account.collaborationRole,
      organization: {
        name: organization.legalName,
        country: organization.country,
        organizationType: organization.organizationType as "placement_partner" | "employer",
      },
    };
  }),

  employerTwoFactorStatus: publicProcedure.input(z.object({ sessionToken: z.string().min(32) })).query(async ({ input }) => {
    const { account } = await getEmployerSession(input.sessionToken);
    return getTwoFactorStatus("employer", account.id);
  }),

  employerBeginTwoFactorEnrollment: publicProcedure.input(z.object({ sessionToken: z.string().min(32) })).mutation(async ({ input }) => {
    const { account } = await getEmployerSession(input.sessionToken);
    return beginTwoFactorEnrollment("employer", account.id, account.email);
  }),

  employerConfirmTwoFactorEnrollment: publicProcedure.input(z.object({ sessionToken: z.string().min(32), code: z.string().trim().min(6).max(32) })).mutation(async ({ input }) => {
    const { account } = await getEmployerSession(input.sessionToken);
    return confirmTwoFactorEnrollment("employer", account.id, input.code);
  }),

  employerProfiles: publicProcedure.input(z.object({ sessionToken: z.string().min(32) })).query(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    const [submissions, favorites, receivedShares] = await Promise.all([
      db.select({ submission: placementProfileSubmissions, profile: placementCandidateProfiles }).from(placementProfileSubmissions).innerJoin(placementCandidateProfiles, eq(placementProfileSubmissions.profileId, placementCandidateProfiles.id)).where(and(eq(placementProfileSubmissions.organizationId, organization.id), isNull(placementCandidateProfiles.archivedAt))).limit(500),
      db.select().from(placementEmployerFavorites).where(eq(placementEmployerFavorites.employerAccountId, account.id)).limit(500),
      db.select().from(placementEmployerFavoriteShares).where(and(eq(placementEmployerFavoriteShares.organizationId, organization.id), eq(placementEmployerFavoriteShares.recipientEmployerAccountId, account.id), isNull(placementEmployerFavoriteShares.revokedAt))).limit(200),
    ]);
    const favoritesBySubmission = new Map(favorites.map((favorite) => [favorite.submissionId, favorite]));
    const sourceFavoriteIds = receivedShares.map((share) => share.sourceFavoriteId);
    const sourceFavorites = sourceFavoriteIds.length ? await db.select().from(placementEmployerFavorites).where(inArray(placementEmployerFavorites.id, sourceFavoriteIds)) : [];
    const submissionBySourceFavorite = new Map(sourceFavorites.map((favorite) => [favorite.id, favorite.submissionId]));
    const sharedByIds = Array.from(new Set(receivedShares.map((share) => share.sharedByEmployerAccountId)));
    const sharers = sharedByIds.length ? await db.select({ id: placementEmployerAccounts.id, fullName: placementEmployerAccounts.fullName }).from(placementEmployerAccounts).where(inArray(placementEmployerAccounts.id, sharedByIds)) : [];
    const sharerName = new Map(sharers.map((sharer) => [sharer.id, sharer.fullName]));
    const shareBySubmission = new Map(receivedShares.map((share) => [submissionBySourceFavorite.get(share.sourceFavoriteId), share]));
    const ownFavoriteIds = favorites.map((favorite) => favorite.id);
    const outgoingRows = ownFavoriteIds.length ? await db.select({ share: placementEmployerFavoriteShares, recipient: placementEmployerAccounts }).from(placementEmployerFavoriteShares).innerJoin(placementEmployerAccounts, eq(placementEmployerFavoriteShares.recipientEmployerAccountId, placementEmployerAccounts.id)).where(and(eq(placementEmployerFavoriteShares.organizationId, organization.id), inArray(placementEmployerFavoriteShares.sourceFavoriteId, ownFavoriteIds), isNull(placementEmployerFavoriteShares.revokedAt))) : [];
    const outgoingBySubmission = new Map<number, Array<{ shareId: number; recipientName: string; recipientAccountId: number; sharedAt: Date }>>();
    for (const { share, recipient } of outgoingRows) {
      const submissionId = submissionBySourceFavorite.get(share.sourceFavoriteId);
      if (!submissionId) continue;
      const collection = outgoingBySubmission.get(submissionId) ?? [];
      collection.push({ shareId: share.id, recipientName: recipient.fullName, recipientAccountId: recipient.id, sharedAt: share.createdAt });
      outgoingBySubmission.set(submissionId, collection);
    }
    const candidateIds = Array.from(new Set(submissions.map(({ profile }) => profile.candidateId)));
    const consentRows = candidateIds.length ? await db.select().from(candidatePlacementConsents).where(inArray(candidatePlacementConsents.candidateId, candidateIds)) : [];
    const consentByCandidate = new Map(consentRows.map((consent) => [consent.candidateId, consent]));
    return submissions.map(({ submission, profile }) => {
      const favorite = favoritesBySubmission.get(submission.id);
      const shared = shareBySubmission.get(submission.id);
      const consent = consentByCandidate.get(profile.candidateId);
      const summaryAvailable = profile.summaryStatus === "approved" && consent?.status === "granted" && Boolean(consent.pdfShareConsent) && Boolean(submission.id);
      return { submissionId: submission.id, status: submission.status, submittedAt: submission.submittedAt, lastResponseAt: submission.lastResponseAt, isFavorite: Boolean(favorite), privateNote: favorite?.privateNote ?? null, sharedWithMe: shared ? { shareId: shared.id, sharedByName: sharerName.get(shared.sharedByEmployerAccountId) ?? "Collaborateur", sharedAt: shared.createdAt } : null, outgoingShares: outgoingBySubmission.get(submission.id) ?? [], profile: { code: profile.profileCode, summary: profile.summary, targetDestination: profile.targetDestination, targetProcedure: profile.targetProcedure, sector: profile.sector, yearsExperience: profile.yearsExperience, languagesSummary: profile.languagesSummary, summaryStatus: profile.summaryStatus, summaryAvailable, summaryUnavailableReason: summaryAvailable ? null : "Aucune fiche validée" } };
    });
  }),

  employerDownloadProfileSummary: publicProcedure.input(z.object({ sessionToken: z.string().min(32), submissionId: z.number().int().positive(), locale: summaryLocaleInput })).query(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    const row = (await db.select({ submission: placementProfileSubmissions, profile: placementCandidateProfiles, consent: candidatePlacementConsents }).from(placementProfileSubmissions).innerJoin(placementCandidateProfiles, eq(placementProfileSubmissions.profileId, placementCandidateProfiles.id)).innerJoin(candidatePlacementConsents, eq(candidatePlacementConsents.candidateId, placementCandidateProfiles.candidateId)).where(and(eq(placementProfileSubmissions.id, input.submissionId), eq(placementProfileSubmissions.organizationId, organization.id), isNull(placementCandidateProfiles.archivedAt))).limit(1))[0];
    if (!row || row.submission.status === "withdrawn" || row.profile.summaryStatus !== "approved" || row.consent.status !== "granted" || !row.consent.pdfShareConsent || !row.profile.summaryPdfKey) throw new TRPCError({ code: "FORBIDDEN", message: "Aucune fiche validée" });
    const file = await approvedSummaryFile(db, row.profile, input.locale);
    // Chaque téléchargement est tracé (qui, quand, langue), comme depuis la CVthèque.
    await recordSummaryDownload(db, { profileId: row.profile.id, candidateId: row.profile.candidateId, organizationId: organization.id, accountId: account.id, accountName: account.fullName, source: "submission", submissionId: row.submission.id, locale: input.locale });
    logger.info("[placementSummary] fiche téléchargée par un partenaire", { submissionId: input.submissionId, organizationId: organization.id, profileCode: row.profile.profileCode, locale: input.locale ?? "fr" });
    return file;
  }),

  /** Historique traçable : présentation (envoi) + retours de décision pour l’organisation. */
  employerSubmissionHistory: publicProcedure.input(z.object({ sessionToken: z.string().min(32) })).query(async ({ input }) => {
    const { db, organization } = await getEmployerSession(input.sessionToken);
    const rows = await db
      .select({
        eventId: placementSubmissionEvents.id,
        action: placementSubmissionEvents.action,
        note: placementSubmissionEvents.note,
        actorType: placementSubmissionEvents.actorType,
        createdAt: placementSubmissionEvents.createdAt,
        submissionId: placementProfileSubmissions.id,
        status: placementProfileSubmissions.status,
        profileCode: placementCandidateProfiles.profileCode,
        targetDestination: placementCandidateProfiles.targetDestination,
        targetProcedure: placementCandidateProfiles.targetProcedure,
      })
      .from(placementSubmissionEvents)
      .innerJoin(placementProfileSubmissions, eq(placementSubmissionEvents.submissionId, placementProfileSubmissions.id))
      .innerJoin(placementCandidateProfiles, eq(placementProfileSubmissions.profileId, placementCandidateProfiles.id))
      .where(eq(placementProfileSubmissions.organizationId, organization.id))
      .orderBy(desc(placementSubmissionEvents.createdAt))
      .limit(200);
    const relevant = new Set([
      "profile_submitted",
      "under_review",
      "shortlisted",
      "selected",
      "not_selected",
      "documents_requested",
    ]);
    return rows
      .filter((row) => relevant.has(row.action))
      .map((row) => ({
        eventId: row.eventId,
        action: row.action,
        note: row.note,
        actorType: row.actorType,
        createdAt: row.createdAt,
        submissionId: row.submissionId,
        status: row.status,
        profileCode: row.profileCode,
        targetDestination: row.targetDestination,
        targetProcedure: row.targetProcedure,
        kind: row.action === "profile_submitted" ? "presented" as const : "feedback" as const,
      }));
  }),

  employerCollaborators: publicProcedure.input(z.object({ sessionToken: z.string().min(32) })).query(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    const collaborators = await db.select({ id: placementEmployerAccounts.id, fullName: placementEmployerAccounts.fullName, collaborationRole: placementEmployerAccounts.collaborationRole, status: placementEmployerAccounts.status }).from(placementEmployerAccounts).where(and(eq(placementEmployerAccounts.organizationId, organization.id), inArray(placementEmployerAccounts.status, ["active", "suspended"])));
    return { currentRole: account.collaborationRole, collaborators: collaborators.filter((collaborator) => collaborator.id !== account.id) };
  }),

  employerCollaborationActivity: publicProcedure.input(z.object({
    sessionToken: z.string().min(32),
    action: collaborationAuditActionSchema.optional(),
    actorEmployerAccountId: z.number().int().positive().optional(),
    targetEmployerAccountId: z.number().int().positive().optional(),
    range: z.enum(["7d", "30d", "all"]).default("30d"),
    limit: z.number().int().min(1).max(100).default(50),
  })).query(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    requireEmployerManager(account);
    const filters = [eq(placementEmployerCollaborationEvents.organizationId, organization.id)];
    if (input.action) filters.push(eq(placementEmployerCollaborationEvents.action, input.action));
    if (input.actorEmployerAccountId) filters.push(eq(placementEmployerCollaborationEvents.actorEmployerAccountId, input.actorEmployerAccountId));
    if (input.targetEmployerAccountId) filters.push(eq(placementEmployerCollaborationEvents.targetEmployerAccountId, input.targetEmployerAccountId));
    if (input.range !== "all") {
      const days = input.range === "7d" ? 7 : 30;
      filters.push(gte(placementEmployerCollaborationEvents.createdAt, new Date(Date.now() - days * 24 * 60 * 60 * 1000)));
    }
    const events = await db.select({
      id: placementEmployerCollaborationEvents.id,
      action: placementEmployerCollaborationEvents.action,
      actorName: placementEmployerCollaborationEvents.actorName,
      targetName: placementEmployerCollaborationEvents.targetName,
      createdAt: placementEmployerCollaborationEvents.createdAt,
    }).from(placementEmployerCollaborationEvents).where(and(...filters)).orderBy(desc(placementEmployerCollaborationEvents.createdAt)).limit(input.limit);
    return { events, count: events.length };
  }),

  employerToggleFavorite: publicProcedure.input(z.object({ sessionToken: z.string().min(32), submissionId: z.number().int().positive() })).mutation(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    const submission = (await db.select().from(placementProfileSubmissions).where(and(eq(placementProfileSubmissions.id, input.submissionId), eq(placementProfileSubmissions.organizationId, organization.id))).limit(1))[0];
    if (!submission) throw new TRPCError({ code: "NOT_FOUND", message: "Profil non accessible." });
    const favorite = (await db.select().from(placementEmployerFavorites).where(and(eq(placementEmployerFavorites.employerAccountId, account.id), eq(placementEmployerFavorites.submissionId, submission.id))).limit(1))[0];
    if (favorite) {
      await db.delete(placementEmployerFavorites).where(eq(placementEmployerFavorites.id, favorite.id));
      return { favorite: false };
    }
    await db.insert(placementEmployerFavorites).values({ employerAccountId: account.id, submissionId: submission.id });
    return { favorite: true };
  }),

  employerUpdateFavoriteNote: publicProcedure.input(z.object({ sessionToken: z.string().min(32), submissionId: z.number().int().positive(), note: z.string().trim().max(2000) })).mutation(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    const favorite = (await db.select({ favorite: placementEmployerFavorites }).from(placementEmployerFavorites)
      .innerJoin(placementProfileSubmissions, eq(placementEmployerFavorites.submissionId, placementProfileSubmissions.id))
      .where(and(eq(placementEmployerFavorites.employerAccountId, account.id), eq(placementEmployerFavorites.submissionId, input.submissionId), eq(placementProfileSubmissions.organizationId, organization.id))).limit(1))[0]?.favorite;
    if (!favorite) throw new TRPCError({ code: "NOT_FOUND", message: "Ajoutez d’abord ce profil à vos favoris." });
    await db.update(placementEmployerFavorites).set({ privateNote: input.note || null }).where(eq(placementEmployerFavorites.id, favorite.id));
    return { note: input.note || null };
  }),

  employerShareFavorite: publicProcedure.input(z.object({ sessionToken: z.string().min(32), submissionId: z.number().int().positive(), recipientEmployerAccountId: z.number().int().positive() })).mutation(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    requireEmployerManager(account);
    if (input.recipientEmployerAccountId === account.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Choisissez un autre collaborateur." });
    const favorite = (await db.select({ favorite: placementEmployerFavorites }).from(placementEmployerFavorites).innerJoin(placementProfileSubmissions, eq(placementEmployerFavorites.submissionId, placementProfileSubmissions.id)).where(and(eq(placementEmployerFavorites.employerAccountId, account.id), eq(placementEmployerFavorites.submissionId, input.submissionId), eq(placementProfileSubmissions.organizationId, organization.id))).limit(1))[0]?.favorite;
    if (!favorite) throw new TRPCError({ code: "NOT_FOUND", message: "Ajoutez d’abord ce profil à vos favoris." });
    const recipient = (await db.select().from(placementEmployerAccounts).where(and(eq(placementEmployerAccounts.id, input.recipientEmployerAccountId), eq(placementEmployerAccounts.organizationId, organization.id), eq(placementEmployerAccounts.status, "active"))).limit(1))[0];
    if (!recipient) throw new TRPCError({ code: "FORBIDDEN", message: "Collaborateur non disponible dans cette organisation." });
    const existing = (await db.select().from(placementEmployerFavoriteShares).where(and(eq(placementEmployerFavoriteShares.sourceFavoriteId, favorite.id), eq(placementEmployerFavoriteShares.recipientEmployerAccountId, recipient.id))).limit(1))[0];
    let shareId = existing?.id;
    if (existing) await db.update(placementEmployerFavoriteShares).set({ revokedAt: null }).where(eq(placementEmployerFavoriteShares.id, existing.id));
    else {
      const result = await db.insert(placementEmployerFavoriteShares).values({ sourceFavoriteId: favorite.id, organizationId: organization.id, recipientEmployerAccountId: recipient.id, sharedByEmployerAccountId: account.id });
      shareId = Number((result as any)[0]?.insertId ?? 0);
    }
    await db.insert(placementEmployerNotifications).values({ organizationId: organization.id, recipientEmployerAccountId: recipient.id, actorEmployerAccountId: account.id, type: "favorite_shared", shareId: shareId || null, message: "Un profil favori déjà autorisé a été partagé avec vous par un collaborateur." });
    await db.insert(placementSubmissionEvents).values({ submissionId: input.submissionId, actorType: "employer", actorId: account.id, action: "favorite_shared_internally", note: "Favori partagé avec un collaborateur de la même organisation." });
    await writeCollaborationEvent(db, { organizationId: organization.id, actorId: account.id, actorName: account.fullName, targetId: recipient.id, targetName: recipient.fullName, action: "favorite_shared", shareId: shareId || null });
    return { message: "Favori partagé au sein de votre organisation." };
  }),

  employerRevokeFavoriteShare: publicProcedure.input(z.object({ sessionToken: z.string().min(32), shareId: z.number().int().positive() })).mutation(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    const share = (await db.select().from(placementEmployerFavoriteShares).where(and(eq(placementEmployerFavoriteShares.id, input.shareId), eq(placementEmployerFavoriteShares.organizationId, organization.id), isNull(placementEmployerFavoriteShares.revokedAt))).limit(1))[0];
    if (!share) throw new TRPCError({ code: "NOT_FOUND", message: "Partage actif introuvable." });
    if (share.sharedByEmployerAccountId !== account.id) requireEmployerManager(account);
    await db.update(placementEmployerFavoriteShares).set({ revokedAt: new Date() }).where(eq(placementEmployerFavoriteShares.id, share.id));
    await db.insert(placementEmployerNotifications).values({ organizationId: organization.id, recipientEmployerAccountId: share.recipientEmployerAccountId, actorEmployerAccountId: account.id, type: "share_revoked", shareId: share.id, message: "Un partage de profil favori a été révoqué dans votre organisation." });
    const recipient = (await db.select({ fullName: placementEmployerAccounts.fullName }).from(placementEmployerAccounts).where(eq(placementEmployerAccounts.id, share.recipientEmployerAccountId)).limit(1))[0];
    await writeCollaborationEvent(db, { organizationId: organization.id, actorId: account.id, actorName: account.fullName, targetId: share.recipientEmployerAccountId, targetName: recipient?.fullName ?? null, action: "favorite_share_revoked", shareId: share.id });
    return { message: "Partage révoqué." };
  }),

  employerNotifications: publicProcedure.input(z.object({ sessionToken: z.string().min(32) })).query(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    return db.select().from(placementEmployerNotifications).where(and(eq(placementEmployerNotifications.organizationId, organization.id), eq(placementEmployerNotifications.recipientEmployerAccountId, account.id))).orderBy(placementEmployerNotifications.createdAt).limit(100);
  }),

  employerMarkNotificationRead: publicProcedure.input(z.object({ sessionToken: z.string().min(32), notificationId: z.number().int().positive() })).mutation(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    await db.update(placementEmployerNotifications).set({ readAt: new Date() }).where(and(eq(placementEmployerNotifications.id, input.notificationId), eq(placementEmployerNotifications.organizationId, organization.id), eq(placementEmployerNotifications.recipientEmployerAccountId, account.id)));
    return { ok: true };
  }),

  employerMarkAllNotificationsRead: publicProcedure.input(z.object({ sessionToken: z.string().min(32) })).mutation(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    await db.update(placementEmployerNotifications).set({ readAt: new Date() }).where(and(eq(placementEmployerNotifications.organizationId, organization.id), eq(placementEmployerNotifications.recipientEmployerAccountId, account.id), isNull(placementEmployerNotifications.readAt)));
    return { ok: true };
  }),

  employerSetCollaboratorRole: publicProcedure.input(z.object({ sessionToken: z.string().min(32), collaboratorId: z.number().int().positive(), role: z.enum(["reader", "manager"]) })).mutation(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    requireEmployerManager(account);
    if (input.collaboratorId === account.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Modifiez votre propre rôle via un autre gestionnaire." });
    const collaborator = (await db.select().from(placementEmployerAccounts).where(and(eq(placementEmployerAccounts.id, input.collaboratorId), eq(placementEmployerAccounts.organizationId, organization.id), eq(placementEmployerAccounts.status, "active"))).limit(1))[0];
    if (!collaborator) throw new TRPCError({ code: "FORBIDDEN", message: "Collaborateur non disponible dans cette organisation." });
    await db.update(placementEmployerAccounts).set({ collaborationRole: input.role }).where(eq(placementEmployerAccounts.id, collaborator.id));
    await db.insert(placementEmployerNotifications).values({ organizationId: organization.id, recipientEmployerAccountId: collaborator.id, actorEmployerAccountId: account.id, type: "role_changed", message: input.role === "manager" ? "Votre rôle de collaboration est désormais gestionnaire." : "Votre rôle de collaboration est désormais lecteur." });
    await writeCollaborationEvent(db, { organizationId: organization.id, actorId: account.id, actorName: account.fullName, targetId: collaborator.id, targetName: collaborator.fullName, action: input.role === "manager" ? "collaborator_promoted" : "collaborator_role_reader" });
    return { role: input.role };
  }),

  employerSetCollaboratorAccess: publicProcedure.input(z.object({ sessionToken: z.string().min(32), collaboratorId: z.number().int().positive(), active: z.boolean() })).mutation(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    requireEmployerManager(account);
    if (input.collaboratorId === account.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Vous ne pouvez pas modifier votre propre accès." });
    const collaborator = (await db.select().from(placementEmployerAccounts).where(and(eq(placementEmployerAccounts.id, input.collaboratorId), eq(placementEmployerAccounts.organizationId, organization.id))).limit(1))[0];
    if (!collaborator || collaborator.status === "invited") throw new TRPCError({ code: "FORBIDDEN", message: "Collaborateur non disponible dans cette organisation." });
    if (!input.active && collaborator.status === "active" && collaborator.collaborationRole === "manager") {
      const managers = await db.select({ id: placementEmployerAccounts.id }).from(placementEmployerAccounts).where(and(eq(placementEmployerAccounts.organizationId, organization.id), eq(placementEmployerAccounts.status, "active"), eq(placementEmployerAccounts.collaborationRole, "manager")));
      if (managers.length <= 1) throw new TRPCError({ code: "BAD_REQUEST", message: "Conservez au moins un gestionnaire actif dans l’organisation." });
    }
    const status = input.active ? "active" as const : "suspended" as const;
    await db.update(placementEmployerAccounts).set({ status, sessionTokenHash: null, sessionExpiresAt: null }).where(eq(placementEmployerAccounts.id, collaborator.id));
    const action = input.active ? "collaborator_reactivated" : "collaborator_suspended";
    await db.insert(placementEmployerNotifications).values({ organizationId: organization.id, recipientEmployerAccountId: collaborator.id, actorEmployerAccountId: account.id, type: action, message: input.active ? "Votre accès collaborateur a été réactivé." : "Votre accès collaborateur a été temporairement suspendu." });
    await writeCollaborationEvent(db, { organizationId: organization.id, actorId: account.id, actorName: account.fullName, targetId: collaborator.id, targetName: collaborator.fullName, action });
    return { status };
  }),

  employerReviewSuspendedCollaborator: publicProcedure.input(z.object({
    sessionToken: z.string().min(32),
    collaboratorId: z.number().int().positive(),
    decision: z.enum(["keep_suspended", "reactivate"]),
  })).mutation(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    requireEmployerManager(account);
    if (input.collaboratorId === account.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Vous ne pouvez pas réviser votre propre accès." });
    const collaborator = (await db.select().from(placementEmployerAccounts).where(and(
      eq(placementEmployerAccounts.id, input.collaboratorId),
      eq(placementEmployerAccounts.organizationId, organization.id),
      eq(placementEmployerAccounts.status, "suspended"),
    )).limit(1))[0];
    if (!collaborator) throw new TRPCError({ code: "NOT_FOUND", message: "Collaborateur suspendu introuvable ou déjà mis à jour." });

    if (input.decision === "reactivate") {
      await db.update(placementEmployerAccounts).set({ status: "active", sessionTokenHash: null, sessionExpiresAt: null }).where(eq(placementEmployerAccounts.id, collaborator.id));
      await db.insert(placementEmployerNotifications).values({ organizationId: organization.id, recipientEmployerAccountId: collaborator.id, actorEmployerAccountId: account.id, type: "collaborator_reactivated", message: "Votre accès collaborateur a été réactivé après révision manuelle." });
      await writeCollaborationEvent(db, { organizationId: organization.id, actorId: account.id, actorName: account.fullName, targetId: collaborator.id, targetName: collaborator.fullName, action: "collaborator_reactivated" });
      return { status: "active" as const, decision: input.decision };
    }

    await writeCollaborationEvent(db, { organizationId: organization.id, actorId: account.id, actorName: account.fullName, targetId: collaborator.id, targetName: collaborator.fullName, action: "collaborator_suspension_reviewed" });
    return { status: "suspended" as const, decision: input.decision };
  }),

  employerExportCollaborationActivity: publicProcedure.input(z.object({ sessionToken: z.string().min(32) })).mutation(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    requireEmployerManager(account);
    const rows = await db.select().from(placementEmployerCollaborationEvents).where(eq(placementEmployerCollaborationEvents.organizationId, organization.id)).orderBy(placementEmployerCollaborationEvents.createdAt).limit(5000);
    const quote = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""').replaceAll("\n", " ")}"`;
    const headers = ["Date", "Action", "Auteur", "Cible"];
    const csv = `\ufeff${headers.map(quote).join(";")}\n${rows.map((row) => [row.createdAt.toISOString(), row.action, row.actorName, row.targetName].map(quote).join(";")).join("\n")}`;
    return { filename: `journal-collaboration-${new Date().toISOString().slice(0, 10)}.csv`, csv, count: rows.length };
  }),

  employerExportFavorites: publicProcedure.input(z.object({ sessionToken: z.string().min(32) })).mutation(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    const rows = await db.select({ favorite: placementEmployerFavorites, submission: placementProfileSubmissions, profile: placementCandidateProfiles })
      .from(placementEmployerFavorites)
      .innerJoin(placementProfileSubmissions, eq(placementEmployerFavorites.submissionId, placementProfileSubmissions.id))
      .innerJoin(placementCandidateProfiles, eq(placementProfileSubmissions.profileId, placementCandidateProfiles.id))
      .where(and(eq(placementEmployerFavorites.employerAccountId, account.id), eq(placementProfileSubmissions.organizationId, organization.id), isNull(placementCandidateProfiles.archivedAt)));
    const quote = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""').replaceAll("\n", " ")}"`;
    const headers = ["Code profil", "Statut", "Pays cible", "Procédure", "Secteur", "Expérience", "Langues", "Note privée", "Ajouté le"];
    const csv = `\ufeff${headers.map(quote).join(";")}\n${rows.map(({ favorite, submission, profile }) => [profile.profileCode, submission.status, profile.targetDestination, profile.targetProcedure, profile.sector, profile.yearsExperience, profile.languagesSummary, favorite.privateNote, favorite.createdAt.toISOString()].map(quote).join(";")).join("\n")}`;
    return { filename: `favoris-profils-${new Date().toISOString().slice(0, 10)}.csv`, csv, count: rows.length };
  }),

  employerRecordDecision: publicProcedure.input(z.object({ sessionToken: z.string().min(32), submissionId: z.number().int().positive(), decision: z.enum(["under_review", "shortlisted", "selected", "not_selected", "documents_requested"]), note: z.string().trim().max(1000).optional() })).mutation(async ({ input }) => {
    const { db, account, organization } = await getEmployerSession(input.sessionToken);
    const submission = (await db.select().from(placementProfileSubmissions).where(and(eq(placementProfileSubmissions.id, input.submissionId), eq(placementProfileSubmissions.organizationId, organization.id))).limit(1))[0];
    if (!submission) throw new TRPCError({ code: "NOT_FOUND", message: "Profil non accessible." });
    const now = new Date();
    const patch: Partial<typeof placementProfileSubmissions.$inferInsert> = { status: input.decision, lastResponseAt: now };
    if (input.decision === "selected") {
      patch.adminPipelineStage = "selected";
    }
    await db.update(placementProfileSubmissions).set(patch).where(eq(placementProfileSubmissions.id, submission.id));
    await db.insert(placementSubmissionEvents).values({
      submissionId: submission.id,
      actorType: "employer",
      actorId: account.id,
      action: input.decision,
      note: input.note ?? (input.decision === "selected"
        ? `Sélection confirmée par ${organization.legalName}. File admin : contrat / lettre d’invitation puis Protocole N°02.`
        : null),
    });
    // L'équipe 3M est prévenue tout de suite (cloche + e-mail) : avant, ce retour restait invisible tant qu'on n'ouvrait pas le pilotage.
    const profileRef = (await db.select({ code: placementCandidateProfiles.profileCode }).from(placementCandidateProfiles).where(eq(placementCandidateProfiles.id, submission.profileId)).limit(1))[0]?.code ?? null;
    await relayToAdmin(db, {
      title: `Retour recruteur : ${CANDIDATE_SUBMISSION_STATUS_LABELS[input.decision] ?? input.decision}`,
      message: `${organization.legalName} (${organization.country}) a répondu sur la fiche ${profileRef ?? `n° ${submission.id}`} : ${CANDIDATE_SUBMISSION_STATUS_LABELS[input.decision] ?? input.decision}.${input.note ? ` Commentaire : ${input.note}` : ""} À vérifier dans Pilotage de placement international avant toute communication au candidat.`,
      relatedId: profileRef ? `placement_submission:${profileRef}` : `placement_submission:${submission.id}`,
    });
    return {
      message: input.decision === "selected"
        ? "Sélection enregistrée. 3M vérifiera le retour, puis gérera contrat, lettre d’invitation et Protocole N°02."
        : "Retour enregistré. L’équipe 3M le vérifiera avant toute communication au candidat.",
      protocolTwoSuggested: input.decision === "selected",
    };
  }),

  /** Avance la file admin post-sélection : sélectionné → contrat/invitation → N°02 → procédure. */
  adminAdvancePostSelection: publicProcedure.input(z.object({
    sessionToken: z.string().min(20),
    submissionId: z.number().int().positive(),
    note: z.string().trim().max(1000).optional(),
  })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
    const submission = (await db.select().from(placementProfileSubmissions).where(eq(placementProfileSubmissions.id, input.submissionId)).limit(1))[0];
    if (!submission) throw new TRPCError({ code: "NOT_FOUND", message: "Soumission introuvable." });
    const inPipeline = submission.status === "selected"
      || submission.status === "procedure_ready"
      || Boolean(submission.adminPipelineStage);
    if (!inPipeline) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Seules les soumissions sélectionnées entrent dans la file post-sélection." });
    }
    const current: PostSelectionStage = (submission.adminPipelineStage as PostSelectionStage | null)
      ?? (submission.status === "procedure_ready" ? "procedure_ready" : "selected");
    const next = nextPostSelectionStage(current);
    if (!next) throw new TRPCError({ code: "BAD_REQUEST", message: "Cette soumission est déjà en procédure administrative." });
    const now = new Date();
    const patch: Partial<typeof placementProfileSubmissions.$inferInsert> = {
      adminPipelineStage: next,
      lastResponseAt: now,
      adminNote: input.note?.trim() || submission.adminNote,
    };
    if (next === "contract_invitation") {
      patch.contractConfirmedAt = now;
      patch.invitationConfirmedAt = now;
    }
    if (next === "protocol_two") {
      patch.protocolTwoOpenedAt = now;
    }
    if (next === "procedure_ready") {
      patch.status = "procedure_ready";
    }
    await db.update(placementProfileSubmissions).set(patch).where(eq(placementProfileSubmissions.id, submission.id));
    await db.insert(placementSubmissionEvents).values({
      submissionId: submission.id,
      actorType: "admin",
      actorId: admin.id,
      action: `post_selection_${next}`,
      note: input.note?.trim() || `Avancé vers ${next}`,
    });
    const profile = (await db.select({
      candidateId: placementCandidateProfiles.candidateId,
      profileCode: placementCandidateProfiles.profileCode,
    }).from(placementCandidateProfiles).where(eq(placementCandidateProfiles.id, submission.profileId)).limit(1))[0];
    const candidateId = profile?.candidateId ?? null;
    const adminCandidateRef = candidateId ? await resolveAdminCandidateRef(db, candidateId) : null;
    const stageLabel = POST_SELECTION_LABELS[next]?.fr ?? next;
    if (candidateId) {
      try {
        await db.insert(clientNotifications).values({
          candidateId,
          type: "placement_pipeline",
          title: `Opportunité internationale — ${stageLabel}`,
          body: next === "protocol_two"
            ? "Votre dossier avance vers le Protocole N°02. L’équipe 3M prépare l’activation employeur et poste."
            : next === "procedure_ready"
              ? "La procédure administrative de mobilité est engagée. Suivez les prochaines actions dans votre espace."
              : "Contrat et lettre d’invitation confirmés par 3M. Votre dossier continue dans le corridor international.",
          actionUrl: "/mon-espace",
          isRead: false,
        });
      } catch (notifyError) {
        logger.error("placement_portal.client_notification_failed", { candidateId, stage: next }, notifyError);
      }
    }
    return {
      stage: next,
      message: next === "protocol_two"
        ? "Étape Protocole N°02. Ouvrez la fiche 360° du candidat pour activer employeur + poste."
        : next === "procedure_ready"
          ? "Procédure administrative engagée."
          : "Contrat et lettre d’invitation confirmés.",
      openProtocolTwo: next === "protocol_two",
      candidateId,
      adminCandidateRef,
      profileCode: profile?.profileCode ?? null,
    };
  }),
});
