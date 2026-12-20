import { z } from "zod";
import { inspectAndRecord } from "../services/documentIntakeStore";
import { canonicalCountry, normalizeDestination } from "../../shared/dataCoherence";
import { triggerBilanAuto } from "../services/bilanAuto/runtime";
import { TRPCError } from "@trpc/server";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { clientDocuments, evaluations } from "../../drizzle/schema";
import { storagePut } from "../storage";
import { CV_MAX_BASE64_LENGTH } from "../../shared/evaluationCv";
import { multiProjectEvaluationGap } from "../../shared/evaluationFormRequirements";
import { buildAiGuidance, collectDeclaredResponses, CRS_REQUIRED_MESSAGE, missingCrsAnswers, resolveDynamicForm, sanitizeProjectDetails } from "../../shared/dynamicForm";
import { loadFormOverrides } from "../services/formOverrides";
import { EVALUATION_SUBMISSION_LIMITS, createSubmissionGuard } from "../_core/publicRateLimit";
import { notifyOwner } from "../_core/notification";
import { notifyAdmins } from "./adminNotifications";
import { generateDossierCode } from "../utils/generateDossierCode";
import { sendEvaluationReceptionEmail } from "../emailService";
import { extractCVFieldsForForm, extractCVFieldsFromImage, extractCVFieldsWithStatus, extractTextFromPDF, getPdfPageCount } from "../aiEvaluationService";
import { generateGeminiEvaluationDraft } from "../geminiEvaluationDraftService";
import { openStructuredEvaluation } from "../services/structuredEvaluationPipeline";
import { logger } from "../_core/logger";
import { and, count, desc, eq } from "drizzle-orm";
import { createHmac, timingSafeEqual } from "node:crypto";
import { candidateProcedure } from "./candidate";
import { requireValidAdminSession } from "./adminAuth";
import { loadStoredCvBuffer } from "../services/cvTextLoader";
import { evaluationEmailMatches } from "../services/evaluationEmail";

/** Freine l'envoi en rafale et l'usage des formulaires publics pour écrire à des tiers (e-mail de réception). */
export const evaluationSubmissionGuard = createSubmissionGuard(EVALUATION_SUBMISSION_LIMITS);

const visaTypeEnum = z.enum([
  "schengen_etude",
  "schengen_tourisme",
  "schengen_travail",
  "canada_rp",
  "canada_etude",
  "canada_tourisme",
  "autre",
]);

const destinationCategoryEnum = z.enum(["schengen", "canada", "autre"]);
const acquisitionSourceEnum = z.enum(["facebook", "whatsapp", "direct", "other"]);
const DOCUMENT_UPLOAD_TTL_MS = 30 * 60 * 1000;
const MAX_EVALUATION_DOCUMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_EVALUATION_DOCUMENT_MIME_TYPES = new Set(["application/pdf", "application/x-pdf", "text/pdf", "application/octet-stream", "image/jpeg", "image/png"]);
const evaluationDocumentTypeEnum = z.enum(["passport", "cv", "diploma", "certificate", "birth_certificate", "bank_statement", "language_test", "educational_transcript", "proof_of_residence", "other"]);
const orientationAlternativeCandidates: Record<string, string[]> = {
  Canada: ["France", "Belgique", "Allemagne", "Luxembourg", "Royaume-Uni"],
  Luxembourg: ["France", "Belgique", "Allemagne", "Canada"],
  France: ["Belgique", "Allemagne", "Luxembourg", "Canada"],
  Belgique: ["France", "Allemagne", "Luxembourg", "Canada"],
  Allemagne: ["France", "Belgique", "Luxembourg", "Canada"],
  "Royaume-Uni": ["Canada", "France", "Belgique", "Allemagne"],
};

function hasExpectedEvaluationSignature(fileName: string, mimeType: string, buffer: Buffer): boolean {
  const startsWith = (...signature: number[]) => signature.every((value, index) => buffer[index] === value);
  const normalizedMime = mimeType.toLowerCase().trim();
  if (new Set(["application/pdf", "application/x-pdf", "text/pdf", "application/octet-stream"]).has(normalizedMime)) {
    return /\.pdf$/i.test(fileName) && startsWith(0x25, 0x50, 0x44, 0x46);
  }
  if (normalizedMime === "image/png") return startsWith(0x89, 0x50, 0x4e, 0x47);
  if (normalizedMime === "image/jpeg") return startsWith(0xff, 0xd8, 0xff);
  return false;
}

function getEvaluationUploadSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Configuration de sécurité des documents indisponible." });
  return secret;
}

export function createEvaluationUploadToken(evaluationId: number, email: string): string {
  const expiresAt = Date.now() + DOCUMENT_UPLOAD_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ evaluationId, email: email.toLowerCase(), expiresAt })).toString("base64url");
  const signature = createHmac("sha256", getEvaluationUploadSecret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyEvaluationUploadToken(token: string, evaluationId: number, email: string): void {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) throw new TRPCError({ code: "FORBIDDEN", message: "Lien de dépôt invalide ou expiré." });
  const expected = createHmac("sha256", getEvaluationUploadSecret()).update(payload).digest("base64url");
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new TRPCError({ code: "FORBIDDEN", message: "Lien de dépôt invalide ou expiré." });
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { evaluationId: number; email: string; expiresAt: number };
    if (parsed.evaluationId !== evaluationId || parsed.email !== email.toLowerCase() || !Number.isFinite(parsed.expiresAt) || parsed.expiresAt < Date.now()) throw new Error("invalid");
  } catch {
    throw new TRPCError({ code: "FORBIDDEN", message: "Lien de dépôt invalide ou expiré." });
  }
}

