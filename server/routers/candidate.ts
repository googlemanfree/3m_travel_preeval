/**
 * Routeur tRPC — Espace Candidat
 * Gère l'inscription, la connexion, le profil, le dossier, les documents et la messagerie.
 */
import { loadHiddenMessageIds } from "../services/hiddenMessages";
import { candidateMessageDossierOptions, loadCandidateMessageDossiers, tagCandidateMessage } from "../services/candidateMessageDossiers";
import { normalizeDossierRef } from "../../shared/messageDossierThreads";
import { isJunkMessage } from "../../shared/messageQuality";
import { deliverCountryFormsForCandidateSafely } from "../services/candidateCountryForms";
import { evaluationDisplayReference } from "../../shared/evaluationReference";
import { isActivatedStatus } from "../../shared/candidateStatus";
import { fillProfileGaps } from "../../shared/profileFromEvaluation";
import { TRPCError } from "@trpc/server";
import bcrypt from "bcryptjs";
import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { getSessionCutoff, recordLoginEvent } from "../services/candidateSecurity";
import { parse as parseCookieHeader } from "cookie";
import { z } from "zod";
import { createHash, randomBytes, randomInt } from "node:crypto";
import {
  Candidate,
  CandidateFile,
  CandidateMessage,
  candidateFiles,
  candidateMessages,
  clientNotifications,
  documentClarificationEvents,
  documentClarificationRequests,
  candidates,
  applicationStatusHistory,
  clientDocuments,
  agencyDossiers,
  agencyDossierDocuments,
  agencyDossierDocumentAnnotations,
  applications,
  favoriteFlights,
  evaluations,
  savedDestinationComparisons,
  candidateEmailChangeRequests,
  paymentReceiptApprovals,
  paymentAuditLogs,
} from "../../drizzle/schema";
import {
  loadAgencyAgreementSignature,
  loadAgencyAgreementSignaturesByIds,
  saveAgencyAgreementSignature,
} from "../services/agencyAgreementSignature";
import { notifyAgreementSignedWhatsApp } from "../services/clientWhatsAppNotify";
import { loadAgreementSignedEmailStatus, saveAgreementSignedEmailStatus } from "../services/agreementSignedEmailStatus";
import { procedureChecklistProgress } from "../../drizzle/caseTrackingSchema";
import { getEnrichedCandidateJourney, journeyStepIndex } from "../../shared/candidateJourneyCatalog";
import { parseClientProjectDetails } from "../../shared/dynamicForm";
import { loadFormOverrides } from "../services/formOverrides";
import { latestProgramContext } from "../services/evaluationProgramContext";
import { accountReference, resolveClientReference } from "../../shared/caseReference";
import { resolveActiveDossierNumber } from "../../shared/activeDossier";
import { createSubmissionGuard } from "../_core/publicRateLimit";
import { notifyAdmins } from "./adminNotifications";
import { alertStaffOfCandidateMessage } from "../services/candidateMessageEmailAlert";
import { alertStaffOfClientAction } from "../services/clientActionAlert";

// Messages du candidat : 20 par heure et par compte / connexion, 300 au total (chaque message alerte l'administration).
const candidateMessageGuard = createSubmissionGuard({ perClient: { limit: 20, windowMs: 60 * 60_000 }, perEmail: { limit: 20, windowMs: 60 * 60_000 }, global: { limit: 300, windowMs: 60 * 60_000 } });
import { getDb } from "../db";
import { assertEvaluationCompleted, evaluationFirstGateActive, hasTeamOpenedDossier } from "../services/evaluationFirstGate";
import { publishCandidateFilesToCase } from "../services/publishCandidateFilesToCase";
import { publicProcedure, router } from "../_core/trpc";
import { clientKeyOf, createFixedWindowLimiter } from "../_core/publicRateLimit";
import { sendVerificationLink, sendVerificationOtp, sendPasswordResetEmail, sendWelcomeEmail, sendEmailChangeConfirmation } from "../emailService";
import { sendEmail as sendGenericEmail } from "../_core/email";
import { storageGetSignedUrl, storagePut } from "../storage";
import { verifyPortraitProof as verifyPortraitProofToken } from "../portraitVerification";
import { dossierReferenceCandidates, normalizeDossierReference, parseAgencyDossierReference } from "../utils/dossierReference";
import { GOOGLE_HANDOFF_COOKIE } from "../googleCandidateOAuth";
import { resolveEvaluationDeclaration } from "../../shared/evaluationDeclaration";
import { coarseCategoryForPreferredDestinations, isRecognizedCandidateDestination, MAX_PREFERRED_DESTINATIONS, normalizeCandidateDestinations } from "../../shared/candidateDestinationOptions";
import { computeProfileCompletion } from "../../shared/profileCompletion";
import { buildDocumentClarificationHistory } from "../../shared/documentClarification";
import { duplicateConflictMessage, findPotentialDuplicates, normalizeDuplicateEmail } from "../utils/duplicateDetection";
import { checkLoginAttempts, recordFailedAttempt, resetLoginAttempts } from "../loginAttemptsService";
import { portraitVerificationTokenSchema, storedUploadUrlSchema } from "../../shared/storedFileUrl";
import { messageContentError } from "../../shared/messageContent";
import { agencyEmailMatches } from "../services/agencyDossierEmail";
import { evaluationEmailMatches } from "../services/evaluationEmail";

// ─── JWT helpers ─────────────────────────────────────────────────────────────
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET est obligatoire pour l’authentification candidat.");
}
const JWT_EXPIRES = "24h";
function esc(v: string): string { return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

export function signCandidateToken(candidateId: number): string {
  return jwt.sign({ sub: candidateId, type: "candidate" }, JWT_SECRET, {
    expiresIn: JWT_EXPIRES,
  });
}

export function verifyCandidateToken(token: string): number {
  try {
    const payload = jwt.verify(token, JWT_SECRET) as unknown as { sub: number; type: string };
    if (payload.type !== "candidate") throw new Error("wrong token type");
    return payload.sub;
  } catch {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Session expirée, veuillez vous reconnecter." });
  }
}

function verifyPortraitProof(token: string, candidateEmail: string, avatarUrl?: string) {
  try {
    return verifyPortraitProofToken(token, candidateEmail, avatarUrl);
  } catch {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Le portrait n’est plus valide. Reprenez une photo puis réessayez." });
  }
}

export function hashVerificationToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function issueVerificationToken() {
  const rawToken = randomBytes(32).toString("hex");
  return { rawToken, tokenHash: hashVerificationToken(rawToken) };
}

export function hashPasswordResetToken(token: string): string {
  return hashVerificationToken(token);
}

export function issuePasswordResetToken() {
  const rawToken = randomBytes(32).toString("hex");
  return { rawToken, tokenHash: hashPasswordResetToken(rawToken) };
}

const EMAIL_CHANGE_TTL_MS = 60 * 60 * 1000;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function resolveTrustedClientOrigin(origin: string): string {
  const requested = new URL(origin);
  const configured = new URL((process.env.SITE_URL || "https://www.3mtravelagency.com").replace(/\/+$/, ""));
  const isCanonical = requested.origin === configured.origin;
  const isLocalOrPreview = process.env.NODE_ENV !== "production" && (
    requested.hostname === "localhost" || requested.hostname.endsWith(".manus.computer")
  );
  if (!isCanonical && !isLocalOrPreview) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Origine de confirmation non autorisée." });
  }
  return requested.origin;
}

function activationCandidatePayload(candidate: Candidate) {
  return {
    id: candidate.id,
    fullName: candidate.fullName,
    email: candidate.email,
    destination: candidate.destination,
    dossierStatus: candidate.dossierStatus,
    avatarUrl: candidate.avatarUrl,
    avatarVerificationStatus: candidate.avatarVerificationStatus,
    evaluationDeclarationStatus: candidate.evaluationDeclarationStatus,
  };
}

// ─── Middleware : extraire le candidat depuis le header Authorization ─────────
async function getCandidateFromHeader(authHeader: string | undefined) {
  if (!authHeader?.startsWith("Bearer ")) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Non authentifié." });
  }
  const token = authHeader.slice(7);
  const candidateId = verifyCandidateToken(token);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  const rows = await db.select().from(candidates).where(and(eq(candidates.id, candidateId), isNull(candidates.deletedAt))).limit(1);
  if (!rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "Compte introuvable." });
  // « Me déconnecter de tous les appareils » : un jeton émis avant la date limite n'ouvre plus rien.
  try {
    const issuedAt = (jwt.decode(token) as { iat?: number } | null)?.iat;
    const cutoff = await getSessionCutoff(db, candidateId);
    if (cutoff && issuedAt && issuedAt < cutoff) throw new TRPCError({ code: "UNAUTHORIZED", message: "Session expirée, veuillez vous reconnecter." });
  } catch (error) {
    if (error instanceof TRPCError) throw error;
  }
  return rows[0];
}

/** Résout une session candidat facultative sans empêcher la création d’une demande publique. */
export async function findCandidateFromAuthorizationHeader(authHeader: string | undefined) {
  try {
    return await getCandidateFromHeader(authHeader);
  } catch (error) {
    if (error instanceof TRPCError && (error.code === "UNAUTHORIZED" || error.code === "NOT_FOUND")) return null;
    throw error;
  }
}

// ─── Lier un compte plateforme (Google/Facebook/Manus) à un dossier candidat réel ─
// Au lieu de renvoyer des données fictives pour les utilisateurs OAuth, on leur
// associe (ou crée) une vraie ligne dans `candidates`, pour qu'ils bénéficient
// exactement du même système (documents, messages, dossier) que les candidats
// inscrits par email/mot de passe.
export async function getOrCreateCandidateForPlatformUser(user: { id: number; name: string | null; email: string | null }) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });

  const email = user.email;
  if (!email) throw new TRPCError({ code: "BAD_REQUEST", message: "Adresse email manquante sur le compte." });

  const existing = await db.select().from(candidates).where(and(eq(candidates.email, email), isNull(candidates.deletedAt))).limit(1);
  if (existing.length > 0) return existing[0];

  await db.insert(candidates).values({
    fullName: user.name || email.split("@")[0],
    email,
    passwordHash: "",
    emailVerified: true,
    dossierStatus: "nouveau",
    destination: "autre",
  });

  const created = await db.select().from(candidates).where(eq(candidates.email, email)).limit(1);
  if (!created.length) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Erreur lors de la création du dossier." });
  return created[0];
}

// ─── Procédure protégée pour les candidats ───────────────────────────────────
// Le portrait est une barrière serveur : seules les mutations d’onboarding
// peuvent être appelées avant la vérification humaine.
// candidate.changePassword : un compte ouvert par l'agence arrive avec un mot de passe provisoire et AUCUN portrait ; le changement
// obligatoire du mot de passe doit être possible avant le portrait (sinon le client reste bloqué sur « Choisissez votre mot de passe »).
const PORTRAIT_ONBOARDING_PATHS = new Set(["candidate.getProfile", "candidate.updateProfile", "candidate.updateAvatar", "candidate.changePassword"]);
// Le tableau de bord doit rester accessible pour afficher l’avertissement et permettre
// la reprise de l’onboarding ; les ressources documentaires restent protégées.
const PORTRAIT_DASHBOARD_PATHS = new Set(["candidate.getClientDashboardSummary", "candidate.getMyDossierData"]);
// Contrat de la requête de synthèse consommée par l’espace candidat après actualisation.
export const CANDIDATE_DASHBOARD_CONTRACT = "candidate.getClientDashboardSummary";

/** Pays principal déclaré ; retombe sur la catégorie large historique pour les anciens comptes. */
function primaryDestinationOf(candidate: { destination?: string | null; preferredDestinations?: string | null }): string {
  try {
    const parsed = JSON.parse(candidate.preferredDestinations || "[]");
    const first = Array.isArray(parsed) ? parsed.find((value) => typeof value === "string" && value.trim()) : undefined;
    if (first) return first;
  } catch {
    // valeur historique illisible : on utilise la catégorie large
  }
  return candidate.destination ?? "autre";
}

/** Comptes créés à partir de cette date : portrait vérifié exigé avant tout accès, sans tolérance historique. */
export const STRICT_PORTRAIT_FROM = new Date("2026-10-20T00:00:00.000Z");

export function hasUsableCandidatePortrait(candidate: { avatarVerificationStatus?: string | null; avatarUrl?: string | null; createdAt?: Date | string | null }) {
  if (candidate.avatarVerificationStatus === "verified") return true;
  // Depuis le 2026-10-20, un compte n'est utilisable qu'avec un portrait vérifié : une photo importée
  // (ex. photo Google, statut « pending ») ne suffit plus à contourner la vérification.
  const createdAt = candidate.createdAt ? new Date(candidate.createdAt) : null;
  if (createdAt && !Number.isNaN(createdAt.getTime()) && createdAt >= STRICT_PORTRAIT_FROM) return false;
  // Les comptes créés avant l’ajout du statut ont parfois une photo valide mais
  // un statut historique « missing » ou « pending ». On ne bloque pas ces
  // candidats : seul un portrait absent ou explicitement rejeté reste bloquant.
  return candidate.avatarVerificationStatus !== "rejected" && Boolean(candidate.avatarUrl);
}

export const candidateProcedure = publicProcedure.use(async ({ ctx, next, path }) => {
  const candidate = ctx.user
    ? await getOrCreateCandidateForPlatformUser(ctx.user)
    : await getCandidateFromHeader((ctx.req as any)?.headers?.authorization as string | undefined);

  if (!candidate.emailVerified) {
    throw new TRPCError({ code: "FORBIDDEN", message: "EMAIL_VERIFICATION_REQUIRED" });
  }

  if (!hasUsableCandidatePortrait(candidate) && !PORTRAIT_ONBOARDING_PATHS.has(path) && !PORTRAIT_DASHBOARD_PATHS.has(path)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Un portrait humain vérifié est obligatoire pour accéder à votre espace et à vos ressources." });
  }

  return next({ ctx: { ...ctx, candidate, isManuUser: Boolean(ctx.user) } });
});

// ─── DOSSIER STATUS LABELS ────────────────────────────────────────────────────
export const DOSSIER_STEPS = [
  { key: "nouveau",     label: "Nouveau dossier",       desc: "Votre compte vient d'être créé." },
  { key: "evaluation",  label: "Évaluation en cours",   desc: "Nos experts analysent votre profil." },
  { key: "documents",   label: "Documents requis",      desc: "Veuillez uploader vos pièces justificatives." },
  { key: "traitement",  label: "Traitement du dossier", desc: "Votre dossier est en cours de traitement." },
  { key: "soumis",      label: "Dossier soumis",        desc: "Votre dossier a été soumis aux autorités." },
  { key: "approuve",    label: "Visa approuvé",         desc: "Félicitations ! Votre visa a été approuvé." },
  { key: "refuse",      label: "Dossier refusé",        desc: "Votre dossier a été refusé. Contactez-nous." },
] as const;

type CandidateProcedureContext = {
  dossierKey: string;
  candidateId: number;
  destination: string;
  visaType: string;
  dossierStatus: string;
  evaluationClientConfirmed?: boolean;
  activationRequested?: boolean;
  paymentConfirmed?: boolean;
};

async function resolveCandidateProcedureContext(db: any, candidate: Candidate): Promise<CandidateProcedureContext | null> {
  const [onlineApplication] = await db.select().from(applications)
    .where(eq(applications.candidateId, candidate.id))
    .orderBy(desc(applications.createdAt))
    .limit(1);
  if (onlineApplication) {
    return {
      dossierKey: onlineApplication.dossierNumber || `online-${onlineApplication.id}`,
      candidateId: candidate.id,
      destination: onlineApplication.destination || candidate.destination || "autre",
      visaType: onlineApplication.visaType || "Visiteur",
      dossierStatus: onlineApplication.dossierStatus || candidate.dossierStatus || "nouveau",
      evaluationClientConfirmed: Boolean(onlineApplication.evaluationClientConfirmedAt),
      activationRequested: Boolean(onlineApplication.activationRequestedAt),
      paymentConfirmed: onlineApplication.paymentStatus === "SUCCESS",
    };
  }
  const [agencyDossier] = await db.select().from(agencyDossiers)
    .where(agencyEmailMatches(candidate.email))
    .orderBy(desc(agencyDossiers.createdAt))
    .limit(1);
  if (!agencyDossier) return null;
  return {
    dossierKey: `3M-AG-${agencyDossier.id.toString().padStart(4, "0")}`,
    candidateId: candidate.id,
    destination: agencyDossier.destination || candidate.destination || "autre",
    visaType: agencyDossier.visaType || "Visiteur",
    dossierStatus: agencyDossier.status || candidate.dossierStatus || "nouveau",
    evaluationClientConfirmed: Boolean(agencyDossier.evaluationValidatedAt),
    activationRequested: false,
    paymentConfirmed: agencyDossier.initialPaymentStatus === "paid",
  };
}

function parseChecklistStepIds(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

// Plafonds des codes de vérification d'e-mail : 6 essais par compte et par quart d'heure (la durée de vie du code),
// 3 renvois par compte et 10 par adresse cliente pour ne pas inonder la boîte d'un tiers.
const otpVerifyLimiter = createFixedWindowLimiter({ limit: 6, windowMs: 15 * 60_000 });
const otpResendLimiter = createFixedWindowLimiter({ limit: 3, windowMs: 15 * 60_000 });
const otpResendClientLimiter = createFixedWindowLimiter({ limit: 10, windowMs: 60 * 60_000 });
// Réinitialisation de mot de passe : 3 demandes par adresse saisie et 10 par adresse cliente et par heure.
const passwordResetEmailLimiter = createFixedWindowLimiter({ limit: 3, windowMs: 60 * 60_000 });
const passwordResetClientLimiter = createFixedWindowLimiter({ limit: 10, windowMs: 60 * 60_000 });
// Renvoi du lien de vérification d'e-mail : 3 par adresse saisie et 10 par adresse cliente et par heure.
const verificationLinkEmailLimiter = createFixedWindowLimiter({ limit: 3, windowMs: 60 * 60_000 });
// Code de connexion : 5 demandes par adresse et 20 par adresse cliente par quart d'heure ; 10 essais de saisie par adresse.
const loginCodeEmailLimiter = createFixedWindowLimiter({ limit: 5, windowMs: 15 * 60_000 });
const loginCodeClientLimiter = createFixedWindowLimiter({ limit: 20, windowMs: 15 * 60_000 });
const loginCodeVerifyLimiter = createFixedWindowLimiter({ limit: 10, windowMs: 15 * 60_000 });
const verificationLinkClientLimiter = createFixedWindowLimiter({ limit: 10, windowMs: 60 * 60_000 });

// ─── ROUTER ──────────────────────────────────────────────────────────────────
/** Activation du compte (e-mail confirmé) : message d'accueil, e-mail de bienvenue, formulaires du pays. Commune au lien, au code WhatsApp et à l'agence. */
export async function finalizeEmailVerification(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, candidate: Candidate): Promise<void> {
  await db.update(candidates).set({ emailVerified: true, verificationToken: null, verificationExpiresAt: null }).where(eq(candidates.id, candidate.id));
  await db.insert(candidateMessages).values({
    candidateId: candidate.id,
    senderRole: "advisor",
    content: `Bienvenue ${candidate.fullName} ! 🎉 Votre compte 3M TRAVEL AGENCY est activé. Notre équipe vous contactera prochainement.`,
    isRead: false,
  });
  try { await sendWelcomeEmail(candidate.email, candidate.fullName, primaryDestinationOf(candidate)); } catch {}
  // Formulaire d’évaluation de chaque pays choisi : e-mail (PDF) + coffre, sans bloquer l’activation.
  void deliverCountryFormsForCandidateSafely(db, candidate);
}

/** Dernières réponses d'évaluation de ce compte (par e-mail) : sert uniquement à préremplir les champs vides du profil. */
async function latestEvaluationAnswers(email: string | null | undefined) {
  if (!email) return null;
  const db = await getDb();
  if (!db) return null;
  try {
    const [row] = await db.select({
      phone: evaluations.phone, nationality: evaluations.nationality, dateOfBirth: evaluations.dateOfBirth, educationLevel: evaluations.educationLevel,
      employmentStatus: evaluations.employmentStatus, frenchLevel: evaluations.frenchLevel, englishLevel: evaluations.englishLevel,
    }).from(evaluations).where(sql`LOWER(${evaluations.email}) = ${email.trim().toLowerCase()}`).orderBy(desc(evaluations.createdAt)).limit(1);
    return row ?? null;
  } catch {
    return null;
  }
}

export const candidateRouter = router({
  // ── Finaliser la session courte créée par le callback Google ────────────────
  consumeGoogleOAuth: publicProcedure.mutation(async ({ ctx }) => {
    const handoff = parseCookieHeader(ctx.req.headers.cookie || "")[GOOGLE_HANDOFF_COOKIE];
    const secure = process.env.NODE_ENV === "production";
    ctx.res.clearCookie(GOOGLE_HANDOFF_COOKIE, { httpOnly: true, sameSite: secure ? "none" : "lax", secure, path: "/" });
    if (!handoff) throw new TRPCError({ code: "UNAUTHORIZED", message: "La session Google a expiré. Recommencez la connexion." });

    let candidateId: number;
    try {
      const payload = jwt.verify(handoff, JWT_SECRET) as { candidateId?: number; type?: string };
      if (payload.type !== "candidate_google_handoff" || !payload.candidateId) throw new Error("invalid handoff");
      candidateId = payload.candidateId;
    } catch {
      throw new TRPCError({ code: "UNAUTHORIZED", message: "La session Google est invalide ou expirée. Recommencez la connexion." });
    }

    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    const rows = await db.select().from(candidates).where(and(eq(candidates.id, candidateId), isNull(candidates.deletedAt))).limit(1);
    if (!rows.length || !rows[0].emailVerified) throw new TRPCError({ code: "UNAUTHORIZED", message: "Compte Google non disponible." });
    const candidate = rows[0];
    await db.update(candidates).set({ lastLoginAt: new Date() }).where(eq(candidates.id, candidate.id));
    return {
      token: signCandidateToken(candidate.id),
      candidate: {
        id: candidate.id,
        fullName: candidate.fullName,
        email: candidate.email,
        destination: candidate.destination,
        dossierStatus: candidate.dossierStatus,
        avatarUrl: candidate.avatarUrl,
        avatarVerificationStatus: candidate.avatarVerificationStatus,
        requiresPortrait: !hasUsableCandidatePortrait(candidate),
      },
    };
  }),

  // ── Renvoyer l'email de vérification ────────────────────────────────────────
  resendVerificationEmail: publicProcedure
    .input(z.object({ email: z.string().trim().toLowerCase().email().max(320) }))
    .mutation(async ({ input, ctx }) => {
      // Chaque appel remplace le jeton de vérification en base : sans plafond, un tiers pouvait invalider en boucle
      // le lien reçu par le candidat et inonder sa boîte. Clé = adresse saisie, donc aucune énumération.
      const perEmail = verificationLinkEmailLimiter.check(input.email.trim().toLowerCase());
      const client = clientKeyOf(ctx?.req as any);
      const perClient = client ? verificationLinkClientLimiter.check(client) : ({ allowed: true } as const);
      if (!perEmail.allowed || !perClient.allowed) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Trop de demandes de lien. Réessayez dans quelques minutes." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });

      const rows = await db.select().from(candidates).where(and(eq(candidates.email, input.email), isNull(candidates.deletedAt))).limit(1);
      // Réponse volontairement identique que le compte existe ou non, pour ne
      // pas laisser deviner quels emails sont inscrits.
      if (!rows.length || rows[0].emailVerified) {
        return { success: true, message: "Si un compte existe avec cet email, un lien de vérification a été envoyé." };
      }

      const candidate = rows[0];
      const { rawToken, tokenHash } = issueVerificationToken();
      const verificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      await db.update(candidates)
        .set({ verificationToken: tokenHash, verificationExpiresAt })
        .where(eq(candidates.id, candidate.id));

      try {
        await sendVerificationLink(candidate.email, candidate.fullName, rawToken);
      } catch (err) {
        console.error("[ResendVerification] Email send failed:", err);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Erreur lors de l'envoi de l'email." });
      }

      return { success: true, message: "Si un compte existe avec cet email, un lien de vérification a été envoyé." };
    }),


  // ── Activation sans e-mail : repli quand le message n'arrive pas ───────────
  /** Indique quels replis sont réellement disponibles (jamais propre à un compte). */
  activationOptions: publicProcedure.query(async () => {
    const { isWhatsAppConfigured } = await import("../whatsappService");
    return { whatsapp: isWhatsAppConfigured() };
  }),

  /** Code à 6 chiffres envoyé par WhatsApp au numéro donné à l'inscription : active le compte quand l'e-mail n'arrive pas. */
  requestActivationCode: publicProcedure
    .input(z.object({ email: z.string().trim().toLowerCase().email().max(320) }))
    .mutation(async ({ input, ctx }) => {
      const generic = { success: true, message: "Si ce compte existe et n'est pas encore activé, un code vient d'être envoyé par WhatsApp (valable 10 minutes)." };
      const perEmail = loginCodeEmailLimiter.check(`activation:${input.email}`);
      const client = clientKeyOf(ctx?.req as any);
      const perClient = client ? loginCodeClientLimiter.check(`activation:${client}`) : ({ allowed: true } as const);
      if (!perEmail.allowed || !perClient.allowed) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Trop de demandes de code. Réessayez dans quelques minutes." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [candidate] = await db.select().from(candidates).where(and(eq(candidates.email, input.email), isNull(candidates.deletedAt))).limit(1);
      if (!candidate || candidate.emailVerified) return generic;
      const { isWhatsAppConfigured, sendWhatsAppMessage } = await import("../whatsappService");
      const { toE164WhatsApp } = await import("../../shared/whatsappPhone");
      if (!isWhatsAppConfigured() || !toE164WhatsApp(candidate.phone)) return generic;
      const { issueLoginCode } = await import("../services/candidateLoginCode");
      const issued = await issueLoginCode(db, candidate.id, "whatsapp", new Date(), "activation");
      if ("skipped" in issued) return generic;
      try {
        await sendWhatsAppMessage(candidate.phone as string, `Votre code d'activation 3M TRAVEL AGENCY : ${issued.code}. Il est valable 10 minutes. Ne le communiquez à personne.`);
      } catch (error) {
        console.warn("[ActivationCode] envoi WhatsApp impossible :", error instanceof Error ? error.message : error);
      }
      return generic;
    }),

  activateWithCode: publicProcedure
    .input(z.object({ email: z.string().trim().toLowerCase().email().max(320), code: z.string().trim().regex(/^\d{6}$/, "Le code comporte 6 chiffres.") }))
    .mutation(async ({ input }) => {
      const attempt = loginCodeVerifyLimiter.check(`activation:${input.email}`);
      if (!attempt.allowed) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Trop d’essais. Demandez un nouveau code dans quelques minutes." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const invalid = new TRPCError({ code: "UNAUTHORIZED", message: "Code incorrect ou expiré. Demandez un nouveau code." });
      const [candidate] = await db.select().from(candidates).where(and(eq(candidates.email, input.email), isNull(candidates.deletedAt))).limit(1);
      if (!candidate || candidate.emailVerified) throw invalid;
      const { checkLoginCode } = await import("../services/candidateLoginCode");
      const check = await checkLoginCode(db, candidate.id, input.code, new Date(), "activation");
      if (check.ok === false) {
        if (check.reason === "locked") throw new TRPCError({ code: "UNAUTHORIZED", message: "Trop d’essais incorrects : ce code est annulé. Demandez-en un nouveau." });
        throw invalid;
      }
      await finalizeEmailVerification(db, candidate);
      return { success: true, token: signCandidateToken(candidate.id), candidate: activationCandidatePayload(candidate), message: "Compte activé. Bienvenue !" };
    }),

  /** Adresse e-mail mal saisie à l'inscription : le candidat la corrige avec son mot de passe, et reçoit un nouveau lien à la bonne adresse. */
  correctUnverifiedEmail: publicProcedure
    .input(z.object({ email: z.string().trim().toLowerCase().email().max(320), password: z.string().min(1).max(128), newEmail: z.string().trim().toLowerCase().email("Adresse e-mail invalide : vérifiez qu’elle ne contient ni espace ni faute de frappe.").max(320) }))
    .mutation(async ({ input, ctx }) => {
      const perEmail = loginCodeVerifyLimiter.check(`correct:${input.email}`);
      const client = clientKeyOf(ctx?.req as any);
      const perClient = client ? loginCodeClientLimiter.check(`correct:${client}`) : ({ allowed: true } as const);
      if (!perEmail.allowed || !perClient.allowed) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Trop d’essais. Réessayez dans quelques minutes." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [candidate] = await db.select().from(candidates).where(and(eq(candidates.email, input.email), isNull(candidates.deletedAt))).limit(1);
      const wrong = new TRPCError({ code: "UNAUTHORIZED", message: "Adresse actuelle ou mot de passe incorrect." });
      if (!candidate || candidate.emailVerified) throw wrong;
      if (!(await bcrypt.compare(input.password, candidate.passwordHash))) throw wrong;
      if (input.newEmail === candidate.email) throw new TRPCError({ code: "BAD_REQUEST", message: "C'est la même adresse que celle déjà enregistrée : utilisez « Renvoyer l'e-mail »." });
      // Archivés compris : l'adresse est unique dans toute la base.
      const [taken] = await db.select({ id: candidates.id }).from(candidates).where(eq(candidates.email, input.newEmail)).limit(1);
      if (taken) throw new TRPCError({ code: "CONFLICT", message: "Cette adresse est déjà utilisée par un autre compte. Utilisez « Mot de passe oublié » ou contactez l'agence." });
      const { rawToken, tokenHash } = issueVerificationToken();
      await db.update(candidates).set({ email: input.newEmail, verificationToken: tokenHash, verificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) }).where(eq(candidates.id, candidate.id));
      let emailSent = true;
      try {
        await sendVerificationLink(input.newEmail, candidate.fullName, rawToken, { redirect: candidate.evaluationDeclarationStatus === "not_declared" ? "/evaluation?onboarding=registration" : "/mon-espace" });
      } catch (error) {
        emailSent = false;
        console.error("[CorrectEmail] envoi impossible :", error instanceof Error ? error.message : error);
      }
      return { success: true, email: input.newEmail, emailSent };
    }),

  // ── Pré-vérification d’inscription (lecture seule) ─────────────────────────
  checkRegistrationDuplicate: publicProcedure
    .input(z.object({ fullName: z.string().trim().min(2, "Nom requis"), email: z.string().trim().email("Adresse e-mail invalide : vérifiez qu’elle ne contient ni espace ni faute de frappe.").max(320) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const duplicates = await findPotentialDuplicates(db, { email: normalizeDuplicateEmail(input.email), fullName: input.fullName });
      return { hasDuplicate: duplicates.length > 0, message: duplicates.length ? duplicateConflictMessage(duplicates) : null, matches: duplicates.map(({ source, reference, fullName, email }) => ({ source, reference, fullName, email })) };
    }),

  // ── Inscription ────────────────────────────────────────────────────────────
  register: publicProcedure
    .input(
      z.object({
        fullName: z.string().min(2, "Nom requis").max(255),
        email: z.string().trim().email("Adresse e-mail invalide : vérifiez qu’elle ne contient ni espace ni faute de frappe.").max(320),
        password: z.string().min(8, "Mot de passe : 8 caractères minimum").max(128),
        phone: z.string().trim().min(8, "Téléphone / WhatsApp requis").max(50),
        // Jusqu'à 3 pays précis parmi tous les pays du monde (shared/worldCountries.ts) : le pays
        // principal pilote la checklist, le parcours et le score. Les questions de projet ci-dessous
        // sont facultatives ; le formulaire les propose selon le pays (getDestinationFormProfile).
        preferredDestinations: z.array(z.string().min(1)).min(1, "Choisissez au moins une destination").max(MAX_PREFERRED_DESTINATIONS, `${MAX_PREFERRED_DESTINATIONS} destinations maximum`),
        nationality: z.string().max(100).optional(),
        visaType: z.string().trim().max(100).optional(),
        educationLevel: z.string().trim().max(100).optional(),
        employmentStatus: z.string().trim().max(100).optional(),
        languageLevel: z.string().trim().max(100).optional(),
        /** CV obligatoire pour visa travail (tous pays) — pièce clé de l’évaluation. */
        cvBase64: z.string().min(32).max(7_200_000).optional(),
        cvFileName: z.string().trim().min(3).max(255).optional(),
        portraitVerificationToken: portraitVerificationTokenSchema,
        evaluationAlreadyCompleted: z.boolean().default(false),
        /** Canal d'arrivée (lien Facebook, WhatsApp, campagne) : sert uniquement aux statistiques. */
        acquisition: z.object({ source: z.enum(["facebook", "whatsapp", "direct", "other"]), campaign: z.string().trim().max(160).optional() }).optional(),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const normalizedEmail = input.email.trim().toLowerCase();

      const unrecognizedDestinations = input.preferredDestinations.filter((name) => !isRecognizedCandidateDestination(name));
      if (unrecognizedDestinations.length > 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Destination(s) non reconnue(s) : ${unrecognizedDestinations.join(", ")}.` });
      }
      // On enregistre l'orthographe officielle (et non la saisie brute), sans doublon.
      const { destinations: preferredDestinations } = normalizeCandidateDestinations(input.preferredDestinations);

      const { evaluationRequiresCv } = await import("../../shared/evaluationVisaCv");
      const { checkCvUpload, CV_REQUIRED_AT_REGISTRATION, safeCvFileName } = await import("../../shared/evaluationCv");
      if (evaluationRequiresCv(input.visaType) && (!input.cvBase64 || !input.cvFileName)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: CV_REQUIRED_AT_REGISTRATION });
      }
      let registrationCv: { url: string; key: string; fileName: string; mime: string; size: number } | null = null;
      if (input.cvBase64 && input.cvFileName) {
        const checked = checkCvUpload(input.cvBase64);
        if (checked.ok === false) throw new TRPCError({ code: "BAD_REQUEST", message: checked.message });
        const fileName = safeCvFileName(input.cvFileName);
        const storageKey = `candidates/registration-cv/${Date.now()}_${fileName}`;
        const stored = await storagePut(storageKey, Buffer.from(checked.bytes), checked.mime);
        registrationCv = { url: stored.url, key: storageKey, fileName, mime: checked.mime, size: checked.bytes.length };
      }

      // Vérifier si l'email existe déjà (hors comptes supprimés)
      const existing = await db.select({ id: candidates.id }).from(candidates).where(and(eq(candidates.email, normalizedEmail), isNull(candidates.deletedAt))).limit(1);
      if (existing.length > 0) {
        throw new TRPCError({ code: "CONFLICT", message: "Un compte existe déjà avec cet email." });
      }

      // Une évaluation déjà reçue est validée à la création conformément à la
      // déclaration du candidat ; l’événement reste tracé pour contrôle humain.
      const [priorDeliveredEvaluation] = input.evaluationAlreadyCompleted
        ? await db.select({ reviewedAt: evaluations.reviewedAt })
          .from(evaluations)
          .where(and(
            evaluationEmailMatches(normalizedEmail),
            eq(evaluations.status, "reviewed"),
            isNotNull(evaluations.reviewedAt),
            isNotNull(evaluations.finalResponseSentAt),
          ))
          .orderBy(desc(evaluations.reviewedAt))
          .limit(1)
        : [undefined];
      const priorEvaluationFields = input.evaluationAlreadyCompleted
        ? priorDeliveredEvaluation
          ? {
              // Évaluation déjà validée, mais le dossier ne s'ouvre qu'après preuve de paiement : le compte reste un pré-compte.
              dossierStatus: "nouveau" as const,
              evaluationDeclarationStatus: "validated" as const,
              evaluationDeclaredAt: new Date(),
              evaluationReviewedAt: priorDeliveredEvaluation.reviewedAt,
              evaluationReviewedBy: null,
              evaluationReviewNote: "Évaluation déjà reçue et rapprochée lors de la création du compte.",
            }
          : {
              dossierStatus: "nouveau" as const,
              evaluationDeclarationStatus: "pending_validation" as const,
              evaluationDeclaredAt: new Date(),
              evaluationReviewedAt: null,
              evaluationReviewedBy: null,
              evaluationReviewNote: "Évaluation déjà reçue déclarée lors de l’inscription ; validation humaine requise avant l’ouverture du dossier.",
            }
        : resolveEvaluationDeclaration(false);

      const portraitProof = verifyPortraitProof(input.portraitVerificationToken, normalizedEmail);
      const passwordHash = await bcrypt.hash(input.password, 12);

      // Générer un token de vérification unique
      const { rawToken, tokenHash } = issueVerificationToken();
      const verificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 heures

      let candidateId: number;
      try {
        await db.insert(candidates).values({
          fullName: input.fullName,
          email: normalizedEmail,
          passwordHash,
          phone: input.phone ?? null,
          destination: coarseCategoryForPreferredDestinations(preferredDestinations),
          preferredDestinations: JSON.stringify(preferredDestinations),
          nationality: input.nationality ?? null,
          visaType: input.visaType || null,
          educationLevel: input.educationLevel || null,
          employmentStatus: input.employmentStatus || null,
          languageLevel: input.languageLevel || null,
          dossierStatus: "nouveau",
          ...priorEvaluationFields,
          acquisitionSource: input.acquisition?.source ?? "direct",
          acquisitionCampaign: input.acquisition?.campaign || null,
          emailVerified: false,
          avatarUrl: portraitProof.url,
          avatarVerificationStatus: "verified",
          avatarVerificationMethod: portraitProof.captureMethod,
          avatarVerificationReason: "Portrait humain détecté sur l’appareil du candidat.",
          avatarFaceCount: 1,
          avatarVerifiedAt: new Date(),
          verificationToken: tokenHash,
          verificationExpiresAt,
        });

        // Recuperer le candidateId insere
        const inserted = await db.select({ id: candidates.id }).from(candidates).where(eq(candidates.email, normalizedEmail)).limit(1);
        if (!inserted.length) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Erreur lors de la creation du compte." });
        }
        candidateId = inserted[0].id;
        if (registrationCv) {
          await db.insert(candidateFiles).values({
            candidateId,
            fileType: "cv",
            fileName: registrationCv.fileName,
            fileUrl: registrationCv.url,
            fileKey: registrationCv.key,
            fileSizeBytes: registrationCv.size,
            mimeType: registrationCv.mime,
            status: "uploaded",
          });
        }
      } catch (err) {
        if (err instanceof TRPCError) throw err;
        // Ne jamais renvoyer l'erreur brute de la base de données au client
        // (elle peut contenir la requête SQL et ses paramètres, y compris le
        // hash du mot de passe). On la journalise côté serveur uniquement.
        console.error("[Register] Database insert error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la création du compte. Veuillez réessayer.",
        });
      }

            // Le compte est déjà persisté : une panne SMTP ne doit pas transformer
      // l’inscription en page de maintenance. L’écran suivant permet un renvoi.
      let activationEmailSent = true;
      // L'envoi SMTP peut prendre plusieurs secondes : on l'attend au plus 4 s pour savoir s'il a échoué vite, puis l'inscription se termine
      // sans le candidat qui patiente. Un échec plus tardif est journalisé ; l'écran suivant permet de renvoyer le lien.
      const sending = sendVerificationLink(normalizedEmail, input.fullName, rawToken, {
        priorEvaluationRecognized: Boolean(priorDeliveredEvaluation),
        redirect: priorDeliveredEvaluation
          ? "/mon-espace?section=documents"
          : input.evaluationAlreadyCompleted
            ? "/mon-espace"
            : "/evaluation?onboarding=registration",
      });
      // Un échec (même tardif) est retenté une fois après 20 s : un incident SMTP bref ne doit pas laisser le candidat sans lien.
      sending.catch(async (err) => {
        console.error("[Register] Email verification link send error (late), nouvel essai dans 20 s :", err instanceof Error ? err.message : err);
        await new Promise((resolve) => setTimeout(resolve, 20_000));
        // Pas de nouvel essai si le compte est activé ou si un renvoi a déjà remplacé ce lien (il serait périmé).
        const [current] = await db.select({ emailVerified: candidates.emailVerified, verificationToken: candidates.verificationToken }).from(candidates).where(eq(candidates.email, normalizedEmail)).limit(1);
        if (!current || current.emailVerified || current.verificationToken !== tokenHash) return;
        await sendVerificationLink(normalizedEmail, input.fullName, rawToken, { redirect: input.evaluationAlreadyCompleted ? "/mon-espace" : "/evaluation?onboarding=registration" })
          .catch((retryError) => console.error("[Register] Nouvel essai du lien d'activation en échec :", retryError instanceof Error ? retryError.message : retryError));
      });
      try {
        await Promise.race([sending, new Promise<void>((resolve) => setTimeout(resolve, 4000))]);
      } catch (err) {
        activationEmailSent = false;
        console.error("[Register] Email verification link send error:", err);
      }
      return {
        candidateId,
        candidateToken: null,
        requiresEmailVerification: true,
        requiresPortrait: false,
        activationEmailSent,
        priorEvaluationMatched: Boolean(priorDeliveredEvaluation),
        message: activationEmailSent
          ? priorDeliveredEvaluation
            ? "Compte créé. Votre évaluation déjà transmise par l’équipe est reconnue ; confirmez votre adresse e-mail pour accéder au dépôt sécurisé des pièces demandées."
            : "Compte créé avec portrait humain vérifié. Un lien de confirmation a été envoyé à votre adresse email."
          : "Compte créé. Le lien d’activation n’a pas pu être distribué immédiatement ; utilisez l’écran de renvoi sécurisé.",
      };
    }),

  // ── Connexion ──────────────────────────────────────────────────────────────
  login: publicProcedure
    .input(
      z.object({
        email: z.string().trim().toLowerCase().email().max(320),
        password: z.string().min(1).max(128),
      })
    )
    .mutation(async ({ input, ctx }) => {
      checkLoginAttempts(input.email);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });

      const rows = await db.select().from(candidates).where(and(eq(candidates.email, input.email), isNull(candidates.deletedAt))).limit(1);
      if (!rows.length) {
        // Compte en corbeille ou inexistant : même message (pas d’énumération), sans ouvrir de session.
        const archived = await db.select({ id: candidates.id }).from(candidates).where(and(eq(candidates.email, input.email), isNotNull(candidates.deletedAt))).limit(1);
        recordFailedAttempt(input.email);
        if (archived.length) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Ce compte n’est plus accessible. Contactez l’agence 3M TRAVEL AGENCY pour assistance." });
        }
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Email ou mot de passe incorrect." });
      }

      const candidate = rows[0];
      const valid = await bcrypt.compare(input.password, candidate.passwordHash);
      if (!valid) {
        recordFailedAttempt(input.email);
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Email ou mot de passe incorrect." });
      }

      if (!candidate.emailVerified) {
        recordFailedAttempt(input.email);
        throw new TRPCError({ code: "FORBIDDEN", message: "EMAIL_VERIFICATION_REQUIRED" });
      }

      // Mot de passe provisoire donné par l'agence : valable 7 jours, puis remplacé par le candidat dès la première connexion.
      const { readPasswordChangeRequirement, isTemporaryPasswordExpired } = await import("../services/candidatePasswordReset");
      const passwordChange = await readPasswordChangeRequirement(db, candidate.id).catch(() => null);
      if (passwordChange && isTemporaryPasswordExpired(passwordChange)) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Ce mot de passe provisoire a expiré. Utilisez « Mot de passe oublié » ou demandez-en un nouveau à l'agence." });
      }

      resetLoginAttempts(input.email);
      await db.update(candidates).set({ lastLoginAt: new Date() }).where(eq(candidates.id, candidate.id));
      // Connexions récentes et alerte « nouvel appareil » : jamais bloquant pour la connexion elle-même.
      try { await recordLoginEvent(db, candidate.id, (ctx as { req?: { headers?: Record<string, string | string[] | undefined> } }).req); } catch { /* table non migrée ou erreur ponctuelle */ }

      const token = signCandidateToken(candidate.id);
      return {
        token,
        mustChangePassword: Boolean(passwordChange),
        candidate: {
          id: candidate.id,
          fullName: candidate.fullName,
          email: candidate.email,
          destination: candidate.destination,
          preferredDestinations: candidate.preferredDestinations,
          dossierStatus: candidate.dossierStatus,
          avatarUrl: candidate.avatarUrl,
          avatarVerificationStatus: candidate.avatarVerificationStatus,
          requiresPortrait: !hasUsableCandidatePortrait(candidate),
        },
      };
    }),

  // ── Connexion par code (e-mail ou WhatsApp), sans mot de passe ─────────────
  requestLoginCode: publicProcedure
    .input(z.object({ email: z.string().trim().toLowerCase().email().max(320), channel: z.enum(["email", "whatsapp"]).default("email") }))
    .mutation(async ({ input, ctx }) => {
      const generic = { success: true, message: "Si ce compte existe, un code de connexion vient d’être envoyé (valable 10 minutes)." };
      const perEmail = loginCodeEmailLimiter.check(input.email);
      const client = clientKeyOf(ctx?.req as any);
      const perClient = client ? loginCodeClientLimiter.check(client) : ({ allowed: true } as const);
      if (!perEmail.allowed || !perClient.allowed) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Trop de demandes de code. Réessayez dans quelques minutes." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      // Réponse identique pour un compte inconnu, archivé ou non confirmé : aucune information n'est révélée.
      const [candidate] = await db.select().from(candidates).where(and(eq(candidates.email, input.email), isNull(candidates.deletedAt))).limit(1);
      if (!candidate || !candidate.emailVerified) return generic;
      const { issueLoginCode } = await import("../services/candidateLoginCode");
      const { isWhatsAppConfigured, sendWhatsAppMessage } = await import("../whatsappService");
      const { toE164WhatsApp } = await import("../../shared/whatsappPhone");
      const viaWhatsApp = input.channel === "whatsapp" && isWhatsAppConfigured() && Boolean(toE164WhatsApp(candidate.phone));
      const issued = await issueLoginCode(db, candidate.id, viaWhatsApp ? "whatsapp" : "email");
      if ("skipped" in issued) return generic;
      try {
        if (viaWhatsApp) {
          const result = await sendWhatsAppMessage(candidate.phone as string, `Votre code de connexion 3M TRAVEL AGENCY : ${issued.code}. Il est valable 10 minutes. Ne le communiquez à personne.`);
          if (!result.success) throw new Error(result.error || "WhatsApp indisponible");
        } else {
          const { sendLoginCodeEmail } = await import("../emailService");
          await sendLoginCodeEmail(candidate.email, candidate.fullName, issued.code);
        }
      } catch (error) {
        console.warn("[CandidateLoginCode] envoi impossible :", error instanceof Error ? error.message : error);
        // WhatsApp en échec : on retente par e-mail pour ne pas laisser le candidat sans code.
        if (viaWhatsApp) {
          try { const { sendLoginCodeEmail } = await import("../emailService"); await sendLoginCodeEmail(candidate.email, candidate.fullName, issued.code); } catch { /* rien de plus à tenter */ }
        }
      }
      return generic;
    }),

  loginWithCode: publicProcedure
    .input(z.object({ email: z.string().trim().toLowerCase().email().max(320), code: z.string().trim().regex(/^\d{6}$/, "Le code comporte 6 chiffres.") }))
    .mutation(async ({ input, ctx }) => {
      const attempt = loginCodeVerifyLimiter.check(input.email);
      if (!attempt.allowed) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Trop d’essais. Demandez un nouveau code dans quelques minutes." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const invalid = new TRPCError({ code: "UNAUTHORIZED", message: "Code incorrect ou expiré. Demandez un nouveau code." });
      const [candidate] = await db.select().from(candidates).where(and(eq(candidates.email, input.email), isNull(candidates.deletedAt))).limit(1);
      if (!candidate || !candidate.emailVerified) throw invalid;
      const { checkLoginCode } = await import("../services/candidateLoginCode");
      const check = await checkLoginCode(db, candidate.id, input.code);
      if (check.ok === false) {
        if (check.reason === "locked") throw new TRPCError({ code: "UNAUTHORIZED", message: "Trop d’essais incorrects : ce code est annulé. Demandez-en un nouveau." });
        throw invalid;
      }
      await db.update(candidates).set({ lastLoginAt: new Date() }).where(eq(candidates.id, candidate.id));
      try { await recordLoginEvent(db, candidate.id, (ctx as { req?: { headers?: Record<string, string | string[] | undefined> } }).req); } catch { /* jamais bloquant */ }
      return {
        token: signCandidateToken(candidate.id),
        mustChangePassword: false,
        candidate: {
          id: candidate.id,
          fullName: candidate.fullName,
          email: candidate.email,
          destination: candidate.destination,
          preferredDestinations: candidate.preferredDestinations,
          dossierStatus: candidate.dossierStatus,
          avatarUrl: candidate.avatarUrl,
          avatarVerificationStatus: candidate.avatarVerificationStatus,
          requiresPortrait: !hasUsableCandidatePortrait(candidate),
        },
      };
    }),

  // ── Profil candidat (lecture) ──────────────────────────────────────────────
  getProfile: candidateProcedure.query(async ({ ctx }) => {
    if ((ctx as any).isManuUser && ctx.user) {
      const linkedCandidate = (ctx as any).candidate as Candidate;
      const manusFilled = fillProfileGaps({
        phone: linkedCandidate?.phone ?? null, nationality: linkedCandidate?.nationality ?? null, dateOfBirth: linkedCandidate?.dateOfBirth ?? null,
        educationLevel: linkedCandidate?.educationLevel ?? null, employmentStatus: linkedCandidate?.employmentStatus ?? null, languageLevel: linkedCandidate?.languageLevel ?? null,
      }, await latestEvaluationAnswers(ctx.user.email || linkedCandidate?.email));
      return {
        id: ctx.user.id,
        fullName: ctx.user.name || '',
        email: ctx.user.email || '',
        phone: manusFilled.phone,
        nationality: manusFilled.nationality,
        dateOfBirth: manusFilled.dateOfBirth,
        destination: 'autre',
        preferredDestinations: null,
        visaType: null,
        dossierStatus: 'nouveau',
        dossierNote: null,
        formulaChosen: null,
        scoreResult: null,
        educationLevel: manusFilled.educationLevel,
        employmentStatus: manusFilled.employmentStatus,
        languageLevel: manusFilled.languageLevel,
        prefilledFromEvaluation: manusFilled.prefilledFromEvaluation,
        preferredLanguage: linkedCandidate.preferredLanguage,
        avatarUrl: linkedCandidate.avatarUrl,
        avatarVerificationStatus: linkedCandidate.avatarVerificationStatus,
        avatarVerificationMethod: linkedCandidate.avatarVerificationMethod,
        avatarVerifiedAt: linkedCandidate.avatarVerifiedAt,
        createdAt: ctx.user.createdAt,
        lastLoginAt: ctx.user.lastSignedIn,
      };
    }
    const c = ctx.candidate;
    const { requiresPassportPhotoUpload } = await import("../../shared/passportPhotoRequirement");
    const passportPhotoRequired = requiresPassportPhotoUpload({
      dossierStatus: c.dossierStatus,
      hasAgencyDossier: isActivatedStatus(c.dossierStatus),
      visaType: c.visaType,
      avatarVerificationReason: c.avatarVerificationReason,
    });
    const filled = fillProfileGaps({ phone: c.phone, nationality: c.nationality, dateOfBirth: c.dateOfBirth, educationLevel: c.educationLevel, employmentStatus: c.employmentStatus, languageLevel: c.languageLevel }, await latestEvaluationAnswers(c.email));
    return {
      id: c.id,
      fullName: c.fullName,
      email: c.email,
      phone: filled.phone,
      nationality: filled.nationality,
      dateOfBirth: filled.dateOfBirth,
      destination: c.destination,
      preferredDestinations: c.preferredDestinations,
      visaType: c.visaType,
      dossierStatus: c.dossierStatus,
      dossierNote: c.dossierNote,
      formulaChosen: c.formulaChosen,
      scoreResult: c.scoreResult,
      educationLevel: filled.educationLevel,
      employmentStatus: filled.employmentStatus,
      languageLevel: filled.languageLevel,
      prefilledFromEvaluation: filled.prefilledFromEvaluation,
      preferredLanguage: c.preferredLanguage,
      avatarUrl: c.avatarUrl,
      avatarVerificationStatus: c.avatarVerificationStatus,
      avatarVerificationMethod: c.avatarVerificationMethod,
      avatarVerifiedAt: c.avatarVerifiedAt,
      avatarVerificationReason: c.avatarVerificationReason,
      passportPhotoRequired,
      createdAt: c.createdAt,
      lastLoginAt: c.lastLoginAt,
    };
  }),

  // ── Mise à jour du profil ──────────────────────────────────────────────────
  updateProfile: candidateProcedure
    .input(
      z.object({
        fullName: z.string().min(2).max(255).optional(),
        phone: z.string().max(50).optional(),
        nationality: z.string().max(100).optional(),
        dateOfBirth: z.string().max(20).optional(),
        destination: z.enum(["canada", "luxembourg", "pologne", "europe", "golfe", "autre"]).optional(),
        visaType: z.string().max(100).optional(),
        educationLevel: z.string().max(100).optional(),
        employmentStatus: z.string().max(100).optional(),
        languageLevel: z.string().max(100).optional(),
        preferredLanguage: z.enum(["fr", "en"]).optional(),
        formulaChosen: z.string().max(100).optional(),
        avatarUrl: storedUploadUrlSchema.optional(),
        preferredDestinations: z.array(z.string().min(1).max(100)).min(1, "Choisissez au moins une destination").max(MAX_PREFERRED_DESTINATIONS, `${MAX_PREFERRED_DESTINATIONS} destinations maximum`).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const updateData: Record<string, unknown> = {};
      Object.entries(input).forEach(([k, v]) => { if (v !== undefined && k !== "avatarUrl" && k !== "preferredDestinations") updateData[k] = v; });
      if (input.avatarUrl !== undefined && input.avatarUrl !== ctx.candidate.avatarUrl) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Utilisez le parcours de vérification pour modifier votre portrait." });
      }
      if (input.preferredDestinations !== undefined) {
        // Mêmes garanties qu'à l'inscription : pays reconnus uniquement, orthographe officielle, sans
        // doublon, et l'ancienne catégorie large `destination` redérivée du premier pays choisi.
        const { destinations, unrecognized } = normalizeCandidateDestinations(input.preferredDestinations);
        if (unrecognized.length > 0) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `Destination(s) non reconnue(s) : ${unrecognized.join(", ")}.` });
        }
        updateData.preferredDestinations = JSON.stringify(destinations);
        updateData.destination = coarseCategoryForPreferredDestinations(destinations);
      }

      await db.update(candidates).set(updateData).where(eq(candidates.id, ctx.candidate.id));
      // Nouveaux pays favoris : le formulaire de chaque pays non encore envoyé part automatiquement.
      if (input.preferredDestinations !== undefined && ctx.candidate.emailVerified) {
        void deliverCountryFormsForCandidateSafely(db, {
          id: ctx.candidate.id,
          email: ctx.candidate.email,
          fullName: ctx.candidate.fullName,
          preferredDestinations: String(updateData.preferredDestinations),
          destination: String(updateData.destination ?? ctx.candidate.destination ?? ""),
        });
      }
      return { success: true };
    }),

  // ── Changement d'adresse e-mail : double confirmation sur les deux boîtes ──
  getEmailChangeRequestStatus: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    const [request] = await db
      .select({ expiresAt: candidateEmailChangeRequests.expiresAt })
      .from(candidateEmailChangeRequests)
      .where(and(eq(candidateEmailChangeRequests.candidateId, ctx.candidate.id), eq(candidateEmailChangeRequests.status, "pending")))
      .orderBy(desc(candidateEmailChangeRequests.createdAt))
      .limit(1);

    if (!request) return { pending: false, expiresAt: null };
    if (request.expiresAt <= new Date()) {
      await db.update(candidateEmailChangeRequests)
        .set({ status: "expired" })
        .where(and(eq(candidateEmailChangeRequests.candidateId, ctx.candidate.id), eq(candidateEmailChangeRequests.status, "pending")));
      return { pending: false, expiresAt: null };
    }
    return { pending: true, expiresAt: request.expiresAt };
  }),

  requestEmailChange: candidateProcedure
    .input(z.object({ newEmail: z.string().email().max(320), origin: z.string().url().max(500) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const currentEmail = normalizeEmail(ctx.candidate.email);
      const newEmail = normalizeEmail(input.newEmail);
      if (currentEmail === newEmail) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Saisissez une adresse différente de votre adresse actuelle." });
      }
      const trustedOrigin = resolveTrustedClientOrigin(input.origin);
      const [existingCandidate] = await db.select({ id: candidates.id }).from(candidates).where(eq(candidates.email, newEmail)).limit(1);
      if (existingCandidate && existingCandidate.id !== ctx.candidate.id) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Cette adresse ne peut pas être utilisée pour le moment." });
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + EMAIL_CHANGE_TTL_MS);
      const { rawToken: currentEmailToken, tokenHash: currentEmailTokenHash } = issueVerificationToken();
      const { rawToken: newEmailToken, tokenHash: newEmailTokenHash } = issueVerificationToken();
      await db.update(candidateEmailChangeRequests)
        .set({ status: "cancelled" })
        .where(and(eq(candidateEmailChangeRequests.candidateId, ctx.candidate.id), eq(candidateEmailChangeRequests.status, "pending")));
      await db.insert(candidateEmailChangeRequests).values({
        candidateId: ctx.candidate.id,
        currentEmail,
        newEmail,
        currentEmailTokenHash,
        newEmailTokenHash,
        status: "pending",
        expiresAt,
      });

      try {
        await Promise.all([
          sendEmailChangeConfirmation({
            to: currentEmail,
            fullName: ctx.candidate.fullName,
            recipientRole: "current",
            confirmationUrl: `${trustedOrigin}/confirm-email-change?channel=current&token=${encodeURIComponent(currentEmailToken)}`,
          }),
          sendEmailChangeConfirmation({
            to: newEmail,
            fullName: ctx.candidate.fullName,
            recipientRole: "new",
            confirmationUrl: `${trustedOrigin}/confirm-email-change?channel=new&token=${encodeURIComponent(newEmailToken)}`,
          }),
        ]);
      } catch {
        await db.update(candidateEmailChangeRequests)
          .set({ status: "cancelled" })
          .where(and(
            eq(candidateEmailChangeRequests.candidateId, ctx.candidate.id),
            eq(candidateEmailChangeRequests.newEmail, newEmail),
            eq(candidateEmailChangeRequests.status, "pending"),
          ));
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Impossible d’envoyer les confirmations pour le moment. Votre adresse n’a pas été modifiée." });
      }

      return { success: true, expiresAt };
    }),

  cancelEmailChange: candidateProcedure.mutation(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    await db.update(candidateEmailChangeRequests)
      .set({ status: "cancelled" })
      .where(and(eq(candidateEmailChangeRequests.candidateId, ctx.candidate.id), eq(candidateEmailChangeRequests.status, "pending")));
    return { success: true };
  }),

  confirmEmailChange: publicProcedure
    .input(z.object({ token: z.string().trim().min(40).max(128), channel: z.enum(["current", "new"]) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const tokenHash = hashVerificationToken(input.token);
      const tokenColumn = input.channel === "current"
        ? candidateEmailChangeRequests.currentEmailTokenHash
        : candidateEmailChangeRequests.newEmailTokenHash;
      const [request] = await db.select().from(candidateEmailChangeRequests).where(eq(tokenColumn, tokenHash)).limit(1);
      if (!request || request.status !== "pending") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Ce lien n’est plus utilisable. Faites une nouvelle demande depuis votre profil." });
      }
      if (request.expiresAt <= new Date()) {
        await db.update(candidateEmailChangeRequests).set({ status: "expired" }).where(eq(candidateEmailChangeRequests.id, request.id));
        throw new TRPCError({ code: "BAD_REQUEST", message: "Ce lien est expiré. Faites une nouvelle demande depuis votre profil." });
      }

      await db.update(candidateEmailChangeRequests)
        .set(input.channel === "current" ? { currentEmailConfirmedAt: new Date() } : { newEmailConfirmedAt: new Date() })
        .where(eq(candidateEmailChangeRequests.id, request.id));
      const [updatedRequest] = await db.select().from(candidateEmailChangeRequests).where(eq(candidateEmailChangeRequests.id, request.id)).limit(1);
      if (!updatedRequest?.currentEmailConfirmedAt || !updatedRequest.newEmailConfirmedAt) {
        return { completed: false };
      }

      const [emailOwner] = await db.select({ id: candidates.id }).from(candidates).where(eq(candidates.email, updatedRequest.newEmail)).limit(1);
      if (emailOwner && emailOwner.id !== updatedRequest.candidateId) {
        await db.update(candidateEmailChangeRequests).set({ status: "cancelled" }).where(eq(candidateEmailChangeRequests.id, updatedRequest.id));
        throw new TRPCError({ code: "BAD_REQUEST", message: "Cette adresse ne peut plus être utilisée. Faites une nouvelle demande depuis votre profil." });
      }

      // Les enregistrements reliés au compte sont alignés seulement après les deux confirmations.
      await db.update(candidates).set({ email: updatedRequest.newEmail, emailVerified: true }).where(eq(candidates.id, updatedRequest.candidateId));
      await db.update(applications).set({ email: updatedRequest.newEmail }).where(eq(applications.candidateId, updatedRequest.candidateId));
      await db.update(evaluations).set({ email: updatedRequest.newEmail }).where(eq(evaluations.candidateId, updatedRequest.candidateId));
      await db.update(agencyDossiers).set({ email: updatedRequest.newEmail }).where(agencyEmailMatches(updatedRequest.currentEmail));
      await db.update(candidateEmailChangeRequests)
        .set({ status: "confirmed" })
        .where(eq(candidateEmailChangeRequests.id, updatedRequest.id));
      return { completed: true };
    }),

  // ── Liste des documents uploadés ──────────────────────────────────────────
  listDocuments: candidateProcedure.query(async ({ ctx }) => {
    if ((ctx as any).isManuUser) return [];
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const files = await db
      .select()
      .from(candidateFiles)
      .where(eq(candidateFiles.candidateId, ctx.candidate.id))
      .orderBy(desc(candidateFiles.uploadedAt));

    return files as CandidateFile[];
  }),

  // ── Mettre à jour la photo de profil ──────────────────────────────────────
  updateAvatar: candidateProcedure
    .input(z.object({
      avatarUrl: storedUploadUrlSchema,
      portraitVerificationToken: portraitVerificationTokenSchema,
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const proof = verifyPortraitProof(input.portraitVerificationToken, ctx.candidate.email, input.avatarUrl);
      const {
        PASSPORT_PHOTO_DEPOSITED_REASON,
        isPassportPhotoRequestReason,
        requiresPassportPhotoUpload,
      } = await import("../../shared/passportPhotoRequirement");
      const replacesPassportRequest = isPassportPhotoRequestReason(ctx.candidate.avatarVerificationReason)
        || requiresPassportPhotoUpload({
          dossierStatus: ctx.candidate.dossierStatus,
          hasAgencyDossier: isActivatedStatus(ctx.candidate.dossierStatus),
          visaType: ctx.candidate.visaType,
          avatarVerificationReason: ctx.candidate.avatarVerificationReason,
        });

      await db.update(candidates)
        .set({
          avatarUrl: input.avatarUrl,
          avatarVerificationStatus: "verified",
          avatarVerificationMethod: proof.captureMethod,
          // Remplace automatiquement la photo de profil pour les dossiers actifs / demandes passeport.
          avatarVerificationReason: replacesPassportRequest
            ? PASSPORT_PHOTO_DEPOSITED_REASON
            : "Portrait humain vérifié avant enregistrement.",
          avatarFaceCount: 1,
          avatarVerifiedAt: new Date(),
        })
        .where(eq(candidates.id, ctx.candidate.id));

      if (replacesPassportRequest) {
        // Ferme la boucle demande admin → dépôt : notifications / messages « photo passeport » ne restent plus « À lire ».
        const unreadPassportNotifications = await db
          .select({ id: clientNotifications.id })
          .from(clientNotifications)
          .where(and(
            eq(clientNotifications.candidateId, ctx.candidate.id),
            eq(clientNotifications.type, "passport_photo_request"),
            eq(clientNotifications.isRead, false),
          ));
        const notificationIds = unreadPassportNotifications.map((row) => row.id);
        if (notificationIds.length > 0) {
          await db.update(clientNotifications)
            .set({ isRead: true })
            .where(and(
              eq(clientNotifications.candidateId, ctx.candidate.id),
              inArray(clientNotifications.id, notificationIds),
            ));
          await db.update(candidateMessages)
            .set({ isRead: true })
            .where(and(
              eq(candidateMessages.candidateId, ctx.candidate.id),
              inArray(candidateMessages.notificationId, notificationIds),
            ));
        }
        try {
          await notifyAdmins({
            type: "new_document",
            title: "Photo type passeport déposée",
            message: `${ctx.candidate.fullName} (${ctx.candidate.email}) a déposé sa photo type passeport.`,
            relatedId: String(ctx.candidate.id),
            targetAdminType: "accompagnement",
          });
        } catch (err) {
          console.warn("[updateAvatar] notifyAdmins passport deposit failed:", err);
        }
      }

      return {
        success: true,
        avatarUrl: input.avatarUrl,
        avatarVerificationStatus: "verified" as const,
        passportPhotoDeposited: replacesPassportRequest,
      };
    }),

  // ── Enregistrer un document après upload S3 ───────────────────────────────
  saveDocument: candidateProcedure
    .input(
      z.object({
        fileType: z.enum([
          "cv", "passeport", "diplome", "releve_notes", "photo",
          "justificatif_domicile", "extrait_naissance", "casier_judiciaire", "justificatif_paiement", "document_remis_main_propre", "autre",
        ]),
        fileName: z.string().max(255),
        fileUrl: storedUploadUrlSchema,
        fileKey: z.string().max(512),
        fileSizeBytes: z.number().int().min(0).optional(),
        mimeType: z.string().max(100).optional(),
        correctionComment: z.string().trim().min(3).max(1000).optional(),
        replacesFileId: z.number().int().positive().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await assertEvaluationCompleted(ctx.candidate);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      if (input.replacesFileId) {
        const [replaced] = await db.select({ id: candidateFiles.id, status: candidateFiles.status, fileType: candidateFiles.fileType })
          .from(candidateFiles)
          .where(and(eq(candidateFiles.id, input.replacesFileId), eq(candidateFiles.candidateId, ctx.candidate.id)))
          .limit(1);
        if (!replaced || replaced.status !== "rejected") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Seul un document rejeté de votre dossier peut être remplacé." });
        }
        if (replaced.fileType !== input.fileType) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Le type de la nouvelle pièce doit correspondre au document à remplacer." });
        }
      }

      const insertResult = await db.insert(candidateFiles).values({
        candidateId: ctx.candidate.id,
        fileType: input.fileType,
        fileName: input.fileName,
        fileUrl: input.fileUrl,
        fileKey: input.fileKey,
        fileSizeBytes: input.fileSizeBytes ?? null,
        mimeType: input.mimeType ?? null,
        status: "uploaded",
        correctionComment: input.correctionComment ?? null,
        replacesFileId: input.replacesFileId ?? null,
      });

      const documentId = Number((insertResult as any)[0]?.insertId || 0);

      // Si le dossier est encore "nouveau", passer à "documents"
      if (ctx.candidate.dossierStatus === "nouveau") {
        await db.update(candidates)
          .set({ dossierStatus: "evaluation" })
          .where(eq(candidates.id, ctx.candidate.id));
      }

      // Automatisation : miroir vers case_documents si un dossier opérationnel existe déjà.
      // Ne crée pas de dossier ; n’échoue jamais le dépôt candidat en cas d’écart de sync.
      if (documentId > 0) {
        try {
          await publishCandidateFilesToCase(db, {
            candidateId: ctx.candidate.id,
            fileIds: [documentId],
            actorRole: "candidate",
          });
        } catch (error) {
          console.warn(
            "[candidate.saveDocument] sync case_documents:",
            error instanceof Error ? error.message.slice(0, 300) : error,
          );
        }
      }

      return { success: true, documentId };
    }),

  // ── Supprimer une pièce récente non validée ─────────────────────────────────
  deleteDocument: candidateProcedure
    .input(z.object({ fileId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [document] = await db.select({ id: candidateFiles.id, status: candidateFiles.status })
        .from(candidateFiles)
        .where(and(eq(candidateFiles.id, input.fileId), eq(candidateFiles.candidateId, ctx.candidate.id)))
        .limit(1);
      if (!document) throw new TRPCError({ code: "NOT_FOUND", message: "Document introuvable ou non autorisé." });
      if (document.status === "verified") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Un document validé ne peut pas être supprimé depuis votre espace." });
      }
      await db.delete(candidateFiles).where(and(eq(candidateFiles.id, input.fileId), eq(candidateFiles.candidateId, ctx.candidate.id)));
      return { success: true };
    }),

  // ── Commentaires et historique de révision de passeport ───────────────────
  getPassportAnnotationHistory: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const candidate = ctx.candidate as Candidate;
    const documents = await db.select().from(clientDocuments)
      .where(and(eq(clientDocuments.candidateEmail, candidate.email), eq(clientDocuments.documentType, "passport")))
      .orderBy(desc(clientDocuments.updatedAt))
      .limit(20);

    return documents.map((document) => {
      const analysis = document.readabilityIssues && typeof document.readabilityIssues === "object"
        ? document.readabilityIssues as Record<string, unknown>
        : {};
      return {
        id: document.id,
        documentName: document.documentName,
        status: document.verificationStatus,
        score: document.readabilityScore,
        annotations: analysis.adminAnnotations ?? {},
        history: Array.isArray(analysis.annotationHistory) ? analysis.annotationHistory : [],
        comment: document.verificationComment,
      };
    });
  }),

  replyToPassportMarker: candidateProcedure
    .input(z.object({ documentId: z.number().int().positive(), markerId: z.string().min(1).max(120), message: z.string().min(3).max(600) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const candidate = ctx.candidate as Candidate;
      const [document] = await db.select().from(clientDocuments)
        .where(and(eq(clientDocuments.id, input.documentId), eq(clientDocuments.candidateEmail, candidate.email)))
        .limit(1);
      if (!document) throw new TRPCError({ code: "NOT_FOUND", message: "Document introuvable" });

      const analysis = document.readabilityIssues && typeof document.readabilityIssues === "object"
        ? document.readabilityIssues as Record<string, unknown>
        : {};
      const history = Array.isArray(analysis.annotationHistory) ? analysis.annotationHistory : [];
      await db.update(clientDocuments).set({
        readabilityIssues: {
          ...analysis,
          annotationHistory: [...history, {
            markerId: input.markerId,
            message: input.message.trim(),
            author: candidate.fullName || candidate.email,
            role: "candidate",
            createdAt: new Date().toISOString(),
          }],
        },
      }).where(eq(clientDocuments.id, input.documentId));
      await alertStaffOfClientAction({ kind: "passport_reply", candidateId: candidate.id, fullName: candidate.fullName, detail: `« ${input.message.trim().slice(0, 140)} »` });
      return { success: true };
    }),

  // ── Actions en attente ──────────────────────────────────────────────────────
  getPendingActions: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const actions: any[] = [];

    // Vérifier le statut du dossier
    const candidate = ctx.candidate;

    // Action 1: Paiement en attente (statut documents)
    if (candidate.dossierStatus === "documents") {
      actions.push({
        id: "payment-pending",
        type: "payment",
        title: "Paiement obligatoire",
        description: "Veuillez effectuer le paiement des frais d'ouverture, dont le montant vous a été confirmé par votre conseiller, pour finaliser votre dossier.",
        urgency: "high",
        action: {
          label: "Payer maintenant",
          href: "/mon-dossier",
        },
      });
    }

    // Action 2: Documents manquants (statut traitement)
    if (candidate.dossierStatus === "traitement") {
      actions.push({
        id: "documents-pending",
        type: "documents",
        title: "Documents à soumettre",
        description: "Veuillez soumettre vos documents originaux ou une version numérisée professionnelle.",
        urgency: "high",
        action: {
          label: "Soumettre les documents",
          href: "/submit-documents",
        },
      });
    }

    // Action 3: Évaluation en attente (statut evaluation)
    if (candidate.dossierStatus === "evaluation") {
      actions.push({
        id: "evaluation-pending",
        type: "evaluation",
        title: "Évaluation en cours",
        description: "Notre équipe analyse votre profil. Votre bilan vous sera envoyé après relecture par un conseiller (objectif indicatif : 48 heures ouvrées).",
        urgency: "medium",
        action: {
          label: "Consulter mon dossier",
          href: "/mon-dossier",
        },
      });
    }

    return actions;
  }),

  // ── Messagerie : lire les messages ────────────────────────────────────────
  getDocumentClarifications: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const requests = await db.select({
      id: documentClarificationRequests.id,
      documentLabel: documentClarificationRequests.documentLabel,
      status: documentClarificationRequests.status,
      requestMessage: documentClarificationRequests.requestMessage,
      responseMessage: documentClarificationRequests.responseMessage,
      createdAt: documentClarificationRequests.createdAt,
      answeredAt: documentClarificationRequests.answeredAt,
      uploadedCandidateFileId: documentClarificationRequests.uploadedCandidateFileId,
      uploadedAt: documentClarificationRequests.uploadedAt,
    }).from(documentClarificationRequests)
      .where(eq(documentClarificationRequests.candidateId, ctx.candidate.id))
      .orderBy(desc(documentClarificationRequests.createdAt))
      .limit(100);
    const requestIds = requests.map((request) => request.id);
    const events = requestIds.length
      ? await db.select().from(documentClarificationEvents)
        .where(and(
          eq(documentClarificationEvents.candidateId, ctx.candidate.id),
          inArray(documentClarificationEvents.clarificationRequestId, requestIds),
        ))
        .orderBy(asc(documentClarificationEvents.createdAt))
        .limit(1000)
      : [];
    return requests.map((request) => ({
      ...request,
      // L’échéance reste une donnée de pilotage interne. Seuls les échanges
      // explicitement autorisés sont retournés dans l’historique candidat.
      history: buildDocumentClarificationHistory(request, events),
      hasSubmittedDocument: Boolean(request.uploadedCandidateFileId),
      canUpload: request.status === "answered" && !request.uploadedCandidateFileId,
    }));
  }),

  requestDocumentClarification: candidateProcedure
    .input(z.object({
      documentLabel: z.string().trim().min(2).max(180),
      details: z.string().trim().max(1_500).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      await assertEvaluationCompleted(ctx.candidate);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const documentLabel = input.documentLabel.replace(/\s+/g, " ").trim();
      const details = input.details?.replace(/\s+/g, " ").trim();
      const requestMessage = details || "Pouvez-vous préciser ce qui est attendu pour cette pièce ?";
      // Objectif interne par défaut, modifiable par un conseiller. Il n’est pas
      // communiqué comme une promesse au candidat et n’entraîne aucune relance automatique.
      const dueAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const [created] = await db.insert(documentClarificationRequests).values({
        candidateId: ctx.candidate.id,
        documentLabel,
        requestMessage,
        status: "pending",
        dueAt,
      });
      const requestId = Number((created as any).insertId || 0);
      const [message] = await db.insert(candidateMessages).values({
        candidateId: ctx.candidate.id,
        senderRole: "candidate",
        content: `Clarification demandée — pièce : ${documentLabel}\n\n${requestMessage}`,
        isRead: false,
      });
      const candidateMessageId = Number((message as any).insertId || 0);
      if (requestId && candidateMessageId) {
        await db.update(documentClarificationRequests).set({ candidateMessageId }).where(eq(documentClarificationRequests.id, requestId));
        await db.insert(documentClarificationEvents).values({
          clarificationRequestId: requestId,
          candidateId: ctx.candidate.id,
          actorRole: "candidate",
          eventType: "request_created",
          message: requestMessage,
          candidateMessageId,
        });
      }
      await alertStaffOfClientAction({ kind: "clarification", candidateId: ctx.candidate.id, fullName: ctx.candidate.fullName, detail: `${documentLabel} : ${requestMessage}` });
      return { success: true, requestId: requestId || null };
    }),

  getMessages: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const msgs = await db
      .select()
      .from(candidateMessages)
      .where(eq(candidateMessages.candidateId, ctx.candidate.id))
      .orderBy(candidateMessages.createdAt);

    // Marquer les messages du conseiller comme lus
    await db
      .update(candidateMessages)
      .set({ isRead: true })
      .where(
        and(
          eq(candidateMessages.candidateId, ctx.candidate.id),
          eq(candidateMessages.senderRole, "advisor")
        )
      );

    // Messages vides ou de test de l'équipe : masqués côté candidat (jamais supprimés, l'équipe les voit toujours).
    const hiddenMessageIds = await loadHiddenMessageIds(db, ctx.candidate.id);
    const readableMsgs = msgs.filter((message) => !hiddenMessageIds.has(message.id) && (Boolean(message.attachmentUrl) || message.senderRole === "candidate" || !isJunkMessage(message.content)));
    const messagesWithSignedAttachments = await Promise.all(readableMsgs.map(async (message) => {
      if (!message.attachmentUrl) return message;
      const key = message.attachmentUrl.replace(/^\/manus-storage\//, "");
      try {
        return { ...message, attachmentSignedUrl: await storageGetSignedUrl(key) };
      } catch {
        return { ...message, attachmentSignedUrl: null };
      }
    }));

    // Dossier concerné par chaque message (messagerie par dossier) ; null = message général.
    const dossierTags = await loadCandidateMessageDossiers(db, ctx.candidate.id);
    return messagesWithSignedAttachments.map((message) => ({ ...message, dossierRef: dossierTags.get(message.id) ?? null }));
  }),

  /** Dossiers que le candidat peut choisir comme sujet d'un message (aucun si un seul dossier : le sélecteur reste masqué). */
  messageDossiers: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    return candidateMessageDossierOptions(db, { id: ctx.candidate.id, email: ctx.candidate.email });
  }),

  // ── Messagerie : envoyer un message ───────────────────────────────────────
  sendMessage: candidateProcedure
    .input(z.object({
      content: z.string().max(2000),
      /** Dossier concerné (numéro affiché dans l'espace) ; absent = message général. */
      dossierRef: z.string().trim().max(64).nullish(),
      attachment: z.object({
        dataUrl: z.string().max(8_000_000),
        fileName: z.string().min(1).max(255),
        mimeType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
        sizeBytes: z.number().int().positive().max(5 * 1024 * 1024),
      }).optional(),
    }).refine((input) => input.content.trim().length > 0 || Boolean(input.attachment), {
      message: "Ajoutez un message ou une pièce jointe.",
      path: ["content"],
    }).refine((input) => input.content.trim().length === 0 || messageContentError(input.content) === null, {
      message: "Ce message ne contient pas de texte lisible : reformulez votre demande avec des mots.",
      path: ["content"],
    }))
    .mutation(async ({ ctx, input }) => {
      // Plafond avant toute écriture : chaque message alerte l'administration ; sans limite, un compte pouvait la submerger.
      candidateMessageGuard.assertAllowed((ctx as any)?.req, ctx.candidate.email);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      let attachment: { url: string; name: string; mimeType: string; sizeBytes: number } | undefined;
      if (input.attachment) {
        const match = input.attachment.dataUrl.match(/^data:([^;,]+);base64,(.+)$/);
        if (!match || match[1] !== input.attachment.mimeType) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Format de pièce jointe invalide." });
        }
        const buffer = Buffer.from(match[2], "base64");
        if (!buffer.length || buffer.length > 5 * 1024 * 1024 || buffer.length !== input.attachment.sizeBytes) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "La pièce jointe doit peser au maximum 5 Mo." });
        }
        const safeName = input.attachment.fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-180) || "piece-jointe";
        const stored = await storagePut(
          `candidate-messages/${ctx.candidate.id}/${Date.now()}-${safeName}`,
          buffer,
          input.attachment.mimeType,
        );
        attachment = {
          url: stored.url,
          name: input.attachment.fileName,
          mimeType: input.attachment.mimeType,
          sizeBytes: buffer.length,
        };
      }

      // Un candidat ne rattache un message qu'à l'un de SES dossiers.
      const requestedRef = normalizeDossierRef(input.dossierRef);
      if (input.dossierRef && !requestedRef) throw new TRPCError({ code: "BAD_REQUEST", message: "Dossier inconnu." });
      if (requestedRef) {
        const options = await candidateMessageDossierOptions(db, { id: ctx.candidate.id, email: ctx.candidate.email });
        if (!options.some((option) => option.ref === requestedRef)) throw new TRPCError({ code: "BAD_REQUEST", message: "Ce dossier n’est pas rattaché à votre compte." });
      }

      const insertResult = await db.insert(candidateMessages).values({
        candidateId: ctx.candidate.id,
        senderRole: "candidate",
        content: input.content.trim() || "Pièce jointe envoyée.",
        attachmentUrl: attachment?.url,
        attachmentName: attachment?.name,
        attachmentMimeType: attachment?.mimeType,
        attachmentSizeBytes: attachment?.sizeBytes,
        isRead: false,
      });
      if (requestedRef) {
        try {
          await tagCandidateMessage(db, { messageId: Number((insertResult as any)?.[0]?.insertId || 0), candidateId: ctx.candidate.id, dossierRef: requestedRef });
        } catch (error) {
          console.warn("[CandidateMessages] dossier tag skipped", { candidateId: ctx.candidate.id, error });
        }
      }

      // La cloche de l'administration signale le message (avant : invisible tant que la messagerie du dossier n'était pas ouverte).
      // + e-mail à la boîte de l'équipe (un par fenêtre de 10 minutes et par client) ; ne fait jamais échouer l'envoi.
      await alertStaffOfCandidateMessage({ candidateId: ctx.candidate.id, fullName: ctx.candidate.fullName, content: requestedRef ? `[Dossier ${requestedRef}] ${input.content}` : input.content, hasAttachment: Boolean(attachment) });

      return { success: true, attachment, dossierRef: requestedRef };
    }),

  // ── Nombre de messages non lus ────────────────────────────────────────────
  unreadCount: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { count: 0 };

    const msgs = await db
      .select({ id: candidateMessages.id })
      .from(candidateMessages)
      .where(
        and(
          eq(candidateMessages.candidateId, ctx.candidate.id),
          eq(candidateMessages.senderRole, "advisor"),
          eq(candidateMessages.isRead, false)
        )
      );

    return { count: msgs.length };
  }),


  // ── Vérification email par OTP ────────────────────────────────────────────
  verifyEmailLink: publicProcedure
    .input(z.object({ token: z.string().min(10) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const rows = await db.select().from(candidates).where(eq(candidates.verificationToken, hashVerificationToken(input.token))).limit(1);
      if (!rows.length) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Ce lien n’est plus valable : un lien plus récent a peut-être été envoyé. Ouvrez le dernier e-mail reçu, ou saisissez votre adresse ci-dessous pour recevoir un nouveau lien." });
      }
      const candidate = rows[0];
      if (candidate.emailVerified) {
        const token = signCandidateToken(candidate.id);
        return { success: true, token, candidate: activationCandidatePayload(candidate), message: "Email déjà vérifié." };
      }
      if (!candidate.verificationExpiresAt || new Date() > candidate.verificationExpiresAt) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Ce lien a expiré (24 heures). Votre compte existe déjà : saisissez votre adresse ci-dessous pour recevoir un nouveau lien d’activation." });
      }
      await finalizeEmailVerification(db, candidate);
      const token = signCandidateToken(candidate.id);
      return { success: true, token, candidate: activationCandidatePayload(candidate), message: "Email vérifié avec succès. Bienvenue !" };
    }),

  verifyEmail: publicProcedure
    .input(z.object({ candidateId: z.number().int().positive(), otp: z.string().length(6) }))
    .mutation(async ({ input }) => {
      // Code à 6 chiffres et `candidateId` séquentiel : sans plafond de tentatives, la force brute était triviale.
      const attempt = otpVerifyLimiter.check(`verify:${input.candidateId}`);
      if (!attempt.allowed) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: `Trop de tentatives. Réessayez dans ${Math.ceil((attempt as { retryAfterSeconds: number }).retryAfterSeconds / 60)} minute(s).` });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const rows = await db.select().from(candidates).where(eq(candidates.id, input.candidateId)).limit(1);
      if (!rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "Compte introuvable." });
      const candidate = rows[0];
      if (candidate.emailVerified) {
        // Jamais de jeton de session ici : le code n'est pas contrôlé pour un compte déjà vérifié, donc renvoyer
        // un jeton donnait la session de n'importe quel candidat (identifiant séquentiel, code quelconque).
        return { success: true, alreadyVerified: true, message: "Email déjà vérifié. Connectez-vous avec votre mot de passe." };
      }
      if (!candidate.emailOtp || candidate.emailOtp !== input.otp) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Code incorrect. Vérifiez votre email et réessayez." });
      }
      if (!candidate.emailOtpExpiresAt || new Date() > candidate.emailOtpExpiresAt) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Ce code a expiré. Demandez un nouveau code." });
      }
      await db.update(candidates).set({ emailVerified: true, emailOtp: null, emailOtpExpiresAt: null }).where(eq(candidates.id, input.candidateId));
      await db.insert(candidateMessages).values({
        candidateId: input.candidateId,
        senderRole: "advisor",
        content: `Bienvenue ${candidate.fullName} ! 🎉 Votre compte 3M TRAVEL AGENCY est activé. Notre équipe vous contactera prochainement.`,
        isRead: false,
      });
      try { await sendWelcomeEmail(candidate.email, candidate.fullName, primaryDestinationOf(candidate)); } catch {}
      void deliverCountryFormsForCandidateSafely(db, candidate);
      const token = signCandidateToken(input.candidateId);
      return { success: true, token, message: "Email vérifié avec succès. Bienvenue !" };
    }),

  resendOtp: publicProcedure
    .input(z.object({ candidateId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const perAccount = otpResendLimiter.check(`resend:${input.candidateId}`);
      const client = clientKeyOf(ctx?.req as any);
      const perClient = client ? otpResendClientLimiter.check(client) : ({ allowed: true } as const);
      if (!perAccount.allowed || !perClient.allowed) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Trop de demandes de code. Réessayez dans quelques minutes." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const rows = await db.select().from(candidates).where(eq(candidates.id, input.candidateId)).limit(1);
      if (!rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "Compte introuvable." });
      const candidate = rows[0];
      if (candidate.emailVerified) return { success: true };
      const otp = String(randomInt(100000, 1000000));
      const otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
      await db.update(candidates).set({ emailOtp: otp, emailOtpExpiresAt: otpExpiresAt }).where(eq(candidates.id, input.candidateId));
      try { await sendVerificationOtp(candidate.email, candidate.fullName, otp); } catch {}
      return { success: true, message: "Nouveau code envoyé à votre adresse email." };
    }),

  requestPasswordReset: publicProcedure
    .input(z.object({ email: z.string().trim().toLowerCase().email().max(320) }))
    .mutation(async ({ input, ctx }) => {
      // Plafond indépendant de l'existence du compte (clé = adresse saisie) : pas d'énumération, mais plus
      // d'envois en rafale vers la boîte d'un tiers.
      const perEmail = passwordResetEmailLimiter.check(input.email.trim().toLowerCase());
      const client = clientKeyOf(ctx?.req as any);
      const perClient = client ? passwordResetClientLimiter.check(client) : ({ allowed: true } as const);
      if (!perEmail.allowed || !perClient.allowed) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Trop de demandes de réinitialisation. Réessayez dans quelques minutes." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // Réponse identique pour un compte inconnu ou archivé : on ne révèle rien et aucun lien n'est émis.
      const rows = await db.select().from(candidates).where(and(eq(candidates.email, input.email), isNull(candidates.deletedAt))).limit(1);
      if (!rows.length) return { success: true, message: "Si cet email existe, un lien a été envoyé." };
      const candidate = rows[0];
      const { rawToken, tokenHash } = issuePasswordResetToken();
      const resetExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await db.update(candidates).set({ passwordResetToken: tokenHash, passwordResetExpiresAt: resetExpiresAt }).where(eq(candidates.id, candidate.id));
      try {
        await sendPasswordResetEmail(candidate.email, candidate.fullName, rawToken);
      } catch (error) {
        console.error("[CandidatePasswordReset] Email send failed:", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Le lien n’a pas pu être envoyé. Veuillez réessayer." });
      }
      return { success: true, message: "Si cet email existe, un lien a été envoyé." };
    }),

  /** Le candidat choisit son propre mot de passe (obligatoire après un mot de passe provisoire donné par l'agence). */
  changePassword: candidateProcedure
    .input(z.object({ currentPassword: z.string().min(1).max(128), newPassword: z.string().min(8).max(128) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { candidatePasswordError } = await import("../../shared/candidatePasswordPolicy");
      const policyError = candidatePasswordError(input.newPassword);
      if (policyError) throw new TRPCError({ code: "BAD_REQUEST", message: policyError });
      const candidate = ctx.candidate;
      if (!candidate.passwordHash || !(await bcrypt.compare(input.currentPassword, candidate.passwordHash))) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Le mot de passe actuel est incorrect." });
      }
      if (input.currentPassword === input.newPassword) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Choisissez un mot de passe différent du mot de passe actuel." });
      }
      const passwordHash = await bcrypt.hash(input.newPassword, 12);
      await db.update(candidates).set({ passwordHash, passwordResetToken: null, passwordResetExpiresAt: null }).where(eq(candidates.id, candidate.id));
      const { clearPasswordChangeRequirement } = await import("../services/candidatePasswordReset");
      await clearPasswordChangeRequirement(db, candidate.id).catch(() => undefined);
      return { success: true };
    }),

  resetPassword: publicProcedure
    .input(z.object({ token: z.string().min(10), newPassword: z.string().min(8) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      if (!/[A-Z]/.test(input.newPassword) || !/[0-9]/.test(input.newPassword)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Le mot de passe doit contenir une majuscule et un chiffre." });
      }

      const tokenHash = hashPasswordResetToken(input.token);
      let rows = await db.select().from(candidates).where(eq(candidates.passwordResetToken, tokenHash)).limit(1);
      // Compatibilité de courte durée avec les liens émis avant le stockage haché.
      if (!rows.length) {
        rows = await db.select().from(candidates).where(eq(candidates.passwordResetToken, input.token)).limit(1);
      }
      if (!rows.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Lien invalide ou expiré." });
      const candidate = rows[0];
      if (!candidate.passwordResetExpiresAt || new Date() > candidate.passwordResetExpiresAt) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Ce lien a expiré. Veuillez faire une nouvelle demande." });
      }
      const passwordHash = await bcrypt.hash(input.newPassword, 12);
      await db.update(candidates).set({ passwordHash, passwordResetToken: null, passwordResetExpiresAt: null }).where(eq(candidates.id, candidate.id));
      const { clearPasswordChangeRequirement } = await import("../services/candidatePasswordReset");
      await clearPasswordChangeRequirement(db, candidate.id).catch(() => undefined);
      return { success: true, message: "Mot de passe réinitialisé avec succès." };
    }),

  // ── Étapes du dossier (statique) ──────────────────────────────────────────
  getDossierSteps: publicProcedure.query(() => {
    return DOSSIER_STEPS;
  }),

  // ── Protocole d'Accord — Signature numérique ──────────────────────────────
  signAgreementProtocol: candidateProcedure
    .input(
      z.object({
        dossierNumber: z.string().max(50),
        signatureName: z.string().min(2, "Le nom est requis").max(255),
        /** Signature manuscrite dessinée dans l’espace client — obligatoire pour le Protocole N°01. */
        signatureDataUrl: z.string().min(80, "La signature manuscrite est requise").max(500000),
        ipAddress: z.string().max(45).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const forwarded = (ctx as { req?: { headers?: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } } })?.req;
      const headerIp = forwarded?.headers?.["x-forwarded-for"];
      const rawIp = input.ipAddress
        || (typeof headerIp === "string" ? headerIp : Array.isArray(headerIp) ? headerIp[0] : undefined)
        || forwarded?.socket?.remoteAddress
        || "unknown";
      const ipAddress = String(rawIp).split(",")[0].trim().slice(0, 64);

      const base64Data = input.signatureDataUrl.includes(",")
        ? input.signatureDataUrl.split(",")[1]
        : input.signatureDataUrl;
      let signaturePngBytes: Buffer;
      try {
        signaturePngBytes = Buffer.from(base64Data, "base64");
        if (signaturePngBytes.length < 40) {
          throw new Error("signature trop courte");
        }
      } catch {
        throw new TRPCError({ code: "BAD_REQUEST", message: "La signature manuscrite est invalide. Redessinez-la puis soumettez à nouveau." });
      }

      const agencyDossierId = parseAgencyDossierReference(input.dossierNumber);
      if (agencyDossierId) {
        const dossierNumber = `3M-AGN-${String(agencyDossierId).padStart(4, "0")}`;
        const [dossier] = await db
          .select()
          .from(agencyDossiers)
          .where(and(
            eq(agencyDossiers.id, agencyDossierId),
            sql`LOWER(${agencyDossiers.email}) = LOWER(${ctx.candidate.email})`,
            isNull(agencyDossiers.deletedAt),
          ))
          .limit(1);
        if (!dossier) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier non trouvé" });
        if (dossier.initialPaymentStatus !== "paid") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le protocole ne peut être signé qu’après confirmation du paiement." });
        }
        const already = await loadAgencyAgreementSignature(db, dossier.id);
        if (already) throw new TRPCError({ code: "BAD_REQUEST", message: "Ce protocole a déjà été signé." });

        let signatureImageUrl: string | undefined;
        try {
          const uploadResult = await storagePut(
            `signatures/${dossierNumber}-${Date.now()}.png`,
            signaturePngBytes,
            "image/png",
          );
          signatureImageUrl = uploadResult.url;
        } catch (err) {
          console.warn("[Agreement agency] Signature image upload failed:", err);
        }

        const signedAtDate = new Date();
        const now = Math.floor(signedAtDate.getTime() / 1000);
        const empreinteSha = createHash("sha256")
          .update(`${dossierNumber}|${dossier.email}|${input.signatureName}|${now}|${ipAddress}`)
          .digest("hex")
          .slice(0, 24);

        const { buildProtocolOneRichText } = await import("../../shared/agreementProtocolCountryTemplates");
        const { createAgreementProtocolOnePdf } = await import("../agreementProtocolPdfService");
        const { buildSignedAgreementEmail } = await import("../services/signedAgreementEmail");
        const { AGREEMENT_PROTOCOL_VERSION } = await import("../../shared/agreementProtocolContent");

        const protocolVariables = {
          clientNomComplet: dossier.fullName,
          dossierRef: dossierNumber,
          destinationProjet: dossier.destination || "Non spécifiée",
          clientTelephoneWhatsapp: dossier.phone || undefined,
          clientEmail: dossier.email,
          modePaiement: "Paiement en agence",
          dateHeurePaiement: (dossier.depositDate || dossier.updatedAt)
            ? new Date(dossier.depositDate || dossier.updatedAt).toLocaleString("fr-FR", { timeZone: "Africa/Douala" })
            : "Non renseignée",
          conseillerEmail: dossier.assignedToAdmin || dossier.createdByAdmin || "conseiller@3mtravelagency.com",
          empreinteSha,
          clientIpAddress: ipAddress,
          dateDuJour: signedAtDate.toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" }),
        };
        // L'exemplaire signé reproduit le texte réellement envoyé au candidat (celui modifié par l'administrateur, s'il l'a été).
        const { readProtocolDraft: readSentProtocol } = await import("../services/documentDrafts");
        const { tryIssueVerificationCode } = await import("../services/documentVerification");
        const sentProtocol = await readSentProtocol(db, { source: "agency", id: dossier.id }).catch(() => null);
        const protocolText = sentProtocol?.content ?? buildProtocolOneRichText(protocolVariables, dossier.destination, dossier.visaType);
        const signedVerification = await tryIssueVerificationCode(db, { kind: "protocol_signed", dossierNumber, holderName: dossier.fullName });
        const protocolPdf = await createAgreementProtocolOnePdf({
          dossierNumber,
          fullName: dossier.fullName,
          destination: dossier.destination,
          visaType: dossier.visaType,
          variables: protocolVariables,
          verification: signedVerification,
          content: protocolText,
          signature: {
            name: input.signatureName.trim(),
            pngBytes: signaturePngBytes,
            signedAt: signedAtDate,
            ipAddress,
          },
        });

        // Persistance hors statut dossier (agency_settings + document) — aucun rewrite de status.
        await saveAgencyAgreementSignature(db, {
          dossierId: dossier.id,
          dossierNumber,
          signedAt: signedAtDate.toISOString(),
          signatureName: input.signatureName.trim(),
          ipAddress,
          empreinteSha,
          pdfUrl: protocolPdf.url,
          candidateEmail: dossier.email,
        });

        const protocolFileName = `Protocole-accord-01-signe-${dossierNumber}.pdf`;
        try {
          await db.insert(agencyDossierDocuments).values({
            dossierId: dossier.id,
            documentType: "protocole_accord",
            documentName: protocolFileName,
            documentUrl: protocolPdf.url,
            fileSize: protocolPdf.bytes.length,
            source: "candidate_upload",
            uploadedBy: "signature-espace-client",
            verificationStatus: "verified",
            verificationComment: `PDF signé du Protocole ${AGREEMENT_PROTOCOL_VERSION} (espace client). Empreinte ${empreinteSha}.`,
          });
        } catch (err) {
          console.warn("[Agreement agency] Signed PDF archive failed:", err);
        }

        try {
          await db.insert(paymentAuditLogs).values({
            adminName: "signature-espace-client",
            adminEmail: dossier.email,
            action: "agency_agreement_signed",
            paymentId: dossier.id,
            candidateEmail: dossier.email,
            amount: "",
            details: `Protocole N°01 signé pour ${dossierNumber}. Empreinte ${empreinteSha}.`,
          });
        } catch {
          // audit best-effort
        }

        const siteUrl = process.env.SITE_URL || "https://www.3mtravelagency.com";
        const emailPayload = buildSignedAgreementEmail({
          fullName: dossier.fullName,
          dossierNumber,
          signatureName: input.signatureName.trim(),
          signedAt: signedAtDate,
          siteUrl,
          protocolFileName,
          signatureImageUrl,
        });

        let emailSent = false;
        try {
          await sendGenericEmail({
            to: dossier.email,
            subject: emailPayload.subject,
            html: emailPayload.html,
            attachments: [{ filename: protocolFileName, content: protocolPdf.bytes, contentType: "application/pdf" }],
          });
          emailSent = true;
        } catch (err) {
          console.warn("[Agreement agency] Signed protocol email failed:", err);
        }
        await saveAgreementSignedEmailStatus(db, "agency", dossier.id, emailSent).catch((statusErr) => console.warn("[Agreement agency] email status not saved:", statusErr));

        // WhatsApp « au mieux » — n’écrit pas agency_dossiers.status.
        let whatsappSent = false;
        try {
          const wa = await notifyAgreementSignedWhatsApp({
            phone: dossier.phone || ctx.candidate.phone || null,
            candidateName: dossier.fullName,
            dossierNumber,
            emailSent,
          });
          whatsappSent = wa.sent;
          if (wa.sent) {
            try {
              await db.insert(paymentAuditLogs).values({
                adminName: "signature-espace-client",
                adminEmail: dossier.email,
                action: "agreement_signed_whatsapp",
                paymentId: dossier.id,
                candidateEmail: dossier.email,
                amount: "",
                details: `WhatsApp confirmation protocole signé pour ${dossierNumber}${wa.phoneE164 ? ` → ${wa.phoneE164}` : ""}.`,
              });
            } catch {
              // audit best-effort
            }
          }
        } catch (waErr) {
          console.warn("[Agreement agency] Signed protocol WhatsApp skipped:", waErr);
        }

        try {
          await notifyAdmins({
            type: "new_document",
            title: "Protocole d’accord signé (agence)",
            message: `${dossier.fullName} a signé le protocole N°01 (${dossierNumber}).${emailSent ? "" : " L’e-mail avec l’exemplaire signé n’a pas pu partir : transmettez-le au client."}`,
            relatedId: dossierNumber,
          });
        } catch {
          // notification admin optionnelle
        }

        return {
          success: true,
          emailSent,
          whatsappSent,
          signedPdfUrl: protocolPdf.url,
          message: emailSent
            ? "Protocole d’accord signé. Un exemplaire PDF signé vous a été envoyé par e-mail."
            : "Protocole d’accord signé et archivé. L’e-mail n’a pas pu être envoyé pour le moment ; le PDF reste disponible dans vos documents.",
        };
      }

      const appRows = await db
        .select()
        .from(applications)
        .where(
          and(
            eq(applications.dossierNumber, input.dossierNumber),
            or(
              eq(applications.candidateId, ctx.candidate.id),
              sql`LOWER(${applications.email}) = LOWER(${ctx.candidate.email})`
            )
          )
        )
        .limit(1);

      if (!appRows || appRows.length === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Dossier non trouvé" });
      }
      const application = appRows[0];
      if (application.agreementSigned) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Ce protocole a déjà été signé." });
      }
      if (application.paymentStatus !== "SUCCESS") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le protocole ne peut être signé qu’après confirmation du paiement." });
      }

      let signatureImageUrl: string | undefined;
      try {
        const uploadResult = await storagePut(
          `signatures/${input.dossierNumber}-${Date.now()}.png`,
          signaturePngBytes,
          "image/png",
        );
        signatureImageUrl = uploadResult.url;
      } catch (err) {
        console.warn("[Agreement] Signature image upload failed:", err);
      }

      const signedAtDate = new Date();
      const now = Math.floor(signedAtDate.getTime() / 1000);
      const empreinteSha = createHash("sha256")
        .update(`${application.dossierNumber}|${application.email}|${input.signatureName}|${now}|${ipAddress}`)
        .digest("hex")
        .slice(0, 24);

      const { buildProtocolOneRichText } = await import("../../shared/agreementProtocolCountryTemplates");
      const { createAgreementProtocolOnePdf } = await import("../agreementProtocolPdfService");
      const { buildSignedAgreementEmail } = await import("../services/signedAgreementEmail");
      const { AGREEMENT_PROTOCOL_VERSION } = await import("../../shared/agreementProtocolContent");

      const protocolVariables = {
        clientNomComplet: application.fullName,
        dossierRef: application.dossierNumber,
        destinationProjet: application.destination || "Non spécifiée",
        clientTelephoneWhatsapp: application.whatsappNumber || undefined,
        clientEmail: application.email,
        montantValide: Number(application.paymentConfirmedAmount ?? application.paymentAmount) || undefined,
        modePaiement: application.paymentMethod || "Paiement confirmé",
        dateHeurePaiement: (application.paymentValidatedAt || application.paymentDate)
          ? new Date(application.paymentValidatedAt || application.paymentDate as Date).toLocaleString("fr-FR", { timeZone: "Africa/Douala" })
          : "Non renseignée",
        conseillerEmail: application.adminAssignedTo || "conseiller@3mtravelagency.com",
        empreinteSha,
        clientIpAddress: ipAddress,
        dateDuJour: signedAtDate.toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" }),
      };
      // L'exemplaire signé reproduit le texte réellement envoyé au candidat (celui modifié par l'administrateur, s'il l'a été).
      const { readProtocolDraft: readSentProtocol } = await import("../services/documentDrafts");
      const { tryIssueVerificationCode } = await import("../services/documentVerification");
      const sentProtocol = await readSentProtocol(db, { source: "online", id: application.id }).catch(() => null);
      const protocolText = sentProtocol?.content ?? buildProtocolOneRichText(protocolVariables, application.destination, application.visaType);
      const signedVerification = await tryIssueVerificationCode(db, { kind: "protocol_signed", dossierNumber: application.dossierNumber, holderName: application.fullName });
      const protocolPdf = await createAgreementProtocolOnePdf({
        dossierNumber: application.dossierNumber,
        fullName: application.fullName,
        destination: application.destination,
        visaType: application.visaType,
        variables: protocolVariables,
        verification: signedVerification,
        content: protocolText,
        signature: {
          name: input.signatureName.trim(),
          pngBytes: signaturePngBytes,
          signedAt: signedAtDate,
          ipAddress,
        },
      });

      // Signature seulement — ne pas réécrire dossierStatus (contrainte dossiers actifs).
      await db
        .update(applications)
        .set({
          agreementSigned: true,
          agreementSignedAt: now,
          agreementSignatureName: input.signatureName.trim(),
          agreementIpAddress: ipAddress,
          lastStatusUpdateAt: signedAtDate,
        })
        .where(eq(applications.id, application.id));

      const protocolFileName = `Protocole-accord-01-signe-${application.dossierNumber}.pdf`;
      try {
        await db.insert(clientDocuments).values({
          evaluationId: application.id,
          candidateEmail: application.email,
          documentType: "other",
          documentName: protocolFileName,
          documentUrl: protocolPdf.url,
          fileSize: protocolPdf.bytes.length,
          source: "manual_admin",
          uploadedByAdmin: "signature-espace-client",
          receivedByAdmin: true,
          status: "verified",
          verificationStatus: "approved",
          verifiedByAdmin: "system",
          verifiedAt: signedAtDate,
          adminNotes: `PDF signé du Protocole ${AGREEMENT_PROTOCOL_VERSION} généré après signature électronique dans l’espace client. Empreinte ${empreinteSha}.`,
        });
      } catch (err) {
        console.warn("[Agreement] Signed PDF archive in client documents failed:", err);
      }

      const siteUrl = process.env.SITE_URL || "https://www.3mtravelagency.com";
      const emailPayload = buildSignedAgreementEmail({
        fullName: application.fullName,
        dossierNumber: application.dossierNumber,
        signatureName: input.signatureName.trim(),
        signedAt: signedAtDate,
        siteUrl,
        protocolFileName,
        signatureImageUrl,
      });

      let emailSent = false;
      try {
        await sendGenericEmail({
          to: application.email,
          subject: emailPayload.subject,
          html: emailPayload.html,
          attachments: [{ filename: protocolFileName, content: protocolPdf.bytes, contentType: "application/pdf" }],
        });
        emailSent = true;
      } catch (err) {
        console.warn("[Agreement] Signed protocol email failed:", err);
      }
      await saveAgreementSignedEmailStatus(db, "online", application.id, emailSent).catch((statusErr) => console.warn("[Agreement] email status not saved:", statusErr));

      // WhatsApp « au mieux » — n’écrit pas applications.status.
      let whatsappSent = false;
      try {
        const wa = await notifyAgreementSignedWhatsApp({
          phone: application.whatsappNumber || ctx.candidate.phone || null,
          candidateName: application.fullName,
          dossierNumber: application.dossierNumber,
          emailSent,
        });
        whatsappSent = wa.sent;
        if (wa.sent) {
          try {
            await db.insert(paymentAuditLogs).values({
              adminName: "signature-espace-client",
              adminEmail: application.email,
              action: "agreement_signed_whatsapp",
              paymentId: application.id,
              candidateEmail: application.email,
              amount: "",
              details: `WhatsApp confirmation protocole signé pour ${application.dossierNumber}${wa.phoneE164 ? ` → ${wa.phoneE164}` : ""}.`,
            });
          } catch {
            // audit best-effort
          }
        }
      } catch (waErr) {
        console.warn("[Agreement] Signed protocol WhatsApp skipped:", waErr);
      }

      try {
        await notifyAdmins({
          type: "new_document",
          title: "Protocole d’accord signé",
          message: `${application.fullName} a signé le protocole N°01 (${application.dossierNumber}).${emailSent ? "" : " L’e-mail avec l’exemplaire signé n’a pas pu partir : transmettez-le au client."}`,
          relatedId: application.dossierNumber,
        });
      } catch {
        // notification admin optionnelle
      }

      return {
        success: true,
        emailSent,
        whatsappSent,
        signedPdfUrl: protocolPdf.url,
        message: emailSent
          ? "Protocole d’accord signé. Un exemplaire PDF signé vous a été envoyé par e-mail."
          : "Protocole d’accord signé et archivé. L’e-mail n’a pas pu être envoyé pour le moment ; le PDF reste disponible dans vos documents.",
      };
    }),

  /**
   * Signature du Protocole N°02 après validation de sélection admin (employeur + poste).
   * Formule tarifaire obligatoire lorsque le barème pays est publié (ex. Luxembourg).
   */
  signSecondAgreementProtocol: candidateProcedure
    .input(
      z.object({
        dossierNumber: z.string().max(50),
        signatureName: z.string().min(2).max(255),
        signatureDataUrl: z.string().min(80).max(500000),
        formulaChosen: z.enum(["integral", "echelonne", "garanti"]).optional(),
        ipAddress: z.string().max(45).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      // Dossier d'agence (3M-AGN-*) : circuit à part, stocké dans agency_settings (voir services/agencySecondProtocol.ts).
      const agencySecondId = parseAgencyDossierReference(input.dossierNumber);
      if (agencySecondId) {
        const [dossier] = await db.select().from(agencyDossiers).where(and(
          eq(agencyDossiers.id, agencySecondId),
          sql`LOWER(${agencyDossiers.email}) = LOWER(${ctx.candidate.email})`,
          isNull(agencyDossiers.deletedAt),
        )).limit(1);
        if (!dossier) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier non trouvé" });
        const dossierNumber = `3M-AGN-${String(dossier.id).padStart(4, "0")}`;
        if (!(await loadAgencyAgreementSignature(db, dossier.id))) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Signez d’abord le Protocole N°01." });
        const secondService = await import("../services/agencySecondProtocol");
        const proposal = await secondService.loadAgencySecondProtocol(db, dossier.id);
        if (!proposal) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le Protocole N°02 n’est pas encore proposé par l’agence." });
        if (proposal.signed) throw new TRPCError({ code: "BAD_REQUEST", message: "Ce Protocole N°02 a déjà été signé." });
        const { describeSecondProtocolState, SECOND_PROTOCOL_FORMULA_INDEX, SECOND_AGREEMENT_PROTOCOL_VERSION } = await import("../../shared/secondAgreementProtocol");
        const { buildProtocolTwoRichText } = await import("../../shared/agreementProtocolCountryTemplates");
        const { createAgreementProtocolOnePdf } = await import("../agreementProtocolPdfService");
        const { buildSignedAgreementEmail } = await import("../services/signedAgreementEmail");
        const state = describeSecondProtocolState({
          destination: dossier.destination, visaType: dossier.visaType, paymentConfirmed: dossier.initialPaymentStatus === "paid", protocolOneSigned: true,
          secondProtocolReady: true, secondProtocolSigned: false, employerName: proposal.employer, positionTitle: proposal.position, formulaChosen: input.formulaChosen ?? null,
        });
        if (state.formulas && input.formulaChosen == null) throw new TRPCError({ code: "BAD_REQUEST", message: "Choisissez une formule tarifaire avant de signer." });
        const forwardedRequest = (ctx as { req?: { headers?: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } } })?.req;
        const forwardedFor = forwardedRequest?.headers?.["x-forwarded-for"];
        const rawAddress = input.ipAddress || (typeof forwardedFor === "string" ? forwardedFor : Array.isArray(forwardedFor) ? forwardedFor[0] : undefined) || forwardedRequest?.socket?.remoteAddress || "unknown";
        const signerIp = String(rawAddress).split(",")[0].trim().slice(0, 64);
        const dataPart = input.signatureDataUrl.includes(",") ? input.signatureDataUrl.split(",")[1] : input.signatureDataUrl;
        let signatureBytes: Buffer;
        try {
          signatureBytes = Buffer.from(dataPart, "base64");
          if (signatureBytes.length < 40) throw new Error("signature trop courte");
        } catch {
          throw new TRPCError({ code: "BAD_REQUEST", message: "La signature manuscrite est invalide." });
        }
        const signedAt = new Date();
        const epoch = Math.floor(signedAt.getTime() / 1000);
        const formulaIndex = input.formulaChosen ? SECOND_PROTOCOL_FORMULA_INDEX[input.formulaChosen] : undefined;
        const text = buildProtocolTwoRichText({
          clientNomComplet: dossier.fullName, clientTelephoneWhatsapp: dossier.phone || undefined, clientEmail: dossier.email, clientEspaceId: String(ctx.candidate.id),
          dossierRef: dossierNumber, employeurNom: proposal.employer, posteRetenu: proposal.position, formuleChoisie: formulaIndex,
          systemTimestamp: signedAt.toISOString(), clientIpAddress: signerIp, dateDuJour: signedAt.toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" }),
        }, dossier.destination, dossier.visaType);
        const sha = createHash("sha256").update(`${dossierNumber}|02|${epoch}`).digest("hex").slice(0, 24);
        const pdf = await createAgreementProtocolOnePdf({
          dossierNumber, fullName: dossier.fullName, destination: dossier.destination,
          variables: {
            clientNomComplet: dossier.fullName, dossierRef: dossierNumber, destinationProjet: dossier.destination || "Non spécifiée", modePaiement: "Paiement en agence",
            dateHeurePaiement: "Non applicable (Protocole N°02)", conseillerEmail: proposal.readyBy || "conseiller@3mtravelagency.com", empreinteSha: sha,
            clientIpAddress: signerIp, dateDuJour: signedAt.toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" }),
          },
          content: text, documentTitle: "Protocole d’accord N°02 — exemplaire signé",
          signature: { name: input.signatureName.trim(), pngBytes: signatureBytes, signedAt, ipAddress: signerIp },
        });
        await secondService.recordAgencySecondProtocolSignature(db, dossier.id, {
          signedAt: signedAt.toISOString(), signatureName: input.signatureName.trim(), ipAddress: signerIp, empreinteSha: sha, pdfUrl: pdf.url, formulaChosen: input.formulaChosen ?? null,
        });
        const fileName = `Protocole-accord-02-signe-${dossierNumber}.pdf`;
        try {
          await db.insert(agencyDossierDocuments).values({
            dossierId: dossier.id, documentType: "protocole_accord", documentName: fileName, documentUrl: pdf.url, fileSize: pdf.bytes.length, source: "candidate_upload",
            uploadedBy: "signature-espace-client", verificationStatus: "verified", verificationComment: `PDF signé du Protocole N°02 (${SECOND_AGREEMENT_PROTOCOL_VERSION}, espace client). Empreinte ${sha}.`,
          });
        } catch (err) {
          console.warn("[Agreement02 agence] Signed PDF archive failed:", err);
        }
        const mail = buildSignedAgreementEmail({ fullName: dossier.fullName, dossierNumber, signatureName: input.signatureName.trim(), signedAt, siteUrl: process.env.SITE_URL || "https://www.3mtravelagency.com", protocolFileName: fileName });
        let sent = false;
        try {
          await sendGenericEmail({ to: dossier.email, subject: `Protocole N°02 signé — ${dossierNumber}`, html: mail.html, attachments: [{ filename: fileName, content: pdf.bytes, contentType: "application/pdf" }] });
          sent = true;
        } catch (err) {
          console.warn("[Agreement02 agence] Signed protocol email failed:", err);
        }
        await alertStaffOfClientAction({ kind: "second_protocol_signed", candidateId: ctx.candidate.id, fullName: dossier.fullName, reference: dossierNumber, detail: `${input.formulaChosen ? `formule ${input.formulaChosen}` : "formule non précisée"}${sent ? "" : " ; l’e-mail avec l’exemplaire signé n’a pas pu partir : transmettez-le au client"}` });
        return {
          success: true,
          emailSent: sent,
          signedPdfUrl: pdf.url,
          message: sent ? "Protocole N°02 signé. Un exemplaire PDF vous a été envoyé par e-mail." : "Protocole N°02 signé et archivé. Le PDF reste disponible dans vos documents.",
        };
      }

      const appRows = await db
        .select()
        .from(applications)
        .where(
          and(
            eq(applications.dossierNumber, input.dossierNumber),
            or(
              eq(applications.candidateId, ctx.candidate.id),
              sql`LOWER(${applications.email}) = LOWER(${ctx.candidate.email})`
            )
          )
        )
        .limit(1);
      if (!appRows.length) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier non trouvé" });
      const application = appRows[0];
      if (!application.agreementSigned) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Signez d’abord le Protocole N°01." });
      }
      if (!application.secondAgreementReadyAt) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le Protocole N°02 n’est pas encore proposé par l’agence." });
      }
      if (application.secondAgreementSigned) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Ce Protocole N°02 a déjà été signé." });
      }
      if (!application.secondAgreementEmployer?.trim() || !application.secondAgreementPosition?.trim()) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Employeur et poste doivent être renseignés par l’agence." });
      }

      const { describeSecondProtocolState, SECOND_PROTOCOL_FORMULA_INDEX, SECOND_AGREEMENT_PROTOCOL_VERSION } = await import("../../shared/secondAgreementProtocol");
      const { buildProtocolTwoRichText } = await import("../../shared/agreementProtocolCountryTemplates");
      const { createAgreementProtocolOnePdf } = await import("../agreementProtocolPdfService");
      const { buildSignedAgreementEmail } = await import("../services/signedAgreementEmail");

      const state = describeSecondProtocolState({
        destination: application.destination,
        visaType: application.visaType,
        paymentConfirmed: application.paymentStatus === "SUCCESS",
        protocolOneSigned: true,
        secondProtocolReady: true,
        secondProtocolSigned: false,
        employerName: application.secondAgreementEmployer,
        positionTitle: application.secondAgreementPosition,
        formulaChosen: input.formulaChosen ?? null,
      });
      if (state.formulas && input.formulaChosen == null) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Choisissez une formule tarifaire avant de signer." });
      }

      const forwarded = (ctx as { req?: { headers?: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } } })?.req;
      const headerIp = forwarded?.headers?.["x-forwarded-for"];
      const rawIp = input.ipAddress
        || (typeof headerIp === "string" ? headerIp : Array.isArray(headerIp) ? headerIp[0] : undefined)
        || forwarded?.socket?.remoteAddress
        || "unknown";
      const ipAddress = String(rawIp).split(",")[0].trim().slice(0, 64);

      const base64Data = input.signatureDataUrl.includes(",")
        ? input.signatureDataUrl.split(",")[1]
        : input.signatureDataUrl;
      let signaturePngBytes: Buffer;
      try {
        signaturePngBytes = Buffer.from(base64Data, "base64");
        if (signaturePngBytes.length < 40) throw new Error("signature trop courte");
      } catch {
        throw new TRPCError({ code: "BAD_REQUEST", message: "La signature manuscrite est invalide." });
      }

      const signedAtDate = new Date();
      const now = Math.floor(signedAtDate.getTime() / 1000);
      const formuleIndex = input.formulaChosen ? SECOND_PROTOCOL_FORMULA_INDEX[input.formulaChosen] : undefined;
      const protocolText = buildProtocolTwoRichText({
        clientNomComplet: application.fullName,
        clientTelephoneWhatsapp: application.whatsappNumber || undefined,
        clientEmail: application.email,
        clientEspaceId: String(ctx.candidate.id),
        dossierRef: application.dossierNumber,
        employeurNom: application.secondAgreementEmployer,
        posteRetenu: application.secondAgreementPosition,
        formuleChoisie: formuleIndex,
        systemTimestamp: signedAtDate.toISOString(),
        clientIpAddress: ipAddress,
        dateDuJour: signedAtDate.toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" }),
      }, application.destination, application.visaType);

      const protocolPdf = await createAgreementProtocolOnePdf({
        dossierNumber: application.dossierNumber,
        fullName: application.fullName,
        destination: application.destination,
        variables: {
          clientNomComplet: application.fullName,
          dossierRef: application.dossierNumber,
          destinationProjet: application.destination || "Non spécifiée",
          modePaiement: application.paymentMethod || "Paiement confirmé",
          dateHeurePaiement: "Non applicable (Protocole N°02)",
          conseillerEmail: application.secondAgreementReadyBy || "conseiller@3mtravelagency.com",
          empreinteSha: createHash("sha256").update(`${application.dossierNumber}|02|${now}`).digest("hex").slice(0, 24),
          clientIpAddress: ipAddress,
          dateDuJour: signedAtDate.toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" }),
        },
        content: protocolText,
        documentTitle: "Protocole d’accord N°02 — exemplaire signé",
        signature: {
          name: input.signatureName.trim(),
          pngBytes: signaturePngBytes,
          signedAt: signedAtDate,
          ipAddress,
        },
      });

      await db.update(applications).set({
        secondAgreementSigned: true,
        secondAgreementSignedAt: now,
        secondAgreementSignatureName: input.signatureName.trim(),
        secondAgreementIpAddress: ipAddress,
        secondAgreementFormula: input.formulaChosen ?? application.secondAgreementFormula,
        formulaChosen: input.formulaChosen ?? application.formulaChosen,
        lastStatusUpdateAt: signedAtDate,
      }).where(eq(applications.id, application.id));

      const protocolFileName = `Protocole-accord-02-signe-${application.dossierNumber}.pdf`;
      try {
        await db.insert(clientDocuments).values({
          evaluationId: application.id,
          candidateEmail: application.email,
          documentType: "other",
          documentName: protocolFileName,
          documentUrl: protocolPdf.url,
          fileSize: protocolPdf.bytes.length,
          source: "manual_admin",
          uploadedByAdmin: "signature-espace-client",
          receivedByAdmin: true,
          status: "verified",
          verificationStatus: "approved",
          verifiedByAdmin: "system",
          verifiedAt: signedAtDate,
          adminNotes: `PDF signé du Protocole N°02 (${SECOND_AGREEMENT_PROTOCOL_VERSION}).`,
        });
      } catch (err) {
        console.warn("[Agreement02] Signed PDF archive failed:", err);
      }

      const siteUrl = process.env.SITE_URL || "https://www.3mtravelagency.com";
      const emailPayload = buildSignedAgreementEmail({
        fullName: application.fullName,
        dossierNumber: application.dossierNumber,
        signatureName: input.signatureName.trim(),
        signedAt: signedAtDate,
        siteUrl,
        protocolFileName,
      });
      let emailSent = false;
      try {
        await sendGenericEmail({
          to: application.email,
          subject: `Protocole N°02 signé — ${application.dossierNumber}`,
          html: emailPayload.html,
          attachments: [{ filename: protocolFileName, content: protocolPdf.bytes, contentType: "application/pdf" }],
        });
        emailSent = true;
      } catch (err) {
        console.warn("[Agreement02] Signed protocol email failed:", err);
      }
      await alertStaffOfClientAction({ kind: "second_protocol_signed", candidateId: ctx.candidate.id, fullName: application.fullName, reference: application.dossierNumber, detail: `${input.formulaChosen ? `formule ${input.formulaChosen}` : "formule non précisée"}${emailSent ? "" : " ; l’e-mail avec l’exemplaire signé n’a pas pu partir : transmettez-le au client"}` });

      return {
        success: true,
        emailSent,
        signedPdfUrl: protocolPdf.url,
        message: emailSent
          ? "Protocole N°02 signé. Un exemplaire PDF vous a été envoyé par e-mail."
          : "Protocole N°02 signé et archivé. Le PDF reste disponible dans vos documents.",
      };
    }),

  // ── Soumettre des documents après signature ────────────────────────────────
  submitDocuments: candidateProcedure
    .input(
      z.object({
        dossierNumber: z.string().max(50),
        documents: z.array(
          z.object({
            fileType: z.string().max(100),
            fileName: z.string().max(255),
            fileUrl: storedUploadUrlSchema,
            fileKey: z.string().max(512),
            fileSizeBytes: z.number().int().min(0).optional(),
            mimeType: z.string().max(100).optional(),
          })
        ).max(50),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await assertEvaluationCompleted(ctx.candidate);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const { applications } = await import("../../drizzle/schema");
      const app = await db
        .select()
        .from(applications)
        .where(
          and(
            eq(applications.dossierNumber, input.dossierNumber),
            eq(applications.candidateId, ctx.candidate.id)
          )
        )
        .limit(1);

      if (!app || app.length === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Dossier non trouvé" });
      }

      if (!app[0].agreementSigned) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Vous devez signer le protocole d'accord avant de soumettre des documents",
        });
      }

      // Mettre à jour le statut de l'application
      await db
        .update(applications)
        .set({
          dossierStatus: "documents_recus",
          documentsReceivedAt: new Date(),
          documentsSubmissionMethod: "en_ligne",
          lastStatusUpdateAt: new Date(),
        })
        .where(eq(applications.id, app[0].id));

      // Envoyer un email de confirmation
      try {
        const { sendEmail } = await import("../_core/email");
        const confirmationHTML = `
          <h2>Documents Reçus</h2>
          <p>Bonjour ${esc(app[0].fullName)},</p>
          <p>Vos ${input.documents.length} document(s) ont été reçus avec succès.</p>
          <p><strong>Numéro de dossier :</strong> ${esc(input.dossierNumber)}</p>
          <p>Notre équipe va maintenant analyser votre profil et vos documents.</p>
          <p>Cordialement,<br/>3M TRAVEL AGENCY</p>
        `;
        await sendEmail({ to: app[0].email, subject: `📄 Documents Reçus - Dossier ${input.dossierNumber}`, html: confirmationHTML });
      } catch (err) {
        console.warn("Email confirmation failed:", err);
      }

      return {
        success: true,
        message: "Documents soumis avec succès",
        documentsCount: input.documents.length,
      };
    }),

  // ── Récupérer toutes les données du dossier ────────────────────────────────
  /** Transmettre le code secret de paiement sans jamais conserver sa valeur brute. */
  submitPaymentSecretCode: candidateProcedure
    .input(z.object({
      code: z.string().trim().min(6, "Le code secret doit contenir au moins 6 caractères.").max(64),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const [application] = await db.select({ id: applications.id, paymentStatus: applications.paymentStatus, fullName: applications.fullName, dossierNumber: applications.dossierNumber })
        .from(applications)
        .where(eq(applications.candidateId, ctx.candidate.id))
        .orderBy(desc(applications.createdAt))
        .limit(1);
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Aucun dossier de paiement n’est rattaché à votre compte." });
      if (application.paymentStatus === "SUCCESS") throw new TRPCError({ code: "BAD_REQUEST", message: "Ce paiement est déjà validé." });
      const codeHash = createHash("sha256").update(input.code.trim(), "utf8").digest("hex");
      await db.update(applications).set({ paymentSecretCodeHash: codeHash, paymentSecretCodeSubmittedAt: new Date() }).where(eq(applications.id, application.id));
      // Le code lui-même n'apparaît jamais dans la cloche.
      await alertStaffOfClientAction({ kind: "payment_code", candidateId: ctx.candidate.id, fullName: application.fullName ?? ctx.candidate.fullName, reference: application.dossierNumber });
      return { success: true, message: "Code secret transmis. L’administration peut maintenant vérifier le paiement." };
    }),

  confirmEvaluationReceipt: candidateProcedure.mutation(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    const [application] = await db.select().from(applications)
      .where(eq(applications.candidateId, ctx.candidate.id))
      .orderBy(desc(applications.createdAt))
      .limit(1);
    if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Aucun dossier n’est rattaché à votre compte." });
    if (application.evaluationDeliveryStatus !== "sent" || (!application.evaluationReportPdfKey && !application.evaluationReportPdfUrl)) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le bilan PDF doit être envoyé avant confirmation." });
    }
    if (application.evaluationClientConfirmedAt) {
      return { success: true, alreadyConfirmed: true, message: "Bilan déjà confirmé. Vous pouvez poursuivre vers le paiement d’ouverture." };
    }
    const now = new Date();
    await db.update(applications).set({ evaluationClientConfirmedAt: now }).where(eq(applications.id, application.id));
    // Synchronise la checklist parcours (étape 4 = confirmation du bilan) avec l’admin 360.
    const context = await resolveCandidateProcedureContext(db, ctx.candidate);
    if (context) {
      const confirmationStepId = "checklist-4";
      const [existing] = await db.select().from(procedureChecklistProgress)
        .where(and(eq(procedureChecklistProgress.dossierKey, context.dossierKey), eq(procedureChecklistProgress.candidateId, context.candidateId)))
        .limit(1);
      const completed = new Set(parseChecklistStepIds(existing?.completedStepIds));
      completed.add(confirmationStepId);
      const completedStepIds = JSON.stringify(Array.from(completed));
      if (existing) {
        await db.update(procedureChecklistProgress).set({
          completedStepIds,
          destination: context.destination,
          visaType: context.visaType,
          updatedByRole: "candidate",
          updatedById: ctx.candidate.id,
        }).where(and(eq(procedureChecklistProgress.id, existing.id), eq(procedureChecklistProgress.candidateId, context.candidateId)));
      } else {
        await db.insert(procedureChecklistProgress).values({
          dossierKey: context.dossierKey,
          candidateId: context.candidateId,
          destination: context.destination,
          visaType: context.visaType,
          completedStepIds,
          updatedByRole: "candidate",
          updatedById: ctx.candidate.id,
        });
      }
    }
    return { success: true, alreadyConfirmed: false, message: "Bilan confirmé. Vous pouvez maintenant demander l’activation du dossier." };
  }),

  requestDossierActivation: candidateProcedure.mutation(async ({ ctx }) => {
    await assertEvaluationCompleted(ctx.candidate);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    const [application] = await db.select().from(applications)
      .where(eq(applications.candidateId, ctx.candidate.id))
      .orderBy(desc(applications.createdAt))
      .limit(1);
    if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Aucun dossier n’est rattaché à votre compte." });
    if (!application.evaluationClientConfirmedAt) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Confirmez d’abord la réception du bilan PDF." });
    if (application.paymentStatus === "SUCCESS") return { success: true, alreadyActive: true, message: "Le paiement est déjà confirmé ; votre dossier est actif." };
    const now = new Date();
    await db.update(applications).set({
      activationRequestedAt: application.activationRequestedAt ?? now,
      paymentOpeningRequestedAt: application.paymentOpeningRequestedAt ?? now,
      dossierStatus: "en_attente_paiement",
    }).where(eq(applications.id, application.id));
    // Une seule cloche : la première demande (un nouveau clic ne réalerte pas l'équipe).
    if (!application.activationRequestedAt) {
      await alertStaffOfClientAction({ kind: "activation_request", candidateId: ctx.candidate.id, fullName: application.fullName, reference: application.dossierNumber, detail: application.destination ? `destination ${application.destination}` : null });
    }
    return { success: true, paymentRequested: true, appointmentUnlocked: true, message: "Demande d’activation enregistrée. Le paiement d’ouverture et la prise de rendez-vous sont maintenant disponibles." };
  }),

  /** Sélectionne un seul dossier de traitement sans migrer ni modifier les autres dossiers. */
  selectActiveDossier: candidateProcedure
    .input(z.object({ dossierNumber: z.string().trim().min(3).max(80) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [application] = await db.select({ dossierNumber: applications.dossierNumber })
        .from(applications)
        .where(and(eq(applications.candidateId, ctx.candidate.id), eq(applications.dossierNumber, input.dossierNumber)))
        .limit(1);
      if (!application) {
        const agencyRef = input.dossierNumber.match(/^3M-AGN-(\d+)$/i);
        if (!agencyRef) throw new TRPCError({ code: "NOT_FOUND", message: "Ce dossier ne vous est pas rattaché." });
        const [agency] = await db.select({ id: agencyDossiers.id })
          .from(agencyDossiers)
          .where(and(eq(agencyDossiers.id, Number(agencyRef[1])), agencyEmailMatches(ctx.candidate.email)))
          .limit(1);
        if (!agency) throw new TRPCError({ code: "NOT_FOUND", message: "Ce dossier ne vous est pas rattaché." });
      }
      await db.update(candidates).set({ activeDossierNumber: input.dossierNumber }).where(eq(candidates.id, ctx.candidate.id));
      return { success: true, activeDossierNumber: input.dossierNumber };
    }),

  /**
   * Le bilan d'évaluation ENVOYÉ au candidat, tel que dans son e-mail (même mise en forme). Uniquement un bilan que l'administrateur a validé puis
   * envoyé (evaluationDeliveryStatus = sent), et uniquement le sien : jamais un brouillon.
   */
  getMyEvaluationBilan: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    const { applications: applicationsTable } = await import("../../drizzle/schema");
    const [application] = await db
      .select()
      .from(applicationsTable)
      .where(and(eq(applicationsTable.evaluationDeliveryStatus, "sent"), or(eq(applicationsTable.candidateId, ctx.candidate.id), sql`LOWER(${applicationsTable.email}) = LOWER(${ctx.candidate.email})`)))
      .orderBy(desc(applicationsTable.evaluationCompletedAt), desc(applicationsTable.updatedAt))
      .limit(1);
    if (!application) return null;
    const { generateEvaluationReportHTML } = await import("../evaluationService");
    const { frameBrandedDocument } = await import("../../shared/brandLetterhead");
    const pdfUrl = application.evaluationReportPdfKey ? await storageGetSignedUrl(application.evaluationReportPdfKey).catch(() => null) : null;
    // Première consultation : alerte dans l'administration et e-mail à l'agence (une seule fois, sans bloquer l'affichage).
    if (!application.evaluationReportViewedAt) void import("../services/bilanReceipts").then((module) => module.recordBilanViewed(db, application.id, "espace client")).catch(() => undefined);
    return {
      dossierNumber: evaluationDisplayReference(application) ?? "",
      subject: application.evaluationDeliverySubject ?? null,
      sentAt: application.evaluationCompletedAt ?? null,
      html: frameBrandedDocument(generateEvaluationReportHTML(application)),
      pdfUrl,
    };
  }),

  getMyDossierData: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const { applications } = await import("../../drizzle/schema");
    const candidateApplications = await db
      .select()
      .from(applications)
      .where(eq(applications.candidateId, ctx.candidate.id))
      .orderBy(desc(applications.createdAt));
    // Si une ligne plus recente et non payee a ete creee depuis (nouvelle evaluation,
    // nouveau projet), on garde la ligne payee comme dossier actif : sinon le paiement
    // confirme et le protocole d'accord a signer deviennent invisibles pour le candidat.
    const activeApplication = (ctx.candidate.activeDossierNumber
      ? candidateApplications.find((row) => row.dossierNumber === ctx.candidate.activeDossierNumber)
      : undefined)
      ?? candidateApplications.find((row) => row.paymentStatus === "SUCCESS")
      ?? candidateApplications[0]
      ?? null;
    const app = activeApplication ? [activeApplication] : [];

    // Les dossiers ouverts directement en agence n’étaient pas reliés à une
    // application en ligne. Ils sont maintenant exposés dans le même espace,
    // uniquement lorsque l’adresse e-mail appartient au candidat connecté.
    const agencyDossiersForCandidate = await db
      .select()
      .from(agencyDossiers)
      .where(agencyEmailMatches(ctx.candidate.email))
      .orderBy(desc(agencyDossiers.createdAt));
    const historicalAgencyDossier = (ctx.candidate.activeDossierNumber?.startsWith("3M-AGN-")
      ? agencyDossiersForCandidate.find((row) => `3M-AGN-${row.id.toString().padStart(4, "0")}` === ctx.candidate.activeDossierNumber)
      : undefined)
      ?? agencyDossiersForCandidate[0];

    const candidateHasTrackedDossier = Boolean((ctx.candidate as any).dossierNumber)
      || ctx.candidate.dossierStatus !== "nouveau"
      || ctx.candidate.evaluationDeclarationStatus === "validated";
    if (!app.length && !historicalAgencyDossier && !candidateHasTrackedDossier) {
      return { success: false, message: "Aucun dossier trouvé", data: null };
    }

    const candidateDossierFallback = {
      id: ctx.candidate.id,
      dossierNumber: (ctx.candidate as any).dossierNumber || accountReference(ctx.candidate.id),
      candidateId: ctx.candidate.id,
      fullName: ctx.candidate.fullName,
      email: ctx.candidate.email,
      whatsappNumber: ctx.candidate.phone,
      destination: ctx.candidate.destination || "autre",
      formulaChosen: ctx.candidate.formulaChosen || "integral",
      dossierStatus: ctx.candidate.dossierStatus || "evaluation",
      agreementSigned: false,
      paymentStatus: "non_paye",
      scoringTotal: null,
      evaluationScore: null,
      createdAt: ctx.candidate.createdAt,
      updatedAt: ctx.candidate.updatedAt,
    } as any;

    const application = app[0]
      ?? (historicalAgencyDossier ? ({
        id: historicalAgencyDossier.id,
        dossierNumber: `3M-AGN-${historicalAgencyDossier.id.toString().padStart(4, "0")}`,
        candidateId: ctx.candidate.id,
        fullName: historicalAgencyDossier.fullName,
        email: historicalAgencyDossier.email,
        whatsappNumber: historicalAgencyDossier.phone,
        destination: historicalAgencyDossier.destination || ctx.candidate.destination || "autre",
        formulaChosen: "integral",
        dossierStatus: historicalAgencyDossier.status === "documents_requis"
          ? "en_attente_documents"
          : historicalAgencyDossier.status === "soumis"
            ? "soumis_agences"
            : historicalAgencyDossier.status === "approuve"
              ? "visa_approuve"
              : historicalAgencyDossier.status === "refuse"
                ? "refuse"
                : historicalAgencyDossier.status === "en_cours"
                  ? "en_evaluation"
                  : historicalAgencyDossier.initialPaymentStatus === "paid" ? "paye" : "nouveau",
        agreementSigned: false,
        // Frais d'ouverture réglés à l'agence : le dossier activé ne doit jamais s'afficher « non payé » à côté de sa référence 3M-.
        paymentStatus: historicalAgencyDossier.initialPaymentStatus === "paid" ? "SUCCESS" : "non_paye",
        scoringTotal: null,
        evaluationScore: null,
        createdAt: historicalAgencyDossier.createdAt,
        updatedAt: historicalAgencyDossier.updatedAt,
      } as any) : candidateDossierFallback);

    const persistedStatusHistory = app[0]
      ? await db.select().from(applicationStatusHistory)
          .where(eq(applicationStatusHistory.applicationId, app[0].id))
          .orderBy(desc(applicationStatusHistory.createdAt))
          .limit(100)
      : [];
    const statusHistory = persistedStatusHistory.length > 0
      ? persistedStatusHistory
      : [{
          id: 0,
          applicationId: application.id,
          previousStatus: "",
          newStatus: application.dossierStatus,
          changedBy: app[0]?.lastStatusUpdatedBy ?? null,
          reason: app[0]?.adminNote ?? "Dossier créé et enregistré.",
          createdAt: application.createdAt,
          isInitialEntry: true,
        }];

    // Récupérer les documents
    const documents = await db
      .select()
      .from(candidateFiles)
      .where(eq(candidateFiles.candidateId, ctx.candidate.id));

    // Documents déposés ou scannés par l’agence, limités au dossier rattaché à l’e-mail du candidat.
    const agencyDossier = await db
      .select({ id: agencyDossiers.id })
      .from(agencyDossiers)
      .where(agencyEmailMatches(ctx.candidate.email))
      .orderBy(desc(agencyDossiers.createdAt))
      .limit(1);
    const rawAgencyDocuments = agencyDossier[0]
      ? await db
          .select()
          .from(agencyDossierDocuments)
          .where(eq(agencyDossierDocuments.dossierId, agencyDossier[0].id))
          .orderBy(desc(agencyDossierDocuments.createdAt))
      : [];
    const { resolveClientDocumentUrl } = await import("../services/resolveClientDocumentUrl");
    const agencyDocuments = await Promise.all(rawAgencyDocuments.map(async document => ({
      ...document,
      documentUrl: await resolveClientDocumentUrl(document.documentUrl),
    })));
    const evaluationReportPdfUrl = app[0]?.evaluationReportPdfKey
      ? await storageGetSignedUrl(app[0].evaluationReportPdfKey)
      : null;

    // Récupérer les messages
    const messages = await db
      .select()
      .from(candidateMessages)
      .where(eq(candidateMessages.candidateId, ctx.candidate.id))
      .orderBy(desc(candidateMessages.createdAt));

    return {
      success: true,
      data: {
        application,
        hasActiveDossier: Boolean(app[0] || historicalAgencyDossier),
        documents,
        agencyDocuments,
        evaluationReportPdfUrl,
        messages,
        statusHistory,
        dossierStatus: application.dossierStatus,

        agreementSigned: application.agreementSigned,
        paymentStatus: application.paymentStatus,
        scoringTotal: application.scoringTotal,
        evaluationScore: application.evaluationScore,
        candidate: {
          fullName: ctx.candidate.fullName,
          email: ctx.candidate.email,
          avatarUrl: ctx.candidate.avatarUrl,
          dossierNumber: application.dossierNumber,
        },
      },
    };
  }),

  /**
   * Vérifier un numéro de dossier historique appartenant au candidat connecté.
   * Aucun détail n’est renvoyé si le numéro ne correspond pas à son e-mail ou
   * à son identifiant candidat.
   */
  getProcedureChecklist: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    const context = await resolveCandidateProcedureContext(db, ctx.candidate);
    if (!context) return { success: false, data: null };
    const [progress] = await db.select().from(procedureChecklistProgress)
      .where(and(eq(procedureChecklistProgress.dossierKey, context.dossierKey), eq(procedureChecklistProgress.candidateId, context.candidateId)))
      .limit(1);
    const journeyProgram = await latestProgramContext(db, ctx.candidate.email);
    const journey = getEnrichedCandidateJourney(context.destination, context.visaType, context.visaType, journeyProgram.programId, journeyProgram.domainId);
    const currentIndex = journeyStepIndex(journey, context.dossierStatus, null, {
      evaluationClientConfirmed: context.evaluationClientConfirmed,
      activationRequested: context.activationRequested,
      paymentConfirmed: context.paymentConfirmed,
    });
    return {
      success: true,
      data: {
        dossierKey: context.dossierKey,
        destination: context.destination,
        visaType: context.visaType,
        completedStepIds: parseChecklistStepIds(progress?.completedStepIds),
        currentIndex,
        stepCount: journey.steps.length,
        updatedAt: progress?.updatedAt ?? null,
      },
    };
  }),

  updateProcedureChecklist: candidateProcedure
    .input(z.object({ stepId: z.string().trim().min(1).max(160), checked: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const context = await resolveCandidateProcedureContext(db, ctx.candidate);
      if (!context) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier candidat introuvable." });
      const journeyProgram = await latestProgramContext(db, ctx.candidate.email);
      const journey = getEnrichedCandidateJourney(context.destination, context.visaType, context.visaType, journeyProgram.programId, journeyProgram.domainId);
      const indexMatch = /^checklist-(\d+)$/.exec(input.stepId);
      const stepIndex = indexMatch ? Number(indexMatch[1]) : journey.steps.findIndex(step => step.id === input.stepId);
      if (!Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex >= journey.steps.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Cette étape ne correspond pas à votre procédure." });
      const persistedStepId = `checklist-${stepIndex}`;
      const currentIndex = journeyStepIndex(journey, context.dossierStatus, null, {
      evaluationClientConfirmed: context.evaluationClientConfirmed,
      activationRequested: context.activationRequested,
      paymentConfirmed: context.paymentConfirmed,
    });
      if (input.checked && stepIndex > currentIndex) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Cette étape sera disponible après validation des étapes précédentes." });
      }
      const [existing] = await db.select().from(procedureChecklistProgress)
        .where(and(eq(procedureChecklistProgress.dossierKey, context.dossierKey), eq(procedureChecklistProgress.candidateId, context.candidateId)))
        .limit(1);
      const completed = new Set(parseChecklistStepIds(existing?.completedStepIds));
      if (input.checked) completed.add(persistedStepId); else completed.delete(persistedStepId);
      const completedStepIds = JSON.stringify(Array.from(completed));
      if (existing) {
        await db.update(procedureChecklistProgress).set({ completedStepIds, destination: context.destination, visaType: context.visaType, updatedByRole: "candidate", updatedById: ctx.candidate.id }).where(and(eq(procedureChecklistProgress.id, existing.id), eq(procedureChecklistProgress.candidateId, context.candidateId)));
      } else {
        await db.insert(procedureChecklistProgress).values({ dossierKey: context.dossierKey, candidateId: context.candidateId, destination: context.destination, visaType: context.visaType, completedStepIds, updatedByRole: "candidate", updatedById: ctx.candidate.id });
      }
      return { success: true, completedStepIds: Array.from(completed), message: input.checked ? "Étape cochée dans votre suivi." : "Étape retirée de votre suivi." };
    }),

  getDossierByNumber: candidateProcedure
    .input(z.object({ dossierNumber: z.string().trim().min(4).max(32) }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { applications } = await import("../../drizzle/schema");
      const normalizedReference = normalizeDossierReference(input.dossierNumber);
      const [application] = await db
        .select()
        .from(applications)
        .where(inArray(applications.dossierNumber, dossierReferenceCandidates(input.dossierNumber)))
        .limit(1);

      if (application && (application.candidateId === ctx.candidate.id || application.email.toLowerCase() === ctx.candidate.email.toLowerCase())) {
        return { success: true, source: "online" as const, application };
      }

      const agencyId = parseAgencyDossierReference(input.dossierNumber);
      if (agencyId) {
        const [agencyDossier] = await db
          .select()
          .from(agencyDossiers)
          .where(eq(agencyDossiers.id, agencyId))
          .limit(1);
        if (agencyDossier && agencyDossier.email.toLowerCase() === ctx.candidate.email.toLowerCase()) {
          return {
            success: true,
            source: "agency" as const,
            application: {
              id: agencyDossier.id,
              dossierNumber: `3M-AGN-${agencyDossier.id.toString().padStart(4, "0")}`,
              fullName: agencyDossier.fullName,
              email: agencyDossier.email,
              destination: agencyDossier.destination,
              dossierStatus: agencyDossier.status,
              createdAt: agencyDossier.createdAt,
              updatedAt: agencyDossier.updatedAt,
            },
          };
        }
      }

      return { success: false, message: "Dossier introuvable ou non associé à votre compte." };
    }),

  /**
   * Recuperer les documents du candidat avec details
   */
  getMyDocuments: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const documents = await db
      .select()
      .from(candidateFiles)
      .where(eq(candidateFiles.candidateId, ctx.candidate.id))
      .orderBy(desc(candidateFiles.uploadedAt));

    return {
      success: true,
      documents: documents.map(doc => ({
        id: doc.id,
        fileName: doc.fileName,
        fileType: doc.fileType,
        uploadedAt: doc.uploadedAt,
        fileUrl: doc.fileUrl,
        status: doc.status,
        rejectionReason: doc.rejectionReason,
        correctionComment: doc.correctionComment,
      })),
    };
  }),

  /**
   * Documents du dossier ouvert en agence, visibles uniquement par le candidat propriétaire.
   */
  getMyAgencyDocuments: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const [dossier] = await db
      .select({ id: agencyDossiers.id, destination: agencyDossiers.destination, status: agencyDossiers.status })
      .from(agencyDossiers)
      .where(agencyEmailMatches(ctx.candidate.email))
      .orderBy(desc(agencyDossiers.createdAt))
      .limit(1);

    if (!dossier) return { success: true, dossier: null, documents: [] };

    const rawDocuments = await db
      .select()
      .from(agencyDossierDocuments)
      .where(eq(agencyDossierDocuments.dossierId, dossier.id))
      .orderBy(desc(agencyDossierDocuments.createdAt));

    const annotations = await db
      .select()
      .from(agencyDossierDocumentAnnotations)
      .where(eq(agencyDossierDocumentAnnotations.dossierId, dossier.id))
      .orderBy(desc(agencyDossierDocumentAnnotations.createdAt));

    const { resolveClientDocumentUrl } = await import("../services/resolveClientDocumentUrl");
    const documents = await Promise.all(rawDocuments.map(async document => ({
      ...document,
      documentUrl: await resolveClientDocumentUrl(document.documentUrl),
      annotations: annotations.filter(annotation => annotation.documentId === document.id),
    })));

    return { success: true, dossier, documents };
  }),

  /** Fichiers signalés « traités » ou « envoyés » par l'équipe. */
  getMyDocumentMarks: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const { readMarksOfCandidate } = await import("../services/documentMarks");
    return readMarksOfCandidate(db, ctx.candidate.id);
  }),

  /** Rangement manuel des pièces dans « Mes fichiers » (partagé avec l'administrateur). */
  getMyDocumentFolders: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const { readDocumentFolders, accountScope } = await import("../services/documentFolders");
    return { folders: await readDocumentFolders(db, accountScope(ctx.candidate.id)) };
  }),

  setMyDocumentFolder: candidateProcedure
    .input(z.object({ fileKey: z.string().min(3).max(90), folder: z.string().max(30).nullable() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { setDocumentFolder, accountScope } = await import("../services/documentFolders");
      try {
        return { folders: await setDocumentFolder(db, accountScope(ctx.candidate.id), input.fileKey, input.folder) };
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Rangement impossible." });
      }
    }),

  /**
   * Recuperer le bilan du candidat
   */
  getMyBilan: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const { applications, bilans } = await import("../../drizzle/schema");

    // Recuperer l'application du candidat
    const app = await db
      .select()
      .from(applications)
      .where(eq(applications.candidateId, ctx.candidate.id))
      .orderBy(desc(applications.createdAt))
      .limit(1);

    if (!app || app.length === 0) {
      return {
        success: false,
        message: "Aucun dossier trouve",
        bilan: null,
      };
    }

    // Recuperer le bilan associe
    const bilanData = await db
      .select()
      .from(bilans)
      .where(eq(bilans.applicationId, app[0].id))
      .limit(1);

    if (!bilanData || bilanData.length === 0) {
      return {
        success: true,
        message: "Bilan non encore disponible",
        bilan: null,
      };
    }

    const bilan = bilanData[0];

    return {
      success: true,
      bilan: {
        id: bilan.id,
        score: bilan.score,
        verdict: bilan.verdict,
        strengths: bilan.strengths,
        weaknesses: bilan.weaknesses,
        recommendations: bilan.recommendations,
        status: bilan.status,
        createdAt: bilan.createdAt,
        sentAt: bilan.sentAt,
        validatedAt: bilan.validatedAt,
        adminNotes: bilan.adminNotes,
      },
    };
  }),

  markEvaluationReportViewed: candidateProcedure.mutation(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    const [application] = await db.select().from(applications)
      .where(eq(applications.candidateId, ctx.candidate.id))
      .orderBy(desc(applications.createdAt))
      .limit(1);
    if (!application?.evaluationReportPdfKey || application.evaluationDeliveryStatus !== "sent") {
      throw new TRPCError({ code: "NOT_FOUND", message: "Aucun bilan finalisé n’est disponible." });
    }
    if (!application.evaluationReportViewedAt) {
      const { recordBilanViewed } = await import("../services/bilanReceipts");
      await recordBilanViewed(db, application.id, "espace client");
    }
    return { success: true, firstViewedAt: application.evaluationReportViewedAt ?? new Date() };
  }),

  /**
   * Telecharger un document
   */
  downloadDocument: candidateProcedure
    .input(z.object({ documentId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const document = await db
        .select()
        .from(candidateFiles)
        .where(
          and(
            eq(candidateFiles.id, input.documentId),
            eq(candidateFiles.candidateId, ctx.candidate.id)
          )
        )
        .limit(1);

      if (!document || document.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Document non trouve",
        });
      }

      return {
        success: true,
        downloadUrl: document[0].fileUrl,
        fileName: document[0].fileName,
      };
    }),

  /**
   * Envoyer une question suite au bilan
   */
  sendBilanQuestion: candidateProcedure
    .input(z.object({
      candidateEmail: z.string().email().max(320),
      dossierNumber: z.string().max(50),
      question: z.string().min(10),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      try {
        const message = await db
          .insert(candidateMessages)
          .values({
            candidateId: ctx.candidate.id,
            senderRole: "candidate",
            content: `[QUESTION BILAN ${input.dossierNumber}]\n\n${input.question}`,
            isRead: false,
          })
          .$returningId();

        await alertStaffOfCandidateMessage({ candidateId: ctx.candidate.id, fullName: ctx.candidate.fullName, content: input.question, hasAttachment: false, kind: "question" });

        return {
          success: true,
          message: "Question envoyee avec succes",
          messageId: message[0].id,
        };
      } catch (err) {
        console.error("[Send Bilan Question] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de l'envoi de la question",
        });
      }
    }),

  /**
   * Demander un rendez-vous suite au bilan
   */
  requestBilanAppointment: candidateProcedure
    .input(z.object({
      preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide"),
      preferredTime: z.string().regex(/^\d{2}:\d{2}$/, "Heure invalide"),
      preferredContact: z.enum(["phone", "whatsapp", "email"]),
      reason: z.string().trim().min(4, "Motif requis").max(280, "Motif trop long"),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      try {
        const preferredAt = new Date(`${input.preferredDate}T${input.preferredTime}:00`);
        if (Number.isNaN(preferredAt.getTime()) || preferredAt.getTime() < Date.now() + 30 * 60 * 1000) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Choisissez un créneau futur d’au moins 30 minutes." });
        }
        const applicationRows = await db.select({ dossierNumber: applications.dossierNumber })
          .from(applications)
          .where(eq(applications.candidateId, ctx.candidate.id))
          .orderBy(desc(applications.createdAt))
          .limit(1);
        const dossierNumber = applicationRows[0]?.dossierNumber || (ctx.candidate as any).dossierNumber || "Dossier en cours d’attribution";
        const contactLabels = { phone: "Téléphone", whatsapp: "WhatsApp", email: "E-mail" } as const;
        const appointmentRequest = `[RENDEZ-VOUS]\n\nDossier : ${dossierNumber}\nCréneau souhaité : ${input.preferredDate} à ${input.preferredTime}\nCanal préféré : ${contactLabels[input.preferredContact]}\n\nMotif : ${input.reason}`;

        const message = await db
          .insert(candidateMessages)
          .values({
            candidateId: ctx.candidate.id,
            senderRole: "candidate",
            content: appointmentRequest,
            isRead: false,
          })
          .$returningId();

        await alertStaffOfCandidateMessage({ candidateId: ctx.candidate.id, fullName: ctx.candidate.fullName, content: `${input.preferredDate} à ${input.preferredTime} — ${input.reason}`, hasAttachment: false, kind: "rendez-vous" });

        return {
          success: true,
          message: "Demande de rendez-vous transmise pour confirmation humaine.",
          requestId: message[0].id,
          status: "pending_agency_confirmation" as const,
        };
      } catch (err) {
        console.error("[Request Bilan Appointment] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la demande de rendez-vous",
        });
      }
    }),

  // ── Tableau de bord client unifié complet ─────────────────────────────────
  getClientDashboardSummary: candidateProcedure
    .input(z.object({ selectedDossierNumber: z.string().trim().min(1).max(50).optional() }).optional())
    .query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const candidate = ctx.candidate;

    const [
      appRows,
      favFlights,
      evalRows,
      messageRows,
      fileRows,
      agencyDocRows,
    ] = await Promise.all([
      db.select().from(applications).where(eq(applications.candidateId, candidate.id)).orderBy(desc(applications.createdAt)).limit(20),
      db.select().from(favoriteFlights).where(eq(favoriteFlights.userId, candidate.id)).orderBy(desc(favoriteFlights.createdAt)).limit(50),
      db.select().from(evaluations).where(evaluationEmailMatches(candidate.email)).orderBy(desc(evaluations.createdAt)).limit(20),
      db.select().from(candidateMessages).where(eq(candidateMessages.candidateId, candidate.id)).orderBy(desc(candidateMessages.createdAt)).limit(200),
      db.select().from(candidateFiles).where(eq(candidateFiles.candidateId, candidate.id)).orderBy(desc(candidateFiles.uploadedAt)).limit(200),
      db.select({
        id: agencyDossierDocuments.id,
        dossierId: agencyDossierDocuments.dossierId,
        documentType: agencyDossierDocuments.documentType,
        documentName: agencyDossierDocuments.documentName,
        documentUrl: agencyDossierDocuments.documentUrl,
        fileSize: agencyDossierDocuments.fileSize,
        source: agencyDossierDocuments.source,
        uploadedBy: agencyDossierDocuments.uploadedBy,
        verificationStatus: agencyDossierDocuments.verificationStatus,
        verificationComment: agencyDossierDocuments.verificationComment,
        createdAt: agencyDossierDocuments.createdAt,
        updatedAt: agencyDossierDocuments.updatedAt,
      }).from(agencyDossierDocuments).innerJoin(agencyDossiers, eq(agencyDossierDocuments.dossierId, agencyDossiers.id)).where(agencyEmailMatches(candidate.email)).orderBy(desc(agencyDossierDocuments.createdAt)).limit(200),
    ]);

    // Pièces jointes à l'évaluation gratuite (avant même la création du compte) : elles comptent dans le coffre et la checklist,
    // sinon le candidat voit « Diplômes : à fournir » et renvoie une pièce déjà transmise.
    const evaluationIds = evalRows.map((evaluation) => evaluation.id);
    const evaluationUploads = evaluationIds.length
      ? await db.select({
          id: clientDocuments.id,
          evaluationId: clientDocuments.evaluationId,
          documentType: clientDocuments.documentType,
          documentName: clientDocuments.documentName,
          documentUrl: clientDocuments.documentUrl,
          fileSize: clientDocuments.fileSize,
          verificationStatus: clientDocuments.verificationStatus,
          verificationComment: clientDocuments.verificationComment,
          status: clientDocuments.status,
          createdAt: clientDocuments.createdAt,
        }).from(clientDocuments)
          .where(and(inArray(clientDocuments.evaluationId, evaluationIds), eq(clientDocuments.source, "online"), isNull(clientDocuments.uploadedByAdmin)))
          .orderBy(desc(clientDocuments.createdAt))
          .limit(50)
          .then((rows) => rows.map((row) => ({ ...row, source: "candidate_evaluation" as const })))
          .catch(() => [])
      : [];

    // Un candidat peut accumuler plusieurs lignes "applications" (nouvelle evaluation,
    // nouveau projet, etc.). Si l'une d'elles est payee, c'est elle qui doit rester
    // "active" meme si une ligne plus recente et non payee a ete creee depuis - sinon
    // le paiement confirme et le protocole d'accord a signer deviennent invisibles pour
    // le candidat (appRows est trie du plus recent au plus ancien).
    // Un candidat peut aussi ouvrir volontairement un second dossier en ligne pour un
    // autre projet (ex. Études puis Travail) : selectedDossierNumber permet au client de
    // choisir explicitement lequel afficher ; sans sélection, le comportement par défaut
    // ci-dessus (le payé, sinon le plus récent) est inchangé.
    const agencyDossierRows = await db
      .select()
      .from(agencyDossiers)
      .where(and(agencyEmailMatches(candidate.email), isNull(agencyDossiers.deletedAt)))
      .orderBy(desc(agencyDossiers.createdAt))
      .limit(10);
    // Protocole signé ou non pour chaque dossier agence (une requête groupée) : la carte de dossier affiche la bonne étape.
    const agencySignedByDossierId = await loadAgencyAgreementSignaturesByIds(db, agencyDossierRows.map((dossier) => dossier.id)).catch(() => new Map<number, unknown>());
    const onlineDossiers = [
      ...appRows.map((app) => ({
        dossierNumber: app.dossierNumber,
        visaType: app.visaType,
        destination: app.destination,
        dossierStatus: app.dossierStatus,
        paymentStatus: app.paymentStatus,
        agreementSigned: Boolean(app.agreementSigned),
        createdAt: app.createdAt,
        source: "online" as const,
      })),
      ...agencyDossierRows.map((dossier) => ({
        dossierNumber: `3M-AGN-${dossier.id.toString().padStart(4, "0")}`,
        visaType: dossier.visaType,
        destination: dossier.destination,
        dossierStatus: dossier.status,
        paymentStatus: dossier.initialPaymentStatus === "paid" ? "SUCCESS" : dossier.initialPaymentStatus === "pending" ? "PENDING" : "NOT_PAID",
        agreementSigned: agencySignedByDossierId.has(dossier.id),
        createdAt: dossier.createdAt,
        source: "agency" as const,
      })),
    ];
    // Un seul dossier de traitement actif, synchronisé client ↔ admin (persistance + sélection).
    const activeTreatmentNumber = resolveActiveDossierNumber({
      persistedActiveDossierNumber: (candidate as { activeDossierNumber?: string | null }).activeDossierNumber,
      selectedDossierNumber: input?.selectedDossierNumber,
      dossiers: onlineDossiers,
    });
    const selectedApp = activeTreatmentNumber
      ? appRows.find((app) => app.dossierNumber === activeTreatmentNumber) ?? null
      : null;
    const selectedAgency = activeTreatmentNumber
      ? agencyDossierRows.find((dossier) => `3M-AGN-${dossier.id.toString().padStart(4, "0")}` === activeTreatmentNumber) ?? null
      : null;
    // Si le candidat choisit explicitement une procédure agence (ex. 2ᵉ opportunité études),
    // on ne retombe pas sur une candidature en ligne d’un autre projet.
    const activeApp = selectedApp
      || (selectedAgency ? null : (appRows.find((app) => app.paymentStatus === "SUCCESS") || appRows[0] || null));
    const activeAgencyDossier = selectedAgency || (!selectedApp ? agencyDossierRows[0] : null) || null;
    const activeAgencyDossierNumber = activeAgencyDossier
      ? `3M-AGN-${activeAgencyDossier.id.toString().padStart(4, "0")}`
      : null;
    const agencyAgreementSignature = activeAgencyDossier && !activeApp
      ? await loadAgencyAgreementSignature(db, activeAgencyDossier.id)
      : null;
    // 1 dossier = 1 paiement : le jalon « payé » suit STRICTEMENT la procédure
    // sélectionnée (en ligne ou agence), jamais un OR sur les autres dossiers du compte.
    const selectedProcedurePaymentConfirmed = activeApp
      ? activeApp.paymentStatus === "SUCCESS"
      : Boolean(activeAgencyDossier && activeAgencyDossier.initialPaymentStatus === "paid");
    const selectedProcedurePaymentRequested = activeApp
      ? Boolean(activeApp.paymentOpeningRequestedAt || activeApp.activationRequestedAt)
      : Boolean(activeAgencyDossier);
    const agencyAgreementSigned = Boolean(agencyAgreementSignature);
    // Second protocole (N°02) d'un dossier d'agence : proposé par l'équipe après le N°01 signé, signé ici par le candidat.
    const agencySecondProtocol = activeAgencyDossier && !activeApp && agencyAgreementSigned
      ? await (await import("../services/agencySecondProtocol")).loadAgencySecondProtocol(db, activeAgencyDossier.id)
      : null;
    const candidateHasTrackedDossier = Boolean((candidate as any).dossierNumber)
      || candidate.dossierStatus !== "nouveau"
      || candidate.evaluationDeclarationStatus === "validated";
    // Un candidat peut cumuler une candidature en ligne (EVAL-AG-...) et un
    // dossier agence ouvert plus tard lors de l'activation (3M-AGN-...). Le
    // dossier agence, quand il existe, est celui réellement traité par
    // l'administration : il doit primer, sinon l'espace client continue
    // d'afficher l'ancienne référence même après l'activation.
    // Exception : si le candidat a explicitement choisi une candidature en ligne
    // (selectedApp), on conserve sa référence pour ne pas masquer le paiement
    // de cette procédure derrière le dossier agence d’un autre projet.
    const dashboardDossierNumber = selectedApp
      ? (activeApp?.dossierNumber || "N/A")
      : (activeAgencyDossierNumber
        || activeApp?.dossierNumber
        || (candidate as any).dossierNumber
        || (candidateHasTrackedDossier ? accountReference(candidate.id) : null)
        || "N/A");
    // Référence lue par le client : numéro de dossier actif « 3M-… » dès l'activation, référence de compte avant.
    // `dossierNumber` reste la clé technique (paiement, pièces) ; l'affichage passe par `reference`.
    const clientReference = resolveClientReference({
      candidateId: candidate.id,
      agencyDossier: (!selectedApp && activeAgencyDossier) ? { id: activeAgencyDossier.id, status: activeAgencyDossier.status, initialPaymentStatus: activeAgencyDossier.initialPaymentStatus } : null,
      onlineApplication: activeApp ? { dossierNumber: activeApp.dossierNumber, paymentStatus: activeApp.paymentStatus, paymentValidatedAt: (activeApp as any).paymentValidatedAt ?? null } : null,
    });
    const { resolveClientDocumentUrl } = await import("../services/resolveClientDocumentUrl");
    const teamOpenedDossier = agencyDossierRows.length > 0
      || (evaluationFirstGateActive({ declarationStatus: candidate.evaluationDeclarationStatus, hasEvaluation: evalRows.length > 0 })
        && await hasTeamOpenedDossier(db, { id: candidate.id, email: candidate.email }).catch(() => false));
    const synchronizedAgencyDocuments = await Promise.all(agencyDocRows.map(async (document) => ({
      ...document,
      documentUrl: await resolveClientDocumentUrl(document.documentUrl),
    })));
    const formOverrides = await loadFormOverrides(db);
    const clientEvaluations = evalRows.map((evaluation) => ({
      id: evaluation.id,
      referenceCode: evaluation.referenceCode,
      destinationCategory: evaluation.destinationCategory,
      destinationCountry: evaluation.destinationCountry,
      projectType: evaluation.projectType,
      status: evaluation.status,
      createdAt: evaluation.createdAt,
      receiptSentAt: evaluation.receiptSentAt,
      reviewDeadline: evaluation.reviewDeadline,
      reviewedAt: evaluation.reviewedAt,
      finalResponseSentAt: evaluation.finalResponseSentAt,
      reviewDraft: evaluation.finalResponseSentAt ? evaluation.reviewDraft : null,
      // Ses propres réponses du formulaire dynamique (visa, domaine, questions du parcours) : de quoi adapter l'espace client.
      projectDetails: parseClientProjectDetails(evaluation.projectDetailsJson, evaluation.destinationCountry, evaluation.projectType, formOverrides),
      declaredColumns: {
        educationLevel: evaluation.educationLevel ?? "",
        frenchLevel: evaluation.frenchLevel ?? "",
        englishLevel: evaluation.englishLevel ?? "",
      },
    }));

    const profileCompletion = computeProfileCompletion(candidate);
    const visaForPassport = activeAgencyDossier?.visaType || activeApp?.visaType || candidate.visaType;
    try {
      const { ensurePassportPhotoRequirementForActiveWorkDossier } = await import("../passportPhotoRequirementService");
      await ensurePassportPhotoRequirementForActiveWorkDossier(db, {
        id: candidate.id,
        email: candidate.email,
        fullName: candidate.fullName,
        dossierStatus: candidate.dossierStatus,
        visaType: visaForPassport,
        avatarVerificationReason: candidate.avatarVerificationReason,
      }, {
        hasAgencyDossier: Boolean(activeAgencyDossier),
        projectType: clientEvaluations[0]?.projectType ?? null,
      });
    } catch (error) {
      console.error("[getClientDashboardSummary] passport photo ensure failed", error);
    }
    const refreshedReason = (await db.select({
      avatarVerificationReason: candidates.avatarVerificationReason,
      avatarVerificationStatus: candidates.avatarVerificationStatus,
      avatarUrl: candidates.avatarUrl,
    }).from(candidates).where(eq(candidates.id, candidate.id)).limit(1))[0];
    const { requiresPassportPhotoUpload } = await import("../../shared/passportPhotoRequirement");
    const passportPhotoRequired = requiresPassportPhotoUpload({
      dossierStatus: candidate.dossierStatus,
      hasAgencyDossier: Boolean(activeAgencyDossier) || isActivatedStatus(candidate.dossierStatus),
      visaType: visaForPassport,
      projectType: clientEvaluations[0]?.projectType ?? null,
      avatarVerificationReason: refreshedReason?.avatarVerificationReason ?? candidate.avatarVerificationReason,
    });

    // Preuve de reçu pour LA procédure active uniquement (lecture seule).
    let paymentReceipt: { approved: boolean; approvedAt: Date | null; amount: string | null } = {
      approved: false,
      approvedAt: null,
      amount: null,
    };
    if (selectedProcedurePaymentConfirmed) {
      const receiptDossier = (activeApp?.dossierNumber || activeAgencyDossierNumber || "").trim().toUpperCase();
      const receiptEmail = candidate.email.trim().toLowerCase();
      try {
        const approvals = await db
          .select({
            dossierNumber: paymentReceiptApprovals.dossierNumber,
            candidateEmail: paymentReceiptApprovals.candidateEmail,
            approvedAt: paymentReceiptApprovals.approvedAt,
            amount: paymentReceiptApprovals.amount,
          })
          .from(paymentReceiptApprovals)
          .where(eq(paymentReceiptApprovals.candidateEmail, candidate.email))
          .orderBy(desc(paymentReceiptApprovals.approvedAt))
          .limit(20);
        const match = approvals.find((row) => row.dossierNumber.trim().toUpperCase() === receiptDossier)
          || approvals.find((row) => row.candidateEmail.trim().toLowerCase() === receiptEmail)
          || null;
        if (match?.approvedAt) {
          paymentReceipt = { approved: true, approvedAt: match.approvedAt, amount: match.amount ?? null };
        }
      } catch (receiptError) {
        console.warn("[getClientDashboardSummary] payment receipt lookup skipped", receiptError);
      }
    }

    const agreementSignedEmailSent = (Boolean(activeApp?.agreementSigned) || agencyAgreementSigned)
      ? await loadAgreementSignedEmailStatus(db, [
          { source: "online", id: activeApp?.agreementSigned ? activeApp.id : null },
          { source: "agency", id: agencyAgreementSigned ? activeAgencyDossier?.id : null },
        ]).catch(() => null)
      : null;
    const dashboardHiddenIds = await loadHiddenMessageIds(db, candidate.id);
    const visibleMessageRows = (messageRows as Array<{ id: number; content?: string | null; attachmentUrl?: string | null; senderRole?: string | null }>).filter((message) => !dashboardHiddenIds.has(message.id) && (Boolean(message.attachmentUrl) || message.senderRole === "candidate" || !isJunkMessage(message.content))) as typeof messageRows;
    return {
      profileCompletion,
      passportPhotoRequired,
      candidate: {
        id: candidate.id,
        fullName: candidate.fullName,
        email: candidate.email,
        phone: candidate.phone,
        destination: candidate.destination,
        preferredDestinations: candidate.preferredDestinations ?? null,
        avatarUrl: refreshedReason?.avatarUrl || (candidate as any).avatarUrl || null,
        avatarVerificationStatus: refreshedReason?.avatarVerificationStatus ?? candidate.avatarVerificationStatus,
        avatarVerificationMethod: candidate.avatarVerificationMethod,
        avatarVerifiedAt: candidate.avatarVerifiedAt,
        avatarVerificationReason: refreshedReason?.avatarVerificationReason ?? candidate.avatarVerificationReason,
        passportPhotoRequired,
        passportNumber: (candidate as any).passportNumber || null,
        dossierNumber: dashboardDossierNumber,
        reference: clientReference,
        dossierStatus: activeApp?.dossierStatus || (candidate as any).dossierStatus || activeAgencyDossier?.status || "evaluation",
        visaType: visaForPassport ?? candidate.visaType ?? null,
        evaluationDeclarationStatus: candidate.evaluationDeclarationStatus,
        evaluationDeclaredAt: candidate.evaluationDeclaredAt,
        evaluationReviewedAt: candidate.evaluationReviewedAt,
        evaluationReviewedBy: candidate.evaluationReviewedBy,
        evaluationReviewNote: candidate.evaluationReviewNote,
        createdAt: candidate.createdAt,
      },
      activeTreatmentDossierNumber: activeTreatmentNumber
        || activeApp?.dossierNumber
        || activeAgencyDossierNumber
        || null,
      activeDossier: activeApp,
      activeAgencyDossier: activeAgencyDossier
        ? {
            id: activeAgencyDossier.id,
            dossierNumber: activeAgencyDossierNumber,
            destination: activeAgencyDossier.destination,
            visaType: activeAgencyDossier.visaType,
            status: activeAgencyDossier.status,
            paymentStatus: activeAgencyDossier.initialPaymentStatus === "paid" ? "SUCCESS" : activeAgencyDossier.initialPaymentStatus === "pending" ? "PENDING" : "NOT_PAID",
            initialPaymentStatus: activeAgencyDossier.initialPaymentStatus,
            createdAt: activeAgencyDossier.createdAt,
            agreementSigned: agencyAgreementSigned,
            agreementSignedAt: agencyAgreementSignature?.signedAt ?? null,
            agreementSignatureName: agencyAgreementSignature?.signatureName ?? null,
            signedProtocolPdfUrl: agencyAgreementSignature?.pdfUrl ?? null,
          }
        : null,
      workflow: {
        // Paiement de LA procédure affichée uniquement (jamais un OR sur les sœurs).
        paymentConfirmed: selectedProcedurePaymentConfirmed,
        paymentOpeningRequested: selectedProcedurePaymentRequested,
        paymentReceiptApproved: paymentReceipt.approved,
        paymentReceiptApprovedAt: paymentReceipt.approvedAt,
        paymentReceiptAmount: paymentReceipt.amount,
        evaluationClientConfirmed: Boolean(activeApp?.evaluationClientConfirmedAt),
        activationRequested: Boolean(activeApp?.activationRequestedAt) || Boolean(activeAgencyDossier && !activeApp),
        appointmentUnlocked: Boolean(activeApp?.activationRequestedAt) || Boolean(activeAgencyDossier && !activeApp),
        agreementSigned: Boolean(activeApp?.agreementSigned) || agencyAgreementSigned,
        /** true : l’exemplaire signé est parti par e-mail ; false : échec ; null : inconnu (ne rien promettre). */
        agreementSignedEmailSent,
        showAgreementAfterPayment: Boolean(
          (activeApp && activeApp.paymentStatus === "SUCCESS" && !activeApp.agreementSigned)
          || (!activeApp && activeAgencyDossier && activeAgencyDossier.initialPaymentStatus === "paid" && !agencyAgreementSigned)
        ),
        secondAgreementReady: Boolean(activeApp?.secondAgreementReadyAt) || Boolean(agencySecondProtocol),
        secondAgreementSigned: Boolean(activeApp?.secondAgreementSigned) || Boolean(agencySecondProtocol?.signed),
        secondAgreementEmployer: activeApp?.secondAgreementEmployer ?? agencySecondProtocol?.employer ?? null,
        secondAgreementPosition: activeApp?.secondAgreementPosition ?? agencySecondProtocol?.position ?? null,
        secondAgreementFormula: activeApp?.secondAgreementFormula ?? agencySecondProtocol?.signed?.formulaChosen ?? null,
        showSecondAgreement: Boolean(
          (activeApp
            && activeApp.agreementSigned
            && activeApp.secondAgreementReadyAt
            && !activeApp.secondAgreementSigned)
          || (agencySecondProtocol && !agencySecondProtocol.signed)
        ),
        // Dossier ouvert par l'équipe (agence ou 360) : les onglets Dossier et Documents restent ouverts,
        // sinon les pièces déposées par l'agence sont invisibles pour le client.
        evaluationRequired: evaluationFirstGateActive({ declarationStatus: candidate.evaluationDeclarationStatus, hasEvaluation: evalRows.length > 0, teamOpenedDossier }),
        teamOpenedDossier,
        requestedService: activeApp
          ? {
              destination: activeApp.destination || candidate.destination || null,
              projectType: (activeApp as any).projectType || clientEvaluations[0]?.projectType || null,
              dossierNumber: activeApp.dossierNumber,
            }
          : activeAgencyDossier
            ? {
                destination: activeAgencyDossier.destination || candidate.destination || null,
                projectType: activeAgencyDossier.visaType || clientEvaluations[0]?.projectType || null,
                dossierNumber: activeAgencyDossierNumber,
              }
            : null,
      },
      applications: appRows,
      onlineDossiers,
      favoriteFlights: favFlights,
      evaluations: clientEvaluations,
      // Messages vides ou de test : masqués côté candidat (jamais supprimés, l'équipe les voit toujours).
      messages: visibleMessageRows,
      candidateFiles: fileRows,
      evaluationUploads,
      agencyDocuments: synchronizedAgencyDocuments,
      stats: {
        totalEvaluations: clientEvaluations.length,
        totalFavoriteFlights: favFlights.length,
        totalDocuments: fileRows.length + agencyDocRows.length + evaluationUploads.length,
        unreadMessages: visibleMessageRows.filter((m: any) => m.senderRole === "advisor" && !m.isRead).length,
        profileCompletionPercent: profileCompletion.percent,
      },
    };
  }),

  /**
   * Active le dossier de traitement côté client ET admin.
   * Ouvrir / sélectionner un dossier le rend le seul dossier traité ; un second dossier
   * s’active avec sa propre référence et son propre paiement.
   */
  setActiveDossier: candidateProcedure
    .input(z.object({ dossierNumber: z.string().trim().min(3).max(50) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const dossierNumber = input.dossierNumber.trim();
      const [online] = await db
        .select({ id: applications.id })
        .from(applications)
        .where(and(eq(applications.candidateId, ctx.candidate.id), eq(applications.dossierNumber, dossierNumber), isNull(applications.deletedAt)))
        .limit(1);
      let allowed = Boolean(online);
      if (!allowed && /^3M-AGN-\d+$/i.test(dossierNumber)) {
        const agencyId = Number(dossierNumber.replace(/^3M-AGN-/i, ""));
        if (Number.isFinite(agencyId) && agencyId > 0) {
          const [agency] = await db
            .select({ id: agencyDossiers.id })
            .from(agencyDossiers)
            .where(and(eq(agencyDossiers.id, agencyId), agencyEmailMatches(ctx.candidate.email), isNull(agencyDossiers.deletedAt)))
            .limit(1);
          allowed = Boolean(agency);
        }
      }
      if (!allowed) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Ce dossier n’appartient pas à votre compte." });
      }
      await db
        .update(candidates)
        .set({ activeDossierNumber: dossierNumber, activeDossierSetAt: new Date() })
        .where(eq(candidates.id, ctx.candidate.id));
      return { success: true as const, activeDossierNumber: dossierNumber };
    }),

  saveDestinationComparison: candidateProcedure
    .input(z.object({
      primaryDestinationId: z.string().trim().min(2).max(180),
      secondaryDestinationId: z.string().trim().min(2).max(180),
    }).refine((input) => input.primaryDestinationId !== input.secondaryDestinationId, {
      message: "Choisissez deux destinations différentes.",
      path: ["secondaryDestinationId"],
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const where = and(
        eq(savedDestinationComparisons.candidateId, ctx.candidate.id),
        eq(savedDestinationComparisons.primaryDestinationId, input.primaryDestinationId),
        eq(savedDestinationComparisons.secondaryDestinationId, input.secondaryDestinationId),
      );
      const existing = await db.select().from(savedDestinationComparisons).where(where).limit(1);
      if (existing[0]) {
        await db.update(savedDestinationComparisons).set({ updatedAt: new Date() }).where(eq(savedDestinationComparisons.id, existing[0].id));
        return { comparison: { ...existing[0], updatedAt: new Date() }, alreadySaved: true };
      }
      const inserted = await db.insert(savedDestinationComparisons).values({
        candidateId: ctx.candidate.id,
        primaryDestinationId: input.primaryDestinationId,
        secondaryDestinationId: input.secondaryDestinationId,
      }).$returningId();
      const [comparison] = await db.select().from(savedDestinationComparisons).where(eq(savedDestinationComparisons.id, inserted[0].id)).limit(1);
      return { comparison, alreadySaved: false };
    }),

  listSavedDestinationComparisons: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
    return db.select().from(savedDestinationComparisons)
      .where(eq(savedDestinationComparisons.candidateId, ctx.candidate.id))
      .orderBy(desc(savedDestinationComparisons.updatedAt))
      .limit(50);
  }),

  removeSavedDestinationComparison: candidateProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
      const row = await db.select({ id: savedDestinationComparisons.id }).from(savedDestinationComparisons)
        .where(and(eq(savedDestinationComparisons.id, input.id), eq(savedDestinationComparisons.candidateId, ctx.candidate.id))).limit(1);
      if (!row[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Comparaison introuvable." });
      await db.delete(savedDestinationComparisons).where(eq(savedDestinationComparisons.id, input.id));
      return { success: true };
    }),

  shareFlightFavoriteEmail: candidateProcedure
    .input(z.object({
      flightId: z.number().int().positive(),
      recipientEmail: z.string().email().max(320),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [favorite] = await db.select().from(favoriteFlights).where(and(eq(favoriteFlights.id, input.flightId), eq(favoriteFlights.userId, ctx.candidate.id))).limit(1);
      if (!favorite) throw new TRPCError({ code: "NOT_FOUND", message: "Vol favori introuvable." });

      let flight: Record<string, any> = {};
      try {
        flight = JSON.parse(favorite.flightData) as Record<string, any>;
      } catch {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Les données de cet itinéraire sont invalides." });
      }
      const departureCity = String(flight.departureCity || flight.departure || "Départ");
      const arrivalCity = String(flight.arrivalCity || flight.arrival || "Destination");
      const subject = `Itinéraire de vol 3M TRAVEL AGENCY : ${departureCity} ➔ ${arrivalCity}`;
      const textBody = `Bonjour,\n\nVoici un itinéraire de vol partagé par ${ctx.candidate.fullName} via 3M TRAVEL AGENCY :\n\nTrajet : ${departureCity} vers ${arrivalCity}\nCompagnie : ${String(flight.airline || "À confirmer")}\nPrix estimé : ${String(flight.price ?? "À confirmer")} ${String(flight.currency || "XAF")}\nCabine : ${String(flight.cabinClass || "Économique")}\nDate : ${String(flight.departureDate || "Libre")}\n\nContactez-nous pour réserver dès maintenant !\n3M TRAVEL AGENCY — hello@3mtravelagency.com`;

      try {
        await sendGenericEmail({
          to: input.recipientEmail,
          subject,
          html: `<p>${esc(textBody).replace(/\n/g, "<br />")}</p>`,
        });
      } catch {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Échec de l’envoi de l’e-mail." });
      }

      return { success: true, recipientEmail: input.recipientEmail };
    }),
});