const evaluationInput = z.object({
  // État civil & famille
  fullName: z.string().min(2, "Le nom complet est requis").max(255),
  email: z.string().trim().toLowerCase().email("Email invalide").max(320),
  phone: z.string().min(8, "Numéro de téléphone invalide").max(50),
  dateOfBirth: z.string().max(20).optional(),
  nationality: z.string().max(100).optional(),
  cityOfResidence: z.string().max(100).optional(),
  maritalStatus: z.string().max(50).optional(),
  numberOfDependents: z.number().min(0).max(20).optional(),
  // Études & académique
  educationLevel: z.string().max(100).optional(),
  diplomaTitle: z.string().max(255).optional(),
  graduationYear: z.string().max(10).optional(),
  fieldOfStudy: z.string().max(150).optional(),
  // Expérience professionnelle
  employmentStatus: z.string().max(100).optional(),
  currentJobTitle: z.string().max(150).optional(),
  yearsOfExperience: z.string().max(10).optional(),
  industrySector: z.string().max(100).optional(),
  mainTasks: z.string().max(2000).optional(),
  // Compétences linguistiques
  frenchLevel: z.string().max(50).optional(),
  englishLevel: z.string().max(50).optional(),
  languageTestsTaken: z.string().max(100).optional(),
  // Projet & destination
  destinationCategory: destinationCategoryEnum,
  destinationCountry: z.string().max(100).optional(),
  visaType: visaTypeEnum,
  travelReason: z.string().max(1000).optional(),
  availableBudget: z.string().max(50).optional(),
  // Parcours choisi et réponses propres au projet
  projectType: z.enum(["travail", "etudes", "tourisme", "evisa", "immigration"]).optional(),
  projectDetails: z.record(z.string(), z.string().max(1000)).optional(),
  // Historique & antécédents
  priorVisaRefusal: z.boolean().optional(),
  priorVisaRefusalCountry: z.string().max(100).optional(),
  criminalRecord: z.boolean().optional(),
  familyAbroad: z.boolean().optional(),
  // Message
  message: z.string().max(4000).optional(),
  // CV en base64 : 5 Mo maximum une fois décodé (le formulaire annonce cette limite ; l'ancienne borne de 2 Mo d'encodage
  // rejetait tout CV de plus d'environ 1,5 Mo). Sans CV, l'évaluation ne peut pas être publiée.
  cvBase64: z.string().max(CV_MAX_BASE64_LENGTH).optional(),
  cvFileName: z.string().max(255).optional(),
  cvMimeType: z.string().max(100).optional(),
  // Attribution de campagne pour relier l’entrée Facebook/WhatsApp au dossier
  acquisitionSource: acquisitionSourceEnum.default("direct"),
  acquisitionCampaign: z.string().trim().max(160).optional(),
  geminiAnalysisConsent: z.boolean().default(false),
  /** Accord DISTINCT (décoché par défaut) pour que l'outil d'analyse lise le texte du CV joint. */
  cvAnalysisConsent: z.boolean().default(false),
});

// Schéma pour le formulaire multi-projets
const multiProjectEvaluationInput = z.object({
  // Étape 1 : Infos générales
  fullName: z.string().min(2, "Le nom complet est requis").max(255),
  email: z.string().trim().toLowerCase().email("Email invalide").max(320),
  whatsappPhone: z.string().min(8, "Numéro WhatsApp invalide").max(50),
  age: z.number().int().min(16).max(100).optional(),
  currentCity: z.string().max(100).optional(),
  nationality: z.string().max(100).optional(),
  destinationCategory: destinationCategoryEnum,
  destinationCountry: z.string().min(2, "Pays de destination requis").max(100),
  projectType: z.enum(["travail", "etudes", "tourisme"]),

  // Étape 2 : Champs conditionnels
  // TRAVAIL
  sector: z.string().max(150).optional(),
  yearsOfExperience: z.number().int().min(0).max(60).optional(),
  educationLevel: z.string().max(100).optional(),
  languages: z.string().max(255).optional(),
  cvAvailable: z.boolean().optional(),
  hasCvDocument: z.boolean().optional(),
  hasDiplomaDocument: z.boolean().optional(),
  hasTranscriptDocument: z.boolean().optional(),

  // ÉTUDES
  studyCycle: z.enum(["bac", "bts_dut", "licence", "master", "doctorat", "formation_pro", "autre"]).optional(),
  diplomaLevel: z.string().max(100).optional(),
  averageGrade: z.string().max(10).optional(),
  admissionLetter: z.boolean().optional(),
  financialGuarantee: z.string().max(255).optional(),
  transcriptAvailable: z.boolean().optional(),

  // TOURISME / VISITEURS
  visitorStatus: z.enum(["chef_entreprise", "employe", "particulier"]).optional(),
  visitReason: z.string().max(1000).optional(),
  travelHistory: z.string().max(1000).optional(),
  previousRefusal: z.boolean().optional(),
  socialTies: z.string().max(1000).optional(),
  cvLink: z.string().url("Lien CV invalide").or(z.literal("")).optional(),
  canadaLanguageTest: z.string().max(500).optional(),
  canadaStudyPlan: z.string().max(1000).optional(),
  luxEmployerStatus: z.enum(["aucun", "candidatures", "contact", "offre"]).optional(),
  luxAademStatus: z.string().max(500).optional(),
  franceProjectStatus: z.string().max(500).optional(),
  belgiumRegion: z.string().max(120).optional(),
  germanyLanguageLevel: z.string().max(120).optional(),
  germanyRecognitionStatus: z.string().max(500).optional(),
  geminiAnalysisConsent: z.boolean().default(false),
  // Visa ou programme, domaine et réponses propres au parcours (formulaire dynamique) : nettoyés côté serveur avant tout enregistrement.
  programId: z.string().max(80).optional(),
  domainId: z.string().max(40).optional(),
  projectAnswers: z.record(z.string().max(60), z.string().max(1000)).optional(),
  dynamicResponses: z.array(z.object({
    question: z.string().trim().min(3).max(260),
    answer: z.string().trim().min(1).max(1000),
  })).max(12).default([]),
}).superRefine((value, ctx) => {
  const gap = multiProjectEvaluationGap({
    projectType: value.projectType,
    sector: value.sector,
    yearsOfExperience: value.yearsOfExperience,
    languages: value.languages,
    educationLevel: value.educationLevel,
    studyCycle: value.studyCycle,
    diplomaLevel: value.diplomaLevel,
    financialGuarantee: value.financialGuarantee,
    visitReason: value.visitReason,
    visitorStatus: value.visitorStatus,
    cvAvailable: value.cvAvailable,
    cvLink: value.cvLink,
    hasCvDocument: value.hasCvDocument,
    hasDiplomaDocument: value.hasDiplomaDocument,
    hasTranscriptDocument: value.hasTranscriptDocument,
    transcriptAvailable: value.transcriptAvailable,
  });
  if (gap) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: gap });
  }
});

export const evaluationRouter = router({
  geminiOrientationPreview: publicProcedure.input(z.object({ destinationCountry: z.string().min(2).max(80), projectType: z.enum(["travail", "etudes", "tourisme"]), nationality: z.string().max(120).optional(), age: z.number().int().min(16).max(100).optional(), sector: z.string().max(300).optional(), yearsOfExperience: z.number().min(0).max(80).optional(), educationLevel: z.string().max(120).optional(), languages: z.string().max(500).optional(), financialGuarantee: z.string().max(500).optional(), countryDetails: z.record(z.string(), z.union([z.string().max(1000), z.number(), z.boolean()])).default({}), consent: z.literal(true) })).mutation(async ({ input }) => {
    const alternatives = (orientationAlternativeCandidates[canonicalCountry(input.destinationCountry)?.name ?? input.destinationCountry] ?? ["Canada", "France", "Belgique", "Allemagne", "Luxembourg"]).filter((country) => country !== input.destinationCountry);
    return generateGeminiEvaluationDraft({ destinationCountry: input.destinationCountry, projectType: input.projectType, nationality: input.nationality, age: input.age, sector: input.sector, yearsOfExperience: input.yearsOfExperience, educationLevel: input.educationLevel, languages: input.languages, financialGuarantee: input.financialGuarantee, countryDetails: input.countryDetails, alternativeCountries: alternatives }).catch((error: unknown) => {
      // Service d'IA indisponible ou non configuré : message clair, le candidat poursuit avec le questionnaire standard.
      logger.warn("evaluation.orientation_preview.unavailable", { reason: error instanceof Error ? error.message.slice(0, 200) : "inconnu" });
      throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Les questions personnalisées sont momentanément indisponibles. Vous pouvez poursuivre avec le questionnaire standard." });
    });
  }),

  submitEvaluation: publicProcedure
    .input(multiProjectEvaluationInput)
    .mutation(async ({ input, ctx }) => {
      evaluationSubmissionGuard.assertAllowed(ctx?.req, input.email);
      const db = await getDb();
      if (!db) {
        throw new Error("Base de données non disponible");
      }

      const formOverrides = await loadFormOverrides(db);
      const publicDetails = sanitizeProjectDetails({ country: input.destinationCountry, projectType: input.projectType, overrides: formOverrides }, { ...(input.projectAnswers ?? {}), ...(input.programId ? { programId: input.programId } : {}), ...(input.domainId ? { domainId: input.domainId } : {}) });
      // Canada, résidence permanente : le calculateur CRS est obligatoire (contrôlé ici, pas seulement dans le navigateur).
      if (missingCrsAnswers({ country: input.destinationCountry, projectType: input.projectType, details: publicDetails, overrides: formOverrides }).length > 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: CRS_REQUIRED_MESSAGE });
      }
      // Pays, zone et code de visa viennent du pays canonique et du projet (plus de liste de pays codée en dur, plus de zone saisie librement).
      const destination = normalizeDestination({ destinationCountry: input.destinationCountry, destinationCategory: input.destinationCategory, projectType: input.projectType });
      if (destination.corrections.length > 0) logger.info("evaluation.destination_normalized", { corrections: destination.corrections });
      const dossierCode = generateDossierCode();
      const reviewDeadline = new Date(Date.now() + 24 * 60 * 60 * 1000);
      // Créer un enregistrement d'évaluation multi-projets
      const evaluationData = {
        fullName: input.fullName,
        email: input.email,
        phone: input.whatsappPhone,
        nationality: input.nationality,
        cityOfResidence: input.currentCity,
        dateOfBirth: undefined,
        destinationCategory: destination.destinationCategory,
        destinationCountry: destination.destinationCountry || input.destinationCountry,
        visaType: destination.visaType,
        projectType: input.projectType,
        projectDetailsJson: JSON.stringify({
          destinationCountry: input.destinationCountry,
          projectType: input.projectType,
          age: input.age,
          cvLink: input.cvLink,
          currentCity: input.currentCity,
          sector: input.sector,
          yearsOfExperience: input.yearsOfExperience,
          educationLevel: input.educationLevel,
          languages: input.languages,
          cvAvailable: input.cvAvailable,
          hasCvDocument: input.hasCvDocument,
          hasDiplomaDocument: input.hasDiplomaDocument,
          hasTranscriptDocument: input.hasTranscriptDocument,
          studyCycle: input.studyCycle,
          diplomaLevel: input.diplomaLevel,
          averageGrade: input.averageGrade,
          admissionLetter: input.admissionLetter,
          financialGuarantee: input.financialGuarantee,
          transcriptAvailable: input.transcriptAvailable,
          visitorStatus: input.visitorStatus,
          visitReason: input.visitReason,
          travelHistory: input.travelHistory,
          previousRefusal: input.previousRefusal,
          socialTies: input.socialTies,
          canadaLanguageTest: input.canadaLanguageTest,
          canadaStudyPlan: input.canadaStudyPlan,
          luxEmployerStatus: input.luxEmployerStatus,
          luxAademStatus: input.luxAademStatus,
          franceProjectStatus: input.franceProjectStatus,
          belgiumRegion: input.belgiumRegion,
          germanyLanguageLevel: input.germanyLanguageLevel,
          germanyRecognitionStatus: input.germanyRecognitionStatus,
          preparatoryAnalysisConsent: input.geminiAnalysisConsent,
          preparatoryAnalysisConsentRecordedAt: input.geminiAnalysisConsent ? new Date().toISOString() : null,
          ...publicDetails,
          dynamicResponses: input.dynamicResponses,
        }),
        cvFileUrl: undefined,
        cvFileName: undefined,
        referenceCode: dossierCode,
        reviewDeadline,
        status: "pending" as const,
      };

      const inserted = await db.insert(evaluations).values(evaluationData).$returningId();
      const evaluationId = inserted[0]?.id;
      if (!evaluationId) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "La référence d’évaluation n’a pas pu être créée." });
      // Évaluation à validation administrateur obligatoire : le dossier « reçu » est créé tout de suite, l'analyse IA
      // (interne, soumise au consentement) tourne en arrière-plan. Ne lève jamais : la soumission du candidat prime.
      await openStructuredEvaluation(evaluationId);
      if (input.geminiAnalysisConsent) {
        const alternatives = (orientationAlternativeCandidates[canonicalCountry(input.destinationCountry)?.name ?? input.destinationCountry] ?? ["Canada", "France", "Belgique", "Allemagne", "Luxembourg"]).filter((country) => country !== input.destinationCountry);
        // Questions et réponses lisibles (formulaire dynamique puis questions complémentaires de l'IA), toutes conservées.
        const declared = collectDeclaredResponses({ ...(publicDetails ?? {}), dynamicResponses: input.dynamicResponses }, { country: input.destinationCountry, projectType: input.projectType, overrides: formOverrides });
        const dynamicDetails: Record<string, string> = {
          ...(publicDetails?.programLabel ? { programme: publicDetails.programLabel } : {}),
          ...(publicDetails?.domainLabel ? { domaine: publicDetails.domainLabel } : {}),
          ...Object.fromEntries(declared.flatMap((response, index) => [[`question_complementaire_${index + 1}`, response.question], [`reponse_complementaire_${index + 1}`, response.answer]])),
        };
        const publicGuidance = buildAiGuidance(
          resolveDynamicForm({ country: input.destinationCountry, projectType: input.projectType, programId: publicDetails?.programId, domainId: publicDetails?.domainId, overrides: formOverrides }),
          { ...(publicDetails ?? {}), educationLevel: input.educationLevel ?? "", languages: input.languages ?? "" },
        );
        void (async () => {
          try {
            const draft = await generateGeminiEvaluationDraft({
              destinationCountry: input.destinationCountry,
              projectType: input.projectType,
              nationality: input.nationality,
              age: input.age,
              sector: input.sector,
              yearsOfExperience: input.yearsOfExperience,
              educationLevel: input.educationLevel,
              languages: input.languages,
              financialGuarantee: input.financialGuarantee,
              countryDetails: {
                canadaLanguageTest: input.canadaLanguageTest,
                canadaStudyPlan: input.canadaStudyPlan,
                luxEmployerStatus: input.luxEmployerStatus,
                luxAademStatus: input.luxAademStatus,
                franceProjectStatus: input.franceProjectStatus,
                belgiumRegion: input.belgiumRegion,
                germanyLanguageLevel: input.germanyLanguageLevel,
                germanyRecognitionStatus: input.germanyRecognitionStatus,
                ...dynamicDetails,
              },
              alternativeCountries: alternatives,
              guidance: publicGuidance,
            });
            await db.update(evaluations).set({ aiReportContent: JSON.stringify(draft), aiProcessedAt: new Date(), aiProcessingError: null }).where(eq(evaluations.id, evaluationId));
            logger.info("evaluation.preparation_draft.completed", { evaluationId });
          } catch {
            // ce bloc s'exécute hors requête : une base indisponible ne doit jamais devenir une promesse rejetée non gérée
            try {
              await db.update(evaluations).set({ aiProcessingError: "Brouillon préparatoire indisponible ; revue manuelle requise." }).where(eq(evaluations.id, evaluationId));
            } catch {}
            logger.info("evaluation.preparation_draft.unavailable", { evaluationId });
          }
        })();
      }

      // Notifier le propriétaire
      const projectTypeLabels: Record<string, string> = {
        travail: "Visa Travail",
        etudes: "Visa Études",
        tourisme: "Visa Tourisme",
      };

      try {
        await notifyOwner({
          title: `Nouvelle évaluation multi-projets : ${input.fullName}`,
          content: `
**Candidat :** ${input.fullName}
**Email :** ${input.email}
**WhatsApp :** ${input.whatsappPhone}
**Nationalité :** ${input.nationality || "Non précisée"}
**Type de projet :** ${projectTypeLabels[input.projectType]}
**Ville actuelle :** ${input.currentCity || "Non précisée"}
          `.trim(),
        });
      } catch (notifErr) {
        console.warn("[MultiProjectEvaluation] Notification failed:", notifErr);
      }
      await notifyAdmins({ type: "new_evaluation", title: `Nouvelle évaluation multi-projets : ${input.fullName}`.slice(0, 255), message: `${dossierCode} — ${projectTypeLabels[input.projectType]}${input.destinationCountry ? `, ${input.destinationCountry}` : ""}. À relire dans Évaluations.`, relatedId: `evaluation-${evaluationId}`, targetAdminType: "evaluation" });

      const emailSent = await sendEvaluationReceptionEmail({
        to: input.email,
        fullName: input.fullName,
        referenceCode: dossierCode,
        destinationCountry: input.destinationCountry,
      });
      if (emailSent) {
        await db.update(evaluations).set({ receiptSentAt: new Date() }).where(eq(evaluations.id, evaluationId));
      }

      // Formulaire d’évaluation préliminaire du pays choisi → e-mail (PDF) + coffre dès que possible.
      try {
        const { deliverCountryEvaluationForm } = await import("../services/deliverCountryEvaluationForm");
        await deliverCountryEvaluationForm(db, {
          destination: input.destinationCountry || "",
          email: input.email,
          fullName: input.fullName,
          evaluationId,
          sendEmail: true,
        });
      } catch (formErr) {
        console.warn("[MultiProjectEvaluation] Livraison formulaire pays non effectuée:", formErr);
      }

      triggerBilanAuto(evaluationId);
      return { success: true, evaluationId, documentUploadToken: createEvaluationUploadToken(evaluationId, input.email), message: "Votre évaluation est reçue et placée en revue humaine.", dossierCode, reviewDeadline, emailSent };
    }),

  uploadSupportingDocument: publicProcedure.input(z.object({ evaluationId: z.number().int().positive(), email: z.string().trim().toLowerCase().email().max(320), uploadToken: z.string().min(30), documentType: evaluationDocumentTypeEnum, fileName: z.string().min(1).max(180), mimeType: z.string().refine((value) => ALLOWED_EVALUATION_DOCUMENT_MIME_TYPES.has(value), "Format non autorisé."), sizeBytes: z.number().int().positive().max(MAX_EVALUATION_DOCUMENT_BYTES), fileBase64: z.string().min(8) })).mutation(async ({ input }) => {
    verifyEvaluationUploadToken(input.uploadToken, input.evaluationId, input.email);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données non disponible." });
    const [evaluation] = await db.select({ id: evaluations.id }).from(evaluations).where(and(eq(evaluations.id, input.evaluationId), evaluationEmailMatches(input.email))).limit(1);
    if (!evaluation) throw new TRPCError({ code: "NOT_FOUND", message: "Évaluation introuvable." });
    const base64 = input.fileBase64.includes(",") ? input.fileBase64.split(",")[1] : input.fileBase64;
    const buffer = Buffer.from(base64, "base64");
    if (!buffer.length || buffer.length !== input.sizeBytes || buffer.length > MAX_EVALUATION_DOCUMENT_BYTES) throw new TRPCError({ code: "BAD_REQUEST", message: "Le fichier est invalide ou dépasse 10 Mo." });
    if (!hasExpectedEvaluationSignature(input.fileName, input.mimeType, buffer)) throw new TRPCError({ code: "BAD_REQUEST", message: "Le contenu du fichier ne correspond pas au format déclaré." });
    const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-150) || "document";
    const stored = await storagePut(`evaluation-documents/${input.evaluationId}/${Date.now()}-${safeName}`, buffer, input.mimeType);
    const result = await db.insert(clientDocuments).values({ evaluationId: input.evaluationId, candidateEmail: input.email.toLowerCase(), documentType: input.documentType, documentName: safeName, documentUrl: stored.url, fileSize: buffer.length, source: "online", receivedByAdmin: false }).$returningId();
    // Contrôle à la réception : le candidat sait tout de suite si le document est lisible (jamais un refus pour cette raison).
    const intake = result[0]?.id ? await inspectAndRecord({ source: "client_document", refId: result[0].id, evaluationId: input.evaluationId, documentType: input.documentType, fileName: safeName, fileKey: stored.url, bytes: buffer }) : null;
    triggerBilanAuto(input.evaluationId);
    return { success: true, documentId: result[0]?.id, documentName: safeName, ...(intake ? { intake } : {}) };
  }),

  submit: publicProcedure
    .input(evaluationInput)
    .mutation(async ({ input, ctx }) => {
      evaluationSubmissionGuard.assertAllowed(ctx?.req, input.email);
      const db = await getDb();
      if (!db) {
        throw new Error("Base de données non disponible");
      }

      // Même règle que la soumission multi-projets : zone et code de visa déduits du pays canonique, pas saisis librement.
      const legacyDestination = normalizeDestination({ destinationCountry: input.destinationCountry, destinationCategory: input.destinationCategory, visaType: input.visaType, projectType: input.projectType });
      if (legacyDestination.corrections.length > 0) logger.info("evaluation.destination_normalized", { corrections: legacyDestination.corrections });

      // Règle des 2 évaluations gratuites maximum, par adresse email.
      const previousCount = await db.select().from(evaluations).where(evaluationEmailMatches(input.email)).limit(3);
      if (previousCount.length >= 2) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "⚠️ Vous avez atteint la limite maximale de 2 évaluations gratuites. Pour toute analyse complémentaire ou pour faire le point sur votre dossier, veuillez contacter directement notre direction au +237 694 292 843 ou vous rendre en agence à Biyem-Assi (Yaoundé).",
        });
      }

      let cvFileUrl: string | undefined;
      let cvFileName: string | undefined;

      const { evaluationRequiresCv } = await import("../../shared/evaluationVisaCv");
      const { CV_REQUIRED_MESSAGE } = await import("../../shared/evaluationCv");
      // Réponses du formulaire dynamique : recomposées côté serveur, seules celles des champs visibles et valides sont conservées.
      const formOverrides = await loadFormOverrides(db);
      const cleanDetails = input.projectDetails && input.projectType ? sanitizeProjectDetails({ country: input.destinationCountry, projectType: input.projectType, overrides: formOverrides }, input.projectDetails) : input.projectDetails;
      if (cleanDetails && input.projectType && missingCrsAnswers({ country: input.destinationCountry, projectType: input.projectType, details: cleanDetails, overrides: formOverrides }).length > 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: CRS_REQUIRED_MESSAGE });
      }
      if (evaluationRequiresCv(input.visaType, input.projectType, cleanDetails?.programId) && !(input.cvBase64 && input.cvFileName)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: CV_REQUIRED_MESSAGE });
      }

      // Upload du CV si fourni
      if (input.cvBase64 && input.cvFileName) {
        try {
          const base64Data = input.cvBase64.includes(",")
            ? input.cvBase64.split(",")[1]
            : input.cvBase64;
          const fileBuffer = Buffer.from(base64Data!, "base64");
          const mimeType = input.cvMimeType || "application/octet-stream";
          const safeFileName = input.cvFileName.replace(/[^a-zA-Z0-9._-]/g, "_");
          const storageKey = `cv-uploads/${Date.now()}_${safeFileName}`;

          const { url } = await storagePut(storageKey, fileBuffer, mimeType);
          cvFileUrl = url;
          cvFileName = input.cvFileName;
        } catch (err) {
          logger.error("evaluation.cv_upload.failed", {}, err);
          // L'évaluation est créée malgré tout ; `cvStored: false` en informe le candidat, qui peut redéposer son CV dans son espace.
        }
      }

      const dossierCode = generateDossierCode();
      const reviewDeadline = new Date(Date.now() + 24 * 60 * 60 * 1000);
      // Insérer en base de données
      const inserted = await db.insert(evaluations).values({
        fullName: input.fullName,
        email: input.email,
        phone: input.phone,
        acquisitionSource: input.acquisitionSource,
        acquisitionCampaign: input.acquisitionCampaign,
        dateOfBirth: input.dateOfBirth,
        nationality: input.nationality,
        cityOfResidence: input.cityOfResidence,
        maritalStatus: input.maritalStatus,
        numberOfDependents: input.numberOfDependents,
        educationLevel: input.educationLevel,
        diplomaTitle: input.diplomaTitle,
        graduationYear: input.graduationYear,
        fieldOfStudy: input.fieldOfStudy,
        employmentStatus: input.employmentStatus,
        currentJobTitle: input.currentJobTitle,
        yearsOfExperience: input.yearsOfExperience,
        industrySector: input.industrySector,
        mainTasks: input.mainTasks,
        frenchLevel: input.frenchLevel,
        englishLevel: input.englishLevel,
        languageTestsTaken: input.languageTestsTaken,
        destinationCategory: legacyDestination.destinationCategory,
        destinationCountry: legacyDestination.destinationCountry || input.destinationCountry,
        visaType: legacyDestination.visaType,
        travelReason: input.travelReason,
        availableBudget: input.availableBudget,
        projectType: input.projectType,
        projectDetailsJson: cleanDetails || input.geminiAnalysisConsent ? JSON.stringify({
          ...(cleanDetails ?? {}),
          preparatoryAnalysisConsent: input.geminiAnalysisConsent,
          preparatoryAnalysisConsentRecordedAt: input.geminiAnalysisConsent ? new Date().toISOString() : null,
          // Consentement DISTINCT à la lecture du CV : jamais déduit du consentement général, et sans effet sans CV enregistré.
          preparatoryCvAnalysisConsent: Boolean(input.geminiAnalysisConsent && input.cvAnalysisConsent && cvFileUrl),
          preparatoryCvAnalysisConsentRecordedAt: input.geminiAnalysisConsent && input.cvAnalysisConsent && cvFileUrl ? new Date().toISOString() : null,
        }) : undefined,
        priorVisaRefusal: input.priorVisaRefusal,
        priorVisaRefusalCountry: input.priorVisaRefusalCountry,
        criminalRecord: input.criminalRecord,
        familyAbroad: input.familyAbroad,
        message: input.message,
        cvFileUrl: cvFileUrl,
        cvFileName: cvFileName,
        referenceCode: dossierCode,
        reviewDeadline,
        status: "pending",
      }).$returningId();

      const evaluationId = inserted[0]?.id;
      // Dossier « reçu » créé tout de suite, analyse IA interne en arrière-plan (jamais bloquant, soumise au consentement).
      if (evaluationId) await openStructuredEvaluation(evaluationId);

      // Le parcours historique est conservé, mais aucun score ni rapport
      // OpenAI n’est plus produit. Le brouillon Gemini est facultatif,
      // expressément consenti et ne reçoit jamais le CV ou une pièce jointe.
      if (evaluationId && input.geminiAnalysisConsent && input.projectType && ["travail", "etudes", "tourisme"].includes(input.projectType)) {
        const projectType = input.projectType as "travail" | "etudes" | "tourisme";
        const destinationCountry = input.destinationCountry || input.destinationCategory;
        const alternatives = (orientationAlternativeCandidates[canonicalCountry(destinationCountry)?.name ?? destinationCountry ?? ""] ?? ["Canada", "France", "Belgique", "Allemagne", "Luxembourg"]).filter((country) => country !== destinationCountry);
        // Le modèle reçoit les questions et réponses lisibles (pas des codes), le visa et le domaine choisis, et des consignes propres au dossier.
        const declared = collectDeclaredResponses(cleanDetails, { country: destinationCountry, projectType, overrides: formOverrides });
        const geminiCountryDetails: Record<string, string> = {
          ...(cleanDetails?.programLabel ? { programme: cleanDetails.programLabel } : {}),
          ...(cleanDetails?.domainLabel ? { domaine: cleanDetails.domainLabel } : {}),
          ...Object.fromEntries(declared.flatMap((response, index) => [["question_" + (index + 1), response.question], ["reponse_" + (index + 1), response.answer]])),
        };
        const geminiGuidance = buildAiGuidance(
          resolveDynamicForm({ country: destinationCountry, projectType, programId: cleanDetails?.programId, domainId: cleanDetails?.domainId, overrides: formOverrides }),
          { ...(cleanDetails ?? {}), educationLevel: input.educationLevel ?? "", frenchLevel: input.frenchLevel ?? "", englishLevel: input.englishLevel ?? "" },
        );
        (async () => {
          try {
            const draft = await generateGeminiEvaluationDraft({
              destinationCountry,
              projectType,
              nationality: input.nationality,
              sector: input.industrySector || input.currentJobTitle,
              yearsOfExperience: input.yearsOfExperience ? Number(input.yearsOfExperience) : undefined,
              educationLevel: input.educationLevel,
              languages: [input.frenchLevel, input.englishLevel, input.languageTestsTaken].filter(Boolean).join(", "),
              financialGuarantee: input.availableBudget,
              countryDetails: geminiCountryDetails,
              alternativeCountries: alternatives,
              guidance: geminiGuidance,
            });
            await db.update(evaluations).set({
              aiReportContent: JSON.stringify(draft),
              aiProcessedAt: new Date(),
              aiProcessingError: null,
            }).where(eq(evaluations.id, evaluationId));
            logger.info("evaluation.preparation_draft.completed", { evaluationId });
          } catch {
            try {
              await db.update(evaluations).set({ aiProcessingError: "Brouillon préparatoire indisponible ; revue manuelle requise." }).where(eq(evaluations.id, evaluationId));
            } catch {}
          }
        })();
      }

      // Notifier le propriétaire du site
      const visaLabels: Record<string, string> = {
        schengen_etude: "Schengen - Visa Étude",
        schengen_tourisme: "Schengen - Visa Tourisme",
        schengen_travail: "Schengen - Visa Travail",
        canada_rp: "Canada - Résidence Permanente",
        canada_etude: "Canada - Visa Étude",
        canada_tourisme: "Canada - Visa Tourisme",
        autre: "Autre pays",
      };

      // Les envois qui suivent l'enregistrement (notification interne, e-mail de réception, formulaire du pays) partent en parallèle :
      // le candidat voit sa confirmation dès que le dossier est enregistré, sans attendre le serveur de messagerie ni la génération du PDF.
      const notifyTask = (async () => {
      try {
        await notifyOwner({
          title: `Nouvelle pré-évaluation : ${input.fullName}`,
          content: `
**Candidat :** ${input.fullName}
**Email :** ${input.email}
**Téléphone :** ${input.phone}
**Nationalité :** ${input.nationality || "Non précisée"}
**Type de visa :** ${visaLabels[input.visaType] || input.visaType}
**Pays de destination :** ${input.destinationCountry || input.destinationCategory}
**Niveau d'études :** ${input.educationLevel || "Non précisé"}
**Situation professionnelle :** ${input.employmentStatus || "Non précisée"}
**CV joint :** ${cvFileName ? `Oui (${cvFileName})` : "Non"}
**Message :** ${input.message || "Aucun message"}
          `.trim(),
        });
      } catch (notifErr) {
        console.warn("[Evaluation] Notification failed:", notifErr);
      }
      // Cloche de l'équipe Évaluation (la notification ci-dessus ne va qu'au propriétaire du site).
      await notifyAdmins({ type: "new_evaluation", title: `Nouvelle pré-évaluation : ${input.fullName}`.slice(0, 255), message: `${dossierCode} — ${visaLabels[input.visaType] || input.visaType}${input.destinationCountry ? `, ${input.destinationCountry}` : ""}${cvFileName ? " (CV joint)" : ""}. À relire dans Évaluations.`, relatedId: `evaluation-${evaluationId}`, targetAdminType: "evaluation" });
      })();

      const receptionEmailTask = (async () => {
        try {
          const sent = await sendEvaluationReceptionEmail({
            to: input.email,
            fullName: input.fullName,
            referenceCode: dossierCode,
            destinationCountry: input.destinationCountry,
          });
          if (sent && evaluationId) {
            await db.update(evaluations).set({ receiptSentAt: new Date() }).where(eq(evaluations.id, evaluationId));
          }
          return Boolean(sent);
        } catch (emailError) {
          console.warn("[Evaluation] E-mail de réception non envoyé:", emailError);
          return false;
        }
      })();

      const countryFormTask = (async () => {
      try {
        const { deliverCountryEvaluationForm } = await import("../services/deliverCountryEvaluationForm");
        await deliverCountryEvaluationForm(db, {
          destination: input.destinationCountry || input.destinationCategory || "",
          email: input.email,
          fullName: input.fullName,
          evaluationId: evaluationId ?? null,
          sendEmail: true,
        });
      } catch (formErr) {
        console.warn("[Evaluation] Livraison formulaire pays non effectuée:", formErr);
      }
      })();
      void notifyTask;
      void countryFormTask;
      // On attend l'e-mail de réception au plus 4 s (pour savoir s'il a échoué vite) ; au-delà, il continue en arrière-plan.
      const emailSent = await Promise.race([receptionEmailTask, new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 4000))]);

      return { success: true, message: "Votre évaluation est reçue et placée en revue humaine.", emailSent, dossierCode, reviewDeadline, cvStored: Boolean(cvFileUrl) };
    }),

  /** Évaluations du candidat connecté : uniquement les éléments de suivi
   * nécessaires et la réponse effectivement validée par un conseiller. */
  getMyEvaluations: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new Error("Base de données non disponible");

    const rows = await db.select().from(evaluations)
      .where(evaluationEmailMatches(ctx.candidate.email))
      .orderBy(evaluations.createdAt)
      .limit(10);

    return rows.map((evaluation) => ({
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
      // Ni reviewedBy, ni secondReviewedBy : ce sont des adresses e-mail internes à l'agence, jamais dues au candidat.
      secondReviewRequired: evaluation.secondReviewRequired,
      secondReviewedAt: evaluation.secondReviewedAt,
      finalReviewedAt: evaluation.secondReviewRequired ? evaluation.secondReviewedAt : evaluation.reviewedAt,
      finalResponseSentAt: evaluation.finalResponseSentAt,
      reviewDraft: evaluation.finalResponseSentAt && (!evaluation.secondReviewRequired || evaluation.secondReviewedAt) ? evaluation.reviewDraft : null,
    }));
  }),

  /**
   * Liste des pré-évaluations pour le tableau de bord admin, avec le statut
   * de l'analyse IA automatique (terminée / en cours / échouée).
   */
  listForAdmin: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      limit: z.number().min(1).max(100).default(50),
      offset: z.number().min(0).default(0),
    }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new Error("Base de données non disponible");

      const [[{ total }], page] = await Promise.all([
        db.select({ total: count() }).from(evaluations),
        db.select().from(evaluations).orderBy(desc(evaluations.createdAt)).limit(input.limit).offset(input.offset),
      ]);

      return { items: page, total };
    }),

  /** Analyse temporaire d'un CV pour pré-remplir le formulaire, sans créer
   * de dossier, stocker de document ni envoyer de demande. */
  extractFromCV: publicProcedure
    .input(z.object({
      cvBase64: z.string().min(32).max(7_200_000),
      cvMimeType: z.enum(["application/pdf", "image/png", "image/jpeg", "image/jpg"]).optional(),
      selectedPages: z.array(z.number().int().min(1).max(200)).min(1).max(20).optional(),
    }))
    .mutation(async ({ input }) => {
      try {
        const mimeType = input.cvMimeType === "image/jpg" ? "image/jpeg" : (input.cvMimeType ?? "application/pdf");
        const base64Data = input.cvBase64.includes(",") ? input.cvBase64.split(",")[1] : input.cvBase64;
        const cvBuffer = Buffer.from(base64Data ?? "", "base64");
        const isPdf = mimeType === "application/pdf";
        const isPng = mimeType === "image/png" && cvBuffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
        const isJpeg = mimeType === "image/jpeg" && cvBuffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
        if (!cvBuffer.length || cvBuffer.length > 5 * 1024 * 1024 || (isPdf && cvBuffer.subarray(0, 4).toString() !== "%PDF") || (!isPdf && !isPng && !isJpeg)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "CV PDF, JPG ou PNG invalide ou trop volumineux." });
        }
        if (isPdf) {
          const totalPages = await getPdfPageCount(cvBuffer);
          const selectedPages = input.selectedPages?.filter((page, index, pages) => pages.indexOf(page) === index).sort((a, b) => a - b);
          if (selectedPages?.some((page) => page > totalPages)) {
            throw new TRPCError({ code: "BAD_REQUEST", message: `Sélection de pages invalide : ce CV contient ${totalPages} page(s).` });
          }
          const cvText = await extractTextFromPDF(cvBuffer, selectedPages);
          if (cvText.trim().length < 20) {
            return { success: false, fields: {}, prefilledCount: 0, message: "Le texte du CV n’a pas pu être lu. Vous pouvez compléter le formulaire manuellement." };
          }
          const fields = (await extractCVFieldsForForm(cvText)) ?? {};
          return { success: true, source: "pdf" as const, analysedPages: selectedPages ?? Array.from({ length: totalPages }, (_, index) => index + 1), fields, prefilledCount: Object.keys(fields).length };
        }
        const fields = (await extractCVFieldsFromImage(`data:${mimeType};base64,${base64Data}`)) ?? {};
        return { success: true, source: "image" as const, fields, prefilledCount: Object.keys(fields).length };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        logger.error("evaluation.cv_prefill.failed", {}, error);
        return { success: false, fields: {}, prefilledCount: 0, message: "L’analyse automatique n’est pas disponible. Vous pouvez compléter le formulaire manuellement." };
      }
    }),

  /**
   * Extraction depuis le CV DÉJÀ enregistré d'un dossier, pour l'équipe : le serveur lit lui-même le fichier.
   * (Le navigateur ne le peut pas : l'adresse du site redirige vers un lien signé d'un autre domaine, refusé avec les cookies.)
   * L'adresse n'est acceptée que si elle vient de notre stockage ou d'un https public ; rien n'est enregistré.
   */
  extractFromStoredCV: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), documentUrl: z.string().trim().min(1).max(1000) }))
    .mutation(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const buffer = await loadStoredCvBuffer(input.documentUrl);
      if (!buffer) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Le CV est introuvable ou trop volumineux (5 Mo maximum). Rouvrez le dossier ou demandez un nouveau dépôt." });
      }
      const mimeType = buffer.subarray(0, 4).toString() === "%PDF" ? "application/pdf"
        : buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "image/png"
        : buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? "image/jpeg"
        : null;
      if (!mimeType) throw new TRPCError({ code: "BAD_REQUEST", message: "Le fichier n'est ni un PDF, ni une image JPG ou PNG : il ne peut pas être lu automatiquement." });
      try {
        if (mimeType === "application/pdf") {
          const totalPages = await getPdfPageCount(buffer);
          const cvText = await extractTextFromPDF(buffer);
          if (cvText.trim().length < 20) {
            return { success: false as const, fields: {}, prefilledCount: 0, message: "Le texte du CV n’a pas pu être lu (PDF scanné ?). Complétez le dossier manuellement." };
          }
          const { fields, aiAvailable } = await extractCVFieldsWithStatus(cvText);
          return { success: true as const, source: "pdf" as const, totalPages, fields, prefilledCount: Object.keys(fields).length, aiAvailable, textLength: cvText.trim().length };
        }
        const fields = (await extractCVFieldsFromImage(`data:${mimeType};base64,${buffer.toString("base64")}`)) ?? {};
        if (Object.keys(fields).length === 0) {
          return { success: false as const, fields: {}, prefilledCount: 0, message: "Ce CV est une image : l'analyse automatique n'a rien pu en lire (service indisponible ou image peu lisible). Complétez le dossier à partir du document." };
        }
        return { success: true as const, source: "image" as const, fields, prefilledCount: Object.keys(fields).length, aiAvailable: true, textLength: 0 };
      } catch (error) {
        logger.error("evaluation.cv_stored_extraction.failed", {}, error);
        return { success: false as const, fields: {}, prefilledCount: 0, message: "L’analyse automatique n’est pas disponible pour le moment. Réessayez dans quelques instants ou complétez le dossier manuellement." };
      }
    }),

  /** Lit le nombre de pages pour laisser le candidat choisir un sous-ensemble avant extraction. */
  inspectPdfPages: publicProcedure
    .input(z.object({ cvBase64: z.string().min(32).max(7_200_000) }))
    .mutation(async ({ input }) => {
      const base64Data = input.cvBase64.includes(",") ? input.cvBase64.split(",")[1] : input.cvBase64;
      const cvBuffer = Buffer.from(base64Data ?? "", "base64");
      if (!cvBuffer.length || cvBuffer.length > 5 * 1024 * 1024 || cvBuffer.subarray(0, 4).toString() !== "%PDF") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "CV PDF invalide ou trop volumineux." });
      }
      const totalPages = await getPdfPageCount(cvBuffer);
      return { totalPages: Math.min(totalPages, 200) };
    }),
});
